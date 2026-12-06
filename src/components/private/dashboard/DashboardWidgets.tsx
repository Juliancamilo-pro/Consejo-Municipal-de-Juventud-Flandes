import React from 'react';
import { motion } from 'motion/react';
import {
  Activity,
  ArrowDown,
  ArrowUp,
  Award,
  Bell,
  Building2,
  Calendar,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  EyeOff,
  FileCheck2,
  FileSpreadsheet,
  FileText,
  FolderKanban,
  Lightbulb,
  MapPin,
  Megaphone,
  MessageCircle,
  MessageSquareText,
  Plus,
  ShieldCheck,
  Sparkles,
  Upload,
  Users,
  Vote,
} from 'lucide-react';
import { formatRelativeTime } from '../../../lib/formatters';
import type {
  AgendaEventItem,
  AgendaRsvpEntry,
  AgendaRsvpStatus,
  AuditLog,
  Commission,
  Commitment,
  ContactMessage,
  CouncilSession,
  DashboardWidgetId,
  PortalActa,
  PortalDocument,
  PrivateModule,
  RoleLabel,
} from '../../../types/cmj';

export const WIDGET_META: Record<
  DashboardWidgetId,
  { title: string; subtitle: string; icon: React.ReactNode }
> = {
  role_panel: {
    title: 'Panel de Gestión según tu Cargo',
    subtitle: 'Acciones rápidas y atribuciones de tu rol en el CMJ Flandes',
    icon: <Sparkles className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />,
  },
  agenda_upcoming: {
    title: 'Próximos Eventos de Agenda',
    subtitle: 'Citaciones institucionales, confirmaciones RSVP y recordatorios',
    icon: <Calendar className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />,
  },
  commitments: {
    title: 'Mis Compromisos',
    subtitle: 'Seguimiento de tareas asignadas y cumplimiento',
    icon: <ClipboardCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />,
  },
  sessions: {
    title: 'Próximas Sesiones',
    subtitle: 'Plenarias, comisiones y mesa directiva programadas',
    icon: <CalendarClock className="h-4 w-4 text-blue-600 dark:text-cyan-400" />,
  },
  notifications: {
    title: 'Alertas y Pendientes',
    subtitle: 'Votaciones abiertas, permisos, actas y avisos de tu cuenta',
    icon: <Bell className="h-4 w-4 text-amber-600 dark:text-amber-400" />,
  },
  commissions_activity: {
    title: 'Actividad en Comisiones',
    subtitle: 'Avance real de tareas, plan de trabajo y evidencias',
    icon: <FolderKanban className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />,
  },
  chat_unread: {
    title: 'Mensajería CMJ y Ciudadanos',
    subtitle: 'Estado en vivo de tus salas internas y casos asignados',
    icon: <MessageCircle className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />,
  },
  citizen_cases: {
    title: 'Buzón y Casos Ciudadanos',
    subtitle: 'Consultas públicas recientes pendientes de respuesta',
    icon: <MessageSquareText className="h-4 w-4 text-sky-700 dark:text-sky-400" />,
  },
  recent_activity: {
    title: 'Bitácora Reciente CMJ',
    subtitle: 'Últimas acciones institucionales registradas en el portal',
    icon: <Activity className="h-4 w-4 text-slate-700 dark:text-slate-300" />,
  },
};

