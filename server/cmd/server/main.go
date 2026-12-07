package main

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"net/http"
	"os"
	"os/signal"
	"strings"
	"syscall"
	"time"

	"github.com/coder/websocket"

	"khemify-live/internal/asr"
	"khemify-live/internal/config"
	"khemify-live/internal/db"
	"khemify-live/internal/hub"
	"khemify-live/internal/protocol"
	"khemify-live/internal/srt"
	"khemify-live/internal/translate"
)

type Server struct {
	cfg        config.Config
	hub        *hub.Hub
	dbStore    *db.Store
	asrProv    asr.Provider
	translator translate.Translator
	startedAt  time.Time
}

func main() {
	cfg := config.Load()

	var asrProv asr.Provider
	switch cfg.ASRProvider {
	case "gemini":
		if cfg.GeminiAPIKey == "" {
			log.Printf("[boot] ASR_PROVIDER=gemini requested but GEMINI_API_KEY is empty; falling back to mock ASR")
			asrProv = asr.NewMockProvider()
		} else {
			asrProv = asr.NewGeminiAudioProvider(cfg.GeminiAPIKey, cfg.GeminiASRModel)
		}
	case "gemini-live":
		if cfg.GeminiAPIKey == "" {
			log.Printf("[boot] ASR_PROVIDER=gemini-live requested but GEMINI_API_KEY is empty; falling back to mock ASR")
			asrProv = asr.NewMockProvider()
		} else {
			asrProv = asr.NewGeminiLiveProvider(cfg.GeminiAPIKey, cfg.GeminiLiveModel)
		}
	case "veaja", "veaja-v3":
		asrProv = asr.NewVeajaProvider(cfg.VeajaWSURL)
	case "smean":
		if cfg.SmeanWSURL == "" {
			log.Printf("[boot] ASR_PROVIDER=smean requested but SMEAN_WS_URL is empty; falling back to mock ASR")
			asrProv = asr.NewMockProvider()
		} else {
			asrProv = asr.NewSmeanProvider(cfg.SmeanWSURL, cfg.SmeanAPIKey)
		}
	case "mock":
		asrProv = asr.NewMockProvider()
	default:
		// "auto": automatically use real Gemini voice ASR whenever GEMINI_API_KEY is set!
		if cfg.GeminiAPIKey != "" {
			asrProv = asr.NewGeminiAudioProvider(cfg.GeminiAPIKey, cfg.GeminiASRModel)
		} else {
			asrProv = asr.NewMockProvider()
		}
	}

	var tr translate.Translator
	switch cfg.TranslatorProvider {
	case "gemini":
		if cfg.GeminiAPIKey == "" {
			log.Printf("[boot] GEMINI_API_KEY not set; using low-latency mock translator")
			tr = translate.NewMockTranslator()
		} else {
			tr = translate.NewGeminiTranslator(cfg.GeminiAPIKey, cfg.GeminiModel)
		}
	default:
		tr = translate.NewMockTranslator()
	}

	dbStore, err := db.Open(context.Background(), cfg.DatabaseURL, cfg.DirectURL)
	if err != nil {
		log.Printf("[db] postgres connection failed (falling back to local disk): %v", err)
		dbStore = nil
	} else if dbStore != nil {
		log.Printf("[db] connected to Supabase Postgres and verified minimal schema (sessions, transcript_cues, workspace_dictionary)")
		defer dbStore.Close()
	}

	h := hub.NewHubWithDB(cfg, asrProv, tr, dbStore)
	srv := &Server{
		cfg:        cfg,
		hub:        h,
		dbStore:    dbStore,
		asrProv:    asrProv,
		translator: tr,
		startedAt:  time.Now(),
	}

	mux := http.NewServeMux()
	mux.HandleFunc("GET /", srv.handleHealth)
	mux.HandleFunc("GET /healthz", srv.handleHealth)
	mux.HandleFunc("GET /api/dictionary", srv.handleGetDictionary)
	mux.HandleFunc("PUT /api/dictionary", srv.handlePutDictionary)
	mux.HandleFunc("GET /api/sessions", srv.handleListSessions)
	mux.HandleFunc("POST /api/sessions", srv.handleCreateSession)
	mux.HandleFunc("GET /api/sessions/{roomId}", srv.handleGetSession)
	mux.HandleFunc("PATCH /api/sessions/{roomId}", srv.handleUpdateSession)
	mux.HandleFunc("DELETE /api/sessions/{roomId}", srv.handleDeleteSession)
	mux.HandleFunc("GET /api/sessions/{roomId}/transcript", srv.handleGetTranscript)
	mux.HandleFunc("POST /api/sessions/{roomId}/stop", srv.handleStopSession)
	mux.HandleFunc("GET /api/sessions/{roomId}/export.srt", srv.handleExportSRT)
	mux.HandleFunc("GET /ws/ingest/{roomId}", srv.handleWSIngest)
	mux.HandleFunc("GET /ws/screen/{roomId}", srv.handleWSScreen)

	httpServer := &http.Server{
		Addr:              ":" + cfg.Port,
		Handler:           srv.withCORS(mux),
		ReadHeaderTimeout: 10 * time.Second,
	}

	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()

	go func() {
		log.Printf("[boot] Khemify Live gateway listening on :%s (asr=%s translator=%s vad=%v)",
			cfg.Port, asrProv.Name(), tr.Name(), cfg.VADEnabled)
		if err := httpServer.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			log.Fatalf("[boot] listen error: %v", err)
		}
	}()

	<-ctx.Done()
	log.Printf("[shutdown] draining rooms and flushing .srt writers...")
	h.Shutdown()
	shutCtx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
	defer cancel()
	_ = httpServer.Shutdown(shutCtx)
}

