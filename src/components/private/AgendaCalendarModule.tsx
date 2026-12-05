import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BellRing,
  Calendar,
  CalendarDays,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  FileText,
  List,
  MapPin,
  Plus,
  Trash2,
  Users,
} from 'lucide-react';
import { type UnifiedCalendarEvent, useCalendarEvents } from '../../hooks/useCalendarEvents';
import { ApiRequestError, apiRequest, triggerPortalRefresh } from '../../lib/apiClient';
import type {
  AgendaEventItem,
  AgendaEventType,
  AgendaRsvpEntry,
  AgendaRsvpStatus,
  CallOrSurvey,
  Commission,
  Commitment,
  CouncilSession,
  CouncilVote,
  NewsEvent,
  PortalActa,
  PrivateModule,
  PublicCouncilor,
  RoleTerm,
} from '../../types/cmj';
import { ExportMenu } from '../export/ExportMenu';
import { useToast } from '../ToastProvider';
import { ConfirmDialog, ResponsiveModal } from '../ui/DataTableUI';
import { usePermissions } from './PermissionGate';

export interface AgendaPrefill {
  title?: string;
  description?: string;
  eventType?: AgendaEventType;
  dateIso?: string;
  startTime?: string;
  endTime?: string;
  location?: string;
  commissionId?: string;
  openModal?: boolean;
}

const SOURCE_LABELS: Record<UnifiedCalendarEvent['source'], string> = {
  agenda: 'Agenda CMJ',
  sesion: 'Sesión Oficial',
  compromiso: 'Compromiso',
  votacion: 'Votación',
  convocatoria: 'Convocatoria',
};

const EVENT_TYPE_LABELS: Record<AgendaEventType, string> = {
  plenaria: 'Plenaria',
  comision: 'Reunión de Comisión',
  actividad: 'Actividad / Territorio',
  cierre: 'Fecha límite / Cierre',
};

const REMINDER_OPTIONS = [
  { value: 0, label: 'Sin recordatorio anticipado' },
  { value: 15, label: '15 minutos antes' },
  { value: 60, label: '1 hora antes' },
  { value: 1440, label: '1 día antes (24h)' },
  { value: 2880, label: '2 días antes (48h)' },
];