export function DashboardWidgetCard({
  widgetId,
  density,
  customizing,
  canMoveUp,
  canMoveDown,
  onMove,
  onHide,
  children,
  actionSlot,
}: {
  widgetId: DashboardWidgetId;
  density: 'comodo' | 'compacto';
  customizing: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  onMove: (dir: -1 | 1) => void;
  onHide: () => void;
  children: React.ReactNode;
  actionSlot?: React.ReactNode;
}) {
  const meta = WIDGET_META[widgetId];
  return (
    <motion.div
      layout
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.98 }}
      transition={{ duration: 0.16 }}
      className={`rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 ${
        density === 'compacto' ? 'p-4' : 'p-6'
      }`}
    >
      <div className="flex items-start justify-between gap-3 mb-4">
        <div className="flex items-start gap-3 min-w-0">
          <div className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-slate-100 dark:bg-slate-800">
            {meta.icon}
          </div>
          <div className="min-w-0">
            <h3 className="text-base font-bold text-slate-900 dark:text-white leading-snug">
              {meta.title}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-snug mt-0.5">
              {meta.subtitle}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {actionSlot}
          {customizing && (
            <div className="flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 p-1">
              <button
                type="button"
                disabled={!canMoveUp}
                onClick={() => onMove(-1)}
                title="Subir bloque"
                aria-label="Subir bloque"
                className="rounded-lg p-1.5 text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700 disabled:opacity-30 cursor-pointer"
              >
                <ArrowUp className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={!canMoveDown}
                onClick={() => onMove(1)}
                title="Bajar bloque"
                aria-label="Bajar bloque"
                className="rounded-lg p-1.5 text-slate-600 dark:text-slate-300 hover:bg-white dark:hover:bg-slate-700 disabled:opacity-30 cursor-pointer"
              >
                <ArrowDown className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={onHide}
                title="Ocultar bloque"
                aria-label="Ocultar bloque"
                className="rounded-lg p-1.5 text-rose-500 hover:bg-white dark:hover:bg-slate-700 cursor-pointer"
              >
                <EyeOff className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      </div>

      {children}
    </motion.div>
  );
}

