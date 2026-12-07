package hub

import (
	"context"
	"encoding/json"
	"log"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"khemify-live/internal/asr"
	"khemify-live/internal/config"
	"khemify-live/internal/db"
	"khemify-live/internal/protocol"
	"khemify-live/internal/srt"
	"khemify-live/internal/translate"
	"khemify-live/internal/vad"
)

// Client represents a connected WebSocket subscriber (display screen or operator preview).
type Client struct {
	ID   string
	Send chan []byte
}

// Room manages 1 active audio ingest stream, N display clients, ASR + translation state, and async SRT writing.
type Room struct {
	id         string
	cfg        config.Config
	asrProv    asr.Provider
	translator translate.Translator
	dbStore    *db.Store
	srtWriter  *srt.Writer
	vadGate    *vad.EnergyGate
	ctxRing    *translate.ContextRing

	mu               sync.RWMutex
	title            string
	platform         string
	glossary         string
	sourceLang       string
	targetLang       string
	status           string
	createdAt        time.Time
	sessionStartTime time.Time // Set on first audio frame; survives pauses & reconnects
	paused           bool
	finalCount       int
	replayHistory    []protocol.SubtitleMessage // Last 3 finalized subtitles

	screens     map[*Client]struct{}
	ingestSeq   uint64
	ingestClient *Client
	ingestCancel context.CancelFunc
	asrStream    asr.Stream
	asrDone      chan struct{}

	// Hybrid clause translation coordination
	transMu            sync.Mutex
	transGen           uint64
	activeSegID        string
	activeSegStartMS   int64
	activeSegEndMS     int64
	activeSpeaker      string
	lastSourceText     string
	lastTranslatedSrc  string
	lastTranslatedText string
	lastTranslateAt    time.Time
	lastChunkT0MS      int64
	lastChunkT1MS      int64
	partialCancel      context.CancelFunc
	clauseTimer        *time.Timer
	finalWG            sync.WaitGroup
}

func NewRoom(id, title, platform, glossary, sourceLang, targetLang string, cfg config.Config, asrProv asr.Provider, tr translate.Translator, dbStore *db.Store) (*Room, error) {
	writer, err := srt.NewWriter(cfg.DataDir, id)
	if err != nil {
		return nil, err
	}

	// Recover persisted room metadata if present on disk.
	meta, hasMeta := loadRoomMeta(cfg.DataDir, id)
	effTitle := strings.TrimSpace(title)
	if effTitle == "" && hasMeta {
		effTitle = meta.Title
	}
	effPlatform := strings.TrimSpace(platform)
	if effPlatform == "" && hasMeta && meta.Platform != "" {
		effPlatform = meta.Platform
	}
	effPlatform = normalizePlatform(effPlatform)

	effGlossary := strings.TrimSpace(glossary)
	if effGlossary == "" && hasMeta {
		effGlossary = meta.Glossary
	}
	effSource := strings.TrimSpace(sourceLang)
	if effSource == "" && hasMeta {
		effSource = meta.SourceLang
	}
	effTarget := strings.TrimSpace(targetLang)
	if effTarget == "" && hasMeta {
		effTarget = meta.TargetLang
	}

	createdAt := time.Now()
	if hasMeta && meta.CreatedTS > 0 {
		createdAt = time.UnixMilli(meta.CreatedTS)
	}

	// Recover persisted cue count so resumed rooms show accurate counts immediately.
	var existingCount int
	_, jsonlPath := writer.Paths()
	if existing, err := srt.ReadSegments(jsonlPath); err == nil {
		existingCount = len(existing)
	}

	r := &Room{
		id:         id,
		cfg:        cfg,
		asrProv:    asrProv,
		translator: tr,
		dbStore:    dbStore,
		srtWriter:  writer,
		vadGate:    vad.NewEnergyGate(cfg.VADEnabled, cfg.VADThresholdDB, cfg.VADPreRollMS, cfg.VADHangoverMS),
		ctxRing:    translate.NewContextRing(3),
		title:      effTitle,
		platform:   effPlatform,
		glossary:   effGlossary,
		sourceLang: translate.NormalizeSourceLang(effSource),
		targetLang: translate.NormalizeTargetLang(effTarget),
		status:     protocol.StatusConnected,
		createdAt:  createdAt,
		finalCount: existingCount,
		screens:    make(map[*Client]struct{}),
	}

	r.persistMetaLocked()
	return r, nil
}

