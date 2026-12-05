import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarCheck2,
  CheckCircle2,
  Clock,
  Link2,
  Search,
  UserCheck,
  Users,
} from 'lucide-react';
import { computeActaQuorumSnapshot } from '../../../lib/actasLogic';
import { getEffectiveAttendanceMap } from '../../../lib/attendanceUtils';
import type {
  ActaAttendanceDetailStatus,
  ActaStructuredData,
  AttendanceRecord,
  CouncilSession,
  PublicCouncilor,
} from '../../../types/cmj';
import { AvatarBadge } from '../../public/AvatarBadge';

const ATTENDANCE_CHIP_OPTIONS: Array<{
  id: ActaAttendanceDetailStatus;
  label: string;
  activeCls: string;
}> = [
  {
    id: 'presente',
    label: 'Presente',
    activeCls: 'bg-emerald-700 text-white border-emerald-700',
  },
  {
    id: 'tarde',
    label: 'Llegó tarde',
    activeCls: 'bg-amber-600 text-white border-amber-600',
  },
  {
    id: 'salio_antes',
    label: 'Salió antes',
    activeCls: 'bg-orange-600 text-white border-orange-600',
  },
  {
    id: 'excusa',
    label: 'Excusa',
    activeCls: 'bg-sky-700 text-white border-sky-700',
  },
  {
    id: 'ausente',
    label: 'Ausente',
    activeCls: 'bg-rose-700 text-white border-rose-700',
  },
];

