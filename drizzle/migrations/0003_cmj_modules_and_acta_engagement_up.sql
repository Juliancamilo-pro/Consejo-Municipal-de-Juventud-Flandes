-- Migración 0003: Agenda institucional, suspensión/alt/programación, auditoría SHA-256 e interacción pública de Actas
ALTER TABLE users ADD COLUMN IF NOT EXISTS suspension_reason TEXT NOT NULL DEFAULT '';
ALTER TABLE public_councilors ADD COLUMN IF NOT EXISTS suspension_reason TEXT NOT NULL DEFAULT '';
ALTER TABLE news_events ADD COLUMN IF NOT EXISTS publish_at TEXT NOT NULL DEFAULT '';
ALTER TABLE gallery_items ADD COLUMN IF NOT EXISTS alt_text TEXT NOT NULL DEFAULT '';
ALTER TABLE actas ADD COLUMN IF NOT EXISTS allow_comments BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS severity TEXT NOT NULL DEFAULT 'info';
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS diff_json JSONB DEFAULT NULL;
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS prev_hash TEXT NOT NULL DEFAULT '';
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS entry_hash TEXT NOT NULL DEFAULT '';

CREATE TABLE IF NOT EXISTS agenda_events (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  event_type TEXT NOT NULL DEFAULT 'actividad',
  date_iso TEXT NOT NULL,
  start_time TEXT NOT NULL DEFAULT '09:00',
  end_time TEXT NOT NULL DEFAULT '11:00',
  location TEXT NOT NULL DEFAULT '',
  commission_id TEXT NOT NULL DEFAULT '',
  linked_session_id TEXT NOT NULL DEFAULT '',
  linked_acta_id TEXT NOT NULL DEFAULT '',
  reminder_minutes INTEGER NOT NULL DEFAULT 60,
  color_hex TEXT NOT NULL DEFAULT '#047857',
  created_by_uid TEXT NOT NULL,
  created_by_name TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS agenda_events_date_idx ON agenda_events (date_iso, commission_id);

CREATE TABLE IF NOT EXISTS agenda_rsvps (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL,
  user_uid TEXT NOT NULL,
  user_name TEXT NOT NULL,
  role_label TEXT NOT NULL DEFAULT 'Consejero',
  status TEXT NOT NULL DEFAULT 'asistire',
  note TEXT NOT NULL DEFAULT '',
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS agenda_rsvps_event_user_uidx ON agenda_rsvps (event_id, user_uid);
CREATE INDEX IF NOT EXISTS agenda_rsvps_event_idx ON agenda_rsvps (event_id);

CREATE TABLE IF NOT EXISTS acta_views (
  id TEXT PRIMARY KEY,
  acta_id TEXT NOT NULL,
  viewer_key TEXT NOT NULL,
  actor_type TEXT NOT NULL DEFAULT 'anonymous',
  day_key TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS acta_views_unique_day_uidx ON acta_views (acta_id, viewer_key, day_key);
CREATE INDEX IF NOT EXISTS acta_views_acta_day_idx ON acta_views (acta_id, day_key);

CREATE TABLE IF NOT EXISTS acta_hearts (
  id TEXT PRIMARY KEY,
  acta_id TEXT NOT NULL,
  voter_key TEXT NOT NULL,
  actor_type TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS acta_hearts_unique_uidx ON acta_hearts (acta_id, voter_key);
CREATE INDEX IF NOT EXISTS acta_hearts_acta_idx ON acta_hearts (acta_id);

CREATE TABLE IF NOT EXISTS acta_comments (
  id TEXT PRIMARY KEY,
  acta_id TEXT NOT NULL,
  parent_id TEXT NOT NULL DEFAULT '',
  author_type TEXT NOT NULL,
  author_uid TEXT NOT NULL,
  author_name TEXT NOT NULL,
  author_role_badge TEXT NOT NULL,
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'visible',
  edited_at TEXT NOT NULL DEFAULT '',
  reports_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS acta_comments_acta_status_idx ON acta_comments (acta_id, status, created_at);

CREATE TABLE IF NOT EXISTS acta_comment_reports (
  id TEXT PRIMARY KEY,
  comment_id TEXT NOT NULL,
  acta_id TEXT NOT NULL,
  reporter_type TEXT NOT NULL,
  reporter_uid TEXT NOT NULL,
  reporter_name TEXT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pendiente',
  reviewed_by_uid TEXT NOT NULL DEFAULT '',
  reviewed_by_name TEXT NOT NULL DEFAULT '',
  reviewed_at TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS acta_comment_reports_unique_uidx ON acta_comment_reports (comment_id, reporter_type, reporter_uid);
CREATE INDEX IF NOT EXISTS acta_comment_reports_status_idx ON acta_comment_reports (status, created_at);
