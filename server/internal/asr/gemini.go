package asr

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"math"
	"net/http"
	"strings"
	"sync"
	"time"
)

const (
	geminiSampleRate       = 16000
	geminiBytesPerMS       = 32 // 16000 Hz * 2 bytes / 1000
	geminiSpeechThreshDB   = -43.0
	geminiPreRollBytes     = 300 * geminiBytesPerMS  // 300 ms pre-roll
	geminiMinSpeechBytes   = 350 * geminiBytesPerMS  // ignore <350 ms clicks
	geminiSilenceFlushMS   = 650                     // finalize after 650 ms pause
	geminiMaxUtteranceMS   = 8500                    // force commit every 8.5 s on continuous speech
	geminiInterimEveryMS   = 1300                    // stream live partial every 1.3 s while speaking
	geminiHTTPTimeout      = 12 * time.Second
)

// GeminiAudioProvider implements real-time speech-to-text using Gemini's native audio
// understanding over REST (works with BOTH Vertex AI Express AQ.* keys and AI Studio AIza* keys).
type GeminiAudioProvider struct {
	apiKey string
	model  string
}

func NewGeminiAudioProvider(apiKey, model string) *GeminiAudioProvider {
	if strings.TrimSpace(model) == "" {
		model = "gemini-3.5-flash-lite"
	}
	return &GeminiAudioProvider{
		apiKey: strings.TrimSpace(apiKey),
		model:  strings.TrimSpace(model),
	}
}

func (p *GeminiAudioProvider) Name() string {
	return "gemini-asr:" + p.model
}

func (p *GeminiAudioProvider) OpenStream(ctx context.Context, roomID string) (Stream, error) {
	if p.apiKey == "" {
		return nil, fmt.Errorf("GEMINI_API_KEY is required for ASR_PROVIDER=gemini")
	}
	sCtx, cancel := context.WithCancel(ctx)
	s := &geminiAudioStream{
		roomID: roomID,
		apiKey: p.apiKey,
		model:  p.model,
		lang:   "auto",
		client: &http.Client{Timeout: geminiHTTPTimeout},
		ctx:    sCtx,
		cancel: cancel,
		chunks: make(chan Chunk, 64),
		segSeq: 1,
	}
	return s, nil
}

type geminiAudioStream struct {
	roomID string
	apiKey string
	model  string
	client *http.Client

	ctx    context.Context
	cancel context.CancelFunc
	chunks chan Chunk

	mu                sync.Mutex
	closed            bool
	lang              string
	preRoll           []byte
	speechBuf         []byte
	inSpeech          bool
	speechStartRelMS  int64
	speechStartT0MS   int64
	lastVoiceRelMS    int64
	lastRelMS         int64
	lastT0MS          int64
	lastInterimAt     time.Time
	interimInFlight   bool
	segSeq            int
	pendingJobs       sync.WaitGroup
}

func (s *geminiAudioStream) Chunks() <-chan Chunk {
	return s.chunks
}

func (s *geminiAudioStream) SetLanguage(_ context.Context, lang string) error {
	s.mu.Lock()
	defer s.mu.Unlock()
	if strings.TrimSpace(lang) != "" {
		s.lang = strings.ToLower(strings.TrimSpace(lang))
	}
	return nil
}

