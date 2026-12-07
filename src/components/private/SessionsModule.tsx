import React, { useEffect, useMemo, useState } from 'react';
import {
  BellRing,
  CalendarClock,
  CheckCircle2,
  Clock,
  Edit3,
  ExternalLink,
  FileCheck,
  Maximize2,
  Plus,
  Printer,
  QrCode,
  RefreshCw,
  Save,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { ApiRequestError, apiRequest } from '../../lib/apiClient';
import {
  computeCommissionAttendanceRate,
  computeCouncilorAttendanceStats,
  computeGlobalAttendanceAnalytics,
  computeSessionQuorum,
  getEffectiveAttendanceMap,
} from '../../lib/attendanceUtils';
import { useUnsavedChangesGuard } from '../../lib/unsavedChanges';
import type {
  AccessTier,
  AttendanceHistoryEntry,
  AttendanceRecord,
  AttendanceStatus,
  Commission,
  CouncilSession,
  LetterComposerPrefill,
  PortalActa,
  PublicCouncilor,
  RoleLabel,
  RoleTerm,
  SessionAgendaProposal,
} from '../../types/cmj';
import { MediaUploader, type UploadedFileInfo } from '../MediaUploader';
import { AgendaItemReadonly } from '../actas/OrdenDelDia';
import { useToast } from '../ToastProvider';
import { EmptyState } from '../ui/AnimatedPrimitives';
import { ConfirmDialog, DataToolbar, PaginationBar } from '../ui/DataTableUI';
import { recordAudit } from './auditHelper';
import { PermissionDeniedBanner, usePermissions } from './PermissionGate';
import { SessionAnalyticsSection } from './sessions/SessionAnalyticsSection';
import { SessionAttendancePanel } from './sessions/SessionAttendancePanel';
import { SessionExcusesPanel } from './sessions/SessionExcusesPanel';
import { SessionExcuseModal, SessionPrintableModal } from './sessions/SessionModals';
import { SessionQrModal } from './sessions/SessionQrModal';
import { DeterministicQrSvg, generateSessionCode } from './sessions/sessionShared';

export function SessionsModule({
  uid,
  actorName,
  actorRoleLabel,
  accessTier: _accessTier,
  sessions,
  attendanceRecords = [],
  attendanceHistory = [],
  actas = [],
  publicCouncilors,
  commissions = [],
  roleTerms = [],
  sessionAgendaProposals = [],
  onOpenActas,
  onEmitCitationLetter,
  onOpenSpreadsheets,
}: {
  uid: string;
  actorName: string;
  actorRoleLabel: RoleLabel;
  accessTier: AccessTier;
  sessions: CouncilSession[];
  attendanceRecords?: AttendanceRecord[];
  attendanceHistory?: AttendanceHistoryEntry[];
  actas?: PortalActa[];
  publicCouncilors: PublicCouncilor[];
  commissions?: Commission[];
  roleTerms?: RoleTerm[];
  sessionAgendaProposals?: SessionAgendaProposal[];
  onOpenActas?: (sessionId: string, existingActaId?: string) => void;
  onEmitCitationLetter?: (prefill: LetterComposerPrefill) => void;
  onOpenSpreadsheets?: () => void;
}) {
  const { showToast } = useToast();
  const { can } = usePermissions();
  const canCreateSession = can('sesiones.crear');
  const canEditSession = can('sesiones.editar');
  const canDeleteSession = can('sesiones.eliminar');
  const canManageAttendance = can('sesiones.asistencia_gestionar');
  const canProposeAgenda = can('sesiones.proponer_agenda');

  const activeCouncilors = useMemo(
    () =>
      publicCouncilors
        .filter((c) => c.active)
        .sort((a, b) => (a.displayOrder ?? 50) - (b.displayOrder ?? 50)),
    [publicCouncilors]
  );

  // Convocar nueva sesión
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [title, setTitle] = useState('');
  const [sessionType, setSessionType] = useState('Ordinaria');
  const [commissionId, setCommissionId] = useState('');
  const [dateIso, setDateIso] = useState(() => new Date().toISOString().slice(0, 10));
  const [timeRange, setTimeRange] = useState('4:00 PM - 6:00 PM');
  const [location, setLocation] = useState('Recinto CMJ — Alcaldía de Flandes');
  const [agenda, setAgenda] = useState('');
  const [quorumRequired, setQuorumRequired] = useState<number>(
    Math.max(1, Math.ceil((activeCouncilors.length || 1) / 2) + 1)
  );
  const [lateAfterMinutes, setLateAfterMinutes] = useState<number>(15);
  const [qrDurationMins, setQrDurationMins] = useState<number>(120);
  const [saving, setSaving] = useState(false);

  // Selección y edición de sesión
  const [activeSessionId, setActiveSessionId] = useState<string>(sessions[0]?.id || '');
  const [sessionSearch, setSessionSearch] = useState('');
  const [sessionStatusFilter, setSessionStatusFilter] = useState<
    'todas' | 'programada' | 'en_curso' | 'finalizada'
  >('todas');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(6);

  const [editingSession, setEditingSession] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editType, setEditType] = useState('Ordinaria');
  const [editCommissionId, setEditCommissionId] = useState('');
  const [editDate, setEditDate] = useState('');
  const [editTime, setEditTime] = useState('');
  const [editLocation, setEditLocation] = useState('');
  const [editAgenda, setEditAgenda] = useState('');
  const [editQuorum, setEditQuorum] = useState(1);
  const [editLateAfterMinutes, setEditLateAfterMinutes] = useState(15);

  const [deleteTarget, setDeleteTarget] = useState<CouncilSession | null>(null);
  const [deleting, setDeleting] = useState(false);

  // QR, auto-registro y recordatorio
  const [selfCodeInput, setSelfCodeInput] = useState('');
  const [checkingIn, setCheckingIn] = useState(false);
  const [rotatingQr, setRotatingQr] = useState(false);
  const [rotateMinutes, setRotateMinutes] = useState(30);
  const [qrProjectModalOpen, setQrProjectModalOpen] = useState(false);
  const [sendingReminder, setSendingReminder] = useState(false);
  const [nowTs, setNowTs] = useState(() => Date.now());

  // Borrador masivo de asistencia
  const [draftAttendanceMap, setDraftAttendanceMap] = useState<
    Record<string, Record<string, AttendanceStatus>>
  >({});
  const [savingBulk, setSavingBulk] = useState(false);

  // Excusa formal
  const [excuseModalTargetUid, setExcuseModalTargetUid] = useState<string | null>(null);
  const [excuseReason, setExcuseReason] = useState('');
  const [excuseFileUrl, setExcuseFileUrl] = useState('');
  const [excuseFileName, setExcuseFileName] = useState('');
  const [submittingExcuse, setSubmittingExcuse] = useState(false);

  // Propuestas al Orden del Día
  const [proposeAgendaOpen, setProposeAgendaOpen] = useState(false);
  const [agendaPropTitle, setAgendaPropTitle] = useState('');
  const [agendaPropJust, setAgendaPropJust] = useState('');
  const [submittingAgendaProp, setSubmittingAgendaProp] = useState(false);

  // Modal imprimible PDF
  const [showPrintableActa, setShowPrintableActa] = useState(false);

  // Analítica
  const [showStats, setShowStats] = useState(true);
  const [statsPeriodFilter, setStatsPeriodFilter] = useState<'all' | '30d' | '90d' | 'year'>('all');
  const [statsCommissionFilter, setStatsCommissionFilter] = useState<string>('todas');

  useEffect(() => {
    const t = window.setInterval(() => setNowTs(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, []);

  const hasUnsavedDrafts = useMemo(
    () =>
      Object.values(draftAttendanceMap).some((entries) => Object.keys(entries).length > 0) ||
      editingSession ||
      (showCreateForm && Boolean(title.trim() || agenda.trim())),
    [draftAttendanceMap, editingSession, showCreateForm, title, agenda]
  );
  useUnsavedChangesGuard('sesiones-asistencias', hasUnsavedDrafts);

  const filteredSessionsList = useMemo(() => {
    const q = sessionSearch.trim().toLowerCase();
    return sessions
      .filter((s) => {
        if (sessionStatusFilter !== 'todas' && s.status !== sessionStatusFilter) return false;
        if (!q) return true;
        return (
          s.title.toLowerCase().includes(q) ||
          s.location.toLowerCase().includes(q) ||
          s.sessionType.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => (b.dateIso || '').localeCompare(a.dateIso || ''));
  }, [sessions, sessionSearch, sessionStatusFilter]);

  const paginatedSessions = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filteredSessionsList.slice(start, start + pageSize);
  }, [filteredSessionsList, page, pageSize]);

  const selectedSession =
    sessions.find((s) => s.id === activeSessionId) || filteredSessionsList[0] || sessions[0] || null;

  const selectedSessionRecords = useMemo(
    () =>
      selectedSession
        ? attendanceRecords.filter((r) => r.sessionId === selectedSession.id)
        : [],
    [attendanceRecords, selectedSession]
  );

  const selectedSessionHistory = useMemo(
    () =>
      selectedSession
        ? attendanceHistory.filter((h) => h.sessionId === selectedSession.id)
        : [],
    [attendanceHistory, selectedSession]
  );

  const selectedEffectiveMap = useMemo(
    () =>
      selectedSession
        ? getEffectiveAttendanceMap(selectedSession, selectedSessionRecords)
        : {},
    [selectedSession, selectedSessionRecords]
  );

  const selectedDraftMap = useMemo(
    () => (selectedSession ? draftAttendanceMap[selectedSession.id] || {} : {}),
    [draftAttendanceMap, selectedSession]
  );

  const linkedActa = useMemo(
    () =>
      selectedSession
        ? actas.find((a) => a.sessionId === selectedSession.id) || null
        : null,
    [actas, selectedSession]
  );

  const selectedAgendaProposals = useMemo(
    () =>
      selectedSession
        ? sessionAgendaProposals.filter((p) => p.sessionId === selectedSession.id)
        : [],
    [sessionAgendaProposals, selectedSession]
  );

  const selectedQuorum = useMemo(() => {
    if (!selectedSession) {
      return {
        presente: 0,
        tarde: 0,
        excusa: 0,
        ausente: 0,
        sinMarcar: activeCouncilors.length,
        presentForQuorum: 0,
        quorumRequired: 1,
        hasQuorum: false,
        quorumPct: 0,
        totalEvaluated: activeCouncilors.length,
      };
    }
    const merged = { ...selectedEffectiveMap, ...selectedDraftMap };
    return computeSessionQuorum(
      { ...selectedSession, attendance: merged },
      activeCouncilors
    );
  }, [selectedSession, selectedEffectiveMap, selectedDraftMap, activeCouncilors]);

  // Contador QR
  const qrExpiresMs = selectedSession?.checkInExpiresAt
    ? Date.parse(selectedSession.checkInExpiresAt)
    : 0;
  const qrRemainingSec = qrExpiresMs ? Math.max(0, Math.floor((qrExpiresMs - nowTs) / 1000)) : 0;
  const qrExpired = Boolean(qrExpiresMs && qrRemainingSec <= 0);
  const qrRemainingText = useMemo(() => {
    if (!qrExpiresMs) return 'Sin vencimiento';
    if (qrRemainingSec <= 0) return 'Expirado';
    const h = Math.floor(qrRemainingSec / 3600);
    const m = Math.floor((qrRemainingSec % 3600) / 60);
    const s = qrRemainingSec % 60;
    return h > 0 ? `${h}h ${m}m` : `${m}m ${String(s).padStart(2, '0')}s`;
  }, [qrExpiresMs, qrRemainingSec]);

  // Analítica unificada usando attendanceUtils
  const filteredSessionsForStats = useMemo(() => {
    const today = new Date();
    return sessions
      .filter((s) => {
        if (
          statsCommissionFilter !== 'todas' &&
          s.commissionId &&
          s.commissionId !== statsCommissionFilter
        ) {
          return false;
        }
        if (statsPeriodFilter === 'all') return true;
        const d = new Date(s.dateIso);
        if (Number.isNaN(d.getTime())) return true;
        if (statsPeriodFilter === 'year') return d.getFullYear() === today.getFullYear();
        const diffDays = (today.getTime() - d.getTime()) / (1000 * 60 * 60 * 24);
        return statsPeriodFilter === '30d' ? diffDays <= 30 : diffDays <= 90;
      })
      .sort((a, b) => (a.dateIso || '').localeCompare(b.dateIso || ''));
  }, [sessions, statsPeriodFilter, statsCommissionFilter]);

  const filteredCouncilorsForStats = useMemo(
    () =>
      activeCouncilors.filter(
        (c) => statsCommissionFilter === 'todas' || c.commissionId === statsCommissionFilter
      ),
    [activeCouncilors, statsCommissionFilter]
  );

  const analytics = useMemo(
    () =>
      computeGlobalAttendanceAnalytics(
        filteredSessionsForStats,
        filteredCouncilorsForStats,
        commissions,
        attendanceRecords
      ),
    [filteredSessionsForStats, filteredCouncilorsForStats, commissions, attendanceRecords]
  );

  const councilorStats = useMemo(
    () =>
      filteredCouncilorsForStats.map((c) => {
        const st = computeCouncilorAttendanceStats(
          c.uid,
          filteredSessionsForStats,
          attendanceRecords
        );
        return {
          councilor: c,
          recordedCount: st.recordedCount,
          attended: st.attended,
          excuses: st.excused,
          absences: st.absent,
          pct: st.pct,
          consecutiveAbsences: st.consecutiveAbsences,
          hasAlert: st.atRisk,
        };
      }),
    [filteredCouncilorsForStats, filteredSessionsForStats, attendanceRecords]
  );

  const commissionRates = useMemo(
    () =>
      commissions.map((comm) => {
        const res = computeCommissionAttendanceRate(
          comm.id,
          filteredSessionsForStats,
          activeCouncilors,
          attendanceRecords
        );
        return { commission: comm, rate: res.pct, recorded: res.recordedEntries };
      }),
    [commissions, activeCouncilors, filteredSessionsForStats, attendanceRecords]
  );

  const handleCreateSession = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !location.trim()) return;
    setSaving(true);
    try {
      const generatedCode = generateSessionCode();
      const resp = await apiRequest<{ id: string }>('/api/sessions', {
        method: 'POST',
        body: {
          title: title.trim(),
          sessionType,
          commissionId,
          dateIso,
          timeRange: timeRange.trim(),
          location: location.trim(),
          agenda: agenda.trim(),
          quorumRequired: Math.max(1, quorumRequired),
          lateAfterMinutes: Math.max(5, Math.min(120, lateAfterMinutes)),
          checkInCode: generatedCode,
          checkInDurationMinutes: qrDurationMins,
        },
      });
      await recordAudit({
        uid,
        actorName,
        actorRoleLabel,
        action: 'Convocó nueva sesión CMJ',
        module: 'Sesiones',
        targetTitle: title.trim(),
      });
      setTitle('');
      setAgenda('');
      setCommissionId('');
      setShowCreateForm(false);
      setActiveSessionId(resp.id);
      showToast('Sesión convocada y notificada al consejo', 'success');
    } catch (error) {
      showToast(
        error instanceof ApiRequestError ? error.message : 'No fue posible crear la sesión',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const openEditSession = (sess: CouncilSession) => {
    setEditTitle(sess.title);
    setEditType(sess.sessionType);
    setEditCommissionId(sess.commissionId || '');
    setEditDate(sess.dateIso);
    setEditTime(sess.timeRange || '');
    setEditLocation(sess.location);
    setEditAgenda(sess.agenda || '');
    setEditQuorum(sess.quorumRequired || 1);
    setEditLateAfterMinutes(sess.lateAfterMinutes || 15);
    setEditingSession(true);
  };

  const handleSaveSessionEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSession) return;
    try {
      await apiRequest(`/api/sessions/${selectedSession.id}`, {
        method: 'PATCH',
        body: {
          title: editTitle.trim(),
          sessionType: editType,
          commissionId: editCommissionId,
          dateIso: editDate,
          timeRange: editTime.trim(),
          location: editLocation.trim(),
          agenda: editAgenda.trim(),
          quorumRequired: Math.max(1, editQuorum),
          lateAfterMinutes: Math.max(5, Math.min(120, editLateAfterMinutes)),
        },
      });
      setEditingSession(false);
      showToast('Sesión actualizada', 'success');
    } catch (error) {
      showToast(
        error instanceof ApiRequestError ? error.message : 'No fue posible actualizar la sesión',
        'error'
      );
    }
  };

  const handleChangeStatus = async (sess: CouncilSession, status: CouncilSession['status']) => {
    try {
      await apiRequest(`/api/sessions/${sess.id}`, {
        method: 'PATCH',
        body: { status },
      });
      showToast(
        status === 'en_curso'
          ? 'Sesión iniciada — cronómetro de puntualidad activo'
          : `Estado actualizado a ${status.replace('_', ' ')}`,
        'success'
      );
    } catch (error) {
      showToast(
        error instanceof ApiRequestError ? error.message : 'Error actualizando estado',
        'error'
      );
    }
  };

  const handleActaUploaded = async (files: UploadedFileInfo[]) => {
    if (!selectedSession || !files[0]) return;
    try {
      await apiRequest(`/api/sessions/${selectedSession.id}`, {
        method: 'PATCH',
        body: { actaUrl: files[0].url },
      });
      showToast('Acta oficial adjuntada a la sesión', 'success');
    } catch (error) {
      showToast(
        error instanceof ApiRequestError ? error.message : 'Error adjuntando acta',
        'error'
      );
    }
  };

  const handleMarkOne = async (
    targetUid: string,
    status: AttendanceStatus,
    reason?: string
  ) => {
    if (!selectedSession) return;
    try {
      await apiRequest(`/api/sessions/${selectedSession.id}/attendance`, {
        method: 'POST',
        body: { targetUid, status, reason },
      });
      setDraftAttendanceMap((prev) => {
        const nextSess = { ...(prev[selectedSession.id] || {}) };
        delete nextSess[targetUid];
        return { ...prev, [selectedSession.id]: nextSess };
      });
    } catch (error) {
      showToast(
        error instanceof ApiRequestError ? error.message : 'No fue posible marcar asistencia',
        'error'
      );
    }
  };

  const handleMarkAllPresent = () => {
    if (!selectedSession) return;
    const next: Record<string, AttendanceStatus> = {};
    for (const c of activeCouncilors) {
      next[c.uid] = 'presente';
    }
    setDraftAttendanceMap((prev) => ({
      ...prev,
      [selectedSession.id]: { ...(prev[selectedSession.id] || {}), ...next },
    }));
    showToast('Todos marcados en borrador — presiona Guardar borrador', 'info');
  };

  const handleMarkRemainingAbsent = () => {
    if (!selectedSession) return;
    const next: Record<string, AttendanceStatus> = {};
    for (const c of activeCouncilors) {
      const current = selectedDraftMap[c.uid] ?? selectedEffectiveMap[c.uid];
      if (!current) next[c.uid] = 'ausente';
    }
    if (Object.keys(next).length === 0) {
      showToast('Todos los consejeros ya tienen estado registrado', 'info');
      return;
    }
    setDraftAttendanceMap((prev) => ({
      ...prev,
      [selectedSession.id]: { ...(prev[selectedSession.id] || {}), ...next },
    }));
  };

  const handleSaveBulkDraft = async (reason?: string) => {
    if (!selectedSession || Object.keys(selectedDraftMap).length === 0) return;
    setSavingBulk(true);
    try {
      await apiRequest(`/api/sessions/${selectedSession.id}/attendance-bulk`, {
        method: 'POST',
        body: { entries: selectedDraftMap, reason },
      });
      setDraftAttendanceMap((prev) => {
        const clone = { ...prev };
        delete clone[selectedSession.id];
        return clone;
      });
      showToast('Lista de asistencia guardada oficialmente', 'success');
    } catch (error) {
      showToast(
        error instanceof ApiRequestError ? error.message : 'Error guardando asistencia masiva',
        'error'
      );
    } finally {
      setSavingBulk(false);
    }
  };

  const handleRotateQr = async (sess: CouncilSession) => {
    setRotatingQr(true);
    try {
      await apiRequest(`/api/sessions/${sess.id}/rotate-code`, {
        method: 'POST',
        body: { durationMinutes: rotateMinutes },
      });
      showToast(`Nuevo código QR activo por ${rotateMinutes} min`, 'success');
    } catch (error) {
      showToast(
        error instanceof ApiRequestError ? error.message : 'Error rotando código QR',
        'error'
      );
    } finally {
      setRotatingQr(false);
    }
  };

  const performCheckIn = async (codeValue: string) => {
    if (!selectedSession) return;
    setCheckingIn(true);
    try {
      const resp = await apiRequest<{ ok: boolean; status: AttendanceStatus }>(
        `/api/sessions/${selectedSession.id}/checkin`,
        {
          method: 'POST',
          body: { code: codeValue.trim().toUpperCase() },
        }
      );
      setSelfCodeInput('');
      showToast(
        resp.status === 'tarde'
          ? 'Asistencia registrada como Tarde (después de tolerancia)'
          : 'Asistencia registrada como Presente',
        resp.status === 'tarde' ? 'info' : 'success'
      );
    } catch (error) {
      showToast(
        error instanceof ApiRequestError ? error.message : 'Error en auto-registro',
        'error'
      );
    } finally {
      setCheckingIn(false);
    }
  };

  const handleSelfCheckIn = async (e: React.FormEvent) => {
    e.preventDefault();
    await performCheckIn(selfCodeInput);
  };

  const handleSendReminder = async () => {
    if (!selectedSession) return;
    setSendingReminder(true);
    try {
      const resp = await apiRequest<{ notifiedCount: number }>(
        `/api/sessions/${selectedSession.id}/remind`,
        { method: 'POST', body: {} }
      );
      showToast(
        resp.notifiedCount > 0
          ? `Recordatorio enviado a ${resp.notifiedCount} consejeros sin registro`
          : 'Todos los consejeros ya tienen asistencia confirmada',
        'success'
      );
    } catch (error) {
      showToast(
        error instanceof ApiRequestError ? error.message : 'No fue posible enviar el recordatorio',
        'error'
      );
    } finally {
      setSendingReminder(false);
    }
  };

  const handleSubmitExcuse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSession || !excuseModalTargetUid) return;
    setSubmittingExcuse(true);
    try {
      await apiRequest(`/api/sessions/${selectedSession.id}/excuse`, {
        method: 'POST',
        body: {
          targetUid: excuseModalTargetUid,
          reason: excuseReason.trim(),
          attachmentUrl: excuseFileUrl || undefined,
          attachmentName: excuseFileName || undefined,
        },
      });
      setExcuseModalTargetUid(null);
      setExcuseReason('');
      setExcuseFileUrl('');
      setExcuseFileName('');
      showToast('Excusa radicada en revisión de Secretaría', 'success');
    } catch (error) {
      showToast(
        error instanceof ApiRequestError ? error.message : 'No fue posible radicar la excusa',
        'error'
      );
    } finally {
      setSubmittingExcuse(false);
    }
  };

  const handleDecideExcuse = async (
    targetUid: string,
    decision: 'aprobada' | 'rechazada',
    reviewNote: string
  ) => {
    if (!selectedSession) return;
    try {
      await apiRequest(`/api/sessions/${selectedSession.id}/excuses/${targetUid}/decide`, {
        method: 'POST',
        body: { decision, reviewNote },
      });
      showToast(
        decision === 'aprobada' ? 'Excusa aprobada y asistencia actualizada' : 'Excusa rechazada',
        'success'
      );
    } catch (error) {
      showToast(
        error instanceof ApiRequestError ? error.message : 'No fue posible decidir la excusa',
        'error'
      );
    }
  };

  const handleProposeAgenda = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedSession) return;
    setSubmittingAgendaProp(true);
    try {
      await apiRequest(`/api/sessions/${selectedSession.id}/agenda-proposals`, {
        method: 'POST',
        body: { title: agendaPropTitle.trim(), justification: agendaPropJust.trim() },
      });
      setAgendaPropTitle('');
      setAgendaPropJust('');
      setProposeAgendaOpen(false);
      showToast('Propuesta enviada a Mesa Directiva', 'success');
    } catch (error) {
      showToast(
        error instanceof ApiRequestError ? error.message : 'No fue posible enviar la propuesta',
        'error'
      );
    } finally {
      setSubmittingAgendaProp(false);
    }
  };

  const handleDecideAgendaProposal = async (
    proposalId: string,
    status: 'aprobada' | 'rechazada'
  ) => {
    if (!selectedSession) return;
    try {
      await apiRequest(`/api/sessions/${selectedSession.id}/agenda-proposals/${proposalId}`, {
        method: 'PATCH',
        body: { status },
      });
      showToast(
        status === 'aprobada'
          ? 'Punto incorporado al orden del día'
          : 'Propuesta marcada como no aprobada',
        'success'
      );
    } catch (error) {
      showToast(
        error instanceof ApiRequestError ? error.message : 'No fue posible actualizar la propuesta',
        'error'
      );
    }
  };

  const handleDeleteSession = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/sessions/${deleteTarget.id}`, { method: 'DELETE' });
      await recordAudit({
        uid,
        actorName,
        actorRoleLabel,
        action: 'Eliminó sesión CMJ',
        module: 'Sesiones',
        targetTitle: deleteTarget.title,
      });
      if (activeSessionId === deleteTarget.id) setActiveSessionId('');
      setDeleteTarget(null);
      showToast('Sesión eliminada', 'info');
    } catch (error) {
      showToast(
        error instanceof ApiRequestError ? error.message : 'No fue posible eliminar la sesión',
        'error'
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="cmj-card p-5 sm:p-6 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
            Sesiones, Asistencias y Quórum
          </h2>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
            Registro normalizado por sesión, QR con tolerancia de tardanza, aprobación formal de excusas e integración con Actas.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowStats((v) => !v)}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 cursor-pointer whitespace-nowrap"
          >
            {showStats ? 'Ocultar analítica' : 'Analítica y alertas'}
          </button>
          {onOpenSpreadsheets && (
            <button
              type="button"
              onClick={onOpenSpreadsheets}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-emerald-500 cursor-pointer whitespace-nowrap"
            >
              Matriz en Planillas
            </button>
          )}
          {canCreateSession && (
            <button
              type="button"
              onClick={() => setShowCreateForm((v) => !v)}
              className="min-h-[40px] inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 cursor-pointer whitespace-nowrap"
            >
              <Plus className="h-4 w-4" />
              {showCreateForm ? 'Cerrar formulario' : 'Convocar Sesión'}
            </button>
          )}
        </div>
      </div>

      {!canManageAttendance && !canCreateSession && (
        <PermissionDeniedBanner
          permission="sesiones.asistencia_gestionar"
          customText="Puedes registrar tu asistencia con el código QR, radicar excusas con soporte y consultar tus métricas."
        />
      )}

      {showCreateForm && canCreateSession && (
        <form onSubmit={handleCreateSession} className="cmj-card p-6 space-y-5">
          <h3 className="font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <CalendarClock className="h-4 w-4 text-emerald-700" />
            Nueva Convocatoria de Sesión
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2">
              <label htmlFor="sess-create-title" className="cmj-label">Título de la sesión *</label>
              <input
                id="sess-create-title"
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ej: Plenaria Ordinaria No. 08"
                className="cmj-input"
              />
            </div>
            <div>
              <label htmlFor="sess-create-type" className="cmj-label">Tipo de sesión</label>
              <select
                id="sess-create-type"
                value={sessionType}
                onChange={(e) => setSessionType(e.target.value)}
                className="cmj-input"
              >
                <option value="Ordinaria">Sesión Ordinaria</option>
                <option value="Extraordinaria">Sesión Extraordinaria</option>
                <option value="Mesa Directiva">Mesa Directiva</option>
                <option value="Comisión">Reunión de Comisión</option>
              </select>
            </div>
            <div>
              <label htmlFor="sess-create-comm" className="cmj-label">Ámbito / Comisión</label>
              <select
                id="sess-create-comm"
                value={commissionId}
                onChange={(e) => setCommissionId(e.target.value)}
                className="cmj-input"
              >
                <option value="">Plenaria General CMJ</option>
                {commissions.map((c) => (
                  <option key={c.id} value={c.id}>
                    Comisión: {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="sess-create-date" className="cmj-label">Fecha *</label>
              <input
                id="sess-create-date"
                type="date"
                required
                value={dateIso}
                onChange={(e) => setDateIso(e.target.value)}
                className="cmj-input font-mono-num"
              />
            </div>
            <div>
              <label htmlFor="sess-create-time" className="cmj-label">Horario</label>
              <input
                id="sess-create-time"
                type="text"
                value={timeRange}
                onChange={(e) => setTimeRange(e.target.value)}
                placeholder="Ej: 4:00 PM - 6:00 PM"
                className="cmj-input"
              />
            </div>
            <div className="md:col-span-2">
              <label htmlFor="sess-create-loc" className="cmj-label">Lugar físico o enlace *</label>
              <input
                id="sess-create-loc"
                type="text"
                required
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Recinto CMJ — Alcaldía de Flandes o enlace virtual"
                className="cmj-input"
              />
            </div>
            <div className="grid grid-cols-3 gap-2.5">
              <div>
                <label htmlFor="sess-create-quorum" className="cmj-label">Quórum</label>
                <input
                  id="sess-create-quorum"
                  type="number"
                  min={1}
                  value={quorumRequired}
                  onChange={(e) => setQuorumRequired(Number(e.target.value))}
                  className="cmj-input font-mono-num font-bold text-center px-2"
                />
              </div>
              <div>
                <label htmlFor="sess-create-late" className="cmj-label">Tarde (m)</label>
                <input
                  id="sess-create-late"
                  type="number"
                  min={5}
                  max={120}
                  value={lateAfterMinutes}
                  onChange={(e) => setLateAfterMinutes(Number(e.target.value))}
                  title="Minutos para marcar llegada tarde tras iniciar sesión"
                  className="cmj-input font-mono-num font-bold text-center px-2"
                />
              </div>
              <div>
                <label htmlFor="sess-create-qr" className="cmj-label">Vigencia QR</label>
                <select
                  id="sess-create-qr"
                  value={qrDurationMins}
                  onChange={(e) => setQrDurationMins(Number(e.target.value))}
                  className="cmj-input text-xs px-2"
                >
                  <option value={30}>30m</option>
                  <option value={60}>1h</option>
                  <option value={120}>2h</option>
                  <option value={240}>4h</option>
                </select>
              </div>
            </div>
          </div>
          <div>
            <label htmlFor="sess-create-agenda" className="cmj-label">Orden del día propuesto</label>
            <textarea
              id="sess-create-agenda"
              rows={3}
              value={agenda}
              onChange={(e) => setAgenda(e.target.value)}
              placeholder="Puntos principales del orden del día..."
              className="cmj-textarea"
            />
          </div>
          <button
            type="submit"
            disabled={saving}
            className="cmj-btn-primary"
          >
            {saving ? 'Convocando...' : 'Publicar convocatoria y código QR'}
          </button>
        </form>
      )}

      {showStats && (
        <SessionAnalyticsSection
          actorName={actorName}
          commissions={commissions}
          statsPeriodFilter={statsPeriodFilter}
          statsCommissionFilter={statsCommissionFilter}
          onPeriodChange={setStatsPeriodFilter}
          onCommissionChange={setStatsCommissionFilter}
          councilorStats={councilorStats}
          commissionRates={commissionRates}
          sessionTrend={analytics.sessionTrend}
          filteredSessionsForStats={filteredSessionsForStats}
          filteredCouncilorsForStats={filteredCouncilorsForStats}
          activeCouncilors={activeCouncilors}
          attendanceRecords={attendanceRecords}
          roleTerms={roleTerms}
        />
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-4 space-y-3 no-print">
          <DataToolbar
            search={sessionSearch}
            onSearchChange={(v) => {
              setSessionSearch(v);
              setPage(1);
            }}
            searchPlaceholder="Buscar sesión o lugar..."
          >
            <select
              aria-label="Filtrar estado de sesión"
              value={sessionStatusFilter}
              onChange={(e) => {
                setSessionStatusFilter(e.target.value as typeof sessionStatusFilter);
                setPage(1);
              }}
              className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
            >
              <option value="todas">Todas</option>
              <option value="programada">Programadas</option>
              <option value="en_curso">En curso</option>
              <option value="finalizada">Finalizadas</option>
            </select>
          </DataToolbar>

          {paginatedSessions.length === 0 ? (
            <EmptyState
              icon={CalendarClock}
              title="Sin sesiones coincidentes"
              description="Ajusta el buscador o convoca una nueva sesión plenaria."
            />
          ) : (
            <div className="space-y-2">
              {paginatedSessions.map((s) => {
                const q = computeSessionQuorum(s, activeCouncilors, attendanceRecords);
                const hasActa = actas.some((a) => a.sessionId === s.id);
                return (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => setActiveSessionId(s.id)}
                    className={`w-full text-left rounded-2xl border p-4 transition-all cursor-pointer ${
                      selectedSession?.id === s.id
                        ? 'border-emerald-700 bg-emerald-50/70 dark:bg-emerald-950/30 shadow-sm'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-emerald-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                      <span className="text-emerald-700 dark:text-emerald-400">
                        {s.sessionType} · {s.status.replace('_', ' ')}
                      </span>
                      <span className="font-mono-num text-slate-500">{s.dateIso}</span>
                    </div>
                    <p className="mt-1 text-sm font-bold text-slate-900 dark:text-white line-clamp-2">
                      {s.title}
                    </p>
                    <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500">
                      <span className="truncate">{s.location}</span>
                      <span className="font-mono-num font-semibold text-emerald-700 dark:text-emerald-400 shrink-0">
                        {q.presentForQuorum}/{q.quorumRequired} {hasActa ? '· Acta' : ''}
                      </span>
                    </div>
                  </button>
                );
              })}
              <PaginationBar
                totalItems={filteredSessionsList.length}
                page={page}
                pageSize={pageSize}
                onPageChange={setPage}
                onPageSizeChange={setPageSize}
                pageSizeOptions={[6, 12, 24]}
              />
            </div>
          )}
        </div>

        <div className="lg:col-span-8">
          {!selectedSession ? (
            <div className="cmj-card p-10 text-center text-sm text-slate-500">
              Selecciona o convoca una sesión para gestionar asistencia y quórum.
            </div>
          ) : (
            <div className="cmj-card p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <span className="text-xs font-bold uppercase text-emerald-700 dark:text-emerald-400">
                    {selectedSession.sessionType} · {selectedSession.dateIso}
                    {selectedSession.commissionId
                      ? ` · ${commissions.find((c) => c.id === selectedSession.commissionId)?.name || 'Comisión'}`
                      : ''}
                  </span>
                  <h3 className="mt-1 text-xl font-bold text-slate-900 dark:text-white">
                    {selectedSession.title}
                  </h3>
                  <p className="text-xs text-slate-500 mt-1">
                    {selectedSession.timeRange} · {selectedSession.location} · Tolerancia tardanza:{' '}
                    <strong>{selectedSession.lateAfterMinutes || 15} min</strong>
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {canEditSession && (
                    <>
                      <select
                        aria-label="Cambiar estado de sesión"
                        value={selectedSession.status}
                        onChange={(e) =>
                          handleChangeStatus(
                            selectedSession,
                            e.target.value as CouncilSession['status']
                          )
                        }
                        className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold"
                      >
                        <option value="programada">Programada</option>
                        <option value="en_curso">En curso</option>
                        <option value="finalizada">Finalizada</option>
                      </select>
                      {selectedSession.status !== 'finalizada' && (
                        <button
                          type="button"
                          disabled={sendingReminder}
                          onClick={handleSendReminder}
                          className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 px-3 py-1.5 text-xs font-semibold text-amber-800 dark:text-amber-300 cursor-pointer disabled:opacity-60 whitespace-nowrap"
                        >
                          <BellRing className="h-3.5 w-3.5" />
                          {sendingReminder ? 'Enviando...' : 'Recordar'}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() =>
                          editingSession ? setEditingSession(false) : openEditSession(selectedSession)
                        }
                        className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
                      >
                        <Edit3 className="h-3.5 w-3.5" /> Editar
                      </button>
                    </>
                  )}
                  {onOpenActas && (
                    <button
                      type="button"
                      onClick={() => onOpenActas(selectedSession.id, linkedActa?.id)}
                      className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 text-white px-3.5 py-1.5 text-xs font-semibold hover:bg-emerald-800 cursor-pointer whitespace-nowrap"
                    >
                      <FileCheck className="h-3.5 w-3.5" />
                      {linkedActa ? `Abrir ${linkedActa.consecutive}` : 'Redactar Acta'}
                    </button>
                  )}
                  {onEmitCitationLetter && (
                    <button
                      type="button"
                      onClick={() =>
                        onEmitCitationLetter({
                          templateCategory: 'Citación',
                          subject: `Citación oficial: ${selectedSession.title}`,
                          recipientName: 'Honorables Consejeros Municipales de Juventudes',
                          recipientEntity: 'CMJ Flandes',
                          commissionId: selectedSession.commissionId || undefined,
                          linkedEntityType: 'sesion',
                          linkedEntityId: selectedSession.id,
                          variables: {
                            asunto: `Citación: ${selectedSession.title}`,
                            contenido: `Se convoca formalmente a la sesión "${selectedSession.title}" (${selectedSession.sessionType}) programada para el ${selectedSession.dateIso} en horario ${selectedSession.timeRange || 'por definir'}, lugar: ${selectedSession.location}.\n\nOrden del día:\n${selectedSession.agenda || 'Según convocatoria oficial.'}`,
                          },
                        })
                      }
                      className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-emerald-500 cursor-pointer whitespace-nowrap"
                    >
                      Oficio citación
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setShowPrintableActa(true)}
                    className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 px-3.5 py-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap"
                  >
                    <Printer className="h-3.5 w-3.5" /> Lista PDF
                  </button>
                  {canDeleteSession && (
                    <button
                      type="button"
                      aria-label="Eliminar sesión"
                      onClick={() => setDeleteTarget(selectedSession)}
                      className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>

              {editingSession && canEditSession && (
                <form
                  onSubmit={handleSaveSessionEdit}
                  className="rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-slate-950 p-5 space-y-4"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                    <div className="sm:col-span-2">
                      <label htmlFor="sess-edit-title" className="cmj-label">Título de la sesión *</label>
                      <input
                        id="sess-edit-title"
                        type="text"
                        required
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        placeholder="Título de la sesión"
                        className="cmj-input text-xs"
                      />
                    </div>
                    <div>
                      <label htmlFor="sess-edit-type" className="cmj-label">Tipo</label>
                      <select
                        id="sess-edit-type"
                        value={editType}
                        onChange={(e) => setEditType(e.target.value)}
                        className="cmj-input text-xs"
                      >
                        <option value="Ordinaria">Ordinaria</option>
                        <option value="Extraordinaria">Extraordinaria</option>
                        <option value="Mesa Directiva">Mesa Directiva</option>
                        <option value="Comisión">Comisión</option>
                      </select>
                    </div>
                    <div>
                      <label htmlFor="sess-edit-comm" className="cmj-label">Comisión</label>
                      <select
                        id="sess-edit-comm"
                        value={editCommissionId}
                        onChange={(e) => setEditCommissionId(e.target.value)}
                        className="cmj-input text-xs"
                      >
                        <option value="">Plenaria General</option>
                        {commissions.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label htmlFor="sess-edit-date" className="cmj-label">Fecha *</label>
                      <input
                        id="sess-edit-date"
                        type="date"
                        required
                        value={editDate}
                        onChange={(e) => setEditDate(e.target.value)}
                        className="cmj-input text-xs font-mono-num"
                      />
                    </div>
                    <div>
                      <label htmlFor="sess-edit-time" className="cmj-label">Horario</label>
                      <input
                        id="sess-edit-time"
                        type="text"
                        value={editTime}
                        onChange={(e) => setEditTime(e.target.value)}
                        placeholder="Horario"
                        className="cmj-input text-xs"
                      />
                    </div>
                    <div>
                      <label htmlFor="sess-edit-loc" className="cmj-label">Lugar o enlace *</label>
                      <input
                        id="sess-edit-loc"
                        type="text"
                        required
                        value={editLocation}
                        onChange={(e) => setEditLocation(e.target.value)}
                        placeholder="Lugar o enlace"
                        className="cmj-input text-xs"
                      />
                    </div>
                    <div>
                      <label htmlFor="sess-edit-quorum" className="cmj-label">Quórum requerido</label>
                      <input
                        id="sess-edit-quorum"
                        type="number"
                        min={1}
                        value={editQuorum}
                        onChange={(e) => setEditQuorum(Number(e.target.value))}
                        className="cmj-input text-xs font-mono-num"
                      />
                    </div>
                    <div>
                      <label htmlFor="sess-edit-late" className="cmj-label">Tolerancia tarde (min)</label>
                      <input
                        id="sess-edit-late"
                        type="number"
                        min={5}
                        max={120}
                        value={editLateAfterMinutes}
                        onChange={(e) => setEditLateAfterMinutes(Number(e.target.value))}
                        className="cmj-input text-xs font-mono-num"
                      />
                    </div>
                  </div>
                  <div>
                    <label htmlFor="sess-edit-agenda" className="cmj-label">Orden del día</label>
                    <textarea
                      id="sess-edit-agenda"
                      rows={3}
                      value={editAgenda}
                      onChange={(e) => setEditAgenda(e.target.value)}
                      placeholder="Orden del día"
                      className="cmj-textarea min-h-[100px] text-xs"
                    />
                  </div>
                  <MediaUploader
                    storageFolder={`actas/${selectedSession.id}`}
                    label="Adjuntar archivo de Acta firmada (PDF / DOCX)"
                    onUploaded={handleActaUploaded}
                  />
                  <div className="flex flex-wrap gap-2.5 pt-1">
                    <button
                      type="submit"
                      className="cmj-btn-primary"
                    >
                      <Save className="h-3.5 w-3.5" /> Guardar cambios
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingSession(false)}
                      className="cmj-btn-secondary"
                    >
                      Cancelar
                    </button>
                  </div>
                </form>
              )}

              {selectedSession.actaUrl && (
                <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/50 dark:bg-emerald-950/20 px-3.5 py-2 text-xs">
                  <span className="font-semibold text-emerald-700 dark:text-emerald-300">
                    Archivo adjunto externo disponible
                  </span>
                  <a
                    href={selectedSession.actaUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-bold text-emerald-700 dark:text-emerald-400 hover:underline"
                  >
                    Abrir documento <ExternalLink className="h-3.5 w-3.5" />
                  </a>
                </div>
              )}

              {/* Quórum y Código QR */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4">
                <div className="md:col-span-7 space-y-3">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs font-bold">
                      <span className="inline-flex items-center gap-1.5">
                        <ShieldCheck
                          className={`h-4 w-4 ${selectedQuorum.hasQuorum ? 'text-emerald-600' : 'text-amber-500'}`}
                        />
                        <span
                          className={
                            selectedQuorum.hasQuorum
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-amber-700 dark:text-amber-400'
                          }
                        >
                          {selectedQuorum.hasQuorum ? 'Quórum deliberatorio alcanzado' : 'Quórum pendiente'} (
                          {selectedQuorum.presentForQuorum}/{selectedQuorum.quorumRequired})
                        </span>
                      </span>
                      <span className="font-mono-num text-[11px] text-slate-500">
                        {selectedQuorum.quorumPct}%
                      </span>
                    </div>
                    <div className="h-2.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full transition-all duration-300 ${
                          selectedQuorum.hasQuorum ? 'bg-emerald-600' : 'bg-amber-500'
                        }`}
                        style={{ width: `${selectedQuorum.quorumPct}%` }}
                      />
                    </div>
                  </div>

                  {selectedSession.agenda && (
                    <div className="space-y-1.5">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                        Orden del día
                      </p>
                      <AgendaItemReadonly
                        agendaText={selectedSession.agenda}
                        compact
                      />
                    </div>
                  )}

                  {selectedSession.status !== 'finalizada' && selectedSession.checkInCode && (
                    <div className="pt-1 flex flex-wrap gap-2">
                      <form onSubmit={handleSelfCheckIn} className="flex flex-wrap items-center gap-2.5 flex-1">
                        <input
                          type="text"
                          value={selfCodeInput}
                          onChange={(e) => setSelfCodeInput(e.target.value)}
                          placeholder={`Código (${selectedSession.checkInCode})`}
                          aria-label="Código de auto-registro"
                          className="cmj-input w-40 text-xs uppercase font-mono-num"
                        />
                        <button
                          type="submit"
                          disabled={checkingIn}
                          className="cmj-btn-primary"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" /> Auto-registro
                        </button>
                      </form>
                    </div>
                  )}
                </div>

                {selectedSession.checkInCode && (
                  <div className="md:col-span-5 flex flex-col justify-between gap-3 border-t md:border-t-0 md:border-l border-slate-200 dark:border-slate-800 pt-3 md:pt-0 md:pl-4">
                    <div className="flex items-center gap-3">
                      <DeterministicQrSvg code={selectedSession.checkInCode} />
                      <div className="text-xs min-w-0">
                        <p className="font-semibold text-slate-700 dark:text-slate-200 flex items-center gap-1">
                          <QrCode className="h-3.5 w-3.5 text-emerald-700" /> Código QR
                        </p>
                        <p className="mt-0.5 font-mono-num text-base font-extrabold text-emerald-700 dark:text-emerald-400">
                          {selectedSession.checkInCode}
                        </p>
                        <p
                          className={`mt-1 inline-flex items-center gap-1 font-mono-num text-[11px] font-semibold ${
                            qrExpired ? 'text-rose-600' : 'text-emerald-700 dark:text-emerald-400'
                          }`}
                        >
                          <Clock className="h-3 w-3" />
                          {qrExpired ? 'Expirado' : `Expira: ${qrRemainingText}`}
                        </p>
                        <button
                          type="button"
                          onClick={() => setQrProjectModalOpen(true)}
                          className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                        >
                          <Maximize2 className="h-3 w-3" /> Proyectar QR / 1 toque
                        </button>
                      </div>
                    </div>

                    {canManageAttendance && selectedSession.status !== 'finalizada' && (
                      <div className="flex items-center gap-1.5">
                        <select
                          aria-label="Duración del código QR"
                          value={rotateMinutes}
                          onChange={(e) => setRotateMinutes(Number(e.target.value))}
                          className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-[11px]"
                        >
                          <option value={15}>15 min</option>
                          <option value={30}>30 min</option>
                          <option value={60}>1 hora</option>
                          <option value={120}>2 horas</option>
                        </select>
                        <button
                          type="button"
                          disabled={rotatingQr}
                          onClick={() => handleRotateQr(selectedSession)}
                          className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 px-2.5 py-1.5 text-[11px] font-semibold cursor-pointer disabled:opacity-60 whitespace-nowrap"
                        >
                          <RefreshCw className={`h-3 w-3 ${rotatingQr ? 'animate-spin' : ''}`} />
                          Rotar QR
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Propuestas al Orden del Día */}
              {(selectedAgendaProposals.length > 0 ||
                (canProposeAgenda && selectedSession.status !== 'finalizada')) && (
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/60 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
                        Propuestas al Orden del Día ({selectedAgendaProposals.length})
                      </h4>
                      <p className="text-[11px] text-slate-500">
                        Puntos sugeridos para incorporar en la agenda de esta sesión.
                      </p>
                    </div>
                    {canProposeAgenda && selectedSession.status !== 'finalizada' && (
                      <button
                        type="button"
                        onClick={() => setProposeAgendaOpen((v) => !v)}
                        className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-purple-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-purple-800 cursor-pointer whitespace-nowrap"
                      >
                        <Plus className="h-3.5 w-3.5" />
                        {proposeAgendaOpen ? 'Cerrar propuesta' : 'Proponer punto'}
                      </button>
                    )}
                  </div>

                  {proposeAgendaOpen && canProposeAgenda && (
                    <form
                      onSubmit={handleProposeAgenda}
                      className="rounded-xl border border-purple-200 dark:border-purple-900/60 bg-purple-50/40 dark:bg-purple-950/20 p-4 space-y-3.5"
                    >
                      <div>
                        <label htmlFor="sess-prop-title" className="cmj-label">
                          Título del punto a incluir *
                        </label>
                        <input
                          id="sess-prop-title"
                          type="text"
                          required
                          minLength={4}
                          value={agendaPropTitle}
                          onChange={(e) => setAgendaPropTitle(e.target.value)}
                          placeholder="Título del punto en el Orden del Día..."
                          className="cmj-input text-xs"
                        />
                      </div>
                      <div>
                        <label htmlFor="sess-prop-just" className="cmj-label">
                          Justificación e impacto juvenil *
                        </label>
                        <textarea
                          id="sess-prop-just"
                          rows={2}
                          required
                          minLength={10}
                          value={agendaPropJust}
                          onChange={(e) => setAgendaPropJust(e.target.value)}
                          placeholder="Describe la pertinencia e impacto para la juventud de Flandes..."
                          className="cmj-textarea min-h-[92px] text-xs"
                        />
                      </div>
                      <div className="flex justify-end gap-2.5">
                        <button
                          type="button"
                          onClick={() => setProposeAgendaOpen(false)}
                          className="cmj-btn-secondary"
                        >
                          Cancelar
                        </button>
                        <button
                          type="submit"
                          disabled={submittingAgendaProp}
                          className="min-h-[44px] inline-flex items-center justify-center rounded-xl bg-purple-700 px-4 py-2 text-xs font-semibold text-white hover:bg-purple-800 disabled:opacity-60 cursor-pointer"
                        >
                          {submittingAgendaProp ? 'Enviando...' : 'Enviar propuesta'}
                        </button>
                      </div>
                    </form>
                  )}

                  {selectedAgendaProposals.length > 0 && (
                    <div className="space-y-2">
                      {selectedAgendaProposals.map((p) => (
                        <div
                          key={p.id}
                          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                        >
                          <div className="min-w-0 space-y-1">
                            <p className="text-xs font-bold text-slate-900 dark:text-white">
                              {p.title}{' '}
                              <span className="font-normal text-slate-500">· {p.status}</span>
                            </p>
                            <p className="text-[11px] text-slate-600 dark:text-slate-300">
                              {p.justification}
                            </p>
                            <p className="text-[10px] text-slate-400">
                              {p.proposerName} ({p.proposerRoleLabel})
                            </p>
                          </div>
                          {p.status === 'pendiente' && canEditSession && (
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleDecideAgendaProposal(p.id, 'aprobada')}
                                className="min-h-[34px] rounded-lg bg-emerald-700 px-3 py-1 text-[11px] font-semibold text-white cursor-pointer"
                              >
                                Aprobar
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDecideAgendaProposal(p.id, 'rechazada')}
                                className="min-h-[34px] rounded-lg border border-rose-200 px-3 py-1 text-[11px] font-semibold text-rose-600 cursor-pointer"
                              >
                                Rechazar
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Bandeja Formal de Excusas */}
              <SessionExcusesPanel
                session={selectedSession}
                currentUserUid={uid}
                activeCouncilors={activeCouncilors}
                canManageAttendance={canManageAttendance}
                onOpenSubmitExcuse={(target) => {
                  setExcuseModalTargetUid(target);
                  setExcuseReason(selectedSession.excuses?.[target]?.reason || '');
                  setExcuseFileUrl(selectedSession.excuses?.[target]?.attachmentUrl || '');
                  setExcuseFileName(selectedSession.excuses?.[target]?.attachmentName || '');
                }}
                onDecideExcuse={handleDecideExcuse}
              />

              {/* Listado de Asistencia + Acciones masivas + Historial */}
              <SessionAttendancePanel
                session={selectedSession}
                actorName={actorName}
                activeCouncilors={activeCouncilors}
                commissions={commissions}
                roleTerms={roleTerms}
                effectiveMap={selectedEffectiveMap}
                sessionRecords={selectedSessionRecords}
                sessionHistory={selectedSessionHistory}
                draftMap={selectedDraftMap}
                hasDirtyDrafts={Object.keys(selectedDraftMap).length > 0}
                savingBulk={savingBulk}
                canManageAttendance={canManageAttendance}
                onMarkOne={handleMarkOne}
                onMarkAllPresent={handleMarkAllPresent}
                onMarkRemainingAbsent={handleMarkRemainingAbsent}
                onSaveBulkDraft={handleSaveBulkDraft}
                onOpenExcuseForCouncilor={(target) => {
                  setExcuseModalTargetUid(target);
                  setExcuseReason(selectedSession.excuses?.[target]?.reason || '');
                  setExcuseFileUrl(selectedSession.excuses?.[target]?.attachmentUrl || '');
                  setExcuseFileName(selectedSession.excuses?.[target]?.attachmentName || '');
                }}
              />
            </div>
          )}
        </div>
      </div>

      <SessionQrModal
        open={qrProjectModalOpen}
        onClose={() => setQrProjectModalOpen(false)}
        session={selectedSession}
        qrRemainingText={qrRemainingText}
        qrExpired={qrExpired}
        canManageAttendance={canManageAttendance}
        rotatingQr={rotatingQr}
        onRotateQr={() => selectedSession && handleRotateQr(selectedSession)}
        onQuickSelfCheckIn={() =>
          selectedSession && performCheckIn(selectedSession.checkInCode || '')
        }
        checkingIn={checkingIn}
        myStatus={selectedEffectiveMap[uid]}
      />

      <SessionExcuseModal
        open={Boolean(excuseModalTargetUid && selectedSession)}
        councilorName={
          activeCouncilors.find((c) => c.uid === excuseModalTargetUid)?.fullName || actorName
        }
        session={selectedSession}
        reason={excuseReason}
        fileUrl={excuseFileUrl}
        fileName={excuseFileName}
        submitting={submittingExcuse}
        onReasonChange={setExcuseReason}
        onFileUploaded={(url, name) => {
          setExcuseFileUrl(url);
          setExcuseFileName(name);
        }}
        onSubmit={handleSubmitExcuse}
        onClose={() => setExcuseModalTargetUid(null)}
      />

      <SessionPrintableModal
        open={showPrintableActa}
        session={selectedSession}
        activeCouncilors={activeCouncilors}
        commissions={commissions}
        roleTerms={roleTerms}
        effectiveMap={selectedEffectiveMap}
        presentCount={selectedQuorum.presentForQuorum}
        requiredQuorum={selectedQuorum.quorumRequired}
        onClose={() => setShowPrintableActa(false)}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Eliminar sesión"
        description={`¿Deseas eliminar "${deleteTarget?.title || ''}" y sus registros de asistencia?`}
        confirmLabel="Eliminar sesión"
        tone="danger"
        loading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDeleteSession}
      />
    </div>
  );
}
