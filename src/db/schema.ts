import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';
import type {
  ActaPublicVisibility,
  ActaSectionKey,
  ActaTemplateType,
  AttendanceChannel,
  AttendanceStatus,
  AuditDiffSnapshot,
  CertificateMetrics,
  ChatAttachment,
  ChatContactData,
  ChatForwardedMeta,
  ChatLinkPreview,
  ChatLocationData,
  ChatMeetingData,
  ChatPollData,
  ChatQuickReply,
  ChatSystemMeta,
  CommissionGoal,
  IdeaComment,
  LetterheadConfig,
  PermissionKey,
  PortalAttachment,
  RoleLabel,
  SessionExcuseStatus,
  SpreadsheetColumn,
  SpreadsheetVersionEntry,
  SurveyQuestion,
  VoteAttachment,
  VoteAuditEntry,
  WorkPlanComment,
  WorkPlanSubtask,
} from '../types/cmj.ts';

// Cuentas de acceso interno (contraseña hasheada con scrypt en servidor, cero MFA/2FA)
export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  phone: text('phone').notNull().default(''),
  accessTier: text('access_tier').notNull().default('tier_4_member'),
  roleLabel: text('role_label').notNull().default('Consejero'),
  commissionId: text('commission_id').notNull().default(''),
  active: boolean('active').notNull().default(true),
  suspensionReason: text('suspension_reason').notNull().default(''),
  verificado: boolean('verificado').notNull().default(false),
  verificadoAt: text('verificado_at').notNull().default(''),
  cargoDeclarado: text('cargo_declarado').notNull().default(''),
  coordDeclaradaPendiente: boolean('coord_declarada_pendiente').notNull().default(false),
  coordDeclaradaComisionId: text('coord_declarada_comision_id').notNull().default(''),
  documentNumber: text('document_number').notNull().default(''),
  neighborhood: text('neighborhood').notNull().default(''),
  birthDate: text('birth_date').notNull().default(''),
  mustChangePassword: boolean('must_change_password').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Directorio de correos autorizados para activar o iniciar sesión
