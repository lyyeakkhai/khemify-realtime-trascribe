package asr

import "context"

// Chunk represents an interim or finalized transcript event emitted by an ASR stream.
type Chunk struct {
	SegmentID string
	IsFinal   bool
	Speaker   string
	Text      string
	StartMS   int64 // relative to sessionStartTime
	EndMS     int64 // relative to sessionStartTime
	T0MS      int64 // epoch ms when the corresponding audio chunk hit the server
	T1MS      int64 // epoch ms when the ASR chunk was received by the server
}

// Stream represents a live bidirectional streaming ASR session for one room.
type Stream interface {
	// SendAudio forwards a raw 16 kHz, 16-bit mono PCM chunk along with its server ingest timestamp (t0MS)
	// and session-relative audio clock (sessionRelMS).
	SendAudio(ctx context.Context, pcm []byte, t0MS int64, sessionRelMS int64) error
	// SetLanguage updates the active spoken language hint on the upstream ASR stream.
	SetLanguage(ctx context.Context, lang string) error
	// Chunks returns a channel of interim and finalized ASR chunks. Closed when the stream ends.
	Chunks() <-chan Chunk
	// Flush signals an utterance boundary (e.g. on Pause/Stop) to finalize any open hypothesis.
	Flush(ctx context.Context) error
	// Close terminates the upstream ASR stream and releases resources.
	Close() error
}

// Provider opens new streaming ASR sessions.
type Provider interface {
	Name() string
	OpenStream(ctx context.Context, roomID string) (Stream, error)
}
