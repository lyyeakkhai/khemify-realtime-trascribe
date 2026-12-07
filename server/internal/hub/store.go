package hub

import (
	"encoding/json"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"khemify-live/internal/protocol"
	"khemify-live/internal/srt"
)

// RoomMeta is persisted to <dataDir>/sessions/<roomId>.meta.json so meeting titles,
// platforms, languages, and room glossaries survive restarts and display cleanly in history.
type RoomMeta struct {
	RoomID     string `json:"room_id"`
	Title      string `json:"title"`
	Platform   string `json:"platform"`
	Glossary   string `json:"glossary"`
	SourceLang string `json:"source_lang"`
	TargetLang string `json:"target_lang"`
	CreatedTS  int64  `json:"created_ts"`
	UpdatedTS  int64  `json:"updated_ts"`
}

func normalizePlatform(raw string) string {
	switch strings.ToLower(strings.TrimSpace(raw)) {
	case "google_meet", "meet":
		return "google_meet"
	case "zoom":
		return "zoom"
	case "teams", "ms_teams":
		return "teams"
	case "in_room", "room", "conference":
		return "in_room"
	case "obs_stream", "obs", "stream":
		return "obs_stream"
	default:
		return "google_meet"
	}
}

func roomMetaPath(dataDir, roomID string) string {
	return filepath.Join(dataDir, "sessions", srt.SanitizeRoomID(roomID)+".meta.json")
}

func saveRoomMeta(dataDir string, meta RoomMeta) {
	sessionsDir := filepath.Join(dataDir, "sessions")
	if err := os.MkdirAll(sessionsDir, 0o755); err != nil {
		return
	}
	if meta.UpdatedTS == 0 {
		meta.UpdatedTS = time.Now().UnixMilli()
	}
	if meta.CreatedTS == 0 {
		meta.CreatedTS = meta.UpdatedTS
	}
	raw, err := json.MarshalIndent(meta, "", "  ")
	if err != nil {
		return
	}
	_ = os.WriteFile(roomMetaPath(dataDir, meta.RoomID), raw, 0o644)
}

func loadRoomMeta(dataDir, roomID string) (RoomMeta, bool) {
	raw, err := os.ReadFile(roomMetaPath(dataDir, roomID))
	if err != nil {
		return RoomMeta{}, false
	}
	var m RoomMeta
	if err := json.Unmarshal(raw, &m); err != nil {
		return RoomMeta{}, false
	}
	return m, true
}

// DictionaryStore persists the workspace-wide user dictionary to <dataDir>/dictionary.json.
// Starts empty (zero hardcoded sample terms) until the user adds their own terms.
type DictionaryStore struct {
	mu   sync.RWMutex
	path string
	data protocol.DictionaryPayload
}

func NewDictionaryStore(dataDir string) *DictionaryStore {
	_ = os.MkdirAll(dataDir, 0o755)
	s := &DictionaryStore{
		path: filepath.Join(dataDir, "dictionary.json"),
		data: protocol.DictionaryPayload{Terms: []string{}},
	}
	if raw, err := os.ReadFile(s.path); err == nil {
		var loaded protocol.DictionaryPayload
		if err := json.Unmarshal(raw, &loaded); err == nil {
			if loaded.Terms == nil {
				loaded.Terms = []string{}
			}
			s.data = loaded
		}
	}
	return s
}

func (s *DictionaryStore) Get() protocol.DictionaryPayload {
	s.mu.RLock()
	defer s.mu.RUnlock()
	cp := make([]string, len(s.data.Terms))
	copy(cp, s.data.Terms)
	return protocol.DictionaryPayload{
		Terms:     cp,
		UpdatedTS: s.data.UpdatedTS,
	}
}

func (s *DictionaryStore) Set(terms []string) (protocol.DictionaryPayload, error) {
	seen := make(map[string]struct{}, len(terms))
	clean := make([]string, 0, len(terms))
	for _, t := range terms {
		t = strings.TrimSpace(t)
		if t == "" {
			continue
		}
		key := strings.ToLower(t)
		if _, dup := seen[key]; dup {
			continue
		}
		seen[key] = struct{}{}
		clean = append(clean, t)
	}

	payload := protocol.DictionaryPayload{
		Terms:     clean,
		UpdatedTS: time.Now().UnixMilli(),
	}

	raw, err := json.MarshalIndent(payload, "", "  ")
	if err != nil {
		return payload, err
	}

	s.mu.Lock()
	defer s.mu.Unlock()
	if err := os.WriteFile(s.path, raw, 0o644); err != nil {
		return payload, err
	}
	s.data = payload
	return payload, nil
}
