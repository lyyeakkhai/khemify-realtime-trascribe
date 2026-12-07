package asr

import (
	"context"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"log"
	"strings"
	"sync"
	"time"

	"github.com/coder/websocket"
)

// GeminiLiveProvider connects directly to Google's Gemini Live Transcribe WebSocket
// (gemini-3.5-transcribe-live) using a Google AI Studio API key (AIza...).
type GeminiLiveProvider struct {
	apiKey string
	model  string
}

func NewGeminiLiveProvider(apiKey, model string) *GeminiLiveProvider {
	if strings.TrimSpace(model) == "" {
		model = "gemini-3.5-transcribe-live"
	}
	return &GeminiLiveProvider{
		apiKey: strings.TrimSpace(apiKey),
		model:  strings.TrimSpace(model),
	}
}

func (p *GeminiLiveProvider) Name() string {
	return "gemini-live:" + p.model
}

func (p *GeminiLiveProvider) OpenStream(ctx context.Context, roomID string) (Stream, error) {
	if p.apiKey == "" {
		return nil, fmt.Errorf("GEMINI_API_KEY is required for ASR_PROVIDER=gemini-live")
	}
	wsURL := fmt.Sprintf(
		"wss://generativelanguage.googleapis.com/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent?key=%s",
		p.apiKey,
	)
	dialCtx, cancelDial := context.WithTimeout(ctx, 10*time.Second)
	defer cancelDial()

	conn, _, err := websocket.Dial(dialCtx, wsURL, nil)
	if err != nil {
		return nil, fmt.Errorf("dial gemini live ws: %w", err)
	}
	conn.SetReadLimit(4 * 1024 * 1024)

	setupMsg := map[string]any{
		"setup": map[string]any{
			"model": "models/" + p.model,
			"generationConfig": map[string]any{
				"responseModalities": []string{"TEXT"},
			},
			"inputAudioTranscription": map[string]any{},
		},
	}
	setupBytes, _ := json.Marshal(setupMsg)
	if err := conn.Write(dialCtx, websocket.MessageText, setupBytes); err != nil {
		_ = conn.CloseNow()
		return nil, fmt.Errorf("send gemini live setup: %w", err)
	}

	sCtx, cancel := context.WithCancel(ctx)
	s := &geminiLiveStream{
		roomID: roomID,
		conn:   conn,
		ctx:    sCtx,
		cancel: cancel,
		chunks: make(chan Chunk, 64),
		segSeq: 1,
	}
	go s.readLoop()
	return s, nil
}

type geminiLiveStream struct {
	roomID string
	conn   *websocket.Conn
	ctx    context.Context
	cancel context.CancelFunc
	chunks chan Chunk

	writeMu     sync.Mutex
	mu          sync.Mutex
	closed      bool
	lastT0MS    int64
	lastRelMS   int64
	segStartMS  int64
	segSeq      int
	accumulated strings.Builder
}

func (s *geminiLiveStream) Chunks() <-chan Chunk {
	return s.chunks
}

func (s *geminiLiveStream) SetLanguage(_ context.Context, _ string) error {
	return nil
}

func (s *geminiLiveStream) SendAudio(ctx context.Context, pcm []byte, t0MS int64, sessionRelMS int64) error {
	if len(pcm) == 0 {
		return nil
	}
	s.mu.Lock()
	if s.closed {
		s.mu.Unlock()
		return nil
	}
	s.lastT0MS = t0MS
	s.lastRelMS = sessionRelMS
	if s.segStartMS == 0 {
		s.segStartMS = sessionRelMS
	}
	s.mu.Unlock()

	msg := map[string]any{
		"realtimeInput": map[string]any{
			"audio": map[string]string{
				"data":     base64.StdEncoding.EncodeToString(pcm),
				"mimeType": "audio/pcm;rate=16000",
			},
		},
	}
	data, err := json.Marshal(msg)
	if err != nil {
		return err
	}

	s.writeMu.Lock()
	defer s.writeMu.Unlock()
	wCtx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	return s.conn.Write(wCtx, websocket.MessageText, data)
}

func (s *geminiLiveStream) Flush(ctx context.Context) error {
	msg := map[string]any{
		"realtimeInput": map[string]any{
			"audioStreamEnd": true,
		},
	}
	data, _ := json.Marshal(msg)
	s.writeMu.Lock()
	defer s.writeMu.Unlock()
	wCtx, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()
	return s.conn.Write(wCtx, websocket.MessageText, data)
}

func (s *geminiLiveStream) Close() error {
	s.mu.Lock()
	if s.closed {
		s.mu.Unlock()
		return nil
	}
	s.closed = true
	s.mu.Unlock()

	s.cancel()
	_ = s.conn.Close(websocket.StatusNormalClosure, "closed")
	return nil
}

func (s *geminiLiveStream) readLoop() {
	defer close(s.chunks)
	for {
		_, data, err := s.conn.Read(s.ctx)
		if err != nil {
			if s.ctx.Err() == nil {
				log.Printf("[asr/gemini-live:%s] read ended: %v", s.roomID, err)
			}
			return
		}

		var env struct {
			ServerContent *struct {
				InputTranscription *struct {
					Text     string `json:"text"`
					Finished bool   `json:"finished"`
				} `json:"inputTranscription"`
				TurnComplete bool `json:"turnComplete"`
			} `json:"serverContent"`
		}
		if err := json.Unmarshal(data, &env); err != nil || env.ServerContent == nil {
			continue
		}

		sc := env.ServerContent
		s.mu.Lock()
		if sc.InputTranscription != nil && sc.InputTranscription.Text != "" {
			s.accumulated.WriteString(sc.InputTranscription.Text)
		}
		text := strings.TrimSpace(s.accumulated.String())
		isFinal := sc.TurnComplete || (sc.InputTranscription != nil && sc.InputTranscription.Finished)
		segID := fmt.Sprintf("seg_%04d", s.segSeq)
		startMS := s.segStartMS
		endMS := s.lastRelMS
		t0MS := s.lastT0MS
		if isFinal && text != "" {
			s.segSeq++
			s.accumulated.Reset()
			s.segStartMS = s.lastRelMS
		}
		s.mu.Unlock()

		if text == "" {
			continue
		}
		if endMS <= startMS {
			endMS = startMS + 400
		}

		chunk := Chunk{
			SegmentID: segID,
			IsFinal:   isFinal,
			Text:      text,
			StartMS:   startMS,
			EndMS:     endMS,
			T0MS:      t0MS,
			T1MS:      time.Now().UnixMilli(),
		}
		select {
		case s.chunks <- chunk:
		case <-s.ctx.Done():
			return
		}
	}
}
