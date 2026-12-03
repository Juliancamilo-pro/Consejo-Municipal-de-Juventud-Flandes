import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  Download,
  Eye,
  EyeOff,
  FolderKanban,
  RotateCcw,
  SlidersHorizontal,
  Vote,
  X,
} from 'lucide-react';
import { ApiRequestError, apiRequest } from '../../lib/apiClient';
import { computeCouncilorAttendanceStats } from '../../lib/attendanceUtils';
import { exportStyledWorkbook } from '../../lib/excelExport';
import { buildCleanExportFileName } from '../../lib/exportSignatures';
import type {
  AffiliationType,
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
  DashboardPreferences,
  DashboardWidgetId,
  GalleryItem,
  IdeaItem,
  InternalAnnouncement,
  NewsEvent,
  PortalActa,
  PortalDocument,
  PrivateModule,
  PublicCouncilor,
  RoleLabel,
  RoleTerm,
  WorkPlanItem,
} from '../../types/cmj';
import { useToast } from '../ToastProvider';
import { AnimatedCounter } from '../ui/AnimatedPrimitives';
import { usePermissions } from './PermissionGate';
import {
  ChatUnreadWidget,
  CitizenCasesWidget,
  CommissionsActivityWidget,
  CommitmentsWidget,
  DashboardWidgetCard,
  NotificationsWidget,
  RecentActivityWidget,
  RoleQuickActionsWidget,
  SessionsWidget,
  WIDGET_META,
} from './dashboard/DashboardWidgets';

const DEFAULT_PREFS: DashboardPreferences = {
  order: [
    'role_panel',
    'chat_unread',
    'commitments',
    'sessions',
    'citizen_cases',
    'notifications',
    'commissions_activity',
    'recent_activity',
  ],
  hidden: [],
  density: 'comodo',
};