func (s *geminiAudioStream) SendAudio(_ context.Context, pcm []byte, t0MS int64, sessionRelMS int64) error {
	if len(pcm) == 0 {
		return nil
	}

	db := pcmRMSdB(pcm)
	isVoice := db >= geminiSpeechThreshDB

	var interimPCM []byte
	var interimSegID string
	var interimStartMS, interimEndMS, interimT0 int64
	var interimLang string

	var finalPCM []byte
	var finalSegID string
	var finalStartMS, finalEndMS, finalT0 int64
	var finalLang string

	s.mu.Lock()
	if s.closed {
		s.mu.Unlock()
		return nil
	}
	s.lastRelMS = sessionRelMS
	s.lastT0MS = t0MS

	if !s.inSpeech {
		// Keep rolling pre-roll so word onsets aren't clipped.
		s.preRoll = append(s.preRoll, pcm...)
		if len(s.preRoll) > geminiPreRollBytes {
			s.preRoll = append([]byte(nil), s.preRoll[len(s.preRoll)-geminiPreRollBytes:]...)
		}

		if isVoice {
			s.inSpeech = true
			s.speechStartRelMS = sessionRelMS
			if s.speechStartRelMS > 250 {
				s.speechStartRelMS -= 250
			}
			s.speechStartT0MS = t0MS
			s.lastVoiceRelMS = sessionRelMS
			s.lastInterimAt = time.Now()
			s.speechBuf = make([]byte, 0, len(s.preRoll)+len(pcm)+32768)
			s.speechBuf = append(s.speechBuf, s.preRoll...)
			s.preRoll = nil
		}
	} else {
		s.speechBuf = append(s.speechBuf, pcm...)
		if isVoice {
			s.lastVoiceRelMS = sessionRelMS
		}

		utteranceMS := int64(len(s.speechBuf) / geminiBytesPerMS)
		silenceMS := sessionRelMS - s.lastVoiceRelMS

		shouldFinalize := (silenceMS >= geminiSilenceFlushMS && len(s.speechBuf) >= geminiMinSpeechBytes) ||
			utteranceMS >= geminiMaxUtteranceMS

		if shouldFinalize {
			finalPCM = append([]byte(nil), s.speechBuf...)
			finalSegID = fmt.Sprintf("seg_%04d", s.segSeq)
			finalStartMS = s.speechStartRelMS
			finalEndMS = sessionRelMS
			finalT0 = s.lastT0MS
			finalLang = s.lang

			s.segSeq++
			s.speechBuf = nil
			s.inSpeech = false
			s.preRoll = nil
		} else if !s.interimInFlight &&
			len(s.speechBuf) >= 600*geminiBytesPerMS &&
			time.Since(s.lastInterimAt) >= geminiInterimEveryMS*time.Millisecond {
			s.interimInFlight = true
			s.lastInterimAt = time.Now()
			interimPCM = append([]byte(nil), s.speechBuf...)
			interimSegID = fmt.Sprintf("seg_%04d", s.segSeq)
			interimStartMS = s.speechStartRelMS
			interimEndMS = sessionRelMS
			interimT0 = t0MS
			interimLang = s.lang
		}
	}
	s.mu.Unlock()

	if len(interimPCM) > 0 {
		s.pendingJobs.Add(1)
		go func() {
			defer s.pendingJobs.Done()
			defer func() {
				s.mu.Lock()
				s.interimInFlight = false
				s.mu.Unlock()
			}()
			s.transcribeAndEmit(interimPCM, interimSegID, false, interimStartMS, interimEndMS, interimT0, interimLang)
		}()
	}

	if len(finalPCM) > 0 {
		s.pendingJobs.Add(1)
		go func() {
			defer s.pendingJobs.Done()
			s.transcribeAndEmit(finalPCM, finalSegID, true, finalStartMS, finalEndMS, finalT0, finalLang)
		}()
	}

	return nil
}

func (s *geminiAudioStream) Flush(_ context.Context) error {
	s.mu.Lock()
	if s.closed || !s.inSpeech || len(s.speechBuf) < geminiMinSpeechBytes {
		s.speechBuf = nil
		s.inSpeech = false
		s.mu.Unlock()
		return nil
	}
	finalPCM := append([]byte(nil), s.speechBuf...)
	finalSegID := fmt.Sprintf("seg_%04d", s.segSeq)
	finalStartMS := s.speechStartRelMS
	finalEndMS := s.lastRelMS
	if finalEndMS <= finalStartMS {
		finalEndMS = finalStartMS + int64(len(finalPCM)/geminiBytesPerMS)
	}
	finalT0 := s.lastT0MS
	if finalT0 == 0 {
		finalT0 = time.Now().UnixMilli()
	}
	finalLang := s.lang

	s.segSeq++
	s.speechBuf = nil
	s.inSpeech = false
	s.preRoll = nil
	s.mu.Unlock()

	s.pendingJobs.Add(1)
	go func() {
		defer s.pendingJobs.Done()
		s.transcribeAndEmit(finalPCM, finalSegID, true, finalStartMS, finalEndMS, finalT0, finalLang)
	}()
	return nil
}