export function RoleQuickActionsWidget({
  roleLabel,
  documents,
  actas = [],
  sessions = [],
  unreadAnnouncementsCount = 0,
  workPlansCount = 0,
  myCertificatesCount = 0,
  ideasCount = 0,
  onNavigate,
}: {
  roleLabel: RoleLabel;
  documents: PortalDocument[];
  actas?: PortalActa[];
  sessions?: CouncilSession[];
  unreadAnnouncementsCount?: number;
  workPlansCount?: number;
  myCertificatesCount?: number;
  ideasCount?: number;
  onNavigate: (mod: PrivateModule) => void;
}) {
  const pendingActasCount = actas.filter(
    (a) => a.status === 'revision' || a.status === 'aprobada'
  ).length;
  const draftActasCount = actas.filter((a) => a.status === 'borrador').length;
  const pendingExcusesCount = sessions.reduce(
    (sum, s) =>
      sum +
      Object.values(s.excuses || {}).filter(
        (ex) => (ex.status || 'pendiente') === 'pendiente'
      ).length,
    0
  );
  const liveSessionsCount = sessions.filter((s) => s.status === 'en_curso').length;

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {roleLabel === 'Presidente' && (
          <>
            <QuickActionButton
              icon={<CalendarClock className="h-5 w-5 text-blue-600 shrink-0" />}
              title="Convocar sesión"
              subtitle={
                liveSessionsCount > 0
                  ? `${liveSessionsCount} sesión en curso`
                  : 'Presidir y fijar agenda'
              }
              monoSubtitle={liveSessionsCount > 0}
              onClick={() => onNavigate('sesiones')}
            />
            <QuickActionButton
              icon={<FileCheck2 className="h-5 w-5 text-emerald-600 shrink-0" />}
              title="Aprobar y firmar actas"
              subtitle={`${pendingActasCount} actas · ${documents.filter((d) => !d.approvedByPresidente).length} docs`}
              monoSubtitle
              onClick={() => onNavigate(pendingActasCount > 0 ? 'actas' : 'documentos')}
            />
            <QuickActionButton
              icon={<Sparkles className="h-5 w-5 text-pink-600 shrink-0" />}
              title="Aprobar publicaciones"
              subtitle="Noticias y temas del portal"
              onClick={() => onNavigate('portal_editor')}
            />
            <QuickActionButton
              icon={<FileSpreadsheet className="h-5 w-5 text-amber-600 shrink-0" />}
              title="Planillas y Excel"
              subtitle="Asistencia, votos y matriz"
              onClick={() => onNavigate('planillas')}
            />
          </>
        )}

        {roleLabel === 'Vicepresidente' && (
          <>
            <QuickActionButton
              icon={<FolderKanban className="h-5 w-5 text-blue-600 shrink-0" />}
              title="Supervisar comisiones"
              subtitle="Avance de Comisiones 1 a 5"
              onClick={() => onNavigate('comisiones')}
            />
            <QuickActionButton
              icon={<ClipboardCheck className="h-5 w-5 text-emerald-600 shrink-0" />}
              title="Control de compromisos"
              subtitle="Seguimiento por responsable"
              onClick={() => onNavigate('votaciones')}
            />
            <QuickActionButton
              icon={<FileSpreadsheet className="h-5 w-5 text-indigo-600 shrink-0" />}
              title="Planillas consolidadas"
              subtitle="Exportar reportes XLSX/PDF"
              onClick={() => onNavigate('planillas')}
            />
            <QuickActionButton
              icon={<CalendarClock className="h-5 w-5 text-pink-600 shrink-0" />}
              title="Apoyar sesiones"
              subtitle={
                pendingExcusesCount > 0
                  ? `${pendingExcusesCount} excusa(s) por revisar`
                  : 'Asistencia y reemplazo'
              }
              monoSubtitle={pendingExcusesCount > 0}
              onClick={() => onNavigate('sesiones')}
            />
          </>
        )}

        {roleLabel === 'Secretario' && (
          <>
            <QuickActionButton
              icon={<Users className="h-5 w-5 text-blue-600 shrink-0" />}
              title="Usuarios y Mesa"
              subtitle="Directorio y claves"
              onClick={() => onNavigate('usuarios')}
            />
            <QuickActionButton
              icon={<ClipboardCheck className="h-5 w-5 text-emerald-600 shrink-0" />}
              title="Actas y asistencia"
              subtitle={
                draftActasCount > 0 || pendingExcusesCount > 0
                  ? `${draftActasCount} borradores · ${pendingExcusesCount} excusas`
                  : 'Quórum y firma digital'
              }
              monoSubtitle={draftActasCount > 0 || pendingExcusesCount > 0}
              onClick={() => onNavigate('actas')}
            />
            <QuickActionButton
              icon={<FileSpreadsheet className="h-5 w-5 text-amber-600 shrink-0" />}
              title="Planillas e Importar"
              subtitle="Matrices Excel y CSV"
              onClick={() => onNavigate('planillas')}
            />
            <QuickActionButton
              icon={<Plus className="h-5 w-5 text-pink-600 shrink-0" />}
              title="Editor del Portal"
              subtitle="Noticias, galería y temas"
              onClick={() => onNavigate('portal_editor')}
            />
          </>
        )}

        {roleLabel === 'Consejero Departamental' && (
          <>
            <QuickActionButton
              icon={<Building2 className="h-5 w-5 text-purple-600 shrink-0" />}
              title="Gestión Departamental"
              subtitle="Propuestas, veeduría e informes"
              onClick={() => onNavigate('departamental')}
            />
            <QuickActionButton
              icon={<CalendarClock className="h-5 w-5 text-blue-600 shrink-0" />}
              title="Proponer punto en sesión"
              subtitle="Orden del día y asistencia"
              onClick={() => onNavigate('sesiones')}
            />
            <QuickActionButton
              icon={<Vote className="h-5 w-5 text-emerald-600 shrink-0" />}
              title="Votaciones"
              subtitle="Participa en decisiones"
              onClick={() => onNavigate('votaciones')}
            />
            <QuickActionButton
              icon={<Lightbulb className="h-5 w-5 text-amber-600 shrink-0" />}
              title="Banco de ideas"
              subtitle="Iniciativas y estrategias"
              onClick={() => onNavigate('buzon')}
            />
          </>
        )}

        {roleLabel === 'Consejero' && (
          <>
            <QuickActionButton
              icon={<Upload className="h-5 w-5 text-blue-600 shrink-0" />}
              title="Mi comisión y tareas"
              subtitle="Evidencias y entregas"
              onClick={() => onNavigate('comisiones')}
            />
            <QuickActionButton
              icon={<Vote className="h-5 w-5 text-emerald-600 shrink-0" />}
              title="Votaciones"
              subtitle="Participa en decisiones"
              onClick={() => onNavigate('votaciones')}
            />
            <QuickActionButton
              icon={<Lightbulb className="h-5 w-5 text-amber-600 shrink-0" />}
              title="Banco de ideas"
              subtitle="Propón iniciativas nuevas"
              onClick={() => onNavigate('buzon')}
            />
            <QuickActionButton
              icon={<CalendarClock className="h-5 w-5 text-pink-600 shrink-0" />}
              title="Sesiones y asistencia"
              subtitle="Registrar ingreso QR"
              onClick={() => onNavigate('sesiones')}
            />
          </>
        )}

        {roleLabel === 'Administrador técnico' && (
          <>
            <QuickActionButton
              icon={<Sparkles className="h-5 w-5 text-violet-600 shrink-0" />}
              title="Editor del Portal"
              subtitle="Temas festivos, noticias y emblema"
              onClick={() => onNavigate('portal_editor')}
            />
            <QuickActionButton
              icon={<Users className="h-5 w-5 text-blue-600 shrink-0" />}
              title="Cuentas y Directorio"
              subtitle="Soporte de usuarios (sin voto)"
              onClick={() => onNavigate('usuarios')}
            />
            <QuickActionButton
              icon={<ShieldCheck className="h-5 w-5 text-emerald-600 shrink-0" />}
              title="Auditoría del sistema"
              subtitle="Bitácora y trazabilidad"
              onClick={() => onNavigate('auditoria')}
            />
            <QuickActionButton
              icon={<FileText className="h-5 w-5 text-amber-600 shrink-0" />}
              title="Plantillas de cartas"
              subtitle="Formatos institucionales"
              onClick={() => onNavigate('plantillas')}
            />
          </>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
        <button
          type="button"
          onClick={() => onNavigate('plan_trabajo')}
          className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 dark:border-slate-800 px-3 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/70 cursor-pointer text-left"
        >
          <span className="inline-flex items-center gap-1.5 leading-snug">
            <FolderKanban className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
            <span>Plan de Trabajo</span>
          </span>
          <span className="font-mono-num text-[11px] font-bold text-slate-500 dark:text-slate-400 shrink-0">
            {workPlansCount}
          </span>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('plan_trabajo')}
          className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 dark:border-slate-800 px-3 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/70 cursor-pointer text-left"
        >
          <span className="inline-flex items-center gap-1.5 leading-snug">
            <Award className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>Mis Certificados</span>
          </span>
          <span className="font-mono-num text-[11px] font-bold text-slate-500 dark:text-slate-400 shrink-0">
            {myCertificatesCount}
          </span>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('encuestas')}
          className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 dark:border-slate-800 px-3 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/70 cursor-pointer text-left"
        >
          <span className="inline-flex items-center gap-1.5 leading-snug">
            <Megaphone className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400 shrink-0" />
            <span>Avisos y Encuestas</span>
          </span>
          <span
            className={`font-mono-num text-[11px] font-bold shrink-0 ${
              unreadAnnouncementsCount > 0
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-slate-500 dark:text-slate-400'
            }`}
          >
            {unreadAnnouncementsCount}
          </span>
        </button>
        <button
          type="button"
          onClick={() => onNavigate('buzon')}
          className="flex items-center justify-between gap-2 rounded-xl border border-slate-200/80 dark:border-slate-800 px-3 py-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/70 cursor-pointer text-left"
        >
          <span className="inline-flex items-center gap-1.5 leading-snug">
            <Lightbulb className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400 shrink-0" />
            <span>Banco de Ideas</span>
          </span>
          <span className="font-mono-num text-[11px] font-bold text-slate-500 dark:text-slate-400 shrink-0">
            {ideasCount}
          </span>
        </button>
      </div>
    </div>
  );
}

