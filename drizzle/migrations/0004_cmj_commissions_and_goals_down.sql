-- Rollback migración 0004
ALTER TABLE commissions DROP COLUMN IF EXISTS goals;
ALTER TABLE commissions DROP COLUMN IF EXISTS objective;
