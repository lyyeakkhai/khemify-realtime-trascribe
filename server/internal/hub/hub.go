package hub

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"log"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"sync"
	"time"

	"khemify-live/internal/asr"
	"khemify-live/internal/config"
	"khemify-live/internal/db"
	"khemify-live/internal/protocol"
	"khemify-live/internal/srt"
	"khemify-live/internal/translate"
)

// Hub stores active in-memory rooms and manages Postgres + on-disk meeting metadata and dictionary persistence.
type Hub struct {
	cfg        config.Config
	asrProv    asr.Provider
	translator translate.Translator
	dbStore    *db.Store
	dict       *DictionaryStore

	mu    sync.RWMutex
	rooms map[string]*Room
}

func NewHub(cfg config.Config, asrProv asr.Provider, tr translate.Translator) *Hub {
	return NewHubWithDB(cfg, asrProv, tr, nil)
}

func NewHubWithDB(cfg config.Config, asrProv asr.Provider, tr translate.Translator, dbStore *db.Store) *Hub {
	return &Hub{
		cfg:        cfg,
		asrProv:    asrProv,
		translator: tr,
		dbStore:    dbStore,
		dict:       NewDictionaryStore(cfg.DataDir, dbStore),
		rooms:      make(map[string]*Room),
	}
}

func (h *Hub) Dictionary() *DictionaryStore {
	return h.dict
}

// CreateOrUpdate creates a new room (generating a readable ID if empty) or updates an existing room's settings.
func (h *Hub) CreateOrUpdate(roomID, title, platform, glossary, sourceLang, targetLang string) (*Room, error) {
	id := strings.TrimSpace(roomID)
	if id == "" {
		id = generateRoomID()
	} else {
		id = srt.SanitizeRoomID(id)
	}

	// If no explicit glossary was provided on a brand-new room, seed from the server's persisted Workspace Dictionary.
	if strings.TrimSpace(glossary) == "" {
		if _, hasMeta := loadRoomMeta(h.cfg.DataDir, id); !hasMeta {
			if terms := h.dict.Get().Terms; len(terms) > 0 {
				glossary = strings.Join(terms, ", ")
			}
		}
	}

	h.mu.Lock()
	existing, ok := h.rooms[id]
	if ok {
		h.mu.Unlock()
		var tPtr, pPtr, gPtr, sPtr, lPtr *string
		if title != "" {
			t := title
			tPtr = &t
		}
		if platform != "" {
			p := platform
			pPtr = &p
		}
		if glossary != "" {
			g := glossary
			gPtr = &g
		}
		if sourceLang != "" {
			s := sourceLang
			sPtr = &s
		}
		if targetLang != "" {
			l := targetLang
			lPtr = &l
		}
		if tPtr != nil || pPtr != nil || gPtr != nil || sPtr != nil || lPtr != nil {
			existing.UpdateMetadata(tPtr, pPtr, gPtr, sPtr, lPtr)
		}
		return existing, nil
	}

	room, err := NewRoom(id, title, platform, glossary, sourceLang, targetLang, h.cfg, h.asrProv, h.translator, h.dbStore)
	if err != nil {
		h.mu.Unlock()
		return nil, err
	}
	h.rooms[id] = room
	h.mu.Unlock()
	return room, nil
}

// GetOrCreate returns an existing room or auto-initializes one on demand for direct /capture or /screen URLs.
func (h *Hub) GetOrCreate(roomID string) (*Room, error) {
	id := srt.SanitizeRoomID(strings.TrimSpace(roomID))
	h.mu.RLock()
	if r, ok := h.rooms[id]; ok {
		h.mu.RUnlock()
		return r, nil
	}
	h.mu.RUnlock()
	return h.CreateOrUpdate(id, "", "", "", "", "")
}

// Get returns a room if it exists in memory.
func (h *Hub) Get(roomID string) (*Room, bool) {
	id := srt.SanitizeRoomID(strings.TrimSpace(roomID))
	h.mu.RLock()
	defer h.mu.RUnlock()
	r, ok := h.rooms[id]
	return r, ok
}