func (r *Room) persistMetaLocked() {
	nowMS := time.Now().UnixMilli()
	meta := RoomMeta{
		RoomID:     r.id,
		Title:      r.title,
		Platform:   r.platform,
		Glossary:   r.glossary,
		SourceLang: r.sourceLang,
		TargetLang: r.targetLang,
		CreatedTS:  r.createdAt.UnixMilli(),
		UpdatedTS:  nowMS,
	}
	saveRoomMeta(r.cfg.DataDir, meta)
	if r.dbStore != nil {
		row := db.SessionRow{
			RoomID:     meta.RoomID,
			Title:      meta.Title,
			Platform:   meta.Platform,
			Glossary:   meta.Glossary,
			SourceLang: meta.SourceLang,
			TargetLang: meta.TargetLang,
			CreatedTS:  meta.CreatedTS,
			UpdatedTS:  meta.UpdatedTS,
		}
		go func() {
			ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
			defer cancel()
			if err := r.dbStore.UpsertSession(ctx, row); err != nil {
				log.Printf("[db:%s] upsert session error: %v", row.RoomID, err)
			}
		}()
	}
}

func (r *Room) ID() string {
	return r.id
}

func (r *Room) Info() protocol.SessionInfo {
	r.mu.RLock()
	defer r.mu.RUnlock()

	var startTS int64
	if !r.sessionStartTime.IsZero() {
		startTS = r.sessionStartTime.UnixMilli()
	}
	return protocol.SessionInfo{
		RoomID:         r.id,
		Title:          r.title,
		Platform:       r.platform,
		Glossary:       r.glossary,
		SourceLang:     r.sourceLang,
		TargetLang:     r.targetLang,
		Status:         r.status,
		SessionStartTS: startTS,
		CreatedTS:      r.createdAt.UnixMilli(),
		FinalCount:     r.finalCount,
		ScreenClients:  len(r.screens),
		IngestActive:   r.ingestClient != nil,
		SRTReady:       r.finalCount > 0,
	}
}

func (r *Room) UpdateMetadata(title, platform, glossary, sourceLang, targetLang *string) protocol.SessionInfo {
	r.mu.Lock()
	if title != nil {
		r.title = strings.TrimSpace(*title)
	}
	if platform != nil && strings.TrimSpace(*platform) != "" {
		r.platform = normalizePlatform(*platform)
	}
	if glossary != nil {
		r.glossary = strings.TrimSpace(*glossary)
	}
	if sourceLang != nil && strings.TrimSpace(*sourceLang) != "" {
		r.sourceLang = translate.NormalizeSourceLang(*sourceLang)
	}
	if targetLang != nil && strings.TrimSpace(*targetLang) != "" {
		r.targetLang = translate.NormalizeTargetLang(*targetLang)
	}
	r.persistMetaLocked()
	activeStream := r.asrStream
	activeSrcLang := r.sourceLang
	r.mu.Unlock()

	if sourceLang != nil && activeStream != nil {
		_ = activeStream.SetLanguage(context.Background(), activeSrcLang)
	}

	r.broadcastStatus(r.currentStatus(), "session settings updated")
	return r.Info()
}

func (r *Room) currentStatus() string {
	r.mu.RLock()
	defer r.mu.RUnlock()
	return r.status
}

// RegisterScreen attaches a display WebSocket client and immediately replays room status + last 3 finalized cues.
func (r *Room) RegisterScreen(c *Client) {
	r.mu.Lock()
	r.screens[c] = struct{}{}
	statusSnap := r.makeStatusMessageLocked(r.status, "")
	history := make([]protocol.SubtitleMessage, len(r.replayHistory))
	copy(history, r.replayHistory)
	r.mu.Unlock()

	enqueueJSON(c, statusSnap)
	for _, msg := range history {
		msg.Replay = true
		enqueueJSON(c, msg)
	}
}