function mergeSavedPrefs(raw: string | null): DashboardPreferences {
  if (!raw) return DEFAULT_PREFS;
  try {
    const parsed = JSON.parse(raw) as Partial<DashboardPreferences>;
    if (!Array.isArray(parsed.order)) return DEFAULT_PREFS;
    const validSet = new Set(Object.keys(WIDGET_META) as DashboardWidgetId[]);
    const normalizedOrder = parsed.order.filter((id): id is DashboardWidgetId =>
      validSet.has(id as DashboardWidgetId)
    );
    const missing = DEFAULT_PREFS.order.filter((id) => !normalizedOrder.includes(id));
    const hidden = Array.isArray(parsed.hidden)
      ? parsed.hidden.filter((id): id is DashboardWidgetId =>
          validSet.has(id as DashboardWidgetId)
        )
      : [];
    return {
      order: [...normalizedOrder, ...missing],
      hidden,
      density: parsed.density === 'compacto' ? 'compacto' : 'comodo',
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

export function CustomizableDashboard({
  uid,
  fullName,
  roleLabel,
  commissionId,
  affiliationType,
  affiliationName,
  mustChangePassword,
  commissions,
  commissionTasks,
  commitments,
  sessions,
  attendanceRecords = [],
  actas = [],
  votes,
  newsEvents,
  documents,
  galleryItems,
  workPlans,
  contactMessages,
  callsSurveys = [],
  internalAnnouncements = [],
  certificates = [],
  ideas = [],
  chatUnreadCount = 0,
  auditLogs = [],
  publicCouncilors = [],
  roleTerms = [],
  onNavigate,
  onOpenPasswordChange,
}: {
  uid: string;
  fullName: string;
  roleLabel: RoleLabel;
  commissionId: string;
  affiliationType?: AffiliationType;
  affiliationName?: string;
  mustChangePassword: boolean;
  commissions: Commission[];
  commissionTasks: CommissionTask[];
  commitments: Commitment[];
  sessions: CouncilSession[];
  attendanceRecords?: AttendanceRecord[];
  actas?: PortalActa[];
  votes: CouncilVote[];
  newsEvents: NewsEvent[];
  documents: PortalDocument[];
  galleryItems: GalleryItem[];
  workPlans: WorkPlanItem[];
  contactMessages: ContactMessage[];
  callsSurveys?: CallOrSurvey[];
  internalAnnouncements?: InternalAnnouncement[];
  certificates?: CertificateRecord[];
  ideas?: IdeaItem[];
  chatUnreadCount?: number;
  auditLogs?: AuditLog[];
  publicCouncilors?: PublicCouncilor[];
  roleTerms?: RoleTerm[];
  onNavigate: (mod: PrivateModule) => void;
  onOpenPasswordChange: () => void;
}) {
  const { showToast } = useToast();
  const { can } = usePermissions();
  const storageKey = `cmj_dashboard_prefs_${uid}`;

  const [prefs, setPrefs] = useState<DashboardPreferences>(() => {
    try {
      return mergeSavedPrefs(localStorage.getItem(storageKey));
    } catch {
      return DEFAULT_PREFS;
    }
  });

  const [customizing, setCustomizing] = useState(false);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(prefs));
    } catch {
      // ignore
    }
  }, [prefs, storageKey]);

  const canEditAllCommitments = can('compromisos.editar_todos');
  const canUpdateOwnCommitment = can('compromisos.actualizar_propio');
  const canExportSummary = can('planillas.exportar') || can('comision.reportes_exportar');
  const canUseChat = can('chat.usar');
  const canViewAudit = can('auditoria.ver');
  const canVote = roleLabel !== 'Administrador técnico' && can('votaciones.votar');
  const myCommission = commissions.find((c) => c.id === commissionId);
  const visibleWidgets = prefs.order.filter((id) => !prefs.hidden.includes(id));

  const pendingMyVotes = useMemo(() => {
    if (!canVote) return [];
    return votes.filter(
      (v) =>
        v.status === 'abierta' &&
        !v.voterUids.includes(uid) &&
        (!v.eligibleRoles || v.eligibleRoles.length === 0 || v.eligibleRoles.includes(roleLabel))
    );
  }, [votes, canVote, uid, roleLabel]);

  const moveWidget = (id: DashboardWidgetId, dir: -1 | 1) => {
    setPrefs((prev) => {
      const idx = prev.order.indexOf(id);
      const targetIdx = idx + dir;
      if (idx < 0 || targetIdx < 0 || targetIdx >= prev.order.length) return prev;
      const next = [...prev.order];
      const [item] = next.splice(idx, 1);
      next.splice(targetIdx, 0, item);
      return { ...prev, order: next };
    });
  };

  const toggleVisibility = (id: DashboardWidgetId) => {
    setPrefs((prev) => {
      const isHidden = prev.hidden.includes(id);
      return {
        ...prev,
        hidden: isHidden ? prev.hidden.filter((x) => x !== id) : [...prev.hidden, id],
      };
    });
  };

  const myCommitments = useMemo(() => {
    const mine = commitments.filter((c) => c.responsibleUid === uid);
    if (mine.length > 0) return mine;
    if (canEditAllCommitments) return commitments.slice(0, 5);
    if (!commissionId) return [];
    return commitments.filter((c) => c.commissionId === commissionId).slice(0, 5);
  }, [commitments, uid, canEditAllCommitments, commissionId]);

  const upcomingSessions = useMemo(
    () => sessions.filter((s) => s.status !== 'finalizada').slice(0, 4),
    [sessions]
  );

  const myAttendanceRate = useMemo(
    () => computeCouncilorAttendanceStats(uid, sessions, attendanceRecords).pct,
    [sessions, attendanceRecords, uid]
  );

  const commissionMetrics = useMemo(
    () =>
      commissions
        .slice()
        .sort((a, b) => a.number - b.number)
        .map((comm) => {
          const commTasks = commissionTasks.filter((t) => t.commissionId === comm.id);
          const commPlans = workPlans.filter((w) => w.commissionId === comm.id);
          let avgProgress = 0;
          if (commTasks.length > 0) {
            const doneScore = commTasks.reduce(
              (acc, t) => acc + (t.status === 'hecha' ? 100 : t.status === 'en_curso' ? 50 : 0),
              0
            );
            avgProgress = Math.round(doneScore / commTasks.length);
          } else if (commPlans.length > 0) {
            avgProgress = Math.round(
              commPlans.reduce((acc, w) => acc + (w.progress || 0), 0) / commPlans.length
            );
          }
          const evidCount = galleryItems.filter((g) => g.commissionId === comm.id).length;
          return {
            comm,
            tasksCount: commTasks.length,
            doneCount: commTasks.filter((t) => t.status === 'hecha').length,
            plansCount: commPlans.length,
            evidCount,
            avgProgress,
          };
        }),
    [commissions, commissionTasks, workPlans, galleryItems]
  );

  const unreadAnnouncements = useMemo(
    () => internalAnnouncements.filter((a) => !a.readByUids?.includes(uid)),
    [internalAnnouncements, uid]
  );

  const openInternalSurveys = useMemo(
    () =>
      callsSurveys.filter(
        (cs) => cs.status === 'abierta' && cs.audienceType && cs.audienceType !== 'publico'
      ),
    [callsSurveys]
  );

  const myCertificatesCount = useMemo(
    () => certificates.filter((c) => c.recipientUid === uid && !c.revoked).length,
    [certificates, uid]
  );

  const notifications = useMemo(() => {
    const list: {
      id: string;
      title: string;
      detail: string;
      actionLabel: string;
      onClick: () => void;
    }[] = [];

    if (mustChangePassword) {
      list.push({
        id: 'pwd',
        title: 'Actualiza tu contraseña inicial',
        detail: 'Por seguridad, cambia la contraseña inicial usando el código de invitación.',
        actionLabel: 'Cambiar ahora',
        onClick: onOpenPasswordChange,
      });
    }

    const pendingVotes = votes.filter(
      (v) => v.status === 'abierta' && !v.voterUids.includes(uid)
    );
    pendingVotes.forEach((v) => {
      list.push({
        id: `vote-${v.id}`,
        title: `Votación abierta: ${v.title}`,
        detail: `Fecha límite: ${v.deadline || v.closesAt || 'Por definir'}`,
        actionLabel: 'Votar',
        onClick: () => onNavigate('votaciones'),
      });
    });

    if (can('noticias.publicar')) {
      const pendingNews = newsEvents.filter((n) => n.status === 'pendiente');
      if (pendingNews.length > 0) {
        list.push({
          id: 'pres-news',
          title: `${pendingNews.length} publicación(es) esperando aprobación`,
          detail: 'Revisa y aprueba las noticias propuestas por las comisiones.',
          actionLabel: 'Revisar',
          onClick: () => onNavigate('portal_editor'),
        });
      }
    }

    if (can('documentos.aprobar')) {
      const unapprovedDocs = documents.filter((d) => !d.approvedByPresidente);
      if (unapprovedDocs.length > 0) {
        list.push({
          id: 'pres-docs',
          title: `${unapprovedDocs.length} documento(s) sin aprobación`,
          detail: 'Aprueba actas y oficios para su archivo o publicación.',
          actionLabel: 'Aprobar',
          onClick: () => onNavigate('documentos'),
        });
      }
    }

    if (can('actas.aprobar')) {
      const reviewActas = actas.filter((a) => a.status === 'revision');
      if (reviewActas.length > 0) {
        list.push({
          id: 'actas-review',
          title: `${reviewActas.length} acta(s) esperan aprobación`,
          detail: `Revisa y aprueba ${reviewActas[0].consecutive} para habilitar firma digital.`,
          actionLabel: 'Revisar actas',
          onClick: () => onNavigate('actas'),
        });
      }
    }

    if (can('actas.firmar')) {
      const unsignedActas = actas.filter(
        (a) => a.status === 'aprobada' && !a.signatures.some((s) => s.uid === uid)
      );
      if (unsignedActas.length > 0) {
        list.push({
          id: 'actas-sign',
          title: `${unsignedActas.length} acta(s) esperan tu firma`,
          detail: `${unsignedActas[0].consecutive} — ${unsignedActas[0].title}`,
          actionLabel: 'Firmar acta',
          onClick: () => onNavigate('actas'),
        });
      }
    }

    if (can('sesiones.asistencia_gestionar')) {
      const pendingExcusesCount = sessions.reduce(
        (sum, s) =>
          sum +
          Object.values(s.excuses || {}).filter(
            (ex) => (ex.status || 'pendiente') === 'pendiente'
          ).length,
        0
      );
      if (pendingExcusesCount > 0) {
        list.push({
          id: 'session-excuses',
          title: `${pendingExcusesCount} excusa(s) de asistencia por revisar`,
          detail: 'Aprueba o rechaza las justificaciones radicadas en Sesiones.',
          actionLabel: 'Gestionar',
          onClick: () => onNavigate('sesiones'),
        });
      }
    }

    if (can('buzon.ver')) {
      const unreadMsgs = contactMessages.filter((m) => m.status === 'nuevo');
      if (unreadMsgs.length > 0) {
        list.push({
          id: 'msgs',
          title: `${unreadMsgs.length} mensaje(s) ciudadano(s) sin responder`,
          detail: 'Jóvenes y ciudadanos escribieron desde el buzón público.',
          actionLabel: 'Ver mensajes',
          onClick: () => onNavigate('encuestas'),
        });
      }
    }

    if (unreadAnnouncements.length > 0) {
      list.push({
        id: 'internal-announcements',
        title: `${unreadAnnouncements.length} aviso(s) internos sin confirmar lectura`,
        detail: unreadAnnouncements[0].title,
        actionLabel: 'Leer avisos',
        onClick: () => onNavigate('encuestas'),
      });
    }

    if (openInternalSurveys.length > 0) {
      list.push({
        id: 'internal-surveys',
        title: `${openInternalSurveys.length} consulta(s) internas abiertas`,
        detail: openInternalSurveys[0].title,
        actionLabel: 'Responder',
        onClick: () => onNavigate('encuestas'),
      });
    }

    if (can('usuarios.editar')) {
      const pendingVerify = publicCouncilors.filter(
        (c) => c.active && !c.verificado && c.roleLabel !== 'Administrador técnico'
      );
      if (pendingVerify.length > 0) {
        list.push({
          id: 'verify-users',
          title: `${pendingVerify.length} cuenta(s) nuevas esperando verificación`,
          detail: `${pendingVerify[0].fullName} — Verifica en 1 clic en Usuarios y Mesa.`,
          actionLabel: 'Verificar',
          onClick: () => onNavigate('usuarios'),
        });
      }
    }

    if (list.length === 0) {
      list.push({
        id: 'clear',
        title: 'Todo al día',
        detail: 'No tienes votaciones pendientes ni alertas urgentes en este momento.',
        actionLabel: 'Ver agenda',
        onClick: () => onNavigate('agenda'),
      });
    }

    return list;
  }, [
    mustChangePassword,
    votes,
    uid,
    newsEvents,
    documents,
    actas,
    sessions,
    can,
    contactMessages,
    unreadAnnouncements,
    openInternalSurveys,
    publicCouncilors,
    onNavigate,
    onOpenPasswordChange,
  ]);

  const handleToggleCommitmentDone = async (c: Commitment) => {
    const nextStatus = c.status === 'cumplido' ? 'en_progreso' : 'cumplido';
    const nextProgress = nextStatus === 'cumplido' ? 100 : 50;
    try {
      await apiRequest(`/api/commitments/${encodeURIComponent(c.id)}`, {
        method: 'PATCH',
        body: {
          status: nextStatus,
          progress: nextProgress,
        },
      });
      showToast(
        nextStatus === 'cumplido' ? 'Compromiso marcado como cumplido' : 'Compromiso reabierto',
        'success'
      );
    } catch (err) {
      const msg =
        err instanceof ApiRequestError ? err.message : 'No se pudo actualizar el compromiso';
      showToast(msg, 'error');
    }
  };

  const handleExportExecutiveSummary = async () => {
    setExporting(true);
    try {
      await exportStyledWorkbook({
        fileName: buildCleanExportFileName('Resumen-Ejecutivo', 'xlsx'),
        reportTitle: 'Resumen Ejecutivo de Gestión CMJ',
        moduleName: 'Tablero Principal',
        generatedBy: `${fullName} (${roleLabel})`,
        includeSummarySheet: true,
        signatures: {
          scope: 'cmj',
          roleTerms,
          publicCouncilors,
          commissions,
        },
        sheets: [
          {
            name: 'Avance Comisiones',
            title: 'Avance de Comisiones 1 a 5',
            columns: [
              { key: 'numero', header: 'No.', type: 'integer', minWidth: 8 },
              { key: 'nombre', header: 'Comisión', type: 'text', minWidth: 28, maxWidth: 42, wrap: true },
              { key: 'coordinador', header: 'Coordinador(a)', type: 'text', minWidth: 20 },
              { key: 'tareas', header: 'Tareas', type: 'integer', minWidth: 11 },
              { key: 'completadas', header: 'Completadas', type: 'integer', minWidth: 13 },
              { key: 'evidencias', header: 'Evidencias', type: 'integer', minWidth: 12 },
              { key: 'avance', header: 'Avance %', type: 'percent', minWidth: 12 },
            ],
            rows: commissionMetrics.map((m) => ({
              numero: m.comm.number,
              nombre: m.comm.name,
              coordinador: m.comm.coordinatorName || 'Por asignar',
              tareas: m.tasksCount,
              completadas: m.doneCount,
              evidencias: m.evidCount,
              avance: m.avgProgress / 100,
            })),
          },
          {
            name: 'Compromisos',
            title: 'Seguimiento de Compromisos Plenaria',
            columns: [
              { key: 'titulo', header: 'Compromiso', type: 'text', minWidth: 28, maxWidth: 44, wrap: true },
              { key: 'responsable', header: 'Responsable', type: 'text', minWidth: 20 },
              { key: 'comision', header: 'Comisión', type: 'text', minWidth: 22 },
              { key: 'fechaLimite', header: 'Fecha Límite', type: 'date', minWidth: 14 },
              { key: 'estado', header: 'Estado', type: 'text', minWidth: 14 },
              { key: 'avance', header: 'Avance %', type: 'percent', minWidth: 12 },
            ],
            rows: commitments.map((c) => ({
              titulo: c.title,
              responsable: c.responsibleName,
              comision:
                commissions.find((cm) => cm.id === c.commissionId)?.name || 'Plenaria / General',
              fechaLimite: c.dueDate || '',
              estado: c.status.replace('_', ' '),
              avance: (c.progress || 0) / 100,
            })),
          },
          {
            name: 'Sesiones',
            title: 'Historial y Programación de Sesiones',
            columns: [
              { key: 'fecha', header: 'Fecha', type: 'date', minWidth: 13 },
              { key: 'titulo', header: 'Sesión', type: 'text', minWidth: 26, maxWidth: 40, wrap: true },
              { key: 'tipo', header: 'Tipo', type: 'text', minWidth: 14 },
              { key: 'lugar', header: 'Lugar', type: 'text', minWidth: 20 },
              { key: 'estado', header: 'Estado', type: 'text', minWidth: 13 },
              { key: 'asistentes', header: 'Presentes', type: 'integer', minWidth: 12 },
            ],
            rows: sessions.map((s) => ({
              fecha: s.dateIso,
              titulo: s.title,
              tipo: s.sessionType,
              lugar: s.location,
              estado: s.status.replace('_', ' '),
              asistentes: Object.values(s.attendance || {}).filter(
                (st) => st === 'presente' || st === 'tarde'
              ).length,
            })),
          },
          {
            name: 'Votaciones',
            title: 'Mociones y Decisiones',
            columns: [
              { key: 'titulo', header: 'Moción / Votación', type: 'text', minWidth: 28, maxWidth: 42, wrap: true },
              { key: 'modalidad', header: 'Modalidad', type: 'text', minWidth: 13 },
              { key: 'estado', header: 'Estado', type: 'text', minWidth: 12 },
              { key: 'votos', header: 'Votantes', type: 'integer', minWidth: 11 },
              { key: 'resultado', header: 'Resultado', type: 'text', minWidth: 26, wrap: true },
            ],
            rows: votes.map((v) => ({
              titulo: v.title,
              modalidad: v.voteMode || 'nominal',
              estado: v.status,
              votos: v.voterUids.length,
              resultado: v.resultSummary || 'En curso',
            })),
          },
        ],
      });
      showToast('Resumen Ejecutivo exportado en Excel (.xlsx)', 'success');
    } catch {
      showToast('No se pudo exportar el resumen ejecutivo', 'error');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
        <div className="min-w-0">
          <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
            {roleLabel} · {myCommission ? myCommission.name : 'Sin comisión asignada'}
            {affiliationType && (
              <>
                {' · '}
                {affiliationType === 'partido'
                  ? 'Partido político'
                  : affiliationType === 'fundacion'
                  ? 'Fundación / Org.'
                  : 'Independiente'}
                {affiliationName ? ` (${affiliationName})` : ''}
              </>
            )}
          </p>
          <h1 className="mt-1 text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            Hola, {fullName}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            {roleLabel === 'Presidente'
              ? 'Convoca sesiones, aprueba actas, oficios y publicaciones, y supervisa indicadores globales.'
              : roleLabel === 'Vicepresidente'
              ? 'Supervisa el avance de las 5 comisiones, apoya la presidencia y verifica compromisos.'
              : roleLabel === 'Secretario'
              ? 'Gestiona consejeros, actas, asistencia, planillas, convocatorias y configuración del portal.'
              : roleLabel === 'Administrador técnico'
              ? 'Administra la configuración del portal, temas festivos, usuarios, plantillas y auditoría sin derecho a voto.'
              : 'Consulta tus compromisos, agenda, votaciones y gestiona evidencias de tu comisión.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {myCommission && (
            <button
              type="button"
              onClick={() => onNavigate('comisiones')}
              className="min-h-[40px] inline-flex items-center gap-2 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 px-3.5 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-950/60 cursor-pointer whitespace-nowrap"
            >
              <FolderKanban className="h-4 w-4" />
              <span>Mi comisión</span>
            </button>
          )}
          {canExportSummary && (
            <button
              type="button"
              disabled={exporting}
              onClick={handleExportExecutiveSummary}
              className="min-h-[40px] inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              <Download className="h-4 w-4" />
              <span>{exporting ? 'Generando...' : 'Resumen Excel'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setCustomizing((v) => !v)}
            className={`min-h-[40px] inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              customizing
                ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                : 'border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-700'
            }`}
          >
            <SlidersHorizontal className="h-4 w-4" />
            <span>{customizing ? 'Finalizar edición' : 'Personalizar'}</span>
          </button>
        </div>
      </div>

      <AnimatePresence>
        {customizing && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="overflow-hidden"
          >
            <div className="rounded-3xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-slate-900/90 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">
                    Configura tus módulos visibles y densidad
                  </h2>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Reordena los bloques con las flechas o elige cuáles deseas mostrar.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <div className="inline-flex rounded-xl bg-white dark:bg-slate-800 p-1 border border-slate-200 dark:border-slate-700">
                    {(['comodo', 'compacto'] as const).map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setPrefs((p) => ({ ...p, density: d }))}
                        className={`rounded-lg px-3 py-1 text-xs font-semibold capitalize cursor-pointer ${
                          prefs.density === d
                            ? 'bg-emerald-700 text-white'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        {d}
                      </button>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => setPrefs(DEFAULT_PREFS)}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Restablecer
                  </button>
                  <button
                    type="button"
                    onClick={() => setCustomizing(false)}
                    aria-label="Cerrar personalización"
                    className="rounded-xl p-1.5 text-slate-500 hover:bg-white dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {(Object.keys(WIDGET_META) as DashboardWidgetId[]).map((id) => {
                  const visible = !prefs.hidden.includes(id);
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => toggleVisibility(id)}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                        visible
                          ? 'border-emerald-700 bg-emerald-700 text-white'
                          : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {visible ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}
                      {WIDGET_META[id].title}
                    </button>
                  );
                })}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Compromisos activos
          </p>
          <p className="mt-1 text-2xl font-extrabold text-slate-900 dark:text-white font-mono-num">
            <AnimatedCounter value={myCommitments.filter((c) => c.status !== 'cumplido').length} />
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Sesiones activas / próx.
          </p>
          <p className="mt-1 text-2xl font-extrabold text-slate-900 dark:text-white font-mono-num">
            <AnimatedCounter value={upcomingSessions.length} />
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Votaciones abiertas
          </p>
          <p className="mt-1 text-2xl font-extrabold text-slate-900 dark:text-white font-mono-num">
            <AnimatedCounter value={votes.filter((v) => v.status === 'abierta').length} />
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Mi asistencia registrada
          </p>
          <p className="mt-1 text-2xl font-extrabold text-emerald-700 dark:text-emerald-400 font-mono-num">
            <AnimatedCounter value={myAttendanceRate} suffix="%" />
          </p>
        </div>
      </div>

      {/* Tarjeta destacada: votaciones activas pendientes de tu voto */}
      {pendingMyVotes.length > 0 && (
        <div className="rounded-3xl border border-emerald-300 dark:border-emerald-800/80 bg-gradient-to-r from-emerald-50/90 via-white to-amber-50/60 dark:from-emerald-950/35 dark:via-slate-900 dark:to-amber-950/20 p-5 space-y-3 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="h-9 w-9 rounded-xl bg-emerald-700 text-white flex items-center justify-center shrink-0">
                <Vote className="h-4 w-4" />
              </div>
              <div>
                <h2 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  Votaciones activas pendientes de tu voto ({pendingMyVotes.length})
                </h2>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Tienes consultas o elecciones en curso que aún esperan tu participación.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('votaciones')}
              className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-4 py-2 text-xs font-bold text-white cursor-pointer whitespace-nowrap shrink-0"
            >
              <span>Ir a votar ahora</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {pendingMyVotes.slice(0, 4).map((pv) => (
              <button
                key={pv.id}
                type="button"
                onClick={() => onNavigate('votaciones')}
                className="text-left rounded-2xl border border-emerald-200/80 dark:border-emerald-900/60 bg-white/90 dark:bg-slate-900/80 hover:border-emerald-500 p-3 flex items-center justify-between gap-3 transition-colors cursor-pointer"
              >
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                    {pv.title}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    {pv.voteMode === 'secreto' ? 'Voto secreto' : pv.voteMode === 'mano_alzada' ? 'Mano alzada' : 'Nominal'}
                    {pv.closesAt || pv.deadline ? ` · Cierra: ${pv.closesAt || pv.deadline}` : ''}
                  </p>
                </div>
                <span className="text-xs font-bold text-emerald-700 dark:text-emerald-400 shrink-0">
                  Votar →
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {visibleWidgets.map((widgetId) => {
          const idx = prefs.order.indexOf(widgetId);
          const commonProps = {
            widgetId,
            density: prefs.density,
            customizing,
            canMoveUp: idx > 0,
            canMoveDown: idx < prefs.order.length - 1,
            onMove: (d: -1 | 1) => moveWidget(widgetId, d),
            onHide: () => toggleVisibility(widgetId),
          };

          if (widgetId === 'role_panel') {
            return (
              <div key={widgetId} className="lg:col-span-2">
                <DashboardWidgetCard {...commonProps}>
                  <RoleQuickActionsWidget
                    roleLabel={roleLabel}
                    documents={documents}
                    actas={actas}
                    sessions={sessions}
                    unreadAnnouncementsCount={unreadAnnouncements.length + openInternalSurveys.length}
                    workPlansCount={workPlans.length}
                    myCertificatesCount={myCertificatesCount}
                    ideasCount={ideas.length}
                    onNavigate={onNavigate}
                  />
                </DashboardWidgetCard>
              </div>
            );
          }

          if (widgetId === 'chat_unread') {
            return (
              <DashboardWidgetCard key={widgetId} {...commonProps}>
                <ChatUnreadWidget
                  unreadCount={chatUnreadCount}
                  canUseChat={canUseChat}
                  onNavigate={onNavigate}
                />
              </DashboardWidgetCard>
            );
          }

          if (widgetId === 'citizen_cases') {
            return (
              <DashboardWidgetCard key={widgetId} {...commonProps}>
                <CitizenCasesWidget
                  contactMessages={contactMessages}
                  onNavigate={onNavigate}
                />
              </DashboardWidgetCard>
            );
          }

          if (widgetId === 'recent_activity') {
            return (
              <DashboardWidgetCard key={widgetId} {...commonProps}>
                <RecentActivityWidget
                  auditLogs={auditLogs}
                  canViewAudit={canViewAudit}
                  onNavigate={onNavigate}
                />
              </DashboardWidgetCard>
            );
          }

          if (widgetId === 'commitments') {
            return (
              <DashboardWidgetCard
                key={widgetId}
                {...commonProps}
                actionSlot={
                  <button
                    type="button"
                    onClick={() => onNavigate('votaciones')}
                    className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer whitespace-nowrap"
                  >
                    Ver todos
                  </button>
                }
              >
                <CommitmentsWidget
                  uid={uid}
                  commitments={myCommitments}
                  canEditAll={canEditAllCommitments}
                  canUpdateOwn={canUpdateOwnCommitment}
                  onToggleDone={handleToggleCommitmentDone}
                />
              </DashboardWidgetCard>
            );
          }

          if (widgetId === 'sessions') {
            return (
              <DashboardWidgetCard
                key={widgetId}
                {...commonProps}
                actionSlot={
                  <button
                    type="button"
                    onClick={() => onNavigate('sesiones')}
                    className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer whitespace-nowrap"
                  >
                    Ir a sesiones
                  </button>
                }
              >
                <SessionsWidget sessions={upcomingSessions} onNavigate={onNavigate} />
              </DashboardWidgetCard>
            );
          }

          if (widgetId === 'notifications') {
            return (
              <DashboardWidgetCard key={widgetId} {...commonProps}>
                <NotificationsWidget items={notifications} />
              </DashboardWidgetCard>
            );
          }

          return (
            <DashboardWidgetCard
              key={widgetId}
              {...commonProps}
              actionSlot={
                <button
                  type="button"
                  onClick={() => onNavigate('comisiones')}
                  className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer whitespace-nowrap"
                >
                  Gestionar
                </button>
              }
            >
              <CommissionsActivityWidget
                commissionId={commissionId}
                metrics={commissionMetrics}
              />
            </DashboardWidgetCard>
          );
        })}
      </div>
    </div>
  );
}
