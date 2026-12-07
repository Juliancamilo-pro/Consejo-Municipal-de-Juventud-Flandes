-- Reversión Migración 0005 (v1.7.5)
DROP INDEX IF EXISTS vote_receipts_code_idx;
DROP INDEX IF EXISTS vote_receipts_vote_voter_uidx;
DROP TABLE IF EXISTS vote_receipts;

ALTER TABLE votes DROP COLUMN IF EXISTS term_end_date;
ALTER TABLE votes DROP COLUMN IF EXISTS term_start_date;
ALTER TABLE votes DROP COLUMN IF EXISTS scrutiny_completed_at;
