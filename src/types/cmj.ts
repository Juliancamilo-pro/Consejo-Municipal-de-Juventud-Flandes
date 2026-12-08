export type RoleLabel =
  | 'Presidente'
  | 'Vicepresidente'
  | 'Secretario'
  | 'Consejero Departamental'
  | 'Consejero'
  | 'Administrador técnico';

export type ElectiveRoleLabel = RoleLabel | 'Coordinador de Comisión';

// Nivel técnico interno de permisos — nunca visible en la interfaz
export type AccessTier =
  | 'tier_1_pres'
  | 'tier_2_vp'
  | 'tier_3_sec'
  | 'tier_5_dept'
  | 'tier_4_member'
  | 'tier_admin_tech';

export type BuiltinFestiveThemeId =
  | 'default'
  | 'san_pedro'
  | 'festival_folclorico'
  | 'aniversario_flandes'
  | 'rio_naturaleza'
  | 'semana_juventud'
  | 'dia_campesino'
  | 'independencia'
  | 'afrocolombianidad'
  | 'diversidad_etnica'
  | 'dia_mujer'
  | 'dia_idioma'
  | 'dia_trabajo'
  | 'dia_madre'
  | 'dia_familia'
  | 'dia_maestro'
  | 'dia_padre'
  | 'semana_santa'
  | 'amor_amistad'
  | 'halloween'
  | 'navidad'
  | 'fin_anio'
  | 'elecciones'
  | 'seleccion_colombia'
  | 'luto_nacional';

export type FestiveThemeId = BuiltinFestiveThemeId | (string & {});

export type ThemeMode = 'manual' | 'auto' | 'programado';
export type ThemeCategory = 'institucional' | 'flandes_tolima' | 'colombia' | 'especial' | 'personalizado';
export type ThemePatternId =
  | 'none'
  | 'tolima_folk'
  | 'waves'
  | 'stars'
  | 'confetti'
  | 'petals'
  | 'tricolor'
  | 'candles'
  | 'leaves'
  | 'ballot'
  | 'ribbon_black';

export type ThemeAmbientEffect =
  | 'none'
  | 'confetti'
  | 'papel_picado'
  | 'petals'
  | 'leaves'
  | 'bubbles'
  | 'butterflies'
  | 'snow'
  | 'sparkles'
  | 'candles';

export type ThemeSoundPreset = 'none' | 'chime' | 'drum' | 'sparkle';

export interface ThemePaletteTokens {
  bg: string;
  surface: string;
  surfaceMuted: string;
  border: string;
  text: string;
  textMuted: string;
  accent: string;
  accentStrong: string;
  accentContrast: string;
  secondary: string;
  heroBg: string;
  bannerBg: string;
  bannerText: string;
  themeColor: string;
}