// DeleteSession shuts down any active room and removes its persisted files (.meta.json, .jsonl, .srt).
func (h *Hub) DeleteSession(roomID string) {
	id := srt.SanitizeRoomID(strings.TrimSpace(roomID))
	h.mu.Lock()
	room, ok := h.rooms[id]
	if ok {
		delete(h.rooms, id)
	}
	h.mu.Unlock()

	if ok && room != nil {
		room.Shutdown()
	}

	if h.dbStore != nil {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		if err := h.dbStore.DeleteSession(ctx, id); err != nil {
			log.Printf("[db] delete session %s error: %v", id, err)
		}
		cancel()
	}

	sessionsDir := filepath.Join(h.cfg.DataDir, "sessions")
	_ = os.Remove(filepath.Join(sessionsDir, id+".meta.json"))
	_ = os.Remove(filepath.Join(sessionsDir, id+".jsonl"))
	_ = os.Remove(filepath.Join(sessionsDir, id+".srt"))
}

// RenderSRT builds a UTF-8 BOM .srt file from local disk or Postgres cues.
func (h *Hub) RenderSRT(roomID string, bilingual bool) ([]byte, error) {
	id := srt.SanitizeRoomID(strings.TrimSpace(roomID))
	if data, err := srt.RenderSRT(h.cfg.DataDir, id, bilingual); err == nil {
		return data, nil
	}
	if h.dbStore != nil {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		rows, err := h.dbStore.ListSessionCues(ctx, id)
		cancel()
		if err == nil && len(rows) > 0 {
			segs := make([]srt.FinalSegment, 0, len(rows))
			for _, r := range rows {
				segs = append(segs, srt.FinalSegment{
					SegmentID:      r.SegmentID,
					Speaker:        r.Speaker,
					SourceText:     r.SourceText,
					TranslatedText: r.TranslatedText,
					StartMS:        r.StartMS,
					EndMS:          r.EndMS,
				})
			}
			return srt.RenderFromSegments(segs, bilingual), nil
		}
	}
	return nil, os.ErrNotExist
}

// GetTranscript loads the complete cue list and metadata for a room from memory + disk.
func (h *Hub) GetTranscript(roomID string) (protocol.SessionTranscriptResponse, error) {
	id := srt.SanitizeRoomID(strings.TrimSpace(roomID))
	meta, hasMeta := loadRoomMeta(h.cfg.DataDir, id)

	resp := protocol.SessionTranscriptResponse{
		RoomID:     id,
		Title:      meta.Title,
		Platform:   normalizePlatform(meta.Platform),
		SourceLang: translate.NormalizeSourceLang(meta.SourceLang),
		TargetLang: translate.NormalizeTargetLang(meta.TargetLang),
		Glossary:   meta.Glossary,
		Cues:       []protocol.CueSummary{},
	}

	if r, ok := h.Get(id); ok {
		info := r.Info()
		resp.Title = info.Title
		resp.Platform = info.Platform
		resp.SourceLang = info.SourceLang
		resp.TargetLang = info.TargetLang
		resp.Glossary = info.Glossary
	}

	jsonlPath := filepath.Join(h.cfg.DataDir, "sessions", id+".jsonl")
	segs, err := srt.ReadSegments(jsonlPath)
	if (err != nil || len(segs) == 0) && h.dbStore != nil {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		if row, found, dbErr := h.dbStore.GetSession(ctx, id); dbErr == nil && found {
			hasMeta = true
			if resp.Title == "" {
				resp.Title = row.Title
			}
			resp.Platform = normalizePlatform(row.Platform)
			resp.SourceLang = translate.NormalizeSourceLang(row.SourceLang)
			resp.TargetLang = translate.NormalizeTargetLang(row.TargetLang)
			if resp.Glossary == "" {
				resp.Glossary = row.Glossary
			}
		}
		if dbCues, dbErr := h.dbStore.ListSessionCues(ctx, id); dbErr == nil && len(dbCues) > 0 {
			segs = make([]srt.FinalSegment, 0, len(dbCues))
			for _, c := range dbCues {
				segs = append(segs, srt.FinalSegment{
					SegmentID:      c.SegmentID,
					Speaker:        c.Speaker,
					SourceText:     c.SourceText,
					TranslatedText: c.TranslatedText,
					StartMS:        c.StartMS,
					EndMS:          c.EndMS,
				})
			}
			err = nil
		}
		cancel()
	}
	if err != nil {
		if os.IsNotExist(err) && (hasMeta || resp.Title != "") {
			return resp, nil
		}
		if os.IsNotExist(err) {
			return resp, os.ErrNotExist
		}
		return resp, err
	}

	var words int
	cues := make([]protocol.CueSummary, 0, len(segs))
	for _, seg := range segs {
		words += len(strings.Fields(seg.TranslatedText))
		cues = append(cues, protocol.CueSummary{
			SegmentID:      seg.SegmentID,
			SourceText:     seg.SourceText,
			TranslatedText: seg.TranslatedText,
			StartMS:        seg.StartMS,
			EndMS:          seg.EndMS,
		})
	}
	resp.LineCount = len(cues)
	resp.WordCount = words
	resp.Cues = cues
	return resp, nil
}

