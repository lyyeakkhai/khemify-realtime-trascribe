package srt

import (
	"bufio"
	"bytes"
	"encoding/json"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"strings"
	"sync"
)

var utf8BOM = []byte{0xEF, 0xBB, 0xBF}

// FinalSegment represents a finalized subtitle cue persisted to disk.
type FinalSegment struct {
	SegmentID      string `json:"segment_id"`
	Speaker        string `json:"speaker,omitempty"`
	SourceText     string `json:"source_text"`
	TranslatedText string `json:"translated_text"`
	StartMS        int64  `json:"start_ms"`
	EndMS          int64  `json:"end_ms"`
}

// Writer asynchronously writes finalized segments to both a live bilingual .srt file
// and an append-only .jsonl log (used to render translated-only .srt on demand).
type Writer struct {
	roomID    string
	srtPath   string
	jsonlPath string
	ch        chan FinalSegment
	wg        sync.WaitGroup
	closeOnce sync.Once

	mu      sync.Mutex
	closed  bool
	count   int
	lastEnd int64
}

// NewWriter initializes an async SRT writer under <dataDir>/sessions/<roomId>.{srt,jsonl}.
func NewWriter(dataDir, roomID string) (*Writer, error) {
	sessionsDir := filepath.Join(dataDir, "sessions")
	if err := os.MkdirAll(sessionsDir, 0o755); err != nil {
		return nil, fmt.Errorf("create sessions dir: %w", err)
	}

	safeID := SanitizeRoomID(roomID)
	w := &Writer{
		roomID:    safeID,
		srtPath:   filepath.Join(sessionsDir, safeID+".srt"),
		jsonlPath: filepath.Join(sessionsDir, safeID+".jsonl"),
		ch:        make(chan FinalSegment, 256),
	}

	// Recover existing segment count if resuming a room with prior cues on disk.
	if existing, err := ReadSegments(w.jsonlPath); err == nil && len(existing) > 0 {
		w.count = len(existing)
		w.lastEnd = existing[len(existing)-1].EndMS
	}

	w.wg.Add(1)
	go w.loop()
	return w, nil
}

// Enqueue queues a finalized segment without blocking live broadcasts.
func (w *Writer) Enqueue(seg FinalSegment) {
	w.mu.Lock()
	closed := w.closed
	w.mu.Unlock()
	if closed {
		return
	}

	select {
	case w.ch <- seg:
	default:
		log.Printf("[srt:%s] channel full, dropping segment %s", w.roomID, seg.SegmentID)
	}
}

// Close flushes all pending segments to disk and stops the writer goroutine.
func (w *Writer) Close() {
	w.closeOnce.Do(func() {
		w.mu.Lock()
		w.closed = true
		close(w.ch)
		w.mu.Unlock()
	})
	w.wg.Wait()
}

// Paths returns the on-disk .srt and .jsonl paths.
func (w *Writer) Paths() (string, string) {
	return w.srtPath, w.jsonlPath
}

func (w *Writer) loop() {
	defer w.wg.Done()

	for seg := range w.ch {
		if err := w.appendSegment(seg); err != nil {
			log.Printf("[srt:%s] write error: %v", w.roomID, err)
		}
	}
}

func (w *Writer) appendSegment(seg FinalSegment) error {
	translated := strings.TrimSpace(seg.TranslatedText)
	source := strings.TrimSpace(seg.SourceText)
	if translated == "" && source == "" {
		return nil
	}

	// Enforce monotonic, valid SubRip timestamps.
	if seg.StartMS < 0 {
		seg.StartMS = 0
	}
	if w.count > 0 && seg.StartMS < w.lastEnd {
		seg.StartMS = w.lastEnd
	}
	if seg.EndMS <= seg.StartMS {
		seg.EndMS = seg.StartMS + 1200
	}
	w.count++
	w.lastEnd = seg.EndMS
	idx := w.count

	seg.TranslatedText = translated
	seg.SourceText = source

	// 1. Append to bilingual .srt (with UTF-8 BOM if newly created).
	if err := ensureSRTFileWithBOM(w.srtPath); err != nil {
		return err
	}
	f, err := os.OpenFile(w.srtPath, os.O_APPEND|os.O_WRONLY, 0o644)
	if err != nil {
		return err
	}
	block := FormatBlock(idx, seg, true)
	_, writeErr := f.WriteString(block)
	closeErr := f.Close()
	if writeErr != nil {
		return writeErr
	}
	if closeErr != nil {
		return closeErr
	}

	// 2. Append to .jsonl for format flexibility (e.g. ?bilingual=false).
	jf, err := os.OpenFile(w.jsonlPath, os.O_CREATE|os.O_APPEND|os.O_WRONLY, 0o644)
	if err != nil {
		return err
	}
	raw, err := json.Marshal(seg)
	if err != nil {
		_ = jf.Close()
		return err
	}
	_, jWriteErr := jf.Write(append(raw, '\n'))
	jCloseErr := jf.Close()
	if jWriteErr != nil {
		return jWriteErr
	}
	return jCloseErr
}