func (s *geminiAudioStream) Close() error {
	s.mu.Lock()
	if s.closed {
		s.mu.Unlock()
		return nil
	}
	s.closed = true
	s.mu.Unlock()

	// Wait briefly for any in-flight final transcription to finish before closing chunks channel.
	done := make(chan struct{})
	go func() {
		s.pendingJobs.Wait()
		close(done)
	}()
	select {
	case <-done:
	case <-time.After(1500 * time.Millisecond):
		s.cancel()
	}

	s.cancel()
	close(s.chunks)
	return nil
}

func (s *geminiAudioStream) transcribeAndEmit(
	pcm []byte,
	segID string,
	isFinal bool,
	startMS, endMS, t0MS int64,
	lang string,
) {
	// Skip near-silent segments so Gemini never hallucinates on room hum.
	if pcmRMSdB(pcm) < geminiSpeechThreshDB-2.0 {
		return
	}

	text, err := TranscribePCMWithGemini(s.ctx, s.client, s.apiKey, s.model, pcm, lang)
	if err != nil {
		if s.ctx.Err() == nil {
			log.Printf("[asr/gemini:%s] transcribe error (seg=%s final=%v): %v", s.roomID, segID, isFinal, err)
		}
		return
	}
	text = cleanTranscriptText(text)
	if text == "" {
		return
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

	s.mu.Lock()
	closed := s.closed
	s.mu.Unlock()
	if closed {
		return
	}

	select {
	case s.chunks <- chunk:
	case <-s.ctx.Done():
	}
}

// TranscribePCMWithGemini wraps 16 kHz mono 16-bit LE PCM in a WAV header and calls Gemini generateContent.
// Automatically routes AQ.* keys to Vertex AI Express Mode and other keys to Google AI Studio.
func TranscribePCMWithGemini(
	ctx context.Context,
	client *http.Client,
	apiKey string,
	model string,
	pcm []byte,
	lang string,
) (string, error) {
	wavBytes := wrapPCMAsWAV(pcm, geminiSampleRate, 1, 16)
	b64Audio := base64.StdEncoding.EncodeToString(wavBytes)

	langInstruction := buildASRLanguageInstruction(lang)

	reqBody := map[string]any{
		"systemInstruction": map[string]any{
			"parts": []map[string]string{
				{
					"text": "You are a real-time speech-to-text transcriber for live meetings. " +
						langInstruction +
						" Output ONLY the verbatim spoken words as a single clean line. " +
						"Do not translate, do not explain, do not add timestamps or speaker labels. " +
						"If there is no clear human speech (only silence, breath, keyboard clicks, or background noise), return an empty string.",
				},
			},
		},
		"contents": []map[string]any{
			{
				"role": "user",
				"parts": []map[string]any{
					{
						"inlineData": map[string]string{
							"mimeType": "audio/wav",
							"data":     b64Audio,
						},
					},
					{
						"text": "Transcribe the spoken words verbatim. Return nothing if silent.",
					},
				},
			},
		},
		"generationConfig": map[string]any{
			"temperature":     0.0,
			"maxOutputTokens": 256,
		},
	}

	payload, err := json.Marshal(reqBody)
	if err != nil {
		return "", err
	}

	endpoint := fmt.Sprintf(
		"https://generativelanguage.googleapis.com/v1beta/models/%s:generateContent?key=%s",
		model,
		apiKey,
	)

	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, bytes.NewReader(payload))
	if err != nil {
		return "", err
	}
	req.Header.Set("Content-Type", "application/json")

	resp, err := client.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()

	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		errBytes, _ := io.ReadAll(io.LimitReader(resp.Body, 2048))
		return "", fmt.Errorf("gemini asr HTTP %d: %s", resp.StatusCode, strings.TrimSpace(string(errBytes)))
	}

	var parsed struct {
		Candidates []struct {
			Content struct {
				Parts []struct {
					Text string `json:"text"`
				} `json:"parts"`
			} `json:"content"`
		} `json:"candidates"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&parsed); err != nil {
		return "", err
	}

	var out strings.Builder
	for _, cand := range parsed.Candidates {
		for _, part := range cand.Content.Parts {
			out.WriteString(part.Text)
		}
	}
	return out.String(), nil
}

func buildASRLanguageInstruction(lang string) string {
	switch strings.ToLower(strings.TrimSpace(lang)) {
	case "km":
		return "The speaker is speaking Khmer (possibly with a few English loanwords). Transcribe Khmer in Khmer script."
	case "en":
		return "The speaker is speaking English. Transcribe in clean English."
	case "zh":
		return "The speaker is speaking Mandarin Chinese. Transcribe in Simplified Chinese."
	default:
		return "The speaker speaks Khmer, English, or Khmer-English code-switching in a business meeting. Write Khmer words in Khmer script and English words in Latin script."
	}
}

func cleanTranscriptText(raw string) string {
	s := strings.ReplaceAll(raw, "\r\n", " ")
	s = strings.ReplaceAll(s, "\n", " ")
	s = strings.TrimSpace(s)
	s = strings.Trim(s, `"'`)
	s = strings.TrimSpace(s)
	lower := strings.ToLower(s)
	switch lower {
	case "", "...", "[silence]", "(silence)", "[no speech]", "(no speech)", "[noise]", "(noise)", "[background noise]", "[music]", "(music)", "silence", "none":
		return ""
	}
	if strings.HasPrefix(lower, "[") && strings.HasSuffix(lower, "]") && len(lower) < 28 {
		return ""
	}
	return s
}