function QuickActionButton({
  icon,
  title,
  subtitle,
  monoSubtitle = false,
  onClick,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  monoSubtitle?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex items-center gap-3 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 p-4 text-left transition-colors cursor-pointer"
    >
      {icon}
      <div className="min-w-0">
        <p className="text-sm font-bold text-slate-900 dark:text-white leading-snug">{title}</p>
        <p
          className={`text-xs text-slate-500 dark:text-slate-400 leading-snug mt-0.5 ${
            monoSubtitle ? 'font-mono-num' : ''
          }`}
        >
          {subtitle}
        </p>
      </div>
    </button>
  );
}

export function AgendaUpcomingWidget({
  uid,
  events,
  rsvps,
  onRsvp,
  onNavigate,
}: {
  uid: string;
  events: AgendaEventItem[];
  rsvps: AgendaRsvpEntry[];
  onRsvp: (eventId: string, status: AgendaRsvpStatus) => Promise<void>;
  onNavigate: (mod: PrivateModule) => void;
}) {
  const todayIso = new Date().toISOString().slice(0, 10);
  const upcoming = events
    .filter((ev) => ev.dateIso >= todayIso)
    .slice()
    .sort((a, b) =>
      a.dateIso === b.dateIso ? a.startTime.localeCompare(b.startTime) : a.dateIso.localeCompare(b.dateIso)
    )
    .slice(0, 4);

  if (upcoming.length === 0) {
    return (
      <div className="py-6 text-center space-y-2">
        <p className="text-xs text-slate-500 dark:text-slate-400">
          No hay eventos próximos programados en la agenda institucional.
        </p>
        <button
          type="button"
          onClick={() => onNavigate('agenda')}
          className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
        >
          Ir al calendario completo
        </button>
      </div>
    );
  }

  return (
    <div className="divide-y divide-slate-100 dark:divide-slate-800">
      {upcoming.map((ev) => {
        const myRsvp = rsvps.find((r) => r.eventId === ev.id && r.userUid === uid);
        const yesCount = rsvps.filter((r) => r.eventId === ev.id && r.status === 'asistire').length;
        return (
          <div key={ev.id} className="py-3 first:pt-0 last:pb-0 space-y-2">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                  <span
                    className="inline-block h-2 w-2 rounded-full shrink-0"
                    style={{ backgroundColor: ev.colorHex || '#047857' }}
                  />
                  <span className="font-mono-num">
                    {ev.dateIso} · {ev.startTime}–{ev.endTime}
                  </span>
                </p>
                <p className="text-sm font-bold text-slate-900 dark:text-white leading-snug mt-0.5">
                  {ev.title}
                </p>
                {ev.location && (
                  <p className="text-[11px] text-slate-500 flex items-center gap-1 leading-snug mt-0.5">
                    <MapPin className="h-3 w-3 shrink-0" />
                    <span>{ev.location}</span>
                  </p>
                )}
              </div>
              <span className="text-[11px] font-mono-num text-slate-500 shrink-0">
                {yesCount} conf.
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'asistire', label: 'Asistiré' },
                  { id: 'tal_vez', label: 'Tal vez' },
                  { id: 'no_puedo', label: 'No puedo' },
                ] as { id: AgendaRsvpStatus; label: string }[]
              ).map((opt) => {
                const active = myRsvp?.status === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => void onRsvp(ev.id, opt.id)}
                    className={`min-h-[30px] rounded-lg px-2.5 py-1 text-[11px] font-semibold border transition-colors cursor-pointer ${
                      active
                        ? 'border-emerald-700 bg-emerald-700 text-white'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function CommitmentsWidget({
  uid,
  commitments,
  canEditAll,
  canUpdateOwn,
  onToggleDone,
}: {
  uid: string;
  commitments: Commitment[];
  canEditAll: boolean;
  canUpdateOwn: boolean;
  onToggleDone: (c: Commitment) => void;
}) {
  const todayIso = new Date().toISOString().slice(0, 10);
  if (commitments.length === 0) {
    return (
      <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">
        No tienes compromisos asignados por ahora.
      </p>
    );
  }
  return (
    <div className="divide-y divide-slate-100 dark:divide-slate-800">
      {commitments.map((c) => {
        const canToggle = canEditAll || (c.responsibleUid === uid && canUpdateOwn);
        const isOverdue = Boolean(c.dueDate && c.dueDate < todayIso && c.status !== 'cumplido');
        return (
          <div key={c.id} className="py-3 first:pt-0 last:pb-0 flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={!canToggle}
                  onClick={() => onToggleDone(c)}
                  title={canToggle ? 'Cambiar estado' : 'Solo lectura'}
                  aria-label={`Marcar compromiso ${c.title}`}
                  className={`shrink-0 rounded-full p-0.5 transition-colors ${
                    canToggle ? 'cursor-pointer' : 'cursor-not-allowed opacity-50'
                  } ${
                    c.status === 'cumplido'
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-slate-300 dark:text-slate-600 hover:text-emerald-600'
                  }`}
                >
                  <CheckCircle2 className="h-5 w-5" />
                </button>
                <p
                  className={`text-sm font-semibold leading-snug ${
                    c.status === 'cumplido'
                      ? 'line-through text-slate-400'
                      : 'text-slate-900 dark:text-white'
                  }`}
                >
                  {c.title}
                </p>
              </div>
              <div className="mt-1 pl-7 flex flex-wrap items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
                <span>{c.responsibleName}</span>
                {c.dueDate && (
                  <>
                    <span aria-hidden="true">·</span>
                    <span
                      className={`font-mono-num ${
                        isOverdue ? 'font-bold text-rose-600 dark:text-rose-400' : ''
                      }`}
                    >
                      {isOverdue ? `Vencido ${c.dueDate}` : `Límite: ${c.dueDate}`}
                    </span>
                  </>
                )}
                <span aria-hidden="true">·</span>
                <span className="font-mono-num font-semibold text-emerald-700 dark:text-emerald-400">
                  {c.progress}%
                </span>
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function SessionsWidget({
  sessions,
  onNavigate,
}: {
  sessions: CouncilSession[];
  onNavigate: (mod: PrivateModule) => void;
}) {
  if (sessions.length === 0) {
    return (
      <p className="text-sm text-slate-500 dark:text-slate-400 py-6 text-center">
        No hay sesiones próximas programadas.
      </p>
    );
  }
  return (
    <div className="divide-y divide-slate-100 dark:divide-slate-800">
      {sessions.map((ses) => (
        <div key={ses.id} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
              {ses.sessionType} · <span className="font-mono-num">{ses.dateIso}</span>
            </p>
            <p className="mt-0.5 text-sm font-bold text-slate-900 dark:text-white leading-snug">
              {ses.title}
            </p>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 leading-snug">
              {ses.timeRange ? `${ses.timeRange} · ` : ''}
              {ses.location}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('sesiones')}
            className="shrink-0 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            Detalle
          </button>
        </div>
      ))}
    </div>
  );
}

export function NotificationsWidget({
  items,
}: {
  items: {
    id: string;
    title: string;
    detail: string;
    actionLabel: string;
    onClick: () => void;
  }[];
}) {
  return (
    <div className="divide-y divide-slate-100 dark:divide-slate-800">
      {items.map((n) => (
        <div key={n.id} className="py-3 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-slate-900 dark:text-white">{n.title}</p>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{n.detail}</p>
          </div>
          <button
            type="button"
            onClick={n.onClick}
            className="shrink-0 rounded-xl bg-slate-900 dark:bg-slate-100 px-3 py-1.5 text-xs font-semibold text-white dark:text-slate-900 hover:opacity-90 cursor-pointer whitespace-nowrap"
          >
            {n.actionLabel}
          </button>
        </div>
      ))}
    </div>
  );
}

export function CommissionsActivityWidget({
  commissionId,
  metrics,
}: {
  commissionId: string;
  metrics: {
    comm: Commission;
    tasksCount: number;
    evidCount: number;
    avgProgress: number;
  }[];
}) {
  return (
    <div className="space-y-3.5">
      {metrics.map(({ comm, tasksCount, evidCount, avgProgress }) => {
        const isMine = comm.id === commissionId;
        return (
          <div key={comm.id} className="space-y-1.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-800 dark:text-slate-100 leading-snug">
                {comm.name}
                {isMine && (
                  <span className="ml-1.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                    (Tu comisión)
                  </span>
                )}
              </span>
              <span className="font-mono-num text-slate-500 dark:text-slate-400 shrink-0">
                {avgProgress}% · {tasksCount} tareas · {evidCount} evid.
              </span>
            </div>
            <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-500"
                style={{
                  width: `${avgProgress}%`,
                  backgroundColor: comm.accentColor || '#047857',
                }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function ChatUnreadWidget({
  unreadCount,
  canUseChat,
  onNavigate,
}: {
  unreadCount: number;
  canUseChat: boolean;
  onNavigate: (mod: PrivateModule) => void;
}) {
  return (
    <div className="space-y-4">
      <div className="flex items-baseline justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
        <div>
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
            Mensajes pendientes de lectura
          </p>
          <p className="mt-1 text-3xl font-extrabold text-slate-900 dark:text-white font-mono-num">
            {unreadCount}
          </p>
        </div>
        <span
          className={`text-xs font-semibold ${
            unreadCount > 0
              ? 'text-emerald-700 dark:text-emerald-400'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          {unreadCount > 0 ? 'Requieren revisión en Chat CMJ' : 'Bandeja interna al día'}
        </span>
      </div>

      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
        Coordina votaciones, mesas de trabajo, envíos de única lectura y solicitudes ciudadanas
        directamente con los consejeros habilitados.
      </p>

      <div className="flex flex-wrap items-center gap-2">
        {canUseChat && (
          <button
            type="button"
            onClick={() => onNavigate('chat')}
            className="min-h-[38px] inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer whitespace-nowrap"
          >
            <MessageCircle className="h-4 w-4" />
            Abrir Chat CMJ
          </button>
        )}
        <button
          type="button"
          onClick={() => onNavigate('encuestas')}
          className="min-h-[38px] inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
        >
          Ver Buzón y Encuestas
        </button>
      </div>
    </div>
  );
}

export function CitizenCasesWidget({
  contactMessages,
  onNavigate,
}: {
  contactMessages: ContactMessage[];
  onNavigate: (mod: PrivateModule) => void;
}) {
  const pending = contactMessages.filter((m) => m.status === 'nuevo');
  const inProcess = contactMessages.filter((m) => m.status === 'en_proceso');
  const recent = contactMessages.slice(0, 4);

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-3 border-b border-slate-100 dark:border-slate-800 pb-3 text-xs">
        <div>
          <p className="text-slate-500 dark:text-slate-400">Nuevos</p>
          <p className="mt-0.5 text-lg font-extrabold text-amber-600 dark:text-amber-400 font-mono-num">
            {pending.length}
          </p>
        </div>
        <div>
          <p className="text-slate-500 dark:text-slate-400">En trámite</p>
          <p className="mt-0.5 text-lg font-extrabold text-sky-700 dark:text-sky-400 font-mono-num">
            {inProcess.length}
          </p>
        </div>
        <div>
          <p className="text-slate-500 dark:text-slate-400">Total radicados</p>
          <p className="mt-0.5 text-lg font-extrabold text-slate-900 dark:text-white font-mono-num">
            {contactMessages.length}
          </p>
        </div>
      </div>

      {recent.length === 0 ? (
        <p className="text-xs text-slate-500 dark:text-slate-400 py-3 text-center">
          Sin mensajes ciudadanos registrados por ahora.
        </p>
      ) : (
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {recent.map((m) => (
            <div key={m.id} className="py-2.5 first:pt-0 last:pb-0">
              <p className="text-xs font-bold text-slate-900 dark:text-white leading-snug">
                {m.subject}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                {m.senderName} · {m.category || 'Consulta'} ·{' '}
                {m.status === 'nuevo'
                  ? 'Nuevo'
                  : m.status === 'en_proceso'
                  ? 'En trámite'
                  : 'Respondido'}
              </p>
            </div>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button
          type="button"
          onClick={() => onNavigate('encuestas')}
          className="min-h-[36px] rounded-xl bg-slate-900 dark:bg-slate-100 px-3.5 py-1.5 text-xs font-semibold text-white dark:text-slate-900 hover:opacity-90 cursor-pointer whitespace-nowrap"
        >
          Atender en Mensajes
        </button>
        <button
          type="button"
          onClick={() => onNavigate('chat')}
          className="min-h-[36px] rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
        >
          Ir a Chat Ciudadano
        </button>
      </div>
    </div>
  );
}

export function RecentActivityWidget({
  auditLogs,
  canViewAudit,
  onNavigate,
}: {
  auditLogs: AuditLog[];
  canViewAudit: boolean;
  onNavigate: (mod: PrivateModule) => void;
}) {
  const recentLogs = auditLogs.slice(0, 5);
  return (
    <div className="space-y-4">
      {recentLogs.length === 0 ? (
        <p className="text-xs text-slate-500 dark:text-slate-400 py-6 text-center">
          Aún no hay movimientos registrados en la bitácora institucional.
        </p>
      ) : (
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {recentLogs.map((log) => (
            <div key={log.id} className="py-2.5 first:pt-0 last:pb-0 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold text-slate-900 dark:text-white leading-snug">
                  {log.action}: {log.targetTitle}
                </p>
                <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                  {log.actorName} · {log.module}
                </p>
              </div>
              {typeof log.createdAt === 'string' && (
                <span className="shrink-0 text-[11px] font-mono-num text-slate-400 dark:text-slate-500">
                  {formatRelativeTime(log.createdAt)}
                </span>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="flex justify-end">
        <button
          type="button"
          onClick={() => onNavigate(canViewAudit ? 'auditoria' : 'agenda')}
          className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer whitespace-nowrap"
        >
          {canViewAudit ? 'Ver auditoría completa' : 'Ir a agenda CMJ'}
        </button>
      </div>
    </div>
  );
}
