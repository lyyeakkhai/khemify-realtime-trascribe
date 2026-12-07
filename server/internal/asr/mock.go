package asr

import (
	"context"
	"fmt"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"khemify-live/internal/vad"
)

type mockPhrase struct {
	source      string
	translation string
}

// Realistic Khmer-English code-switched business meeting utterances for live demos & benchmarks.
var demoPhrases = []mockPhrase{
	{
		source:      "សួស្តីអ្នកទាំងអស់គ្នា អរគុណដែលបានចូលរួម product review ថ្ងៃនេះ",
		translation: "Hello everyone, thank you for joining today's product review.",
	},
	{
		source:      "សូមពិនិត្យ contract ជាមួយ legal team ព្រឹកស្អែកផង",
		translation: "Please review the contract with the legal team tomorrow morning.",
	},
	{
		source:      "យើងត្រូវ sync ជាមួយ Bakong API team មុនពេល launch Q3",
		translation: "We need to sync with the Bakong API team before the Q3 launch.",
	},
	{
		source:      "latency ឥឡូវនេះធ្លាក់មកក្រោម 800 milliseconds ហើយ client សប្បាយចិត្តណាស់",
		translation: "Latency is now below 800 milliseconds, and the client is very happy.",
	},
	{
		source:      "សូមផ្ញើ updated slide deck និង budget forecast មកមុនម៉ោង 5 ល្ងាច",
		translation: "Please send the updated slide deck and budget forecast before 5 PM.",
	},
	{
		source:      "សម្រាប់ enterprise deployment យើងអាច run single Go binary លើ local server បាន",
		translation: "For enterprise deployment, we can run a single Go binary on a local server.",
	},
	{
		source:      "ប្រសិនបើមានបញ្ហា network drop សូមឲ្យ system auto-reconnect ដោយមិនបាត់ timestamps ទេ",
		translation: "If there is a network drop, the system should auto-reconnect without losing timestamps.",
	},
	{
		source:      "បន្ទាប់ពីបញ្ចប់ meeting យើងអាច export file SRT ភ្លាមៗសម្រាប់ video team",
		translation: "After the meeting ends, we can export the SRT file immediately for the video team.",
	},
}

// LookupMockTranslation returns a clean reference translation for demo phrases when using the mock translator.
func LookupMockTranslation(source string) (string, bool) {
	s := strings.TrimSpace(source)
	for _, p := range demoPhrases {
		if p.source == s {
			return p.translation, true
		}
		// Partial prefix match for streaming clauses
		if strings.HasPrefix(p.source, s) && len(s) > 0 {
			ratio := float64(len([]rune(s))) / float64(len([]rune(p.source)))
			words := strings.Fields(p.translation)
			take := int(float64(len(words)) * ratio)
			if take < 1 {
				take = 1
			}
			if take > len(words) {
				take = len(words)
			}
			return strings.Join(words[:take], " "), true
		}
	}
	return "", false
}

// MockProvider simulates Smean Live Streaming ASR driven by real incoming PCM audio energy.
type MockProvider struct{}

func NewMockProvider() *MockProvider {
	return &MockProvider{}
}

func (p *MockProvider) Name() string {
	return "mock"
}

func (p *MockProvider) OpenStream(ctx context.Context, roomID string) (Stream, error) {
	s := &mockStream{
		roomID: roomID,
		chunks: make(chan Chunk, 64),
		done:   make(chan struct{}),
	}
	go s.watchSilence(ctx)
	return s, nil
}

type mockStream struct {
	roomID string
	chunks chan Chunk
	done   chan struct{}

	mu           sync.Mutex
	closed       bool
	segCounter   atomic.Int64
	phraseIdx    int
	wordIdx      int
	activeSegID  string
	segStartMS   int64
	lastRelMS    int64
	lastT0MS     int64
	lastEmitAt   time.Time
	lastVoiceAt  time.Time
	activeWords  []string
	inUtterance  bool
}

