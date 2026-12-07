package translate

import (
	"context"
	"fmt"
	"strings"
	"sync"
)

// ContextPair stores one finalized source + translation pair for rolling context.
type ContextPair struct {
	Source      string
	Translation string
}

// Request carries everything needed to translate a live utterance or clause.
type Request struct {
	SourceText string
	SourceLang string
	TargetLang string
	Glossary   string
	Context    []ContextPair
	IsFinal    bool
}

// Translator streams translated tokens for a Khmer-English code-switched utterance.
type Translator interface {
	Name() string
	// TranslateStream invokes onToken as incremental text deltas arrive and returns the complete cleaned translation.
	TranslateStream(ctx context.Context, req Request, onToken func(accumulated string)) (string, error)
}

// ContextRing maintains the last N finalized (source, translation) pairs per room.
type ContextRing struct {
	mu    sync.RWMutex
	max   int
	items []ContextPair
}

func NewContextRing(max int) *ContextRing {
	if max <= 0 {
		max = 3
	}
	return &ContextRing{max: max}
}

func (r *ContextRing) Push(source, translation string) {
	source = strings.TrimSpace(source)
	translation = strings.TrimSpace(translation)
	if source == "" || translation == "" {
		return
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	r.items = append(r.items, ContextPair{Source: source, Translation: translation})
	if len(r.items) > r.max {
		r.items = r.items[len(r.items)-r.max:]
	}
}

func (r *ContextRing) Snapshot() []ContextPair {
	r.mu.RLock()
	defer r.mu.RUnlock()
	cp := make([]ContextPair, len(r.items))
	copy(cp, r.items)
	return cp
}

// LanguageName maps target language codes to human-readable prompt labels.
func LanguageName(code string) string {
	switch strings.ToLower(strings.TrimSpace(code)) {
	case "km", "kh", "khmer":
		return "Khmer"
	case "zh", "cn", "chinese":
		return "Simplified Chinese"
	case "same", "transcribe":
		return "the original spoken language (clean transcription only, do not translate)"
	default:
		return "English"
	}
}

// NormalizeSourceLang normalizes spoken input language modes.
func NormalizeSourceLang(code string) string {
	switch strings.ToLower(strings.TrimSpace(code)) {
	case "km", "kh", "khmer":
		return "km"
	case "en", "english":
		return "en"
	case "auto":
		return "auto"
	default:
		return "km-en"
	}
}

// NormalizeTargetLang normalizes user-supplied subtitle target language codes.
func NormalizeTargetLang(code string) string {
	switch strings.ToLower(strings.TrimSpace(code)) {
	case "km", "kh", "khmer":
		return "km"
	case "zh", "cn", "chinese":
		return "zh"
	case "same", "transcribe":
		return "same"
	default:
		return "en"
	}
}

// BuildSystemPrompt builds a tight, low-latency prompt for live subtitle translation.
func BuildSystemPrompt(sourceLang, targetLang, glossary string) string {
	srcNorm := NormalizeSourceLang(sourceLang)
	tgtNorm := NormalizeTargetLang(targetLang)
	langName := LanguageName(tgtNorm)

	srcDesc := "live Khmer-English code-switched speech"
	switch srcNorm {
	case "km":
		srcDesc = "live Khmer speech"
	case "en":
		srcDesc = "live English speech"
	case "auto":
		srcDesc = "live multilingual speech (auto-detected)"
	}

	var b strings.Builder
	fmt.Fprintf(&b, "You are a real-time conference subtitle editor and translator for %s.\n", srcDesc)
	if tgtNorm == "same" {
		b.WriteString("Clean up the speaker's latest line for live subtitles without translating it to another language.\n")
	} else {
		fmt.Fprintf(&b, "Translate the speaker's latest line into natural, concise %s suitable for live projection subtitles.\n", langName)
	}
	b.WriteString("Rules:\n")
	b.WriteString("- Output ONLY the final subtitle text. No quotes, no explanations, no prefixes.\n")
	b.WriteString("- Strip spoken filler words (um, uh, er, false starts, stutters) while preserving full meaning.\n")
	b.WriteString("- Keep technical/business terms natural and accurate.\n")
	b.WriteString("- Preserve exact spellings of names, organizations, and terms from the Event Glossary below.\n")
	if g := strings.TrimSpace(glossary); g != "" {
		b.WriteString("\nEvent Glossary:\n")
		b.WriteString(g)
		b.WriteByte('\n')
	}
	return b.String()
}

// BuildUserPrompt packages the 2-3 sentence rolling context and current utterance.
func BuildUserPrompt(req Request) string {
	var b strings.Builder
	if len(req.Context) > 0 {
		b.WriteString("Recent context (already shown, do not repeat):\n")
		for _, pair := range req.Context {
			fmt.Fprintf(&b, "- Source: %s\n  Subtitle: %s\n", pair.Source, pair.Translation)
		}
		b.WriteByte('\n')
	}
	b.WriteString("Translate now:\n")
	b.WriteString(strings.TrimSpace(req.SourceText))
	return b.String()
}