// ListSummaries merges active in-memory rooms with persisted .meta.json and .jsonl sessions on disk.
func (h *Hub) ListSummaries() protocol.DashboardSummary {
	byID := make(map[string]*protocol.SessionSummary)
	sessionsDir := filepath.Join(h.cfg.DataDir, "sessions")

	// 0. Load persisted sessions + cues from Supabase Postgres first (when connected)
	if h.dbStore != nil {
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		dbSessions, err := h.dbStore.ListSessions(ctx, 100)
		if err == nil {
			for _, row := range dbSessions {
				summary := &protocol.SessionSummary{
					RoomID:     row.RoomID,
					Title:      row.Title,
					Platform:   normalizePlatform(row.Platform),
					Status:     protocol.StatusEnded,
					SourceLang: translate.NormalizeSourceLang(row.SourceLang),
					TargetLang: translate.NormalizeTargetLang(row.TargetLang),
					Glossary:   row.Glossary,
					CreatedTS:  row.CreatedTS,
					UpdatedTS:  row.UpdatedTS,
					RecentCues: []protocol.CueSummary{},
				}
				if dbCues, cErr := h.dbStore.ListSessionCues(ctx, row.RoomID); cErr == nil && len(dbCues) > 0 {
					var words int
					var durMS int64
					cues := make([]protocol.CueSummary, 0, len(dbCues))
					for _, c := range dbCues {
						words += len(strings.Fields(c.TranslatedText))
						if c.EndMS > durMS {
							durMS = c.EndMS
						}
						cues = append(cues, protocol.CueSummary{
							SegmentID:      c.SegmentID,
							SourceText:     c.SourceText,
							TranslatedText: c.TranslatedText,
							StartMS:        c.StartMS,
							EndMS:          c.EndMS,
						})
					}
					if len(cues) > 8 {
						cues = cues[len(cues)-8:]
					}
					for i, j := 0, len(cues)-1; i < j; i, j = i+1, j-1 {
						cues[i], cues[j] = cues[j], cues[i]
					}
					summary.LineCount = len(dbCues)
					summary.WordCount = words
					summary.DurationMS = durMS
					summary.SRTReady = true
					summary.RecentCues = cues
				}
				byID[row.RoomID] = summary
			}
		} else {
			log.Printf("[db] list sessions fallback to disk: %v", err)
		}
		cancel()
	}

	// 1. Scan persisted metadata files (<roomId>.meta.json)
	if entries, err := os.ReadDir(sessionsDir); err == nil {
		for _, entry := range entries {
			if entry.IsDir() || !strings.HasSuffix(entry.Name(), ".meta.json") {
				continue
			}
			roomID := strings.TrimSuffix(entry.Name(), ".meta.json")
			meta, ok := loadRoomMeta(h.cfg.DataDir, roomID)
			if !ok {
				continue
			}
			byID[roomID] = &protocol.SessionSummary{
				RoomID:     roomID,
				Title:      meta.Title,
				Platform:   normalizePlatform(meta.Platform),
				Status:     protocol.StatusEnded,
				SourceLang: translate.NormalizeSourceLang(meta.SourceLang),
				TargetLang: translate.NormalizeTargetLang(meta.TargetLang),
				Glossary:   meta.Glossary,
				CreatedTS:  meta.CreatedTS,
				UpdatedTS:  meta.UpdatedTS,
				RecentCues: []protocol.CueSummary{},
			}
		}

		// 2. Scan persisted transcript logs (<roomId>.jsonl)
		for _, entry := range entries {
			if entry.IsDir() || !strings.HasSuffix(entry.Name(), ".jsonl") {
				continue
			}
			roomID := strings.TrimSuffix(entry.Name(), ".jsonl")
			fullPath := filepath.Join(sessionsDir, entry.Name())
			segs, err := srt.ReadSegments(fullPath)
			if err != nil {
				continue
			}
			info, _ := entry.Info()
			var modTS int64
			if info != nil {
				modTS = info.ModTime().UnixMilli()
			}
			var words int
			var durMS int64
			cues := make([]protocol.CueSummary, 0, len(segs))
			for _, seg := range segs {
				words += len(strings.Fields(seg.TranslatedText))
				if seg.EndMS > durMS {
					durMS = seg.EndMS
				}
				cues = append(cues, protocol.CueSummary{
					SegmentID:      seg.SegmentID,
					SourceText:     seg.SourceText,
					TranslatedText: seg.TranslatedText,
					StartMS:        seg.StartMS,
					EndMS:          seg.EndMS,
				})
			}
			if len(cues) > 8 {
				cues = cues[len(cues)-8:]
			}
			for i, j := 0, len(cues)-1; i < j; i, j = i+1, j-1 {
				cues[i], cues[j] = cues[j], cues[i]
			}

			cur, exists := byID[roomID]
			if !exists {
				cur = &protocol.SessionSummary{
					RoomID:     roomID,
					Platform:   "google_meet",
					Status:     protocol.StatusEnded,
					SourceLang: "km-en",
					TargetLang: "en",
					CreatedTS:  modTS,
				}
				byID[roomID] = cur
			}
			cur.LineCount = len(segs)
			cur.WordCount = words
			cur.DurationMS = durMS
			if modTS > cur.UpdatedTS {
				cur.UpdatedTS = modTS
			}
			cur.SRTReady = len(segs) > 0
			cur.RecentCues = cues
		}
	}

	// 3. Overlay live in-memory room metadata
	h.mu.RLock()
	for id, r := range h.rooms {
		info := r.Info()
		cur, exists := byID[id]
		if !exists {
			cur = &protocol.SessionSummary{
				RoomID:     id,
				CreatedTS:  info.CreatedTS,
				UpdatedTS:  info.CreatedTS,
				RecentCues: []protocol.CueSummary{},
			}
			byID[id] = cur
		}
		cur.Title = info.Title
		cur.Platform = info.Platform
		cur.Status = info.Status
		cur.SourceLang = info.SourceLang
		cur.TargetLang = info.TargetLang
		cur.Glossary = info.Glossary
		cur.IngestActive = info.IngestActive
		if info.FinalCount > cur.LineCount {
			cur.LineCount = info.FinalCount
		}
		if info.SRTReady {
			cur.SRTReady = true
		}
		if info.SessionStartTS > cur.UpdatedTS {
			cur.UpdatedTS = info.SessionStartTS
		}
	}
	h.mu.RUnlock()

	list := make([]protocol.SessionSummary, 0, len(byID))
	var totalLines, totalWords int
	for _, s := range byID {
		totalLines += s.LineCount
		totalWords += s.WordCount
		list = append(list, *s)
	}
	sort.Slice(list, func(i, j int) bool {
		if list[i].IngestActive != list[j].IngestActive {
			return list[i].IngestActive
		}
		return list[i].UpdatedTS > list[j].UpdatedTS
	})

	return protocol.DashboardSummary{
		TotalSessions: len(list),
		TotalLines:    totalLines,
		TotalWords:    totalWords,
		ASRProvider:   h.asrProv.Name(),
		Translator:    h.translator.Name(),
		Sessions:      list,
	}
}

// Shutdown cleanly closes all active rooms and flushes SRT files.
func (h *Hub) Shutdown() {
	h.mu.Lock()
	rooms := make([]*Room, 0, len(h.rooms))
	for _, r := range h.rooms {
		rooms = append(rooms, r)
	}
	h.mu.Unlock()

	for _, r := range rooms {
		r.Shutdown()
	}
}

func generateRoomID() string {
	var b [3]byte
	_, _ = rand.Read(b[:])
	return "kh-" + hex.EncodeToString(b[:])
}
