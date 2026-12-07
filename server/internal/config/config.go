package config

import (
	"bufio"
	"os"
	"strconv"
	"strings"
)

// Config holds runtime configuration loaded from environment variables.
type Config struct {
	Port        string
	DataDir     string
	DatabaseURL string
	DirectURL   string
	CORSOrigins []string

	ASRProvider    string
	SmeanWSURL     string
	SmeanAPIKey    string
	VeajaWSURL     string
	GeminiASRModel string
	GeminiLiveModel string

	TranslatorProvider string
	GeminiAPIKey       string
	GeminiModel        string

	VADEnabled     bool
	VADThresholdDB float64
	VADPreRollMS   int
	VADHangoverMS  int

	ClausePauseMS     int
	PartialWordDelta  int
	PartialThrottleMS int
}

// Load reads configuration from environment variables with sensible local defaults.
// If a local .env file exists in the working directory, missing env vars are populated from it.
func Load() Config {
	loadDotEnv(".env")
	originsRaw := getEnv("CORS_ORIGINS", "https://khemify-realtime-trascribe.vercel.app,https://*.vercel.app,http://localhost:3000,http://127.0.0.1:3000")
	var origins []string
	for _, o := range strings.Split(originsRaw, ",") {
		o = strings.TrimSpace(o)
		if o != "" {
			origins = append(origins, o)
		}
	}

	return Config{
		Port:        getEnv("PORT", "8080"),
		DataDir:     getEnv("DATA_DIR", "./data"),
		DatabaseURL: getEnv("DATABASE_URL", ""),
		DirectURL:   getEnv("DIRECT_URL", ""),
		CORSOrigins: origins,

		ASRProvider:     strings.ToLower(getEnv("ASR_PROVIDER", "auto")),
		SmeanWSURL:      getEnv("SMEAN_WS_URL", ""),
		SmeanAPIKey:     getEnv("SMEAN_API_KEY", ""),
		VeajaWSURL:      getEnv("VEAJA_WS_URL", "ws://127.0.0.1:8090/ws/stream"),
		GeminiASRModel:  getEnv("GEMINI_ASR_MODEL", "gemini-3.5-flash-lite"),
		GeminiLiveModel: getEnv("GEMINI_LIVE_MODEL", "gemini-3.5-transcribe-live"),

		TranslatorProvider: strings.ToLower(getEnv("TRANSLATOR_PROVIDER", "gemini")),
		GeminiAPIKey:       getEnv("GEMINI_API_KEY", ""),
		GeminiModel:        getEnv("GEMINI_MODEL", "gemini-3.5-flash-lite"),

		VADEnabled:     getEnvBool("VAD_ENABLED", false),
		VADThresholdDB: getEnvFloat("VAD_THRESHOLD_DB", -42.0),
		VADPreRollMS:   getEnvInt("VAD_PREROLL_MS", 300),
		VADHangoverMS:  getEnvInt("VAD_HANGOVER_MS", 600),

		ClausePauseMS:     getEnvInt("CLAUSE_PAUSE_MS", 600),
		PartialWordDelta:  getEnvInt("PARTIAL_WORD_DELTA", 5),
		PartialThrottleMS: getEnvInt("PARTIAL_THROTTLE_MS", 1200),
	}
}

func getEnv(key, fallback string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	return fallback
}

func getEnvBool(key string, fallback bool) bool {
	v := strings.TrimSpace(strings.ToLower(os.Getenv(key)))
	if v == "" {
		return fallback
	}
	b, err := strconv.ParseBool(v)
	if err != nil {
		return fallback
	}
	return b
}

func getEnvInt(key string, fallback int) int {
	v := strings.TrimSpace(os.Getenv(key))
	if v == "" {
		return fallback
	}
	n, err := strconv.Atoi(v)
	if err != nil {
		return fallback
	}
	return n
}

func getEnvFloat(key string, fallback float64) float64 {
	v := strings.TrimSpace(os.Getenv(key))
	if v == "" {
		return fallback
	}
	f, err := strconv.ParseFloat(v, 64)
	if err != nil {
		return fallback
	}
	return f
}

func loadDotEnv(path string) {
	f, err := os.Open(path)
	if err != nil {
		return
	}
	defer f.Close()

	scanner := bufio.NewScanner(f)
	for scanner.Scan() {
		line := strings.TrimSpace(scanner.Text())
		if line == "" || strings.HasPrefix(line, "#") {
			continue
		}
		k, v, ok := strings.Cut(line, "=")
		if !ok {
			continue
		}
		k = strings.TrimSpace(k)
		v = strings.Trim(strings.TrimSpace(v), `"'`)
		if k == "" {
			continue
		}
		if _, exists := os.LookupEnv(k); !exists {
			_ = os.Setenv(k, v)
		}
	}
}
