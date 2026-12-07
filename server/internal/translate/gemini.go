package translate

import (
	"bufio"
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"
)

// GeminiTranslator calls Gemini REST streamGenerateContent?alt=sse with zero third-party SDK dependencies.
type GeminiTranslator struct {
	apiKey string
	model  string
	client *http.Client
}

func NewGeminiTranslator(apiKey, model string) *GeminiTranslator {
	if strings.TrimSpace(model) == "" {
		model = "gemini-2.5-flash-lite"
	}
	return &GeminiTranslator{
		apiKey: strings.TrimSpace(apiKey),
		model:  strings.TrimSpace(model),
		client: &http.Client{
			Timeout: 15 * time.Second,
		},
	}
}

func (g *GeminiTranslator) Name() string {
	return "gemini:" + g.model
}

type geminiRequest struct {
	SystemInstruction *geminiContent  `json:"systemInstruction,omitempty"`
	Contents          []geminiContent `json:"contents"`
	GenerationConfig  geminiGenConfig `json:"generationConfig"`
}

type geminiContent struct {
	Role  string       `json:"role,omitempty"`
	Parts []geminiPart `json:"parts"`
}

type geminiPart struct {
	Text string `json:"text"`
}

type geminiThinkingConfig struct {
	ThinkingBudget int `json:"thinkingBudget"`
}

type geminiGenConfig struct {
	Temperature     float64               `json:"temperature"`
	MaxOutputTokens int                   `json:"maxOutputTokens"`
	ThinkingConfig  *geminiThinkingConfig `json:"thinkingConfig,omitempty"`
}

type geminiStreamChunk struct {
	Candidates []struct {
		Content struct {
			Parts []struct {
				Text string `json:"text"`
			} `json:"parts"`
		} `json:"content"`
	} `json:"candidates"`
}

func (g *GeminiTranslator) TranslateStream(ctx context.Context, req Request, onToken func(accumulated string)) (string, error) {
	if g.apiKey == "" {
		return "", errors.New("GEMINI_API_KEY is not configured")
	}

	genCfg := geminiGenConfig{
		Temperature:     0.1,
		MaxOutputTokens: 256,
	}
	// Disable thinking tokens on Gemini 2.5 models for lowest possible TTFT (<200ms).
	if strings.Contains(g.model, "2.5") {
		genCfg.ThinkingConfig = &geminiThinkingConfig{ThinkingBudget: 0}
	}

	payload := geminiRequest{
		SystemInstruction: &geminiContent{
			Parts: []geminiPart{{Text: BuildSystemPrompt(req.SourceLang, req.TargetLang, req.Glossary)}},
		},
		Contents: []geminiContent{
			{
				Role:  "user",
				Parts: []geminiPart{{Text: BuildUserPrompt(req)}},
			},
		},
		GenerationConfig: genCfg,
	}

	body, err := json.Marshal(payload)
	if err != nil {
		return "", err
	}

	var endpoint string
	if strings.HasPrefix(g.apiKey, "AQ.") {
		// Google Vertex AI Express Mode API key
		endpoint = fmt.Sprintf(
			"https://aiplatform.googleapis.com/v1/publishers/google/models/%s:streamGenerateContent?alt=sse&key=%s",
			g.model,
			g.apiKey,
		)
	} else {
		// Google AI Studio API key
		endpoint = fmt.Sprintf(
			"https://generativelanguage.googleapis.com/v1beta/models/%s:streamGenerateContent?alt=sse&key=%s",
			g.model,
			g.apiKey,
		)
	}

	httpReq, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(body))
	if err != nil {
		return "", err
	}
	httpReq.Header.Set("Content-Type", "application/json")
	httpReq.Header.Set("Accept", "text/event-stream")

	resp, err := g.client.Do(httpReq)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		errBody, _ := io.ReadAll(io.LimitReader(resp.Body, 2048))
		return "", fmt.Errorf("gemini api %d: %s", resp.StatusCode, strings.TrimSpace(string(errBody)))
	}

	var acc strings.Builder
	scanner := bufio.NewScanner(resp.Body)
	scanner.Buffer(make([]byte, 0, 16*1024), 512*1024)

	for scanner.Scan() {
		if ctx.Err() != nil {
			return "", ctx.Err()
		}
		line := strings.TrimSpace(scanner.Text())
		if !strings.HasPrefix(line, "data:") {
			continue
		}
		raw := strings.TrimSpace(strings.TrimPrefix(line, "data:"))
		if raw == "" || raw == "[DONE]" {
			continue
		}
		var chunk geminiStreamChunk
		if err := json.Unmarshal([]byte(raw), &chunk); err != nil {
			continue
		}
		for _, cand := range chunk.Candidates {
			for _, part := range cand.Content.Parts {
				if part.Text == "" {
					continue
				}
				acc.WriteString(part.Text)
				cleaned := cleanSubtitle(acc.String())
				if cleaned != "" && onToken != nil {
					onToken(cleaned)
				}
			}
		}
	}
	if err := scanner.Err(); err != nil && ctx.Err() == nil {
		return "", err
	}

	return cleanSubtitle(acc.String()), nil
}

func cleanSubtitle(s string) string {
	s = strings.ReplaceAll(s, "\r\n", " ")
	s = strings.ReplaceAll(s, "\n", " ")
	s = strings.TrimSpace(s)
	s = strings.Trim(s, `"'`)
	return strings.TrimSpace(s)
}