func ensureSRTFileWithBOM(path string) error {
	info, err := os.Stat(path)
	if err == nil && info.Size() > 0 {
		return nil
	}
	f, err := os.OpenFile(path, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o644)
	if err != nil {
		return err
	}
	_, wErr := f.Write(utf8BOM)
	cErr := f.Close()
	if wErr != nil {
		return wErr
	}
	return cErr
}

// FormatSRTTime formats milliseconds into SubRip HH:MM:SS,mmm format.
func FormatSRTTime(ms int64) string {
	if ms < 0 {
		ms = 0
	}
	hours := ms / 3600000
	ms %= 3600000
	minutes := ms / 60000
	ms %= 60000
	seconds := ms / 1000
	millis := ms % 1000
	return fmt.Sprintf("%02d:%02d:%02d,%03d", hours, minutes, seconds, millis)
}

// FormatBlock renders a single SubRip cue block.
func FormatBlock(index int, seg FinalSegment, bilingual bool) string {
	var b strings.Builder
	fmt.Fprintf(&b, "%d\n%s --> %s\n", index, FormatSRTTime(seg.StartMS), FormatSRTTime(seg.EndMS))

	primary := strings.TrimSpace(seg.TranslatedText)
	secondary := strings.TrimSpace(seg.SourceText)
	if primary == "" {
		primary = secondary
		secondary = ""
	}
	if seg.Speaker != "" {
		fmt.Fprintf(&b, "%s: %s\n", seg.Speaker, primary)
	} else {
		fmt.Fprintf(&b, "%s\n", primary)
	}
	if bilingual && secondary != "" && !strings.EqualFold(secondary, primary) {
		fmt.Fprintf(&b, "%s\n", secondary)
	}
	b.WriteByte('\n')
	return b.String()
}

// RenderSRT builds a complete UTF-8 BOM SubRip payload from disk for a room.
func RenderSRT(dataDir, roomID string, bilingual bool) ([]byte, error) {
	safeID := SanitizeRoomID(roomID)
	sessionsDir := filepath.Join(dataDir, "sessions")
	srtPath := filepath.Join(sessionsDir, safeID+".srt")
	jsonlPath := filepath.Join(sessionsDir, safeID+".jsonl")

	// Fast path: if bilingual requested and live .srt exists, serve directly.
	if bilingual {
		if data, err := os.ReadFile(srtPath); err == nil && len(data) > 0 {
			return data, nil
		}
	}

	segments, err := ReadSegments(jsonlPath)
	if err != nil {
		return nil, err
	}
	if len(segments) == 0 {
		return nil, os.ErrNotExist
	}

	return RenderFromSegments(segments, bilingual), nil
}

// RenderFromSegments renders a UTF-8 BOM SubRip payload from an in-memory or database segment list.
func RenderFromSegments(segments []FinalSegment, bilingual bool) []byte {
	var buf bytes.Buffer
	buf.Write(utf8BOM)
	for i, seg := range segments {
		buf.WriteString(FormatBlock(i+1, seg, bilingual))
	}
	return buf.Bytes()
}

// ReadSegments reads all persisted FinalSegments from a room's .jsonl file.
func ReadSegments(jsonlPath string) ([]FinalSegment, error) {
	f, err := os.Open(jsonlPath)
	if err != nil {
		return nil, err
	}
	defer f.Close()

	var out []FinalSegment
	scanner := bufio.NewScanner(f)
	scanner.Buffer(make([]byte, 0, 64*1024), 1024*1024)
	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if line == "" {
			continue
		}
		var seg FinalSegment
		if err := json.Unmarshal([]byte(line), &seg); err == nil {
			out = append(out, seg)
		}
	}
	if err := scanner.Err(); err != nil {
		return nil, err
	}
	return out, nil
}

// SanitizeRoomID ensures roomId is safe for file paths.
func SanitizeRoomID(roomID string) string {
	var b strings.Builder
	for _, r := range roomID {
		if (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') || r == '-' || r == '_' {
			b.WriteRune(r)
		} else {
			b.WriteByte('_')
		}
	}
	s := strings.Trim(b.String(), "_")
	if s == "" {
		return "session"
	}
	return s
}
