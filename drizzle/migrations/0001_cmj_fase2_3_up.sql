-- CMJ Flandes: Migración aditiva Fases 2 y 3 (auto-registro, recuperación de contraseña, banco de ideas, encuestas, avisos internos, plan de trabajo y certificados)
-- Segura e idempotente (IF NOT EXISTS). No destruye datos existentes.

BEGIN;

-- 1. Política editable de auto-registro y código de invitación en portal_security
ALTER TABLE portal_security
  ADD COLUMN IF NOT EXISTS require_invite_code BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS invite_expires_at TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS invite_max_uses INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS invite_used_count INTEGER NOT NULL DEFAULT 0;

-- 2. Tokens temporales para recuperación de contraseña de consejeros
CREATE TABLE IF NOT EXISTS councilor_tokens (
  id TEXT PRIMARY KEY,
  uid TEXT NOT NULL,
  email TEXT NOT NULL,
  purpose TEXT NOT NULL DEFAULT 'reset_password',
  token_hash TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS councilor_tokens_uid_purpose_idx
  ON councilor_tokens (uid, purpose);

-- 3. Banco de Ideas: comentarios, adjuntos, motivo de descarte, visibilidad pública y entidad enlazada
ALTER TABLE ideas_inbox
  ADD COLUMN IF NOT EXISTS comments JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS rejection_reason TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS public_visible BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS linked_entity_type TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS linked_entity_id TEXT NOT NULL DEFAULT '';

-- 4. Encuestas y Convocatorias: preguntas estructuradas, anonimato, audiencia y recordatorios
ALTER TABLE calls_surveys
  ADD COLUMN IF NOT EXISTS questions JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS anonymous BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS audience_type TEXT NOT NULL DEFAULT 'publico',
  ADD COLUMN IF NOT EXISTS audience_target_id TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS last_reminded_at TEXT NOT NULL DEFAULT '';

ALTER TABLE survey_responses
  ADD COLUMN IF NOT EXISTS answers JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS respondent_uid TEXT NOT NULL DEFAULT '';

CREATE INDEX IF NOT EXISTS survey_responses_survey_uid_idx
  ON survey_responses (survey_id, respondent_uid);

-- 5. Avisos internos institucionales con confirmación de lectura
CREATE TABLE IF NOT EXISTS internal_announcements (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  priority TEXT NOT NULL DEFAULT 'normal',
  audience_type TEXT NOT NULL DEFAULT 'todos',
  audience_target_id TEXT NOT NULL DEFAULT '',
  attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
  read_by_uids JSONB NOT NULL DEFAULT '[]'::jsonb,
  sent_to_chat_room_id TEXT NOT NULL DEFAULT '',
  author_uid TEXT NOT NULL,
  author_name TEXT NOT NULL,
  author_role_label TEXT NOT NULL DEFAULT 'Consejero',
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS internal_announcements_created_idx
  ON internal_announcements (created_at);

-- 6. Plan de Trabajo: detalle, prioridad, responsable, vencimiento, subtareas, comentarios y vínculos
ALTER TABLE work_plans
  ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS priority TEXT NOT NULL DEFAULT 'media',
  ADD COLUMN IF NOT EXISTS assignee_uid TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS assignee_name TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS due_date TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS subtasks JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS comments JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS linked_idea_id TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS linked_session_id TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS created_by_uid TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS created_at TIMESTAMP NOT NULL DEFAULT NOW();

-- 7. Certificados oficiales emitidos por Mesa Directiva / Secretaría con verificación pública
CREATE TABLE IF NOT EXISTS certificates (
  id TEXT PRIMARY KEY,
  verification_code TEXT NOT NULL UNIQUE,
  recipient_uid TEXT NOT NULL,
  recipient_name TEXT NOT NULL,
  recipient_role TEXT NOT NULL,
  commission_id TEXT NOT NULL DEFAULT '',
  commission_name TEXT NOT NULL DEFAULT '',
  period_label TEXT NOT NULL DEFAULT '2026',
  cert_type TEXT NOT NULL DEFAULT 'participacion',
  title TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  metrics JSONB NOT NULL DEFAULT '{}'::jsonb,
  issued_by_uid TEXT NOT NULL,
  issued_by_name TEXT NOT NULL,
  revoked BOOLEAN NOT NULL DEFAULT false,
  revoke_reason TEXT NOT NULL DEFAULT '',
  revoked_at TEXT NOT NULL DEFAULT '',
  issued_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS certificates_code_idx ON certificates (verification_code);
CREATE INDEX IF NOT EXISTS certificates_recipient_idx ON certificates (recipient_uid);

COMMIT;
