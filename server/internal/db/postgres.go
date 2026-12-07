package db

import (
	"context"
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
	"log"
	"strings"
	"time"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgxpool"
)

//go:embed schema.sql
var schemaSQL string

// SessionRow represents one meeting room in Postgres.
type SessionRow struct {
	RoomID     string
	Title      string
	Platform   string
	Glossary   string
	SourceLang string
	TargetLang string
	CreatedTS  int64
	UpdatedTS  int64
}

// CueRow represents one finalized subtitle cue in Postgres.
type CueRow struct {
	RoomID         string
	SegmentID      string
	Seq            int
	Speaker        string
	SourceText     string
	TranslatedText string
	StartMS        int64
	EndMS          int64
}

// Store wraps a pgxpool connection pool configured for Supabase PgBouncer transaction pooling.
type Store struct {
	pool *pgxpool.Pool
}

// Open connects to Supabase Postgres if DATABASE_URL (or DIRECT_URL) is configured with a real password.
// Returns (nil, nil) if unconfigured or still using a [YOUR-PASSWORD] placeholder so local disk fallback stays active.
func Open(ctx context.Context, databaseURL, directURL string) (*Store, error) {
	connStr := strings.TrimSpace(databaseURL)
	if connStr == "" {
		connStr = strings.TrimSpace(directURL)
	}
	if connStr == "" {
		return nil, nil
	}
	if strings.Contains(connStr, "[YOUR-PASSWORD]") || strings.Contains(connStr, "YOUR-PASSWORD") {
		log.Printf("[db] DATABASE_URL still contains [YOUR-PASSWORD] placeholder; using local disk store until password is set")
		return nil, nil
	}

	poolCfg, err := pgxpool.ParseConfig(connStr)
	if err != nil {
		return nil, fmt.Errorf("parse DATABASE_URL: %w", err)
	}
	// Critical for Supabase PgBouncer transaction pooler (port 6543): avoid server-side prepared statements.
	poolCfg.ConnConfig.DefaultQueryExecMode = pgx.QueryExecModeSimpleProtocol
	poolCfg.MaxConns = 8
	poolCfg.MinConns = 1
	poolCfg.MaxConnLifetime = 30 * time.Minute
	poolCfg.MaxConnIdleTime = 5 * time.Minute

	connectCtx, cancel := context.WithTimeout(ctx, 8*time.Second)
	defer cancel()

	pool, err := pgxpool.NewWithConfig(connectCtx, poolCfg)
	if err != nil {
		return nil, fmt.Errorf("open pgxpool: %w", err)
	}
	if err := pool.Ping(connectCtx); err != nil {
		pool.Close()
		return nil, fmt.Errorf("ping postgres: %w", err)
	}

	s := &Store{pool: pool}
	if err := s.migrate(connectCtx, strings.TrimSpace(directURL)); err != nil {
		pool.Close()
		return nil, fmt.Errorf("apply minimal schema: %w", err)
	}
	return s, nil
}

func (s *Store) Close() {
	if s != nil && s.pool != nil {
		s.pool.Close()
	}
}

func (s *Store) migrate(ctx context.Context, directURL string) error {
	// Prefer DIRECT_URL for DDL migrations if supplied and not a placeholder; fall back to runtime pool.
	if directURL != "" && !strings.Contains(directURL, "[YOUR-PASSWORD]") && !strings.Contains(directURL, "YOUR-PASSWORD") {
		cfg, err := pgx.ParseConfig(directURL)
		if err == nil {
			cfg.DefaultQueryExecMode = pgx.QueryExecModeSimpleProtocol
			if conn, err := pgx.ConnectConfig(ctx, cfg); err == nil {
				defer conn.Close(ctx)
				if _, err := conn.Exec(ctx, schemaSQL); err == nil {
					return nil
				}
			}
		}
	}
	_, err := s.pool.Exec(ctx, schemaSQL)
	return err
}

func (s *Store) UpsertSession(ctx context.Context, row SessionRow) error {
	if s == nil {
		return nil
	}
	now := time.Now()
	createdAt := now
	if row.CreatedTS > 0 {
		createdAt = time.UnixMilli(row.CreatedTS)
	}
	updatedAt := now
	if row.UpdatedTS > 0 {
		updatedAt = time.UnixMilli(row.UpdatedTS)
	}
	_, err := s.pool.Exec(ctx, `
		INSERT INTO sessions (room_id, title, platform, glossary, source_lang, target_lang, created_at, updated_at)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
		ON CONFLICT (room_id) DO UPDATE SET
			title = CASE WHEN EXCLUDED.title <> '' THEN EXCLUDED.title ELSE sessions.title END,
			platform = EXCLUDED.platform,
			glossary = EXCLUDED.glossary,
			source_lang = EXCLUDED.source_lang,
			target_lang = EXCLUDED.target_lang,
			updated_at = EXCLUDED.updated_at
	`, row.RoomID, row.Title, row.Platform, row.Glossary, row.SourceLang, row.TargetLang, createdAt, updatedAt)
	return err
}