func (s *Server) withCORS(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		origin := r.Header.Get("Origin")
		if origin != "" {
			if s.isOriginAllowed(origin) {
				w.Header().Set("Access-Control-Allow-Origin", origin)
				w.Header().Set("Vary", "Origin")
				w.Header().Set("Access-Control-Allow-Methods", "GET, POST, PUT, PATCH, DELETE, OPTIONS")
				w.Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization")
				w.Header().Set("Access-Control-Expose-Headers", "Content-Disposition")
			}
		}
		if r.Method == http.MethodOptions {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (s *Server) isOriginAllowed(origin string) bool {
	if len(s.cfg.CORSOrigins) == 0 {
		return true
	}
	for _, allowed := range s.cfg.CORSOrigins {
		if allowed == "*" || strings.EqualFold(allowed, origin) {
			return true
		}
		if strings.HasPrefix(allowed, "https://*.") && strings.HasPrefix(origin, "https://") {
			suffix := strings.TrimPrefix(allowed, "https://*")
			if strings.HasSuffix(strings.ToLower(origin), strings.ToLower(suffix)) {
				return true
			}
		}
		if allowed == "chrome-extension://*" && strings.HasPrefix(origin, "chrome-extension://") {
			return true
		}
	}
	// Always allow localhost / 127.0.0.1 dev ports and local Chrome extension captures.
	if strings.HasPrefix(origin, "http://localhost:") ||
		strings.HasPrefix(origin, "http://127.0.0.1:") ||
		strings.HasPrefix(origin, "chrome-extension://") {
		return true
	}
	return false
}

func (s *Server) handleHealth(w http.ResponseWriter, _ *http.Request) {
	dbStatus := "disk"
	if s.dbStore != nil {
		dbStatus = "postgres"
	}
	writeJSON(w, http.StatusOK, map[string]any{
		"status":         "ok",
		"database":       dbStatus,
		"asr_provider":   s.asrProv.Name(),
		"translator":     s.translator.Name(),
		"vad_enabled":    s.cfg.VADEnabled,
		"uptime_seconds": int(time.Since(s.startedAt).Seconds()),
	})
}

func (s *Server) handleGetDictionary(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, s.hub.Dictionary().Get())
}

func (s *Server) handlePutDictionary(w http.ResponseWriter, r *http.Request) {
	var req protocol.DictionaryPayload
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid JSON body"})
		return
	}
	saved, err := s.hub.Dictionary().Set(req.Terms)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, saved)
}