func wrapPCMAsWAV(pcm []byte, sampleRate, channels, bitsPerSample int) []byte {
	byteRate := sampleRate * channels * bitsPerSample / 8
	blockAlign := channels * bitsPerSample / 8
	dataSize := len(pcm)
	riffSize := 36 + dataSize

	buf := make([]byte, 44+dataSize)
	copy(buf[0:4], "RIFF")
	binary.LittleEndian.PutUint32(buf[4:8], uint32(riffSize))
	copy(buf[8:12], "WAVE")
	copy(buf[12:16], "fmt ")
	binary.LittleEndian.PutUint32(buf[16:20], 16) // PCM fmt chunk size
	binary.LittleEndian.PutUint16(buf[20:22], 1)  // AudioFormat = 1 (PCM)
	binary.LittleEndian.PutUint16(buf[22:24], uint16(channels))
	binary.LittleEndian.PutUint32(buf[24:28], uint32(sampleRate))
	binary.LittleEndian.PutUint32(buf[28:32], uint32(byteRate))
	binary.LittleEndian.PutUint16(buf[32:34], uint16(blockAlign))
	binary.LittleEndian.PutUint16(buf[34:36], uint16(bitsPerSample))
	copy(buf[36:40], "data")
	binary.LittleEndian.PutUint32(buf[40:44], uint32(dataSize))
	copy(buf[44:], pcm)
	return buf
}

func pcmRMSdB(pcm []byte) float64 {
	n := len(pcm) / 2
	if n == 0 {
		return -100.0
	}
	var sumSq float64
	for i := 0; i+1 < len(pcm); i += 2 {
		sample := int16(binary.LittleEndian.Uint16(pcm[i : i+2]))
		norm := float64(sample) / 32768.0
		sumSq += norm * norm
	}
	rms := math.Sqrt(sumSq / float64(n))
	if rms < 1e-6 {
		return -100.0
	}
	return 20.0 * math.Log10(rms)
}
