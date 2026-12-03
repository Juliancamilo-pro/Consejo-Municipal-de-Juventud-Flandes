-- CMJ Flandes: Reversión explícita de migración 0002 (Documentos, Planillas, Oficios y Carga Fragmentada)

BEGIN;

DROP INDEX IF EXISTS issued_letters_year_idx;
DROP TABLE IF EXISTS issued_letters;
DROP TABLE IF EXISTS letter_counters;

ALTER TABLE letter_templates
  DROP COLUMN IF EXISTS is_system_default,
  DROP COLUMN IF EXISTS signature_image_url,
  DROP COLUMN IF EXISTS letterhead_config,
  DROP COLUMN IF EXISTS stamp_text,
  DROP COLUMN IF EXISTS footer_text,
  DROP COLUMN IF EXISTS variables,
  DROP COLUMN IF EXISTS description;

DROP INDEX IF EXISTS spreadsheets_commission_idx;
DROP TABLE IF EXISTS spreadsheets;

DROP INDEX IF EXISTS document_access_logs_doc_idx;
DROP TABLE IF EXISTS document_access_logs;

DROP INDEX IF EXISTS document_shares_doc_idx;
DROP TABLE IF EXISTS document_shares;

DROP INDEX IF EXISTS documents_status_scope_idx;
ALTER TABLE documents
  DROP COLUMN IF EXISTS view_count,
  DROP COLUMN IF EXISTS download_count,
  DROP COLUMN IF EXISTS search_text,
  DROP COLUMN IF EXISTS checksum,
  DROP COLUMN IF EXISTS linked_entity_id,
  DROP COLUMN IF EXISTS linked_entity_type,
  DROP COLUMN IF EXISTS allowed_commission_ids,
  DROP COLUMN IF EXISTS access_scope,
  DROP COLUMN IF EXISTS retention_days,
  DROP COLUMN IF EXISTS deleted_by_uid,
  DROP COLUMN IF EXISTS deleted_at,
  DROP COLUMN IF EXISTS status,
  DROP COLUMN IF EXISTS tags,
  DROP COLUMN IF EXISTS description;

DROP INDEX IF EXISTS media_upload_sessions_expires_idx;
DROP TABLE IF EXISTS media_upload_sessions;

COMMIT;