func (s *mockStream) Chunks() <-chan Chunk {
	return s.chunks
}

func (s *mockStream) SendAudio(_ context.Context, pcm []byte, t0MS int64, sessionRelMS int64) error {
	db := vad.ComputeDBFS(pcm)
	now := time.Now()

	s.mu.Lock()
	defer s.mu.Unlock()
	if s.closed {
		return nil
	}

	s.lastRelMS = sessionRelMS
	s.lastT0MS = t0MS

	// Voice activity threshold for mock simulation: respond to real speech or non-silent WAV input.
	if db < -52.0 {
		return nil
	}
	s.lastVoiceAt = now

	if !s.inUtterance {
		s.inUtterance = true
		n := s.segCounter.Add(1)
		s.activeSegID = fmt.Sprintf("seg_%04d", n)
		s.segStartMS = sessionRelMS
		phrase := demoPhrases[s.phraseIdx%len(demoPhrases)]
		s.activeWords = strings.Fields(phrase.source)
		s.wordIdx = 0
		s.lastEmitAt = time.Time{}
	}

	// Emit progressive interim chunks roughly every 220 ms (simulating realistic Smean streaming cadence).
	if !s.lastEmitAt.IsZero() && now.Sub(s.lastEmitAt) < 220*time.Millisecond {
		return nil
	}

	s.wordIdx++
	s.lastEmitAt = now
	if s.wordIdx >= len(s.activeWords) {
		s.emitLocked(true, now)
		return nil
	}
	s.emitLocked(false, now)
	return nil
}

func (s *mockStream) SetLanguage(_ context.Context, _ string) error {
	return nil
}

func (s *mockStream) Flush(_ context.Context) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.closed || !s.inUtterance || s.wordIdx == 0 {
		return nil
	}
	s.emitLocked(true, time.Now())
	return nil
}

func (s *mockStream) Close() error {
	s.mu.Lock()
	if s.closed {
		s.mu.Unlock()
		return nil
	}
	s.closed = true
	close(s.done)
	close(s.chunks)
	s.mu.Unlock()
	return nil
}

func (s *mockStream) watchSilence(ctx context.Context) {
	ticker := time.NewTicker(150 * time.Millisecond)
	defer ticker.Stop()

	for {
		select {
		case <-ctx.Done():
			_ = s.Close()
			return
		case <-s.done:
			return
		case now := <-ticker.C:
			s.mu.Lock()
			if !s.closed && s.inUtterance && s.wordIdx > 0 && !s.lastVoiceAt.IsZero() && now.Sub(s.lastVoiceAt) >= 850*time.Millisecond {
				s.emitLocked(true, now)
			}
			s.mu.Unlock()
		}
	}
}

func (s *mockStream) emitLocked(isFinal bool, now time.Time) {
	count := s.wordIdx
	if count > len(s.activeWords) {
		count = len(s.activeWords)
	}
	if count == 0 {
		return
	}
	text := strings.Join(s.activeWords[:count], " ")
	endMS := s.lastRelMS
	if endMS <= s.segStartMS {
		endMS = s.segStartMS + 400
	}

	// Simulate realistic ASR processing latency (t1 is ~now, right after t0).
	t0 := s.lastT0MS
	t1 := now.UnixMilli()
	if t0 == 0 || t1 < t0 {
		t0 = t1
	}

	chunk := Chunk{
		SegmentID: s.activeSegID,
		IsFinal:   isFinal,
		Speaker:   "",
		Text:      text,
		StartMS:   s.segStartMS,
		EndMS:     endMS,
		T0MS:      t0,
		T1MS:      t1,
	}

	select {
	case s.chunks <- chunk:
	default:
	}

	if isFinal {
		s.inUtterance = false
		s.phraseIdx++
		s.wordIdx = 0
		s.activeWords = nil
		s.activeSegID = ""
	}
}
