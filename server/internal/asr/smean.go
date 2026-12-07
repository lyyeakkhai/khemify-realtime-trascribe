package asr

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"github.com/coder/websocket"
)

// SmeanProvider connects to a WebSocket streaming ASR endpoint (Smean API or local Veaja ASR v3 sidecar).
type SmeanProvider struct {
	name   string
	wsURL  string
	apiKey string
}

func NewSmeanProvider(wsURL, apiKey string) *SmeanProvider {
	return &SmeanProvider{
		name:   "smean",
		wsURL:  strings.TrimSpace(wsURL),
		apiKey: strings.TrimSpace(apiKey),
	}
}

// NewVeajaProvider connects to the local Veaja ASR v3 WebSocket streaming sidecar.
func NewVeajaProvider(wsURL string) *SmeanProvider {
	return &SmeanProvider{
		name:  "veaja-v3",
		wsURL: strings.TrimSpace(wsURL),
	}
}

func (p *SmeanProvider) Name() string {
	if p.name != "" {
		return p.name
	}
	return "smean"
}

func (p *SmeanProvider) OpenStream(ctx context.Context, roomID string) (Stream, error) {
	if p.wsURL == "" {
		return nil, errors.New("SMEAN_WS_URL is not configured")
	}

	headers := http.Header{}
	if p.apiKey != "" {
		headers.Set("Authorization", "Bearer "+p.apiKey)
		headers.Set("X-API-Key", p.apiKey)
	}

	dialCtx, cancel := context.WithTimeout(ctx, 10*time.Second)
	defer cancel()

	conn, _, err := websocket.Dial(dialCtx, p.wsURL, &websocket.DialOptions{
		HTTPHeader: headers,
	})
	if err != nil {
		return nil, fmt.Errorf("dial smean ws: %w", err)
	}
	conn.SetReadLimit(1 << 20)

	streamCtx, streamCancel := context.WithCancel(ctx)
	s := &smeanStream{
		roomID: roomID,
		conn:   conn,
		chunks: make(chan Chunk, 64),
		cancel: streamCancel,
	}

	// Send initial audio stream configuration frame (16 kHz, 16-bit mono linear PCM).
	initMsg := map[string]any{
		"type":        "config",
		"encoding":    "linear16",
		"sample_rate": 16000,
		"channels":    1,
		"language":    "km-en",
	}
	if raw, err := json.Marshal(initMsg); err == nil {
		_ = conn.Write(dialCtx, websocket.MessageText, raw)
	}

	go s.readLoop(streamCtx)
	go s.keepAliveLoop(streamCtx)
	return s, nil
}

type smeanStream struct {
	roomID string
	conn   *websocket.Conn
	chunks chan Chunk
	cancel context.CancelFunc

	writeMu      sync.Mutex
	closeOnce    sync.Once
	segCounter   atomic.Int64
	lastT0MS     atomic.Int64
	lastRelMS    atomic.Int64
	segStartMS   atomic.Int64
	activeSegID  atomic.Value
}

type smeanResponse struct {
	Type       string `json:"type"`
	SegmentID  string `json:"segment_id"`
	IsFinal    bool   `json:"is_final"`
	Final      bool   `json:"final"`
	Status     string `json:"status"`
	Text       string `json:"text"`
	Transcript string `json:"transcript"`
	Speaker    string `json:"speaker"`
	StartMS    int64  `json:"start_ms"`
	EndMS      int64  `json:"end_ms"`
}

func (s *smeanStream) Chunks() <-chan Chunk {
	return s.chunks
}

func (s *smeanStream) SendAudio(ctx context.Context, pcm []byte, t0MS int64, sessionRelMS int64) error {
	s.lastT0MS.Store(t0MS)
	s.lastRelMS.Store(sessionRelMS)
	if s.segStartMS.Load() == 0 {
		s.segStartMS.Store(sessionRelMS)
	}

	s.writeMu.Lock()
	defer s.writeMu.Unlock()
	writeCtx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()
	return s.conn.Write(writeCtx, websocket.MessageBinary, pcm)
}

func (s *smeanStream) SetLanguage(ctx context.Context, lang string) error {
	raw, err := json.Marshal(map[string]any{
		"type":     "config",
		"language": strings.TrimSpace(lang),
	})
	if err != nil {
		return err
	}
	s.writeMu.Lock()
	defer s.writeMu.Unlock()
	writeCtx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()
	return s.conn.Write(writeCtx, websocket.MessageText, raw)
}

func (s *smeanStream) Flush(ctx context.Context) error {
	s.writeMu.Lock()
	defer s.writeMu.Unlock()
	writeCtx, cancel := context.WithTimeout(ctx, 2*time.Second)
	defer cancel()
	return s.conn.Write(writeCtx, websocket.MessageText, []byte(`{"type":"flush"}`))
}

func (s *smeanStream) Close() error {
	s.closeOnce.Do(func() {
		s.cancel()
		_ = s.conn.Close(websocket.StatusNormalClosure, "session closed")
	})
	return nil
}

func (s *smeanStream) readLoop(ctx context.Context) {
	defer close(s.chunks)
	defer s.Close()

	for {
		msgType, data, err := s.conn.Read(ctx)
		if err != nil {
			if ctx.Err() == nil && websocket.CloseStatus(err) != websocket.StatusNormalClosure {
				log.Printf("[smean:%s] read closed: %v", s.roomID, err)
			}
			return
		}
		if msgType != websocket.MessageText {
			continue
		}

		var resp smeanResponse
		if err := json.Unmarshal(data, &resp); err != nil {
			continue
		}
		text := strings.TrimSpace(resp.Text)
		if text == "" {
			text = strings.TrimSpace(resp.Transcript)
		}
		if text == "" {
			continue
		}

		isFinal := resp.IsFinal || resp.Final || strings.EqualFold(resp.Status, "final") || strings.EqualFold(resp.Type, "final")
		segID := resp.SegmentID
		if segID == "" {
			if cur, ok := s.activeSegID.Load().(string); ok && cur != "" {
				segID = cur
			} else {
				segID = fmt.Sprintf("seg_%04d", s.segCounter.Add(1))
				s.activeSegID.Store(segID)
			}
		}

		startMS := resp.StartMS
		if startMS == 0 {
			startMS = s.segStartMS.Load()
		}
		endMS := resp.EndMS
		if endMS == 0 {
			endMS = s.lastRelMS.Load()
		}
		if endMS <= startMS {
			endMS = startMS + 400
		}

		chunk := Chunk{
			SegmentID: segID,
			IsFinal:   isFinal,
			Speaker:   strings.TrimSpace(resp.Speaker),
			Text:      text,
			StartMS:   startMS,
			EndMS:     endMS,
			T0MS:      s.lastT0MS.Load(),
			T1MS:      time.Now().UnixMilli(),
		}

		select {
		case s.chunks <- chunk:
		case <-ctx.Done():
			return
		}

		if isFinal {
			s.activeSegID.Store("")
			s.segStartMS.Store(0)
		}
	}
}

func (s *smeanStream) keepAliveLoop(ctx context.Context) {
	ticker := time.NewTicker(15 * time.Second)
	defer ticker.Stop()

	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			pingCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
			err := s.conn.Ping(pingCtx)
			cancel()
			if err != nil {
				log.Printf("[smean:%s] keepalive ping failed: %v", s.roomID, err)
				_ = s.Close()
				return
			}
		}
	}
}
