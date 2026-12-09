import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { apiRequest, triggerPortalRefresh } from '../../lib/apiClient';
import { getBogotaDayKey } from '../../lib/formatters';
import { hasPermission, isGrantActive } from '../../lib/permissions';
import { formatBogotaDateTime, requiresCommissionForRole } from '../../lib/roleTerms';
import { useBusyActivityGuard } from '../../lib/unsavedChanges';
import type {
  ActaEngagementSummary,
  AgendaEventItem,
  AgendaRsvpEntry,
  AttendanceHistoryEntry,
  AttendanceRecord,
  AuditLog,
  CallOrSurvey,
  CertificateRecord,
  Commission,
  CommissionTask,
  Commitment,
  ContactMessage,
  CouncilSession,
  CouncilVote,
  CouncilorPrivate,
  CustomFestiveTheme,
  DeptInterlocutionReport,
  DeptOversightRecord,
  DeptProposal,
  DocumentShareLink,
  DocumentsFilterPrefill,
  GalleryAlbum,
  GalleryItem,
  GrantedPermission,
  IdeaItem,
  InternalAnnouncement,
  IssuedLetter,
  LetterComposerPrefill,
  LetterTemplate,
  NewsEvent,
  PermissionApprovalStep,
  PermissionKey,
  PermissionRequest,
  PortalActa,
  PortalDocument,
  PortalNotification,
  PortalSettings,
  PrivateModule,
  PublicCouncilor,
  RoleChangeHistoryEntry,
  RoleTerm,
  SessionAgendaProposal,
  SpreadsheetDoc,
  ThemeScheduleEntry,
  WorkPlanItem,
} from '../../types/cmj';
import { ModuleErrorBoundary } from '../ErrorBoundary';
import { OfflineIndicator } from '../PWAInstallButton';
import { SkeletonBlock } from '../ui/AnimatedPrimitives';
import { CustomizableDashboard } from './CustomizableDashboard';
import type { AgendaPrefill } from './AgendaCalendarModule';
import type { WorkspaceTab } from './GoogleWorkspaceModule';
import { PermissionProvider, type PermissionRequestPrefill } from './PermissionGate';
import { GlobalSearchModal, type GlobalSearchHit } from './layout/GlobalSearchModal';
import { MyProfileModal } from './layout/MyProfileModal';
import { PrivateHeader, type HeaderNotification } from './layout/PrivateHeader';
import { PrivateMobileNav } from './layout/PrivateMobileNav';
import { MOBILE_QUICK_MODULES, NAV_GROUPS } from './layout/PrivateNavConfig';
import { PrivateSidebar } from './layout/PrivateSidebar';

const UsersAndBoardModule = lazy(() =>
  import('./UsersAndBoardModule').then((m) => ({ default: m.UsersAndBoardModule }))
);
const CommissionsModule = lazy(() =>
  import('./CommissionsModule').then((m) => ({ default: m.CommissionsModule }))
);
const SessionsModule = lazy(() =>
  import('./SessionsModule').then((m) => ({ default: m.SessionsModule }))
);
const ActasModule = lazy(() =>
  import('./ActasModule').then((m) => ({ default: m.ActasModule }))
);
const VotesAndCommitmentsModule = lazy(() =>
  import('./VotesAndCommitmentsModule').then((m) => ({ default: m.VotesAndCommitmentsModule }))
);
const DocumentsAndArchiveModule = lazy(() =>
  import('./DocumentsAndArchiveModule').then((m) => ({ default: m.DocumentsAndArchiveModule }))
);
const SpreadsheetsModule = lazy(() =>
  import('./SpreadsheetsModule').then((m) => ({ default: m.SpreadsheetsModule }))
);
const SurveysAndMessagesModule = lazy(() =>
  import('./SurveysAndMessagesModule').then((m) => ({ default: m.SurveysAndMessagesModule }))
);
const AgendaCalendarModule = lazy(() =>
  import('./AgendaCalendarModule').then((m) => ({ default: m.AgendaCalendarModule }))
);
const IdeasBankModule = lazy(() =>
  import('./IdeasBankModule').then((m) => ({ default: m.IdeasBankModule }))
);
const LetterTemplatesModule = lazy(() =>
  import('./LetterTemplatesModule').then((m) => ({ default: m.LetterTemplatesModule }))
);
const WorkPlanAndCertsModule = lazy(() =>
  import('./WorkPlanAndCertsModule').then((m) => ({ default: m.WorkPlanAndCertsModule }))
);
const AuditLogModule = lazy(() =>
  import('./AuditLogModule').then((m) => ({ default: m.AuditLogModule }))
);
const PortalEditorModule = lazy(() =>
  import('./PortalEditorModule').then((m) => ({ default: m.PortalEditorModule }))
);
const RoleGuideModule = lazy(() =>
  import('./RoleGuideModule').then((m) => ({ default: m.RoleGuideModule }))
);
const PermissionsModule = lazy(() =>
  import('./PermissionsModule').then((m) => ({ default: m.PermissionsModule }))
);
const DepartamentalModule = lazy(() =>
  import('./DepartamentalModule').then((m) => ({ default: m.DepartamentalModule }))
);
const ChatModule = lazy(() =>
  import('./ChatModule').then((m) => ({ default: m.ChatModule }))
);
const CivicProgramsAdminModule = lazy(() =>
  import('./CivicProgramsAdminModule').then((m) => ({ default: m.CivicProgramsAdminModule }))
);
const GoogleWorkspaceModule = lazy(() =>
  import('./GoogleWorkspaceModule').then((m) => ({ default: m.GoogleWorkspaceModule }))
);

function ModuleLoadingFallback() {
  return (
    <div className="space-y-4">
      <SkeletonBlock className="h-28 w-full" />
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <SkeletonBlock className="h-48 w-full" />
        <SkeletonBlock className="h-48 w-full" />
      </div>
    </div>
  );
}