export function ActaQuorumSection({
  locked,
  sessions,
  attendanceRecords = [],
  activeCouncilors,
  editSessionId,
  onSessionIdChange,
  editQuorumCount,
  onQuorumCountChange,
  editQuorumRequired,
  onQuorumRequiredChange,
  structuredData,
  onUpdateStructuredData,
  onQuickAttendanceSync,
}: {
  locked: boolean;
  sessions: CouncilSession[];
  attendanceRecords?: AttendanceRecord[];
  activeCouncilors: PublicCouncilor[];
  editSessionId: string;
  onSessionIdChange: (sid: string) => void;
  editQuorumCount: number;
  onQuorumCountChange: (count: number) => void;
  editQuorumRequired: number;
  onQuorumRequiredChange: (req: number) => void;
  structuredData: ActaStructuredData;
  onUpdateStructuredData: (updater: (prev: ActaStructuredData) => ActaStructuredData) => void;
  onQuickAttendanceSync?: (
    sessionId: string,
    councilorUid: string,
    status: ActaAttendanceDetailStatus
  ) => Promise<void> | void;
}) {
  const [sessionSearch, setSessionSearch] = useState('');
  const [showSessionPicker, setShowSessionPicker] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'todos' | ActaAttendanceDetailStatus>('todos');
  const [councilorSearch, setCouncilorSearch] = useState('');
  const [syncingUid, setSyncingUid] = useState<string | null>(null);

  const linkedSession = useMemo(
    () => sessions.find((s) => s.id === editSessionId) || null,
    [sessions, editSessionId]
  );

  const effectiveSessionMap = useMemo(
    () => (linkedSession ? getEffectiveAttendanceMap(linkedSession, attendanceRecords) : {}),
    [linkedSession, attendanceRecords]
  );

  const attendanceNotes = structuredData.attendanceNotes || {};

  const snapshot = useMemo(
    () =>
      computeActaQuorumSnapshot({
        session: linkedSession,
        attendanceRecords,
        activeCouncilors,
        manualQuorumCount: editQuorumCount,
        manualQuorumRequired: editQuorumRequired,
        attendanceNotes,
      }),
    [linkedSession, attendanceRecords, activeCouncilors, editQuorumCount, editQuorumRequired, attendanceNotes]
  );

  const filteredSessions = useMemo(() => {
    const q = sessionSearch.trim().toLowerCase();
    return sessions
      .filter(
        (s) =>
          !q ||
          s.title.toLowerCase().includes(q) ||
          s.dateIso.toLowerCase().includes(q) ||
          s.location.toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [sessions, sessionSearch]);

  const councilorRows = useMemo(() => {
    const q = councilorSearch.trim().toLowerCase();
    return activeCouncilors
      .map((c) => {
        const note = attendanceNotes[c.uid];
        const status: ActaAttendanceDetailStatus | 'sin_marcar' =
          note?.status || effectiveSessionMap[c.uid] || 'sin_marcar';
        return { councilor: c, status, note };
      })
      .filter(({ councilor, status }) => {
        if (statusFilter !== 'todos' && status !== statusFilter) return false;
        if (q) {
          return (
            councilor.fullName.toLowerCase().includes(q) ||
            councilor.roleLabel.toLowerCase().includes(q) ||
            (councilor.affiliationName || '').toLowerCase().includes(q)
          );
        }
        return true;
      });
  }, [activeCouncilors, attendanceNotes, effectiveSessionMap, statusFilter, councilorSearch]);

  const handleLinkSession = (sess: CouncilSession) => {
    onSessionIdChange(sess.id);
    const snap = computeActaQuorumSnapshot({
      session: sess,
      attendanceRecords,
      activeCouncilors,
      manualQuorumRequired: sess.quorumRequired || editQuorumRequired,
      attendanceNotes,
    });
    onQuorumCountChange(snap.validAttendees);
    if ((sess.quorumRequired ?? 0) > 0) {
      onQuorumRequiredChange(sess.quorumRequired ?? 1);
    } else if (activeCouncilors.length > 0) {
      onQuorumRequiredChange(Math.floor(activeCouncilors.length / 2) + 1);
    }
    setShowSessionPicker(false);
  };

  const handleStatusSelect = async (
    councilorUid: string,
    nextStatus: ActaAttendanceDetailStatus
  ) => {
    if (locked) return;
    const nextNotes = {
      ...attendanceNotes,
      [councilorUid]: {
        ...attendanceNotes[councilorUid],
        status: nextStatus,
        arrivalTime:
          attendanceNotes[councilorUid]?.arrivalTime ||
          (nextStatus === 'presente' || nextStatus === 'tarde'
            ? new Date().toLocaleTimeString('es-CO', {
                hour: '2-digit',
                minute: '2-digit',
                hour12: false,
              })
            : undefined),
      },
    };
    onUpdateStructuredData((prev) => ({
      ...prev,
      attendanceNotes: nextNotes,
    }));

    const nextSnap = computeActaQuorumSnapshot({
      session: linkedSession,
      attendanceRecords,
      activeCouncilors,
      manualQuorumRequired: editQuorumRequired,
      attendanceNotes: nextNotes,
    });
    onQuorumCountChange(nextSnap.validAttendees);

    if (linkedSession && onQuickAttendanceSync) {
      setSyncingUid(councilorUid);
      try {
        await onQuickAttendanceSync(linkedSession.id, councilorUid, nextStatus);
      } finally {
        setSyncingUid(null);
      }
    }
  };

  const handleTimeChange = (
    councilorUid: string,
    field: 'arrivalTime' | 'departureTime',
    value: string
  ) => {
    if (locked) return;
    onUpdateStructuredData((prev) => ({
      ...prev,
      attendanceNotes: {
        ...(prev.attendanceNotes || {}),
        [councilorUid]: {
          ...(prev.attendanceNotes?.[councilorUid] || {
            status: effectiveSessionMap[councilorUid] || 'presente',
          }),
          [field]: value,
        },
      },
    }));
  };

  const hasAnyAttendanceData =
    Boolean(linkedSession) || Object.keys(attendanceNotes).length > 0;

  // Donut SVG ring geometry
  const ringRadius = 22;
  const ringCirc = 2 * Math.PI * ringRadius;
  const ringOffset = ringCirc - (snapshot.attendancePct / 100) * ringCirc;

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-xs font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            Sección 2 · Verificación de Quórum y Asistencia
          </h4>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {snapshot.summaryText} · Quórum reglamentario según Ley 1622 y Ley 1885
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!locked && (
            <button
              type="button"
              onClick={() => setShowSessionPicker((v) => !v)}
              className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-emerald-600 cursor-pointer"
            >
              <Link2 className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
              {linkedSession ? 'Cambiar sesión vinculada' : 'Vincular sesión'}
            </button>
          )}
        </div>
      </div>

      {/* KPI Cards + Donut */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3 flex items-center justify-between gap-3">
          <div>
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Asistentes válidos
            </p>
            <div className="flex items-center gap-1.5 mt-1">
              <input
                type="number"
                min={0}
                disabled={locked}
                aria-label="Asistentes válidos"
                value={Number.isFinite(editQuorumCount) ? editQuorumCount : 0}
                onChange={(e) => onQuorumCountChange(Math.max(0, Number(e.target.value) || 0))}
                className="w-14 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-sm font-extrabold font-mono-num text-slate-900 dark:text-white"
              />
              <span className="text-xs text-slate-500">de</span>
              <input
                type="number"
                min={0}
                disabled={locked}
                aria-label="Quórum requerido"
                value={Number.isFinite(editQuorumRequired) ? editQuorumRequired : 0}
                onChange={(e) => onQuorumRequiredChange(Math.max(0, Number(e.target.value) || 0))}
                className="w-14 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-sm font-extrabold font-mono-num text-slate-900 dark:text-white"
              />
            </div>
            <p className="text-[10px] text-slate-500 mt-1 font-mono-num">
              {snapshot.totalMembers} consejeros activos
            </p>
          </div>
          <svg viewBox="0 0 56 56" className="h-14 w-14 shrink-0" aria-hidden="true">
            <circle
              cx="28"
              cy="28"
              r={ringRadius}
              fill="none"
              stroke="currentColor"
              strokeWidth="5"
              className="text-slate-200 dark:text-slate-800"
            />
            <circle
              cx="28"
              cy="28"
              r={ringRadius}
              fill="none"
              stroke="currentColor"
              strokeWidth="5"
              strokeLinecap="round"
              strokeDasharray={ringCirc}
              strokeDashoffset={ringOffset}
              transform="rotate(-90 28 28)"
              className={
                snapshot.decisoryMet
                  ? 'text-emerald-600'
                  : snapshot.deliberativeMet
                    ? 'text-amber-500'
                    : 'text-rose-500'
              }
            />
            <text
              x="28"
              y="32"
              textAnchor="middle"
              className="fill-slate-800 dark:fill-slate-100 text-[11px] font-extrabold font-mono-num"
            >
              {snapshot.attendancePct}%
            </text>
          </svg>
        </div>

        <div
          className={`rounded-xl border p-3 flex flex-col justify-between ${
            snapshot.deliberativeMet
              ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50/60 dark:bg-emerald-950/25'
              : 'border-amber-200 dark:border-amber-900 bg-amber-50/50 dark:bg-amber-950/20'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              Quórum deliberatorio (1/3)
            </span>
            {snapshot.deliberativeMet ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
            ) : (
              <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
            )}
          </div>
          <p
            className={`text-sm font-extrabold mt-1 ${
              snapshot.deliberativeMet
                ? 'text-emerald-800 dark:text-emerald-300'
                : 'text-amber-800 dark:text-amber-300'
            }`}
          >
            {snapshot.deliberativeMet ? 'Alcanzado' : 'No alcanzado'}
          </p>
          <p className="text-[10px] text-slate-500 dark:text-slate-400">
            Permite instalar sesión y debatir
          </p>
        </div>

        <div
          className={`rounded-xl border p-3 flex flex-col justify-between ${
            snapshot.decisoryMet
              ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50/60 dark:bg-emerald-950/25'
              : 'border-rose-200 dark:border-rose-900 bg-rose-50/50 dark:bg-rose-950/20'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              Quórum decisorio
            </span>
            {snapshot.decisoryMet ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
            ) : (
              <AlertTriangle className="h-4 w-4 text-rose-600 dark:text-rose-400 shrink-0" />
            )}
          </div>
          <p
            className={`text-sm font-extrabold mt-1 ${
              snapshot.decisoryMet
                ? 'text-emerald-800 dark:text-emerald-300'
                : 'text-rose-800 dark:text-rose-300'
            }`}
          >
            {snapshot.decisoryMet ? 'Habilitado para votar' : 'Insuficiente para decidir'}
          </p>
          <p className="text-[10px] text-slate-500 dark:text-slate-400 font-mono-num">
            Requiere {snapshot.quorumRequired || 1} asistentes válidos
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3 flex flex-col justify-between">
          <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
            Excusas vs. Ausencias
          </span>
          <div className="flex items-baseline gap-3 mt-1 font-mono-num">
            <span className="text-sm font-extrabold text-sky-700 dark:text-sky-400">
              {snapshot.excusedCount} excusa(s)
            </span>
            <span className="text-sm font-extrabold text-rose-700 dark:text-rose-400">
              {snapshot.unexcusedCount} sin excusa
            </span>
          </div>
          <p className="text-[10px] text-slate-500 dark:text-slate-400 font-mono-num">
            {snapshot.tardeCount} tarde · {snapshot.salioAntesCount} salió antes
          </p>
        </div>
      </div>

      {/* Buscador de sesión vinculada */}
      {(showSessionPicker || (!linkedSession && !hasAnyAttendanceData && !locked)) && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20 p-3.5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <CalendarCheck2 className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
              Vincular sesión registrada para importar asistencia
            </p>
            {linkedSession && (
              <button
                type="button"
                onClick={() => onSessionIdChange('')}
                className="text-[11px] font-semibold text-rose-600 hover:underline cursor-pointer"
              >
                Desvincular sesión
              </button>
            )}
          </div>
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={sessionSearch}
              onChange={(e) => setSessionSearch(e.target.value)}
              placeholder="Buscar sesión por fecha, título o recinto..."
              className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 pl-8 pr-3 py-1.5 text-xs"
            />
          </div>
          {filteredSessions.length === 0 ? (
            <p className="text-xs text-slate-500">
              No hay sesiones registradas coincidentes. Puedes registrar la asistencia manualmente abajo.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-48 overflow-y-auto pr-1">
              {filteredSessions.map((s) => {
                const isSelected = s.id === editSessionId;
                const sSnap = computeActaQuorumSnapshot({
                  session: s,
                  attendanceRecords,
                  activeCouncilors,
                });
                return (
                  <button
                    key={s.id}
                    type="button"
                    disabled={locked}
                    onClick={() => handleLinkSession(s)}
                    className={`text-left rounded-xl border p-2.5 text-xs transition-colors cursor-pointer ${
                      isSelected
                        ? 'border-emerald-700 bg-emerald-100/70 dark:bg-emerald-950/60'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-emerald-500'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-num font-bold text-emerald-700 dark:text-emerald-400">
                        {s.dateIso}
                      </span>
                      <span className="font-mono-num text-[10px] text-slate-500">
                        {sSnap.validAttendees} asistentes
                      </span>
                    </div>
                    <p className="font-bold text-slate-900 dark:text-white truncate mt-0.5">
                      {s.title}
                    </p>
                    <p className="text-[10px] text-slate-500 truncate">{s.location}</p>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Listado de consejeros con control rápido de asistencia */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
            <Users className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
            Registro nominal de consejeros ({councilorRows.length})
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={councilorSearch}
              onChange={(e) => setCouncilorSearch(e.target.value)}
              placeholder="Filtrar consejero o curul..."
              className="min-h-[34px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1 text-xs"
            />
            <select
              aria-label="Filtrar estado de asistencia"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
              className="min-h-[34px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1 text-xs"
            >
              <option value="todos">Todos los estados</option>
              {ATTENDANCE_CHIP_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {activeCouncilors.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center text-xs text-slate-500 space-y-2">
            <UserCheck className="h-6 w-6 mx-auto text-slate-400" />
            <p>Aún no hay consejeros activos registrados en el directorio.</p>
          </div>
        ) : (
          <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 max-h-80 overflow-y-auto">
            {councilorRows.map(({ councilor, status, note }) => (
              <div
                key={councilor.uid}
                className="p-3 bg-white dark:bg-slate-950/40 flex flex-col xl:flex-row xl:items-center justify-between gap-2.5"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <AvatarBadge
                    name={councilor.fullName}
                    photoUrl={councilor.photoUrl}
                    thumbUrl={councilor.photoThumbUrl}
                    size="xs"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {councilor.fullName}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {councilor.roleLabel}
                      {councilor.affiliationName ? ` · ${councilor.affiliationName}` : ''}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {ATTENDANCE_CHIP_OPTIONS.map((opt) => {
                    const active = status === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        disabled={locked || syncingUid === councilor.uid}
                        onClick={() => void handleStatusSelect(councilor.uid, opt.id)}
                        className={`min-h-[30px] rounded-lg border px-2 py-1 text-[11px] font-semibold transition-colors cursor-pointer disabled:opacity-60 ${
                          active
                            ? opt.activeCls
                            : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:border-emerald-500'
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}

                  <div className="flex items-center gap-1 pl-1">
                    <Clock className="h-3 w-3 text-slate-400 shrink-0" />
                    <input
                      type="time"
                      disabled={locked}
                      title="Hora de llegada"
                      aria-label={`Hora de llegada de ${councilor.fullName}`}
                      value={note?.arrivalTime || ''}
                      onChange={(e) => handleTimeChange(councilor.uid, 'arrivalTime', e.target.value)}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-1.5 py-0.5 text-[10px] font-mono-num"
                    />
                    <span className="text-[10px] text-slate-400">-</span>
                    <input
                      type="time"
                      disabled={locked}
                      title="Hora de salida"
                      aria-label={`Hora de salida de ${councilor.fullName}`}
                      value={note?.departureTime || ''}
                      onChange={(e) =>
                        handleTimeChange(councilor.uid, 'departureTime', e.target.value)
                      }
                      className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-1.5 py-0.5 text-[10px] font-mono-num"
                    />
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
