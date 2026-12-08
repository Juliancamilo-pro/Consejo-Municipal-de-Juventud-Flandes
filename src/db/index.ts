import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool, type PoolConfig } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
  var _schemaReadyPromise: Promise<void> | undefined;
}

function getConnectionString(): string {
  return (
    process.env.DATABASE_URL ||
    process.env.POSTGRES_URL ||
    process.env.POSTGRES_URL_NON_POOLING ||
    ''
  ).trim();
}

export function hasDatabaseConfig(): boolean {
  if (getConnectionString()) return true;
  return Boolean(
    process.env.SQL_HOST?.trim() &&
      process.env.SQL_USER?.trim() &&
      process.env.SQL_DB_NAME?.trim()
  );
}

function buildPoolConfig(): PoolConfig {
  const connectionString = getConnectionString();
  const isServerless = Boolean(process.env.VERCEL || process.env.AWS_LAMBDA_FUNCTION_NAME);
  const pgSslMode = (process.env.PGSSLMODE || '').trim().toLowerCase();
  const envForcesSsl = Boolean(pgSslMode && pgSslMode !== 'disable');

  if (connectionString) {
    const isLocal =
      connectionString.includes('localhost') ||
      connectionString.includes('127.0.0.1') ||
      connectionString.includes('/cloudsql/');
    const explicitDisable =
      connectionString.includes('sslmode=disable') || process.env.SQL_SSL === 'false';
    const explicitVerifyFull = connectionString.includes('sslmode=verify-full');

    let sanitizedUrl = connectionString;
    if (!explicitVerifyFull && !explicitDisable) {
      try {
        const parsed = new URL(connectionString);
        const mode = (parsed.searchParams.get('sslmode') || '').toLowerCase();
        if (mode === 'require' || mode === 'prefer' || mode === 'allow') {
          parsed.searchParams.delete('sslmode');
          sanitizedUrl = parsed.toString();
        }
      } catch {
        // Mantener URL original si no es parseable con URL()
      }
    }

    const sslConfig =
      isLocal || explicitDisable
        ? envForcesSsl
          ? { rejectUnauthorized: false }
          : false
        : explicitVerifyFull
          ? true
          : { rejectUnauthorized: false };

    return {
      connectionString: sanitizedUrl,
      ssl: sslConfig,
      max: isServerless ? 4 : 10,
      idleTimeoutMillis: isServerless ? 5000 : 15000,
      connectionTimeoutMillis: 10000,
      allowExitOnIdle: isServerless,
      statement_timeout: 12000,
      query_timeout: 15000,
    };
  }

  const host = process.env.SQL_HOST;
  const isUnixSocket = Boolean(host && host.startsWith('/'));
  const isLocalHost = host === 'localhost' || host === '127.0.0.1';
  const useSsl =
    process.env.SQL_SSL === 'true' ||
    envForcesSsl ||
    (Boolean(host) && !isUnixSocket && !isLocalHost && process.env.SQL_SSL !== 'false');

  return {
    host,
    port: process.env.SQL_PORT ? Number(process.env.SQL_PORT) : 5432,
    user: process.env.SQL_USER,
    password: process.env.SQL_PASSWORD,
    database: process.env.SQL_DB_NAME,
    ssl: useSsl && process.env.SQL_SSL !== 'false' ? { rejectUnauthorized: false } : false,
    max: isServerless ? 4 : 10,
    idleTimeoutMillis: isServerless ? 5000 : 15000,
    connectionTimeoutMillis: 10000,
    allowExitOnIdle: isServerless,
    statement_timeout: 12000,
    query_timeout: 15000,
  };
}

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool(buildPoolConfig());

    global._postgresPool.on('error', (err) => {
      console.error('SQL pool idle error:', err instanceof Error ? err.message : err);
    });
  }
  return global._postgresPool;
};

export const pool = createPool();

export const db = drizzle(pool, { schema });

