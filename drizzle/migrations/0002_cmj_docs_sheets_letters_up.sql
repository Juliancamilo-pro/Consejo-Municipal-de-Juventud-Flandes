-- CMJ Flandes: Migración aditiva Documentos, Planillas Persistentes, Oficios Emitidos y Subida Fragmentada
-- Segura e idempotente (IF NOT EXISTS). No destruye datos existentes.

BEGIN;

-- 1. Sesiones de carga por fragmentos (archivos > 2.4 MB sin superar el límite de 4.5 MB de Vercel)
CREATE TABLE IF NOT EXISTS media_upload_sessions (
  id TEXT PRIMARY KEY,
  uploaded_by_uid TEXT NOT NULL,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  total_size INTEGER NOT NULL DEFAULT 0,
  total_chunks INTEGER NOT NULL DEFAULT 1,
  chunks_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  expires_at TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS media_upload_sessions_expires_idx
  ON media_upload_sessions (expires_at);

-- 2. Mejoras a Archivo Documental (metadatos, etiquetas, papelera, permisos granulares, vínculo y contadores)
ALTER TABLE documents
  ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS tags JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'activo',
  ADD COLUMN IF NOT EXISTS deleted_at TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS deleted_by_uid TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS retention_days INTEGER NOT NULL DEFAULT 30,
  ADD COLUMN IF NOT EXISTS access_scope TEXT NOT NULL DEFAULT 'todos_consejeros',
  ADD COLUMN IF NOT EXISTS allowed_commission_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS linked_entity_type TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS linked_entity_id TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS checksum TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS search_text TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS download_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS view_count INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS documents_status_scope_idx
  ON documents (status, access_scope);

-- 3. Enlaces temporales de compartición segura y trazabilidad de accesos
CREATE TABLE IF NOT EXISTS document_shares (
  id TEXT PRIMARY KEY,
  document_id TEXT NOT NULL,
  token TEXT NOT NULL UNIQUE,
  expires_at TEXT NOT NULL DEFAULT '',
  allow_download BOOLEAN NOT NULL DEFAULT true,
  max_views INTEGER NOT NULL DEFAULT 0,
  view_count INTEGER NOT NULL DEFAULT 0,
  created_by_uid TEXT NOT NULL,
  created_by_name TEXT NOT NULL DEFAULT '',
  revoked_at TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS document_shares_doc_idx
  ON document_shares (document_id);

CREATE TABLE IF NOT EXISTS document_access_logs (
  id TEXT PRIMARY KEY,
  document_id TEXT NOT NULL,
  actor_uid TEXT NOT NULL DEFAULT '',
  actor_name TEXT NOT NULL DEFAULT '',
  action TEXT NOT NULL DEFAULT 'vista',
  share_token TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS document_access_logs_doc_idx
  ON document_access_logs (document_id, created_at);

-- 4. Planillas y hojas de cálculo persistentes con bloqueo (check-out) e historial
CREATE TABLE IF NOT EXISTS spreadsheets (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'General',
  source_type TEXT NOT NULL DEFAULT 'manual',
  commission_id TEXT NOT NULL DEFAULT '',
  columns_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  rows_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  locked BOOLEAN NOT NULL DEFAULT false,
  locked_by_uid TEXT NOT NULL DEFAULT '',
  locked_by_name TEXT NOT NULL DEFAULT '',
  locked_at TEXT NOT NULL DEFAULT '',
  version INTEGER NOT NULL DEFAULT 1,
  version_history JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_by_uid TEXT NOT NULL,
  created_by_name TEXT NOT NULL DEFAULT '',
  updated_by_uid TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS spreadsheets_commission_idx
  ON spreadsheets (commission_id, updated_at);

-- 5. Plantillas de Oficios enriquecidas (membrete, pie, sello, variables y defaults)
ALTER TABLE letter_templates
  ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS variables JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS footer_text TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS stamp_text TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS letterhead_config JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS signature_image_url TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS is_system_default BOOLEAN NOT NULL DEFAULT false;

-- 6. Consecutivos atómicos anuales y Registro Oficial de Oficios Emitidos
CREATE TABLE IF NOT EXISTS letter_counters (
  year INTEGER PRIMARY KEY,
  last_seq INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS issued_letters (
  id TEXT PRIMARY KEY,
  consecutive TEXT NOT NULL UNIQUE,
  year INTEGER NOT NULL,
  template_id TEXT NOT NULL DEFAULT '',
  template_title TEXT NOT NULL DEFAULT '',
  subject TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Oficio',
  recipient_name TEXT NOT NULL DEFAULT '',
  recipient_role TEXT NOT NULL DEFAULT '',
  recipient_entity TEXT NOT NULL DEFAULT '',
  recipient_email TEXT NOT NULL DEFAULT '',
  commission_id TEXT NOT NULL DEFAULT '',
  linked_entity_type TEXT NOT NULL DEFAULT '',
  linked_entity_id TEXT NOT NULL DEFAULT '',
  sender_uid TEXT NOT NULL,
  sender_name TEXT NOT NULL DEFAULT '',
  sender_role TEXT NOT NULL DEFAULT '',
  body_rendered TEXT NOT NULL,
  variables_used JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'emitido',
  document_id TEXT NOT NULL DEFAULT '',
  sent_at TEXT NOT NULL DEFAULT '',
  sent_by_email TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS issued_letters_year_idx
  ON issued_letters (year, created_at);

COMMIT;
