-- Rollback migración 0003
DROP TABLE IF EXISTS acta_comment_reports;
DROP TABLE IF EXISTS acta_comments;
DROP TABLE IF EXISTS acta_hearts;
DROP TABLE IF EXISTS acta_views;
DROP TABLE IF EXISTS agenda_rsvps;
DROP TABLE IF EXISTS agenda_events;

ALTER TABLE audit_logs DROP COLUMN IF EXISTS entry_hash;
ALTER TABLE audit_logs DROP COLUMN IF EXISTS prev_hash;
ALTER TABLE audit_logs DROP COLUMN IF EXISTS diff_json;
ALTER TABLE audit_logs DROP COLUMN IF EXISTS severity;
ALTER TABLE actas DROP COLUMN IF EXISTS allow_comments;
ALTER TABLE gallery_items DROP COLUMN IF EXISTS alt_text;
ALTER TABLE news_events DROP COLUMN IF EXISTS publish_at;
ALTER TABLE public_councilors DROP COLUMN IF EXISTS suspension_reason;
ALTER TABLE users DROP COLUMN IF EXISTS suspension_reason;