export function AgendaCalendarModule({
  uid = '',
  agendaEvents = [],
  agendaRsvps = [],
  sessions,
  newsEvents,
  commitments = [],
  votes = [],
  callsSurveys = [],
  actas = [],
  commissions = [],
  publicCouncilors = [],
  roleTerms = [],
  prefill = null,
  onClearPrefill,
  onNavigateModule,
  onOpenActas,
}: {
  uid?: string;
  agendaEvents?: AgendaEventItem[];
  agendaRsvps?: AgendaRsvpEntry[];
  sessions: CouncilSession[];
  newsEvents: NewsEvent[];
  commitments?: Commitment[];
  votes?: CouncilVote[];
  callsSurveys?: CallOrSurvey[];
  actas?: PortalActa[];
  commissions?: Commission[];
  publicCouncilors?: PublicCouncilor[];
  roleTerms?: RoleTerm[];
  prefill?: AgendaPrefill | null;
  onClearPrefill?: () => void;
  onNavigateModule?: (mod: PrivateModule) => void;
  onOpenActas?: (actaId: string) => void;
}) {
  const { showToast } = useToast();
  const { can, coordinatorCommissionIds } = usePermissions();

  const { events: calendarEvents, rsvpByEventId, submitRsvp, findConflicts, downloadIcs } =
    useCalendarEvents({
      agendaEvents,
      agendaRsvps,
      sessions,
      commitments,
      votes,
      callsSurveys,
      commissions,
    });

  const [viewMode, setViewMode] = useState<'month' | 'week' | 'day' | 'list'>('month');
  const [sourceFilter, setSourceFilter] = useState<'all' | UnifiedCalendarEvent['source']>('all');
  const [commissionFilter, setCommissionFilter] = useState<string>('all');

  const today = new Date();
  const todayIso = today.toISOString().slice(0, 10);
  const [selectedDateIso, setSelectedDateIso] = useState(todayIso);
  const [yearMonth, setYearMonth] = useState(
    `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`
  );

  // Detalle de evento y RSVP
  const [detailEvent, setDetailEvent] = useState<UnifiedCalendarEvent | null>(null);
  const [rsvpBusy, setRsvpBusy] = useState(false);

  // Modal de creación / edición
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingAgendaId, setEditingAgendaId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [formTitle, setFormTitle] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formType, setFormType] = useState<AgendaEventType>('actividad');
  const [formDate, setFormDate] = useState(todayIso);
  const [formStart, setFormStart] = useState('09:00');
  const [formEnd, setFormEnd] = useState('11:00');
  const [formLocation, setFormLocation] = useState('Alcaldía de Flandes / Casa de la Juventud');
  const [formCommId, setFormCommId] = useState('');
  const [formReminder, setFormReminder] = useState(60);
  const [formLinkedSessionId, setFormLinkedSessionId] = useState('');
  const [formLinkedActaId, setFormLinkedActaId] = useState('');
  const [formNotifyInvitees, setFormNotifyInvitees] = useState(true);

  const [deleteTarget, setDeleteTarget] = useState<AgendaEventItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const canManageAgendaGlobal = can('agenda.gestionar');
  const canManageAny =
    canManageAgendaGlobal ||
    coordinatorCommissionIds.some((cid) => can('agenda.gestionar', cid));

  // Unir eventos públicos (noticias tipo evento) al listado si no tienen registro en agendaEvents
  const mergedEvents = useMemo<UnifiedCalendarEvent[]>(() => {
    const base = [...calendarEvents];
    newsEvents
      .filter((n) => n.type === 'evento' && n.eventDate)
      .forEach((n) => {
        base.push({
          id: `pub-ev-${n.id}`,
          source: 'agenda',
          title: n.title,
          description: n.summary || n.content || '',
          dateIso: (n.eventDate || '').slice(0, 10),
          startTime: '09:00',
          endTime: '12:00',
          location: n.location || 'Flandes, Tolima',
          eventType: 'actividad',
          commissionId: '',
          colorHex: '#047857',
        });
      });
    return base.sort((a, b) =>
      a.dateIso === b.dateIso
        ? a.startTime.localeCompare(b.startTime)
        : a.dateIso.localeCompare(b.dateIso)
    );
  }, [calendarEvents, newsEvents]);

  const filteredEvents = useMemo(() => {
    return mergedEvents.filter((ev) => {
      if (sourceFilter !== 'all' && ev.source !== sourceFilter) return false;
      if (commissionFilter !== 'all' && ev.commissionId !== commissionFilter) return false;
      return true;
    });
  }, [mergedEvents, sourceFilter, commissionFilter]);

  useEffect(() => {
    if (!prefill) return;
    setEditingAgendaId(null);
    setFormTitle(prefill.title || '');
    setFormDesc(prefill.description || '');
    setFormType(prefill.eventType || (prefill.commissionId ? 'comision' : 'actividad'));
    setFormDate(prefill.dateIso || todayIso);
    setFormStart(prefill.startTime || '14:00');
    setFormEnd(prefill.endTime || '16:00');
    setFormLocation(prefill.location || 'Casa de la Juventud · Flandes');
    setFormCommId(prefill.commissionId || '');
    setFormReminder(60);
    setFormLinkedSessionId('');
    setFormLinkedActaId('');
    setFormNotifyInvitees(true);
    if (prefill.openModal !== false) {
      setEditorOpen(true);
    }
    onClearPrefill?.();
  }, [prefill, onClearPrefill, todayIso]);

  const openCreateModal = (dateOverride?: string) => {
    setEditingAgendaId(null);
    setFormTitle('');
    setFormDesc('');
    setFormType(
      commissionFilter !== 'all'
        ? 'comision'
        : coordinatorCommissionIds.length > 0 && !canManageAgendaGlobal
        ? 'comision'
        : 'actividad'
    );
    setFormDate(dateOverride || selectedDateIso || todayIso);
    setFormStart('09:00');
    setFormEnd('11:00');
    setFormLocation('Casa de la Juventud · Flandes');
    setFormCommId(
      commissionFilter !== 'all'
        ? commissionFilter
        : !canManageAgendaGlobal && coordinatorCommissionIds[0]
        ? coordinatorCommissionIds[0]
        : ''
    );
    setFormReminder(60);
    setFormLinkedSessionId('');
    setFormLinkedActaId('');
    setFormNotifyInvitees(true);
    setEditorOpen(true);
  };

  const openEditModal = (ev: AgendaEventItem) => {
    setEditingAgendaId(ev.id);
    setFormTitle(ev.title);
    setFormDesc(ev.description || '');
    setFormType(ev.eventType);
    setFormDate(ev.dateIso);
    setFormStart(ev.startTime || '09:00');
    setFormEnd(ev.endTime || '11:00');
    setFormLocation(ev.location || '');
    setFormCommId(ev.commissionId || '');
    setFormReminder(ev.reminderMinutes ?? 60);
    setFormLinkedSessionId(ev.linkedSessionId || '');
    setFormLinkedActaId(ev.linkedActaId || '');
    setFormNotifyInvitees(false);
    setDetailEvent(null);
    setEditorOpen(true);
  };

  const clientConflicts = useMemo(() => {
    if (!editorOpen || !/^\d{4}-\d{2}-\d{2}$/.test(formDate)) return [];
    return findConflicts(formDate, formStart, formEnd, editingAgendaId || undefined);
  }, [editorOpen, formDate, formStart, formEnd, editingAgendaId, findConflicts]);

  const handleSaveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (formTitle.trim().length < 3) {
      showToast('El título debe tener al menos 3 caracteres', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        title: formTitle.trim(),
        description: formDesc.trim(),
        eventType: formType,
        dateIso: formDate,
        startTime: formStart,
        endTime: formEnd,
        location: formLocation.trim(),
        commissionId: formCommId,
        reminderMinutes: formReminder,
        linkedSessionId: formLinkedSessionId,
        linkedActaId: formLinkedActaId,
        notifyInvitees: formNotifyInvitees,
      };
      if (editingAgendaId) {
        await apiRequest(`/api/agenda-events/${encodeURIComponent(editingAgendaId)}`, {
          method: 'PATCH',
          body: payload,
        });
        showToast('Evento actualizado en la agenda', 'success');
      } else {
        const res = await apiRequest<{
          ok: boolean;
          conflicts?: Array<{ title: string; startTime: string }>;
        }>('/api/agenda-events', {
          method: 'POST',
          body: payload,
        });
        if (res.conflicts && res.conflicts.length > 0) {
          showToast(
            `Evento guardado, pero hay cruce horario con "${res.conflicts[0].title}" (${res.conflicts[0].startTime})`,
            'info'
          );
        } else {
          showToast('Evento programado en la agenda CMJ', 'success');
        }
      }
      setEditorOpen(false);
      triggerPortalRefresh();
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'No fue posible guardar el evento',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteEvent = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/agenda-events/${encodeURIComponent(deleteTarget.id)}`, {
        method: 'DELETE',
      });
      setDeleteTarget(null);
      setDetailEvent(null);
      triggerPortalRefresh();
      showToast('Evento eliminado de la agenda', 'info');
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'No se pudo eliminar el evento',
        'error'
      );
    } finally {
      setDeleting(false);
    }
  };

  const handleRsvp = async (eventId: string, status: AgendaRsvpStatus) => {
    setRsvpBusy(true);
    try {
      await submitRsvp(eventId, status);
      showToast('Confirmación de asistencia actualizada', 'success');
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'No se pudo confirmar asistencia',
        'error'
      );
    } finally {
      setRsvpBusy(false);
    }
  };

  const upcoming7Days = useMemo(() => {
    const limitDate = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
    return filteredEvents.filter((it) => it.dateIso >= todayIso && it.dateIso <= limitDate);
  }, [filteredEvents, todayIso]);

  const weekDays = useMemo(() => {
    const ref = new Date(`${selectedDateIso}T12:00:00`);
    const safeRef = Number.isNaN(ref.getTime()) ? new Date() : ref;
    const dayOfWeek = (safeRef.getDay() + 6) % 7;
    const monday = new Date(safeRef.getTime() - dayOfWeek * 86400000);
    return Array.from({ length: 7 }).map((_, i) => {
      const d = new Date(monday.getTime() + i * 86400000);
      return {
        iso: d.toISOString().slice(0, 10),
        label: d.toLocaleDateString('es-CO', { weekday: 'short', day: 'numeric', month: 'short' }),
      };
    });
  }, [selectedDateIso]);

  const [y, m] = yearMonth.split('-').map(Number);
  const daysInMonth = new Date(y, m, 0).getDate();
  const firstWeekday = (new Date(y, m - 1, 1).getDay() + 6) % 7;

  const monthItems = useMemo(
    () => filteredEvents.filter((it) => it.dateIso.startsWith(yearMonth)),
    [filteredEvents, yearMonth]
  );

  const dayItemsList = useMemo(
    () => filteredEvents.filter((it) => it.dateIso === selectedDateIso),
    [filteredEvents, selectedDateIso]
  );

  const buildAgendaExportOptions = () => ({
    fileType: 'Agenda',
    fileDetail: yearMonth,
    reportTitle: 'Agenda y Cronograma Oficial CMJ',
    moduleName: 'Agenda y Calendario',
    filtersSummary: `Origen: ${sourceFilter === 'all' ? 'Todos' : SOURCE_LABELS[sourceFilter]} · Comisión: ${commissionFilter === 'all' ? 'Todas' : commissions.find((c) => c.id === commissionFilter)?.name || commissionFilter}`,
    signatures: {
      scope: 'cmj' as const,
      roleTerms,
      publicCouncilors,
    },
    kpis: [
      { label: 'Total actividades', value: filteredEvents.length },
      { label: 'Próximos 7 días', value: upcoming7Days.length },
    ],
    columns: [
      { key: 'fecha', header: 'Fecha', type: 'date' as const, minWidth: 14, maxWidth: 16 },
      { key: 'horario', header: 'Horario', type: 'text' as const, minWidth: 14, maxWidth: 18 },
      { key: 'tipo', header: 'Origen / Tipo', type: 'text' as const, minWidth: 18, maxWidth: 24 },
      { key: 'titulo', header: 'Actividad / Sesión', type: 'text' as const, minWidth: 28, maxWidth: 46, wrap: true },
      { key: 'lugar', header: 'Lugar', type: 'text' as const, minWidth: 22, maxWidth: 36, wrap: true },
      { key: 'comision', header: 'Comisión', type: 'text' as const, minWidth: 20, maxWidth: 30 },
    ],
    rows: filteredEvents.map((it) => ({
      fecha: it.dateIso,
      horario: `${it.startTime}–${it.endTime}`,
      tipo: `${SOURCE_LABELS[it.source]} (${EVENT_TYPE_LABELS[it.eventType]})`,
      titulo: it.title,
      lugar: it.location || 'Flandes',
      comision: commissions.find((c) => c.id === it.commissionId)?.name || 'General / Plenaria',
    })),
  });

  const detailAgendaRaw = detailEvent?.rawAgendaEvent;
  const detailRsvps = detailAgendaRaw ? rsvpByEventId.get(detailAgendaRaw.id) || [] : [];
  const myDetailRsvp = detailRsvps.find((r) => r.userUid === uid);
  const canManageDetail = Boolean(
    detailAgendaRaw &&
      (detailAgendaRaw.createdByUid === uid ||
        can('agenda.gestionar', detailAgendaRaw.commissionId || undefined))
  );

  return (
    <div className="space-y-4">
      {upcoming7Days.length > 0 && (
        <div className="rounded-2xl border border-amber-200 dark:border-amber-900/50 bg-amber-50/70 dark:bg-amber-950/20 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-amber-900 dark:text-amber-200 font-semibold">
            <BellRing className="h-4 w-4 text-amber-600 shrink-0" />
            <span>
              Próximos 7 días: {upcoming7Days.length} actividad
              {upcoming7Days.length === 1 ? '' : 'es'} en agenda ({upcoming7Days[0].title}).
            </span>
          </div>
          <button
            type="button"
            onClick={() => setDetailEvent(upcoming7Days[0])}
            className="font-mono-num text-[11px] font-bold text-amber-800 dark:text-amber-300 hover:underline cursor-pointer"
          >
            {upcoming7Days[0].dateIso} · {upcoming7Days[0].startTime}
          </button>
        </div>
      )}

      <div className="cmj-card p-6 space-y-5">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Calendar className="h-5 w-5 text-emerald-700 dark:text-emerald-400" />
              Agenda y Calendario Institucional CMJ
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Vista unificada de eventos propios, sesiones, cierres de votación, compromisos y convocatorias.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canManageAny && (
              <button
                type="button"
                onClick={() => openCreateModal()}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
              >
                <Plus className="h-4 w-4" /> Nuevo evento
              </button>
            )}
            <button
              type="button"
              disabled={filteredEvents.length === 0}
              onClick={() => downloadIcs(filteredEvents)}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-emerald-500 cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <Download className="h-3.5 w-3.5" /> Exportar .ics
            </button>
            <ExportMenu
              compact
              disabled={filteredEvents.length === 0}
              formats={['xlsx', 'pdf', 'csv']}
              getOptions={buildAgendaExportOptions}
            />
          </div>
        </div>

        {/* Barra de filtros y modos de vista */}
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <select
              aria-label="Filtrar por origen"
              value={sourceFilter}
              onChange={(e) =>
                setSourceFilter(e.target.value as 'all' | UnifiedCalendarEvent['source'])
              }
              className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs"
            >
              <option value="all">Todos los orígenes ({mergedEvents.length})</option>
              <option value="agenda">Eventos de Agenda CMJ</option>
              <option value="sesion">Sesiones Oficiales</option>
              <option value="compromiso">Vencimientos de Compromisos</option>
              <option value="votacion">Cierres de Votaciones</option>
              <option value="convocatoria">Convocatorias / Encuestas</option>
            </select>

            <select
              aria-label="Filtrar por comisión"
              value={commissionFilter}
              onChange={(e) => setCommissionFilter(e.target.value)}
              className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs"
            >
              <option value="all">Todas las comisiones y plenaria</option>
              {commissions
                .slice()
                .sort((a, b) => a.number - b.number)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
            </select>

            {viewMode === 'month' ? (
              <input
                type="month"
                aria-label="Seleccionar mes"
                value={yearMonth}
                onChange={(e) => setYearMonth(e.target.value)}
                className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs"
              />
            ) : viewMode === 'day' || viewMode === 'week' ? (
              <input
                type="date"
                aria-label="Fecha de referencia"
                value={selectedDateIso}
                onChange={(e) => setSelectedDateIso(e.target.value)}
                className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs"
              />
            ) : null}
          </div>

          <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
            {(
              [
                { id: 'month', label: 'Mes', Icon: Calendar },
                { id: 'week', label: 'Semana', Icon: CalendarDays },
                { id: 'day', label: 'Día', Icon: Clock },
                { id: 'list', label: 'Lista', Icon: List },
              ] as const
            ).map(({ id, label, Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setViewMode(id)}
                className={`min-h-[34px] rounded-lg px-3 py-1 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer ${
                  viewMode === id ? 'bg-white dark:bg-slate-900 shadow-sm text-emerald-700 dark:text-emerald-300' : ''
                }`}
              >
                <Icon className="h-3.5 w-3.5" /> {label}
              </button>
            ))}
          </div>
        </div>

        {/* Vista Mes */}
        {viewMode === 'month' && (
          <>
            <div className="md:hidden space-y-2.5">
              {monthItems.length === 0 ? (
                <p className="text-xs text-slate-500 py-8 text-center">
                  No hay actividades programadas en {yearMonth}.
                </p>
              ) : (
                monthItems.map((it) => (
                  <button
                    key={it.id}
                    type="button"
                    onClick={() => setDetailEvent(it)}
                    className="w-full text-left rounded-2xl border border-slate-200 dark:border-slate-800 p-3.5 flex items-start justify-between gap-3 hover:border-emerald-500 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 font-mono-num flex items-center gap-1.5">
                        <span
                          className="h-2 w-2 rounded-full shrink-0"
                          style={{ backgroundColor: it.colorHex }}
                        />
                        {it.dateIso} · {it.startTime} · {SOURCE_LABELS[it.source]}
                      </p>
                      <p className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">{it.title}</p>
                      {it.location && <p className="text-xs text-slate-500">{it.location}</p>}
                    </div>
                  </button>
                ))
              )}
            </div>

            <div className="hidden md:grid grid-cols-7 gap-1.5 text-xs">
              {['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].map((d) => (
                <div key={d} className="p-2 text-center font-bold text-slate-500">
                  {d}
                </div>
              ))}
              {Array.from({ length: firstWeekday }).map((_, i) => (
                <div key={`pad-${i}`} className="min-h-[84px] rounded-xl bg-slate-50/40 dark:bg-slate-950/30" />
              ))}
              {Array.from({ length: daysInMonth }).map((_, idx) => {
                const dayNum = idx + 1;
                const dateStr = `${yearMonth}-${String(dayNum).padStart(2, '0')}`;
                const dayItems = filteredEvents.filter((it) => it.dateIso === dateStr);
                const isToday = dateStr === todayIso;
                return (
                  <div
                    key={dayNum}
                    className={`min-h-[96px] rounded-xl border p-1.5 space-y-1 flex flex-col ${
                      isToday
                        ? 'border-emerald-600 bg-emerald-50/30 dark:bg-emerald-950/20'
                        : 'border-slate-200/80 dark:border-slate-800'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedDateIso(dateStr);
                          setViewMode('day');
                        }}
                        className={`font-mono-num text-[11px] font-bold hover:underline cursor-pointer ${
                          isToday ? 'text-emerald-700 dark:text-emerald-400' : 'text-slate-500'
                        }`}
                      >
                        {dayNum}
                      </button>
                      {canManageAny && (
                        <button
                          type="button"
                          onClick={() => openCreateModal(dateStr)}
                          title={`Agregar evento el ${dateStr}`}
                          aria-label={`Agregar evento el ${dateStr}`}
                          className="rounded p-0.5 text-slate-400 hover:text-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                    <div className="space-y-1 overflow-y-auto max-h-[82px]">
                      {dayItems.map((it) => (
                        <button
                          key={it.id}
                          type="button"
                          onClick={() => setDetailEvent(it)}
                          style={{ borderLeftColor: it.colorHex }}
                          className="w-full text-left rounded-md border-l-2 bg-slate-100/90 dark:bg-slate-800/80 hover:bg-slate-200/80 dark:hover:bg-slate-700 px-1.5 py-0.5 text-[10px] font-semibold truncate text-slate-800 dark:text-slate-100 cursor-pointer"
                          title={`${it.startTime} · ${it.title}`}
                        >
                          <span className="font-mono-num opacity-70">{it.startTime}</span> {it.title}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {/* Vista Semana */}
        {viewMode === 'week' && (
          <div className="grid grid-cols-1 md:grid-cols-7 gap-2.5 text-xs">
            {weekDays.map((day) => {
              const dayItems = filteredEvents.filter((it) => it.dateIso === day.iso);
              const isToday = day.iso === todayIso;
              return (
                <div
                  key={day.iso}
                  className={`rounded-2xl border p-3 min-h-[160px] space-y-2 ${
                    isToday
                      ? 'border-emerald-600 bg-emerald-50/30 dark:bg-emerald-950/20'
                      : 'border-slate-200 dark:border-slate-800'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedDateIso(day.iso);
                        setViewMode('day');
                      }}
                      className="text-[11px] font-bold uppercase text-slate-600 dark:text-slate-300 capitalize hover:underline cursor-pointer"
                    >
                      {day.label}
                    </button>
                    {canManageAny && (
                      <button
                        type="button"
                        onClick={() => openCreateModal(day.iso)}
                        aria-label={`Crear en ${day.iso}`}
                        className="rounded p-0.5 text-slate-400 hover:text-emerald-700 cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  {dayItems.length === 0 ? (
                    <p className="text-[11px] text-slate-400">Sin agenda</p>
                  ) : (
                    dayItems.map((it) => (
                      <button
                        key={it.id}
                        type="button"
                        onClick={() => setDetailEvent(it)}
                        style={{ borderTopColor: it.colorHex }}
                        className="w-full text-left rounded-xl border border-slate-200 dark:border-slate-700 border-t-2 bg-slate-50 dark:bg-slate-800/70 hover:bg-slate-100 dark:hover:bg-slate-800 p-2 space-y-0.5 cursor-pointer transition-colors duration-150"
                      >
                        <p className="text-[10px] font-mono-num text-slate-500">
                          {it.startTime}–{it.endTime}
                        </p>
                        <p className="text-xs font-bold text-slate-900 dark:text-white leading-snug">
                          {it.title}
                        </p>
                        {it.location && <p className="text-[10px] text-slate-500 truncate">{it.location}</p>}
                      </button>
                    ))
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Vista Día */}
        {viewMode === 'day' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-2">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white capitalize">
                {new Date(`${selectedDateIso}T12:00:00`).toLocaleDateString('es-CO', {
                  weekday: 'long',
                  day: 'numeric',
                  month: 'long',
                  year: 'numeric',
                })}
              </h3>
              {canManageAny && (
                <button
                  type="button"
                  onClick={() => openCreateModal(selectedDateIso)}
                  className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                >
                  + Programar en esta fecha
                </button>
              )}
            </div>
            {dayItemsList.length === 0 ? (
              <p className="text-xs text-slate-500 py-8 text-center">
                No hay actividades registradas para esta fecha.
              </p>
            ) : (
              <div className="space-y-2.5">
                {dayItemsList.map((it) => {
                  const rsvps = it.rawAgendaEvent ? rsvpByEventId.get(it.rawAgendaEvent.id) || [] : [];
                  return (
                    <button
                      key={it.id}
                      type="button"
                      onClick={() => setDetailEvent(it)}
                      style={{ borderTopColor: it.colorHex }}
                      className="w-full text-left rounded-2xl border border-slate-200 dark:border-slate-800 border-t-2 bg-slate-50/70 dark:bg-slate-950/60 hover:border-emerald-500 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 cursor-pointer transition-colors duration-150"
                    >
                      <div className="space-y-1 min-w-0">
                        <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 font-mono-num">
                          {it.startTime}–{it.endTime} · {SOURCE_LABELS[it.source]}
                        </p>
                        <p className="text-sm font-bold text-slate-900 dark:text-white">{it.title}</p>
                        {it.description && (
                          <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                            {it.description}
                          </p>
                        )}
                      </div>
                      <div className="flex flex-col sm:items-end gap-1 shrink-0 text-xs text-slate-500">
                        {it.location && <span>{it.location}</span>}
                        {it.rawAgendaEvent && (
                          <span className="font-mono-num text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                            {rsvps.filter((r) => r.status === 'asistire').length} asistirán
                          </span>
                        )}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* Vista Lista */}
        {viewMode === 'list' &&
          (filteredEvents.length === 0 ? (
            <p className="text-xs text-slate-500 py-8 text-center">No hay actividades programadas.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredEvents.map((it) => {
                const commName = commissions.find((c) => c.id === it.commissionId)?.name;
                return (
                  <button
                    key={it.id}
                    type="button"
                    onClick={() => setDetailEvent(it)}
                    className="w-full text-left py-3.5 px-2 hover:bg-slate-50/80 dark:hover:bg-slate-800/40 rounded-xl flex items-center justify-between gap-4 cursor-pointer"
                  >
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                        <span
                          className="h-2 w-2 rounded-full shrink-0"
                          style={{ backgroundColor: it.colorHex }}
                        />
                        {SOURCE_LABELS[it.source]} ·{' '}
                        <span className="font-mono-num">
                          {it.dateIso} {it.startTime}–{it.endTime}
                        </span>
                        {commName && ` · ${commName}`}
                      </p>
                      <p className="text-sm font-bold text-slate-900 dark:text-white mt-0.5 truncate">
                        {it.title}
                      </p>
                      {it.location && <p className="text-xs text-slate-500 truncate">{it.location}</p>}
                    </div>
                    <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 shrink-0">
                      Detalle →
                    </span>
                  </button>
                );
              })}
            </div>
          ))}
      </div>

      {/* Modal Crear / Editar evento */}
      <ResponsiveModal
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        title={editingAgendaId ? 'Editar evento de agenda' : 'Programar nuevo evento en Agenda'}
        maxWidthClass="sm:max-w-xl"
      >
        <form onSubmit={handleSaveEvent} className="space-y-4 text-xs">
          {clientConflicts.length > 0 && (
            <div
              role="alert"
              className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-3 text-amber-900 dark:text-amber-100 flex items-start gap-2"
            >
              <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Posible cruce de horario detectado</p>
                <p className="mt-0.5">
                  Ya existe "{clientConflicts[0].title}" el {clientConflicts[0].dateIso} de{' '}
                  {clientConflicts[0].startTime} a {clientConflicts[0].endTime}.
                </p>
              </div>
            </div>
          )}

          <div>
            <label className="block font-semibold mb-1">Título del evento *</label>
            <input
              type="text"
              required
              minLength={3}
              value={formTitle}
              onChange={(e) => setFormTitle(e.target.value)}
              placeholder="Ej. Mesa de trabajo Comisión de Educación"
              className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Tipo de actividad</label>
              <select
                value={formType}
                onChange={(e) => setFormType(e.target.value as AgendaEventType)}
                className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
              >
                <option value="actividad">Actividad / Territorio</option>
                <option value="comision">Reunión de Comisión</option>
                <option value="plenaria">Plenaria</option>
                <option value="cierre">Fecha límite / Cierre</option>
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Comisión vinculada (opcional)</label>
              <select
                value={formCommId}
                onChange={(e) => setFormCommId(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
              >
                {canManageAgendaGlobal && <option value="">Plenaria / General CMJ</option>}
                {commissions
                  .slice()
                  .sort((a, b) => a.number - b.number)
                  .filter(
                    (c) => canManageAgendaGlobal || coordinatorCommissionIds.includes(c.id)
                  )
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold mb-1">Fecha *</label>
              <input
                type="date"
                required
                value={formDate}
                onChange={(e) => setFormDate(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Hora inicio</label>
              <input
                type="time"
                value={formStart}
                onChange={(e) => setFormStart(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Hora fin</label>
              <input
                type="time"
                value={formEnd}
                onChange={(e) => setFormEnd(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Lugar o enlace</label>
              <input
                type="text"
                value={formLocation}
                onChange={(e) => setFormLocation(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
              />
            </div>
            <div>
              <label className="block font-semibold mb-1">Recordatorio</label>
              <select
                value={formReminder}
                onChange={(e) => setFormReminder(Number(e.target.value))}
                className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
              >
                {REMINDER_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold mb-1">Vincular sesión (opcional)</label>
              <select
                value={formLinkedSessionId}
                onChange={(e) => setFormLinkedSessionId(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
              >
                <option value="">Ninguna sesión vinculada</option>
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.dateIso} · {s.title}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold mb-1">Vincular acta (opcional)</label>
              <select
                value={formLinkedActaId}
                onChange={(e) => setFormLinkedActaId(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
              >
                <option value="">Ninguna acta vinculada</option>
                {actas.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.consecutive} · {a.title}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block font-semibold mb-1">Descripción y orden tentativo</label>
            <textarea
              rows={3}
              value={formDesc}
              onChange={(e) => setFormDesc(e.target.value)}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
            />
          </div>

          {!editingAgendaId && (
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={formNotifyInvitees}
                onChange={(e) => setFormNotifyInvitees(e.target.checked)}
                className="h-4 w-4 rounded accent-emerald-700"
              />
              Enviar notificación interna a los integrantes convocados
            </label>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setEditorOpen(false)}
              className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 font-semibold cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[40px] rounded-xl bg-emerald-700 hover:bg-emerald-800 px-5 py-2 font-semibold text-white cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Guardando...' : editingAgendaId ? 'Guardar cambios' : 'Programar evento'}
            </button>
          </div>
        </form>
      </ResponsiveModal>

      {/* Modal Detalle + RSVP */}
      <ResponsiveModal
        open={Boolean(detailEvent)}
        onClose={() => setDetailEvent(null)}
        title={detailEvent?.title || 'Detalle de actividad'}
        maxWidthClass="sm:max-w-lg"
      >
        {detailEvent && (
          <div className="space-y-4 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 font-bold text-white"
                style={{ backgroundColor: detailEvent.colorHex || '#047857' }}
              >
                {SOURCE_LABELS[detailEvent.source]}
              </span>
              <span className="font-mono-num text-slate-600 dark:text-slate-300 font-semibold">
                {detailEvent.dateIso} · {detailEvent.startTime}–{detailEvent.endTime}
              </span>
            </div>

            {detailEvent.location && (
              <p className="flex items-center gap-1.5 text-slate-700 dark:text-slate-200">
                <MapPin className="h-4 w-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                <span>{detailEvent.location}</span>
              </p>
            )}

            {detailEvent.description && (
              <p className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3 text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
                {detailEvent.description}
              </p>
            )}

            {/* Enlaces rápidos */}
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => downloadIcs([detailEvent], `${detailEvent.id}.ics`)}
                className="min-h-[36px] inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" /> Añadir a mi calendario (.ics)
              </button>
              {detailEvent.linkedSessionId && onNavigateModule && (
                <button
                  type="button"
                  onClick={() => {
                    setDetailEvent(null);
                    onNavigateModule('sesiones');
                  }}
                  className="min-h-[36px] inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Users className="h-3.5 w-3.5" /> Ir a Sesión
                </button>
              )}
              {detailEvent.linkedActaId && onOpenActas && (
                <button
                  type="button"
                  onClick={() => {
                    const aid = detailEvent.linkedActaId!;
                    setDetailEvent(null);
                    onOpenActas(aid);
                  }}
                  className="min-h-[36px] inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 font-semibold hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <FileText className="h-3.5 w-3.5" /> Abrir Acta vinculada
                </button>
              )}
            </div>

            {/* Confirmación RSVP para eventos de Agenda */}
            {detailAgendaRaw && (
              <div className="border-t border-slate-200 dark:border-slate-800 pt-4 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <CheckCircle2 className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                    Confirmación de asistencia (RSVP)
                  </span>
                  <span className="font-mono-num text-[11px] text-slate-500">
                    {detailRsvps.filter((r) => r.status === 'asistire').length} asistirán ·{' '}
                    {detailRsvps.filter((r) => r.status === 'tal_vez').length} tal vez
                  </span>
                </div>

                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      { id: 'asistire', label: 'Asistiré' },
                      { id: 'tal_vez', label: 'Tal vez' },
                      { id: 'no_puedo', label: 'No puedo' },
                    ] as { id: AgendaRsvpStatus; label: string }[]
                  ).map((opt) => {
                    const active = myDetailRsvp?.status === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={rsvpBusy}
                        onClick={() => handleRsvp(detailAgendaRaw.id, opt.id)}
                        className={`min-h-[38px] rounded-xl border px-3.5 py-1.5 font-semibold transition-colors cursor-pointer ${
                          active
                            ? 'border-emerald-700 bg-emerald-700 text-white'
                            : 'border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>

                {detailRsvps.length > 0 && (
                  <div className="space-y-1 max-h-36 overflow-y-auto pt-1">
                    {detailRsvps.map((r) => (
                      <div
                        key={r.id}
                        className="flex items-center justify-between rounded-lg bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5"
                      >
                        <span className="font-medium text-slate-800 dark:text-slate-200">
                          {r.userName} ({r.roleLabel})
                        </span>
                        <span
                          className={`font-semibold ${
                            r.status === 'asistire'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : r.status === 'tal_vez'
                              ? 'text-amber-700 dark:text-amber-300'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {r.status === 'asistire'
                            ? 'Asistirá'
                            : r.status === 'tal_vez'
                            ? 'Tal vez'
                            : 'No puede'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}

                {canManageDetail && (
                  <div className="flex justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => openEditModal(detailAgendaRaw)}
                      className="min-h-[36px] inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Edit3 className="h-3.5 w-3.5" /> Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(detailAgendaRaw)}
                      className="min-h-[36px] inline-flex items-center gap-1 rounded-xl border border-rose-200 dark:border-rose-800 px-3 py-1.5 font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Eliminar
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </ResponsiveModal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Eliminar evento de agenda"
        description={
          deleteTarget
            ? `¿Deseas eliminar "${deleteTarget.title}" del ${deleteTarget.dateIso}? También se eliminarán sus confirmaciones RSVP.`
            : ''
        }
        confirmLabel="Sí, eliminar"
        loading={deleting}
        onConfirm={handleDeleteEvent}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
export default AgendaCalendarModule;