export async function ensureDatabaseTables(): Promise<void> {
  if (global._schemaReadyPromise) {
    return global._schemaReadyPromise;
  }

  global._schemaReadyPromise = (async () => {
    const tableDefinitions: Array<[string, string]> = [
      [
        'users',
        `CREATE TABLE IF NOT EXISTS users (
          id SERIAL PRIMARY KEY,
          uid TEXT NOT NULL UNIQUE,
          email TEXT NOT NULL UNIQUE,
          password_hash TEXT NOT NULL,
          phone TEXT NOT NULL DEFAULT '',
          access_tier TEXT NOT NULL DEFAULT 'tier_4_member',
          role_label TEXT NOT NULL DEFAULT 'Consejero',
          commission_id TEXT NOT NULL DEFAULT '',
          active BOOLEAN NOT NULL DEFAULT true,
          verificado BOOLEAN NOT NULL DEFAULT false,
          verificado_at TEXT NOT NULL DEFAULT '',
          cargo_declarado TEXT NOT NULL DEFAULT '',
          coord_declarada_pendiente BOOLEAN NOT NULL DEFAULT false,
          coord_declarada_comision_id TEXT NOT NULL DEFAULT '',
          must_change_password BOOLEAN NOT NULL DEFAULT false,
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'allowed_accounts',
        `CREATE TABLE IF NOT EXISTS allowed_accounts (
          email_hash TEXT PRIMARY KEY,
          email TEXT NOT NULL UNIQUE,
          active BOOLEAN NOT NULL DEFAULT true,
          access_tier TEXT NOT NULL DEFAULT 'tier_4_member',
          role_label TEXT NOT NULL DEFAULT 'Consejero',
          commission_id TEXT NOT NULL DEFAULT '',
          affiliation_type TEXT NOT NULL DEFAULT '',
          affiliation_name TEXT NOT NULL DEFAULT '',
          account_provisioned BOOLEAN NOT NULL DEFAULT false,
          must_change_password BOOLEAN NOT NULL DEFAULT true,
          updated_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'portal_security',
        `CREATE TABLE IF NOT EXISTS portal_security (
          id TEXT PRIMARY KEY,
          invite_code_hash TEXT NOT NULL,
          initial_password_hash TEXT NOT NULL,
          updated_by_uid TEXT NOT NULL DEFAULT '',
          updated_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'portal_settings',
        `CREATE TABLE IF NOT EXISTS portal_settings (
          id TEXT PRIMARY KEY,
          hero_title TEXT NOT NULL,
          hero_subtitle TEXT NOT NULL,
          hero_image_url TEXT NOT NULL DEFAULT '',
          hero_storage_path TEXT NOT NULL DEFAULT '',
          about_text TEXT NOT NULL DEFAULT '',
          mission_text TEXT NOT NULL DEFAULT '',
          vision_text TEXT NOT NULL DEFAULT '',
          contact_email TEXT NOT NULL DEFAULT '',
          contact_address TEXT NOT NULL DEFAULT '',
          active_theme TEXT NOT NULL DEFAULT 'default',
          updated_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'public_councilors',
        `CREATE TABLE IF NOT EXISTS public_councilors (
          id TEXT PRIMARY KEY,
          uid TEXT NOT NULL UNIQUE,
          full_name TEXT NOT NULL,
          role_label TEXT NOT NULL,
          commission_id TEXT NOT NULL DEFAULT '',
          commission_name TEXT NOT NULL DEFAULT 'Sin comisión',
          affiliation_type TEXT NOT NULL DEFAULT '',
          affiliation_name TEXT NOT NULL DEFAULT '',
          email TEXT NOT NULL DEFAULT '',
          phone TEXT NOT NULL DEFAULT '',
          bio TEXT NOT NULL DEFAULT '',
          photo_url TEXT NOT NULL DEFAULT '',
          photo_thumb_url TEXT NOT NULL DEFAULT '',
          photo_medium_url TEXT NOT NULL DEFAULT '',
          storage_path TEXT NOT NULL DEFAULT '',
          instagram TEXT NOT NULL DEFAULT '',
          facebook TEXT NOT NULL DEFAULT '',
          active BOOLEAN NOT NULL DEFAULT true,
          verificado BOOLEAN NOT NULL DEFAULT false,
          verificado_at TEXT NOT NULL DEFAULT '',
          cargo_declarado TEXT NOT NULL DEFAULT '',
          coord_declarada_pendiente BOOLEAN NOT NULL DEFAULT false,
          coord_declarada_comision_id TEXT NOT NULL DEFAULT '',
          display_order INTEGER NOT NULL DEFAULT 50,
          updated_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'commissions',
        `CREATE TABLE IF NOT EXISTS commissions (
          id TEXT PRIMARY KEY,
          number INTEGER NOT NULL,
          name TEXT NOT NULL,
          icon_name TEXT NOT NULL DEFAULT 'BookOpen',
          accent_color TEXT NOT NULL DEFAULT '#2563EB',
          cover_url TEXT NOT NULL DEFAULT '',
          storage_path TEXT NOT NULL DEFAULT '',
          description TEXT NOT NULL,
          objective TEXT NOT NULL DEFAULT '',
          goals JSONB NOT NULL DEFAULT '[]'::jsonb,
          coordinator_name TEXT NOT NULL,
          coordinator_uid TEXT NOT NULL DEFAULT '',
          work_plan_summary TEXT NOT NULL DEFAULT '',
          updated_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'commission_tasks',
        `CREATE TABLE IF NOT EXISTS commission_tasks (
          id TEXT PRIMARY KEY,
          commission_id TEXT NOT NULL,
          title TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'pendiente',
          assigned_name TEXT NOT NULL DEFAULT '',
          due_date TEXT NOT NULL DEFAULT '',
          created_by_uid TEXT NOT NULL,
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'news_events',
        `CREATE TABLE IF NOT EXISTS news_events (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          type TEXT NOT NULL DEFAULT 'noticia',
          summary TEXT NOT NULL,
          content TEXT NOT NULL,
          cover_url TEXT NOT NULL DEFAULT '',
          storage_path TEXT NOT NULL DEFAULT '',
          commission_id TEXT NOT NULL,
          event_date TEXT NOT NULL DEFAULT '',
          location TEXT NOT NULL DEFAULT '',
          author_uid TEXT NOT NULL,
          author_name TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'publicado',
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'gallery_albums',
        `CREATE TABLE IF NOT EXISTS gallery_albums (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          description TEXT NOT NULL DEFAULT '',
          commission_id TEXT NOT NULL DEFAULT '',
          event_date TEXT NOT NULL DEFAULT '',
          cover_url TEXT NOT NULL DEFAULT '',
          author_uid TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'publicado',
          sort_order INTEGER NOT NULL DEFAULT 0,
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'gallery_items',
        `CREATE TABLE IF NOT EXISTS gallery_items (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          description TEXT NOT NULL DEFAULT '',
          media_type TEXT NOT NULL DEFAULT 'image',
          video_source TEXT NOT NULL DEFAULT 'upload',
          url TEXT NOT NULL,
          thumbnail_url TEXT NOT NULL DEFAULT '',
          storage_path TEXT NOT NULL DEFAULT '',
          thumbnail_storage_path TEXT NOT NULL DEFAULT '',
          commission_id TEXT NOT NULL,
          album_id TEXT NOT NULL DEFAULT '',
          sort_order INTEGER NOT NULL DEFAULT 0,
          event_date TEXT NOT NULL DEFAULT '',
          mime_type TEXT NOT NULL DEFAULT '',
          author_uid TEXT NOT NULL,
          author_name TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'publicado',
          created_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'documents',
        `CREATE TABLE IF NOT EXISTS documents (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          folder TEXT NOT NULL DEFAULT 'General',
          category TEXT NOT NULL,
          version TEXT NOT NULL DEFAULT '1.0',
          version_history JSONB NOT NULL DEFAULT '[]'::jsonb,
          file_url TEXT NOT NULL,
          storage_path TEXT NOT NULL DEFAULT '',
          file_name TEXT NOT NULL,
          mime_type TEXT NOT NULL,
          file_size INTEGER NOT NULL DEFAULT 0,
          visibility TEXT NOT NULL DEFAULT 'privado',
          commission_id TEXT NOT NULL DEFAULT '',
          uploaded_by_uid TEXT NOT NULL,
          uploaded_by_name TEXT NOT NULL,
          approved_by_presidente BOOLEAN NOT NULL DEFAULT false,
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'calls_surveys',
        `CREATE TABLE IF NOT EXISTS calls_surveys (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          kind TEXT NOT NULL DEFAULT 'convocatoria',
          description TEXT NOT NULL,
          deadline TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'abierta',
          options JSONB NOT NULL DEFAULT '[]'::jsonb,
          response_count INTEGER NOT NULL DEFAULT 0,
          created_by_uid TEXT NOT NULL,
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'survey_responses',
        `CREATE TABLE IF NOT EXISTS survey_responses (
          id TEXT PRIMARY KEY,
          survey_id TEXT NOT NULL,
          selected_option TEXT NOT NULL,
          respondent_name TEXT NOT NULL,
          respondent_email TEXT NOT NULL DEFAULT '',
          comment TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'contact_messages',
        `CREATE TABLE IF NOT EXISTS contact_messages (
          id TEXT PRIMARY KEY,
          sender_name TEXT NOT NULL,
          sender_email TEXT NOT NULL,
          subject TEXT NOT NULL,
          message TEXT NOT NULL,
          category TEXT NOT NULL DEFAULT 'Consulta',
          target_type TEXT NOT NULL DEFAULT 'board',
          target_uid TEXT NOT NULL DEFAULT '',
          radicado TEXT NOT NULL DEFAULT '',
          citizen_uid TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'nuevo',
          created_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'sessions',
        `CREATE TABLE IF NOT EXISTS sessions (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          session_type TEXT NOT NULL,
          commission_id TEXT NOT NULL DEFAULT '',
          date_iso TEXT NOT NULL,
          time_range TEXT NOT NULL DEFAULT '',
          location TEXT NOT NULL,
          agenda TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'programada',
          started_at TEXT NOT NULL DEFAULT '',
          late_after_minutes INTEGER NOT NULL DEFAULT 15,
          acta_url TEXT NOT NULL DEFAULT '',
          attendance JSONB NOT NULL DEFAULT '{}'::jsonb,
          excuses JSONB NOT NULL DEFAULT '{}'::jsonb,
          check_in_code TEXT NOT NULL DEFAULT '',
          check_in_expires_at TEXT NOT NULL DEFAULT '',
          qr_rotated_at TEXT NOT NULL DEFAULT '',
          quorum_required INTEGER NOT NULL DEFAULT 1,
          created_by_uid TEXT NOT NULL,
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'attendance_records',
        `CREATE TABLE IF NOT EXISTS attendance_records (
          id TEXT PRIMARY KEY,
          session_id TEXT NOT NULL,
          uid TEXT NOT NULL,
          status TEXT NOT NULL,
          channel TEXT NOT NULL DEFAULT 'manual',
          check_in_at TEXT NOT NULL DEFAULT '',
          recorded_by_uid TEXT NOT NULL DEFAULT '',
          recorded_by_name TEXT NOT NULL DEFAULT '',
          reason TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'attendance_history',
        `CREATE TABLE IF NOT EXISTS attendance_history (
          id TEXT PRIMARY KEY,
          session_id TEXT NOT NULL,
          uid TEXT NOT NULL,
          previous_status TEXT NOT NULL DEFAULT '',
          new_status TEXT NOT NULL,
          channel TEXT NOT NULL DEFAULT 'manual',
          actor_uid TEXT NOT NULL,
          actor_name TEXT NOT NULL,
          reason TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'actas',
        `CREATE TABLE IF NOT EXISTS actas (
          id TEXT PRIMARY KEY,
          consecutive TEXT NOT NULL,
          year INTEGER NOT NULL,
          title TEXT NOT NULL,
          template_type TEXT NOT NULL DEFAULT 'plenaria_ordinaria',
          session_id TEXT NOT NULL DEFAULT '',
          commission_id TEXT NOT NULL DEFAULT '',
          location TEXT NOT NULL DEFAULT '',
          meeting_date TEXT NOT NULL DEFAULT '',
          time_range TEXT NOT NULL DEFAULT '',
          quorum_count INTEGER NOT NULL DEFAULT 0,
          quorum_required INTEGER NOT NULL DEFAULT 1,
          agenda TEXT NOT NULL DEFAULT '',
          development TEXT NOT NULL DEFAULT '',
          propositions TEXT NOT NULL DEFAULT '',
          commitments_summary TEXT NOT NULL DEFAULT '',
          closing_notes TEXT NOT NULL DEFAULT '',
          structured_data JSONB NOT NULL DEFAULT '{}'::jsonb,
          linked_vote_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
          status TEXT NOT NULL DEFAULT 'borrador',
          parent_acta_id TEXT NOT NULL DEFAULT '',
          is_correction BOOLEAN NOT NULL DEFAULT false,
          correction_reason TEXT NOT NULL DEFAULT '',
          public_visibility TEXT NOT NULL DEFAULT 'oculto',
          public_publish_at TEXT NOT NULL DEFAULT '',
          public_published_at TEXT NOT NULL DEFAULT '',
          redact_sensitive BOOLEAN NOT NULL DEFAULT false,
          scanned_pdf_url TEXT NOT NULL DEFAULT '',
          scanned_pdf_name TEXT NOT NULL DEFAULT '',
          ai_generated_sections JSONB NOT NULL DEFAULT '[]'::jsonb,
          required_signatory_roles JSONB NOT NULL DEFAULT '[]'::jsonb,
          author_uid TEXT NOT NULL,
          author_name TEXT NOT NULL,
          signatures JSONB NOT NULL DEFAULT '[]'::jsonb,
          comments JSONB NOT NULL DEFAULT '[]'::jsonb,
          history JSONB NOT NULL DEFAULT '[]'::jsonb,
          verification_hash TEXT NOT NULL DEFAULT '',
          deleted_at TEXT NOT NULL DEFAULT '',
          deleted_by_uid TEXT NOT NULL DEFAULT '',
          deleted_by_name TEXT NOT NULL DEFAULT '',
          delete_reason TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'votes',
        `CREATE TABLE IF NOT EXISTS votes (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          description TEXT NOT NULL,
          kind TEXT NOT NULL DEFAULT 'general',
          target_role TEXT NOT NULL DEFAULT '',
          target_commission_id TEXT NOT NULL DEFAULT '',
          candidates JSONB NOT NULL DEFAULT '[]'::jsonb,
          board_positions JSONB NOT NULL DEFAULT '[]'::jsonb,
          board_tallies JSONB NOT NULL DEFAULT '{}'::jsonb,
          board_nominal_ballots JSONB NOT NULL DEFAULT '{}'::jsonb,
          allow_self_vote BOOLEAN NOT NULL DEFAULT true,
          allow_multi_role_candidate BOOLEAN NOT NULL DEFAULT false,
          winner_uid TEXT NOT NULL DEFAULT '',
          winner_name TEXT NOT NULL DEFAULT '',
          tied_candidate_uids JSONB NOT NULL DEFAULT '[]'::jsonb,
          parent_vote_id TEXT NOT NULL DEFAULT '',
          commission_id TEXT NOT NULL DEFAULT '',
          session_id TEXT NOT NULL DEFAULT '',
          vote_mode TEXT NOT NULL DEFAULT 'nominal',
          majority_type TEXT NOT NULL DEFAULT 'simple',
          options JSONB NOT NULL DEFAULT '[]'::jsonb,
          tallies JSONB NOT NULL DEFAULT '{}'::jsonb,
          nominal_ballots JSONB NOT NULL DEFAULT '{}'::jsonb,
          voter_uids JSONB NOT NULL DEFAULT '[]'::jsonb,
          quorum_required INTEGER NOT NULL DEFAULT 1,
          opens_at TEXT NOT NULL DEFAULT '',
          closes_at TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'abierta',
          result_summary TEXT NOT NULL DEFAULT '',
          deadline TEXT NOT NULL DEFAULT '',
          created_by_uid TEXT NOT NULL,
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'commitments',
        `CREATE TABLE IF NOT EXISTS commitments (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          description TEXT NOT NULL DEFAULT '',
          responsible_uid TEXT NOT NULL,
          responsible_name TEXT NOT NULL,
          commission_id TEXT NOT NULL,
          due_date TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'pendiente',
          progress INTEGER NOT NULL DEFAULT 0,
          created_by_uid TEXT NOT NULL,
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'ideas_inbox',
        `CREATE TABLE IF NOT EXISTS ideas_inbox (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          description TEXT NOT NULL,
          category TEXT NOT NULL,
          commission_id TEXT NOT NULL DEFAULT '',
          author_uid TEXT NOT NULL,
          author_name TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'nueva',
          upvoter_uids JSONB NOT NULL DEFAULT '[]'::jsonb,
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'letter_templates',
        `CREATE TABLE IF NOT EXISTS letter_templates (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          category TEXT NOT NULL,
          header_text TEXT NOT NULL DEFAULT '',
          body_template TEXT NOT NULL,
          signatory_role TEXT NOT NULL,
          updated_by_uid TEXT NOT NULL,
          updated_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'work_plans',
        `CREATE TABLE IF NOT EXISTS work_plans (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          axis TEXT NOT NULL,
          commission_id TEXT NOT NULL,
          quarter TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'planeado',
          progress INTEGER NOT NULL DEFAULT 0,
          evidence_count INTEGER NOT NULL DEFAULT 0,
          updated_by_uid TEXT NOT NULL,
          updated_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'audit_logs',
        `CREATE TABLE IF NOT EXISTS audit_logs (
          id TEXT PRIMARY KEY,
          actor_uid TEXT NOT NULL,
          actor_name TEXT NOT NULL,
          actor_role_label TEXT NOT NULL,
          action TEXT NOT NULL,
          module TEXT NOT NULL,
          target_title TEXT NOT NULL,
          created_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'media_files',
        `CREATE TABLE IF NOT EXISTS media_files (
          id TEXT PRIMARY KEY,
          file_name TEXT NOT NULL,
          mime_type TEXT NOT NULL,
          file_size INTEGER NOT NULL,
          content_base64 TEXT NOT NULL,
          uploaded_by_uid TEXT NOT NULL,
          created_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'permission_requests',
        `CREATE TABLE IF NOT EXISTS permission_requests (
          id TEXT PRIMARY KEY,
          requester_uid TEXT NOT NULL,
          requester_name TEXT NOT NULL,
          requester_email TEXT NOT NULL,
          requester_role_label TEXT NOT NULL,
          permission_key TEXT NOT NULL,
          permission_label TEXT NOT NULL,
          target_module TEXT NOT NULL,
          target_commission_id TEXT NOT NULL DEFAULT '',
          target_commission_name TEXT NOT NULL DEFAULT '',
          reason TEXT NOT NULL,
          purpose TEXT NOT NULL DEFAULT '',
          duration_type TEXT NOT NULL DEFAULT 'temporal',
          expires_at TEXT NOT NULL DEFAULT '',
          attachment_url TEXT NOT NULL DEFAULT '',
          attachment_name TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'pendiente_presidente',
          current_step_order INTEGER NOT NULL DEFAULT 1,
          rejection_reason TEXT NOT NULL DEFAULT '',
          decided_by_name TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'permission_approval_steps',
        `CREATE TABLE IF NOT EXISTS permission_approval_steps (
          id TEXT PRIMARY KEY,
          request_id TEXT NOT NULL,
          step_order INTEGER NOT NULL,
          approver_role TEXT NOT NULL,
          expected_approver_uid TEXT NOT NULL DEFAULT '',
          expected_approver_name TEXT NOT NULL DEFAULT '',
          delegated_from_uid TEXT NOT NULL DEFAULT '',
          delegated_reason TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'pendiente',
          decided_by_uid TEXT NOT NULL DEFAULT '',
          decided_by_name TEXT NOT NULL DEFAULT '',
          comment TEXT NOT NULL DEFAULT '',
          reminder_sent_at TEXT NOT NULL DEFAULT '',
          decided_at TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'granted_permissions',
        `CREATE TABLE IF NOT EXISTS granted_permissions (
          id TEXT PRIMARY KEY,
          request_id TEXT NOT NULL,
          user_uid TEXT NOT NULL,
          user_name TEXT NOT NULL,
          user_email TEXT NOT NULL,
          permission_key TEXT NOT NULL,
          permission_label TEXT NOT NULL,
          target_module TEXT NOT NULL,
          target_commission_id TEXT NOT NULL DEFAULT '',
          duration_type TEXT NOT NULL DEFAULT 'temporal',
          expires_at TEXT NOT NULL DEFAULT '',
          active BOOLEAN NOT NULL DEFAULT true,
          revoked_at TEXT NOT NULL DEFAULT '',
          revoked_by_uid TEXT NOT NULL DEFAULT '',
          revoked_by_name TEXT NOT NULL DEFAULT '',
          revocation_reason TEXT NOT NULL DEFAULT '',
          granted_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'notifications',
        `CREATE TABLE IF NOT EXISTS notifications (
          id TEXT PRIMARY KEY,
          user_uid TEXT NOT NULL,
          type TEXT NOT NULL DEFAULT 'general',
          title TEXT NOT NULL,
          message TEXT NOT NULL,
          link_module TEXT NOT NULL DEFAULT '',
          related_id TEXT NOT NULL DEFAULT '',
          read BOOLEAN NOT NULL DEFAULT false,
          created_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'dept_proposals',
        `CREATE TABLE IF NOT EXISTS dept_proposals (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          target_entity TEXT NOT NULL,
          thematic_axis TEXT NOT NULL DEFAULT 'Política Pública de Juventud',
          commission_id TEXT NOT NULL DEFAULT '',
          summary TEXT NOT NULL,
          justification TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'borrador',
          visibility TEXT NOT NULL DEFAULT 'privado',
          publication_status TEXT NOT NULL DEFAULT 'privado',
          public_approved BOOLEAN NOT NULL DEFAULT false,
          rejection_reason TEXT NOT NULL DEFAULT '',
          approved_by_uid TEXT NOT NULL DEFAULT '',
          approved_by_name TEXT NOT NULL DEFAULT '',
          approved_at TEXT NOT NULL DEFAULT '',
          attachment_url TEXT NOT NULL DEFAULT '',
          attachment_name TEXT NOT NULL DEFAULT '',
          author_uid TEXT NOT NULL,
          author_name TEXT NOT NULL,
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'dept_oversight',
        `CREATE TABLE IF NOT EXISTS dept_oversight (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          watched_entity TEXT NOT NULL,
          policy_or_plan TEXT NOT NULL,
          commission_id TEXT NOT NULL DEFAULT '',
          findings TEXT NOT NULL,
          recommendations TEXT NOT NULL DEFAULT '',
          risk_level TEXT NOT NULL DEFAULT 'medio',
          status TEXT NOT NULL DEFAULT 'en_seguimiento',
          visibility TEXT NOT NULL DEFAULT 'privado',
          publication_status TEXT NOT NULL DEFAULT 'privado',
          public_approved BOOLEAN NOT NULL DEFAULT false,
          rejection_reason TEXT NOT NULL DEFAULT '',
          approved_by_uid TEXT NOT NULL DEFAULT '',
          approved_by_name TEXT NOT NULL DEFAULT '',
          approved_at TEXT NOT NULL DEFAULT '',
          evidence_url TEXT NOT NULL DEFAULT '',
          evidence_name TEXT NOT NULL DEFAULT '',
          author_uid TEXT NOT NULL,
          author_name TEXT NOT NULL,
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'dept_reports',
        `CREATE TABLE IF NOT EXISTS dept_reports (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          report_period TEXT NOT NULL,
          session_date TEXT NOT NULL DEFAULT '',
          departamental_space TEXT NOT NULL DEFAULT 'Consejo Departamental de Juventud del Tolima',
          commission_id TEXT NOT NULL DEFAULT '',
          summary TEXT NOT NULL,
          agreements TEXT NOT NULL DEFAULT '',
          participation_strategies TEXT NOT NULL DEFAULT '',
          visibility TEXT NOT NULL DEFAULT 'privado',
          publication_status TEXT NOT NULL DEFAULT 'privado',
          public_approved BOOLEAN NOT NULL DEFAULT false,
          rejection_reason TEXT NOT NULL DEFAULT '',
          approved_by_uid TEXT NOT NULL DEFAULT '',
          approved_by_name TEXT NOT NULL DEFAULT '',
          approved_at TEXT NOT NULL DEFAULT '',
          attachment_url TEXT NOT NULL DEFAULT '',
          attachment_name TEXT NOT NULL DEFAULT '',
          author_uid TEXT NOT NULL,
          author_name TEXT NOT NULL,
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'session_agenda_proposals',
        `CREATE TABLE IF NOT EXISTS session_agenda_proposals (
          id TEXT PRIMARY KEY,
          session_id TEXT NOT NULL,
          title TEXT NOT NULL,
          justification TEXT NOT NULL,
          proposer_uid TEXT NOT NULL,
          proposer_name TEXT NOT NULL,
          proposer_role_label TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'pendiente',
          decision_notes TEXT NOT NULL DEFAULT '',
          decided_by_uid TEXT NOT NULL DEFAULT '',
          decided_by_name TEXT NOT NULL DEFAULT '',
          decided_at TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'auth_rate_limits',
        `CREATE TABLE IF NOT EXISTS auth_rate_limits (
          id TEXT PRIMARY KEY,
          attempts INTEGER NOT NULL DEFAULT 0,
          first_attempt_at TEXT NOT NULL DEFAULT '',
          locked_until TEXT NOT NULL DEFAULT '',
          updated_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'councilor_achievements',
        `CREATE TABLE IF NOT EXISTS councilor_achievements (
          id TEXT PRIMARY KEY,
          councilor_uid TEXT NOT NULL,
          title TEXT NOT NULL,
          description TEXT NOT NULL DEFAULT '',
          date TEXT NOT NULL DEFAULT '',
          category TEXT NOT NULL DEFAULT 'iniciativa',
          evidence_url TEXT NOT NULL DEFAULT '',
          created_by_uid TEXT NOT NULL,
          created_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'councilor_goals',
        `CREATE TABLE IF NOT EXISTS councilor_goals (
          id TEXT PRIMARY KEY,
          councilor_uid TEXT NOT NULL,
          title TEXT NOT NULL,
          description TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'pendiente',
          progress INTEGER NOT NULL DEFAULT 0,
          due_date TEXT NOT NULL DEFAULT '',
          created_by_uid TEXT NOT NULL,
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'councilor_hearts',
        `CREATE TABLE IF NOT EXISTS councilor_hearts (
          id TEXT PRIMARY KEY,
          councilor_uid TEXT NOT NULL,
          voter_key TEXT NOT NULL,
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          CONSTRAINT councilor_hearts_councilor_voter_idx UNIQUE (councilor_uid, voter_key)
        )`,
      ],
      [
        'role_terms',
        `CREATE TABLE IF NOT EXISTS role_terms (
          id TEXT PRIMARY KEY,
          councilor_uid TEXT NOT NULL,
          councilor_name TEXT NOT NULL DEFAULT '',
          role_label TEXT NOT NULL,
          commission_id TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'vigente',
          start_date TEXT NOT NULL DEFAULT '',
          end_date TEXT NOT NULL DEFAULT '',
          elected_by_vote_id TEXT NOT NULL DEFAULT '',
          previous_term_id TEXT NOT NULL DEFAULT '',
          handover_notes TEXT NOT NULL DEFAULT '',
          reprogram_reason TEXT NOT NULL DEFAULT '',
          cancel_reason TEXT NOT NULL DEFAULT '',
          overdue_notified_at TEXT NOT NULL DEFAULT '',
          created_by_uid TEXT NOT NULL DEFAULT 'system',
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'chat_rooms',
        `CREATE TABLE IF NOT EXISTS chat_rooms (
          id TEXT PRIMARY KEY,
          type TEXT NOT NULL,
          name TEXT NOT NULL,
          commission_id TEXT NOT NULL DEFAULT '',
          citizen_case_id TEXT NOT NULL DEFAULT '',
          direct_key TEXT UNIQUE,
          last_message_at TEXT NOT NULL DEFAULT '',
          last_message_preview TEXT NOT NULL DEFAULT '',
          last_message_sender_name TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'chat_members',
        `CREATE TABLE IF NOT EXISTS chat_members (
          room_id TEXT NOT NULL,
          uid TEXT NOT NULL,
          role TEXT NOT NULL DEFAULT 'member',
          joined_at TIMESTAMP NOT NULL DEFAULT NOW(),
          last_read_at TEXT NOT NULL DEFAULT '',
          last_read_message_id TEXT NOT NULL DEFAULT '',
          muted BOOLEAN NOT NULL DEFAULT false,
          PRIMARY KEY (room_id, uid)
        )`,
      ],
      [
        'chat_messages',
        `CREATE TABLE IF NOT EXISTS chat_messages (
          id TEXT PRIMARY KEY,
          room_id TEXT NOT NULL,
          sender_uid TEXT NOT NULL,
          sender_type TEXT NOT NULL DEFAULT 'councilor',
          kind TEXT NOT NULL DEFAULT 'text',
          body TEXT NOT NULL DEFAULT '',
          reply_to_id TEXT NOT NULL DEFAULT '',
          forwarded_from JSONB DEFAULT NULL,
          attachments JSONB NOT NULL DEFAULT '[]'::jsonb,
          mentions JSONB NOT NULL DEFAULT '[]'::jsonb,
          view_once BOOLEAN NOT NULL DEFAULT false,
          meeting_data JSONB DEFAULT NULL,
          sent_at TEXT NOT NULL DEFAULT '',
          edited_at TEXT NOT NULL DEFAULT '',
          deleted_at TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'chat_reactions',
        `CREATE TABLE IF NOT EXISTS chat_reactions (
          message_id TEXT NOT NULL,
          uid TEXT NOT NULL,
          emoji_key TEXT NOT NULL,
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          PRIMARY KEY (message_id, uid, emoji_key)
        )`,
      ],
      [
        'chat_pins',
        `CREATE TABLE IF NOT EXISTS chat_pins (
          id TEXT PRIMARY KEY,
          room_id TEXT NOT NULL,
          message_id TEXT NOT NULL,
          pinned_by_uid TEXT NOT NULL,
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          CONSTRAINT chat_pins_room_msg_idx UNIQUE (room_id, message_id)
        )`,
      ],
      [
        'chat_presence',
        `CREATE TABLE IF NOT EXISTS chat_presence (
          uid TEXT PRIMARY KEY,
          typing_room_id TEXT NOT NULL DEFAULT '',
          typing_updated_at TEXT NOT NULL DEFAULT '',
          last_seen_at TEXT NOT NULL DEFAULT '',
          updated_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'chat_media_access',
        `CREATE TABLE IF NOT EXISTS chat_media_access (
          media_id TEXT PRIMARY KEY,
          room_id TEXT NOT NULL,
          uploaded_by_uid TEXT NOT NULL,
          created_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'chat_message_receipts',
        `CREATE TABLE IF NOT EXISTS chat_message_receipts (
          message_id TEXT NOT NULL,
          recipient_uid TEXT NOT NULL,
          recipient_type TEXT NOT NULL DEFAULT 'councilor',
          sent_at TEXT NOT NULL,
          delivered_at TEXT NOT NULL DEFAULT '',
          seen_at TEXT NOT NULL DEFAULT '',
          PRIMARY KEY (message_id, recipient_uid)
        )`,
      ],
      [
        'chat_view_once_opens',
        `CREATE TABLE IF NOT EXISTS chat_view_once_opens (
          message_id TEXT NOT NULL,
          uid TEXT NOT NULL,
          opened_at TEXT NOT NULL,
          PRIMARY KEY (message_id, uid)
        )`,
      ],
      [
        'chat_starred_messages',
        `CREATE TABLE IF NOT EXISTS chat_starred_messages (
          message_id TEXT NOT NULL,
          uid TEXT NOT NULL,
          room_id TEXT NOT NULL,
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          PRIMARY KEY (message_id, uid)
        )`,
      ],
      [
        'chat_user_blocks',
        `CREATE TABLE IF NOT EXISTS chat_user_blocks (
          blocker_uid TEXT NOT NULL,
          blocked_uid TEXT NOT NULL,
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          PRIMARY KEY (blocker_uid, blocked_uid)
        )`,
      ],
      [
        'chat_reports',
        `CREATE TABLE IF NOT EXISTS chat_reports (
          id TEXT PRIMARY KEY,
          reporter_uid TEXT NOT NULL,
          room_id TEXT NOT NULL,
          message_id TEXT NOT NULL DEFAULT '',
          reason TEXT NOT NULL,
          details TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'pendiente',
          created_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'citizen_accounts',
        `CREATE TABLE IF NOT EXISTS citizen_accounts (
          uid TEXT PRIMARY KEY,
          full_name TEXT NOT NULL,
          email TEXT NOT NULL UNIQUE,
          password_hash TEXT NOT NULL,
          phone TEXT NOT NULL DEFAULT '',
          occupation TEXT NOT NULL,
          neighborhood_or_school TEXT NOT NULL,
          photo_url TEXT NOT NULL DEFAULT '',
          photo_media_id TEXT NOT NULL DEFAULT '',
          is_minor BOOLEAN NOT NULL DEFAULT false,
          guardian_name TEXT NOT NULL DEFAULT '',
          guardian_phone_or_id TEXT NOT NULL DEFAULT '',
          guardian_authorized BOOLEAN NOT NULL DEFAULT false,
          accepted_terms_at TEXT NOT NULL DEFAULT '',
          accepted_data_policy_at TEXT NOT NULL DEFAULT '',
          email_verified BOOLEAN NOT NULL DEFAULT true,
          status TEXT NOT NULL DEFAULT 'aprobada',
          rejection_reason TEXT NOT NULL DEFAULT '',
          suspension_reason TEXT NOT NULL DEFAULT '',
          reviewed_by_uid TEXT NOT NULL DEFAULT '',
          reviewed_by_name TEXT NOT NULL DEFAULT '',
          reviewed_at TEXT NOT NULL DEFAULT '',
          deleted_at TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'citizen_tokens',
        `CREATE TABLE IF NOT EXISTS citizen_tokens (
          id TEXT PRIMARY KEY,
          citizen_uid TEXT NOT NULL,
          email TEXT NOT NULL,
          purpose TEXT NOT NULL,
          token_hash TEXT NOT NULL,
          expires_at TEXT NOT NULL,
          used_at TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'citizen_portal_config',
        `CREATE TABLE IF NOT EXISTS citizen_portal_config (
          id TEXT PRIMARY KEY,
          days_general INTEGER NOT NULL DEFAULT 15,
          days_documents INTEGER NOT NULL DEFAULT 10,
          days_consultations INTEGER NOT NULL DEFAULT 30,
          show_seen_to_citizen BOOLEAN NOT NULL DEFAULT true,
          require_email_verification BOOLEAN NOT NULL DEFAULT false,
          legal_notice_register TEXT NOT NULL,
          legal_notice_mailbox TEXT NOT NULL,
          legal_notice_chat TEXT NOT NULL,
          data_policy_text TEXT NOT NULL,
          quick_replies JSONB NOT NULL DEFAULT '[]'::jsonb,
          reviewed_by_legal BOOLEAN NOT NULL DEFAULT false,
          legal_review_note TEXT NOT NULL DEFAULT '',
          updated_by_uid TEXT NOT NULL DEFAULT '',
          updated_by_name TEXT NOT NULL DEFAULT '',
          updated_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'citizen_cases',
        `CREATE TABLE IF NOT EXISTS citizen_cases (
          id TEXT PRIMARY KEY,
          radicado TEXT NOT NULL UNIQUE,
          citizen_uid TEXT NOT NULL,
          citizen_name TEXT NOT NULL,
          citizen_email TEXT NOT NULL,
          target_type TEXT NOT NULL DEFAULT 'board',
          target_uid TEXT NOT NULL DEFAULT '',
          target_commission_id TEXT NOT NULL DEFAULT '',
          assigned_uid TEXT NOT NULL DEFAULT '',
          assigned_name TEXT NOT NULL DEFAULT '',
          assigned_commission_id TEXT NOT NULL DEFAULT '',
          category TEXT NOT NULL,
          subject TEXT NOT NULL,
          message TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'recibido',
          room_id TEXT NOT NULL UNIQUE,
          due_date TEXT NOT NULL DEFAULT '',
          closed_at TEXT NOT NULL DEFAULT '',
          closed_by_uid TEXT NOT NULL DEFAULT '',
          closed_by_name TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'chat_join_requests',
        `CREATE TABLE IF NOT EXISTS chat_join_requests (
          id TEXT PRIMARY KEY,
          room_id TEXT NOT NULL,
          uid TEXT NOT NULL,
          message TEXT NOT NULL DEFAULT '',
          status TEXT NOT NULL DEFAULT 'pendiente',
          reviewed_by_uid TEXT NOT NULL DEFAULT '',
          reviewed_at TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'theme_schedules',
        `CREATE TABLE IF NOT EXISTS theme_schedules (
          id TEXT PRIMARY KEY,
          theme_id TEXT NOT NULL,
          custom_theme_id TEXT NOT NULL DEFAULT '',
          start_date TEXT NOT NULL,
          end_date TEXT NOT NULL,
          priority INTEGER NOT NULL DEFAULT 100,
          enabled BOOLEAN NOT NULL DEFAULT true,
          banner_override TEXT NOT NULL DEFAULT '',
          greeting_override TEXT NOT NULL DEFAULT '',
          created_by_uid TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'custom_themes',
        `CREATE TABLE IF NOT EXISTS custom_themes (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          subtitle TEXT NOT NULL DEFAULT '',
          greeting TEXT NOT NULL DEFAULT '',
          ribbon_text TEXT NOT NULL DEFAULT '',
          primary_color TEXT NOT NULL DEFAULT '#047857',
          secondary_color TEXT NOT NULL DEFAULT '#d97706',
          accent_color TEXT NOT NULL DEFAULT '#047857',
          banner_image_url TEXT NOT NULL DEFAULT '',
          pattern_id TEXT NOT NULL DEFAULT 'none',
          ambient_effect TEXT NOT NULL DEFAULT 'none',
          created_by_uid TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'role_permission_overrides',
        `CREATE TABLE IF NOT EXISTS role_permission_overrides (
          role_label TEXT PRIMARY KEY,
          permissions JSONB NOT NULL DEFAULT '[]'::jsonb,
          updated_by_uid TEXT NOT NULL DEFAULT '',
          updated_by_name TEXT NOT NULL DEFAULT '',
          updated_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'role_change_history',
        `CREATE TABLE IF NOT EXISTS role_change_history (
          id TEXT PRIMARY KEY,
          target_uid TEXT NOT NULL,
          target_name TEXT NOT NULL,
          previous_role TEXT NOT NULL,
          new_role TEXT NOT NULL,
          actor_uid TEXT NOT NULL,
          actor_name TEXT NOT NULL,
          reason TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'councilor_tokens',
        `CREATE TABLE IF NOT EXISTS councilor_tokens (
          id TEXT PRIMARY KEY,
          uid TEXT NOT NULL,
          email TEXT NOT NULL,
          purpose TEXT NOT NULL DEFAULT 'reset_password',
          token_hash TEXT NOT NULL,
          expires_at TEXT NOT NULL,
          used_at TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'internal_announcements',
        `CREATE TABLE IF NOT EXISTS internal_announcements (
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
        )`,
      ],
      [
        'certificates',
        `CREATE TABLE IF NOT EXISTS certificates (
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
        )`,
      ],
      [
        'media_upload_sessions',
        `CREATE TABLE IF NOT EXISTS media_upload_sessions (
          id TEXT PRIMARY KEY,
          uploaded_by_uid TEXT NOT NULL,
          file_name TEXT NOT NULL,
          mime_type TEXT NOT NULL,
          total_size INTEGER NOT NULL DEFAULT 0,
          total_chunks INTEGER NOT NULL DEFAULT 1,
          chunks_json JSONB NOT NULL DEFAULT '{}'::jsonb,
          expires_at TEXT NOT NULL,
          created_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'document_shares',
        `CREATE TABLE IF NOT EXISTS document_shares (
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
        )`,
      ],
      [
        'document_access_logs',
        `CREATE TABLE IF NOT EXISTS document_access_logs (
          id TEXT PRIMARY KEY,
          document_id TEXT NOT NULL,
          actor_uid TEXT NOT NULL DEFAULT '',
          actor_name TEXT NOT NULL DEFAULT '',
          action TEXT NOT NULL DEFAULT 'vista',
          share_token TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'spreadsheets',
        `CREATE TABLE IF NOT EXISTS spreadsheets (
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
        )`,
      ],
      [
        'letter_counters',
        `CREATE TABLE IF NOT EXISTS letter_counters (
          year INTEGER PRIMARY KEY,
          last_seq INTEGER NOT NULL DEFAULT 0,
          updated_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'issued_letters',
        `CREATE TABLE IF NOT EXISTS issued_letters (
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
        )`,
      ],
      [
        'agenda_events',
        `CREATE TABLE IF NOT EXISTS agenda_events (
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
        )`,
      ],
      [
        'agenda_rsvps',
        `CREATE TABLE IF NOT EXISTS agenda_rsvps (
          id TEXT PRIMARY KEY,
          event_id TEXT NOT NULL,
          user_uid TEXT NOT NULL,
          user_name TEXT NOT NULL,
          role_label TEXT NOT NULL DEFAULT 'Consejero',
          status TEXT NOT NULL DEFAULT 'asistire',
          note TEXT NOT NULL DEFAULT '',
          updated_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'acta_views',
        `CREATE TABLE IF NOT EXISTS acta_views (
          id TEXT PRIMARY KEY,
          acta_id TEXT NOT NULL,
          viewer_key TEXT NOT NULL,
          actor_type TEXT NOT NULL DEFAULT 'anonymous',
          day_key TEXT NOT NULL,
          created_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'acta_hearts',
        `CREATE TABLE IF NOT EXISTS acta_hearts (
          id TEXT PRIMARY KEY,
          acta_id TEXT NOT NULL,
          voter_key TEXT NOT NULL,
          actor_type TEXT NOT NULL,
          created_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'acta_comments',
        `CREATE TABLE IF NOT EXISTS acta_comments (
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
        )`,
      ],
      [
        'acta_comment_reports',
        `CREATE TABLE IF NOT EXISTS acta_comment_reports (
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
        )`,
      ],
      [
        'vote_receipts',
        `CREATE TABLE IF NOT EXISTS vote_receipts (
          id TEXT PRIMARY KEY,
          vote_id TEXT NOT NULL,
          voter_uid TEXT NOT NULL,
          receipt_code TEXT NOT NULL UNIQUE,
          cast_at TEXT NOT NULL,
          created_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'participatory_budget_votes',
        `CREATE TABLE IF NOT EXISTS participatory_budget_votes (
          id TEXT PRIMARY KEY,
          deporte INTEGER NOT NULL DEFAULT 0,
          cultura INTEGER NOT NULL DEFAULT 0,
          empleo INTEGER NOT NULL DEFAULT 0,
          ambiente INTEGER NOT NULL DEFAULT 0,
          educacion INTEGER NOT NULL DEFAULT 0,
          salud_mental INTEGER NOT NULL DEFAULT 0,
          neighborhood TEXT NOT NULL DEFAULT '',
          age_group TEXT NOT NULL DEFAULT '',
          voter_key TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'territory_reports',
        `CREATE TABLE IF NOT EXISTS territory_reports (
          id TEXT PRIMARY KEY,
          sector_id TEXT NOT NULL,
          sector_name TEXT NOT NULL,
          category TEXT NOT NULL,
          title TEXT NOT NULL,
          description TEXT NOT NULL,
          author_name TEXT NOT NULL DEFAULT 'Joven de Flandes',
          status TEXT NOT NULL DEFAULT 'recibido',
          response_note TEXT NOT NULL DEFAULT '',
          supports_count INTEGER NOT NULL DEFAULT 1,
          supporter_keys JSONB NOT NULL DEFAULT '[]'::jsonb,
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'youth_collectives',
        `CREATE TABLE IF NOT EXISTS youth_collectives (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          category TEXT NOT NULL,
          neighborhood TEXT NOT NULL,
          description TEXT NOT NULL,
          member_count INTEGER NOT NULL DEFAULT 5,
          contact_channel TEXT NOT NULL DEFAULT '',
          leader_name TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'pendiente',
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'youth_opportunities',
        `CREATE TABLE IF NOT EXISTS youth_opportunities (
          id TEXT PRIMARY KEY,
          title TEXT NOT NULL,
          organization TEXT NOT NULL,
          category TEXT NOT NULL,
          age_range TEXT NOT NULL DEFAULT '14 a 28 años',
          deadline_iso TEXT NOT NULL,
          location TEXT NOT NULL DEFAULT 'Flandes, Tolima',
          description TEXT NOT NULL,
          requirements TEXT NOT NULL DEFAULT '',
          apply_url TEXT NOT NULL DEFAULT '',
          active BOOLEAN NOT NULL DEFAULT true,
          created_by_uid TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
      [
        'volunteer_records',
        `CREATE TABLE IF NOT EXISTS volunteer_records (
          id TEXT PRIMARY KEY,
          verification_code TEXT NOT NULL UNIQUE,
          youth_name TEXT NOT NULL,
          neighborhood TEXT NOT NULL,
          school_or_entity TEXT NOT NULL DEFAULT '',
          activity_area TEXT NOT NULL,
          hours_completed INTEGER NOT NULL DEFAULT 0,
          status TEXT NOT NULL DEFAULT 'pendiente',
          notes TEXT NOT NULL DEFAULT '',
          certified_by_name TEXT NOT NULL DEFAULT '',
          certified_at TEXT NOT NULL DEFAULT '',
          created_at TIMESTAMP NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMP NOT NULL DEFAULT NOW()
        )`,
      ],
    ];

    try {
      const existingRes = await pool.query<{ table_name: string }>(
        `SELECT table_name FROM information_schema.tables WHERE table_schema = current_schema()`
      );
      const existingTables = new Set(existingRes.rows.map((r) => r.table_name));

      for (const [tableName, createSql] of tableDefinitions) {
        if (!existingTables.has(tableName)) {
          await pool.query(createSql);
        }
      }

      // Índices críticos de chat y canal ciudadano (solo si no existen aún en pg_indexes)
      const idxRes = await pool
        .query<{ indexname: string }>(
          `SELECT indexname FROM pg_indexes WHERE schemaname = current_schema()`
        )
        .catch(() => ({ rows: [] as Array<{ indexname: string }> }));
      const existingIndexes = new Set(idxRes.rows.map((r) => r.indexname));
      const chatIndexes: Array<[string, string]> = [
        [
          'chat_messages_room_created_idx',
          `CREATE INDEX IF NOT EXISTS chat_messages_room_created_idx ON chat_messages (room_id, created_at)`,
        ],
        [
          'chat_members_uid_idx',
          `CREATE INDEX IF NOT EXISTS chat_members_uid_idx ON chat_members (uid)`,
        ],
        [
          'chat_media_access_room_idx',
          `CREATE INDEX IF NOT EXISTS chat_media_access_room_idx ON chat_media_access (room_id)`,
        ],
        [
          'chat_msg_receipts_msg_idx',
          `CREATE INDEX IF NOT EXISTS chat_msg_receipts_msg_idx ON chat_message_receipts (message_id)`,
        ],
        [
          'chat_msg_receipts_recipient_idx',
          `CREATE INDEX IF NOT EXISTS chat_msg_receipts_recipient_idx ON chat_message_receipts (recipient_uid)`,
        ],
        [
          'chat_vo_opens_msg_idx',
          `CREATE INDEX IF NOT EXISTS chat_vo_opens_msg_idx ON chat_view_once_opens (message_id)`,
        ],
        [
          'citizen_accounts_status_idx',
          `CREATE INDEX IF NOT EXISTS citizen_accounts_status_idx ON citizen_accounts (status)`,
        ],
        [
          'citizen_tokens_uid_purpose_idx',
          `CREATE INDEX IF NOT EXISTS citizen_tokens_uid_purpose_idx ON citizen_tokens (citizen_uid, purpose)`,
        ],
        [
          'citizen_cases_citizen_idx',
          `CREATE INDEX IF NOT EXISTS citizen_cases_citizen_idx ON citizen_cases (citizen_uid)`,
        ],
        [
          'citizen_cases_status_idx',
          `CREATE INDEX IF NOT EXISTS citizen_cases_status_idx ON citizen_cases (status)`,
        ],
        [
          'chat_starred_uid_room_idx',
          `CREATE INDEX IF NOT EXISTS chat_starred_uid_room_idx ON chat_starred_messages (uid, room_id)`,
        ],
        [
          'chat_reports_status_idx',
          `CREATE INDEX IF NOT EXISTS chat_reports_status_idx ON chat_reports (status)`,
        ],
        [
          'chat_join_requests_room_status_idx',
          `CREATE INDEX IF NOT EXISTS chat_join_requests_room_status_idx ON chat_join_requests (room_id, status)`,
        ],
        [
          'attendance_records_session_uid_idx',
          `CREATE UNIQUE INDEX IF NOT EXISTS attendance_records_session_uid_idx ON attendance_records (session_id, uid)`,
        ],
        [
          'attendance_records_uid_idx',
          `CREATE INDEX IF NOT EXISTS attendance_records_uid_idx ON attendance_records (uid)`,
        ],
        [
          'attendance_history_session_idx',
          `CREATE INDEX IF NOT EXISTS attendance_history_session_idx ON attendance_history (session_id)`,
        ],
        [
          'attendance_history_uid_idx',
          `CREATE INDEX IF NOT EXISTS attendance_history_uid_idx ON attendance_history (uid)`,
        ],
        [
          'councilor_tokens_uid_purpose_idx',
          `CREATE INDEX IF NOT EXISTS councilor_tokens_uid_purpose_idx ON councilor_tokens (uid, purpose)`,
        ],
        [
          'survey_responses_survey_uid_idx',
          `CREATE INDEX IF NOT EXISTS survey_responses_survey_uid_idx ON survey_responses (survey_id, respondent_uid)`,
        ],
        [
          'internal_announcements_created_idx',
          `CREATE INDEX IF NOT EXISTS internal_announcements_created_idx ON internal_announcements (created_at)`,
        ],
        [
          'certificates_code_idx',
          `CREATE INDEX IF NOT EXISTS certificates_code_idx ON certificates (verification_code)`,
        ],
        [
          'certificates_recipient_idx',
          `CREATE INDEX IF NOT EXISTS certificates_recipient_idx ON certificates (recipient_uid)`,
        ],
        [
          'media_upload_sessions_expires_idx',
          `CREATE INDEX IF NOT EXISTS media_upload_sessions_expires_idx ON media_upload_sessions (expires_at)`,
        ],
        [
          'documents_status_scope_idx',
          `CREATE INDEX IF NOT EXISTS documents_status_scope_idx ON documents (status, access_scope)`,
        ],
        [
          'document_shares_doc_idx',
          `CREATE INDEX IF NOT EXISTS document_shares_doc_idx ON document_shares (document_id)`,
        ],
        [
          'document_access_logs_doc_idx',
          `CREATE INDEX IF NOT EXISTS document_access_logs_doc_idx ON document_access_logs (document_id, created_at)`,
        ],
        [
          'spreadsheets_commission_idx',
          `CREATE INDEX IF NOT EXISTS spreadsheets_commission_idx ON spreadsheets (commission_id, updated_at)`,
        ],
        [
          'issued_letters_year_idx',
          `CREATE INDEX IF NOT EXISTS issued_letters_year_idx ON issued_letters (year, created_at)`,
        ],
        [
          'agenda_events_date_idx',
          `CREATE INDEX IF NOT EXISTS agenda_events_date_idx ON agenda_events (date_iso, commission_id)`,
        ],
        [
          'agenda_rsvps_event_user_uidx',
          `CREATE UNIQUE INDEX IF NOT EXISTS agenda_rsvps_event_user_uidx ON agenda_rsvps (event_id, user_uid)`,
        ],
        [
          'agenda_rsvps_event_idx',
          `CREATE INDEX IF NOT EXISTS agenda_rsvps_event_idx ON agenda_rsvps (event_id)`,
        ],
        [
          'acta_views_unique_day_uidx',
          `CREATE UNIQUE INDEX IF NOT EXISTS acta_views_unique_day_uidx ON acta_views (acta_id, viewer_key, day_key)`,
        ],
        [
          'acta_views_acta_day_idx',
          `CREATE INDEX IF NOT EXISTS acta_views_acta_day_idx ON acta_views (acta_id, day_key)`,
        ],
        [
          'acta_hearts_unique_uidx',
          `CREATE UNIQUE INDEX IF NOT EXISTS acta_hearts_unique_uidx ON acta_hearts (acta_id, voter_key)`,
        ],
        [
          'acta_hearts_acta_idx',
          `CREATE INDEX IF NOT EXISTS acta_hearts_acta_idx ON acta_hearts (acta_id)`,
        ],
        [
          'acta_comments_acta_status_idx',
          `CREATE INDEX IF NOT EXISTS acta_comments_acta_status_idx ON acta_comments (acta_id, status, created_at)`,
        ],
        [
          'acta_comment_reports_unique_uidx',
          `CREATE UNIQUE INDEX IF NOT EXISTS acta_comment_reports_unique_uidx ON acta_comment_reports (comment_id, reporter_type, reporter_uid)`,
        ],
        [
          'acta_comment_reports_status_idx',
          `CREATE INDEX IF NOT EXISTS acta_comment_reports_status_idx ON acta_comment_reports (status, created_at)`,
        ],
        [
          'vote_receipts_vote_voter_uidx',
          `CREATE UNIQUE INDEX IF NOT EXISTS vote_receipts_vote_voter_uidx ON vote_receipts (vote_id, voter_uid)`,
        ],
        [
          'vote_receipts_code_idx',
          `CREATE INDEX IF NOT EXISTS vote_receipts_code_idx ON vote_receipts (receipt_code)`,
        ],
        [
          'participatory_budget_created_idx',
          `CREATE INDEX IF NOT EXISTS participatory_budget_created_idx ON participatory_budget_votes (created_at)`,
        ],
        [
          'territory_reports_sector_idx',
          `CREATE INDEX IF NOT EXISTS territory_reports_sector_idx ON territory_reports (sector_id, status)`,
        ],
        [
          'youth_collectives_status_idx',
          `CREATE INDEX IF NOT EXISTS youth_collectives_status_idx ON youth_collectives (status, category)`,
        ],
        [
          'youth_opportunities_active_idx',
          `CREATE INDEX IF NOT EXISTS youth_opportunities_active_idx ON youth_opportunities (active, deadline_iso)`,
        ],
        [
          'volunteer_records_code_idx',
          `CREATE INDEX IF NOT EXISTS volunteer_records_code_idx ON volunteer_records (verification_code, status)`,
        ],
      ];
      for (const [idxName, idxSql] of chatIndexes) {
        if (!existingIndexes.has(idxName)) {
          await pool.query(idxSql).catch(() => undefined);
        }
      }

      const colRes = await pool.query<{ table_name: string; column_name: string }>(
        `SELECT table_name, column_name
         FROM information_schema.columns
         WHERE table_schema = current_schema()`
      );
      const existingCols = new Set(colRes.rows.map((r) => `${r.table_name}.${r.column_name}`));

      const columnPatches: Array<[string, string]> = [
        ['allowed_accounts.affiliation_type', `ALTER TABLE allowed_accounts ADD COLUMN IF NOT EXISTS affiliation_type TEXT NOT NULL DEFAULT ''`],
        ['allowed_accounts.affiliation_name', `ALTER TABLE allowed_accounts ADD COLUMN IF NOT EXISTS affiliation_name TEXT NOT NULL DEFAULT ''`],
        ['public_councilors.affiliation_type', `ALTER TABLE public_councilors ADD COLUMN IF NOT EXISTS affiliation_type TEXT NOT NULL DEFAULT ''`],
        ['public_councilors.affiliation_name', `ALTER TABLE public_councilors ADD COLUMN IF NOT EXISTS affiliation_name TEXT NOT NULL DEFAULT ''`],
        ['public_councilors.email', `ALTER TABLE public_councilors ADD COLUMN IF NOT EXISTS email TEXT NOT NULL DEFAULT ''`],
        ['public_councilors.phone', `ALTER TABLE public_councilors ADD COLUMN IF NOT EXISTS phone TEXT NOT NULL DEFAULT ''`],
        ['public_councilors.photo_thumb_url', `ALTER TABLE public_councilors ADD COLUMN IF NOT EXISTS photo_thumb_url TEXT NOT NULL DEFAULT ''`],
        ['public_councilors.photo_medium_url', `ALTER TABLE public_councilors ADD COLUMN IF NOT EXISTS photo_medium_url TEXT NOT NULL DEFAULT ''`],
        ['sessions.excuses', `ALTER TABLE sessions ADD COLUMN IF NOT EXISTS excuses JSONB NOT NULL DEFAULT '{}'::jsonb`],
        ['sessions.check_in_expires_at', `ALTER TABLE sessions ADD COLUMN IF NOT EXISTS check_in_expires_at TEXT NOT NULL DEFAULT ''`],
        ['sessions.qr_rotated_at', `ALTER TABLE sessions ADD COLUMN IF NOT EXISTS qr_rotated_at TEXT NOT NULL DEFAULT ''`],
        ['votes.session_id', `ALTER TABLE votes ADD COLUMN IF NOT EXISTS session_id TEXT NOT NULL DEFAULT ''`],
        ['votes.majority_type', `ALTER TABLE votes ADD COLUMN IF NOT EXISTS majority_type TEXT NOT NULL DEFAULT 'simple'`],
        ['votes.result_summary', `ALTER TABLE votes ADD COLUMN IF NOT EXISTS result_summary TEXT NOT NULL DEFAULT ''`],
        ['documents.version_history', `ALTER TABLE documents ADD COLUMN IF NOT EXISTS version_history JSONB NOT NULL DEFAULT '[]'::jsonb`],
        ['gallery_items.album_id', `ALTER TABLE gallery_items ADD COLUMN IF NOT EXISTS album_id TEXT NOT NULL DEFAULT ''`],
        ['gallery_items.sort_order', `ALTER TABLE gallery_items ADD COLUMN IF NOT EXISTS sort_order INTEGER NOT NULL DEFAULT 0`],
        ['gallery_items.event_date', `ALTER TABLE gallery_items ADD COLUMN IF NOT EXISTS event_date TEXT NOT NULL DEFAULT ''`],
        ['gallery_items.mime_type', `ALTER TABLE gallery_items ADD COLUMN IF NOT EXISTS mime_type TEXT NOT NULL DEFAULT ''`],
        ['users.verificado', `ALTER TABLE users ADD COLUMN IF NOT EXISTS verificado BOOLEAN NOT NULL DEFAULT false`],
        ['users.verificado_at', `ALTER TABLE users ADD COLUMN IF NOT EXISTS verificado_at TEXT NOT NULL DEFAULT ''`],
        ['users.cargo_declarado', `ALTER TABLE users ADD COLUMN IF NOT EXISTS cargo_declarado TEXT NOT NULL DEFAULT ''`],
        ['users.coord_declarada_pendiente', `ALTER TABLE users ADD COLUMN IF NOT EXISTS coord_declarada_pendiente BOOLEAN NOT NULL DEFAULT false`],
        ['users.coord_declarada_comision_id', `ALTER TABLE users ADD COLUMN IF NOT EXISTS coord_declarada_comision_id TEXT NOT NULL DEFAULT ''`],
        ['public_councilors.verificado', `ALTER TABLE public_councilors ADD COLUMN IF NOT EXISTS verificado BOOLEAN NOT NULL DEFAULT false`],
        ['public_councilors.verificado_at', `ALTER TABLE public_councilors ADD COLUMN IF NOT EXISTS verificado_at TEXT NOT NULL DEFAULT ''`],
        ['public_councilors.cargo_declarado', `ALTER TABLE public_councilors ADD COLUMN IF NOT EXISTS cargo_declarado TEXT NOT NULL DEFAULT ''`],
        ['public_councilors.coord_declarada_pendiente', `ALTER TABLE public_councilors ADD COLUMN IF NOT EXISTS coord_declarada_pendiente BOOLEAN NOT NULL DEFAULT false`],
        ['public_councilors.coord_declarada_comision_id', `ALTER TABLE public_councilors ADD COLUMN IF NOT EXISTS coord_declarada_comision_id TEXT NOT NULL DEFAULT ''`],
        ['votes.kind', `ALTER TABLE votes ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'general'`],
        ['votes.target_role', `ALTER TABLE votes ADD COLUMN IF NOT EXISTS target_role TEXT NOT NULL DEFAULT ''`],
        ['votes.target_commission_id', `ALTER TABLE votes ADD COLUMN IF NOT EXISTS target_commission_id TEXT NOT NULL DEFAULT ''`],
        ['votes.candidates', `ALTER TABLE votes ADD COLUMN IF NOT EXISTS candidates JSONB NOT NULL DEFAULT '[]'::jsonb`],
        ['votes.allow_self_vote', `ALTER TABLE votes ADD COLUMN IF NOT EXISTS allow_self_vote BOOLEAN NOT NULL DEFAULT true`],
        ['votes.winner_uid', `ALTER TABLE votes ADD COLUMN IF NOT EXISTS winner_uid TEXT NOT NULL DEFAULT ''`],
        ['votes.winner_name', `ALTER TABLE votes ADD COLUMN IF NOT EXISTS winner_name TEXT NOT NULL DEFAULT ''`],
        ['votes.tied_candidate_uids', `ALTER TABLE votes ADD COLUMN IF NOT EXISTS tied_candidate_uids JSONB NOT NULL DEFAULT '[]'::jsonb`],
        ['votes.parent_vote_id', `ALTER TABLE votes ADD COLUMN IF NOT EXISTS parent_vote_id TEXT NOT NULL DEFAULT ''`],
        ['contact_messages.target_type', `ALTER TABLE contact_messages ADD COLUMN IF NOT EXISTS target_type TEXT NOT NULL DEFAULT 'board'`],
        ['contact_messages.target_uid', `ALTER TABLE contact_messages ADD COLUMN IF NOT EXISTS target_uid TEXT NOT NULL DEFAULT ''`],
        ['contact_messages.radicado', `ALTER TABLE contact_messages ADD COLUMN IF NOT EXISTS radicado TEXT NOT NULL DEFAULT ''`],
        ['contact_messages.citizen_uid', `ALTER TABLE contact_messages ADD COLUMN IF NOT EXISTS citizen_uid TEXT NOT NULL DEFAULT ''`],
        ['chat_rooms.citizen_case_id', `ALTER TABLE chat_rooms ADD COLUMN IF NOT EXISTS citizen_case_id TEXT NOT NULL DEFAULT ''`],
        ['chat_messages.sender_type', `ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS sender_type TEXT NOT NULL DEFAULT 'councilor'`],
        ['chat_messages.sent_at', `ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS sent_at TEXT NOT NULL DEFAULT ''`],
        ['chat_messages.view_once', `ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS view_once BOOLEAN NOT NULL DEFAULT false`],
        ['chat_rooms.description', `ALTER TABLE chat_rooms ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT ''`],
        ['chat_rooms.photo_url', `ALTER TABLE chat_rooms ADD COLUMN IF NOT EXISTS photo_url TEXT NOT NULL DEFAULT ''`],
        ['chat_rooms.invite_code', `ALTER TABLE chat_rooms ADD COLUMN IF NOT EXISTS invite_code TEXT NOT NULL DEFAULT ''`],
        ['chat_rooms.created_by_uid', `ALTER TABLE chat_rooms ADD COLUMN IF NOT EXISTS created_by_uid TEXT NOT NULL DEFAULT ''`],
        ['chat_rooms.disappearing_sec', `ALTER TABLE chat_rooms ADD COLUMN IF NOT EXISTS disappearing_sec INTEGER NOT NULL DEFAULT 0`],
        ['chat_members.muted_until', `ALTER TABLE chat_members ADD COLUMN IF NOT EXISTS muted_until TEXT NOT NULL DEFAULT ''`],
        ['chat_members.archived_at', `ALTER TABLE chat_members ADD COLUMN IF NOT EXISTS archived_at TEXT NOT NULL DEFAULT ''`],
        ['chat_members.pinned_at', `ALTER TABLE chat_members ADD COLUMN IF NOT EXISTS pinned_at TEXT NOT NULL DEFAULT ''`],
        ['chat_members.marked_unread', `ALTER TABLE chat_members ADD COLUMN IF NOT EXISTS marked_unread BOOLEAN NOT NULL DEFAULT false`],
        ['chat_members.cleared_at', `ALTER TABLE chat_members ADD COLUMN IF NOT EXISTS cleared_at TEXT NOT NULL DEFAULT ''`],
        ['chat_members.left_at', `ALTER TABLE chat_members ADD COLUMN IF NOT EXISTS left_at TEXT NOT NULL DEFAULT ''`],
        ['chat_messages.is_system', `ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS is_system BOOLEAN NOT NULL DEFAULT false`],
        ['chat_messages.system_meta', `ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS system_meta JSONB DEFAULT NULL`],
        ['chat_messages.expires_at', `ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS expires_at TEXT NOT NULL DEFAULT ''`],
        ['chat_messages.poll_data', `ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS poll_data JSONB DEFAULT NULL`],
        ['chat_messages.location_data', `ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS location_data JSONB DEFAULT NULL`],
        ['chat_messages.contact_data', `ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS contact_data JSONB DEFAULT NULL`],
        ['chat_messages.meeting_data', `ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS meeting_data JSONB DEFAULT NULL`],
        ['chat_messages.link_preview', `ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS link_preview JSONB DEFAULT NULL`],
        ['chat_messages.hidden_for_uids', `ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS hidden_for_uids JSONB NOT NULL DEFAULT '[]'::jsonb`],
        ['citizen_portal_config.require_email_verification', `ALTER TABLE citizen_portal_config ADD COLUMN IF NOT EXISTS require_email_verification BOOLEAN NOT NULL DEFAULT false`],
        ['chat_rooms.invite_revoked', `ALTER TABLE chat_rooms ADD COLUMN IF NOT EXISTS invite_revoked BOOLEAN NOT NULL DEFAULT false`],
        ['chat_rooms.group_category', `ALTER TABLE chat_rooms ADD COLUMN IF NOT EXISTS group_category TEXT NOT NULL DEFAULT 'trabajo'`],
        ['chat_rooms.only_admins_send', `ALTER TABLE chat_rooms ADD COLUMN IF NOT EXISTS only_admins_send BOOLEAN NOT NULL DEFAULT false`],
        ['chat_rooms.only_admins_edit_info', `ALTER TABLE chat_rooms ADD COLUMN IF NOT EXISTS only_admins_edit_info BOOLEAN NOT NULL DEFAULT true`],
        ['chat_rooms.require_approval', `ALTER TABLE chat_rooms ADD COLUMN IF NOT EXISTS require_approval BOOLEAN NOT NULL DEFAULT false`],
        ['chat_rooms.deleted_at', `ALTER TABLE chat_rooms ADD COLUMN IF NOT EXISTS deleted_at TEXT NOT NULL DEFAULT ''`],
        ['citizen_accounts.notify_on_reply', `ALTER TABLE citizen_accounts ADD COLUMN IF NOT EXISTS notify_on_reply BOOLEAN NOT NULL DEFAULT true`],
        ['citizen_accounts.notify_on_status', `ALTER TABLE citizen_accounts ADD COLUMN IF NOT EXISTS notify_on_status BOOLEAN NOT NULL DEFAULT true`],
        ['portal_settings.theme_mode', `ALTER TABLE portal_settings ADD COLUMN IF NOT EXISTS theme_mode TEXT NOT NULL DEFAULT 'manual'`],
        ['portal_settings.show_theme_countdown', `ALTER TABLE portal_settings ADD COLUMN IF NOT EXISTS show_theme_countdown BOOLEAN NOT NULL DEFAULT true`],
        ['news_events.theme_tags', `ALTER TABLE news_events ADD COLUMN IF NOT EXISTS theme_tags JSONB NOT NULL DEFAULT '[]'::jsonb`],
        ['gallery_albums.theme_tags', `ALTER TABLE gallery_albums ADD COLUMN IF NOT EXISTS theme_tags JSONB NOT NULL DEFAULT '[]'::jsonb`],
        ['gallery_items.theme_tags', `ALTER TABLE gallery_items ADD COLUMN IF NOT EXISTS theme_tags JSONB NOT NULL DEFAULT '[]'::jsonb`],
        ['portal_settings.custom_emblem_url', `ALTER TABLE portal_settings ADD COLUMN IF NOT EXISTS custom_emblem_url TEXT NOT NULL DEFAULT ''`],
        ['portal_settings.custom_emblem_storage_path', `ALTER TABLE portal_settings ADD COLUMN IF NOT EXISTS custom_emblem_storage_path TEXT NOT NULL DEFAULT ''`],
        ['users.document_number', `ALTER TABLE users ADD COLUMN IF NOT EXISTS document_number TEXT NOT NULL DEFAULT ''`],
        ['users.neighborhood', `ALTER TABLE users ADD COLUMN IF NOT EXISTS neighborhood TEXT NOT NULL DEFAULT ''`],
        ['users.birth_date', `ALTER TABLE users ADD COLUMN IF NOT EXISTS birth_date TEXT NOT NULL DEFAULT ''`],
        ['public_councilors.document_number', `ALTER TABLE public_councilors ADD COLUMN IF NOT EXISTS document_number TEXT NOT NULL DEFAULT ''`],
        ['public_councilors.neighborhood', `ALTER TABLE public_councilors ADD COLUMN IF NOT EXISTS neighborhood TEXT NOT NULL DEFAULT ''`],
        ['public_councilors.birth_date', `ALTER TABLE public_councilors ADD COLUMN IF NOT EXISTS birth_date TEXT NOT NULL DEFAULT ''`],
        ['votes.vote_scope', `ALTER TABLE votes ADD COLUMN IF NOT EXISTS vote_scope TEXT NOT NULL DEFAULT 'plenaria'`],
        ['votes.eligible_roles', `ALTER TABLE votes ADD COLUMN IF NOT EXISTS eligible_roles JSONB NOT NULL DEFAULT '[]'::jsonb`],
        ['votes.attachments', `ALTER TABLE votes ADD COLUMN IF NOT EXISTS attachments JSONB NOT NULL DEFAULT '[]'::jsonb`],
        ['votes.public_visibility', `ALTER TABLE votes ADD COLUMN IF NOT EXISTS public_visibility TEXT NOT NULL DEFAULT 'oculto'`],
        ['votes.public_publish_at', `ALTER TABLE votes ADD COLUMN IF NOT EXISTS public_publish_at TEXT NOT NULL DEFAULT ''`],
        ['votes.public_published_at', `ALTER TABLE votes ADD COLUMN IF NOT EXISTS public_published_at TEXT NOT NULL DEFAULT ''`],
        ['votes.public_scheduled_by_uid', `ALTER TABLE votes ADD COLUMN IF NOT EXISTS public_scheduled_by_uid TEXT NOT NULL DEFAULT ''`],
        ['votes.public_scheduled_by_name', `ALTER TABLE votes ADD COLUMN IF NOT EXISTS public_scheduled_by_name TEXT NOT NULL DEFAULT ''`],
        ['votes.audit_history', `ALTER TABLE votes ADD COLUMN IF NOT EXISTS audit_history JSONB NOT NULL DEFAULT '[]'::jsonb`],
        ['commitments.origin', `ALTER TABLE commitments ADD COLUMN IF NOT EXISTS origin TEXT NOT NULL DEFAULT 'plenaria'`],
        ['commitments.notes', `ALTER TABLE commitments ADD COLUMN IF NOT EXISTS notes TEXT NOT NULL DEFAULT ''`],
        ['sessions.commission_id', `ALTER TABLE sessions ADD COLUMN IF NOT EXISTS commission_id TEXT NOT NULL DEFAULT ''`],
        ['sessions.started_at', `ALTER TABLE sessions ADD COLUMN IF NOT EXISTS started_at TEXT NOT NULL DEFAULT ''`],
        ['sessions.late_after_minutes', `ALTER TABLE sessions ADD COLUMN IF NOT EXISTS late_after_minutes INTEGER NOT NULL DEFAULT 15`],
        ['actas.template_type', `ALTER TABLE actas ADD COLUMN IF NOT EXISTS template_type TEXT NOT NULL DEFAULT 'plenaria_ordinaria'`],
        ['actas.closing_notes', `ALTER TABLE actas ADD COLUMN IF NOT EXISTS closing_notes TEXT NOT NULL DEFAULT ''`],
        ['actas.parent_acta_id', `ALTER TABLE actas ADD COLUMN IF NOT EXISTS parent_acta_id TEXT NOT NULL DEFAULT ''`],
        ['actas.is_correction', `ALTER TABLE actas ADD COLUMN IF NOT EXISTS is_correction BOOLEAN NOT NULL DEFAULT false`],
        ['actas.correction_reason', `ALTER TABLE actas ADD COLUMN IF NOT EXISTS correction_reason TEXT NOT NULL DEFAULT ''`],
        ['actas.public_visibility', `ALTER TABLE actas ADD COLUMN IF NOT EXISTS public_visibility TEXT NOT NULL DEFAULT 'oculto'`],
        ['actas.public_publish_at', `ALTER TABLE actas ADD COLUMN IF NOT EXISTS public_publish_at TEXT NOT NULL DEFAULT ''`],
        ['actas.public_published_at', `ALTER TABLE actas ADD COLUMN IF NOT EXISTS public_published_at TEXT NOT NULL DEFAULT ''`],
        ['actas.redact_sensitive', `ALTER TABLE actas ADD COLUMN IF NOT EXISTS redact_sensitive BOOLEAN NOT NULL DEFAULT false`],
        ['actas.scanned_pdf_url', `ALTER TABLE actas ADD COLUMN IF NOT EXISTS scanned_pdf_url TEXT NOT NULL DEFAULT ''`],
        ['actas.scanned_pdf_name', `ALTER TABLE actas ADD COLUMN IF NOT EXISTS scanned_pdf_name TEXT NOT NULL DEFAULT ''`],
        ['actas.ai_generated_sections', `ALTER TABLE actas ADD COLUMN IF NOT EXISTS ai_generated_sections JSONB NOT NULL DEFAULT '[]'::jsonb`],
        ['actas.required_signatory_roles', `ALTER TABLE actas ADD COLUMN IF NOT EXISTS required_signatory_roles JSONB NOT NULL DEFAULT '[]'::jsonb`],
        ['actas.structured_data', `ALTER TABLE actas ADD COLUMN IF NOT EXISTS structured_data JSONB NOT NULL DEFAULT '{}'::jsonb`],
        ['portal_security.require_invite_code', `ALTER TABLE portal_security ADD COLUMN IF NOT EXISTS require_invite_code BOOLEAN NOT NULL DEFAULT false`],
        ['portal_security.invite_expires_at', `ALTER TABLE portal_security ADD COLUMN IF NOT EXISTS invite_expires_at TEXT NOT NULL DEFAULT ''`],
        ['portal_security.invite_max_uses', `ALTER TABLE portal_security ADD COLUMN IF NOT EXISTS invite_max_uses INTEGER NOT NULL DEFAULT 0`],
        ['portal_security.invite_used_count', `ALTER TABLE portal_security ADD COLUMN IF NOT EXISTS invite_used_count INTEGER NOT NULL DEFAULT 0`],
        ['ideas_inbox.comments', `ALTER TABLE ideas_inbox ADD COLUMN IF NOT EXISTS comments JSONB NOT NULL DEFAULT '[]'::jsonb`],
        ['ideas_inbox.attachments', `ALTER TABLE ideas_inbox ADD COLUMN IF NOT EXISTS attachments JSONB NOT NULL DEFAULT '[]'::jsonb`],
        ['ideas_inbox.rejection_reason', `ALTER TABLE ideas_inbox ADD COLUMN IF NOT EXISTS rejection_reason TEXT NOT NULL DEFAULT ''`],
        ['ideas_inbox.public_visible', `ALTER TABLE ideas_inbox ADD COLUMN IF NOT EXISTS public_visible BOOLEAN NOT NULL DEFAULT false`],
        ['ideas_inbox.linked_entity_type', `ALTER TABLE ideas_inbox ADD COLUMN IF NOT EXISTS linked_entity_type TEXT NOT NULL DEFAULT ''`],
        ['ideas_inbox.linked_entity_id', `ALTER TABLE ideas_inbox ADD COLUMN IF NOT EXISTS linked_entity_id TEXT NOT NULL DEFAULT ''`],
        ['calls_surveys.questions', `ALTER TABLE calls_surveys ADD COLUMN IF NOT EXISTS questions JSONB NOT NULL DEFAULT '[]'::jsonb`],
        ['calls_surveys.anonymous', `ALTER TABLE calls_surveys ADD COLUMN IF NOT EXISTS anonymous BOOLEAN NOT NULL DEFAULT false`],
        ['calls_surveys.audience_type', `ALTER TABLE calls_surveys ADD COLUMN IF NOT EXISTS audience_type TEXT NOT NULL DEFAULT 'publico'`],
        ['calls_surveys.audience_target_id', `ALTER TABLE calls_surveys ADD COLUMN IF NOT EXISTS audience_target_id TEXT NOT NULL DEFAULT ''`],
        ['calls_surveys.last_reminded_at', `ALTER TABLE calls_surveys ADD COLUMN IF NOT EXISTS last_reminded_at TEXT NOT NULL DEFAULT ''`],
        ['survey_responses.answers', `ALTER TABLE survey_responses ADD COLUMN IF NOT EXISTS answers JSONB NOT NULL DEFAULT '{}'::jsonb`],
        ['survey_responses.respondent_uid', `ALTER TABLE survey_responses ADD COLUMN IF NOT EXISTS respondent_uid TEXT NOT NULL DEFAULT ''`],
        ['work_plans.description', `ALTER TABLE work_plans ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT ''`],
        ['work_plans.priority', `ALTER TABLE work_plans ADD COLUMN IF NOT EXISTS priority TEXT NOT NULL DEFAULT 'media'`],
        ['work_plans.assignee_uid', `ALTER TABLE work_plans ADD COLUMN IF NOT EXISTS assignee_uid TEXT NOT NULL DEFAULT ''`],
        ['work_plans.assignee_name', `ALTER TABLE work_plans ADD COLUMN IF NOT EXISTS assignee_name TEXT NOT NULL DEFAULT ''`],
        ['work_plans.due_date', `ALTER TABLE work_plans ADD COLUMN IF NOT EXISTS due_date TEXT NOT NULL DEFAULT ''`],
        ['work_plans.subtasks', `ALTER TABLE work_plans ADD COLUMN IF NOT EXISTS subtasks JSONB NOT NULL DEFAULT '[]'::jsonb`],
        ['work_plans.comments', `ALTER TABLE work_plans ADD COLUMN IF NOT EXISTS comments JSONB NOT NULL DEFAULT '[]'::jsonb`],
        ['work_plans.linked_idea_id', `ALTER TABLE work_plans ADD COLUMN IF NOT EXISTS linked_idea_id TEXT NOT NULL DEFAULT ''`],
        ['work_plans.linked_session_id', `ALTER TABLE work_plans ADD COLUMN IF NOT EXISTS linked_session_id TEXT NOT NULL DEFAULT ''`],
        ['work_plans.created_by_uid', `ALTER TABLE work_plans ADD COLUMN IF NOT EXISTS created_by_uid TEXT NOT NULL DEFAULT ''`],
        ['work_plans.created_at', `ALTER TABLE work_plans ADD COLUMN IF NOT EXISTS created_at TIMESTAMP NOT NULL DEFAULT NOW()`],
        ['documents.description', `ALTER TABLE documents ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT ''`],
        ['documents.tags', `ALTER TABLE documents ADD COLUMN IF NOT EXISTS tags JSONB NOT NULL DEFAULT '[]'::jsonb`],
        ['documents.status', `ALTER TABLE documents ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'activo'`],
        ['documents.deleted_at', `ALTER TABLE documents ADD COLUMN IF NOT EXISTS deleted_at TEXT NOT NULL DEFAULT ''`],
        ['documents.deleted_by_uid', `ALTER TABLE documents ADD COLUMN IF NOT EXISTS deleted_by_uid TEXT NOT NULL DEFAULT ''`],
        ['documents.retention_days', `ALTER TABLE documents ADD COLUMN IF NOT EXISTS retention_days INTEGER NOT NULL DEFAULT 30`],
        ['documents.access_scope', `ALTER TABLE documents ADD COLUMN IF NOT EXISTS access_scope TEXT NOT NULL DEFAULT 'todos_consejeros'`],
        ['documents.allowed_commission_ids', `ALTER TABLE documents ADD COLUMN IF NOT EXISTS allowed_commission_ids JSONB NOT NULL DEFAULT '[]'::jsonb`],
        ['documents.linked_entity_type', `ALTER TABLE documents ADD COLUMN IF NOT EXISTS linked_entity_type TEXT NOT NULL DEFAULT ''`],
        ['documents.linked_entity_id', `ALTER TABLE documents ADD COLUMN IF NOT EXISTS linked_entity_id TEXT NOT NULL DEFAULT ''`],
        ['documents.checksum', `ALTER TABLE documents ADD COLUMN IF NOT EXISTS checksum TEXT NOT NULL DEFAULT ''`],
        ['documents.search_text', `ALTER TABLE documents ADD COLUMN IF NOT EXISTS search_text TEXT NOT NULL DEFAULT ''`],
        ['documents.download_count', `ALTER TABLE documents ADD COLUMN IF NOT EXISTS download_count INTEGER NOT NULL DEFAULT 0`],
        ['documents.view_count', `ALTER TABLE documents ADD COLUMN IF NOT EXISTS view_count INTEGER NOT NULL DEFAULT 0`],
        ['letter_templates.description', `ALTER TABLE letter_templates ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT ''`],
        ['letter_templates.variables', `ALTER TABLE letter_templates ADD COLUMN IF NOT EXISTS variables JSONB NOT NULL DEFAULT '[]'::jsonb`],
        ['letter_templates.footer_text', `ALTER TABLE letter_templates ADD COLUMN IF NOT EXISTS footer_text TEXT NOT NULL DEFAULT ''`],
        ['letter_templates.stamp_text', `ALTER TABLE letter_templates ADD COLUMN IF NOT EXISTS stamp_text TEXT NOT NULL DEFAULT ''`],
        ['letter_templates.letterhead_config', `ALTER TABLE letter_templates ADD COLUMN IF NOT EXISTS letterhead_config JSONB NOT NULL DEFAULT '{}'::jsonb`],
        ['letter_templates.signature_image_url', `ALTER TABLE letter_templates ADD COLUMN IF NOT EXISTS signature_image_url TEXT NOT NULL DEFAULT ''`],
        ['letter_templates.is_system_default', `ALTER TABLE letter_templates ADD COLUMN IF NOT EXISTS is_system_default BOOLEAN NOT NULL DEFAULT false`],
        ['users.suspension_reason', `ALTER TABLE users ADD COLUMN IF NOT EXISTS suspension_reason TEXT NOT NULL DEFAULT ''`],
        ['public_councilors.suspension_reason', `ALTER TABLE public_councilors ADD COLUMN IF NOT EXISTS suspension_reason TEXT NOT NULL DEFAULT ''`],
        ['news_events.publish_at', `ALTER TABLE news_events ADD COLUMN IF NOT EXISTS publish_at TEXT NOT NULL DEFAULT ''`],
        ['gallery_items.alt_text', `ALTER TABLE gallery_items ADD COLUMN IF NOT EXISTS alt_text TEXT NOT NULL DEFAULT ''`],
        ['actas.allow_comments', `ALTER TABLE actas ADD COLUMN IF NOT EXISTS allow_comments BOOLEAN NOT NULL DEFAULT true`],
        ['actas.deleted_at', `ALTER TABLE actas ADD COLUMN IF NOT EXISTS deleted_at TEXT NOT NULL DEFAULT ''`],
        ['actas.deleted_by_uid', `ALTER TABLE actas ADD COLUMN IF NOT EXISTS deleted_by_uid TEXT NOT NULL DEFAULT ''`],
        ['actas.deleted_by_name', `ALTER TABLE actas ADD COLUMN IF NOT EXISTS deleted_by_name TEXT NOT NULL DEFAULT ''`],
        ['actas.delete_reason', `ALTER TABLE actas ADD COLUMN IF NOT EXISTS delete_reason TEXT NOT NULL DEFAULT ''`],
        ['audit_logs.severity', `ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS severity TEXT NOT NULL DEFAULT 'info'`],
        ['audit_logs.diff_json', `ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS diff_json JSONB DEFAULT NULL`],
        ['audit_logs.prev_hash', `ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS prev_hash TEXT NOT NULL DEFAULT ''`],
        ['audit_logs.entry_hash', `ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS entry_hash TEXT NOT NULL DEFAULT ''`],
        ['commissions.objective', `ALTER TABLE commissions ADD COLUMN IF NOT EXISTS objective TEXT NOT NULL DEFAULT ''`],
        ['commissions.goals', `ALTER TABLE commissions ADD COLUMN IF NOT EXISTS goals JSONB NOT NULL DEFAULT '[]'::jsonb`],
        ['votes.board_positions', `ALTER TABLE votes ADD COLUMN IF NOT EXISTS board_positions JSONB NOT NULL DEFAULT '[]'::jsonb`],
        ['votes.board_tallies', `ALTER TABLE votes ADD COLUMN IF NOT EXISTS board_tallies JSONB NOT NULL DEFAULT '{}'::jsonb`],
        ['votes.board_nominal_ballots', `ALTER TABLE votes ADD COLUMN IF NOT EXISTS board_nominal_ballots JSONB NOT NULL DEFAULT '{}'::jsonb`],
        ['votes.allow_multi_role_candidate', `ALTER TABLE votes ADD COLUMN IF NOT EXISTS allow_multi_role_candidate BOOLEAN NOT NULL DEFAULT false`],
        ['votes.scrutiny_completed_at', `ALTER TABLE votes ADD COLUMN IF NOT EXISTS scrutiny_completed_at TEXT NOT NULL DEFAULT ''`],
        ['votes.term_start_date', `ALTER TABLE votes ADD COLUMN IF NOT EXISTS term_start_date TEXT NOT NULL DEFAULT ''`],
        ['votes.term_end_date', `ALTER TABLE votes ADD COLUMN IF NOT EXISTS term_end_date TEXT NOT NULL DEFAULT ''`],
      ];

      for (const [key, alterSql] of columnPatches) {
        if (!existingCols.has(key)) {
          await pool.query(alterSql);
        }
      }

      // Fase 5: Activar automáticamente cuentas ciudadanas previas que quedaron en espera de aprobación
      await pool
        .query(
          `UPDATE citizen_accounts
           SET status = 'aprobada', email_verified = true, updated_at = NOW()
           WHERE status IN ('pendiente', 'verificando_correo') AND deleted_at = ''`
        )
        .catch(() => undefined);

      // Backfill seguro: marcar actas previas aprobadas/firmadas/archivadas como publicadas únicamente al crear la columna
      if (!existingCols.has('actas.public_visibility')) {
        await pool
          .query(
            `UPDATE actas
             SET public_visibility = 'publicado',
                 public_published_at = COALESCE(NULLIF(public_published_at, ''), updated_at::text, NOW()::text)
             WHERE status IN ('aprobada', 'firmada', 'archivada') AND public_visibility = 'oculto'`
          )
          .catch(() => undefined);
      }

      // Backfill idempotente: sincronizar attendance JSON legado hacia attendance_records sin sobrescribir registros existentes
      await pool
        .query(
          `INSERT INTO attendance_records (id, session_id, uid, status, channel, recorded_by_uid, recorded_by_name, reason)
           SELECT
             s.id || ':' || kv.key,
             s.id,
             kv.key,
             kv.value,
             'legacy',
             s.created_by_uid,
             'Migración automática',
             'Respaldo inicial desde sessions.attendance'
           FROM sessions s,
           LATERAL jsonb_each_text(COALESCE(s.attendance, '{}'::jsonb)) AS kv(key, value)
           WHERE kv.value IN ('presente', 'tarde', 'excusa', 'ausente')
           ON CONFLICT (session_id, uid) DO NOTHING`
        )
        .catch(() => undefined);
    } catch (err) {
      global._schemaReadyPromise = undefined;
      throw err;
    }
  })();

  return global._schemaReadyPromise;
}