func (r *Room) UnregisterScreen(c *Client) {
	r.mu.Lock()
	delete(r.screens, c)
	r.mu.Unlock()
}

// AttachIngest registers a new operator ingest stream using last-writer-wins takeover.
// Returns the session sequence token and a context cancelled when replaced or stopped.
func (r *Room) AttachIngest(parentCtx context.Context, c *Client) (uint64, context.Context, error) {
	r.mu.Lock()
	if r.ingestCancel != nil {
		r.ingestCancel()
	}
	if r.asrStream != nil {
		_ = r.asrStream.Close()
		r.asrStream = nil
	}

	r.ingestSeq++
	seq := r.ingestSeq
	ctx, cancel := context.WithCancel(parentCtx)
	r.ingestClient = c
	r.ingestCancel = cancel
	r.paused = false
	if r.status == protocol.StatusEnded {
		r.status = protocol.StatusConnected
	}

	stream, err := r.asrProv.OpenStream(ctx, r.id)
	if err != nil {
		r.ingestClient = nil
		r.ingestCancel = nil
		cancel()
		r.mu.Unlock()
		return 0, nil, err
	}
	r.asrStream = stream
	initialSrcLang := r.sourceLang
	done := make(chan struct{})
	r.asrDone = done
	statusSnap := r.makeStatusMessageLocked(r.status, "")
	history := make([]protocol.SubtitleMessage, len(r.replayHistory))
	copy(history, r.replayHistory)
	r.mu.Unlock()

	_ = stream.SetLanguage(ctx, initialSrcLang)

	// Replay current status and recent history to operator preview.
	enqueueJSON(c, statusSnap)
	for _, msg := range history {
		msg.Replay = true
		enqueueJSON(c, msg)
	}

	go r.consumeASR(ctx, seq, stream, done)
	return seq, ctx, nil
}

// DetachIngest cleanly detaches an ingest connection if it is still the active one.
func (r *Room) DetachIngest(seq uint64) {
	r.mu.Lock()
	if r.ingestSeq != seq {
		r.mu.Unlock()
		return
	}
	stream := r.asrStream
	cancel := r.ingestCancel
	r.ingestClient = nil
	r.ingestCancel = nil
	r.asrStream = nil
	status := r.status
	r.mu.Unlock()

	if stream != nil {
		_ = stream.Flush(context.Background())
		_ = stream.Close()
	}
	if cancel != nil {
		cancel()
	}
	if status == protocol.StatusLive {
		r.setStatusAndBroadcast(protocol.StatusReconnecting, "operator disconnected")
	}
}

// HandleAudioFrame processes one binary PCM frame (16 kHz, 16-bit mono) from the active ingest client.
func (r *Room) HandleAudioFrame(ctx context.Context, seq uint64, pcm []byte) error {
	if len(pcm) == 0 {
		return nil
	}
	now := time.Now()
	t0MS := now.UnixMilli()

	r.mu.Lock()
	if r.ingestSeq != seq || r.asrStream == nil {
		r.mu.Unlock()
		return nil
	}
	if r.paused {
		r.mu.Unlock()
		return nil
	}
	if r.sessionStartTime.IsZero() {
		r.sessionStartTime = now
	}
	relMS := now.Sub(r.sessionStartTime).Milliseconds()
	wasLive := r.status == protocol.StatusLive
	if !wasLive {
		r.status = protocol.StatusLive
	}
	stream := r.asrStream
	r.mu.Unlock()

	if !wasLive {
		r.broadcastStatus(protocol.StatusLive, "")
	}

	chunks, _ := r.vadGate.Process(pcm)
	for _, chunk := range chunks {
		if err := stream.SendAudio(ctx, chunk, t0MS, relMS); err != nil {
			return err
		}
	}
	return nil
}