func (s *Store) GetSession(ctx context.Context, roomID string) (SessionRow, bool, error) {
	if s == nil {
		return SessionRow{}, false, nil
	}
	var row SessionRow
	var createdAt, updatedAt time.Time
	err := s.pool.QueryRow(ctx, `
		SELECT room_id, title, platform, glossary, source_lang, target_lang, created_at, updated_at
		FROM sessions
		WHERE room_id = $1
	`, roomID).Scan(
		&row.RoomID, &row.Title, &row.Platform, &row.Glossary,
		&row.SourceLang, &row.TargetLang, &createdAt, &updatedAt,
	)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return SessionRow{}, false, nil
		}
		return SessionRow{}, false, err
	}
	row.CreatedTS = createdAt.UnixMilli()
	row.UpdatedTS = updatedAt.UnixMilli()
	return row, true, nil
}

func (s *Store) ListSessions(ctx context.Context, limit int) ([]SessionRow, error) {
	if s == nil {
		return nil, nil
	}
	if limit <= 0 {
		limit = 100
	}
	rows, err := s.pool.Query(ctx, `
		SELECT room_id, title, platform, glossary, source_lang, target_lang, created_at, updated_at
		FROM sessions
		ORDER BY updated_at DESC
		LIMIT $1
	`, limit)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []SessionRow
	for rows.Next() {
		var r SessionRow
		var createdAt, updatedAt time.Time
		if err := rows.Scan(
			&r.RoomID, &r.Title, &r.Platform, &r.Glossary,
			&r.SourceLang, &r.TargetLang, &createdAt, &updatedAt,
		); err != nil {
			return nil, err
		}
		r.CreatedTS = createdAt.UnixMilli()
		r.UpdatedTS = updatedAt.UnixMilli()
		out = append(out, r)
	}
	return out, rows.Err()
}

func (s *Store) DeleteSession(ctx context.Context, roomID string) error {
	if s == nil {
		return nil
	}
	_, err := s.pool.Exec(ctx, `DELETE FROM sessions WHERE room_id = $1`, roomID)
	return err
}

func (s *Store) InsertCue(ctx context.Context, cue CueRow) error {
	if s == nil {
		return nil
	}
	// Ensure parent session exists before inserting cue.
	_, _ = s.pool.Exec(ctx, `
		INSERT INTO sessions (room_id, updated_at)
		VALUES ($1, now())
		ON CONFLICT (room_id) DO UPDATE SET updated_at = now()
	`, cue.RoomID)

	_, err := s.pool.Exec(ctx, `
		INSERT INTO transcript_cues (room_id, segment_id, seq, speaker, source_text, translated_text, start_ms, end_ms)
		VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
		ON CONFLICT (room_id, segment_id) DO UPDATE SET
			source_text = EXCLUDED.source_text,
			translated_text = EXCLUDED.translated_text,
			start_ms = EXCLUDED.start_ms,
			end_ms = EXCLUDED.end_ms
	`, cue.RoomID, cue.SegmentID, cue.Seq, cue.Speaker, cue.SourceText, cue.TranslatedText, cue.StartMS, cue.EndMS)
	return err
}

func (s *Store) ListSessionCues(ctx context.Context, roomID string) ([]CueRow, error) {
	if s == nil {
		return nil, nil
	}
	rows, err := s.pool.Query(ctx, `
		SELECT room_id, segment_id, seq, speaker, source_text, translated_text, start_ms, end_ms
		FROM transcript_cues
		WHERE room_id = $1
		ORDER BY seq ASC, id ASC
	`, roomID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	var out []CueRow
	for rows.Next() {
		var c CueRow
		if err := rows.Scan(
			&c.RoomID, &c.SegmentID, &c.Seq, &c.Speaker,
			&c.SourceText, &c.TranslatedText, &c.StartMS, &c.EndMS,
		); err != nil {
			return nil, err
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

func (s *Store) GetDictionary(ctx context.Context) ([]string, int64, error) {
	if s == nil {
		return nil, 0, nil
	}
	var raw []byte
	var updatedAt time.Time
	err := s.pool.QueryRow(ctx, `
		SELECT terms, updated_at
		FROM workspace_dictionary
		WHERE id = 1
	`).Scan(&raw, &updatedAt)
	if err != nil {
		if errors.Is(err, pgx.ErrNoRows) {
			return []string{}, 0, nil
		}
		return nil, 0, err
	}
	var terms []string
	if len(raw) > 0 {
		_ = json.Unmarshal(raw, &terms)
	}
	if terms == nil {
		terms = []string{}
	}
	return terms, updatedAt.UnixMilli(), nil
}

func (s *Store) SetDictionary(ctx context.Context, terms []string) (int64, error) {
	if s == nil {
		return time.Now().UnixMilli(), nil
	}
	if terms == nil {
		terms = []string{}
	}
	raw, err := json.Marshal(terms)
	if err != nil {
		return 0, err
	}
	var updatedAt time.Time
	err = s.pool.QueryRow(ctx, `
		INSERT INTO workspace_dictionary (id, terms, updated_at)
		VALUES (1, $1::jsonb, now())
		ON CONFLICT (id) DO UPDATE SET terms = EXCLUDED.terms, updated_at = now()
		RETURNING updated_at
	`, string(raw)).Scan(&updatedAt)
	if err != nil {
		return 0, err
	}
	return updatedAt.UnixMilli(), nil
}