func (s *Server) handleListSessions(w http.ResponseWriter, _ *http.Request) {
	writeJSON(w, http.StatusOK, s.hub.ListSummaries())
}

func (s *Server) handleCreateSession(w http.ResponseWriter, r *http.Request) {
	var req protocol.CreateSessionRequest
	if r.Body != nil {
		if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&req); err != nil && err.Error() != "EOF" {
			writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid JSON body"})
			return
		}
	}

	room, err := s.hub.CreateOrUpdate(req.RoomID, req.Title, req.Platform, req.Glossary, req.SourceLang, req.TargetLang)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusCreated, room.Info())
}

func (s *Server) handleGetSession(w http.ResponseWriter, r *http.Request) {
	roomID := r.PathValue("roomId")
	room, err := s.hub.GetOrCreate(roomID)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, room.Info())
}

func (s *Server) handleUpdateSession(w http.ResponseWriter, r *http.Request) {
	roomID := r.PathValue("roomId")
	var req protocol.UpdateSessionRequest
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, 1<<20)).Decode(&req); err != nil {
		writeJSON(w, http.StatusBadRequest, map[string]string{"error": "invalid JSON body"})
		return
	}

	room, err := s.hub.GetOrCreate(roomID)
	if err != nil {
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	info := room.UpdateMetadata(req.Title, req.Platform, req.Glossary, req.SourceLang, req.TargetLang)
	writeJSON(w, http.StatusOK, info)
}

func (s *Server) handleDeleteSession(w http.ResponseWriter, r *http.Request) {
	roomID := r.PathValue("roomId")
	s.hub.DeleteSession(roomID)
	writeJSON(w, http.StatusOK, map[string]string{"deleted": srt.SanitizeRoomID(roomID)})
}

func (s *Server) handleGetTranscript(w http.ResponseWriter, r *http.Request) {
	roomID := r.PathValue("roomId")
	resp, err := s.hub.GetTranscript(roomID)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			writeJSON(w, http.StatusNotFound, map[string]string{"error": "session transcript not found"})
			return
		}
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}
	writeJSON(w, http.StatusOK, resp)
}

func (s *Server) handleStopSession(w http.ResponseWriter, r *http.Request) {
	roomID := r.PathValue("roomId")
	room, ok := s.hub.Get(roomID)
	if !ok {
		writeJSON(w, http.StatusNotFound, map[string]string{"error": "room not found"})
		return
	}
	room.StopSession(r.Context())
	writeJSON(w, http.StatusOK, room.Info())
}

func (s *Server) handleExportSRT(w http.ResponseWriter, r *http.Request) {
	roomID := srt.SanitizeRoomID(r.PathValue("roomId"))
	bilingual := true
	if raw := strings.ToLower(strings.TrimSpace(r.URL.Query().Get("bilingual"))); raw == "false" || raw == "0" {
		bilingual = false
	}

	data, err := s.hub.RenderSRT(roomID, bilingual)
	if err != nil {
		if errors.Is(err, os.ErrNotExist) {
			writeJSON(w, http.StatusNotFound, map[string]string{"error": "no finalized subtitles recorded for this room yet"})
			return
		}
		writeJSON(w, http.StatusInternalServerError, map[string]string{"error": err.Error()})
		return
	}

	w.Header().Set("Content-Type", "application/x-subrip; charset=utf-8")
	w.Header().Set("Content-Disposition", fmt.Sprintf(`attachment; filename="%s.srt"`, roomID))
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(http.StatusOK)
	_, _ = w.Write(data)
}

func (s *Server) wsAcceptOptions() *websocket.AcceptOptions {
	// Unauthenticated v1 prototype designed to work across localhost, LAN tunnels, and reverse proxies.
	return &websocket.AcceptOptions{
		InsecureSkipVerify: true,
	}
}

