package protocol

// Message types broadcast on /ws/screen/:roomId (and mirrored to /ws/ingest/:roomId for preview/telemetry).
const (
	TypeSubtitle = "subtitle"
	TypeStatus   = "status"
)

// Subtitle status values.
const (
	SubtitlePartial = "partial"
	SubtitleFinal   = "final"
)

// Room / connection status values.
const (
	StatusConnected    = "connected"
	StatusLive         = "live"
	StatusPaused       = "paused"
	StatusReconnecting = "reconnecting"
	StatusNoAudio      = "no_audio"
	StatusEnded        = "ended"
)

// SubtitleMessage is the canonical JSON message sent to connected screens and operator previews.
type SubtitleMessage struct {
	Type           string `json:"type"`
	RoomID         string `json:"room_id"`
	SegmentID      string `json:"segment_id"`
	Status         string `json:"status"`
	Speaker        string `json:"speaker,omitempty"`
	SourceText     string `json:"source_text"`
	TranslatedText string `json:"translated_text"`
	SourceLang     string `json:"source_lang,omitempty"`
	TargetLang     string `json:"target_lang,omitempty"`
	StartMS        int64  `json:"start_ms"`
	EndMS          int64  `json:"end_ms"`
	ServerTS       int64  `json:"server_ts"`

	// Pipeline latency instrumentation (epoch ms + delta ms)
	T0MS         int64 `json:"t0_ms,omitempty"`
	T1MS         int64 `json:"t1_ms,omitempty"`
	T2MS         int64 `json:"t2_ms,omitempty"`
	ASRLatencyMS int64 `json:"asr_latency_ms,omitempty"`
	TTFTMS       int64 `json:"ttft_ms,omitempty"`
	LatencyMS    int64 `json:"latency_ms,omitempty"`

	Replay bool `json:"replay,omitempty"`
}

// StatusMessage communicates room lifecycle and health state to screens and operators.
type StatusMessage struct {
	Type           string `json:"type"`
	RoomID         string `json:"room_id"`
	Status         string `json:"status"`
	SourceLang     string `json:"source_lang,omitempty"`
	TargetLang     string `json:"target_lang,omitempty"`
	SessionStartTS int64  `json:"session_start_ts,omitempty"`
	FinalCount     int    `json:"final_count,omitempty"`
	Detail         string `json:"detail,omitempty"`
	ServerTS       int64  `json:"server_ts"`
}

// IngestControlMessage is sent as JSON text frames from /capture/:roomId over /ws/ingest/:roomId.
type IngestControlMessage struct {
	Type       string `json:"type"`                 // "control" | "telemetry"
	Action     string `json:"action,omitempty"`     // "start" | "pause" | "resume" | "stop"
	NoAudio    *bool  `json:"no_audio,omitempty"`   // client silence detector state
	SourceLang string `json:"source_lang,omitempty"`
	TargetLang string `json:"target_lang,omitempty"`
	Glossary   string `json:"glossary,omitempty"`
}

// CreateSessionRequest is the payload for POST /api/sessions.
type CreateSessionRequest struct {
	RoomID     string `json:"room_id,omitempty"`
	Title      string `json:"title,omitempty"`
	Platform   string `json:"platform,omitempty"` // google_meet | zoom | teams | in_room | obs_stream
	Glossary   string `json:"glossary,omitempty"`
	SourceLang string `json:"source_lang,omitempty"`
	TargetLang string `json:"target_lang,omitempty"`
}

// UpdateSessionRequest is the payload for PATCH /api/sessions/:roomId.
type UpdateSessionRequest struct {
	Title      *string `json:"title,omitempty"`
	Platform   *string `json:"platform,omitempty"`
	Glossary   *string `json:"glossary,omitempty"`
	SourceLang *string `json:"source_lang,omitempty"`
	TargetLang *string `json:"target_lang,omitempty"`
}

// SessionInfo is returned by POST /api/sessions, GET /api/sessions/:roomId, and PATCH /api/sessions/:roomId.
type SessionInfo struct {
	RoomID         string `json:"room_id"`
	Title          string `json:"title"`
	Platform       string `json:"platform"`
	Glossary       string `json:"glossary"`
	SourceLang     string `json:"source_lang"`
	TargetLang     string `json:"target_lang"`
	Status         string `json:"status"`
	SessionStartTS int64  `json:"session_start_ts,omitempty"`
	CreatedTS      int64  `json:"created_ts"`
	FinalCount     int    `json:"final_count"`
	ScreenClients  int    `json:"screen_clients"`
	IngestActive   bool   `json:"ingest_active"`
	SRTReady       bool   `json:"srt_ready"`
}

// CueSummary is a compact finalized cue shown in the Home summary dashboard feed.
type CueSummary struct {
	SegmentID      string `json:"segment_id"`
	SourceText     string `json:"source_text"`
	TranslatedText string `json:"translated_text"`
	StartMS        int64  `json:"start_ms"`
	EndMS          int64  `json:"end_ms"`
}

// SessionSummary aggregates real session telemetry and transcript cues for GET /api/sessions.
type SessionSummary struct {
	RoomID       string       `json:"room_id"`
	Title        string       `json:"title"`
	Platform     string       `json:"platform"`
	Status       string       `json:"status"`
	SourceLang   string       `json:"source_lang"`
	TargetLang   string       `json:"target_lang"`
	Glossary     string       `json:"glossary"`
	LineCount    int          `json:"line_count"`
	WordCount    int          `json:"word_count"`
	DurationMS   int64        `json:"duration_ms"`
	CreatedTS    int64        `json:"created_ts"`
	UpdatedTS    int64        `json:"updated_ts"`
	SRTReady     bool         `json:"srt_ready"`
	IngestActive bool         `json:"ingest_active"`
	RecentCues   []CueSummary `json:"recent_cues"`
}

// SessionTranscriptResponse is returned by GET /api/sessions/:roomId/transcript.
type SessionTranscriptResponse struct {
	RoomID     string       `json:"room_id"`
	Title      string       `json:"title"`
	Platform   string       `json:"platform"`
	SourceLang string       `json:"source_lang"`
	TargetLang string       `json:"target_lang"`
	Glossary   string       `json:"glossary"`
	LineCount  int          `json:"line_count"`
	WordCount  int          `json:"word_count"`
	Cues       []CueSummary `json:"cues"`
}

// DictionaryPayload is returned/accepted by GET & PUT /api/dictionary.
type DictionaryPayload struct {
	Terms     []string `json:"terms"`
	UpdatedTS int64    `json:"updated_ts"`
}

// DashboardSummary is returned by GET /api/sessions.
type DashboardSummary struct {
	TotalSessions int              `json:"total_sessions"`
	TotalLines    int              `json:"total_lines"`
	TotalWords    int              `json:"total_words"`
	ASRProvider   string           `json:"asr_provider"`
	Translator    string           `json:"translator"`
	Sessions      []SessionSummary `json:"sessions"`
}