export const allowedAccounts = pgTable('allowed_accounts', {
  emailHash: text('email_hash').primaryKey(),
  email: text('email').notNull().unique(),
  active: boolean('active').notNull().default(true),
  accessTier: text('access_tier').notNull().default('tier_4_member'),
  roleLabel: text('role_label').notNull().default('Consejero'),
  commissionId: text('commission_id').notNull().default(''),
  affiliationType: text('affiliation_type').notNull().default(''),
  affiliationName: text('affiliation_name').notNull().default(''),
  accountProvisioned: boolean('account_provisioned').notNull().default(false),
  mustChangePassword: boolean('must_change_password').notNull().default(true),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Configuración de seguridad institucional (hashes salados scrypt/sha256, nunca texto plano)
export const portalSecurity = pgTable('portal_security', {
  id: text('id').primaryKey(),
  inviteCodeHash: text('invite_code_hash').notNull(),
  initialPasswordHash: text('initial_password_hash').notNull(),
  requireInviteCode: boolean('require_invite_code').notNull().default(false),
  inviteExpiresAt: text('invite_expires_at').notNull().default(''),
  inviteMaxUses: integer('invite_max_uses').notNull().default(0),
  inviteUsedCount: integer('invite_used_count').notNull().default(0),
  updatedByUid: text('updated_by_uid').notNull().default(''),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Configuración visual y contenido institucional del portal público
export const portalSettings = pgTable('portal_settings', {
  id: text('id').primaryKey(),
  heroTitle: text('hero_title').notNull(),
  heroSubtitle: text('hero_subtitle').notNull(),
  heroImageUrl: text('hero_image_url').notNull().default(''),
  heroStoragePath: text('hero_storage_path').notNull().default(''),
  customEmblemUrl: text('custom_emblem_url').notNull().default(''),
  customEmblemStoragePath: text('custom_emblem_storage_path').notNull().default(''),
  aboutText: text('about_text').notNull().default(''),
  missionText: text('mission_text').notNull().default(''),
  visionText: text('vision_text').notNull().default(''),
  contactEmail: text('contact_email').notNull().default(''),
  contactAddress: text('contact_address').notNull().default(''),
  activeTheme: text('active_theme').notNull().default('default'),
  themeMode: text('theme_mode').notNull().default('manual'),
  showThemeCountdown: boolean('show_theme_countdown').notNull().default(true),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Perfiles públicos de consejeros
export const publicCouncilors = pgTable('public_councilors', {
  id: text('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  fullName: text('full_name').notNull(),
  roleLabel: text('role_label').notNull(),
  commissionId: text('commission_id').notNull().default(''),
  commissionName: text('commission_name').notNull().default('Sin comisión'),
  affiliationType: text('affiliation_type').notNull().default(''),
  affiliationName: text('affiliation_name').notNull().default(''),
  email: text('email').notNull().default(''),
  phone: text('phone').notNull().default(''),
  bio: text('bio').notNull().default(''),
  photoUrl: text('photo_url').notNull().default(''),
  photoThumbUrl: text('photo_thumb_url').notNull().default(''),
  photoMediumUrl: text('photo_medium_url').notNull().default(''),
  storagePath: text('storage_path').notNull().default(''),
  instagram: text('instagram').notNull().default(''),
  facebook: text('facebook').notNull().default(''),
  active: boolean('active').notNull().default(true),
  suspensionReason: text('suspension_reason').notNull().default(''),
  verificado: boolean('verificado').notNull().default(false),
  verificadoAt: text('verificado_at').notNull().default(''),
  cargoDeclarado: text('cargo_declarado').notNull().default(''),
  coordDeclaradaPendiente: boolean('coord_declarada_pendiente').notNull().default(false),
  coordDeclaradaComisionId: text('coord_declarada_comision_id').notNull().default(''),
  documentNumber: text('document_number').notNull().default(''),
  neighborhood: text('neighborhood').notNull().default(''),
  birthDate: text('birth_date').notNull().default(''),
  displayOrder: integer('display_order').notNull().default(50),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Las 5 comisiones oficiales del CMJ
export const commissions = pgTable('commissions', {
  id: text('id').primaryKey(),
  number: integer('number').notNull(),
  name: text('name').notNull(),
  iconName: text('icon_name').notNull().default('BookOpen'),
  accentColor: text('accent_color').notNull().default('#2563EB'),
  coverUrl: text('cover_url').notNull().default(''),
  storagePath: text('storage_path').notNull().default(''),
  description: text('description').notNull(),
  objective: text('objective').notNull().default(''),
  goals: jsonb('goals').$type<CommissionGoal[]>().notNull().default([]),
  coordinatorName: text('coordinator_name').notNull(),
  coordinatorUid: text('coordinator_uid').notNull().default(''),
  workPlanSummary: text('work_plan_summary').notNull().default(''),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const commissionTasks = pgTable('commission_tasks', {
  id: text('id').primaryKey(),
  commissionId: text('commission_id').notNull(),
  title: text('title').notNull(),
  status: text('status').notNull().default('pendiente'),
  assignedName: text('assigned_name').notNull().default(''),
  dueDate: text('due_date').notNull().default(''),
  createdByUid: text('created_by_uid').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const newsEvents = pgTable('news_events', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  type: text('type').notNull().default('noticia'),
  summary: text('summary').notNull(),
  content: text('content').notNull(),
  coverUrl: text('cover_url').notNull().default(''),
  storagePath: text('storage_path').notNull().default(''),
  commissionId: text('commission_id').notNull(),
  eventDate: text('event_date').notNull().default(''),
  publishAt: text('publish_at').notNull().default(''),
  location: text('location').notNull().default(''),
  authorUid: text('author_uid').notNull(),
  authorName: text('author_name').notNull(),
  status: text('status').notNull().default('publicado'),
  themeTags: jsonb('theme_tags').$type<string[]>().notNull().default([]),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const galleryAlbums = pgTable('gallery_albums', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  commissionId: text('commission_id').notNull().default(''),
  eventDate: text('event_date').notNull().default(''),
  coverUrl: text('cover_url').notNull().default(''),
  authorUid: text('author_uid').notNull(),
  status: text('status').notNull().default('publicado'),
  sortOrder: integer('sort_order').notNull().default(0),
  themeTags: jsonb('theme_tags').$type<string[]>().notNull().default([]),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const galleryItems = pgTable('gallery_items', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  altText: text('alt_text').notNull().default(''),
  mediaType: text('media_type').notNull().default('image'),
  videoSource: text('video_source').notNull().default('upload'),
  url: text('url').notNull(),
  thumbnailUrl: text('thumbnail_url').notNull().default(''),
  storagePath: text('storage_path').notNull().default(''),
  thumbnailStoragePath: text('thumbnail_storage_path').notNull().default(''),
  commissionId: text('commission_id').notNull(),
  albumId: text('album_id').notNull().default(''),
  sortOrder: integer('sort_order').notNull().default(0),
  eventDate: text('event_date').notNull().default(''),
  mimeType: text('mime_type').notNull().default(''),
  authorUid: text('author_uid').notNull(),
  authorName: text('author_name').notNull(),
  status: text('status').notNull().default('publicado'),
  themeTags: jsonb('theme_tags').$type<string[]>().notNull().default([]),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const documents = pgTable(
  'documents',
  {
    id: text('id').primaryKey(),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    folder: text('folder').notNull().default('General'),
    category: text('category').notNull(),
    tags: jsonb('tags').$type<string[]>().notNull().default([]),
    version: text('version').notNull().default('1.0'),
    versionHistory: jsonb('version_history')
      .$type<
        Array<{
          version: string;
          fileUrl: string;
          storagePath?: string;
          fileName: string;
          mimeType: string;
          fileSize?: number;
          uploadedByUid: string;
          uploadedByName: string;
          uploadedAt: string;
          notes?: string;
        }>
      >()
      .notNull()
      .default([]),
    fileUrl: text('file_url').notNull(),
    storagePath: text('storage_path').notNull().default(''),
    fileName: text('file_name').notNull(),
    mimeType: text('mime_type').notNull(),
    fileSize: integer('file_size').notNull().default(0),
    visibility: text('visibility').notNull().default('privado'),
    status: text('status').notNull().default('activo'),
    deletedAt: text('deleted_at').notNull().default(''),
    deletedByUid: text('deleted_by_uid').notNull().default(''),
    retentionDays: integer('retention_days').notNull().default(30),
    accessScope: text('access_scope').notNull().default('todos_consejeros'),
    allowedCommissionIds: jsonb('allowed_commission_ids').$type<string[]>().notNull().default([]),
    linkedEntityType: text('linked_entity_type').notNull().default(''),
    linkedEntityId: text('linked_entity_id').notNull().default(''),
    checksum: text('checksum').notNull().default(''),
    searchText: text('search_text').notNull().default(''),
    downloadCount: integer('download_count').notNull().default(0),
    viewCount: integer('view_count').notNull().default(0),
    commissionId: text('commission_id').notNull().default(''),
    uploadedByUid: text('uploaded_by_uid').notNull(),
    uploadedByName: text('uploaded_by_name').notNull(),
    approvedByPresidente: boolean('approved_by_presidente').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('documents_status_scope_idx').on(table.status, table.accessScope)]
);

export const callsSurveys = pgTable('calls_surveys', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  kind: text('kind').notNull().default('convocatoria'),
  description: text('description').notNull(),
  deadline: text('deadline').notNull(),
  status: text('status').notNull().default('abierta'),
  options: jsonb('options').$type<string[]>().notNull().default([]),
  questions: jsonb('questions').$type<SurveyQuestion[]>().notNull().default([]),
  anonymous: boolean('anonymous').notNull().default(false),
  audienceType: text('audience_type').notNull().default('publico'),
  audienceTargetId: text('audience_target_id').notNull().default(''),
  lastRemindedAt: text('last_reminded_at').notNull().default(''),
  responseCount: integer('response_count').notNull().default(0),
  createdByUid: text('created_by_uid').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const surveyResponses = pgTable(
  'survey_responses',
  {
    id: text('id').primaryKey(),
    surveyId: text('survey_id').notNull(),
    selectedOption: text('selected_option').notNull(),
    answers: jsonb('answers').$type<Record<string, string | string[] | number>>().notNull().default({}),
    respondentUid: text('respondent_uid').notNull().default(''),
    respondentName: text('respondent_name').notNull(),
    respondentEmail: text('respondent_email').notNull().default(''),
    comment: text('comment').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('survey_responses_survey_uid_idx').on(table.surveyId, table.respondentUid)]
);

export const contactMessages = pgTable('contact_messages', {
  id: text('id').primaryKey(),
  senderName: text('sender_name').notNull(),
  senderEmail: text('sender_email').notNull(),
  subject: text('subject').notNull(),
  message: text('message').notNull(),
  category: text('category').notNull().default('Consulta'),
  targetType: text('target_type').notNull().default('board'),
  targetUid: text('target_uid').notNull().default(''),
  radicado: text('radicado').notNull().default(''),
  citizenUid: text('citizen_uid').notNull().default(''),
  status: text('status').notNull().default('nuevo'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const sessions = pgTable('sessions', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  sessionType: text('session_type').notNull(),
  commissionId: text('commission_id').notNull().default(''),
  dateIso: text('date_iso').notNull(),
  timeRange: text('time_range').notNull().default(''),
  location: text('location').notNull(),
  agenda: text('agenda').notNull().default(''),
  status: text('status').notNull().default('programada'),
  startedAt: text('started_at').notNull().default(''),
  lateAfterMinutes: integer('late_after_minutes').notNull().default(15),
  actaUrl: text('acta_url').notNull().default(''),
  attendance: jsonb('attendance').$type<Record<string, string>>().notNull().default({}),
  excuses: jsonb('excuses')
    .$type<
      Record<
        string,
        {
          reason: string;
          attachmentUrl?: string;
          attachmentName?: string;
          submittedAt: string;
          status?: SessionExcuseStatus;
          reviewedByUid?: string;
          reviewedByName?: string;
          reviewedAt?: string;
          reviewNote?: string;
        }
      >
    >()
    .notNull()
    .default({}),
  checkInCode: text('check_in_code').notNull().default(''),
  checkInExpiresAt: text('check_in_expires_at').notNull().default(''),
  qrRotatedAt: text('qr_rotated_at').notNull().default(''),
  quorumRequired: integer('quorum_required').notNull().default(1),
  createdByUid: text('created_by_uid').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const attendanceRecords = pgTable(
  'attendance_records',
  {
    id: text('id').primaryKey(),
    sessionId: text('session_id').notNull(),
    uid: text('uid').notNull(),
    status: text('status').$type<AttendanceStatus>().notNull(),
    channel: text('channel').$type<AttendanceChannel>().notNull().default('manual'),
    checkInAt: text('check_in_at').notNull().default(''),
    recordedByUid: text('recorded_by_uid').notNull().default(''),
    recordedByName: text('recorded_by_name').notNull().default(''),
    reason: text('reason').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => ({
    sessionUidIdx: uniqueIndex('attendance_records_session_uid_idx').on(table.sessionId, table.uid),
    uidIdx: index('attendance_records_uid_idx').on(table.uid),
  })
);

export const attendanceHistory = pgTable(
  'attendance_history',
  {
    id: text('id').primaryKey(),
    sessionId: text('session_id').notNull(),
    uid: text('uid').notNull(),
    previousStatus: text('previous_status').notNull().default(''),
    newStatus: text('new_status').$type<AttendanceStatus>().notNull(),
    channel: text('channel').$type<AttendanceChannel>().notNull().default('manual'),
    actorUid: text('actor_uid').notNull(),
    actorName: text('actor_name').notNull(),
    reason: text('reason').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => ({
    sessionIdx: index('attendance_history_session_idx').on(table.sessionId),
    uidIdx: index('attendance_history_uid_idx').on(table.uid),
  })
);

export const actas = pgTable('actas', {
  id: text('id').primaryKey(),
  consecutive: text('consecutive').notNull(),
  year: integer('year').notNull(),
  title: text('title').notNull(),
  templateType: text('template_type').$type<ActaTemplateType>().notNull().default('plenaria_ordinaria'),
  sessionId: text('session_id').notNull().default(''),
  commissionId: text('commission_id').notNull().default(''),
  location: text('location').notNull().default(''),
  meetingDate: text('meeting_date').notNull().default(''),
  timeRange: text('time_range').notNull().default(''),
  quorumCount: integer('quorum_count').notNull().default(0),
  quorumRequired: integer('quorum_required').notNull().default(1),
  agenda: text('agenda').notNull().default(''),
  development: text('development').notNull().default(''),
  propositions: text('propositions').notNull().default(''),
  commitmentsSummary: text('commitments_summary').notNull().default(''),
  closingNotes: text('closing_notes').notNull().default(''),
  structuredData: jsonb('structured_data').$type<Record<string, unknown>>().notNull().default({}),
  linkedVoteIds: jsonb('linked_vote_ids').$type<string[]>().notNull().default([]),
  status: text('status').notNull().default('borrador'),
  parentActaId: text('parent_acta_id').notNull().default(''),
  isCorrection: boolean('is_correction').notNull().default(false),
  correctionReason: text('correction_reason').notNull().default(''),
  publicVisibility: text('public_visibility').$type<ActaPublicVisibility>().notNull().default('oculto'),
  publicPublishAt: text('public_publish_at').notNull().default(''),
  publicPublishedAt: text('public_published_at').notNull().default(''),
  redactSensitive: boolean('redact_sensitive').notNull().default(false),
  allowComments: boolean('allow_comments').notNull().default(true),
  scannedPdfUrl: text('scanned_pdf_url').notNull().default(''),
  scannedPdfName: text('scanned_pdf_name').notNull().default(''),
  aiGeneratedSections: jsonb('ai_generated_sections').$type<string[]>().notNull().default([]),
  requiredSignatoryRoles: jsonb('required_signatory_roles').$type<RoleLabel[]>().notNull().default([]),
  authorUid: text('author_uid').notNull(),
  authorName: text('author_name').notNull(),
  signatures: jsonb('signatures')
    .$type<
      Array<{
        uid: string;
        name: string;
        roleLabel: string;
        signedAt: string;
        hash: string;
        status?: 'firmado' | 'rechazado';
        observation?: string;
      }>
    >()
    .notNull()
    .default([]),
  comments: jsonb('comments')
    .$type<
      Array<{
        id: string;
        authorUid: string;
        authorName: string;
        authorRoleLabel: string;
        section?: ActaSectionKey;
        mentions?: Array<{ uid: string; name: string }>;
        body: string;
        createdAt: string;
      }>
    >()
    .notNull()
    .default([]),
  history: jsonb('history')
    .$type<
      Array<{
        at: string;
        actorName: string;
        action: string;
        changedFields?: string[];
        snapshot?: Record<string, string>;
      }>
    >()
    .notNull()
    .default([]),
  verificationHash: text('verification_hash').notNull().default(''),
  deletedAt: text('deleted_at').notNull().default(''),
  deletedByUid: text('deleted_by_uid').notNull().default(''),
  deletedByName: text('deleted_by_name').notNull().default(''),
  deleteReason: text('delete_reason').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const votes = pgTable('votes', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  description: text('description').notNull(),
  kind: text('kind').notNull().default('general'),
  voteScope: text('vote_scope').notNull().default('plenaria'),
  targetRole: text('target_role').notNull().default(''),
  targetCommissionId: text('target_commission_id').notNull().default(''),
  candidates: jsonb('candidates')
    .$type<Array<{ uid: string; fullName: string; proposal?: string }>>()
    .notNull()
    .default([]),
  boardPositions: jsonb('board_positions')
    .$type<import('../types/cmj.ts').BoardElectionPosition[]>()
    .notNull()
    .default([]),
  boardTallies: jsonb('board_tallies')
    .$type<Record<string, Record<string, number>>>()
    .notNull()
    .default({}),
  boardNominalBallots: jsonb('board_nominal_ballots')
    .$type<Record<string, Record<string, string>>>()
    .notNull()
    .default({}),
  allowSelfVote: boolean('allow_self_vote').notNull().default(true),
  allowMultiRoleCandidate: boolean('allow_multi_role_candidate').notNull().default(false),
  winnerUid: text('winner_uid').notNull().default(''),
  winnerName: text('winner_name').notNull().default(''),
  tiedCandidateUids: jsonb('tied_candidate_uids').$type<string[]>().notNull().default([]),
  parentVoteId: text('parent_vote_id').notNull().default(''),
  commissionId: text('commission_id').notNull().default(''),
  sessionId: text('session_id').notNull().default(''),
  voteMode: text('vote_mode').notNull().default('nominal'),
  majorityType: text('majority_type').notNull().default('simple'),
  eligibleRoles: jsonb('eligible_roles').$type<RoleLabel[]>().notNull().default([]),
  attachments: jsonb('attachments').$type<VoteAttachment[]>().notNull().default([]),
  options: jsonb('options').$type<string[]>().notNull().default([]),
  tallies: jsonb('tallies').$type<Record<string, number>>().notNull().default({}),
  nominalBallots: jsonb('nominal_ballots').$type<Record<string, string>>().notNull().default({}),
  voterUids: jsonb('voter_uids').$type<string[]>().notNull().default([]),
  quorumRequired: integer('quorum_required').notNull().default(1),
  opensAt: text('opens_at').notNull().default(''),
  closesAt: text('closes_at').notNull().default(''),
  status: text('status').notNull().default('abierta'),
  resultSummary: text('result_summary').notNull().default(''),
  deadline: text('deadline').notNull().default(''),
  scrutinyCompletedAt: text('scrutiny_completed_at').notNull().default(''),
  termStartDate: text('term_start_date').notNull().default(''),
  termEndDate: text('term_end_date').notNull().default(''),
  publicVisibility: text('public_visibility').notNull().default('oculto'),
  publicPublishAt: text('public_publish_at').notNull().default(''),
  publicPublishedAt: text('public_published_at').notNull().default(''),
  publicScheduledByUid: text('public_scheduled_by_uid').notNull().default(''),
  publicScheduledByName: text('public_scheduled_by_name').notNull().default(''),
  auditHistory: jsonb('audit_history').$type<VoteAuditEntry[]>().notNull().default([]),
  createdByUid: text('created_by_uid').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Recibos de verificación de voto emitidos (aislados de la elección en votos secretos)
export const voteReceipts = pgTable(
  'vote_receipts',
  {
    id: text('id').primaryKey(),
    voteId: text('vote_id').notNull(),
    voterUid: text('voter_uid').notNull(),
    receiptCode: text('receipt_code').notNull().unique(),
    castAt: text('cast_at').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('vote_receipts_vote_voter_uidx').on(table.voteId, table.voterUid),
    index('vote_receipts_code_idx').on(table.receiptCode),
  ]
);

export const commitments = pgTable('commitments', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  origin: text('origin').notNull().default('plenaria'),
  notes: text('notes').notNull().default(''),
  responsibleUid: text('responsible_uid').notNull(),
  responsibleName: text('responsible_name').notNull(),
  commissionId: text('commission_id').notNull(),
  dueDate: text('due_date').notNull().default(''),
  status: text('status').notNull().default('pendiente'),
  progress: integer('progress').notNull().default(0),
  createdByUid: text('created_by_uid').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const ideasInbox = pgTable('ideas_inbox', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  description: text('description').notNull(),
  category: text('category').notNull(),
  commissionId: text('commission_id').notNull().default(''),
  authorUid: text('author_uid').notNull(),
  authorName: text('author_name').notNull(),
  status: text('status').notNull().default('nueva'),
  upvoterUids: jsonb('upvoter_uids').$type<string[]>().notNull().default([]),
  comments: jsonb('comments').$type<IdeaComment[]>().notNull().default([]),
  attachments: jsonb('attachments').$type<PortalAttachment[]>().notNull().default([]),
  rejectionReason: text('rejection_reason').notNull().default(''),
  publicVisible: boolean('public_visible').notNull().default(false),
  linkedEntityType: text('linked_entity_type').notNull().default(''),
  linkedEntityId: text('linked_entity_id').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const letterTemplates = pgTable('letter_templates', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  category: text('category').notNull(),
  headerText: text('header_text').notNull().default(''),
  footerText: text('footer_text').notNull().default(''),
  stampText: text('stamp_text').notNull().default(''),
  variables: jsonb('variables').$type<string[]>().notNull().default([]),
  letterheadConfig: jsonb('letterhead_config').$type<LetterheadConfig>().notNull().default({}),
  signatureImageUrl: text('signature_image_url').notNull().default(''),
  isSystemDefault: boolean('is_system_default').notNull().default(false),
  bodyTemplate: text('body_template').notNull(),
  signatoryRole: text('signatory_role').notNull(),
  updatedByUid: text('updated_by_uid').notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const workPlans = pgTable('work_plans', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  axis: text('axis').notNull(),
  commissionId: text('commission_id').notNull(),
  quarter: text('quarter').notNull(),
  status: text('status').notNull().default('planeado'),
  priority: text('priority').notNull().default('media'),
  progress: integer('progress').notNull().default(0),
  evidenceCount: integer('evidence_count').notNull().default(0),
  assigneeUid: text('assignee_uid').notNull().default(''),
  assigneeName: text('assignee_name').notNull().default(''),
  dueDate: text('due_date').notNull().default(''),
  subtasks: jsonb('subtasks').$type<WorkPlanSubtask[]>().notNull().default([]),
  comments: jsonb('comments').$type<WorkPlanComment[]>().notNull().default([]),
  linkedIdeaId: text('linked_idea_id').notNull().default(''),
  linkedSessionId: text('linked_session_id').notNull().default(''),
  createdByUid: text('created_by_uid').notNull().default(''),
  updatedByUid: text('updated_by_uid').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const auditLogs = pgTable('audit_logs', {
  id: text('id').primaryKey(),
  actorUid: text('actor_uid').notNull(),
  actorName: text('actor_name').notNull(),
  actorRoleLabel: text('actor_role_label').notNull(),
  action: text('action').notNull(),
  module: text('module').notNull(),
  targetTitle: text('target_title').notNull(),
  severity: text('severity').notNull().default('info'),
  diffJson: jsonb('diff_json').$type<AuditDiffSnapshot | null>().default(null),
  prevHash: text('prev_hash').notNull().default(''),
  entryHash: text('entry_hash').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Almacenamiento persistente de archivos multimedia en Cloud SQL
export const mediaFiles = pgTable('media_files', {
  id: text('id').primaryKey(),
  fileName: text('file_name').notNull(),
  mimeType: text('mime_type').notNull(),
  fileSize: integer('file_size').notNull(),
  contentBase64: text('content_base64').notNull(),
  uploadedByUid: text('uploaded_by_uid').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Solicitudes de permisos especiales con justificación obligatoria
export const permissionRequests = pgTable('permission_requests', {
  id: text('id').primaryKey(),
  requesterUid: text('requester_uid').notNull(),
  requesterName: text('requester_name').notNull(),
  requesterEmail: text('requester_email').notNull(),
  requesterRoleLabel: text('requester_role_label').notNull(),
  permissionKey: text('permission_key').notNull(),
  permissionLabel: text('permission_label').notNull(),
  targetModule: text('target_module').notNull(),
  targetCommissionId: text('target_commission_id').notNull().default(''),
  targetCommissionName: text('target_commission_name').notNull().default(''),
  reason: text('reason').notNull(),
  purpose: text('purpose').notNull().default(''),
  durationType: text('duration_type').notNull().default('temporal'),
  expiresAt: text('expires_at').notNull().default(''),
  attachmentUrl: text('attachment_url').notNull().default(''),
  attachmentName: text('attachment_name').notNull().default(''),
  status: text('status').notNull().default('pendiente_presidente'),
  currentStepOrder: integer('current_step_order').notNull().default(1),
  rejectionReason: text('rejection_reason').notNull().default(''),
  decidedByName: text('decided_by_name').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Cadena secuencial obligatoria de aprobación: 1 Presidente -> 2 Vicepresidente -> 3 Secretario
export const permissionApprovalSteps = pgTable('permission_approval_steps', {
  id: text('id').primaryKey(),
  requestId: text('request_id').notNull(),
  stepOrder: integer('step_order').notNull(),
  approverRole: text('approver_role').notNull(),
  expectedApproverUid: text('expected_approver_uid').notNull().default(''),
  expectedApproverName: text('expected_approver_name').notNull().default(''),
  delegatedFromUid: text('delegated_from_uid').notNull().default(''),
  delegatedReason: text('delegated_reason').notNull().default(''),
  status: text('status').notNull().default('pendiente'),
  decidedByUid: text('decided_by_uid').notNull().default(''),
  decidedByName: text('decided_by_name').notNull().default(''),
  comment: text('comment').notNull().default(''),
  reminderSentAt: text('reminder_sent_at').notNull().default(''),
  decidedAt: text('decided_at').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Permisos especiales otorgados tras completar la cadena 1 -> 2 -> 3
export const grantedPermissions = pgTable('granted_permissions', {
  id: text('id').primaryKey(),
  requestId: text('request_id').notNull(),
  userUid: text('user_uid').notNull(),
  userName: text('user_name').notNull(),
  userEmail: text('user_email').notNull(),
  permissionKey: text('permission_key').notNull(),
  permissionLabel: text('permission_label').notNull(),
  targetModule: text('target_module').notNull(),
  targetCommissionId: text('target_commission_id').notNull().default(''),
  durationType: text('duration_type').notNull().default('temporal'),
  expiresAt: text('expires_at').notNull().default(''),
  active: boolean('active').notNull().default(true),
  revokedAt: text('revoked_at').notNull().default(''),
  revokedByUid: text('revoked_by_uid').notNull().default(''),
  revokedByName: text('revoked_by_name').notNull().default(''),
  revocationReason: text('revocation_reason').notNull().default(''),
  grantedAt: timestamp('granted_at').defaultNow().notNull(),
});

// Notificaciones internas persistentes del portal
export const notifications = pgTable('notifications', {
  id: text('id').primaryKey(),
  userUid: text('user_uid').notNull(),
  type: text('type').notNull().default('general'),
  title: text('title').notNull(),
  message: text('message').notNull(),
  linkModule: text('link_module').notNull().default(''),
  relatedId: text('related_id').notNull().default(''),
  read: boolean('read').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Propuestas ante la administración y concertación juvenil (Consejero Departamental)
export const deptProposals = pgTable('dept_proposals', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  targetEntity: text('target_entity').notNull(),
  thematicAxis: text('thematic_axis').notNull().default('Política Pública de Juventud'),
  commissionId: text('commission_id').notNull().default(''),
  summary: text('summary').notNull(),
  justification: text('justification').notNull().default(''),
  status: text('status').notNull().default('borrador'),
  visibility: text('visibility').notNull().default('privado'),
  publicationStatus: text('publication_status').notNull().default('privado'),
  publicApproved: boolean('public_approved').notNull().default(false),
  rejectionReason: text('rejection_reason').notNull().default(''),
  approvedByUid: text('approved_by_uid').notNull().default(''),
  approvedByName: text('approved_by_name').notNull().default(''),
  approvedAt: text('approved_at').notNull().default(''),
  attachmentUrl: text('attachment_url').notNull().default(''),
  attachmentName: text('attachment_name').notNull().default(''),
  authorUid: text('author_uid').notNull(),
  authorName: text('author_name').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Registros de veeduría y control social sobre políticas de juventud
export const deptOversight = pgTable('dept_oversight', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  watchedEntity: text('watched_entity').notNull(),
  policyOrPlan: text('policy_or_plan').notNull(),
  commissionId: text('commission_id').notNull().default(''),
  findings: text('findings').notNull(),
  recommendations: text('recommendations').notNull().default(''),
  riskLevel: text('risk_level').notNull().default('medio'),
  status: text('status').notNull().default('en_seguimiento'),
  visibility: text('visibility').notNull().default('privado'),
  publicationStatus: text('publication_status').notNull().default('privado'),
  publicApproved: boolean('public_approved').notNull().default(false),
  rejectionReason: text('rejection_reason').notNull().default(''),
  approvedByUid: text('approved_by_uid').notNull().default(''),
  approvedByName: text('approved_by_name').notNull().default(''),
  approvedAt: text('approved_at').notNull().default(''),
  evidenceUrl: text('evidence_url').notNull().default(''),
  evidenceName: text('evidence_name').notNull().default(''),
  authorUid: text('author_uid').notNull(),
  authorName: text('author_name').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Informes periódicos de interlocución departamental (CDJ Tolima)
export const deptReports = pgTable('dept_reports', {
  id: text('id').primaryKey(),
  title: text('title').notNull(),
  reportPeriod: text('report_period').notNull(),
  sessionDate: text('session_date').notNull().default(''),
  departamentalSpace: text('departamental_space').notNull().default('Consejo Departamental de Juventud del Tolima'),
  commissionId: text('commission_id').notNull().default(''),
  summary: text('summary').notNull(),
  agreements: text('agreements').notNull().default(''),
  participationStrategies: text('participation_strategies').notNull().default(''),
  visibility: text('visibility').notNull().default('privado'),
  publicationStatus: text('publication_status').notNull().default('privado'),
  publicApproved: boolean('public_approved').notNull().default(false),
  rejectionReason: text('rejection_reason').notNull().default(''),
  approvedByUid: text('approved_by_uid').notNull().default(''),
  approvedByName: text('approved_by_name').notNull().default(''),
  approvedAt: text('approved_at').notNull().default(''),
  attachmentUrl: text('attachment_url').notNull().default(''),
  attachmentName: text('attachment_name').notNull().default(''),
  authorUid: text('author_uid').notNull(),
  authorName: text('author_name').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Propuestas de puntos al orden del día en sesiones plenarias
export const sessionAgendaProposals = pgTable('session_agenda_proposals', {
  id: text('id').primaryKey(),
  sessionId: text('session_id').notNull(),
  title: text('title').notNull(),
  justification: text('justification').notNull(),
  proposerUid: text('proposer_uid').notNull(),
  proposerName: text('proposer_name').notNull(),
  proposerRoleLabel: text('proposer_role_label').notNull(),
  status: text('status').notNull().default('pendiente'),
  decisionNotes: text('decision_notes').notNull().default(''),
  decidedByUid: text('decided_by_uid').notNull().default(''),
  decidedByName: text('decided_by_name').notNull().default(''),
  decidedAt: text('decided_at').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Control persistente de intentos fallidos por IP en registro / autenticación
export const authRateLimits = pgTable('auth_rate_limits', {
  id: text('id').primaryKey(),
  attempts: integer('attempts').notNull().default(0),
  firstAttemptAt: text('first_attempt_at').notNull().default(''),
  lockedUntil: text('locked_until').notNull().default(''),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Logros y reconocimientos de consejeros (visibles en el perfil público)
export const councilorAchievements = pgTable('councilor_achievements', {
  id: text('id').primaryKey(),
  councilorUid: text('councilor_uid').notNull(),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  date: text('date').notNull().default(''),
  category: text('category').notNull().default('iniciativa'),
  evidenceUrl: text('evidence_url').notNull().default(''),
  createdByUid: text('created_by_uid').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Metas individuales de período para cada consejero
export const councilorGoals = pgTable('councilor_goals', {
  id: text('id').primaryKey(),
  councilorUid: text('councilor_uid').notNull(),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  status: text('status').notNull().default('pendiente'),
  progress: integer('progress').notNull().default(0),
  dueDate: text('due_date').notNull().default(''),
  createdByUid: text('created_by_uid').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Corazones de apoyo ciudadano (1 por persona/navegador o cuenta autenticada por consejero)
export const councilorHearts = pgTable(
  'councilor_hearts',
  {
    id: text('id').primaryKey(),
    councilorUid: text('councilor_uid').notNull(),
    voterKey: text('voter_key').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('councilor_hearts_councilor_voter_idx').on(table.councilorUid, table.voterKey),
  ]
);

// Periodos de mandato y relevos programados de cargos directivos/electivos
export const roleTerms = pgTable('role_terms', {
  id: text('id').primaryKey(),
  councilorUid: text('councilor_uid').notNull(),
  councilorName: text('councilor_name').notNull().default(''),
  roleLabel: text('role_label').notNull(),
  commissionId: text('commission_id').notNull().default(''),
  status: text('status').notNull().default('vigente'),
  startDate: text('start_date').notNull().default(''),
  endDate: text('end_date').notNull().default(''),
  electedByVoteId: text('elected_by_vote_id').notNull().default(''),
  previousTermId: text('previous_term_id').notNull().default(''),
  handoverNotes: text('handover_notes').notNull().default(''),
  reprogramReason: text('reprogram_reason').notNull().default(''),
  cancelReason: text('cancel_reason').notNull().default(''),
  overdueNotifiedAt: text('overdue_notified_at').notNull().default(''),
  createdByUid: text('created_by_uid').notNull().default('system'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Salas del Chat Interno CMJ (General, Comisiones 1-5, Mesa Directiva, Grupos, Directos 1 a 1, Casos Ciudadanos)
export const chatRooms = pgTable(
  'chat_rooms',
  {
    id: text('id').primaryKey(),
    type: text('type').notNull(), // 'general' | 'commission' | 'board' | 'direct' | 'citizen' | 'group'
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    photoUrl: text('photo_url').notNull().default(''),
    inviteCode: text('invite_code').notNull().default(''),
    inviteRevoked: boolean('invite_revoked').notNull().default(false),
    groupCategory: text('group_category').notNull().default('trabajo'),
    onlyAdminsSend: boolean('only_admins_send').notNull().default(false),
    onlyAdminsEditInfo: boolean('only_admins_edit_info').notNull().default(true),
    requireApproval: boolean('require_approval').notNull().default(false),
    deletedAt: text('deleted_at').notNull().default(''),
    createdByUid: text('created_by_uid').notNull().default(''),
    disappearingSec: integer('disappearing_sec').notNull().default(0),
    commissionId: text('commission_id').notNull().default(''),
    citizenCaseId: text('citizen_case_id').notNull().default(''),
    directKey: text('direct_key'),
    lastMessageAt: text('last_message_at').notNull().default(''),
    lastMessagePreview: text('last_message_preview').notNull().default(''),
    lastMessageSenderName: text('last_message_sender_name').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('chat_rooms_direct_key_idx').on(table.directKey)]
);

// Solicitudes de ingreso a grupos con aprobación obligatoria
export const chatJoinRequests = pgTable(
  'chat_join_requests',
  {
    id: text('id').primaryKey(),
    roomId: text('room_id').notNull(),
    uid: text('uid').notNull(),
    message: text('message').notNull().default(''),
    status: text('status').notNull().default('pendiente'), // 'pendiente' | 'aprobada' | 'rechazada'
    reviewedByUid: text('reviewed_by_uid').notNull().default(''),
    reviewedAt: text('reviewed_at').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('chat_join_requests_room_status_idx').on(table.roomId, table.status)]
);

// Membresías de salas de chat (con rol admin/member, lectura, silencio y organización)
export const chatMembers = pgTable(
  'chat_members',
  {
    roomId: text('room_id').notNull(),
    uid: text('uid').notNull(),
    role: text('role').notNull().default('member'), // 'admin' | 'member'
    joinedAt: timestamp('joined_at').defaultNow().notNull(),
    lastReadAt: text('last_read_at').notNull().default(''),
    lastReadMessageId: text('last_read_message_id').notNull().default(''),
    muted: boolean('muted').notNull().default(false),
    mutedUntil: text('muted_until').notNull().default(''),
    archivedAt: text('archived_at').notNull().default(''),
    pinnedAt: text('pinned_at').notNull().default(''),
    markedUnread: boolean('marked_unread').notNull().default(false),
    clearedAt: text('cleared_at').notNull().default(''),
    leftAt: text('left_at').notNull().default(''),
  },
  (table) => [
    primaryKey({ columns: [table.roomId, table.uid] }),
    index('chat_members_uid_idx').on(table.uid),
  ]
);

// Mensajes del Chat Interno CMJ y Casos Ciudadanos
export const chatMessages = pgTable(
  'chat_messages',
  {
    id: text('id').primaryKey(),
    roomId: text('room_id').notNull(),
    senderUid: text('sender_uid').notNull(),
    senderType: text('sender_type').notNull().default('councilor'), // 'councilor' | 'citizen'
    kind: text('kind').notNull().default('text'),
    body: text('body').notNull().default(''),
    replyToId: text('reply_to_id').notNull().default(''),
    forwardedFrom: jsonb('forwarded_from').$type<ChatForwardedMeta | null>().default(null),
    attachments: jsonb('attachments').$type<ChatAttachment[]>().notNull().default([]),
    mentions: jsonb('mentions').$type<string[]>().notNull().default([]),
    viewOnce: boolean('view_once').notNull().default(false),
    isSystem: boolean('is_system').notNull().default(false),
    systemMeta: jsonb('system_meta').$type<ChatSystemMeta | null>().default(null),
    expiresAt: text('expires_at').notNull().default(''),
    pollData: jsonb('poll_data').$type<ChatPollData | null>().default(null),
    locationData: jsonb('location_data').$type<ChatLocationData | null>().default(null),
    contactData: jsonb('contact_data').$type<ChatContactData | null>().default(null),
    meetingData: jsonb('meeting_data').$type<ChatMeetingData | null>().default(null),
    linkPreview: jsonb('link_preview').$type<ChatLinkPreview | null>().default(null),
    hiddenForUids: jsonb('hidden_for_uids').$type<string[]>().notNull().default([]),
    sentAt: text('sent_at').notNull().default(''),
    editedAt: text('edited_at').notNull().default(''),
    deletedAt: text('deleted_at').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('chat_messages_room_created_idx').on(table.roomId, table.createdAt)]
);

// Reacciones con emojis institucionales CMJ
export const chatReactions = pgTable(
  'chat_reactions',
  {
    messageId: text('message_id').notNull(),
    uid: text('uid').notNull(),
    emojiKey: text('emoji_key').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [primaryKey({ columns: [table.messageId, table.uid, table.emojiKey] })]
);

// Mensajes fijados por sala
export const chatPins = pgTable(
  'chat_pins',
  {
    id: text('id').primaryKey(),
    roomId: text('room_id').notNull(),
    messageId: text('message_id').notNull(),
    pinnedByUid: text('pinned_by_uid').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('chat_pins_room_msg_idx').on(table.roomId, table.messageId)]
);

// Mensajes destacados (favoritos personales por usuario)
export const chatStarredMessages = pgTable(
  'chat_starred_messages',
  {
    messageId: text('message_id').notNull(),
    uid: text('uid').notNull(),
    roomId: text('room_id').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.messageId, table.uid] }),
    index('chat_starred_uid_room_idx').on(table.uid, table.roomId),
  ]
);

// Bloqueos personales entre consejeros en chats directos
export const chatUserBlocks = pgTable(
  'chat_user_blocks',
  {
    blockerUid: text('blocker_uid').notNull(),
    blockedUid: text('blocked_uid').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [primaryKey({ columns: [table.blockerUid, table.blockedUid] })]
);

// Reportes de moderación de mensajes o salas
export const chatReports = pgTable(
  'chat_reports',
  {
    id: text('id').primaryKey(),
    reporterUid: text('reporter_uid').notNull(),
    roomId: text('room_id').notNull(),
    messageId: text('message_id').notNull().default(''),
    reason: text('reason').notNull(),
    details: text('details').notNull().default(''),
    status: text('status').notNull().default('pendiente'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('chat_reports_status_idx').on(table.status)]
);

// Estado efímero de presencia y "escribiendo..." para polling HTTP ligero
export const chatPresence = pgTable('chat_presence', {
  uid: text('uid').primaryKey(),
  typingRoomId: text('typing_room_id').notNull().default(''),
  typingUpdatedAt: text('typing_updated_at').notNull().default(''),
  lastSeenAt: text('last_seen_at').notNull().default(''),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Control de acceso por sala para adjuntos multimedia del chat (anti-IDOR)
export const chatMediaAccess = pgTable(
  'chat_media_access',
  {
    mediaId: text('media_id').primaryKey(),
    roomId: text('room_id').notNull(),
    uploadedByUid: text('uploaded_by_uid').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('chat_media_access_room_idx').on(table.roomId)]
);

// Estados de entrega y lectura por mensaje y destinatario (1, 2 y 3 chulos)
export const chatMessageReceipts = pgTable(
  'chat_message_receipts',
  {
    messageId: text('message_id').notNull(),
    recipientUid: text('recipient_uid').notNull(),
    recipientType: text('recipient_type').notNull().default('councilor'), // 'councilor' | 'citizen'
    sentAt: text('sent_at').notNull(),
    deliveredAt: text('delivered_at').notNull().default(''),
    seenAt: text('seen_at').notNull().default(''),
  },
  (table) => [
    primaryKey({ columns: [table.messageId, table.recipientUid] }),
    index('chat_msg_receipts_msg_idx').on(table.messageId),
    index('chat_msg_receipts_recipient_idx').on(table.recipientUid),
  ]
);

// Registro inmutable de apertura por usuario para mensajes "Ver una vez"
export const chatViewOnceOpens = pgTable(
  'chat_view_once_opens',
  {
    messageId: text('message_id').notNull(),
    uid: text('uid').notNull(),
    openedAt: text('opened_at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.messageId, table.uid] }),
    index('chat_vo_opens_msg_idx').on(table.messageId),
  ]
);

// Cuentas de ciudadanos aisladas del directorio de consejeros (Fase 1)
export const citizenAccounts = pgTable(
  'citizen_accounts',
  {
    uid: text('uid').primaryKey(),
    fullName: text('full_name').notNull(),
    email: text('email').notNull().unique(),
    passwordHash: text('password_hash').notNull(),
    phone: text('phone').notNull().default(''),
    occupation: text('occupation').notNull(),
    neighborhoodOrSchool: text('neighborhood_or_school').notNull(),
    photoUrl: text('photo_url').notNull().default(''),
    photoMediaId: text('photo_media_id').notNull().default(''),
    isMinor: boolean('is_minor').notNull().default(false),
    guardianName: text('guardian_name').notNull().default(''),
    guardianPhoneOrId: text('guardian_phone_or_id').notNull().default(''),
    guardianAuthorized: boolean('guardian_authorized').notNull().default(false),
    acceptedTermsAt: text('accepted_terms_at').notNull().default(''),
    acceptedDataPolicyAt: text('accepted_data_policy_at').notNull().default(''),
    emailVerified: boolean('email_verified').notNull().default(true),
    status: text('status').notNull().default('aprobada'),
    rejectionReason: text('rejection_reason').notNull().default(''),
    suspensionReason: text('suspension_reason').notNull().default(''),
    reviewedByUid: text('reviewed_by_uid').notNull().default(''),
    reviewedByName: text('reviewed_by_name').notNull().default(''),
    reviewedAt: text('reviewed_at').notNull().default(''),
    notifyOnReply: boolean('notify_on_reply').notNull().default(true),
    notifyOnStatus: boolean('notify_on_status').notNull().default(true),
    deletedAt: text('deleted_at').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('citizen_accounts_status_idx').on(table.status)]
);

// Tokens temporales hasheados para verificación de correo y recuperación de clave ciudadana
export const citizenTokens = pgTable(
  'citizen_tokens',
  {
    id: text('id').primaryKey(),
    citizenUid: text('citizen_uid').notNull(),
    email: text('email').notNull(),
    purpose: text('purpose').notNull(), // 'verify_email' | 'reset_password'
    tokenHash: text('token_hash').notNull(),
    expiresAt: text('expires_at').notNull(),
    usedAt: text('used_at').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('citizen_tokens_uid_purpose_idx').on(table.citizenUid, table.purpose)]
);

// Configuración editable de avisos legales, plazos Ley 1755 y respuestas rápidas
export const citizenPortalConfig = pgTable('citizen_portal_config', {
  id: text('id').primaryKey(),
  daysGeneral: integer('days_general').notNull().default(15),
  daysDocuments: integer('days_documents').notNull().default(10),
  daysConsultations: integer('days_consultations').notNull().default(30),
  showSeenToCitizen: boolean('show_seen_to_citizen').notNull().default(true),
  requireEmailVerification: boolean('require_email_verification').notNull().default(false),
  legalNoticeRegister: text('legal_notice_register').notNull(),
  legalNoticeMailbox: text('legal_notice_mailbox').notNull(),
  legalNoticeChat: text('legal_notice_chat').notNull(),
  dataPolicyText: text('data_policy_text').notNull(),
  quickReplies: jsonb('quick_replies').$type<ChatQuickReply[]>().notNull().default([]),
  reviewedByLegal: boolean('reviewed_by_legal').notNull().default(false),
  legalReviewNote: text('legal_review_note').notNull().default(''),
  updatedByUid: text('updated_by_uid').notNull().default(''),
  updatedByName: text('updated_by_name').notNull().default(''),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Casos / radicados ciudadanos integrados al Chat CMJ (Fase 2)
export const citizenCases = pgTable(
  'citizen_cases',
  {
    id: text('id').primaryKey(),
    radicado: text('radicado').notNull().unique(),
    citizenUid: text('citizen_uid').notNull(),
    citizenName: text('citizen_name').notNull(),
    citizenEmail: text('citizen_email').notNull(),
    targetType: text('target_type').notNull().default('board'), // 'board' | 'councilor' | 'any'
    targetUid: text('target_uid').notNull().default(''),
    targetCommissionId: text('target_commission_id').notNull().default(''),
    assignedUid: text('assigned_uid').notNull().default(''),
    assignedName: text('assigned_name').notNull().default(''),
    assignedCommissionId: text('assigned_commission_id').notNull().default(''),
    category: text('category').notNull(),
    subject: text('subject').notNull(),
    message: text('message').notNull(),
    status: text('status').notNull().default('recibido'), // 'recibido' | 'en_tramite' | 'respondido' | 'cerrado'
    roomId: text('room_id').notNull().unique(),
    dueDate: text('due_date').notNull().default(''),
    closedAt: text('closed_at').notNull().default(''),
    closedByUid: text('closed_by_uid').notNull().default(''),
    closedByName: text('closed_by_name').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('citizen_cases_citizen_idx').on(table.citizenUid),
    index('citizen_cases_status_idx').on(table.status),
  ]
);

// Programación de fechas para temas festivos y conmemorativos
export const themeSchedules = pgTable('theme_schedules', {
  id: text('id').primaryKey(),
  themeId: text('theme_id').notNull(),
  customThemeId: text('custom_theme_id').notNull().default(''),
  startDate: text('start_date').notNull(),
  endDate: text('end_date').notNull(),
  priority: integer('priority').notNull().default(100),
  enabled: boolean('enabled').notNull().default(true),
  bannerOverride: text('banner_override').notNull().default(''),
  greetingOverride: text('greeting_override').notNull().default(''),
  createdByUid: text('created_by_uid').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Temas festivos/institucionales personalizados creados desde el Editor del Portal
export const customThemes = pgTable('custom_themes', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  subtitle: text('subtitle').notNull().default(''),
  greeting: text('greeting').notNull().default(''),
  ribbonText: text('ribbon_text').notNull().default(''),
  primaryColor: text('primary_color').notNull().default('#047857'),
  secondaryColor: text('secondary_color').notNull().default('#d97706'),
  accentColor: text('accent_color').notNull().default('#047857'),
  bannerImageUrl: text('banner_image_url').notNull().default(''),
  patternId: text('pattern_id').notNull().default('none'),
  ambientEffect: text('ambient_effect').notNull().default('none'),
  createdByUid: text('created_by_uid').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Matriz dinámica de permisos por rol editable desde el portal
export const rolePermissionOverrides = pgTable('role_permission_overrides', {
  roleLabel: text('role_label').primaryKey(),
  permissions: jsonb('permissions').$type<PermissionKey[]>().notNull().default([]),
  updatedByUid: text('updated_by_uid').notNull().default(''),
  updatedByName: text('updated_by_name').notNull().default(''),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Historial de cambios de cargo/rol institucional
export const roleChangeHistory = pgTable(
  'role_change_history',
  {
    id: text('id').primaryKey(),
    targetUid: text('target_uid').notNull(),
    targetName: text('target_name').notNull(),
    previousRole: text('previous_role').notNull(),
    newRole: text('new_role').notNull(),
    actorUid: text('actor_uid').notNull(),
    actorName: text('actor_name').notNull(),
    reason: text('reason').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('role_change_history_target_idx').on(table.targetUid)]
);

// Tokens temporales hasheados para recuperación de contraseña de consejeros (Fase 2)
export const councilorTokens = pgTable(
  'councilor_tokens',
  {
    id: text('id').primaryKey(),
    uid: text('uid').notNull(),
    email: text('email').notNull(),
    purpose: text('purpose').notNull().default('reset_password'),
    tokenHash: text('token_hash').notNull(),
    expiresAt: text('expires_at').notNull(),
    usedAt: text('used_at').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('councilor_tokens_uid_purpose_idx').on(table.uid, table.purpose)]
);

// Avisos y comunicaciones internas con confirmación de lectura (Fase 3)
export const internalAnnouncements = pgTable(
  'internal_announcements',
  {
    id: text('id').primaryKey(),
    title: text('title').notNull(),
    body: text('body').notNull(),
    priority: text('priority').notNull().default('normal'),
    audienceType: text('audience_type').notNull().default('todos'),
    audienceTargetId: text('audience_target_id').notNull().default(''),
    attachments: jsonb('attachments').$type<PortalAttachment[]>().notNull().default([]),
    readByUids: jsonb('read_by_uids').$type<string[]>().notNull().default([]),
    sentToChatRoomId: text('sent_to_chat_room_id').notNull().default(''),
    authorUid: text('author_uid').notNull(),
    authorName: text('author_name').notNull(),
    authorRoleLabel: text('author_role_label').notNull().default('Consejero'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('internal_announcements_created_idx').on(table.createdAt)]
);

// Certificados oficiales emitidos con verificación pública QR (Fase 3)
export const certificates = pgTable(
  'certificates',
  {
    id: text('id').primaryKey(),
    verificationCode: text('verification_code').notNull().unique(),
    recipientUid: text('recipient_uid').notNull(),
    recipientName: text('recipient_name').notNull(),
    recipientRole: text('recipient_role').notNull(),
    commissionId: text('commission_id').notNull().default(''),
    commissionName: text('commission_name').notNull().default(''),
    periodLabel: text('period_label').notNull().default('2026'),
    certType: text('cert_type').notNull().default('participacion'),
    title: text('title').notNull(),
    summary: text('summary').notNull().default(''),
    metrics: jsonb('metrics').$type<CertificateMetrics>().notNull().default({
      sessionsTotal: 0,
      sessionsAttended: 0,
      attendanceRate: 0,
      tasksCompleted: 0,
      votesCast: 0,
    }),
    issuedByUid: text('issued_by_uid').notNull(),
    issuedByName: text('issued_by_name').notNull(),
    revoked: boolean('revoked').notNull().default(false),
    revokeReason: text('revoke_reason').notNull().default(''),
    revokedAt: text('revoked_at').notNull().default(''),
    issuedAt: timestamp('issued_at').defaultNow().notNull(),
  },
  (table) => [
    index('certificates_code_idx').on(table.verificationCode),
    index('certificates_recipient_idx').on(table.recipientUid),
  ]
);

// Sesiones de carga fragmentada (>2.4 MB sin exceder límite serverless)
export const mediaUploadSessions = pgTable(
  'media_upload_sessions',
  {
    id: text('id').primaryKey(),
    uploadedByUid: text('uploaded_by_uid').notNull(),
    fileName: text('file_name').notNull(),
    mimeType: text('mime_type').notNull(),
    totalSize: integer('total_size').notNull().default(0),
    totalChunks: integer('total_chunks').notNull().default(1),
    chunksJson: jsonb('chunks_json').$type<Record<string, string>>().notNull().default({}),
    expiresAt: text('expires_at').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('media_upload_sessions_expires_idx').on(table.expiresAt)]
);

// Enlaces temporales de compartición segura para documentos
export const documentShares = pgTable(
  'document_shares',
  {
    id: text('id').primaryKey(),
    documentId: text('document_id').notNull(),
    token: text('token').notNull().unique(),
    expiresAt: text('expires_at').notNull().default(''),
    allowDownload: boolean('allow_download').notNull().default(true),
    maxViews: integer('max_views').notNull().default(0),
    viewCount: integer('view_count').notNull().default(0),
    createdByUid: text('created_by_uid').notNull(),
    createdByName: text('created_by_name').notNull().default(''),
    revokedAt: text('revoked_at').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('document_shares_doc_idx').on(table.documentId)]
);

// Trazabilidad de vistas y descargas sobre documentos
export const documentAccessLogs = pgTable(
  'document_access_logs',
  {
    id: text('id').primaryKey(),
    documentId: text('document_id').notNull(),
    actorUid: text('actor_uid').notNull().default(''),
    actorName: text('actor_name').notNull().default(''),
    action: text('action').notNull().default('vista'),
    shareToken: text('share_token').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('document_access_logs_doc_idx').on(table.documentId, table.createdAt)]
);

// Planillas y matrices personalizadas persistentes con bloqueo e historial
export const spreadsheets = pgTable(
  'spreadsheets',
  {
    id: text('id').primaryKey(),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    category: text('category').notNull().default('General'),
    sourceType: text('source_type').notNull().default('manual'),
    commissionId: text('commission_id').notNull().default(''),
    columnsJson: jsonb('columns_json').$type<SpreadsheetColumn[]>().notNull().default([]),
    rowsJson: jsonb('rows_json').$type<Array<Record<string, string | number>>>().notNull().default([]),
    locked: boolean('locked').notNull().default(false),
    lockedByUid: text('locked_by_uid').notNull().default(''),
    lockedByName: text('locked_by_name').notNull().default(''),
    lockedAt: text('locked_at').notNull().default(''),
    version: integer('version').notNull().default(1),
    versionHistory: jsonb('version_history').$type<SpreadsheetVersionEntry[]>().notNull().default([]),
    createdByUid: text('created_by_uid').notNull(),
    createdByName: text('created_by_name').notNull().default(''),
    updatedByUid: text('updated_by_uid').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('spreadsheets_commission_idx').on(table.commissionId, table.updatedAt)]
);

// Contadores atómicos anuales para consecutivos de oficios (OF-YYYY-NNN)
export const letterCounters = pgTable('letter_counters', {
  year: integer('year').primaryKey(),
  lastSeq: integer('last_seq').notNull().default(0),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Registro histórico oficial de oficios emitidos, enviados y radicados
export const issuedLetters = pgTable(
  'issued_letters',
  {
    id: text('id').primaryKey(),
    consecutive: text('consecutive').notNull().unique(),
    year: integer('year').notNull(),
    templateId: text('template_id').notNull().default(''),
    templateTitle: text('template_title').notNull().default(''),
    subject: text('subject').notNull(),
    category: text('category').notNull().default('Oficio'),
    recipientName: text('recipient_name').notNull().default(''),
    recipientRole: text('recipient_role').notNull().default(''),
    recipientEntity: text('recipient_entity').notNull().default(''),
    recipientEmail: text('recipient_email').notNull().default(''),
    commissionId: text('commission_id').notNull().default(''),
    linkedEntityType: text('linked_entity_type').notNull().default(''),
    linkedEntityId: text('linked_entity_id').notNull().default(''),
    senderUid: text('sender_uid').notNull(),
    senderName: text('sender_name').notNull().default(''),
    senderRole: text('sender_role').notNull().default(''),
    bodyRendered: text('body_rendered').notNull(),
    variablesUsed: jsonb('variables_used').$type<Record<string, string>>().notNull().default({}),
    status: text('status').notNull().default('emitido'),
    documentId: text('document_id').notNull().default(''),
    sentAt: text('sent_at').notNull().default(''),
    sentByEmail: text('sent_by_email').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('issued_letters_year_idx').on(table.year, table.createdAt)]
);

export const agendaEvents = pgTable(
  'agenda_events',
  {
    id: text('id').primaryKey(),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    eventType: text('event_type').notNull().default('actividad'),
    dateIso: text('date_iso').notNull(),
    startTime: text('start_time').notNull().default('09:00'),
    endTime: text('end_time').notNull().default('11:00'),
    location: text('location').notNull().default(''),
    commissionId: text('commission_id').notNull().default(''),
    linkedSessionId: text('linked_session_id').notNull().default(''),
    linkedActaId: text('linked_acta_id').notNull().default(''),
    reminderMinutes: integer('reminder_minutes').notNull().default(60),
    colorHex: text('color_hex').notNull().default('#047857'),
    createdByUid: text('created_by_uid').notNull(),
    createdByName: text('created_by_name').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('agenda_events_date_idx').on(table.dateIso, table.commissionId)]
);

export const agendaRsvps = pgTable(
  'agenda_rsvps',
  {
    id: text('id').primaryKey(),
    eventId: text('event_id').notNull(),
    userUid: text('user_uid').notNull(),
    userName: text('user_name').notNull(),
    roleLabel: text('role_label').notNull().default('Consejero'),
    status: text('status').notNull().default('asistire'),
    note: text('note').notNull().default(''),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('agenda_rsvps_event_user_uidx').on(table.eventId, table.userUid),
    index('agenda_rsvps_event_idx').on(table.eventId),
  ]
);

export const actaViews = pgTable(
  'acta_views',
  {
    id: text('id').primaryKey(),
    actaId: text('acta_id').notNull(),
    viewerKey: text('viewer_key').notNull(),
    actorType: text('actor_type').notNull().default('anonymous'),
    dayKey: text('day_key').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('acta_views_unique_day_uidx').on(table.actaId, table.viewerKey, table.dayKey),
    index('acta_views_acta_day_idx').on(table.actaId, table.dayKey),
  ]
);

export const actaHearts = pgTable(
  'acta_hearts',
  {
    id: text('id').primaryKey(),
    actaId: text('acta_id').notNull(),
    voterKey: text('voter_key').notNull(),
    actorType: text('actor_type').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('acta_hearts_unique_uidx').on(table.actaId, table.voterKey),
    index('acta_hearts_acta_idx').on(table.actaId),
  ]
);

export const actaComments = pgTable(
  'acta_comments',
  {
    id: text('id').primaryKey(),
    actaId: text('acta_id').notNull(),
    parentId: text('parent_id').notNull().default(''),
    authorType: text('author_type').notNull(),
    authorUid: text('author_uid').notNull(),
    authorName: text('author_name').notNull(),
    authorRoleBadge: text('author_role_badge').notNull(),
    body: text('body').notNull(),
    status: text('status').notNull().default('visible'),
    editedAt: text('edited_at').notNull().default(''),
    reportsCount: integer('reports_count').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('acta_comments_acta_status_idx').on(table.actaId, table.status, table.createdAt)]
);

export const actaCommentReports = pgTable(
  'acta_comment_reports',
  {
    id: text('id').primaryKey(),
    commentId: text('comment_id').notNull(),
    actaId: text('acta_id').notNull(),
    reporterType: text('reporter_type').notNull(),
    reporterUid: text('reporter_uid').notNull(),
    reporterName: text('reporter_name').notNull(),
    reason: text('reason').notNull(),
    status: text('status').notNull().default('pendiente'),
    reviewedByUid: text('reviewed_by_uid').notNull().default(''),
    reviewedByName: text('reviewed_by_name').notNull().default(''),
    reviewedAt: text('reviewed_at').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('acta_comment_reports_unique_uidx').on(table.commentId, table.reporterType, table.reporterUid),
    index('acta_comment_reports_status_idx').on(table.status, table.createdAt),
  ]
);

// v1.8.0 · Presupuesto Participativo Simulado
export const participatoryBudgetVotes = pgTable(
  'participatory_budget_votes',
  {
    id: text('id').primaryKey(),
    deporte: integer('deporte').notNull().default(0),
    cultura: integer('cultura').notNull().default(0),
    empleo: integer('empleo').notNull().default(0),
    ambiente: integer('ambiente').notNull().default(0),
    educacion: integer('educacion').notNull().default(0),
    saludMental: integer('salud_mental').notNull().default(0),
    neighborhood: text('neighborhood').notNull().default(''),
    ageGroup: text('age_group').notNull().default(''),
    voterKey: text('voter_key').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('participatory_budget_created_idx').on(table.createdAt)]
);

// v1.8.0 · Reportes e Iniciativas por Barrios y Veredas de Flandes
export const territoryReports = pgTable(
  'territory_reports',
  {
    id: text('id').primaryKey(),
    sectorId: text('sector_id').notNull(),
    sectorName: text('sector_name').notNull(),
    category: text('category').notNull(),
    title: text('title').notNull(),
    description: text('description').notNull(),
    authorName: text('author_name').notNull().default('Joven de Flandes'),
    status: text('status').notNull().default('recibido'),
    responseNote: text('response_note').notNull().default(''),
    supportsCount: integer('supports_count').notNull().default(1),
    supporterKeys: jsonb('supporter_keys').$type<string[]>().notNull().default([]),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('territory_reports_sector_idx').on(table.sectorId, table.status)]
);

// v1.8.0 · Directorio de Colectivos y Organizaciones Juveniles
export const youthCollectives = pgTable(
  'youth_collectives',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    category: text('category').notNull(),
    neighborhood: text('neighborhood').notNull(),
    description: text('description').notNull(),
    memberCount: integer('member_count').notNull().default(5),
    contactChannel: text('contact_channel').notNull().default(''),
    leaderName: text('leader_name').notNull(),
    status: text('status').notNull().default('pendiente'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('youth_collectives_status_idx').on(table.status, table.category)]
);

// v1.8.0 · Cartelera de Oportunidades Juveniles
export const youthOpportunities = pgTable(
  'youth_opportunities',
  {
    id: text('id').primaryKey(),
    title: text('title').notNull(),
    organization: text('organization').notNull(),
    category: text('category').notNull(),
    ageRange: text('age_range').notNull().default('14 a 28 años'),
    deadlineIso: text('deadline_iso').notNull(),
    location: text('location').notNull().default('Flandes, Tolima'),
    description: text('description').notNull(),
    requirements: text('requirements').notNull().default(''),
    applyUrl: text('apply_url').notNull().default(''),
    active: boolean('active').notNull().default(true),
    createdByUid: text('created_by_uid').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('youth_opportunities_active_idx').on(table.active, table.deadlineIso)]
);

// v1.8.0 · Voluntariado y Certificación de Horas de Servicio Social
export const volunteerRecords = pgTable(
  'volunteer_records',
  {
    id: text('id').primaryKey(),
    verificationCode: text('verification_code').notNull().unique(),
    youthName: text('youth_name').notNull(),
    neighborhood: text('neighborhood').notNull(),
    schoolOrEntity: text('school_or_entity').notNull().default(''),
    activityArea: text('activity_area').notNull(),
    hoursCompleted: integer('hours_completed').notNull().default(0),
    status: text('status').notNull().default('pendiente'),
    notes: text('notes').notNull().default(''),
    certifiedByName: text('certified_by_name').notNull().default(''),
    certifiedAt: text('certified_at').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('volunteer_records_code_idx').on(table.verificationCode, table.status)]
);