func (s *Server) handleWSIngest(w http.ResponseWriter, r *http.Request) {
	roomID := r.PathValue("roomId")
	room, err := s.hub.GetOrCreate(roomID)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	conn, err := websocket.Accept(w, r, s.wsAcceptOptions())
	if err != nil {
		log.Printf("[ws/ingest:%s] accept error: %v", roomID, err)
		return
	}
	defer conn.CloseNow()
	conn.SetReadLimit(256 * 1024) // 256 KB max per PCM chunk

	client := &hub.Client{
		ID:   fmt.Sprintf("ingest-%d", time.Now().UnixNano()),
		Send: make(chan []byte, 64),
	}

	seq, ingestCtx, err := room.AttachIngest(r.Context(), client)
	if err != nil {
		log.Printf("[ws/ingest:%s] open ASR stream failed: %v", roomID, err)
		_ = conn.Close(websocket.StatusInternalError, "failed to connect to ASR")
		return
	}
	defer room.DetachIngest(seq)

	log.Printf("[ws/ingest:%s] operator connected (seq=%d)", room.ID(), seq)

	// Writer goroutine for mirrored subtitles, latency telemetry, and status back to operator.
	writerDone := make(chan struct{})
	go func() {
		defer close(writerDone)
		for {
			select {
			case <-ingestCtx.Done():
				_ = conn.Close(websocket.StatusGoingAway, "replaced or closed")
				return
			case msg := <-client.Send:
				wCtx, cancel := context.WithTimeout(ingestCtx, 5*time.Second)
				err := conn.Write(wCtx, websocket.MessageText, msg)
				cancel()
				if err != nil {
					return
				}
			}
		}
	}()

	for {
		msgType, data, err := conn.Read(ingestCtx)
		if err != nil {
			if websocket.CloseStatus(err) != websocket.StatusNormalClosure && ingestCtx.Err() == nil {
				log.Printf("[ws/ingest:%s] read ended: %v", room.ID(), err)
			}
			break
		}

		switch msgType {
		case websocket.MessageBinary:
			if err := room.HandleAudioFrame(ingestCtx, seq, data); err != nil {
				log.Printf("[ws/ingest:%s] forward audio error: %v", room.ID(), err)
			}
		case websocket.MessageText:
			var ctrl protocol.IngestControlMessage
			if err := json.Unmarshal(data, &ctrl); err == nil {
				room.HandleIngestControl(ingestCtx, seq, ctrl)
			}
		}
	}

	<-writerDone
}

func (s *Server) handleWSScreen(w http.ResponseWriter, r *http.Request) {
	roomID := r.PathValue("roomId")
	room, err := s.hub.GetOrCreate(roomID)
	if err != nil {
		http.Error(w, err.Error(), http.StatusInternalServerError)
		return
	}

	conn, err := websocket.Accept(w, r, s.wsAcceptOptions())
	if err != nil {
		log.Printf("[ws/screen:%s] accept error: %v", roomID, err)
		return
	}
	defer conn.CloseNow()

	client := &hub.Client{
		ID:   fmt.Sprintf("screen-%d", time.Now().UnixNano()),
		Send: make(chan []byte, 64),
	}
	room.RegisterScreen(client)
	defer room.UnregisterScreen(client)

	ctx, cancel := context.WithCancel(r.Context())
	defer cancel()

	// Drain client reads (handles ping/pong and detects clean disconnect).
	go func() {
		defer cancel()
		for {
			if _, _, err := conn.Read(ctx); err != nil {
				return
			}
		}
	}()

	pingTicker := time.NewTicker(20 * time.Second)
	defer pingTicker.Stop()

	for {
		select {
		case <-ctx.Done():
			return
		case msg := <-client.Send:
			wCtx, wCancel := context.WithTimeout(ctx, 5*time.Second)
			err := conn.Write(wCtx, websocket.MessageText, msg)
			wCancel()
			if err != nil {
				return
			}
		case <-pingTicker.C:
			pCtx, pCancel := context.WithTimeout(ctx, 5*time.Second)
			err := conn.Ping(pCtx)
			pCancel()
			if err != nil {
				return
			}
		}
	}
}

func writeJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}
