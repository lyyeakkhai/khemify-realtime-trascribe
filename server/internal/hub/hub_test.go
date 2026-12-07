package hub_test

import (
	"context"
	"encoding/binary"
	"encoding/json"
	"math"
	"strings"
	"testing"
	"time"

	"khemify-live/internal/asr"
	"khemify-live/internal/config"
	"khemify-live/internal/hub"
	"khemify-live/internal/protocol"
	"khemify-live/internal/srt"
	"khemify-live/internal/translate"
)

func makeVoicedPCM(ms int) []byte {
	samples := ms * 16
	out := make([]byte, samples*2)
	for i := 0; i < samples; i++ {
		v := int16(0.3 * math.Sin(2*math.Pi*300*float64(i)/16000.0) * 32767)
		binary.LittleEndian.PutUint16(out[i*2:i*2+2], uint16(v))
	}
	return out
}

func TestRoomPipelineStreamingReplayAndSRT(t *testing.T) {
	tmpDir := t.TempDir()
	cfg := config.Load()
	cfg.DataDir = tmpDir
	cfg.ClausePauseMS = 200
	cfg.PartialThrottleMS = 300
	cfg.PartialWordDelta = 3

	h := hub.NewHub(cfg, asr.NewMockProvider(), translate.NewMockTranslator())
	defer h.Shutdown()

	room, err := h.CreateOrUpdate("demo-test", "Weekly Product Sync", "google_meet", "Bakong, Khemify", "km-en", "en")
	if err != nil {
		t.Fatalf("CreateOrUpdate failed: %v", err)
	}

	screen := &hub.Client{ID: "screen-1", Send: make(chan []byte, 64)}
	room.RegisterScreen(screen)
	defer room.UnregisterScreen(screen)

	ingest := &hub.Client{ID: "ingest-1", Send: make(chan []byte, 64)}
	seq, ctx, err := room.AttachIngest(context.Background(), ingest)
	if err != nil {
		t.Fatalf("AttachIngest failed: %v", err)
	}

	// Stream voiced PCM frames for ~2.2 seconds to produce partials + a finalized segment.
	pcm := makeVoicedPCM(30)
	for i := 0; i < 60; i++ {
		if err := room.HandleAudioFrame(ctx, seq, pcm); err != nil {
			t.Fatalf("HandleAudioFrame: %v", err)
		}
		time.Sleep(35 * time.Millisecond)
	}

	// Stop session to flush and write .srt.
	room.StopSession(context.Background())

	var sawPartial, sawFinal bool
	deadline := time.After(2 * time.Second)
DrainLoop:
	for {
		select {
		case raw := <-screen.Send:
			var sub protocol.SubtitleMessage
			if err := json.Unmarshal(raw, &sub); err == nil && sub.Type == protocol.TypeSubtitle {
				if sub.Status == protocol.SubtitlePartial {
					sawPartial = true
				}
				if sub.Status == protocol.SubtitleFinal && sub.TranslatedText != "" {
					sawFinal = true
				}
			}
		case <-deadline:
			break DrainLoop
		default:
			if sawPartial && sawFinal {
				break DrainLoop
			}
			time.Sleep(20 * time.Millisecond)
		}
	}

	if !sawPartial || !sawFinal {
		t.Fatalf("expected both partial (%v) and final (%v) subtitle messages", sawPartial, sawFinal)
	}

	// Verify late-joining screen gets replay history immediately.
	lateScreen := &hub.Client{ID: "screen-2", Send: make(chan []byte, 16)}
	room.RegisterScreen(lateScreen)
	var sawReplay bool
	for len(lateScreen.Send) > 0 {
		raw := <-lateScreen.Send
		var sub protocol.SubtitleMessage
		if err := json.Unmarshal(raw, &sub); err == nil && sub.Type == protocol.TypeSubtitle && sub.Replay {
			sawReplay = true
		}
	}
	if !sawReplay {
		t.Fatalf("expected late-joining screen to receive replayed finalized subtitles")
	}

	// Verify bilingual and translated-only SRT exports (UTF-8 BOM + valid SubRip timestamps).
	room.Shutdown()
	bilingual, err := srt.RenderSRT(tmpDir, "demo-test", true)
	if err != nil {
		t.Fatalf("RenderSRT bilingual failed: %v", err)
	}
	if len(bilingual) < 3 || bilingual[0] != 0xEF || bilingual[1] != 0xBB || bilingual[2] != 0xBF {
		t.Fatalf("expected UTF-8 BOM in exported .srt")
	}
	if !strings.Contains(string(bilingual), " --> ") {
		t.Fatalf("expected SubRip arrow timestamp in .srt, got:\n%s", string(bilingual))
	}

	translatedOnly, err := srt.RenderSRT(tmpDir, "demo-test", false)
	if err != nil {
		t.Fatalf("RenderSRT translated-only failed: %v", err)
	}
	if !strings.Contains(string(translatedOnly), " --> ") {
		t.Fatalf("expected valid translated-only .srt")
	}
}