export function PrivatePortal({
  uid,
  email,
  profile,
  privateRecord,
  commissions,
  commissionTasks,
  publicCouncilors,
  privateCouncilors,
  newsEvents,
  galleryItems,
  galleryAlbums = [],
  documents,
  documentShares = [],
  actas = [],
  actaEngagementMap: _actaEngagementMap = {},
  agendaEvents = [],
  agendaRsvps = [],
  callsSurveys,
  contactMessages,
  sessions,
  attendanceRecords = [],
  attendanceHistory = [],
  votes,
  commitments,
  ideas,
  internalAnnouncements = [],
  certificates = [],
  auditLogs,
  templates,
  spreadsheets = [],
  issuedLetters = [],
  workPlans,
  permissionRequests = [],
  permissionApprovalSteps = [],
  grantedPermissions = [],
  portalNotifications = [],
  deptProposals = [],
  deptOversight = [],
  deptReports = [],
  roleTerms = [],
  sessionAgendaProposals = [],
  rolePermissionOverrides = {},
  roleChangeHistory = [],
  coordinatorCommissionIds = [],
  effectivePermissions = [],
  chatUnreadTotal = 0,
  settings,
  customThemes = [],
  themeSchedules = [],
  darkMode,
  onToggleDarkMode,
  onGoPublic,
  onOpenPasswordChange,
  onSignOut,
}: {
  uid: string;
  email: string;
  profile: PublicCouncilor | null;
  privateRecord: CouncilorPrivate | null;
  commissions: Commission[];
  commissionTasks: CommissionTask[];
  publicCouncilors: PublicCouncilor[];
  privateCouncilors: CouncilorPrivate[];
  newsEvents: NewsEvent[];
  galleryItems: GalleryItem[];
  galleryAlbums?: GalleryAlbum[];
  documents: PortalDocument[];
  documentShares?: DocumentShareLink[];
  actas?: PortalActa[];
  actaEngagementMap?: Record<string, ActaEngagementSummary>;
  agendaEvents?: AgendaEventItem[];
  agendaRsvps?: AgendaRsvpEntry[];
  callsSurveys: CallOrSurvey[];
  contactMessages: ContactMessage[];
  sessions: CouncilSession[];
  attendanceRecords?: AttendanceRecord[];
  attendanceHistory?: AttendanceHistoryEntry[];
  votes: CouncilVote[];
  commitments: Commitment[];
  ideas: IdeaItem[];
  internalAnnouncements?: InternalAnnouncement[];
  certificates?: CertificateRecord[];
  auditLogs: AuditLog[];
  templates: LetterTemplate[];
  spreadsheets?: SpreadsheetDoc[];
  issuedLetters?: IssuedLetter[];
  workPlans: WorkPlanItem[];
  permissionRequests?: PermissionRequest[];
  permissionApprovalSteps?: PermissionApprovalStep[];
  grantedPermissions?: GrantedPermission[];
  portalNotifications?: PortalNotification[];
  deptProposals?: DeptProposal[];
  deptOversight?: DeptOversightRecord[];
  deptReports?: DeptInterlocutionReport[];
  roleTerms?: RoleTerm[];
  sessionAgendaProposals?: SessionAgendaProposal[];
  rolePermissionOverrides?: Record<string, PermissionKey[]>;
  roleChangeHistory?: RoleChangeHistoryEntry[];
  coordinatorCommissionIds?: string[];
  effectivePermissions?: PermissionKey[];
  chatUnreadTotal?: number;
  settings: PortalSettings;
  customThemes?: CustomFestiveTheme[];
  themeSchedules?: ThemeScheduleEntry[];
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onGoPublic: () => void;
  onOpenPasswordChange: () => void;
  onSignOut: () => void;
}) {
  const [activeModule, setActiveModule] = useState<PrivateModule>('resumen');
  const [preselectedSessionForActa, setPreselectedSessionForActa] = useState<string | null>(null);
  const [preselectedActaId, setPreselectedActaId] = useState<string | null>(null);
  const [chatTargetRoomId, setChatTargetRoomId] = useState<string | null>(null);
  const [liveChatUnread, setLiveChatUnread] = useState<number>(chatUnreadTotal);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [permissionPrefill, setPermissionPrefill] = useState<PermissionRequestPrefill | null>(null);
  const [letterPrefill, setLetterPrefill] = useState<LetterComposerPrefill | null>(null);
  const [documentsPrefill, setDocumentsPrefill] = useState<DocumentsFilterPrefill | null>(null);
  const [agendaPrefill, setAgendaPrefill] = useState<AgendaPrefill | null>(null);
  const [preselectedCommissionId, setPreselectedCommissionId] = useState<string | null>(null);
  const [workspaceInitialTab, setWorkspaceInitialTab] = useState<WorkspaceTab>('gmail');

  useEffect(() => {
    setLiveChatUnread(chatUnreadTotal);
  }, [chatUnreadTotal]);

  const roleLabel = privateRecord?.roleLabel || profile?.roleLabel || 'Consejero';
  const accessTier = privateRecord?.accessTier || 'tier_4_member';
  const commissionId = profile?.commissionId ?? privateRecord?.commissionId ?? '';
  const fullName = profile?.fullName || email.split('@')[0] || 'Consejero CMJ';
  const inSession = sessions.some((s) => s.status === 'en_curso');
  const hasOpenVote = votes.some((v) => v.status === 'abierta');
  useBusyActivityGuard('session-live', inSession);
  useBusyActivityGuard('open-vote', hasOpenVote);
  const commissionAccentColor = useMemo(
    () => commissions.find((c) => c.id === commissionId)?.accentColor,
    [commissions, commissionId]
  );

  const computedCoordinatorIds = useMemo(() => {
    const fromComms = commissions
      .filter((c) => c.coordinatorUid === uid)
      .map((c) => c.id);
    return Array.from(new Set([...coordinatorCommissionIds, ...fromComms]));
  }, [commissions, coordinatorCommissionIds, uid]);

  const myActiveGrants = useMemo(
    () => grantedPermissions.filter((g) => g.userUid === uid && isGrantActive(g)),
    [grantedPermissions, uid]
  );

  const can = useCallback(
    (permission: PermissionKey, targetCommissionId?: string) =>
      hasPermission(
        {
          roleLabel,
          active: privateRecord?.active ?? true,
          coordinatorCommissionIds: computedCoordinatorIds,
          grantedPermissions: myActiveGrants,
          rolePermissionOverrides,
          effectivePermissions,
        },
        permission,
        targetCommissionId
      ),
    [
      roleLabel,
      privateRecord?.active,
      computedCoordinatorIds,
      myActiveGrants,
      rolePermissionOverrides,
      effectivePermissions,
    ]
  );

  const pendingApprovalsForMe = useMemo(() => {
    const canPres = can('permisos.aprobar_presidencia');
    const canVp = can('permisos.aprobar_vicepresidencia');
    const canSec = can('permisos.aprobar_secretaria');
    return permissionRequests.filter((r) => {
      if (r.requesterUid === uid) return false;
      if (r.status === 'pendiente_presidente' && canPres) return true;
      if (r.status === 'pendiente_vicepresidente' && canVp) return true;
      if (r.status === 'pendiente_secretario' && canSec) return true;
      return permissionApprovalSteps.some(
        (s) =>
          s.requestId === r.id &&
          s.status === 'pendiente' &&
          s.expectedApproverUid === uid
      );
    }).length;
  }, [can, permissionRequests, permissionApprovalSteps, uid]);

  const surveysPendingCount = useMemo(() => {
    const unreadAnnouncements = internalAnnouncements.filter(
      (a) => !a.readByUids?.includes(uid)
    ).length;
    const unreadCitizenMsgs = can('buzon.ver')
      ? contactMessages.filter((m) => m.status === 'nuevo').length
      : 0;
    const isMesa =
      roleLabel === 'Presidente' ||
      roleLabel === 'Vicepresidente' ||
      roleLabel === 'Secretario';
    const openTargetedSurveys = callsSurveys.filter((c) => {
      if (c.status !== 'abierta' || !c.audienceType || c.audienceType === 'publico') {
        return false;
      }
      if (c.audienceType === 'todos_consejeros') return true;
      if (c.audienceType === 'mesa') return isMesa;
      if (c.audienceType === 'comision') {
        return (
          c.audienceTargetId === commissionId ||
          computedCoordinatorIds.includes(c.audienceTargetId || '')
        );
      }
      return false;
    }).length;
    return unreadAnnouncements + unreadCitizenMsgs + openTargetedSurveys;
  }, [
    internalAnnouncements,
    uid,
    can,
    contactMessages,
    roleLabel,
    callsSurveys,
    commissionId,
    computedCoordinatorIds,
  ]);

  const unverifiedUsersCount = useMemo(
    () =>
      can('usuarios.ver')
        ? publicCouncilors.filter(
            (c) => c.active && !c.verificado && c.roleLabel !== 'Administrador técnico'
          ).length
        : 0,
    [can, publicCouncilors]
  );

  const handleOpenRequestPermission = useCallback((prefill?: PermissionRequestPrefill) => {
    setPermissionPrefill(prefill || null);
    setActiveModule('permisos');
  }, []);

  const handleOpenActasFromSession = useCallback(
    (sessionId: string, existingActaId?: string) => {
      setPreselectedSessionForActa(sessionId);
      setPreselectedActaId(existingActaId || null);
      setActiveModule('actas');
    },
    []
  );

  const handleClearPreselectedSession = useCallback(() => {
    setPreselectedSessionForActa(null);
    setPreselectedActaId(null);
  }, []);

  const handleClearPrefill = useCallback(() => {
    setPermissionPrefill(null);
  }, []);

  const handleOpenLetterComposer = useCallback((prefill: LetterComposerPrefill) => {
    setLetterPrefill(prefill);
    setActiveModule('plantillas');
  }, []);

  const handleClearLetterPrefill = useCallback(() => {
    setLetterPrefill(null);
  }, []);

  const handleOpenDocumentsModule = useCallback((prefill: DocumentsFilterPrefill) => {
    setDocumentsPrefill(prefill);
    setActiveModule('documentos');
  }, []);

  const handleClearDocumentsPrefill = useCallback(() => {
    setDocumentsPrefill(null);
  }, []);

  const handleOpenSpreadsheetsModule = useCallback(() => {
    setActiveModule('planillas');
  }, []);

  const handleClearInitialRoom = useCallback(() => {
    setChatTargetRoomId(null);
  }, []);

  const handleScheduleAgenda = useCallback((prefill: AgendaPrefill) => {
    setAgendaPrefill(prefill);
    setActiveModule('agenda');
  }, []);

  const handleClearAgendaPrefill = useCallback(() => {
    setAgendaPrefill(null);
  }, []);

  const handleOpenChatRoom = useCallback((roomId: string) => {
    setChatTargetRoomId(roomId);
    setActiveModule('chat');
  }, []);

  const handleOpenCommissionModule = useCallback((cid: string) => {
    setPreselectedCommissionId(cid);
    setActiveModule('comisiones');
  }, []);

  const handleClearPreselectedCommission = useCallback(() => {
    setPreselectedCommissionId(null);
  }, []);

  const handleChatUnreadChange = useCallback((unread: number) => {
    setLiveChatUnread(unread);
  }, []);

  const handleToggleGroup = useCallback((groupId: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [groupId]: !prev[groupId] }));
  }, []);

  const handleCloseMobileSidebar = useCallback(() => setMobileSidebarOpen(false), []);
  const handleOpenMobileSidebar = useCallback(() => setMobileSidebarOpen(true), []);
  const handleOpenSearch = useCallback(() => setSearchOpen(true), []);
  const handleCloseSearch = useCallback(() => {
    setSearchOpen(false);
    setSearchQuery('');
  }, []);
  const handleToggleNotifications = useCallback(() => setNotificationsOpen((v) => !v), []);
  const handleCloseNotifications = useCallback(() => setNotificationsOpen(false), []);
  const handleOpenProfile = useCallback(() => setProfileModalOpen(true), []);
  const handleCloseProfile = useCallback(() => setProfileModalOpen(false), []);

  const handleMarkAllNotificationsRead = useCallback(async () => {
    try {
      await apiRequest('/api/notifications/read-all', { method: 'POST' });
      triggerPortalRefresh();
    } catch {
      // ignore
    }
  }, []);

  const handleNotificationClick = useCallback((n: HeaderNotification) => {
    setNotificationsOpen(false);
    if (n.dbId) {
      apiRequest(`/api/notifications/${n.dbId}/read`, { method: 'PATCH' })
        .then(() => triggerPortalRefresh())
        .catch(() => undefined);
    }
    if (n.action) {
      n.action();
    } else if (n.module) {
      if (n.module === 'chat' && n.relatedId) {
        setChatTargetRoomId(n.relatedId);
      }
      setActiveModule(n.module);
    }
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((prev) => !prev);
      } else if (e.key === 'Escape') {
        setNotificationsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const visibleGroups = useMemo(
    () =>
      NAV_GROUPS.map((group) => ({
        ...group,
        items: group.items.filter((item) => {
          if (item.id === 'chat') return can('chat.usar');
          if (item.id === 'usuarios') return can('usuarios.ver');
          if (item.id === 'auditoria') return can('auditoria.ver');
          if (item.id === 'departamental') {
            return can('departamental.ver') || can('departamental.publicacion_aprobar');
          }
          return true;
        }),
      })).filter((group) => group.items.length > 0),
    [can]
  );

  const visibleNav = useMemo(() => visibleGroups.flatMap((g) => g.items), [visibleGroups]);

  const mobileQuickItems = useMemo(
    () =>
      MOBILE_QUICK_MODULES.map((id) => visibleNav.find((item) => item.id === id)).filter(
        (item): item is NonNullable<typeof item> => Boolean(item)
      ),
    [visibleNav]
  );

  const activeModuleLabel = useMemo(
    () => visibleNav.find((n) => n.id === activeModule)?.label || 'Mi Tablero',
    [visibleNav, activeModule]
  );

  const notifications = useMemo<HeaderNotification[]>(() => {
    const list: HeaderNotification[] = [];
    const todayIso = getBogotaDayKey(new Date()) || new Date().toISOString().slice(0, 10);

    portalNotifications
      .filter((n) => !n.read)
      .slice(0, 12)
      .forEach((n) => {
        list.push({
          id: `db-${n.id}`,
          dbId: n.id,
          read: n.read,
          title: n.title,
          detail: n.message,
          module:
            n.linkModule && n.linkModule !== 'ciudadano'
              ? (n.linkModule as PrivateModule)
              : n.linkModule === 'ciudadano'
              ? 'chat'
              : 'permisos',
          relatedId: n.relatedId,
        });
      });

    if (pendingApprovalsForMe > 0) {
      list.push({
        id: 'perm-approvals-pending',
        title: `${pendingApprovalsForMe} solicitud(es) de permiso por decidir`,
        detail: 'Tienes revisiones pendientes en el flujo secuencial CMJ.',
        module: 'permisos',
      });
    }

    if (privateRecord?.mustChangePassword) {
      list.push({
        id: 'pwd',
        title: 'Actualiza tu contraseña inicial',
        detail: 'Se recomienda definir una contraseña personal de seguridad.',
        action: onOpenPasswordChange,
      });
    }

    sessions
      .filter((s) => s.status === 'en_curso')
      .forEach((s) =>
        list.push({
          id: `ses-${s.id}`,
          title: `Sesión en curso: ${s.title}`,
          detail: 'Ingresa para registrar asistencia o gestionar el quórum.',
          module: 'sesiones',
        })
      );

    votes
      .filter((v) => v.status === 'abierta' && !v.voterUids.includes(uid))
      .forEach((v) =>
        list.push({
          id: `vote-${v.id}`,
          title: `Votación pendiente: ${v.title}`,
          detail: 'Tu voto aún no ha sido registrado en esta consulta interna.',
          module: 'votaciones',
        })
      );

    commitments
      .filter(
        (c) =>
          c.responsibleUid === uid &&
          c.status !== 'cumplido' &&
          c.dueDate &&
          c.dueDate <= todayIso
      )
      .forEach((c) =>
        list.push({
          id: `comp-${c.id}`,
          title: `Compromiso vencido o por vencer: ${c.title}`,
          detail: `Fecha límite: ${c.dueDate}`,
          module: 'votaciones',
        })
      );

    if (can('noticias.publicar')) {
      const pendingNews = newsEvents.filter((n) => n.status === 'pendiente').length;
      if (pendingNews > 0) {
        list.push({
          id: 'pending-news',
          title: `${pendingNews} publicación(es) esperando aprobación`,
          detail: 'Revisa y aprueba las noticias enviadas por los consejeros.',
          module: 'portal_editor',
        });
      }
    }
    if (can('buzon.responder')) {
      const unreadMsgs = contactMessages.filter((m) => m.status === 'nuevo').length;
      if (unreadMsgs > 0) {
        list.push({
          id: 'unread-msgs',
          title: `${unreadMsgs} mensaje(s) ciudadanos sin responder`,
          detail: 'Atiende los mensajes recibidos en el buzón público.',
          module: 'encuestas',
        });
      }
    }

    if (can('departamental.publicacion_aprobar')) {
      const pendingDeptCount =
        deptProposals.filter((p) => p.publicationStatus === 'pendiente_presidencia').length +
        deptOversight.filter((o) => o.publicationStatus === 'pendiente_presidencia').length +
        deptReports.filter((r) => r.publicationStatus === 'pendiente_presidencia').length;
      if (pendingDeptCount > 0) {
        list.push({
          id: 'pending-dept-pub',
          title: `${pendingDeptCount} publicación(es) departamentales por aprobar`,
          detail:
            'Propuestas, veedurías o informes del Consejero Departamental esperan revisión de Presidencia.',
          module: 'departamental',
        });
      }
    }

    roleTerms
      .filter((t) => t.status === 'programado')
      .forEach((t) => {
        const commKey = requiresCommissionForRole(t.roleLabel) ? t.commissionId || '' : '';
        const outgoing = roleTerms.find(
          (o) =>
            o.status === 'vigente' &&
            (o.id === t.previousTermId ||
              (o.roleLabel === t.roleLabel && (o.commissionId || '') === commKey))
        );
        const isOutgoing = Boolean(outgoing && outgoing.councilorUid === uid);
        const isIncoming = t.councilorUid === uid;
        if (!t.startDate && (isOutgoing || can('usuarios.asignar_presidencia'))) {
          list.push({
            id: `relevo-sin-fecha-${t.id}`,
            title: isOutgoing
              ? `Relevo pendiente en tu cargo (${t.roleLabel})`
              : `Relevo pendiente sin fecha (${t.roleLabel})`,
            detail: `${t.councilorName} fue electo(a). Registra la fecha oficial de entrega del cargo.`,
            module: 'usuarios',
          });
        } else if (t.startDate && (isOutgoing || isIncoming)) {
          list.push({
            id: `relevo-fecha-${t.id}`,
            title: `Relevo programado: ${t.roleLabel}`,
            detail: `${t.councilorName} asumirá el ${formatBogotaDateTime(t.startDate)}.`,
            module: 'usuarios',
          });
        }
      });

    internalAnnouncements
      .filter((a) => !a.readByUids?.includes(uid))
      .slice(0, 4)
      .forEach((a) =>
        list.push({
          id: `ann-${a.id}`,
          title: `Aviso interno (${a.priority}): ${a.title}`,
          detail: `Publicado por ${a.authorName} · Requiere confirmar lectura`,
          module: 'encuestas',
        })
      );

    if (unverifiedUsersCount > 0 && can('usuarios.editar')) {
      list.push({
        id: 'users-pending-verify',
        title: `${unverifiedUsersCount} cuenta(s) esperan verificación`,
        detail: 'Consejeros registrados listos para verificación en 1 clic.',
        module: 'usuarios',
      });
    }

    const upcomingUnconfirmed = agendaEvents.filter((ev) => {
      const startMs = Date.parse(`${ev.dateIso}T${ev.startTime || '09:00'}:00`);
      const diff = startMs - Date.now();
      const in48h = diff > 0 && diff <= 48 * 3600 * 1000;
      const hasRsvp = agendaRsvps.some((r) => r.eventId === ev.id && r.userUid === uid);
      return in48h && !hasRsvp;
    });
    if (upcomingUnconfirmed.length > 0) {
      list.push({
        id: 'agenda-unconfirmed-48h',
        title: `${upcomingUnconfirmed.length} evento(s) próximo(s) sin confirmar asistencia`,
        detail: `${upcomingUnconfirmed[0].title} (${upcomingUnconfirmed[0].dateIso})`,
        module: 'agenda',
      });
    }

    return list;
  }, [
    portalNotifications,
    pendingApprovalsForMe,
    privateRecord?.mustChangePassword,
    onOpenPasswordChange,
    sessions,
    votes,
    uid,
    commitments,
    can,
    newsEvents,
    contactMessages,
    deptProposals,
    deptOversight,
    deptReports,
    roleTerms,
    internalAnnouncements,
    unverifiedUsersCount,
    agendaEvents,
    agendaRsvps,
  ]);

  const searchHits = useMemo<GlobalSearchHit[]>(() => {
    const q = searchQuery.trim().toLowerCase();
    const hits: GlobalSearchHit[] = [];

    visibleNav.forEach((nav) => {
      if (q && nav.label.toLowerCase().includes(q)) {
        hits.push({
          id: `nav-${nav.id}`,
          title: nav.label,
          subtitle: 'Ir directamente al módulo',
          module: nav.id,
          badge: 'Módulo',
        });
      }
    });

    publicCouncilors.forEach((c) => {
      if (
        !q ||
        c.fullName.toLowerCase().includes(q) ||
        c.roleLabel.toLowerCase().includes(q) ||
        (c.commissionName || '').toLowerCase().includes(q)
      ) {
        hits.push({
          id: `c-${c.id}`,
          title: c.fullName,
          subtitle: `${c.roleLabel} · ${c.commissionName || 'Sin comisión'}`,
          module: can('usuarios.ver') ? 'usuarios' : 'comisiones',
          badge: 'Consejero',
        });
      }
    });

    sessions.forEach((s) => {
      if (!q || s.title.toLowerCase().includes(q) || s.dateIso.includes(q)) {
        hits.push({
          id: `s-${s.id}`,
          title: s.title,
          subtitle: `${s.dateIso} · ${s.location}`,
          module: 'sesiones',
          badge: 'Sesión',
        });
      }
    });

    actas.forEach((a) => {
      if (
        !q ||
        a.title.toLowerCase().includes(q) ||
        a.consecutive.toLowerCase().includes(q) ||
        a.status.toLowerCase().includes(q) ||
        (a.development || '').toLowerCase().includes(q) ||
        (a.propositions || '').toLowerCase().includes(q) ||
        (a.verificationHash || '').toLowerCase().includes(q)
      ) {
        hits.push({
          id: `a-${a.id}`,
          title: `${a.consecutive} — ${a.title}`,
          subtitle: `${a.meetingDate} · ${a.status}`,
          module: 'actas',
          badge: 'Acta',
        });
      }
    });

    votes.forEach((v) => {
      if (!q || v.title.toLowerCase().includes(q)) {
        hits.push({
          id: `v-${v.id}`,
          title: v.title,
          subtitle: `Estado: ${v.status}`,
          module: 'votaciones',
          badge: 'Votación',
        });
      }
    });

    documents.forEach((d) => {
      if (
        !q ||
        d.title.toLowerCase().includes(q) ||
        d.category.toLowerCase().includes(q) ||
        d.fileName.toLowerCase().includes(q)
      ) {
        hits.push({
          id: `d-${d.id}`,
          title: d.title,
          subtitle: `${d.category} · v${d.version}`,
          module: 'documentos',
          badge: 'Documento',
        });
      }
    });

    newsEvents.forEach((n) => {
      if (!q || n.title.toLowerCase().includes(q)) {
        hits.push({
          id: `n-${n.id}`,
          title: n.title,
          subtitle: `${n.type} · ${n.status}`,
          module: 'portal_editor',
          badge: 'Noticia',
        });
      }
    });

    if (can('departamental.ver') || can('departamental.publicacion_aprobar')) {
      deptProposals.forEach((p) => {
        if (!q || p.title.toLowerCase().includes(q) || p.targetEntity.toLowerCase().includes(q)) {
          hits.push({
            id: `dp-${p.id}`,
            title: p.title,
            subtitle: `Propuesta Dept. · ${p.targetEntity}`,
            module: 'departamental',
            badge: 'Departamental',
          });
        }
      });
      deptOversight.forEach((o) => {
        if (!q || o.title.toLowerCase().includes(q) || o.watchedEntity.toLowerCase().includes(q)) {
          hits.push({
            id: `do-${o.id}`,
            title: o.title,
            subtitle: `Veeduría · ${o.watchedEntity}`,
            module: 'departamental',
            badge: 'Departamental',
          });
        }
      });
      deptReports.forEach((r) => {
        if (!q || r.title.toLowerCase().includes(q) || r.reportPeriod.toLowerCase().includes(q)) {
          hits.push({
            id: `dr-${r.id}`,
            title: r.title,
            subtitle: `Informe · ${r.reportPeriod}`,
            module: 'departamental',
            badge: 'Departamental',
          });
        }
      });
    }

    commitments.forEach((c) => {
      if (!q || c.title.toLowerCase().includes(q) || (c.responsibleName || '').toLowerCase().includes(q)) {
        hits.push({
          id: `cm-${c.id}`,
          title: c.title,
          subtitle: `${c.status} · ${c.responsibleName || 'Sin responsable'}`,
          module: 'votaciones',
          badge: 'Compromiso',
        });
      }
    });

    ideas.forEach((i) => {
      if (!q || i.title.toLowerCase().includes(q) || (i.description || '').toLowerCase().includes(q)) {
        hits.push({
          id: `id-${i.id}`,
          title: i.title,
          subtitle: `${i.category} · ${i.status}`,
          module: 'buzon',
          badge: 'Iniciativa',
        });
      }
    });

    callsSurveys.forEach((cs) => {
      if (!q || cs.title.toLowerCase().includes(q) || cs.description.toLowerCase().includes(q)) {
        hits.push({
          id: `cs-${cs.id}`,
          title: cs.title,
          subtitle: `${cs.kind} · ${cs.status}`,
          module: 'encuestas',
          badge: 'Consulta',
        });
      }
    });

    templates.forEach((t) => {
      if (!q || t.title.toLowerCase().includes(q) || t.category.toLowerCase().includes(q)) {
        hits.push({
          id: `tpl-${t.id}`,
          title: t.title,
          subtitle: t.category,
          module: 'plantillas',
          badge: 'Plantilla',
        });
      }
    });

    issuedLetters.forEach((il) => {
      if (
        !q ||
        il.consecutive.toLowerCase().includes(q) ||
        il.subject.toLowerCase().includes(q) ||
        il.recipientName.toLowerCase().includes(q)
      ) {
        hits.push({
          id: `il-${il.id}`,
          title: `${il.consecutive} — ${il.subject}`,
          subtitle: `${il.recipientName || 'Sin destinatario'} · ${il.status}`,
          module: 'plantillas',
          badge: 'Oficio',
        });
      }
    });

    spreadsheets.forEach((sh) => {
      if (!q || sh.title.toLowerCase().includes(q) || (sh.description || '').toLowerCase().includes(q)) {
        hits.push({
          id: `sh-${sh.id}`,
          title: sh.title,
          subtitle: `${sh.rowsJson.length} filas · ${sh.columnsJson.length} columnas`,
          module: 'planillas',
          badge: 'Planilla',
        });
      }
    });

    workPlans.forEach((wp) => {
      if (
        !q ||
        wp.title.toLowerCase().includes(q) ||
        wp.axis.toLowerCase().includes(q) ||
        (wp.assigneeName || '').toLowerCase().includes(q)
      ) {
        hits.push({
          id: `wp-${wp.id}`,
          title: wp.title,
          subtitle: `${wp.axis} · ${wp.quarter} · ${wp.progress}%`,
          module: 'plan_trabajo',
          badge: 'Plan de trabajo',
        });
      }
    });

    certificates.forEach((cert) => {
      if (
        !q ||
        cert.recipientName.toLowerCase().includes(q) ||
        cert.verificationCode.toLowerCase().includes(q) ||
        cert.title.toLowerCase().includes(q)
      ) {
        hits.push({
          id: `cert-${cert.id}`,
          title: `${cert.verificationCode} — ${cert.recipientName}`,
          subtitle: `${cert.title} (${cert.periodLabel})${cert.revoked ? ' · Revocado' : ''}`,
          module: 'plan_trabajo',
          badge: 'Certificado',
        });
      }
    });

    internalAnnouncements.forEach((ann) => {
      if (!q || ann.title.toLowerCase().includes(q) || ann.body.toLowerCase().includes(q)) {
        hits.push({
          id: `ann-${ann.id}`,
          title: ann.title,
          subtitle: `Aviso ${ann.priority} · Por ${ann.authorName}`,
          module: 'encuestas',
          badge: 'Aviso interno',
        });
      }
    });

    if (can('buzon.ver')) {
      contactMessages.forEach((msg) => {
        if (
          !q ||
          msg.subject.toLowerCase().includes(q) ||
          msg.senderName.toLowerCase().includes(q) ||
          (msg.category || '').toLowerCase().includes(q)
        ) {
          hits.push({
            id: `msg-${msg.id}`,
            title: msg.subject,
            subtitle: `${msg.senderName} · ${msg.status}`,
            module: 'encuestas',
            badge: 'Buzón',
          });
        }
      });
    }

    agendaEvents.forEach((ev) => {
      if (
        !q ||
        ev.title.toLowerCase().includes(q) ||
        (ev.description || '').toLowerCase().includes(q) ||
        (ev.location || '').toLowerCase().includes(q) ||
        ev.dateIso.includes(q)
      ) {
        hits.push({
          id: `ag-${ev.id}`,
          title: ev.title,
          subtitle: `${ev.dateIso} ${ev.startTime || ''} · ${ev.location || 'Agenda CMJ'}`,
          module: 'agenda',
          badge: 'Agenda',
        });
      }
    });

    return hits.slice(0, 18);
  }, [
    searchQuery,
    visibleNav,
    publicCouncilors,
    sessions,
    actas,
    votes,
    documents,
    newsEvents,
    commitments,
    ideas,
    callsSurveys,
    templates,
    workPlans,
    certificates,
    internalAnnouncements,
    contactMessages,
    deptProposals,
    deptOversight,
    deptReports,
    issuedLetters,
    spreadsheets,
    agendaEvents,
    can,
  ]);

  return (
    <PermissionProvider
      uid={uid}
      roleLabel={roleLabel}
      coordinatorCommissionIds={computedCoordinatorIds}
      grantedPermissions={myActiveGrants}
      rolePermissionOverrides={rolePermissionOverrides}
      effectivePermissions={effectivePermissions}
      onRequestPermission={handleOpenRequestPermission}
    >
      <div className="min-h-screen overflow-x-clip bg-[var(--cmj-bg)] text-[var(--cmj-text)] flex transition-colors duration-300">
        <PrivateSidebar
          visibleGroups={visibleGroups}
          activeModule={activeModule}
          collapsedGroups={collapsedGroups}
          pendingApprovalsForMe={pendingApprovalsForMe}
          liveChatUnread={liveChatUnread}
          surveysPendingCount={surveysPendingCount}
          unverifiedUsersCount={unverifiedUsersCount}
          roleLabel={roleLabel}
          mobileOpen={mobileSidebarOpen}
          onSelectModule={setActiveModule}
          onToggleGroup={handleToggleGroup}
          onCloseMobile={handleCloseMobileSidebar}
          onOpenSearch={handleOpenSearch}
          onGoPublic={onGoPublic}
          onOpenPasswordChange={onOpenPasswordChange}
          onSignOut={onSignOut}
        />

        <div className="flex-1 flex flex-col min-w-0">
          <PrivateHeader
            activeModuleLabel={activeModuleLabel}
            fullName={fullName}
            roleLabel={roleLabel}
            commissionAccentColor={commissionAccentColor}
            inSession={inSession}
            photoUrl={profile?.photoUrl}
            photoThumbUrl={profile?.photoThumbUrl}
            photoMediumUrl={profile?.photoMediumUrl}
            verificado={profile?.verificado}
            darkMode={darkMode}
            notifications={notifications}
            hasUnreadDbNotifications={portalNotifications.some((n) => !n.read)}
            notificationsOpen={notificationsOpen}
            onOpenMobileSidebar={handleOpenMobileSidebar}
            onOpenSearch={handleOpenSearch}
            onToggleNotifications={handleToggleNotifications}
            onCloseNotifications={handleCloseNotifications}
            onMarkAllNotificationsRead={handleMarkAllNotificationsRead}
            onNotificationClick={handleNotificationClick}
            onToggleDarkMode={onToggleDarkMode}
            onOpenPasswordChange={onOpenPasswordChange}
            onOpenProfile={handleOpenProfile}
          />

          <main
            className={`flex-1 min-w-0 overflow-x-clip max-w-[1360px] w-full mx-auto ${
              activeModule === 'chat'
                ? 'p-2 sm:p-4 lg:p-5 pb-20 lg:pb-5'
                : 'p-4 sm:p-6 lg:p-8 pb-24 lg:pb-8'
            }`}
          >
            <ModuleErrorBoundary key={activeModule} moduleName={activeModule}>
              <AnimatePresence mode="wait">
                <motion.div
                  key={activeModule}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -4 }}
                  transition={{ duration: 0.16, ease: 'easeOut' }}
                >
                  <Suspense fallback={<ModuleLoadingFallback />}>
                    {activeModule === 'resumen' && (
                      <CustomizableDashboard
                        uid={uid}
                        fullName={fullName}
                        roleLabel={roleLabel}
                        commissionId={commissionId}
                        affiliationType={profile?.affiliationType}
                        affiliationName={profile?.affiliationName}
                        mustChangePassword={Boolean(privateRecord?.mustChangePassword)}
                        commissions={commissions}
                        commissionTasks={commissionTasks}
                        commitments={commitments}
                        sessions={sessions}
                        attendanceRecords={attendanceRecords}
                        actas={actas}
                        votes={votes}
                        newsEvents={newsEvents}
                        documents={documents}
                        galleryItems={galleryItems}
                        workPlans={workPlans}
                        contactMessages={contactMessages}
                        callsSurveys={callsSurveys}
                        internalAnnouncements={internalAnnouncements}
                        certificates={certificates}
                        ideas={ideas}
                        agendaEvents={agendaEvents}
                        agendaRsvps={agendaRsvps}
                        permissionRequests={permissionRequests}
                        chatUnreadCount={liveChatUnread}
                        auditLogs={auditLogs}
                        publicCouncilors={publicCouncilors}
                        roleTerms={roleTerms}
                        onNavigate={setActiveModule}
                        onOpenPasswordChange={onOpenPasswordChange}
                      />
                    )}

                    {activeModule === 'usuarios' && can('usuarios.ver') && (
                      <UsersAndBoardModule
                        uid={uid}
                        actorName={fullName}
                        actorRoleLabel={roleLabel}
                        commissions={commissions}
                        publicCouncilors={publicCouncilors}
                        privateCouncilors={privateCouncilors}
                        grantedPermissions={grantedPermissions}
                        roleTerms={roleTerms}
                      />
                    )}

                    {activeModule === 'comisiones' && (
                      <CommissionsModule
                        uid={uid}
                        actorName={fullName}
                        actorRoleLabel={roleLabel}
                        accessTier={accessTier}
                        myCommissionId={commissionId}
                        commissions={commissions}
                        commissionTasks={commissionTasks}
                        publicCouncilors={publicCouncilors}
                        documents={documents}
                        galleryItems={galleryItems}
                        sessions={sessions}
                        attendanceRecords={attendanceRecords}
                        actas={actas}
                        commitments={commitments}
                        workPlans={workPlans}
                        roleTerms={roleTerms}
                        preselectedCommissionId={preselectedCommissionId}
                        onClearPreselectedCommission={handleClearPreselectedCommission}
                        onOpenDocuments={handleOpenDocumentsModule}
                        onEmitLetter={handleOpenLetterComposer}
                        onOpenChatRoom={handleOpenChatRoom}
                        onScheduleAgenda={handleScheduleAgenda}
                        onNavigateModule={setActiveModule}
                      />
                    )}

                    {activeModule === 'sesiones' && (
                      <SessionsModule
                        uid={uid}
                        actorName={fullName}
                        actorRoleLabel={roleLabel}
                        accessTier={accessTier}
                        sessions={sessions}
                        attendanceRecords={attendanceRecords}
                        attendanceHistory={attendanceHistory}
                        actas={actas}
                        commissions={commissions}
                        publicCouncilors={publicCouncilors}
                        roleTerms={roleTerms}
                        sessionAgendaProposals={sessionAgendaProposals}
                        onOpenActas={handleOpenActasFromSession}
                        onEmitCitationLetter={handleOpenLetterComposer}
                        onOpenSpreadsheets={handleOpenSpreadsheetsModule}
                      />
                    )}

                    {activeModule === 'actas' && (
                      <ActasModule
                        uid={uid}
                        actorName={fullName}
                        actorRoleLabel={roleLabel}
                        accessTier={accessTier}
                        actas={actas}
                        sessions={sessions}
                        attendanceRecords={attendanceRecords}
                        votes={votes}
                        commitments={commitments}
                        commissions={commissions}
                        publicCouncilors={publicCouncilors}
                        roleTerms={roleTerms}
                        preselectedSessionId={preselectedSessionForActa}
                        preselectedActaId={preselectedActaId}
                        onClearPreselectedSession={handleClearPreselectedSession}
                        onEmitLetter={handleOpenLetterComposer}
                        onOpenDocuments={handleOpenDocumentsModule}
                      />
                    )}

                    {activeModule === 'votaciones' && (
                      <VotesAndCommitmentsModule
                        uid={uid}
                        actorName={fullName}
                        actorRoleLabel={roleLabel}
                        accessTier={accessTier}
                        commissions={commissions}
                        sessions={sessions}
                        actas={actas}
                        publicCouncilors={publicCouncilors}
                        votes={votes}
                        commitments={commitments}
                        roleTerms={roleTerms}
                        onEmitAgreementLetter={handleOpenLetterComposer}
                      />
                    )}

                    {activeModule === 'planillas' && (
                      <SpreadsheetsModule
                        uid={uid}
                        actorName={fullName}
                        actorRoleLabel={roleLabel}
                        commissions={commissions}
                        commissionTasks={commissionTasks}
                        publicCouncilors={publicCouncilors}
                        privateCouncilors={privateCouncilors}
                        sessions={sessions}
                        attendanceRecords={attendanceRecords}
                        actas={actas}
                        votes={votes}
                        commitments={commitments}
                        workPlans={workPlans}
                        callsSurveys={callsSurveys}
                        ideas={ideas}
                        spreadsheets={spreadsheets}
                        roleTerms={roleTerms}
                      />
                    )}

                    {activeModule === 'documentos' && (
                      <DocumentsAndArchiveModule
                        uid={uid}
                        actorName={fullName}
                        actorRoleLabel={roleLabel}
                        accessTier={accessTier}
                        commissions={commissions}
                        documents={documents}
                        documentShares={documentShares}
                        actas={actas}
                        sessions={sessions}
                        votes={votes}
                        commitments={commitments}
                        workPlans={workPlans}
                        ideas={ideas}
                        issuedLetters={issuedLetters}
                        publicCouncilors={publicCouncilors}
                        roleTerms={roleTerms}
                        filterPrefill={documentsPrefill}
                        onClearFilterPrefill={handleClearDocumentsPrefill}
                        onOpenLetterForDoc={handleOpenLetterComposer}
                      />
                    )}

                    {activeModule === 'encuestas' && (
                      <SurveysAndMessagesModule
                        uid={uid}
                        actorName={fullName}
                        actorRoleLabel={roleLabel}
                        accessTier={accessTier}
                        callsSurveys={callsSurveys}
                        contactMessages={contactMessages}
                        publicCouncilors={publicCouncilors}
                        roleTerms={roleTerms}
                        commissions={commissions}
                        internalAnnouncements={internalAnnouncements}
                      />
                    )}

                    {activeModule === 'agenda' && (
                      <AgendaCalendarModule
                        uid={uid}
                        agendaEvents={agendaEvents}
                        agendaRsvps={agendaRsvps}
                        sessions={sessions}
                        newsEvents={newsEvents}
                        commitments={commitments}
                        votes={votes}
                        callsSurveys={callsSurveys}
                        actas={actas}
                        commissions={commissions}
                        publicCouncilors={publicCouncilors}
                        roleTerms={roleTerms}
                        prefill={agendaPrefill}
                        onClearPrefill={handleClearAgendaPrefill}
                        onNavigateModule={setActiveModule}
                        onOpenActas={(aid) => handleOpenActasFromSession('', aid)}
                      />
                    )}

                    {activeModule === 'buzon' && (
                      <IdeasBankModule
                        uid={uid}
                        actorName={fullName}
                        actorRoleLabel={roleLabel}
                        accessTier={accessTier}
                        commissions={commissions}
                        ideas={ideas}
                        sessions={sessions}
                        publicCouncilors={publicCouncilors}
                        roleTerms={roleTerms}
                        onOpenSpreadsheets={handleOpenSpreadsheetsModule}
                      />
                    )}

                    {activeModule === 'plantillas' && (
                      <LetterTemplatesModule
                        uid={uid}
                        actorName={fullName}
                        actorRoleLabel={roleLabel}
                        accessTier={accessTier}
                        templates={templates}
                        issuedLetters={issuedLetters}
                        spreadsheets={spreadsheets}
                        commissions={commissions}
                        publicCouncilors={publicCouncilors}
                        privateCouncilors={privateCouncilors}
                        roleTerms={roleTerms}
                        prefill={letterPrefill}
                        onClearPrefill={handleClearLetterPrefill}
                        onOpenDocumentBySearch={(q) => handleOpenDocumentsModule({ search: q })}
                      />
                    )}

                    {activeModule === 'plan_trabajo' && (
                      <WorkPlanAndCertsModule
                        uid={uid}
                        actorName={fullName}
                        commissions={commissions}
                        workPlans={workPlans}
                        publicCouncilors={publicCouncilors}
                        roleTerms={roleTerms}
                        certificates={certificates}
                        sessions={sessions}
                        ideas={ideas}
                        onOpenDocuments={handleOpenDocumentsModule}
                        onOpenSpreadsheets={handleOpenSpreadsheetsModule}
                      />
                    )}

                    {activeModule === 'auditoria' && can('auditoria.ver') && (
                      <AuditLogModule
                        auditLogs={auditLogs}
                        publicCouncilors={publicCouncilors}
                        roleTerms={roleTerms}
                      />
                    )}

                    {activeModule === 'permisos' && (
                      <PermissionsModule
                        uid={uid}
                        roleLabel={roleLabel}
                        commissions={commissions}
                        publicCouncilors={publicCouncilors}
                        privateCouncilors={privateCouncilors}
                        permissionRequests={permissionRequests}
                        permissionApprovalSteps={permissionApprovalSteps}
                        grantedPermissions={grantedPermissions}
                        rolePermissionOverrides={rolePermissionOverrides}
                        roleChangeHistory={roleChangeHistory}
                        roleTerms={roleTerms}
                        prefill={permissionPrefill}
                        onClearPrefill={handleClearPrefill}
                      />
                    )}

                    {activeModule === 'portal_editor' && (
                      <PortalEditorModule
                        uid={uid}
                        actorName={fullName}
                        actorRoleLabel={roleLabel}
                        settings={settings}
                        customThemes={customThemes}
                        themeSchedules={themeSchedules}
                        commissions={commissions}
                        newsEvents={newsEvents}
                        galleryItems={galleryItems}
                        galleryAlbums={galleryAlbums}
                      />
                    )}

                    {activeModule === 'departamental' &&
                      (can('departamental.ver') || can('departamental.publicacion_aprobar')) && (
                        <DepartamentalModule
                          uid={uid}
                          actorName={fullName}
                          actorRoleLabel={roleLabel}
                          commissions={commissions}
                          deptProposals={deptProposals}
                          deptOversight={deptOversight}
                          deptReports={deptReports}
                          publicCouncilors={publicCouncilors}
                          roleTerms={roleTerms}
                        />
                      )}

                    {activeModule === 'chat' && can('chat.usar') && (
                      <ChatModule
                        uid={uid}
                        roleLabel={roleLabel}
                        canModerate={can('chat.moderar')}
                        publicCouncilors={publicCouncilors}
                        commissions={commissions}
                        initialRoomId={chatTargetRoomId}
                        onClearInitialRoom={handleClearInitialRoom}
                        onUnreadTotalChange={handleChatUnreadChange}
                        onNavigateModule={setActiveModule}
                        onOpenCommission={handleOpenCommissionModule}
                      />
                    )}

                    {activeModule === 'gestion_juvenil' && <CivicProgramsAdminModule />}

                    {activeModule === 'workspace' && (
                      <GoogleWorkspaceModule
                        actas={actas}
                        portalEmail={email}
                        portalRoleLabel={roleLabel}
                        initialTab={workspaceInitialTab}
                      />
                    )}

                    {activeModule === 'guia' && (
                      <RoleGuideModule
                        roleLabel={roleLabel}
                        onNavigateModule={setActiveModule}
                        rolePermissionOverrides={rolePermissionOverrides}
                      />
                    )}
                  </Suspense>
                </motion.div>
              </AnimatePresence>
            </ModuleErrorBoundary>
          </main>
        </div>

        <PrivateMobileNav
          items={mobileQuickItems}
          activeModule={activeModule}
          liveChatUnread={liveChatUnread}
          surveysPendingCount={surveysPendingCount}
          onSelectModule={setActiveModule}
          onOpenMenu={handleOpenMobileSidebar}
        />

        <OfflineIndicator />

        <GlobalSearchModal
          open={searchOpen}
          query={searchQuery}
          hits={searchHits}
          onQueryChange={setSearchQuery}
          onSelect={setActiveModule}
          onClose={handleCloseSearch}
        />

        <MyProfileModal
          open={profileModalOpen}
          uid={uid}
          email={email}
          fullName={fullName}
          canEditCommission={can('usuarios.editar')}
          inSession={inSession}
          profile={profile}
          privateRecord={privateRecord}
          commissions={commissions}
          commissionId={commissionId}
          onClose={handleCloseProfile}
          onOpenWorkspaceSecurity={() => {
            setWorkspaceInitialTab('seguridad');
            setActiveModule('workspace');
            setProfileModalOpen(false);
          }}
        />
      </div>
    </PermissionProvider>
  );
}
export default PrivatePortal;
