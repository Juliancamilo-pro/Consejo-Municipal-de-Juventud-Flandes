import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarCheck2,
  CheckCircle2,
  Clock,
  Link2,
  Lock,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  Unlock,
  UserCheck,
  UserMinus,
  Users,
} from 'lucide-react';
import { computeActaQuorumSnapshot } from '../../../lib/actasLogic';
import { getEffectiveAttendanceMap } from '../../../lib/attendanceUtils';
import type {
  ActaAttendanceDetailStatus,
  ActaManualAttendee,
  ActaStatus,
  ActaStructuredData,
  AttendanceRecord,
  CouncilSession,
  PublicCouncilor,
} from '../../../types/cmj';
import { AvatarBadge } from '../../public/AvatarBadge';
import { useToast } from '../../ToastProvider';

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
  actaStatus,
  canEditContent = true,
  canReopenActa = false,
  onReopenActa,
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
  onSaveAttendanceImmediate,
}: {
  locked: boolean;
  actaStatus?: ActaStatus;
  canEditContent?: boolean;
  canReopenActa?: boolean;
  onReopenActa?: (reason?: string) => Promise<void>;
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
  onSaveAttendanceImmediate?: (payload: {
    structuredData: ActaStructuredData;
    quorumCount: number;
    quorumRequired: number;
    syncedCouncilor?: { uid: string; status: ActaAttendanceDetailStatus };
  }) => Promise<boolean>;
}) {
  const { showToast } = useToast();
  const [sessionSearch, setSessionSearch] = useState('');
  const [showSessionPicker, setShowSessionPicker] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'todos' | ActaAttendanceDetailStatus>('todos');
  const [councilorSearch, setCouncilorSearch] = useState('');
  const [syncingUid, setSyncingUid] = useState<string | null>(null);
  const [reopening, setReopening] = useState(false);
  const [syncingSession, setSyncingSession] = useState(false);
  const [showExcluded, setShowExcluded] = useState(false);

  // Estado formulario de asistente manual / invitado
  const [showManualForm, setShowManualForm] = useState(false);
  const [manualName, setManualName] = useState('');
  const [manualRole, setManualRole] = useState('Invitado(a) institucional');
  const [manualStatus, setManualStatus] = useState<ActaAttendanceDetailStatus>('presente');
  const [manualCountsQuorum, setManualCountsQuorum] = useState(false);

  const linkedSession = useMemo(
    () => sessions.find((s) => s.id === editSessionId) || null,
    [sessions, editSessionId]
  );

  const effectiveSessionMap = useMemo(
    () => (linkedSession ? getEffectiveAttendanceMap(linkedSession, attendanceRecords) : {}),
    [linkedSession, attendanceRecords]
  );

  const attendanceNotes = structuredData.attendanceNotes || {};
  const manualAttendees = structuredData.manualAttendees || [];
  const excludedUids = structuredData.excludedCouncilorUids || [];
  const excludedSet = useMemo(() => new Set(excludedUids), [excludedUids]);

  const snapshot = useMemo(
    () =>
      computeActaQuorumSnapshot({
        session: linkedSession,
        attendanceRecords,
        activeCouncilors,
        manualQuorumCount: editQuorumCount,
        manualQuorumRequired: editQuorumRequired,
        attendanceNotes,
        manualAttendees,
        excludedCouncilorUids: excludedUids,
      }),
    [
      linkedSession,
      attendanceRecords,
      activeCouncilors,
      editQuorumCount,
      editQuorumRequired,
      attendanceNotes,
      manualAttendees,
      excludedUids,
    ]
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
      .filter((c) => showExcluded || !excludedSet.has(c.uid))
      .map((c) => {
        const note = attendanceNotes[c.uid];
        const status: ActaAttendanceDetailStatus | 'sin_marcar' =
          note?.status || effectiveSessionMap[c.uid] || 'sin_marcar';
        return { councilor: c, status, note, isExcluded: excludedSet.has(c.uid) };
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
  }, [
    activeCouncilors,
    attendanceNotes,
    effectiveSessionMap,
    statusFilter,
    councilorSearch,
    excludedSet,
    showExcluded,
  ]);

  const persistStructuredAttendance = async (params: {
    nextStructured: ActaStructuredData;
    prevStructured: ActaStructuredData;
    prevQuorumCount: number;
    syncedCouncilor?: { uid: string; status: ActaAttendanceDetailStatus };
    successMessage?: string;
  }) => {
    const nextSnap = computeActaQuorumSnapshot({
      session: linkedSession,
      attendanceRecords,
      activeCouncilors,
      manualQuorumRequired: editQuorumRequired,
      attendanceNotes: params.nextStructured.attendanceNotes || {},
      manualAttendees: params.nextStructured.manualAttendees || [],
      excludedCouncilorUids: params.nextStructured.excludedCouncilorUids || [],
    });

    // Actualización optimista inmediata
    onUpdateStructuredData(() => params.nextStructured);
    onQuorumCountChange(nextSnap.validAttendees);

    if (!onSaveAttendanceImmediate) {
      if (params.successMessage) showToast(params.successMessage, 'success');
      return true;
    }

    const ok = await onSaveAttendanceImmediate({
      structuredData: params.nextStructured,
      quorumCount: nextSnap.validAttendees,
      quorumRequired: editQuorumRequired,
      syncedCouncilor: params.syncedCouncilor,
    });

    if (ok) {
      if (params.successMessage) showToast(params.successMessage, 'success');
      return true;
    }

    // Reversión limpia si falló la persistencia en servidor
    onUpdateStructuredData(() => params.prevStructured);
    onQuorumCountChange(params.prevQuorumCount);
    return false;
  };

  const handleLinkSession = (sess: CouncilSession) => {
    onSessionIdChange(sess.id);
    const snap = computeActaQuorumSnapshot({
      session: sess,
      attendanceRecords,
      activeCouncilors,
      manualQuorumRequired: sess.quorumRequired || editQuorumRequired,
      attendanceNotes,
      manualAttendees,
      excludedCouncilorUids: excludedUids,
    });
    onQuorumCountChange(snap.validAttendees);
    if ((sess.quorumRequired ?? 0) > 0) {
      onQuorumRequiredChange(sess.quorumRequired ?? 1);
    } else if (activeCouncilors.length > 0) {
      onQuorumRequiredChange(Math.floor(activeCouncilors.length / 2) + 1);
    }
    setShowSessionPicker(false);
    showToast(`Sesión vinculada: ${sess.title} (recuerda guardar el acta)`, 'info');
  };

  const handleSyncFromLinkedSession = async () => {
    if (locked || !linkedSession) return;
    setSyncingSession(true);
    try {
      const prevStructured = structuredData;
      const prevQuorum = editQuorumCount;
      const eff = getEffectiveAttendanceMap(linkedSession, attendanceRecords);
      const mergedNotes: NonNullable<ActaStructuredData['attendanceNotes']> = {
        ...attendanceNotes,
      };
      for (const c of activeCouncilors) {
        if (excludedSet.has(c.uid)) continue;
        const sessStatus = eff[c.uid];
        if (sessStatus) {
          mergedNotes[c.uid] = {
            ...mergedNotes[c.uid],
            status: sessStatus,
          };
        }
      }
      await persistStructuredAttendance({
        nextStructured: { ...structuredData, attendanceNotes: mergedNotes },
        prevStructured,
        prevQuorumCount: prevQuorum,
        successMessage: `Asistencia sincronizada desde "${linkedSession.title}"`,
      });
    } finally {
      setSyncingSession(false);
    }
  };

  const handleStatusSelect = async (
    councilor: PublicCouncilor,
    nextStatus: ActaAttendanceDetailStatus
  ) => {
    if (locked) {
      showToast(
        actaStatus === 'aprobada' || actaStatus === 'firmada' || actaStatus === 'archivada'
          ? 'El acta está bloqueada por su estado actual. Reábrela a revisión para modificar asistencia.'
          : 'No tienes permiso para modificar la asistencia de esta acta.',
        'error'
      );
      return;
    }

    const prevStructured = structuredData;
    const prevQuorum = editQuorumCount;
    const prevNote = attendanceNotes[councilor.uid];
    const nowTime = new Date().toLocaleTimeString('es-CO', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });

    const nextNotes = {
      ...attendanceNotes,
      [councilor.uid]: {
        ...prevNote,
        status: nextStatus,
        arrivalTime:
          prevNote?.arrivalTime ||
          (nextStatus === 'presente' || nextStatus === 'tarde' ? nowTime : undefined),
        departureTime:
          nextStatus === 'salio_antes' ? prevNote?.departureTime || nowTime : prevNote?.departureTime,
      },
    };

    const statusLabel =
      ATTENDANCE_CHIP_OPTIONS.find((o) => o.id === nextStatus)?.label || nextStatus;

    setSyncingUid(councilor.uid);
    try {
      await persistStructuredAttendance({
        nextStructured: { ...structuredData, attendanceNotes: nextNotes },
        prevStructured,
        prevQuorumCount: prevQuorum,
        syncedCouncilor: { uid: councilor.uid, status: nextStatus },
        successMessage: `${councilor.fullName}: ${statusLabel}`,
      });
    } finally {
      setSyncingUid(null);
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

  const handleTimeBlurPersist = async () => {
    if (locked || !onSaveAttendanceImmediate) return;
    await onSaveAttendanceImmediate({
      structuredData,
      quorumCount: snapshot.validAttendees,
      quorumRequired: editQuorumRequired,
    });
  };

  const handleToggleExcludeCouncilor = async (councilor: PublicCouncilor) => {
    if (locked) return;
    const prevStructured = structuredData;
    const prevQuorum = editQuorumCount;
    const isExcluded = excludedSet.has(councilor.uid);
    const nextExcluded = isExcluded
      ? excludedUids.filter((u) => u !== councilor.uid)
      : [...excludedUids, councilor.uid];

    await persistStructuredAttendance({
      nextStructured: { ...structuredData, excludedCouncilorUids: nextExcluded },
      prevStructured,
      prevQuorumCount: prevQuorum,
      successMessage: isExcluded
        ? `${councilor.fullName} reincorporado al registro de esta acta`
        : `${councilor.fullName} excluido de esta acta`,
    });
  };

  const handleAddManualAttendee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (locked) return;
    const cleanName = manualName.trim();
    if (cleanName.length < 2) {
      showToast('Escribe el nombre completo del asistente o invitado.', 'error');
      return;
    }

    const prevStructured = structuredData;
    const prevQuorum = editQuorumCount;
    const newItem: ActaManualAttendee = {
      id: `man_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      fullName: cleanName.slice(0, 120),
      roleLabel: manualRole.trim().slice(0, 80) || 'Invitado(a)',
      status: manualStatus,
      countsForQuorum: manualCountsQuorum,
      arrivalTime:
        manualStatus === 'presente' || manualStatus === 'tarde'
          ? new Date().toLocaleTimeString('es-CO', {
              hour: '2-digit',
              minute: '2-digit',
              hour12: false,
            })
          : undefined,
    };

    const ok = await persistStructuredAttendance({
      nextStructured: {
        ...structuredData,
        manualAttendees: [...manualAttendees, newItem],
      },
      prevStructured,
      prevQuorumCount: prevQuorum,
      successMessage: `Asistente agregado: ${newItem.fullName}`,
    });
    if (ok) {
      setManualName('');
      setShowManualForm(false);
    }
  };

  const handleManualAttendeeStatus = async (
    itemId: string,
    nextStatus: ActaAttendanceDetailStatus
  ) => {
    if (locked) return;
    const prevStructured = structuredData;
    const prevQuorum = editQuorumCount;
    const nextManual = manualAttendees.map((m) =>
      m.id === itemId ? { ...m, status: nextStatus } : m
    );
    await persistStructuredAttendance({
      nextStructured: { ...structuredData, manualAttendees: nextManual },
      prevStructured,
      prevQuorumCount: prevQuorum,
      successMessage: 'Estado del asistente actualizado',
    });
  };

  const handleToggleManualQuorumFlag = async (itemId: string) => {
    if (locked) return;
    const prevStructured = structuredData;
    const prevQuorum = editQuorumCount;
    const nextManual = manualAttendees.map((m) =>
      m.id === itemId ? { ...m, countsForQuorum: !m.countsForQuorum } : m
    );
    await persistStructuredAttendance({
      nextStructured: { ...structuredData, manualAttendees: nextManual },
      prevStructured,
      prevQuorumCount: prevQuorum,
      successMessage: 'Cómputo de quórum recalculado',
    });
  };

  const handleRemoveManualAttendee = async (itemId: string) => {
    if (locked) return;
    const prevStructured = structuredData;
    const prevQuorum = editQuorumCount;
    const nextManual = manualAttendees.filter((m) => m.id !== itemId);
    await persistStructuredAttendance({
      nextStructured: { ...structuredData, manualAttendees: nextManual },
      prevStructured,
      prevQuorumCount: prevQuorum,
      successMessage: 'Asistente retirado del acta',
    });
  };

  const hasAnyAttendanceData =
    Boolean(linkedSession) ||
    Object.keys(attendanceNotes).length > 0 ||
    manualAttendees.length > 0;

  const isStatusBlocked =
    actaStatus === 'aprobada' || actaStatus === 'firmada' || actaStatus === 'archivada';

  // Donut SVG ring geometry
  const ringRadius = 22;
  const ringCirc = 2 * Math.PI * ringRadius;
  const ringOffset = ringCirc - (snapshot.attendancePct / 100) * ringCirc;

  return (
    <div className="cmj-section-card space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h4 className="cmj-section-title">
            Sección 2 · Verificación de Quórum y Asistencia
          </h4>
          <p className="cmj-section-subtitle tabular-nums">
            {snapshot.summaryText} · Quórum reglamentario según Ley 1622 y Ley 1885
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!locked && linkedSession && (
            <button
              type="button"
              disabled={syncingSession}
              onClick={() => void handleSyncFromLinkedSession()}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 px-3.5 py-2 text-xs font-semibold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${syncingSession ? 'animate-spin' : ''}`} />
              Sincronizar desde sesión
            </button>
          )}
          {!locked && (
            <button
              type="button"
              onClick={() => setShowSessionPicker((v) => !v)}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-emerald-600 cursor-pointer"
            >
              <Link2 className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
              {linkedSession ? 'Cambiar sesión vinculada' : 'Vincular sesión'}
            </button>
          )}
          {!locked && (
            <button
              type="button"
              onClick={() => setShowManualForm((v) => !v)}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-3.5 py-2 text-xs font-bold text-white cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" /> Agregar asistente
            </button>
          )}
        </div>
      </div>

      {/* Aviso explícito cuando la asistencia está bloqueada */}
      {locked && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/25 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-start gap-2.5 text-amber-950 dark:text-amber-100">
            <Lock className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">
                {isStatusBlocked
                  ? actaStatus === 'aprobada'
                    ? 'Asistencia bloqueada: el acta está Aprobada en recolección de firmas'
                    : `Asistencia bloqueada: el acta está en estado ${actaStatus}`
                  : 'Asistencia en modo solo lectura para tu rol actual'}
              </p>
              <p className="text-[11px] opacity-90 mt-0.5">
                {isStatusBlocked
                  ? 'Solo Presidente, Secretario o Administrador técnico pueden reabrir el acta a Revisión para agregar, quitar o modificar asistentes.'
                  : 'Solicita a Secretaría, Presidencia o al autor del acta que realice ajustes de quórum.'}
              </p>
            </div>
          </div>
          {isStatusBlocked && canReopenActa && onReopenActa && (
            <button
              type="button"
              disabled={reopening}
              onClick={async () => {
                setReopening(true);
                try {
                  await onReopenActa('Reapertura para ajuste de asistentes o quórum');
                } finally {
                  setReopening(false);
                }
              }}
              className="min-h-[40px] shrink-0 inline-flex items-center gap-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 px-3.5 py-2 text-xs font-bold text-white cursor-pointer disabled:opacity-50"
            >
              <Unlock className="h-3.5 w-3.5" />
              {reopening ? 'Reabriendo...' : 'Reabrir a revisión'}
            </button>
          )}
        </div>
      )}

      {/* KPI Cards + Donut */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 items-stretch">
        <div className="h-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 flex flex-col justify-between items-center text-center gap-2.5">
          <svg viewBox="0 0 56 56" className="h-16 w-16 shrink-0" aria-hidden="true">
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
          <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Asistentes válidos
          </p>
          <div className="flex items-center justify-center gap-2">
            <input
              type="number"
              min={0}
              disabled={locked}
              aria-label="Asistentes válidos"
              value={Number.isFinite(editQuorumCount) ? editQuorumCount : 0}
              onChange={(e) => onQuorumCountChange(Math.max(0, Number(e.target.value) || 0))}
              className="w-[72px] min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-2 text-center text-sm font-extrabold font-mono-num tabular-nums text-slate-900 dark:text-white"
            />
            <span className="text-xs font-bold text-slate-500">de</span>
            <input
              type="number"
              min={0}
              disabled={locked}
              aria-label="Quórum requerido"
              value={Number.isFinite(editQuorumRequired) ? editQuorumRequired : 0}
              onChange={(e) => onQuorumRequiredChange(Math.max(0, Number(e.target.value) || 0))}
              className="w-[72px] min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-2 text-center text-sm font-extrabold font-mono-num tabular-nums text-slate-900 dark:text-white"
            />
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num tabular-nums">
            {snapshot.validAttendees} de {snapshot.totalMembers} integrantes · {snapshot.guestCount}{' '}
            invitado(s)
          </p>
        </div>

        <div
          className={`h-full rounded-xl border p-4 flex flex-col justify-between items-center text-center gap-2.5 ${
            snapshot.deliberativeMet
              ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50/60 dark:bg-emerald-950/25'
              : 'border-amber-200 dark:border-amber-900 bg-amber-50/50 dark:bg-amber-950/20'
          }`}
        >
          <div className="flex items-center justify-center gap-2">
            {snapshot.deliberativeMet ? (
              <CheckCircle2 className="h-5 w-5 text-emerald-700 dark:text-emerald-400 shrink-0" />
            ) : (
              <AlertTriangle className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0" />
            )}
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Quórum deliberatorio (1/3)
            </span>
          </div>
          <p
            className={`text-base font-extrabold ${
              snapshot.deliberativeMet
                ? 'text-emerald-800 dark:text-emerald-300'
                : 'text-amber-800 dark:text-amber-300'
            }`}
          >
            {snapshot.deliberativeMet ? 'Alcanzado' : 'No alcanzado'}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Permite instalar sesión y debatir
          </p>
        </div>

        <div
          className={`h-full rounded-xl border p-4 flex flex-col justify-between items-center text-center gap-2.5 ${
            snapshot.decisoryMet
              ? 'border-emerald-200 dark:border-emerald-900 bg-emerald-50/60 dark:bg-emerald-950/25'
              : 'border-rose-200 dark:border-rose-900 bg-rose-50/50 dark:bg-rose-950/20'
          }`}
        >
          <div className="flex items-center justify-center gap-2">
            {snapshot.decisoryMet ? (
              <CheckCircle2 className="h-5 w-5 text-emerald-700 dark:text-emerald-400 shrink-0" />
            ) : (
              <AlertTriangle className="h-5 w-5 text-rose-600 dark:text-rose-400 shrink-0" />
            )}
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Quórum decisorio
            </span>
          </div>
          <p
            className={`text-base font-extrabold ${
              snapshot.decisoryMet
                ? 'text-emerald-800 dark:text-emerald-300'
                : 'text-rose-800 dark:text-rose-300'
            }`}
          >
            {snapshot.decisoryMet ? 'Habilitado para votar' : 'Insuficiente para decidir'}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num tabular-nums">
            Requiere {snapshot.quorumRequired || 1} asistentes válidos
          </p>
        </div>

        <div className="h-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 flex flex-col justify-between items-center text-center gap-2.5">
          <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
            Excusas vs. Ausencias
          </span>
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1.5 font-mono-num tabular-nums">
            <span className="text-sm font-extrabold text-sky-700 dark:text-sky-400 whitespace-nowrap">
              {snapshot.excusedCount} excusa(s)
            </span>
            <span className="text-sm font-extrabold text-rose-700 dark:text-rose-400 whitespace-nowrap">
              {snapshot.unexcusedCount} sin excusa
            </span>
          </div>
          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num tabular-nums">
            {snapshot.tardeCount} tarde · {snapshot.salioAntesCount} salió antes
          </p>
        </div>
      </div>

      {/* Formulario rápido para agregar asistente manual / invitado externo */}
      {showManualForm && !locked && (
        <form
          onSubmit={handleAddManualAttendee}
          className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20 p-5 space-y-4"
        >
          <p className="text-xs font-bold text-slate-900 dark:text-white">
            Agregar asistente o invitado(a) a esta acta
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="sm:col-span-2">
              <label className="cmj-label">Nombre completo *</label>
              <input
                type="text"
                required
                value={manualName}
                onChange={(e) => setManualName(e.target.value)}
                placeholder="Ej: María Fernanda Gómez..."
                className="cmj-input"
              />
            </div>
            <div>
              <label className="cmj-label">Cargo o entidad</label>
              <input
                type="text"
                value={manualRole}
                onChange={(e) => setManualRole(e.target.value)}
                placeholder="Ej: Alcaldía / Personería"
                className="cmj-input"
              />
            </div>
            <div>
              <label className="cmj-label">Estado de asistencia</label>
              <select
                aria-label="Estado asistente manual"
                value={manualStatus}
                onChange={(e) => setManualStatus(e.target.value as ActaAttendanceDetailStatus)}
                className="cmj-input"
              >
                {ATTENDANCE_CHIP_OPTIONS.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={manualCountsQuorum}
                onChange={(e) => setManualCountsQuorum(e.target.checked)}
              />
              <span>Cuenta para el cálculo de quórum (miembro con voz y voto)</span>
            </label>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setShowManualForm(false)}
                className="min-h-[34px] rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1 text-xs font-semibold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="submit"
                className="min-h-[34px] rounded-xl bg-emerald-700 hover:bg-emerald-800 px-3.5 py-1 text-xs font-bold text-white cursor-pointer"
              >
                Guardar asistente
              </button>
            </div>
          </div>
        </form>
      )}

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
            <Search className="h-4 w-4 text-slate-400 pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={sessionSearch}
              onChange={(e) => setSessionSearch(e.target.value)}
              placeholder="Buscar sesión por fecha, título o recinto..."
              className="cmj-input cmj-input-with-icon"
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

      {/* Listado de consejeros con control inmediato de asistencia */}
      <div className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
              <Users className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
              Registro nominal de consejeros ({councilorRows.length})
            </p>
            {excludedUids.length > 0 && (
              <button
                type="button"
                onClick={() => setShowExcluded((v) => !v)}
                className="text-[11px] font-semibold text-amber-700 dark:text-amber-400 hover:underline cursor-pointer"
              >
                {showExcluded
                  ? 'Ocultar excluidos'
                  : `Ver ${excludedUids.length} excluido(s)`}
              </button>
            )}
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 w-full sm:w-auto">
            <div className="relative flex-1 sm:min-w-[260px]">
              <Search className="h-4 w-4 text-slate-400 pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={councilorSearch}
                onChange={(e) => setCouncilorSearch(e.target.value)}
                placeholder="Filtrar consejero o curul..."
                className="cmj-input cmj-input-with-icon"
              />
            </div>
            <select
              aria-label="Filtrar estado de asistencia"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as typeof statusFilter)}
              className="cmj-input sm:w-48"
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
          <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 max-h-96 overflow-y-auto">
            {councilorRows.map(({ councilor, status, note, isExcluded }) => (
              <div
                key={councilor.uid}
                className={`p-3.5 flex flex-col xl:flex-row xl:items-center justify-between gap-3 ${
                  isExcluded
                    ? 'bg-slate-100/70 dark:bg-slate-900/80 opacity-65'
                    : 'bg-white dark:bg-slate-950/40'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0">
                  <AvatarBadge
                    name={councilor.fullName}
                    photoUrl={councilor.photoUrl}
                    thumbUrl={councilor.photoThumbUrl}
                    size="xs"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 dark:text-white break-words">
                      {councilor.fullName}
                      {isExcluded ? ' (Excluido del acta)' : ''}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 break-words">
                      {councilor.roleLabel}
                      {councilor.affiliationName ? ` · ${councilor.affiliationName}` : ''}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {!isExcluded &&
                    ATTENDANCE_CHIP_OPTIONS.map((opt) => {
                      const active = status === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={syncingUid === councilor.uid}
                          onClick={() => void handleStatusSelect(councilor, opt.id)}
                          className={`min-h-[36px] rounded-xl border px-2.5 py-1.5 text-[11px] font-semibold transition-colors duration-150 ${
                            locked
                              ? 'opacity-50 cursor-not-allowed'
                              : 'cursor-pointer'
                          } ${
                            active
                              ? opt.activeCls
                              : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:border-emerald-500'
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}

                  {!isExcluded && (
                    <div className="flex items-center gap-1 pl-1">
                      <Clock className="h-3 w-3 text-slate-400 shrink-0" />
                      <input
                        type="time"
                        disabled={locked}
                        title="Hora de llegada"
                        aria-label={`Hora de llegada de ${councilor.fullName}`}
                        value={note?.arrivalTime || ''}
                        onChange={(e) =>
                          handleTimeChange(councilor.uid, 'arrivalTime', e.target.value)
                        }
                        onBlur={() => void handleTimeBlurPersist()}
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
                        onBlur={() => void handleTimeBlurPersist()}
                        className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-1.5 py-0.5 text-[10px] font-mono-num"
                      />
                    </div>
                  )}

                  {!locked && (
                    <button
                      type="button"
                      title={
                        isExcluded
                          ? 'Reincorporar consejero al acta'
                          : 'Quitar de la lista de esta acta'
                      }
                      onClick={() => void handleToggleExcludeCouncilor(councilor)}
                      className="min-h-[30px] inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:text-rose-600 hover:border-rose-300 cursor-pointer"
                    >
                      {isExcluded ? (
                        <>
                          <RotateCcw className="h-3 w-3" /> Incluir
                        </>
                      ) : (
                        <UserMinus className="h-3 w-3" />
                      )}
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Asistentes manuales e invitados agregados */}
      {manualAttendees.length > 0 && (
        <div className="space-y-2 pt-1">
          <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
            Asistentes manuales e invitados ({manualAttendees.length})
          </p>
          <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
            {manualAttendees.map((item) => (
              <div
                key={item.id}
                className="p-3 bg-white dark:bg-slate-950/40 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="text-xs font-bold text-slate-900 dark:text-white break-words">
                    {item.fullName}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {item.roleLabel} ·{' '}
                    {item.countsForQuorum ? 'Computa para quórum' : 'Asistente invitado'}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {ATTENDANCE_CHIP_OPTIONS.map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={locked}
                      onClick={() => void handleManualAttendeeStatus(item.id, opt.id)}
                      className={`min-h-[28px] rounded-lg border px-2 py-0.5 text-[11px] font-semibold cursor-pointer disabled:opacity-50 ${
                        item.status === opt.id
                          ? opt.activeCls
                          : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                  {!locked && (
                    <>
                      <button
                        type="button"
                        onClick={() => void handleToggleManualQuorumFlag(item.id)}
                        className="min-h-[28px] rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-0.5 text-[10px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                        title="Alternar si computa para quórum"
                      >
                        {item.countsForQuorum ? 'Con voto' : 'Invitado'}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleRemoveManualAttendee(item.id)}
                        className="min-h-[28px] rounded-lg border border-rose-200 dark:border-rose-900 px-2 py-0.5 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                        aria-label={`Quitar a ${item.fullName}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