// HandleIngestControl handles JSON control and telemetry frames from the operator console.
func (r *Room) HandleIngestControl(ctx context.Context, seq uint64, msg protocol.IngestControlMessage) {
	switch msg.Type {
	case "telemetry":
		if msg.NoAudio != nil {
			if *msg.NoAudio {
				r.setStatusAndBroadcast(protocol.StatusNoAudio, "no audio detected")
			} else {
				r.mu.RLock()
				paused := r.paused
				ended := r.status == protocol.StatusEnded
				r.mu.RUnlock()
				if !paused && !ended {
					r.setStatusAndBroadcast(protocol.StatusLive, "")
				}
			}
		}
	case "control":
		if msg.Glossary != "" || msg.SourceLang != "" || msg.TargetLang != "" {
			var gPtr, sPtr, lPtr *string
			if msg.Glossary != "" {
				g := msg.Glossary
				gPtr = &g
			}
			if msg.SourceLang != "" {
				s := msg.SourceLang
				sPtr = &s
			}
			if msg.TargetLang != "" {
				l := msg.TargetLang
				lPtr = &l
			}
			r.UpdateMetadata(nil, nil, gPtr, sPtr, lPtr)
		}
		switch strings.ToLower(strings.TrimSpace(msg.Action)) {
		case "start", "resume":
			r.mu.Lock()
			if r.ingestSeq == seq {
				r.paused = false
				r.status = protocol.StatusLive
			}
			r.mu.Unlock()
			r.broadcastStatus(protocol.StatusLive, "")
		case "pause":
			r.mu.Lock()
			var stream asr.Stream
			if r.ingestSeq == seq {
				r.paused = true
				r.status = protocol.StatusPaused
				stream = r.asrStream
			}
			r.mu.Unlock()
			if stream != nil {
				_ = stream.Flush(ctx)
			}
			r.vadGate.Reset()
			r.broadcastStatus(protocol.StatusPaused, "capture paused")
		case "stop":
			r.StopSession(ctx)
		}
	}
}

// StopSession flushes any open ASR hypothesis & pending translations, marks the room ended, and broadcasts ended.
func (r *Room) StopSession(ctx context.Context) {
	r.mu.Lock()
	stream := r.asrStream
	done := r.asrDone
	r.paused = true
	r.status = protocol.StatusEnded
	r.mu.Unlock()

	if stream != nil {
		_ = stream.Flush(ctx)
		// Allow local/remote ASR final decode to finish emitting before closing upstream stream.
		time.Sleep(1800 * time.Millisecond)
		_ = stream.Close()
	}
	if done != nil {
		select {
		case <-done:
		case <-time.After(3 * time.Second):
		}
	}

	r.finalWG.Wait()
	r.broadcastStatus(protocol.StatusEnded, "session ended")
}

// Shutdown cleans up all room resources and flushes the SRT writer on server shutdown.
func (r *Room) Shutdown() {
	r.mu.Lock()
	cancel := r.ingestCancel
	stream := r.asrStream
	r.mu.Unlock()
	if stream != nil {
		_ = stream.Close()
	}
	if cancel != nil {
		cancel()
	}
	r.transMu.Lock()
	if r.clauseTimer != nil {
		r.clauseTimer.Stop()
	}
	if r.partialCancel != nil {
		r.partialCancel()
	}
	r.transMu.Unlock()
	r.finalWG.Wait()
	r.srtWriter.Close()
}

func (r *Room) consumeASR(ctx context.Context, _ uint64, stream asr.Stream, done chan struct{}) {
	defer close(done)

	for chunk := range stream.Chunks() {
		r.handleASRChunk(ctx, chunk)
	}

	// Clean up clause timer when stream closes.
	r.transMu.Lock()
	if r.clauseTimer != nil {
		r.clauseTimer.Stop()
		r.clauseTimer = nil
	}
	r.transMu.Unlock()
}

