package translate

import (
	"context"
	"strings"
	"time"

	"khemify-live/internal/asr"
)

// MockTranslator provides low-latency streaming translations for local development and tests
// when GEMINI_API_KEY is not configured.
type MockTranslator struct{}

func NewMockTranslator() *MockTranslator {
	return &MockTranslator{}
}

func (m *MockTranslator) Name() string {
	return "mock"
}

func (m *MockTranslator) TranslateStream(ctx context.Context, req Request, onToken func(accumulated string)) (string, error) {
	// Simulate realistic ~90ms TTFT for Gemini Flash-Lite.
	select {
	case <-ctx.Done():
		return "", ctx.Err()
	case <-time.After(90 * time.Millisecond):
	}

	full := synthesizeMockTranslation(req)
	words := strings.Fields(full)
	if len(words) == 0 {
		return "", nil
	}

	var acc strings.Builder
	for i, w := range words {
		if ctx.Err() != nil {
			return "", ctx.Err()
		}
		if i > 0 {
			acc.WriteByte(' ')
		}
		acc.WriteString(w)
		if onToken != nil {
			onToken(acc.String())
		}
		// Stream chunks smoothly (~18ms per word).
		if i < len(words)-1 {
			select {
			case <-ctx.Done():
				return "", ctx.Err()
			case <-time.After(18 * time.Millisecond):
			}
		}
	}

	return acc.String(), nil
}

func synthesizeMockTranslation(req Request) string {
	src := strings.TrimSpace(req.SourceText)
	if src == "" {
		return ""
	}
	lang := NormalizeTargetLang(req.TargetLang)
	if lang == "same" || lang == "km" {
		return src
	}
	if matched, ok := asr.LookupMockTranslation(src); ok {
		if lang == "zh" {
			return "[ZH] " + matched
		}
		return matched
	}
	if lang == "zh" {
		return "[ZH] " + src
	}
	return src
}
