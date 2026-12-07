-- Minimal Supabase Postgres schema for Khemify Live
-- Applied automatically on Go gateway startup (or paste into Supabase SQL Editor).

CREATE TABLE IF NOT EXISTS sessions (
    room_id     TEXT PRIMARY KEY,
    title       TEXT NOT NULL DEFAULT '',
    platform    TEXT NOT NULL DEFAULT 'google_meet',
    glossary    TEXT NOT NULL DEFAULT '',
    source_lang TEXT NOT NULL DEFAULT 'auto',
    target_lang TEXT NOT NULL DEFAULT 'en',
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sessions_updated_at
    ON sessions (updated_at DESC);

CREATE TABLE IF NOT EXISTS transcript_cues (
    id              BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    room_id         TEXT NOT NULL REFERENCES sessions(room_id) ON DELETE CASCADE,
    segment_id      TEXT NOT NULL,
    seq             INTEGER NOT NULL DEFAULT 1,
    speaker         TEXT NOT NULL DEFAULT '',
    source_text     TEXT NOT NULL DEFAULT '',
    translated_text TEXT NOT NULL DEFAULT '',
    start_ms        BIGINT NOT NULL DEFAULT 0,
    end_ms          BIGINT NOT NULL DEFAULT 0,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT uq_transcript_cues_room_segment UNIQUE (room_id, segment_id)
);

CREATE INDEX IF NOT EXISTS idx_transcript_cues_room_seq
    ON transcript_cues (room_id, seq, id);

CREATE TABLE IF NOT EXISTS workspace_dictionary (
    id         SMALLINT PRIMARY KEY CHECK (id = 1),
    terms      JSONB NOT NULL DEFAULT '[]'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO workspace_dictionary (id, terms)
VALUES (1, '[]'::jsonb)
ON CONFLICT (id) DO NOTHING;