func (r *Room) handleASRChunk(ctx context.Context, chunk asr.Chunk) {
	text := strings.TrimSpace(chunk.Text)
	if text == "" {
		return
	}

	r.transMu.Lock()
	sameSeg := chunk.SegmentID == r.activeSegID
	if !sameSeg {
		r.activeSegID = chunk.SegmentID
		r.activeSegStartMS = chunk.StartMS
		r.lastTranslatedSrc = ""
		r.lastTranslatedText = ""
		r.lastTranslateAt = time.Time{}
	}
	r.activeSegEndMS = chunk.EndMS
	r.activeSpeaker = chunk.Speaker
	r.lastSourceText = text
	r.lastChunkT0MS = chunk.T0MS
	r.lastChunkT1MS = chunk.T1MS
	prevTranslated := r.lastTranslatedText
	prevTranslatedSrc := r.lastTranslatedSrc
	lastTransAt := r.lastTranslateAt
	r.transMu.Unlock()

	if chunk.IsFinal {
		r.handleFinalChunk(ctx, chunk, prevTranslatedSrc, prevTranslated)
		return
	}

	// 1. Immediately broadcast interim ASR source_text to the room (with stable previous translation).
	r.broadcastSubtitle(r.buildSubtitleMsg(chunk.SegmentID, protocol.SubtitlePartial, chunk.Speaker, text, prevTranslated, chunk.StartMS, chunk.EndMS, chunk.T0MS, chunk.T1MS, 0))

	// 2. Reset clause-pause timer (~600 ms default).
	r.resetClauseTimer(ctx, chunk.SegmentID)

	// 3. Hybrid continuous-speech trigger: if >=5 new words accumulated and throttle elapsed, translate now.
	deltaWords := wordCount(text) - wordCount(prevTranslatedSrc)
	throttle := time.Duration(r.cfg.PartialThrottleMS) * time.Millisecond
	if deltaWords >= r.cfg.PartialWordDelta && (lastTransAt.IsZero() || time.Since(lastTransAt) >= throttle) {
		r.triggerPartialTranslation(ctx, chunk.SegmentID)
	}
}

func (r *Room) resetClauseTimer(ctx context.Context, segID string) {
	pauseDur := time.Duration(r.cfg.ClausePauseMS) * time.Millisecond
	if pauseDur <= 0 {
		pauseDur = 600 * time.Millisecond
	}

	r.transMu.Lock()
	if r.clauseTimer != nil {
		r.clauseTimer.Stop()
	}
	r.clauseTimer = time.AfterFunc(pauseDur, func() {
		r.triggerPartialTranslation(ctx, segID)
	})
	r.transMu.Unlock()
}

func (r *Room) triggerPartialTranslation(ctx context.Context, expectedSegID string) {
	r.transMu.Lock()
	if r.activeSegID != expectedSegID || r.lastSourceText == "" || r.lastSourceText == r.lastTranslatedSrc {
		r.transMu.Unlock()
		return
	}
	if r.partialCancel != nil {
		r.partialCancel()
	}
	r.transGen++
	gen := r.transGen
	tCtx, cancel := context.WithCancel(ctx)
	r.partialCancel = cancel
	r.lastTranslateAt = time.Now()

	src := r.lastSourceText
	segID := r.activeSegID
	speaker := r.activeSpeaker
	startMS := r.activeSegStartMS
	t0MS := r.lastChunkT0MS
	t1MS := r.lastChunkT1MS
	r.transMu.Unlock()

	r.mu.RLock()
	glossary := r.glossary
	sourceLang := r.sourceLang
	targetLang := r.targetLang
	r.mu.RUnlock()

	req := translate.Request{
		SourceText: src,
		SourceLang: sourceLang,
		TargetLang: targetLang,
		Glossary:   glossary,
		Context:    r.ctxRing.Snapshot(),
		IsFinal:    false,
	}

	go func() {
		defer cancel()
		var firstTokenMS atomic.Int64
		full, err := r.translator.TranslateStream(tCtx, req, func(acc string) {
			t2 := firstTokenMS.Load()
			if t2 == 0 {
				t2 = time.Now().UnixMilli()
				firstTokenMS.Store(t2)
			}
			r.transMu.Lock()
			stale := r.transGen != gen || r.activeSegID != segID
			if !stale {
				r.lastTranslatedText = acc
				r.lastTranslatedSrc = src
			}
			curSrc := r.lastSourceText
			curEnd := r.activeSegEndMS
			r.transMu.Unlock()
			if stale {
				return
			}
			r.broadcastSubtitle(r.buildSubtitleMsg(segID, protocol.SubtitlePartial, speaker, curSrc, acc, startMS, curEnd, t0MS, t1MS, t2))
		})
		if err != nil {
			if tCtx.Err() == nil {
				log.Printf("[translate:%s] partial error: %v", r.id, err)
			}
			return
		}
		if full != "" {
			r.transMu.Lock()
			if r.transGen == gen && r.activeSegID == segID {
				r.lastTranslatedText = full
				r.lastTranslatedSrc = src
			}
			r.transMu.Unlock()
		}
	}()
}