export interface ThemeScheduleEntry {
  id: string;
  themeId: FestiveThemeId;
  customThemeId?: string;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  priority: number;
  enabled: boolean;
  bannerOverride?: string;
  greetingOverride?: string;
  createdByUid?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CustomFestiveTheme {
  id: string;
  name: string;
  subtitle: string;
  greeting: string;
  ribbonText: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  bannerImageUrl?: string;
  patternId: ThemePatternId;
  ambientEffect: ThemeAmbientEffect;
  createdByUid?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ResolvedThemeInfo {
  themeId: FestiveThemeId;
  name: string;
  subtitle: string;
  greeting: string;
  ribbonText: string;
  category: ThemeCategory;
  source: 'manual' | 'programado' | 'auto' | 'default';
  patternId: ThemePatternId;
  ambientEffect: ThemeAmbientEffect;
  soundPreset: ThemeSoundPreset;
  emoji: string;
  accentGradient: string;
  bannerBg: string;
  bannerImageUrl?: string;
  eventDate?: string;
  eventName?: string;
  daysUntilEvent?: number | null;
  isCustom?: boolean;
  customTheme?: CustomFestiveTheme | null;
}

export type UpdateUrgency = 'normal' | 'recommended' | 'critical';

export interface ChangelogRelease {
  version: string;
  date: string;
  urgency: UpdateUrgency;
  title: string;
  highlights: string[];
}

export interface AppVersionInfo {
  version: string;
  buildId: string;
  releaseDate: string;
  minSupportedVersion?: string;
  urgency: UpdateUrgency;
  criticalMessage?: string;
  changelog: ChangelogRelease[];
}

export type AttendanceStatus = 'presente' | 'tarde' | 'excusa' | 'ausente';
export type VoteMode = 'nominal' | 'secreto' | 'mano_alzada';
export type MajorityType = 'simple' | 'absoluta' | 'dos_tercios' | 'unanimidad';
export type ActaStatus = 'borrador' | 'revision' | 'aprobada' | 'firmada' | 'archivada';
export type TaskStatus = 'pendiente' | 'en_curso' | 'hecha';
export type AffiliationType = '' | 'partido' | 'fundacion' | 'independiente';

export interface PublicCouncilor {
  id: string;
  uid: string;
  fullName: string;
  roleLabel: RoleLabel;
  commissionId: string;
  commissionName: string;
  affiliationType?: AffiliationType;
  affiliationName?: string;
  email?: string;
  phone?: string;
  bio?: string;
  photoUrl?: string;
  photoThumbUrl?: string;
  photoMediumUrl?: string;
  storagePath?: string;
  instagram?: string;
  facebook?: string;
  active: boolean;
  verificado?: boolean;
  verificadoAt?: string;
  cargoDeclarado?: string;
  coordDeclaradaPendiente?: boolean;
  coordDeclaradaComisionId?: string;
  documentNumber?: string;
  neighborhood?: string;
  birthDate?: string;
  displayOrder?: number;
  suspensionReason?: string;
  updatedAt?: unknown;
}

export interface CouncilorPrivate {
  uid: string;
  email: string;
  phone?: string;
  accessTier: AccessTier;
  roleLabel: RoleLabel;
  commissionId: string;
  active?: boolean;
  suspensionReason?: string;
  verificado?: boolean;
  verificadoAt?: string;
  cargoDeclarado?: string;
  coordDeclaradaPendiente?: boolean;
  coordDeclaradaComisionId?: string;
  documentNumber?: string;
  neighborhood?: string;
  birthDate?: string;
  mustChangePassword: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AllowedAccount {
  id: string; // emailHash
  active: boolean;
  accessTier: AccessTier;
  roleLabel: RoleLabel;
  commissionId: string;
  affiliationType?: AffiliationType;
  affiliationName?: string;
  accountProvisioned: boolean;
  mustChangePassword: boolean;
  updatedAt?: unknown;
}

export interface Commission {
  id: string;
  number: number;
  name: string;
  iconName?: string;
  accentColor?: string;
  coverUrl?: string;
  storagePath?: string;
  description: string;
  objective?: string;
  goals?: CommissionGoal[];
  coordinatorName: string;
  coordinatorUid?: string;
  workPlanSummary?: string;
  updatedAt?: unknown;
}

export interface CommissionGoal {
  id: string;
  title: string;
  description?: string;
  status: 'pendiente' | 'en_curso' | 'completada';
  progress: number;
  dueDate?: string;
}

export interface CommissionTask {
  id: string;
  commissionId: string;
  title: string;
  status: TaskStatus;
  assignedName?: string;
  dueDate?: string;
  createdByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface NewsEvent {
  id: string;
  title: string;
  type: 'noticia' | 'evento';
  summary: string;
  content: string;
  coverUrl?: string;
  storagePath?: string;
  commissionId: string;
  eventDate?: string;
  publishAt?: string;
  location?: string;
  authorUid: string;
  authorName: string;
  status: 'borrador' | 'revision' | 'pendiente' | 'publicado';
  themeTags?: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface GalleryAlbum {
  id: string;
  title: string;
  description?: string;
  commissionId: string;
  eventDate?: string;
  coverUrl?: string;
  authorUid: string;
  status: 'publicado' | 'archivado';
  sortOrder?: number;
  themeTags?: string[];
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface GalleryItem {
  id: string;
  title: string;
  description?: string;
  altText?: string;
  mediaType: 'image' | 'video';
  videoSource?: 'upload' | 'youtube' | 'vimeo';
  url: string;
  thumbnailUrl?: string;
  storagePath?: string;
  thumbnailStoragePath?: string;
  commissionId: string;
  albumId?: string;
  sortOrder?: number;
  eventDate?: string;
  mimeType?: string;
  authorUid: string;
  authorName: string;
  status: 'publicado' | 'archivado';
  themeTags?: string[];
  createdAt?: unknown;
}

export interface DocumentVersionEntry {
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
}

export type DocumentStatus = 'activo' | 'archivado' | 'papelera';
export type DocumentAccessScope =
  | 'publico'
  | 'todos_consejeros'
  | 'comision'
  | 'directiva'
  | 'privado';
export type DocumentLinkedEntityType =
  | ''
  | 'session'
  | 'acta'
  | 'vote'
  | 'commitment'
  | 'work_plan'
  | 'idea'
  | 'letter'
  | 'commission';

export interface PortalDocument {
  id: string;
  title: string;
  description?: string;
  folder?: string;
  category: string;
  tags?: string[];
  version: string;
  versionHistory?: DocumentVersionEntry[];
  fileUrl: string;
  storagePath?: string;
  fileName: string;
  mimeType: string;
  fileSize?: number;
  visibility: 'publico' | 'privado';
  status?: DocumentStatus;
  deletedAt?: string;
  deletedByUid?: string;
  retentionDays?: number;
  accessScope?: DocumentAccessScope;
  allowedCommissionIds?: string[];
  linkedEntityType?: DocumentLinkedEntityType;
  linkedEntityId?: string;
  checksum?: string;
  searchText?: string;
  downloadCount?: number;
  viewCount?: number;
  commissionId?: string;
  uploadedByUid: string;
  uploadedByName: string;
  approvedByPresidente: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DocumentShareLink {
  id: string;
  documentId: string;
  token: string;
  expiresAt: string;
  allowDownload: boolean;
  maxViews: number;
  viewCount: number;
  createdByUid: string;
  createdByName: string;
  revokedAt?: string;
  createdAt?: unknown;
}

export interface DocumentAccessLogEntry {
  id: string;
  documentId: string;
  actorUid: string;
  actorName: string;
  action: 'vista' | 'descarga' | 'enlace_publico' | 'restauracion' | string;
  shareToken?: string;
  createdAt?: unknown;
}

export type SpreadsheetColumnType =
  | 'text'
  | 'number'
  | 'currency'
  | 'percent'
  | 'date'
  | 'select'
  | 'formula';

export interface SpreadsheetColumn {
  key: string;
  label: string;
  type: SpreadsheetColumnType;
  width?: number;
  options?: string[];
  formula?: string;
}

export interface SpreadsheetVersionEntry {
  version: number;
  savedAt: string;
  savedByUid: string;
  savedByName: string;
  note?: string;
  columns: SpreadsheetColumn[];
  rows: Array<Record<string, string | number>>;
}

export interface SpreadsheetDoc {
  id: string;
  title: string;
  description?: string;
  category: string;
  sourceType: 'manual' | 'asistencia' | 'votaciones' | 'compromisos' | 'directorio' | 'plan_trabajo' | 'encuestas' | 'ideas' | 'importada';
  commissionId?: string;
  columnsJson: SpreadsheetColumn[];
  rowsJson: Array<Record<string, string | number>>;
  locked: boolean;
  lockedByUid?: string;
  lockedByName?: string;
  lockedAt?: string;
  version: number;
  versionHistory?: SpreadsheetVersionEntry[];
  createdByUid: string;
  createdByName: string;
  updatedByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RegistrationPolicyPublic {
  requireInviteCode: boolean;
  hasExpired: boolean;
  maxUsesReached: boolean;
  remainingUses: number | null;
}

export interface RegistrationPolicyAdmin extends RegistrationPolicyPublic {
  inviteExpiresAt: string;
  inviteMaxUses: number;
  inviteUsedCount: number;
  updatedAt?: string;
}

export type SurveyAudienceType = 'publico' | 'todos_consejeros' | 'comision' | 'mesa';
export type SurveyQuestionType = 'single_choice' | 'multiple_choice' | 'text' | 'rating';

export interface SurveyQuestion {
  id: string;
  prompt: string;
  type: SurveyQuestionType;
  required: boolean;
  options?: string[];
}

export interface CallOrSurvey {
  id: string;
  title: string;
  kind: 'convocatoria' | 'encuesta';
  description: string;
  deadline: string;
  status: 'abierta' | 'cerrada';
  options?: string[];
  questions?: SurveyQuestion[];
  anonymous?: boolean;
  audienceType?: SurveyAudienceType;
  audienceTargetId?: string;
  lastRemindedAt?: string;
  responseCount: number;
  createdByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SurveyResponse {
  id: string;
  surveyId: string;
  selectedOption: string;
  answers?: Record<string, string | string[] | number>;
  respondentUid?: string;
  respondentName: string;
  respondentEmail?: string;
  comment?: string;
  createdAt?: unknown;
}

export type AnnouncementPriority = 'normal' | 'importante' | 'urgente';
export type AnnouncementAudienceType = 'todos' | 'comision' | 'mesa';

export interface PortalAttachment {
  id: string;
  name: string;
  url: string;
  mimeType?: string;
  size?: number;
}

export interface InternalAnnouncement {
  id: string;
  title: string;
  body: string;
  priority: AnnouncementPriority;
  audienceType: AnnouncementAudienceType;
  audienceTargetId?: string;
  attachments: PortalAttachment[];
  readByUids: string[];
  sentToChatRoomId?: string;
  authorUid: string;
  authorName: string;
  authorRoleLabel: RoleLabel;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ContactMessage {
  id: string;
  senderName: string;
  senderEmail: string;
  subject: string;
  message: string;
  category?: string;
  status: 'nuevo' | 'en_proceso' | 'respondido';
  createdAt?: unknown;
}

export type AttendanceChannel = 'manual' | 'qr' | 'excuse' | 'legacy';
export type SessionExcuseStatus = 'pendiente' | 'aprobada' | 'rechazada';

export interface SessionExcuse {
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

export interface AttendanceRecord {
  id: string;
  sessionId: string;
  uid: string;
  status: AttendanceStatus;
  channel: AttendanceChannel;
  checkInAt: string;
  recordedByUid: string;
  recordedByName: string;
  reason?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AttendanceHistoryEntry {
  id: string;
  sessionId: string;
  uid: string;
  previousStatus?: AttendanceStatus | '' | string;
  newStatus: AttendanceStatus;
  channel: AttendanceChannel;
  actorUid: string;
  actorName: string;
  reason?: string;
  createdAt: string;
}

export interface CouncilSession {
  id: string;
  title: string;
  sessionType: string;
  dateIso: string;
  timeRange?: string;
  location: string;
  commissionId?: string;
  agenda?: string;
  status: 'programada' | 'en_curso' | 'finalizada';
  startedAt?: string;
  lateAfterMinutes?: number;
  actaUrl?: string;
  linkedActaId?: string;
  attendance?: Record<string, AttendanceStatus>;
  excuses?: Record<string, SessionExcuse>;
  checkInCode?: string;
  checkInExpiresAt?: string;
  qrRotatedAt?: string;
  quorumRequired?: number;
  createdByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type VoteKind = 'general' | 'eleccion_cargo' | 'eleccion_mesa_directiva';
export type VoteScope = 'plenaria' | 'comision' | 'eleccion_cargo' | 'mesa_directiva';
export type VoteStatus = 'programada' | 'abierta' | 'en_escrutinio' | 'cerrada' | 'empate' | 'sin_resultado';
export type VotePublicVisibility = 'oculto' | 'publicado' | 'programado';
export type BoardPositionRole = 'Presidente' | 'Vicepresidente' | 'Secretario';

export const BOARD_ELECTION_ROLES: BoardPositionRole[] = [
  'Presidente',
  'Vicepresidente',
  'Secretario',
];

export interface VoteCandidate {
  uid: string;
  fullName: string;
  proposal?: string;
  commissionName?: string;
}

export interface VoteReceiptSummary {
  receiptCode: string;
  castAt: string;
}

export interface BoardElectionPosition {
  role: BoardPositionRole;
  candidates: VoteCandidate[];
  winnerUid?: string;
  winnerName?: string;
  tiedCandidateUids?: string[];
  status?: VoteStatus;
  resultSummary?: string;
}

export interface VoteAttachment {
  id: string;
  name: string;
  url: string;
  mimeType?: string;
  size?: number;
}

export interface VoteAuditEntry {
  at: string;
  actorUid?: string;
  actorName: string;
  action: string;
  details?: string;
}

export interface CouncilVote {
  id: string;
  title: string;
  description: string;
  kind?: VoteKind;
  voteScope?: VoteScope;
  targetRole?: ElectiveRoleLabel | '';
  targetCommissionId?: string;
  candidates?: VoteCandidate[];
  boardPositions?: BoardElectionPosition[];
  boardTallies?: Partial<Record<BoardPositionRole, Record<string, number>>>;
  boardNominalBallots?: Record<string, Partial<Record<BoardPositionRole, string>>>;
  allowSelfVote?: boolean;
  allowMultiRoleCandidate?: boolean;
  winnerUid?: string;
  winnerName?: string;
  tiedCandidateUids?: string[];
  parentVoteId?: string;
  commissionId?: string;
  sessionId?: string;
  voteMode?: VoteMode;
  majorityType?: MajorityType;
  eligibleRoles?: RoleLabel[];
  attachments?: VoteAttachment[];
  options: string[];
  tallies?: Record<string, number>;
  nominalBallots?: Record<string, string>;
  voterUids: string[];
  quorumRequired?: number;
  opensAt?: string;
  closesAt?: string;
  status: VoteStatus;
  resultSummary?: string;
  deadline?: string;
  scrutinyCompletedAt?: string;
  termStartDate?: string;
  termEndDate?: string;
  myReceipt?: VoteReceiptSummary;
  publicVisibility?: VotePublicVisibility;
  publicPublishAt?: string;
  publicPublishedAt?: string;
  publicScheduledByName?: string;
  auditHistory?: VoteAuditEntry[];
  createdByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PublicVoteSummary {
  id: string;
  title: string;
  description: string;
  kind?: VoteKind;
  voteScope?: VoteScope;
  commissionId?: string;
  commissionName?: string;
  voteMode: VoteMode;
  majorityType: MajorityType;
  options: string[];
  quorumRequired: number;
  status: VoteStatus;
  publicVisibility: VotePublicVisibility;
  publicPublishAt?: string;
  publicPublishedAt?: string;
  isScheduledFuture: boolean;
  totalVotesCast: number;
  tallies?: Record<string, number>;
  nominalBallots?: Record<string, string>;
  boardPositions?: BoardElectionPosition[];
  boardTallies?: Partial<Record<BoardPositionRole, Record<string, number>>>;
  boardNominalBallots?: Record<string, Partial<Record<BoardPositionRole, string>>>;
  resultSummary?: string;
  winnerName?: string;
  scrutinyCompletedAt?: string;
  termStartDate?: string;
  termEndDate?: string;
  createdAt?: unknown;
  closesAt?: string;
}

export type RoleTermStatus = 'vigente' | 'programado' | 'finalizado' | 'cancelado';

export interface RoleTerm {
  id: string;
  councilorUid: string;
  councilorName: string;
  roleLabel: ElectiveRoleLabel;
  commissionId?: string;
  status: RoleTermStatus;
  startDate: string;
  endDate: string;
  electedByVoteId?: string;
  previousTermId?: string;
  handoverNotes?: string;
  reprogramReason?: string;
  cancelReason?: string;
  overdueNotifiedAt?: string;
  createdByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RoleTermHistoryItem {
  id: string;
  roleLabel: ElectiveRoleLabel;
  commissionId?: string;
  commissionName?: string;
  status: RoleTermStatus;
  startDate: string;
  endDate: string;
  periodLabel: string;
  electedByVoteId?: string;
}

export type ActaTemplateType =
  | 'plenaria_ordinaria'
  | 'extraordinaria'
  | 'comision'
  | 'mesa_directiva'
  | 'correccion';

export type ActaPublicVisibility = 'oculto' | 'publicado' | 'programado';

export type ActaSectionKey =
  | 'general'
  | 'quorum'
  | 'agenda'
  | 'development'
  | 'propositions'
  | 'commitmentsSummary'
  | 'closingNotes';

export type ActaSignatureStatus = 'firmado' | 'pendiente' | 'rechazado';

export interface ActaSignature {
  uid: string;
  name: string;
  roleLabel: RoleLabel | string;
  signedAt: string;
  hash: string;
  status?: 'firmado' | 'rechazado';
  observation?: string;
}

export type ActaAgendaItemStatus = 'pendiente' | 'en_discusion' | 'aprobado' | 'aplazado';

export interface ActaAgendaItem {
  id: string;
  order: number;
  topic: string;
  responsible: string;
  durationMinutes: number;
  status: ActaAgendaItemStatus;
}

export type ActaInterventionType = 'intervencion' | 'mocion' | 'replica' | 'decision' | 'receso';

export interface ActaIntervention {
  id: string;
  timestamp: string;
  speakerUid?: string;
  speakerName: string;
  speakerRole?: string;
  type: ActaInterventionType;
  agendaItemId?: string;
  agendaLabel?: string;
  content: string;
}

export type ActaPropositionStatus = 'aprobada' | 'negada' | 'aplazada' | 'retirada';

export interface ActaPropositionItem {
  id: string;
  number: string;
  authorUid?: string;
  authorName: string;
  text: string;
  status: ActaPropositionStatus;
  linkedVoteId?: string;
  majorityType?: MajorityType;
  notes?: string;
}

export type ActaAttendanceDetailStatus =
  | 'presente'
  | 'tarde'
  | 'excusa'
  | 'ausente'
  | 'salio_antes';

export interface ActaAttendanceNote {
  status?: ActaAttendanceDetailStatus;
  arrivalTime?: string;
  departureTime?: string;
  note?: string;
}

export interface ActaClosingChecklist {
  quorumVerified: boolean;
  agendaApproved: boolean;
  votesLinkedOrConfirmed: boolean;
  commitmentsAssigned: boolean;
}

export interface ActaManualAttendee {
  id: string;
  fullName: string;
  roleLabel: string;
  entity?: string;
  countsForQuorum?: boolean;
  status: ActaAttendanceDetailStatus;
  arrivalTime?: string;
  departureTime?: string;
  note?: string;
}

export interface ActaOriginalFormatBackup {
  adaptedAt: string;
  adaptedByName?: string;
  title?: string;
  agenda: string;
  development: string;
  propositions: string;
  commitmentsSummary: string;
  closingNotes: string;
}

export interface ActaStructuredData {
  agendaItems?: ActaAgendaItem[];
  agendaApproved?: boolean;
  agendaApprovalVoteText?: string;
  agendaVoteNote?: string;
  interventions?: ActaIntervention[];
  propositionsList?: ActaPropositionItem[];
  attendanceNotes?: Record<string, ActaAttendanceNote>;
  manualAttendees?: ActaManualAttendee[];
  excludedCouncilorUids?: string[];
  linkedCommitmentIds?: string[];
  closingTime?: string;
  nextSessionDate?: string;
  nextSessionLocation?: string;
  closingChecklist?: Partial<ActaClosingChecklist>;
  noVotesConfirmed?: boolean;
  publishedFormatMode?: 'oficial' | 'original';
  originalFormatBackup?: ActaOriginalFormatBackup;
  lastSavedAt?: string;
}

export interface ActaComment {
  id: string;
  authorUid: string;
  authorName: string;
  authorRoleLabel: RoleLabel;
  body: string;
  section?: ActaSectionKey;
  mentions?: Array<{ uid: string; name: string }>;
  createdAt: string;
}

export interface ActaHistoryEntry {
  at: string;
  actorUid?: string;
  actorName: string;
  action: string;
  changedFields?: string[];
  snapshot?: Record<string, string | number>;
}

export interface PortalActa {
  id: string;
  consecutive: string;
  year: number;
  title: string;
  templateType?: ActaTemplateType;
  sessionId?: string;
  commissionId?: string;
  location: string;
  meetingDate: string;
  timeRange?: string;
  quorumCount: number;
  quorumRequired: number;
  agenda: string;
  development: string;
  propositions: string;
  commitmentsSummary: string;
  closingNotes?: string;
  structuredData?: ActaStructuredData;
  linkedVoteIds: string[];
  status: ActaStatus;
  parentActaId?: string;
  isCorrection?: boolean;
  correctionReason?: string;
  publicVisibility?: ActaPublicVisibility;
  publicPublishAt?: string;
  publicPublishedAt?: string;
  redactSensitive?: boolean;
  allowComments?: boolean;
  scannedPdfUrl?: string;
  scannedPdfName?: string;
  aiGeneratedSections?: string[];
  requiredSignatoryRoles?: RoleLabel[];
  authorUid: string;
  authorName: string;
  signatures: ActaSignature[];
  comments: ActaComment[];
  history: ActaHistoryEntry[];
  verificationHash?: string;
  deletedAt?: string;
  deletedByUid?: string;
  deletedByName?: string;
  deleteReason?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type CommitmentOrigin = 'plenaria' | 'comision' | 'mesa_directiva';
export type CommitmentStatus = 'pendiente' | 'en_progreso' | 'cumplido';

export interface Commitment {
  id: string;
  title: string;
  description?: string;
  origin?: CommitmentOrigin;
  notes?: string;
  responsibleUid: string;
  responsibleName: string;
  commissionId: string;
  dueDate?: string;
  status: CommitmentStatus;
  progress: number;
  createdByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type IdeaStatus =
  | 'nueva'
  | 'en_revision'
  | 'aprobada'
  | 'en_ejecucion'
  | 'completada'
  | 'descartada';

export interface IdeaComment {
  id: string;
  authorUid: string;
  authorName: string;
  authorRoleLabel: RoleLabel;
  body: string;
  createdAt: string;
}

export interface IdeaItem {
  id: string;
  title: string;
  description: string;
  category: string;
  commissionId?: string;
  authorUid: string;
  authorName: string;
  status: IdeaStatus;
  upvoterUids: string[];
  comments?: IdeaComment[];
  attachments?: PortalAttachment[];
  rejectionReason?: string;
  publicVisible?: boolean;
  linkedEntityType?: '' | 'work_plan' | 'vote' | 'agenda_proposal';
  linkedEntityId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PublicIdeaItem {
  id: string;
  title: string;
  description: string;
  category: string;
  commissionId?: string;
  authorName: string;
  status: IdeaStatus;
  upvotesCount: number;
  createdAt?: unknown;
}

export interface LetterheadConfig {
  orgTitle?: string;
  subtitle?: string;
  showEmblem?: boolean;
  showLawLine?: boolean;
}

export interface LetterTemplate {
  id: string;
  title: string;
  description?: string;
  category: string;
  headerText?: string;
  footerText?: string;
  stampText?: string;
  variables?: string[];
  letterheadConfig?: LetterheadConfig;
  signatureImageUrl?: string;
  isSystemDefault?: boolean;
  bodyTemplate: string;
  signatoryRole: string;
  updatedByUid: string;
  updatedAt?: unknown;
}

export type IssuedLetterStatus = 'borrador' | 'emitido' | 'enviado' | 'respondido' | 'anulado';

export interface IssuedLetter {
  id: string;
  consecutive: string;
  year: number;
  templateId?: string;
  templateTitle?: string;
  subject: string;
  category: string;
  recipientName: string;
  recipientRole?: string;
  recipientEntity?: string;
  recipientEmail?: string;
  commissionId?: string;
  linkedEntityType?: string;
  linkedEntityId?: string;
  senderUid: string;
  senderName: string;
  senderRole: string;
  bodyRendered: string;
  variablesUsed?: Record<string, string>;
  status: IssuedLetterStatus;
  documentId?: string;
  sentAt?: string;
  sentByEmail?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LetterComposerPrefill {
  templateCategory?: string;
  templateId?: string;
  subject?: string;
  recipientName?: string;
  recipientRole?: string;
  recipientEntity?: string;
  recipientEmail?: string;
  commissionId?: string;
  linkedEntityType?: string;
  linkedEntityId?: string;
  bodyOverride?: string;
  variables?: Record<string, string>;
}

export interface DocumentsFilterPrefill {
  folder?: string;
  search?: string;
  linkedEntityType?: DocumentLinkedEntityType;
  linkedEntityId?: string;
  openUpload?: boolean;
}

export type WorkPlanPriority = 'baja' | 'media' | 'alta';

export interface WorkPlanSubtask {
  id: string;
  title: string;
  done: boolean;
}

export interface WorkPlanComment {
  id: string;
  authorUid: string;
  authorName: string;
  body: string;
  createdAt: string;
}

export interface WorkPlanItem {
  id: string;
  title: string;
  description?: string;
  axis: string;
  commissionId: string;
  quarter: string;
  status: 'planeado' | 'ejecucion' | 'completado';
  priority?: WorkPlanPriority;
  progress: number;
  evidenceCount?: number;
  assigneeUid?: string;
  assigneeName?: string;
  dueDate?: string;
  subtasks?: WorkPlanSubtask[];
  comments?: WorkPlanComment[];
  linkedIdeaId?: string;
  linkedSessionId?: string;
  createdByUid?: string;
  updatedByUid: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export type CertificateType =
  | 'participacion'
  | 'asistencia'
  | 'mesa_directiva'
  | 'coordinacion'
  | 'gestion';

export interface CertificateMetrics {
  sessionsTotal: number;
  sessionsAttended: number;
  attendanceRate: number;
  tasksCompleted: number;
  votesCast: number;
}

export interface CertificateRecord {
  id: string;
  verificationCode: string;
  recipientUid: string;
  recipientName: string;
  recipientRole: RoleLabel;
  commissionId?: string;
  commissionName?: string;
  periodLabel: string;
  certType: CertificateType;
  title: string;
  summary: string;
  metrics: CertificateMetrics;
  issuedByUid: string;
  issuedByName: string;
  revoked: boolean;
  revokeReason?: string;
  revokedAt?: string;
  issuedAt: string;
}

export interface CertificateEligibilityItem {
  uid: string;
  fullName: string;
  roleLabel: RoleLabel;
  commissionId: string;
  commissionName: string;
  verificado: boolean;
  metrics: CertificateMetrics;
  eligible: boolean;
  reasons: string[];
}

export type AuditSeverity = 'info' | 'warning' | 'critical';

export interface AuditDiffSnapshot {
  before?: Record<string, unknown>;
  after?: Record<string, unknown>;
  changedFields?: string[];
}

export interface AuditLog {
  id: string;
  actorUid: string;
  actorName: string;
  actorRoleLabel: RoleLabel;
  action: string;
  module: string;
  targetTitle: string;
  severity?: AuditSeverity;
  diffJson?: AuditDiffSnapshot | null;
  prevHash?: string;
  entryHash?: string;
  createdAt?: unknown;
}

export interface PortalSettings {
  id: string;
  heroTitle: string;
  heroSubtitle: string;
  heroImageUrl?: string;
  heroStoragePath?: string;
  customEmblemUrl?: string;
  customEmblemStoragePath?: string;
  aboutText?: string;
  missionText?: string;
  visionText?: string;
  contactEmail?: string;
  contactAddress?: string;
  activeTheme: FestiveThemeId;
  themeMode?: ThemeMode;
  showThemeCountdown?: boolean;
  resolvedTheme?: ResolvedThemeInfo | null;
  updatedAt?: unknown;
}

export type DashboardWidgetId =
  | 'role_panel'
  | 'agenda_upcoming'
  | 'commitments'
  | 'sessions'
  | 'notifications'
  | 'commissions_activity'
  | 'chat_unread'
  | 'citizen_cases'
  | 'recent_activity';

export interface DashboardPreferences {
  order: DashboardWidgetId[];
  hidden: DashboardWidgetId[];
  density: 'comodo' | 'compacto';
}

export type PublicSection =
  | 'inicio'
  | 'quienes_somos'
  | 'consejeros'
  | 'comisiones'
  | 'transparencia'
  | 'participacion'
  | 'mapa'
  | 'oportunidades'
  | 'noticias'
  | 'galeria'
  | 'documentos'
  | 'convocatorias'
  | 'calendario'
  | 'contacto';

export type PrivateModule =
  | 'resumen'
  | 'chat'
  | 'usuarios'
  | 'comisiones'
  | 'documentos'
  | 'sesiones'
  | 'actas'
  | 'votaciones'
  | 'planillas'
  | 'encuestas'
  | 'agenda'
  | 'buzon'
  | 'gestion_juvenil'
  | 'auditoria'
  | 'plantillas'
  | 'plan_trabajo'
  | 'guia'
  | 'portal_editor'
  | 'permisos'
  | 'departamental'
  | 'workspace';

export type PermissionKey =
  // Chat interno CMJ
  | 'chat.usar'
  | 'chat.moderar'
  // Usuarios y Mesa
  | 'usuarios.ver'
  | 'usuarios.crear'
  | 'usuarios.editar'
  | 'usuarios.desactivar'
  | 'usuarios.eliminar'
  | 'usuarios.asignar_presidencia'
  | 'usuarios.credenciales_rotar'
  | 'usuarios.purgar_ejemplos'
  // Comisiones
  | 'comision.ver_todas'
  | 'comision.coordinador_asignar'
  | 'comision.editar_todas'
  | 'comision.editar_propia'
  | 'comision.miembros_gestionar'
  | 'comision.tareas_gestionar'
  | 'comision.reportes_exportar'
  // Sesiones
  | 'sesiones.ver'
  | 'sesiones.crear'
  | 'sesiones.editar'
  | 'sesiones.asistencia_gestionar'
  | 'sesiones.autoregistro'
  | 'sesiones.eliminar'
  | 'sesiones.exportar'
  | 'sesiones.proponer_agenda'
  // Actas
  | 'actas.ver'
  | 'actas.crear'
  | 'actas.editar'
  | 'actas.comentar'
  | 'actas.firmar'
  | 'actas.aprobar'
  | 'actas.eliminar'
  | 'actas.exportar'
  | 'actas.moderar_comentarios'
  | 'agenda.gestionar'
  // Votaciones y Compromisos
  | 'votaciones.ver'
  | 'votaciones.crear'
  | 'votaciones.editar'
  | 'votaciones.cerrar'
  | 'votaciones.publicar'
  | 'votaciones.eliminar'
  | 'votaciones.votar'
  | 'compromisos.ver'
  | 'compromisos.crear'
  | 'compromisos.editar_todos'
  | 'compromisos.actualizar_propio'
  | 'compromisos.eliminar'
  | 'compromisos.exportar'
  // Documentos
  | 'documentos.ver'
  | 'documentos.subir'
  | 'documentos.editar'
  | 'documentos.aprobar'
  | 'documentos.eliminar'
  | 'documentos.exportar'
  // Planillas
  | 'planillas.ver'
  | 'planillas.importar'
  | 'planillas.exportar'
  // Portal, Noticias y Galería
  | 'portal.editar'
  | 'noticias.crear'
  | 'noticias.proponer'
  | 'noticias.publicar'
  | 'noticias.eliminar'
  | 'galeria.gestionar'
  | 'galeria.subir_propia'
  // Encuestas, Buzón e Ideas
  | 'encuestas.ver'
  | 'encuestas.crear'
  | 'encuestas.ver_respuestas'
  | 'encuestas.exportar'
  | 'buzon.ver'
  | 'buzon.responder'
  | 'ideas.crear'
  | 'ideas.votar'
  | 'ideas.moderar'
  // Plan de trabajo y Plantillas
  | 'plan_trabajo.ver'
  | 'plan_trabajo.crear'
  | 'plan_trabajo.editar'
  | 'plan_trabajo.eliminar'
  | 'plantillas.ver'
  | 'plantillas.gestionar'
  // Auditoría y Permisos Especiales
  | 'auditoria.ver'
  | 'auditoria.exportar'
  | 'permisos.solicitar'
  | 'permisos.aprobar_presidencia'
  | 'permisos.aprobar_vicepresidencia'
  | 'permisos.aprobar_secretaria'
  | 'permisos.delegar'
  | 'permisos.revocar'
  | 'permisos.exportar'
  // Gestión Departamental (Ley 1622 / Ley 1885)
  | 'departamental.ver'
  | 'departamental.propuestas_crear'
  | 'departamental.veeduria_gestionar'
  | 'departamental.informes_gestionar'
  | 'departamental.publicacion_aprobar';

export type PermissionRiskLevel = 'bajo' | 'medio' | 'alto';

export type PermissionDurationType = 'temporal' | 'permanente';

export type PermissionRequestStatus =
  | 'pendiente_presidente'
  | 'pendiente_vicepresidente'
  | 'pendiente_secretario'
  | 'aprobada'
  | 'rechazada'
  | 'cancelada';

export type ApprovalStepRole = 'Presidente' | 'Vicepresidente' | 'Secretario';

export type ApprovalStepStatus = 'pendiente' | 'aprobado' | 'rechazado' | 'omitido';

export interface PermissionRequest {
  id: string;
  requesterUid: string;
  requesterName: string;
  requesterEmail: string;
  requesterRoleLabel: RoleLabel;
  permissionKey: PermissionKey;
  permissionLabel: string;
  targetModule: string;
  targetCommissionId?: string;
  targetCommissionName?: string;
  reason: string;
  purpose: string;
  durationType: PermissionDurationType;
  expiresAt?: string;
  attachmentUrl?: string;
  attachmentName?: string;
  status: PermissionRequestStatus;
  currentStepOrder: number;
  rejectionReason?: string;
  decidedByName?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PermissionApprovalStep {
  id: string;
  requestId: string;
  stepOrder: number;
  approverRole: ApprovalStepRole;
  expectedApproverUid?: string;
  expectedApproverName?: string;
  delegatedFromUid?: string;
  delegatedReason?: string;
  status: ApprovalStepStatus;
  decidedByUid?: string;
  decidedByName?: string;
  comment?: string;
  reminderSentAt?: string;
  decidedAt?: string;
  createdAt?: unknown;
}

export interface GrantedPermission {
  id: string;
  requestId: string;
  userUid: string;
  userName: string;
  userEmail: string;
  permissionKey: PermissionKey;
  permissionLabel: string;
  targetModule: string;
  targetCommissionId?: string;
  durationType: PermissionDurationType;
  expiresAt?: string;
  active: boolean;
  revokedAt?: string;
  revokedByUid?: string;
  revokedByName?: string;
  revocationReason?: string;
  grantedAt?: unknown;
}

export interface PortalNotification {
  id: string;
  userUid: string;
  type:
    | 'permiso_solicitado'
    | 'permiso_turno'
    | 'permiso_aprobado'
    | 'permiso_rechazado'
    | 'permiso_revocado'
    | 'permiso_recordatorio_48h'
    | 'comision_coordinador'
    | 'agenda_propuesta'
    | 'sesion_convocada'
    | 'sesion_recordatorio'
    | 'excusa_recibida'
    | 'excusa_decidida'
    | 'acta_revision'
    | 'acta_aprobada'
    | 'acta_firma_pendiente'
    | 'acta_publicada'
    | 'acta_mencion'
    | 'acta_comentario'
    | 'acta_comentario_publico'
    | 'acta_comentario_reportado'
    | 'agenda_evento'
    | 'departamental_publicacion'
    | 'eleccion_resultado'
    | 'relevo_pendiente'
    | 'relevo_programado'
    | 'relevo_activado'
    | 'relevo_vencido'
    | 'relevo_cancelado'
    | 'chat_mencion'
    | 'chat_privado'
    | 'chat_reporte'
    | 'chat_solicitud'
    | 'ciudadano_solicitud'
    | 'ciudadano_mensaje'
    | 'ciudadano_respuesta'
    | 'ciudadano_estado'
    | 'encuesta_pendiente'
    | 'aviso_interno'
    | 'idea_actualizada'
    | 'certificado_emitido'
    | 'plan_asignado'
    | 'general';
  title: string;
  message: string;
  linkModule?: PrivateModule | 'ciudadano';
  relatedId?: string;
  read: boolean;
  createdAt?: unknown;
}

export interface AuditComparisonRow {
  module: string;
  action: string;
  currentState: string;
  proposedPresidente: string;
  proposedVicepresidente: string;
  proposedSecretario: string;
  proposedConsejeroDepartamental: string;
  proposedConsejero: string;
  proposedCoordinador: string;
  specialRequestable: boolean;
  permissionKey: PermissionKey;
}

export type DeptPublicationStatus =
  | 'privado'
  | 'pendiente_presidencia'
  | 'publicado'
  | 'rechazado';

export interface DeptProposal {
  id: string;
  title: string;
  targetEntity: string;
  thematicAxis: string;
  commissionId?: string;
  summary: string;
  justification: string;
  status: 'borrador' | 'radicada' | 'en_concertacion' | 'aprobada' | 'archivada';
  visibility: 'privado' | 'publico';
  publicationStatus: DeptPublicationStatus;
  publicApproved: boolean;
  rejectionReason?: string;
  approvedByUid?: string;
  approvedByName?: string;
  approvedAt?: string;
  attachmentUrl?: string;
  attachmentName?: string;
  authorUid: string;
  authorName: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DeptOversightRecord {
  id: string;
  title: string;
  watchedEntity: string;
  policyOrPlan: string;
  commissionId?: string;
  findings: string;
  recommendations: string;
  riskLevel: 'bajo' | 'medio' | 'alto';
  status: 'en_seguimiento' | 'alerta' | 'subsanada' | 'cerrada';
  visibility: 'privado' | 'publico';
  publicationStatus: DeptPublicationStatus;
  publicApproved: boolean;
  rejectionReason?: string;
  approvedByUid?: string;
  approvedByName?: string;
  approvedAt?: string;
  evidenceUrl?: string;
  evidenceName?: string;
  authorUid: string;
  authorName: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DeptInterlocutionReport {
  id: string;
  title: string;
  reportPeriod: string;
  sessionDate: string;
  departamentalSpace: string;
  commissionId?: string;
  summary: string;
  agreements: string;
  participationStrategies: string;
  visibility: 'privado' | 'publico';
  publicationStatus: DeptPublicationStatus;
  publicApproved: boolean;
  rejectionReason?: string;
  approvedByUid?: string;
  approvedByName?: string;
  approvedAt?: string;
  attachmentUrl?: string;
  attachmentName?: string;
  authorUid: string;
  authorName: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface SessionAgendaProposal {
  id: string;
  sessionId: string;
  title: string;
  justification: string;
  proposerUid: string;
  proposerName: string;
  proposerRoleLabel: RoleLabel;
  status: 'pendiente' | 'aprobada' | 'rechazada';
  decisionNotes?: string;
  decidedByUid?: string;
  decidedByName?: string;
  decidedAt?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PublicDepartamentalBundle {
  proposals: Omit<DeptProposal, 'authorUid'>[];
  oversight: Omit<DeptOversightRecord, 'authorUid'>[];
  reports: Omit<DeptInterlocutionReport, 'authorUid'>[];
}

export type AchievementCategory =
  | 'iniciativa'
  | 'proyecto'
  | 'reconocimiento'
  | 'evento'
  | 'general';

export interface CouncilorAchievementItem {
  id: string;
  title: string;
  description: string;
  date: string;
  category: AchievementCategory;
  evidenceUrl?: string;
  source: 'registro' | 'compromiso';
}

export interface CouncilorGoalItem {
  id: string;
  title: string;
  description: string;
  status: 'pendiente' | 'en_curso' | 'hecha';
  progress: number;
  dueDate: string;
  source: 'meta' | 'compromiso' | 'plan_trabajo';
  axis?: string;
}

export interface AttendanceSessionRecord {
  sessionId: string;
  title: string;
  sessionType: string;
  dateIso: string;
  status: AttendanceStatus;
}

export interface AttendanceStatsSummary {
  totalSessions: number;
  totalRecorded: number;
  presente: number;
  tarde: number;
  excusa: number;
  ausente: number;
  percentage: number;
  recent: AttendanceSessionRecord[];
}

export interface PublicVoteHistoryItem {
  voteId: string;
  title: string;
  date: string;
  commissionName: string;
  voteMode: VoteMode;
  status: VoteStatus;
  participated: boolean;
  choice: string | null;
}

export interface PublicVotesSummary {
  totalVotes: number;
  participatedCount: number;
  participationRate: number;
  items: PublicVoteHistoryItem[];
}

export interface CouncilorPublicProfileResponse {
  councilor: PublicCouncilor;
  roleHistory?: RoleTermHistoryItem[];
  achievements: CouncilorAchievementItem[];
  goals: CouncilorGoalItem[];
  attendance: AttendanceStatsSummary;
  votes: PublicVotesSummary;
  hearts: {
    count: number;
    viewerHasHearted: boolean;
    canHeart: boolean;
  };
  certificates?: CertificateRecord[];
  canManageOwnContent?: boolean;
}

export interface HeartToggleResponse {
  ok: boolean;
  councilorUid: string;
  hearted: boolean;
  count: number;
}

// Chat Interno CMJ y Canal Ciudadano
export type ChatRoomType = 'general' | 'commission' | 'board' | 'direct' | 'citizen' | 'group';

export type ChatAttachmentKind =
  | 'image'
  | 'video'
  | 'audio'
  | 'voice'
  | 'pdf'
  | 'word'
  | 'excel'
  | 'powerpoint'
  | 'zip'
  | 'text'
  | 'file';

export interface ChatAttachment {
  id: string;
  mediaId: string;
  url: string;
  thumbUrl?: string;
  fileName: string;
  mimeType: string;
  fileSize: number;
  kind: ChatAttachmentKind;
  durationSec?: number;
  width?: number;
  height?: number;
}

export type ChatMessageKind =
  | 'text'
  | 'image'
  | 'video'
  | 'audio'
  | 'voice'
  | 'file'
  | 'poll'
  | 'location'
  | 'contact'
  | 'meeting'
  | 'system';

export type ChatMeetingRsvpStatus = 'asistire' | 'no_puedo' | 'pendiente';

export interface ChatMeetingRsvpEntry {
  fullName: string;
  roleLabel?: string;
  status: ChatMeetingRsvpStatus;
  updatedAt: string;
}

export interface ChatMeetingData {
  title: string;
  dateIso: string;
  startTime: string;
  endTime?: string;
  location: string;
  description?: string;
  rsvps: Record<string, ChatMeetingRsvpEntry>;
}

export interface ChatPollOption {
  id: string;
  text: string;
  voterUids: string[];
}

export interface ChatPollData {
  question: string;
  allowMultiple: boolean;
  options: ChatPollOption[];
  closed?: boolean;
  closedByUid?: string;
  closedByName?: string;
  closedAt?: string;
}

export interface ChatLocationData {
  lat: number;
  lng: number;
  label: string;
  address?: string;
}

export interface ChatContactData {
  councilorUid: string;
  fullName: string;
  roleLabel: RoleLabel;
  commissionName?: string;
  phone?: string;
  email?: string;
  photoUrl?: string;
}

export interface ChatLinkPreview {
  url: string;
  title: string;
  description?: string;
  imageUrl?: string;
  siteName?: string;
}

export interface ChatSystemMeta {
  event: string;
  actorUid?: string;
  actorName?: string;
  targetUid?: string;
  targetName?: string;
  detail?: string;
}

export interface ChatReplyPreview {
  id: string;
  senderUid: string;
  senderName: string;
  kind: ChatMessageKind;
  bodyPreview: string;
}

export interface ChatForwardedMeta {
  fromRoomName: string;
  fromSenderName: string;
  originalMessageId?: string;
}

export interface ChatReactionReactor {
  uid: string;
  fullName: string;
}

export interface ChatReactionSummary {
  emojiKey: string;
  count: number;
  reactedByMe: boolean;
  users: ChatReactionReactor[];
}

export type ChatMessageDeliveryStatus = 'sent' | 'delivered' | 'seen';

export interface ChatMessageReceiptDetail {
  uid: string;
  fullName: string;
  recipientType: 'councilor' | 'citizen';
  sentAt: string;
  deliveredAt?: string;
  seenAt?: string;
}

export interface ChatMessageReceiptSummary {
  status: ChatMessageDeliveryStatus;
  sentAt: string;
  deliveredAt?: string;
  seenAt?: string;
  deliveredCount: number;
  seenCount: number;
  totalRecipients: number;
  recipients: ChatMessageReceiptDetail[];
}

export interface ChatMessage {
  id: string;
  roomId: string;
  senderUid: string;
  senderType?: 'councilor' | 'citizen';
  senderName: string;
  senderRoleLabel: RoleLabel | 'Ciudadano';
  senderCommissionName?: string;
  senderVerificado?: boolean;
  senderPhotoUrl?: string;
  senderThumbUrl?: string;
  senderAccentColor?: string;
  kind: ChatMessageKind;
  body: string;
  replyToId?: string;
  replyTo?: ChatReplyPreview | null;
  forwardedFrom?: ChatForwardedMeta | null;
  attachments: ChatAttachment[];
  mentions: string[];
  reactions: ChatReactionSummary[];
  receiptSummary?: ChatMessageReceiptSummary;
  isPinned?: boolean;
  isStarred?: boolean;
  isSystem?: boolean;
  systemMeta?: ChatSystemMeta | null;
  expiresAt?: string;
  pollData?: ChatPollData | null;
  locationData?: ChatLocationData | null;
  contactData?: ChatContactData | null;
  meetingData?: ChatMeetingData | null;
  linkPreview?: ChatLinkPreview | null;
  viewOnce?: boolean;
  viewOnceOpenedByMe?: boolean;
  viewOnceOpenedAt?: string;
  viewOnceOpenedCount?: number;
  editedAt?: string;
  deletedAt?: string;
  createdAt: string;
  clientStatus?: 'sending' | 'queued' | 'failed';
  clientLocalId?: string;
}

export interface ViewOnceOpenResponse {
  ok: boolean;
  body: string;
  attachments: ChatAttachment[];
  mediaAccessToken?: string;
  openedAt: string;
}

export type ChatGroupCategory = 'comision' | 'mesa' | 'trabajo' | 'temporal';

export interface ChatRoomMemberSummary {
  uid: string;
  fullName: string;
  roleLabel: RoleLabel;
  commissionId: string;
  commissionName: string;
  photoUrl?: string;
  thumbUrl?: string;
  accentColor?: string;
  verificado?: boolean;
  roomRole: 'owner' | 'admin' | 'member';
  online: boolean;
  lastSeenAt?: string;
  lastReadAt?: string;
}

export interface ChatJoinRequest {
  id: string;
  roomId: string;
  uid: string;
  fullName: string;
  roleLabel: RoleLabel;
  commissionName: string;
  photoUrl?: string;
  message?: string;
  status: 'pendiente' | 'aprobada' | 'rechazada';
  createdAt: string;
}

export interface ChatRoom {
  id: string;
  type: ChatRoomType;
  name: string;
  description?: string;
  photoUrl?: string;
  inviteCode?: string;
  inviteRevoked?: boolean;
  groupCategory?: ChatGroupCategory;
  onlyAdminsSend?: boolean;
  onlyAdminsEditInfo?: boolean;
  requireApproval?: boolean;
  pendingJoinCount?: number;
  createdByUid?: string;
  disappearingSec?: number;
  commissionId: string;
  citizenCaseId?: string;
  citizenCase?: CitizenCase | null;
  iconName?: string;
  accentColor?: string;
  directKey?: string | null;
  otherMember?: ChatRoomMemberSummary | null;
  myRole: 'owner' | 'admin' | 'member';
  muted: boolean;
  mutedUntil?: string;
  archivedAt?: string;
  pinnedAt?: string;
  markedUnread?: boolean;
  clearedAt?: string;
  leftAt?: string;
  lastReadAt: string;
  otherLastReadAt: string;
  unreadCount: number;
  pinnedCount: number;
  memberCount: number;
  lastMessageAt: string;
  lastMessagePreview: string;
  lastMessageSenderName?: string;
  createdAt: string;
}

export interface ChatPinItem {
  id: string;
  roomId: string;
  messageId: string;
  pinnedByUid: string;
  pinnedByName: string;
  createdAt: string;
  message?: ChatMessage | null;
}

export interface ChatCouncilorItem {
  uid: string;
  fullName: string;
  roleLabel: RoleLabel;
  commissionId: string;
  commissionName: string;
  photoUrl?: string;
  thumbUrl?: string;
  accentColor?: string;
  verificado?: boolean;
  online: boolean;
  lastSeenAt?: string;
}

export interface ChatQuickReply {
  id: string;
  label: string;
  body: string;
}

export interface ChatSearchHit {
  message: ChatMessage;
  roomId: string;
  roomName: string;
  roomType: ChatRoomType;
}

export interface ChatPollResponse {
  serverTime: string;
  messages: ChatMessage[];
  reactionsByMessage: Record<string, ChatReactionSummary[]>;
  receiptUpdates?: Record<string, ChatMessageReceiptSummary>;
  viewOnceUpdates?: Record<string, { openedByMe: boolean; openedAt?: string; openedCount: number }>;
  pollUpdates?: Record<string, ChatPollData | null>;
  meetingUpdates?: Record<string, ChatMeetingData | null>;
  pins: ChatPinItem[];
  typingUsers: Array<{ uid: string; fullName: string }>;
  otherLastReadAt: string;
  membersPresence: Record<string, { online: boolean; lastSeenAt: string }>;
  unreadTotal: number;
  roomsSummary: Array<{
    id: string;
    unreadCount: number;
    lastMessageAt: string;
    lastMessagePreview: string;
    lastMessageSenderName: string;
  }>;
}

// Fase 1 & 2: Cuentas ciudadanas, casos y avisos legales
export type CitizenStatus =
  | 'verificando_correo'
  | 'pendiente'
  | 'aprobada'
  | 'rechazada'
  | 'suspendida'
  | 'eliminada';

export interface CitizenAccount {
  uid: string;
  fullName: string;
  email: string;
  phone: string;
  occupation: string;
  neighborhoodOrSchool: string;
  photoUrl: string;
  photoMediaId?: string;
  isMinor: boolean;
  guardianName: string;
  guardianPhoneOrId: string;
  guardianAuthorized: boolean;
  acceptedTermsAt: string;
  acceptedDataPolicyAt: string;
  emailVerified: boolean;
  status: CitizenStatus;
  rejectionReason: string;
  suspensionReason: string;
  reviewedByName?: string;
  reviewedAt?: string;
  notifyOnReply?: boolean;
  notifyOnStatus?: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface CitizenNotification {
  id: string;
  type: string;
  title: string;
  message: string;
  relatedId: string;
  read: boolean;
  createdAt: string;
}

export type CitizenTargetType = 'board' | 'councilor' | 'any';
export type CitizenCaseStatus = 'recibido' | 'en_tramite' | 'respondido' | 'cerrado';

export interface CitizenCase {
  id: string;
  radicado: string;
  citizenUid?: string;
  citizenName: string;
  citizenEmail?: string;
  citizenOccupation?: string;
  citizenNeighborhood?: string;
  citizenPhotoUrl?: string;
  targetType: CitizenTargetType;
  targetUid: string;
  targetName?: string;
  targetCommissionId?: string;
  assignedUid: string;
  assignedName: string;
  assignedCommissionId?: string;
  category: string;
  subject: string;
  message: string;
  status: CitizenCaseStatus;
  roomId: string;
  dueDate: string;
  closedAt?: string;
  closedByName?: string;
  unreadForCitizen?: number;
  createdAt: string;
  updatedAt: string;
}

export interface CitizenRecipientOption {
  uid: string;
  fullName: string;
  roleLabel: RoleLabel;
  commissionId: string;
  commissionName: string;
  photoUrl?: string;
  verificado?: boolean;
}

export interface CitizenPortalConfig {
  id: string;
  daysGeneral: number;
  daysDocuments: number;
  daysConsultations: number;
  showSeenToCitizen: boolean;
  requireEmailVerification: boolean;
  legalNoticeRegister: string;
  legalNoticeMailbox: string;
  legalNoticeChat: string;
  dataPolicyText: string;
  quickReplies: ChatQuickReply[];
  reviewedByLegal: boolean;
  legalReviewNote: string;
  updatedByName?: string;
  updatedAt?: string;
}

export interface RolePermissionOverride {
  roleLabel: RoleLabel;
  permissions: PermissionKey[];
  updatedByUid?: string;
  updatedByName?: string;
  updatedAt?: string;
}

export interface RoleChangeHistoryEntry {
  id: string;
  targetUid: string;
  targetName: string;
  previousRole: RoleLabel;
  newRole: RoleLabel;
  actorUid: string;
  actorName: string;
  reason?: string;
  createdAt: string;
}

export type AgendaEventType = 'plenaria' | 'comision' | 'actividad' | 'cierre';
export type AgendaRsvpStatus = 'asistire' | 'tal_vez' | 'no_puedo';

export interface AgendaEventItem {
  id: string;
  title: string;
  description: string;
  eventType: AgendaEventType;
  dateIso: string;
  startTime: string;
  endTime: string;
  location: string;
  commissionId: string;
  linkedSessionId: string;
  linkedActaId: string;
  reminderMinutes: number;
  colorHex: string;
  createdByUid: string;
  createdByName: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AgendaRsvpEntry {
  id: string;
  eventId: string;
  userUid: string;
  userName: string;
  roleLabel: RoleLabel | string;
  status: AgendaRsvpStatus;
  note?: string;
  updatedAt?: unknown;
}

export interface PublicCalendarEvent {
  id: string;
  title: string;
  description: string;
  eventType: AgendaEventType | 'sesion';
  dateIso: string;
  startTime: string;
  endTime: string;
  location: string;
  commissionId: string;
  commissionName?: string;
  source: 'agenda' | 'sesion';
}

export type ActaCommentActorType = 'councilor' | 'citizen';
export type ActaPublicCommentStatus = 'visible' | 'oculto' | 'eliminado';

export interface ActaEngagementSummary {
  actaId: string;
  views: number;
  hearts: number;
  commentsCount: number;
  viewerHasHearted: boolean;
  canInteract: boolean;
  viewerActorType?: ActaCommentActorType;
  allowComments: boolean;
}

export interface ActaPublicComment {
  id: string;
  actaId: string;
  parentId: string;
  authorType: ActaCommentActorType;
  authorUid: string;
  authorName: string;
  authorRoleBadge: string;
  authorPhotoUrl?: string;
  body: string;
  status: ActaPublicCommentStatus;
  editedAt?: string;
  reportsCount: number;
  viewerHasReported?: boolean;
  canEdit?: boolean;
  canDelete?: boolean;
  createdAt: string;
}

export interface ActaCommentReportItem {
  id: string;
  commentId: string;
  actaId: string;
  actaConsecutive?: string;
  actaTitle?: string;
  commentBody: string;
  commentAuthorName: string;
  commentAuthorType: ActaCommentActorType;
  commentStatus: ActaPublicCommentStatus;
  reporterType: ActaCommentActorType;
  reporterUid: string;
  reporterName: string;
  reason: string;
  status: 'pendiente' | 'resuelto' | 'descartado';
  reviewedByName?: string;
  reviewedAt?: string;
  createdAt: string;
}

export interface ActaEngagementStatsResponse {
  actaId: string;
  viewsTotal: number;
  viewsCitizenOrAnon: number;
  viewsCouncilor: number;
  heartsTotal: number;
  commentsVisible: number;
  commentsHidden: number;
  pendingReports: number;
  dailyViews14d: Array<{ dayKey: string; count: number }>;
}

// v1.8.0 · Participación Juvenil Viva y Territorio Flandes
export type ParticipatoryBudgetCategoryId =
  | 'deporte'
  | 'cultura'
  | 'empleo'
  | 'ambiente'
  | 'educacion'
  | 'salud_mental';

export interface ParticipatoryBudgetDistribution {
  deporte: number;
  cultura: number;
  empleo: number;
  ambiente: number;
  educacion: number;
  saludMental: number;
}

export interface ParticipatoryBudgetSummary {
  totalVotes: number;
  averages: ParticipatoryBudgetDistribution;
}

export type TerritoryReportCategory =
  | 'iluminacion'
  | 'seguridad'
  | 'deporte'
  | 'ambiente'
  | 'cultura'
  | 'educacion';

export type TerritoryReportStatus = 'recibido' | 'en_gestion' | 'resuelto';

export interface TerritoryReport {
  id: string;
  sectorId: string;
  sectorName: string;
  category: TerritoryReportCategory;
  title: string;
  description: string;
  authorName: string;
  status: TerritoryReportStatus;
  responseNote?: string;
  supportsCount: number;
  createdAt: string;
  updatedAt?: string;
}

export type YouthCollectiveCategory =
  | 'deportivo'
  | 'cultural'
  | 'ambiental'
  | 'estudiantil'
  | 'emprendimiento';

export type YouthCollectiveStatus = 'pendiente' | 'verificado' | 'rechazado';

export interface YouthCollective {
  id: string;
  name: string;
  category: YouthCollectiveCategory;
  neighborhood: string;
  description: string;
  memberCount: number;
  contactChannel?: string;
  leaderName: string;
  status: YouthCollectiveStatus;
  createdAt: string;
}

export type YouthOpportunityCategory =
  | 'beca'
  | 'empleo'
  | 'emprendimiento'
  | 'sena'
  | 'convocatoria';

export interface YouthOpportunity {
  id: string;
  title: string;
  organization: string;
  category: YouthOpportunityCategory;
  ageRange: string;
  deadlineIso: string;
  location: string;
  description: string;
  requirements?: string;
  applyUrl?: string;
  active: boolean;
  createdAt: string;
}

export type VolunteerStatus = 'pendiente' | 'activo' | 'certificado' | 'rechazado';

export interface VolunteerRecord {
  id: string;
  verificationCode: string;
  youthName: string;
  neighborhood: string;
  schoolOrEntity?: string;
  activityArea: string;
  hoursCompleted: number;
  status: VolunteerStatus;
  notes?: string;
  certifiedByName?: string;
  certifiedAt?: string;
  createdAt: string;
}

export interface PublicWorkPlanAxisMetric {
  axis: string;
  total: number;
  completed: number;
  avgProgress: number;
}

export interface PublicTimelineMilestone {
  id: string;
  kind: 'acta' | 'sesion' | 'votacion' | 'meta';
  dateIso: string;
  title: string;
  subtitle: string;
}

export interface PublicTransparencyMetrics {
  workPlansTotal: number;
  workPlansCompleted: number;
  commitmentsTotal: number;
  commitmentsCompleted: number;
  sessionsHeld: number;
  attendanceAverageRate: number;
  publicActasCount: number;
  executedIdeasCount: number;
  axes: PublicWorkPlanAxisMetric[];
  timeline: PublicTimelineMilestone[];
}

export interface YouthAssistantResponse {
  answer: string;
  source: 'gemini' | 'offline_faq';
  suggestedSection?: PublicSection;
  suggestedLabel?: string;
}


