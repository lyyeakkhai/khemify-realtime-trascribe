package asr

import (
	"context"
	"net/http"
	"os"
	"testing"
	"time"
)

func TestGeminiHelpers(t *testing.T) {
	pcm := make([]byte, 3200)
	wav := wrapPCMAsWAV(pcm, 16000, 1, 16)
	if len(wav) != 44+len(pcm) {
		t.Fatalf("expected wav length %d, got %d", 44+len(pcm), len(wav))
	}
	if string(wav[0:4]) != "RIFF" || string(wav[8:12]) != "WAVE" {
		t.Fatalf("invalid wav header")
	}
	if got := cleanTranscriptText(" [silence] "); got != "" {
		t.Fatalf("expected empty string for [silence], got %q", got)
	}
	if got := cleanTranscriptText("  សួស្តី team  "); got != "សួស្តី team" {
		t.Fatalf("unexpected cleaned text: %q", got)
	}
}

func TestLiveVertexAIGemini(t *testing.T) {
	wavPath := os.Getenv("LIVE_TEST_WAV")
	if wavPath == "" {
		t.Skip("set LIVE_TEST_WAV to run live Vertex AI audio test")
	}
	apiKey := os.Getenv("GEMINI_API_KEY")
	if apiKey == "" {
		t.Fatal("GEMINI_API_KEY not set")
	}

	raw, err := os.ReadFile(wavPath)
	if err != nil {
		t.Fatalf("read wav: %v", err)
	}
	if len(raw) <= 44 {
		t.Fatalf("wav too short: %d bytes", len(raw))
	}
	pcm := raw[44:]

	client := &http.Client{Timeout: 15 * time.Second}
	t0 := time.Now()
	text, err := TranscribePCMWithGemini(context.Background(), client, apiKey, "gemini-3.5-flash-lite", pcm, "auto")
	dur := time.Since(t0)
	if err != nil {
		t.Fatalf("REST ASR gemini-3.5-flash-lite FAILED (%v): %v", dur, err)
	}
	t.Logf("REST ASR gemini-3.5-flash-lite OK in %v -> %q", dur, cleanTranscriptText(text))

	// Also test Gemini Live Transcribe WebSocket (gemini-3.5-transcribe-live)!
	liveProv := NewGeminiLiveProvider(apiKey, "gemini-3.5-transcribe-live")
	liveCtx, cancel := context.WithTimeout(context.Background(), 12*time.Second)
	defer cancel()
	stream, err := liveProv.OpenStream(liveCtx, "live-smoke")
	if err != nil {
		t.Logf("LIVE WS open failed (non-fatal if model unavailable): %v", err)
		return
	}
	defer stream.Close()

	// Stream PCM in 100ms chunks
	chunkSize := 3200
	liveStart := time.Now()
	for i := 0; i < len(pcm); i += chunkSize {
		end := i + chunkSize
		if end > len(pcm) {
			end = len(pcm)
		}
		if err := stream.SendAudio(liveCtx, pcm[i:end], time.Now().UnixMilli(), int64(i/32)); err != nil {
			t.Logf("LIVE WS send failed: %v", err)
			return
		}
	}
	_ = stream.Flush(liveCtx)
	for {
		select {
		case ch, ok := <-stream.Chunks():
			if !ok {
				return
			}
			t.Logf("LIVE WS chunk (final=%v, %v): %q", ch.IsFinal, time.Since(liveStart), ch.Text)
			if ch.IsFinal {
				return
			}
		case <-time.After(5 * time.Second):
			t.Logf("LIVE WS finished waiting after 5s")
			return
		}
	}
}