func (r *Room) handleFinalChunk(ctx context.Context, chunk asr.Chunk, prevTranslatedSrc, prevTranslated string) {
	r.transMu.Lock()
	if r.clauseTimer != nil {
		r.clauseTimer.Stop()
		r.clauseTimer = nil
	}
	if r.partialCancel != nil {
		r.partialCancel()
		r.partialCancel = nil
	}
	r.transGen++
	r.activeSegID = ""
	r.lastSourceText = ""
	r.lastTranslatedSrc = ""
	r.lastTranslatedText = ""
	r.transMu.Unlock()

	r.finalWG.Add(1)
	defer r.finalWG.Done()

	r.mu.RLock()
	glossary := r.glossary
	sourceLang := r.sourceLang
	targetLang := r.targetLang
	r.mu.RUnlock()

	var translated string
	var t2MS int64

	// Fast path: if the clause-pause translation already translated this exact final text, lock immediately with 0ms wait.
	if strings.TrimSpace(chunk.Text) == strings.TrimSpace(prevTranslatedSrc) && prevTranslated != "" {
		translated = prevTranslated
		t2MS = time.Now().UnixMilli()
	} else {
		req := translate.Request{
			SourceText: chunk.Text,
			SourceLang: sourceLang,
			TargetLang: targetLang,
			Glossary:   glossary,
			Context:    r.ctxRing.Snapshot(),
			IsFinal:    true,
		}
		transCtx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()

		var firstToken atomic.Int64
		full, err := r.translator.TranslateStream(transCtx, req, func(acc string) {
			t2 := firstToken.Load()
			if t2 == 0 {
				t2 = time.Now().UnixMilli()
				firstToken.Store(t2)
			}
			r.broadcastSubtitle(r.buildSubtitleMsg(chunk.SegmentID, protocol.SubtitlePartial, chunk.Speaker, chunk.Text, acc, chunk.StartMS, chunk.EndMS, chunk.T0MS, chunk.T1MS, t2))
		})
		if err != nil {
			log.Printf("[translate:%s] final error (falling back to source): %v", r.id, err)
			translated = chunk.Text
			t2MS = time.Now().UnixMilli()
		} else {
			translated = full
			t2MS = firstToken.Load()
			if t2MS == 0 {
				t2MS = time.Now().UnixMilli()
			}
		}
	}

	if strings.TrimSpace(translated) == "" {
		translated = chunk.Text
	}

	finalMsg := r.buildSubtitleMsg(chunk.SegmentID, protocol.SubtitleFinal, chunk.Speaker, chunk.Text, translated, chunk.StartMS, chunk.EndMS, chunk.T0MS, chunk.T1MS, t2MS)

	// Update rolling context, replay history, and async SRT writer.
	r.ctxRing.Push(chunk.Text, translated)

	r.mu.Lock()
	r.finalCount++
	seqNum := r.finalCount
	r.replayHistory = append(r.replayHistory, finalMsg)
	if len(r.replayHistory) > 3 {
		r.replayHistory = r.replayHistory[len(r.replayHistory)-3:]
	}
	r.mu.Unlock()

	r.srtWriter.Enqueue(srt.FinalSegment{
		SegmentID:      chunk.SegmentID,
		Speaker:        chunk.Speaker,
		SourceText:     chunk.Text,
		TranslatedText: translated,
		StartMS:        chunk.StartMS,
		EndMS:          chunk.EndMS,
	})

	if r.dbStore != nil {
		cueRow := db.CueRow{
			RoomID:         r.id,
			SegmentID:      chunk.SegmentID,
			Seq:            seqNum,
			Speaker:        chunk.Speaker,
			SourceText:     chunk.Text,
			TranslatedText: translated,
			StartMS:        chunk.StartMS,
			EndMS:          chunk.EndMS,
		}
		go func() {
			ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
			defer cancel()
			if err := r.dbStore.InsertCue(ctx, cueRow); err != nil {
				log.Printf("[db:%s] insert cue error: %v", cueRow.RoomID, err)
			}
		}()
	}

	r.broadcastSubtitle(finalMsg)
	log.Printf("[pipeline:%s] final %s | asr=%dms ttft=%dms total=%dms | %q -> %q",
		r.id, chunk.SegmentID, finalMsg.ASRLatencyMS, finalMsg.TTFTMS, finalMsg.LatencyMS, chunk.Text, translated)
}

