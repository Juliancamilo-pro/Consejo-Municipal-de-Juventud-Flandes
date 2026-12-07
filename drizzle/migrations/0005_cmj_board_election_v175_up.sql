-- Migración 0005 (v1.7.5): Sistema de elección de Mesa Directiva con escrutinio oficial, recibos de voto secretos y periodo automático 1 año
ALTER TABLE votes ADD COLUMN IF NOT EXISTS scrutiny_completed_at TEXT NOT NULL DEFAULT '';
ALTER TABLE votes ADD COLUMN IF NOT EXISTS term_start_date TEXT NOT NULL DEFAULT '';
ALTER TABLE votes ADD COLUMN IF NOT EXISTS term_end_date TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS vote_receipts (
  id TEXT PRIMARY KEY,
  vote_id TEXT NOT NULL,
  voter_uid TEXT NOT NULL,
  receipt_code TEXT NOT NULL UNIQUE,
  cast_at TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS vote_receipts_vote_voter_uidx
  ON vote_receipts (vote_id, voter_uid);

CREATE INDEX IF NOT EXISTS vote_receipts_code_idx
  ON vote_receipts (receipt_code);
