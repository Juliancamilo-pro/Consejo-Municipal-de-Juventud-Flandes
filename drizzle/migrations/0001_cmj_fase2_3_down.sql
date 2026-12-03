-- CMJ Flandes: Reversión explícita de migración Fases 2 y 3
-- Ejecutar únicamente si se desea revertir exactamente los objetos agregados en 0001_cmj_fase2_3_up.sql.

BEGIN;

DROP INDEX IF EXISTS certificates_recipient_idx;
DROP INDEX IF EXISTS certificates_code_idx;
DROP TABLE IF EXISTS certificates;

ALTER TABLE work_plans
  DROP COLUMN IF EXISTS created_at,
  DROP COLUMN IF EXISTS created_by_uid,
  DROP COLUMN IF EXISTS linked_session_id,
  DROP COLUMN IF EXISTS linked_idea_id,
  DROP COLUMN IF EXISTS comments,
  DROP COLUMN IF EXISTS subtasks,
  DROP COLUMN IF EXISTS due_date,
  DROP COLUMN IF EXISTS assignee_name,
  DROP COLUMN IF EXISTS assignee_uid,
  DROP COLUMN IF EXISTS priority,
  DROP COLUMN IF EXISTS description;

DROP INDEX IF EXISTS internal_announcements_created_idx;
DROP TABLE IF EXISTS internal_announcements;

DROP INDEX IF EXISTS survey_responses_survey_uid_idx;
ALTER TABLE survey_responses
  DROP COLUMN IF EXISTS respondent_uid,
  DROP COLUMN IF EXISTS answers;

ALTER TABLE calls_surveys
  DROP COLUMN IF EXISTS last_reminded_at,
  DROP COLUMN IF EXISTS audience_target_id,
  DROP COLUMN IF EXISTS audience_type,
  DROP COLUMN IF EXISTS anonymous,
  DROP COLUMN IF EXISTS questions;

ALTER TABLE ideas_inbox
  DROP COLUMN IF EXISTS linked_entity_id,
  DROP COLUMN IF EXISTS linked_entity_type,
  DROP COLUMN IF EXISTS public_visible,
  DROP COLUMN IF EXISTS rejection_reason,
  DROP COLUMN IF EXISTS attachments,
  DROP COLUMN IF EXISTS comments;

DROP INDEX IF EXISTS councilor_tokens_uid_purpose_idx;
DROP TABLE IF EXISTS councilor_tokens;

ALTER TABLE portal_security
  DROP COLUMN IF EXISTS invite_used_count,
  DROP COLUMN IF EXISTS invite_max_uses,
  DROP COLUMN IF EXISTS invite_expires_at,
  DROP COLUMN IF EXISTS require_invite_code;

COMMIT;