func (r *Room) buildSubtitleMsg(segID, status, speaker, src, translated string, startMS, endMS, t0MS, t1MS, t2MS int64) protocol.SubtitleMessage {
	nowMS := time.Now().UnixMilli()
	var asrLat, ttft, total int64
	if t0MS > 0 && t1MS >= t0MS {
		asrLat = t1MS - t0MS
	}
	if t1MS > 0 && t2MS >= t1MS {
		ttft = t2MS - t1MS
	}
	if t0MS > 0 && t2MS >= t0MS {
		total = t2MS - t0MS
	} else if t0MS > 0 && t1MS >= t0MS {
		total = t1MS - t0MS
	}

	r.mu.RLock()
	sourceLang := r.sourceLang
	targetLang := r.targetLang
	r.mu.RUnlock()

	return protocol.SubtitleMessage{
		Type:           protocol.TypeSubtitle,
		RoomID:         r.id,
		SegmentID:      segID,
		Status:         status,
		Speaker:        speaker,
		SourceText:     src,
		TranslatedText: translated,
		SourceLang:     sourceLang,
		TargetLang:     targetLang,
		StartMS:        startMS,
		EndMS:          endMS,
		ServerTS:       nowMS,
		T0MS:           t0MS,
		T1MS:           t1MS,
		T2MS:           t2MS,
		ASRLatencyMS:   asrLat,
		TTFTMS:         ttft,
		LatencyMS:      total,
	}
}

func (r *Room) setStatusAndBroadcast(status, detail string) {
	r.mu.Lock()
	r.status = status
	msg := r.makeStatusMessageLocked(status, detail)
	r.mu.Unlock()
	r.broadcastRaw(msg)
}

func (r *Room) broadcastStatus(status, detail string) {
	r.mu.RLock()
	msg := r.makeStatusMessageLocked(status, detail)
	r.mu.RUnlock()
	r.broadcastRaw(msg)
}

func (r *Room) makeStatusMessageLocked(status, detail string) protocol.StatusMessage {
	var startTS int64
	if !r.sessionStartTime.IsZero() {
		startTS = r.sessionStartTime.UnixMilli()
	}
	return protocol.StatusMessage{
		Type:           protocol.TypeStatus,
		RoomID:         r.id,
		Status:         status,
		SourceLang:     r.sourceLang,
		TargetLang:     r.targetLang,
		SessionStartTS: startTS,
		FinalCount:     r.finalCount,
		Detail:         detail,
		ServerTS:       time.Now().UnixMilli(),
	}
}

func (r *Room) broadcastSubtitle(msg protocol.SubtitleMessage) {
	r.broadcastRaw(msg)
}

func (r *Room) broadcastRaw(payload any) {
	raw, err := json.Marshal(payload)
	if err != nil {
		return
	}

	r.mu.RLock()
	targets := make([]*Client, 0, len(r.screens)+1)
	for c := range r.screens {
		targets = append(targets, c)
	}
	if r.ingestClient != nil {
		targets = append(targets, r.ingestClient)
	}
	r.mu.RUnlock()

	for _, c := range targets {
		select {
		case c.Send <- raw:
		default:
			// Drop oldest frame if a display client is lagging so live streaming never blocks.
			select {
			case <-c.Send:
			default:
			}
			select {
			case c.Send <- raw:
			default:
			}
		}
	}
}

func enqueueJSON(c *Client, payload any) {
	raw, err := json.Marshal(payload)
	if err != nil {
		return
	}
	select {
	case c.Send <- raw:
	default:
	}
}

func wordCount(s string) int {
	return len(strings.Fields(strings.TrimSpace(s)))
}
