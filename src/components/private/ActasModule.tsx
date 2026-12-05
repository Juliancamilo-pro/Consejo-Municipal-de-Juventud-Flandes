import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  CheckCircle2,
  Edit3,
  EyeOff,
  FileDown,
  FileSignature,
  FileText,
  Globe,
  Lock,
  Plus,
  Trash2,
} from 'lucide-react';
import { ApiRequestError, apiRequest } from '../../lib/apiClient';
import { buildActaPdfBlob, downloadActaDocx, downloadActaPdf } from '../../lib/actaDocxExport';
import { ATTENDANCE_STATUS_META, getEffectiveAttendanceMap } from '../../lib/attendanceUtils';
import { buildCleanExportFileName } from '../../lib/exportSignatures';
import { uploadBlobToMedia } from '../../lib/mediaUploadHelper';
import { useUnsavedChangesGuard } from '../../lib/unsavedChanges';
import { ExportMenu } from '../export/ExportMenu';
import type {
  AccessTier,
  ActaAttendanceDetailStatus,
  ActaPublicVisibility,
  ActaSectionKey,
  ActaStatus,
  ActaStructuredData,
  ActaTemplateType,
  AttendanceRecord,
  Commission,
  Commitment,
  CouncilSession,
  CouncilVote,
  DocumentsFilterPrefill,
  LetterComposerPrefill,
  PortalActa,
  PublicCouncilor,
  RoleLabel,
  RoleTerm,
} from '../../types/cmj';
import { useToast } from '../ToastProvider';
import { ConfettiBurst, EmptyState } from '../ui/AnimatedPrimitives';
import { ConfirmDialog, DataToolbar, PaginationBar, ResponsiveModal } from '../ui/DataTableUI';
import { ActaCreateModal } from './actas/ActaCreateModal';
import { ActaDocumentPreview } from './actas/ActaDocumentPreview';
import { ActaEditorWorkspace } from './actas/ActaEditorWorkspace';
import { ActaModerationAndStatsPanel } from './actas/ActaModerationAndStatsPanel';
import { ActaReviewAndHistoryPanel } from './actas/ActaReviewAndHistoryPanel';
import { ACTA_TEMPLATES, PUBLIC_VISIBILITY_META, STATUS_STEPS } from './actas/actasShared';
import { recordAudit } from './auditHelper';
import { PermissionDeniedBanner, usePermissions } from './PermissionGate';

export function ActasModule({
  uid,
  actorName,
  actorRoleLabel,
  accessTier: _accessTier,
  actas,
  sessions,
  attendanceRecords = [],
  votes,
  commitments = [],
  commissions,
  publicCouncilors,
  roleTerms = [],
  preselectedSessionId,
  preselectedActaId,
  onClearPreselectedSession,
  onEmitLetter,
  onOpenDocuments,
}: {
  uid: string;
  actorName: string;
  actorRoleLabel: RoleLabel;
  accessTier: AccessTier;
  actas: PortalActa[];
  sessions: CouncilSession[];
  attendanceRecords?: AttendanceRecord[];
  votes: CouncilVote[];
  commitments?: Commitment[];
  commissions: Commission[];
  publicCouncilors: PublicCouncilor[];
  roleTerms?: RoleTerm[];
  preselectedSessionId?: string | null;
  preselectedActaId?: string | null;
  onClearPreselectedSession?: () => void;
  onEmitLetter?: (prefill: LetterComposerPrefill) => void;
  onOpenDocuments?: (prefill: DocumentsFilterPrefill) => void;
}) {
  const { showToast } = useToast();
  const { can } = usePermissions();
  const canCreateActa = can('actas.crear');
  const canEditActa = can('actas.editar');
  const canApproveActa = can('actas.aprobar');
  const canSignActa = can('actas.firmar');
  const canCommentActa = can('actas.comentar');
  const canDeleteActa = can('actas.eliminar');
  const canExportActas = can('actas.exportar');
  const canModerateComments = can('actas.moderar_comentarios');
  const canCreateVote = can('votaciones.crear');

  const activeCouncilors = useMemo(
    () => publicCouncilors.filter((c) => c.active),
    [publicCouncilors]
  );

  // Selección y filtros
  const [selectedActaId, setSelectedActaId] = useState<string>(actas[0]?.id || '');
  const [searchText, setSearchText] = useState('');
  const [yearFilter, setYearFilter] = useState<string>('todos');
  const [templateFilter, setTemplateFilter] = useState<string>('todas');
  const [statusFilter, setStatusFilter] = useState<string>('todos');
  const [commissionFilter, setCommissionFilter] = useState<string>('todas');
  const [pendienteFilter, setPendienteFilter] = useState<'todas' | 'mi_firma' | 'mi_revision'>('todas');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(8);

  const [workspaceTab, setWorkspaceTab] = useState<'editar' | 'vista_previa' | 'revision' | 'interaccion'>('editar');
  const [showCreateModal, setShowCreateModal] = useState(false);

  // Creación
  const [createMode, setCreateMode] = useState<'redactar' | 'pdf'>('redactar');
  const [newConsecutive, setNewConsecutive] = useState('');
  const [newTemplateId, setNewTemplateId] = useState<ActaTemplateType>('plenaria_ordinaria');
  const [newYear, setNewYear] = useState(() => new Date().getFullYear());
  const [newSessionId, setNewSessionId] = useState('');
  const [newCommissionId, setNewCommissionId] = useState('');
  const [newTitle, setNewTitle] = useState('');
  const [newDate, setNewDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [newLocation, setNewLocation] = useState('Recinto CMJ — Alcaldía de Flandes');
  const [newScannedPdfUrl, setNewScannedPdfUrl] = useState('');
  const [newScannedPdfName, setNewScannedPdfName] = useState('');
  const [newPublishImmediately, setNewPublishImmediately] = useState(false);
  const [newRedactImmediately, setNewRedactImmediately] = useState(false);
  const [creating, setCreating] = useState(false);
  const [generatingPdf, setGeneratingPdf] = useState(false);

  // Edición
  const selectedActa = actas.find((a) => a.id === selectedActaId) || actas[0] || null;
  const [editConsecutive, setEditConsecutive] = useState('');
  const [editTemplateType, setEditTemplateType] = useState<ActaTemplateType>('plenaria_ordinaria');
  const [editTitle, setEditTitle] = useState('');
  const [editMeetingDate, setEditMeetingDate] = useState('');
  const [editTimeRange, setEditTimeRange] = useState('');
  const [editLocation, setEditLocation] = useState('');
  const [editCommissionId, setEditCommissionId] = useState('');
  const [editSessionId, setEditSessionId] = useState('');
  const [editQuorumCount, setEditQuorumCount] = useState(0);
  const [editQuorumRequired, setEditQuorumRequired] = useState(1);
  const [editAgenda, setEditAgenda] = useState('');
  const [editDevelopment, setEditDevelopment] = useState('');
  const [editPropositions, setEditPropositions] = useState('');
  const [editCommitmentsSummary, setEditCommitmentsSummary] = useState('');
  const [editClosingNotes, setEditClosingNotes] = useState('');
  const [editLinkedVoteIds, setEditLinkedVoteIds] = useState<string[]>([]);
  const [editRequiredRoles, setEditRequiredRoles] = useState<RoleLabel[]>([
    'Presidente',
    'Vicepresidente',
    'Secretario',
  ]);
  const [editAiSections, setEditAiSections] = useState<string[]>([]);
  const [editStructuredData, setEditStructuredData] = useState<ActaStructuredData>({});
  const [saving, setSaving] = useState(false);

  // LocalStorage Autosave
  const [lastAutosavedTs, setLastAutosavedTs] = useState<number | null>(null);
  const [hasLocalDraft, setHasLocalDraft] = useState(false);

  // IA y correcciones
  const [aiNotes, setAiNotes] = useState('');
  const [generatingAi, setGeneratingAi] = useState<string | null>(null);
  const [creatingCorrection, setCreatingCorrection] = useState(false);
  const [confettiTrigger, setConfettiTrigger] = useState(0);
  const [deleteTarget, setDeleteTarget] = useState<PortalActa | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [showPublishModal, setShowPublishModal] = useState(false);
  const [publishingActaId, setPublishingActaId] = useState<string | null>(null);
  const syncedActaIdRef = useRef<string>('');
  const isDirtyRef = useRef<boolean>(false);

  useEffect(() => {
    if (preselectedActaId && actas.some((a) => a.id === preselectedActaId)) {
      setSelectedActaId(preselectedActaId);
      onClearPreselectedSession?.();
      return;
    }
    if (preselectedSessionId) {
      const existing = actas.find((a) => a.sessionId === preselectedSessionId);
      if (existing) {
        setSelectedActaId(existing.id);
      } else if (canCreateActa) {
        handleSessionSelectForNew(preselectedSessionId);
        setShowCreateModal(true);
      }
      onClearPreselectedSession?.();
    }
  }, [preselectedSessionId, preselectedActaId, actas, canCreateActa]);

  // Cargar campos desde selectedActa o borrador local (sin sobrescribir cambios locales en curso como la fecha)
  useEffect(() => {
    if (!selectedActa) return;
    const isSameActa = syncedActaIdRef.current === selectedActa.id;
    if (isSameActa && isDirtyRef.current) {
      return;
    }
    syncedActaIdRef.current = selectedActa.id;

    const draftKey = `cmj_acta_draft_${selectedActa.id}`;
    let restored = false;
    try {
      const raw = window.localStorage.getItem(draftKey);
      if (raw && selectedActa.status !== 'firmada' && selectedActa.status !== 'archivada') {
        const parsed = JSON.parse(raw) as Partial<PortalActa>;
        setEditConsecutive(parsed.consecutive ?? selectedActa.consecutive);
        setEditTemplateType(parsed.templateType ?? selectedActa.templateType ?? 'plenaria_ordinaria');
        setEditTitle(parsed.title ?? selectedActa.title);
        setEditMeetingDate(parsed.meetingDate ?? selectedActa.meetingDate);
        setEditTimeRange(parsed.timeRange ?? selectedActa.timeRange ?? '');
        setEditLocation(parsed.location ?? selectedActa.location);
        setEditCommissionId(parsed.commissionId ?? selectedActa.commissionId ?? '');
        setEditSessionId(parsed.sessionId ?? selectedActa.sessionId ?? '');
        setEditQuorumCount(parsed.quorumCount ?? selectedActa.quorumCount);
        setEditQuorumRequired(parsed.quorumRequired ?? selectedActa.quorumRequired);
        setEditAgenda(parsed.agenda ?? selectedActa.agenda);
        setEditDevelopment(parsed.development ?? selectedActa.development);
        setEditPropositions(parsed.propositions ?? selectedActa.propositions);
        setEditCommitmentsSummary(parsed.commitmentsSummary ?? selectedActa.commitmentsSummary);
        setEditClosingNotes(parsed.closingNotes ?? selectedActa.closingNotes ?? '');
        setEditLinkedVoteIds(parsed.linkedVoteIds ?? selectedActa.linkedVoteIds ?? []);
        setEditRequiredRoles(
          parsed.requiredSignatoryRoles ??
            selectedActa.requiredSignatoryRoles ?? ['Presidente', 'Vicepresidente', 'Secretario']
        );
        setEditAiSections(parsed.aiGeneratedSections ?? selectedActa.aiGeneratedSections ?? []);
        setEditStructuredData(parsed.structuredData ?? selectedActa.structuredData ?? {});
        setHasLocalDraft(true);
        restored = true;
      }
    } catch {
      // ignore localStorage errors
    }

    if (!restored) {
      setEditConsecutive(selectedActa.consecutive);
      setEditTemplateType(selectedActa.templateType || 'plenaria_ordinaria');
      setEditTitle(selectedActa.title);
      setEditMeetingDate(selectedActa.meetingDate);
      setEditTimeRange(selectedActa.timeRange || '');
      setEditLocation(selectedActa.location);
      setEditCommissionId(selectedActa.commissionId || '');
      setEditSessionId(selectedActa.sessionId || '');
      setEditQuorumCount(selectedActa.quorumCount);
      setEditQuorumRequired(selectedActa.quorumRequired);
      setEditAgenda(selectedActa.agenda);
      setEditDevelopment(selectedActa.development);
      setEditPropositions(selectedActa.propositions);
      setEditCommitmentsSummary(selectedActa.commitmentsSummary);
      setEditClosingNotes(selectedActa.closingNotes || '');
      setEditLinkedVoteIds(selectedActa.linkedVoteIds || []);
      setEditRequiredRoles(
        selectedActa.requiredSignatoryRoles && selectedActa.requiredSignatoryRoles.length > 0
          ? selectedActa.requiredSignatoryRoles
          : ['Presidente', 'Vicepresidente', 'Secretario']
      );
      setEditAiSections(selectedActa.aiGeneratedSections || []);
      setEditStructuredData(selectedActa.structuredData || {});
      setHasLocalDraft(false);
    }
  }, [selectedActa]);

  const serializedStructured = useMemo(
    () => JSON.stringify(editStructuredData || {}),
    [editStructuredData]
  );

  const isDirty = useMemo(() => {
    if (!selectedActa) return false;
    if (selectedActa.status === 'firmada' || selectedActa.status === 'archivada') return false;
    return (
      editTitle !== selectedActa.title ||
      editConsecutive !== selectedActa.consecutive ||
      editTemplateType !== (selectedActa.templateType || 'plenaria_ordinaria') ||
      editMeetingDate !== selectedActa.meetingDate ||
      editTimeRange !== (selectedActa.timeRange || '') ||
      editLocation !== selectedActa.location ||
      editCommissionId !== (selectedActa.commissionId || '') ||
      editSessionId !== (selectedActa.sessionId || '') ||
      editQuorumCount !== selectedActa.quorumCount ||
      editQuorumRequired !== selectedActa.quorumRequired ||
      editAgenda !== selectedActa.agenda ||
      editDevelopment !== selectedActa.development ||
      editPropositions !== selectedActa.propositions ||
      editCommitmentsSummary !== selectedActa.commitmentsSummary ||
      editClosingNotes !== (selectedActa.closingNotes || '') ||
      serializedStructured !== JSON.stringify(selectedActa.structuredData || {})
    );
  }, [
    selectedActa,
    editTitle,
    editConsecutive,
    editTemplateType,
    editMeetingDate,
    editTimeRange,
    editLocation,
    editCommissionId,
    editSessionId,
    editQuorumCount,
    editQuorumRequired,
    editAgenda,
    editDevelopment,
    editPropositions,
    editCommitmentsSummary,
    editClosingNotes,
    serializedStructured,
  ]);
  isDirtyRef.current = isDirty;

  useUnsavedChangesGuard('actas-editor', isDirty);

  // Autoguardado local debounced
  useEffect(() => {
    if (!selectedActa || !isDirty) return;
    const t = window.setTimeout(() => {
      try {
        window.localStorage.setItem(
          `cmj_acta_draft_${selectedActa.id}`,
          JSON.stringify({
            consecutive: editConsecutive,
            templateType: editTemplateType,
            title: editTitle,
            meetingDate: editMeetingDate,
            timeRange: editTimeRange,
            location: editLocation,
            commissionId: editCommissionId,
            sessionId: editSessionId,
            quorumCount: editQuorumCount,
            quorumRequired: editQuorumRequired,
            agenda: editAgenda,
            development: editDevelopment,
            propositions: editPropositions,
            commitmentsSummary: editCommitmentsSummary,
            closingNotes: editClosingNotes,
            linkedVoteIds: editLinkedVoteIds,
            requiredSignatoryRoles: editRequiredRoles,
            aiGeneratedSections: editAiSections,
            structuredData: editStructuredData,
          })
        );
        setHasLocalDraft(true);
        setLastAutosavedTs(Date.now());
      } catch {
        // ignore quota errors
      }
    }, 800);
    return () => window.clearTimeout(t);
  }, [
    selectedActa,
    isDirty,
    editConsecutive,
    editTemplateType,
    editTitle,
    editMeetingDate,
    editTimeRange,
    editLocation,
    editCommissionId,
    editSessionId,
    editQuorumCount,
    editQuorumRequired,
    editAgenda,
    editDevelopment,
    editPropositions,
    editCommitmentsSummary,
    editClosingNotes,
    editLinkedVoteIds,
    editRequiredRoles,
    editAiSections,
    editStructuredData,
  ]);

  const handleDiscardLocalDraft = () => {
    if (!selectedActa) return;
    window.localStorage.removeItem(`cmj_acta_draft_${selectedActa.id}`);
    setEditConsecutive(selectedActa.consecutive);
    setEditTemplateType(selectedActa.templateType || 'plenaria_ordinaria');
    setEditTitle(selectedActa.title);
    setEditMeetingDate(selectedActa.meetingDate);
    setEditTimeRange(selectedActa.timeRange || '');
    setEditLocation(selectedActa.location);
    setEditCommissionId(selectedActa.commissionId || '');
    setEditSessionId(selectedActa.sessionId || '');
    setEditQuorumCount(selectedActa.quorumCount);
    setEditQuorumRequired(selectedActa.quorumRequired);
    setEditAgenda(selectedActa.agenda);
    setEditDevelopment(selectedActa.development);
    setEditPropositions(selectedActa.propositions);
    setEditCommitmentsSummary(selectedActa.commitmentsSummary);
    setEditClosingNotes(selectedActa.closingNotes || '');
    setEditLinkedVoteIds(selectedActa.linkedVoteIds || []);
    setEditStructuredData(selectedActa.structuredData || {});
    setHasLocalDraft(false);
    setLastAutosavedTs(null);
    showToast('Borrador local descartado', 'info');
  };

  const availableYears = useMemo(
    () =>
      Array.from(new Set(actas.map((a) => String(a.year)))).sort((a, b) =>
        b.localeCompare(a)
      ),
    [actas]
  );

  const filteredActas = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return actas.filter((a) => {
      if (yearFilter !== 'todos' && String(a.year) !== yearFilter) return false;
      if (templateFilter !== 'todas' && (a.templateType || 'plenaria_ordinaria') !== templateFilter) {
        return false;
      }
      if (statusFilter !== 'todos' && a.status !== statusFilter) return false;
      if (commissionFilter !== 'todas' && a.commissionId !== commissionFilter) return false;
      if (pendienteFilter === 'mi_firma') {
        const reqRoles = a.requiredSignatoryRoles?.length
          ? a.requiredSignatoryRoles
          : ['Presidente', 'Secretario'];
        const alreadySigned = (a.signatures || []).some((s) => s.uid === uid);
        if (alreadySigned || a.status === 'archivada' || !reqRoles.includes(actorRoleLabel)) {
          return false;
        }
      }
      if (pendienteFilter === 'mi_revision' && a.status !== 'revision') return false;

      if (!q) return true;
      return (
        a.consecutive.toLowerCase().includes(q) ||
        a.title.toLowerCase().includes(q) ||
        a.agenda.toLowerCase().includes(q) ||
        a.development.toLowerCase().includes(q) ||
        a.propositions.toLowerCase().includes(q) ||
        (a.verificationHash || '').toLowerCase().includes(q)
      );
    });
  }, [
    actas,
    yearFilter,
    templateFilter,
    statusFilter,
    commissionFilter,
    pendienteFilter,
    searchText,
    uid,
    actorRoleLabel,
  ]);

  const paginatedActas = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filteredActas.slice(start, start + pageSize);
  }, [filteredActas, page, pageSize]);

  const attendanceListForSelected = useMemo(() => {
    const sid = editSessionId || selectedActa?.sessionId;
    if (!sid) return [];
    const sess = sessions.find((s) => s.id === sid);
    if (!sess) return [];
    const effMap = getEffectiveAttendanceMap(sess, attendanceRecords);
    return activeCouncilors.map((c) => ({
      councilor: c,
      status: ATTENDANCE_STATUS_META[effMap[c.uid] || 'ausente'].label,
    }));
  }, [editSessionId, selectedActa, sessions, attendanceRecords, activeCouncilors]);

  function handleSessionSelectForNew(sid: string) {
    setNewSessionId(sid);
    const sess = sessions.find((s) => s.id === sid);
    if (sess) {
      setNewTitle(sess.title);
      setNewDate(sess.dateIso);
      setNewLocation(sess.location);
      if (sess.commissionId) {
        setNewCommissionId(sess.commissionId);
        setNewTemplateId('comision');
      }
    }
  }

  const handleCreateActa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    if (createMode === 'pdf' && !newScannedPdfUrl) {
      showToast('Debes subir el archivo PDF del acta antes de continuar.', 'error');
      return;
    }
    setCreating(true);
    try {
      const tpl = ACTA_TEMPLATES.find((t) => t.id === newTemplateId) || ACTA_TEMPLATES[0];
      const isPdfMode = createMode === 'pdf';
      const resp = await apiRequest<{ id: string; consecutive: string }>('/api/actas', {
        method: 'POST',
        body: {
          title: newTitle.trim(),
          consecutive: newConsecutive.trim() || undefined,
          templateType: isPdfMode && newCommissionId ? 'comision' : newTemplateId,
          year: newYear,
          sessionId: newSessionId,
          commissionId: newCommissionId,
          meetingDate: newDate,
          location: newLocation.trim(),
          agenda: isPdfMode ? 'Ver orden del día en documento PDF oficial adjunto.' : tpl.agenda,
          development: isPdfMode
            ? `Acta oficial adjunta en archivo PDF (${newScannedPdfName || 'documento.pdf'}).`
            : newSessionId
              ? ''
              : tpl.developmentIntro,
          closingNotes: isPdfMode ? '' : tpl.closingIntro,
          scannedPdfUrl: isPdfMode ? newScannedPdfUrl : '',
          scannedPdfName: isPdfMode ? newScannedPdfName : '',
          publicVisibility: newPublishImmediately ? 'publicado' : 'oculto',
          redactSensitive: Boolean(newPublishImmediately && newRedactImmediately),
        },
      });
      await recordAudit({
        uid,
        actorName,
        actorRoleLabel,
        action: newPublishImmediately
          ? `Creó y publicó ${resp.consecutive}`
          : `Creó ${resp.consecutive}`,
        module: 'Actas',
        targetTitle: newTitle.trim(),
      });
      setShowCreateModal(false);
      setCreateMode('redactar');
      setNewConsecutive('');
      setNewTitle('');
      setNewSessionId('');
      setNewScannedPdfUrl('');
      setNewScannedPdfName('');
      setNewPublishImmediately(false);
      setNewRedactImmediately(false);
      setSelectedActaId(resp.id);
      setWorkspaceTab('editar');
      showToast(
        newPublishImmediately
          ? `${resp.consecutive} creada y publicada en Transparencia`
          : `${resp.consecutive} creada correctamente`,
        'success'
      );
    } catch (error) {
      showToast(
        error instanceof ApiRequestError ? error.message : 'No fue posible crear el acta',
        'error'
      );
    } finally {
      setCreating(false);
    }
  };

  const handleSaveEdits = async () => {
    if (!selectedActa) return;
    setSaving(true);
    try {
      await apiRequest(`/api/actas/${selectedActa.id}`, {
        method: 'PATCH',
        body: {
          consecutive: editConsecutive.trim(),
          templateType: editTemplateType,
          title: editTitle.trim(),
          meetingDate: editMeetingDate,
          timeRange: editTimeRange.trim(),
          location: editLocation.trim(),
          commissionId: editCommissionId,
          sessionId: editSessionId,
          quorumCount: editQuorumCount,
          quorumRequired: editQuorumRequired,
          agenda: editAgenda,
          development: editDevelopment,
          propositions: editPropositions,
          commitmentsSummary: editCommitmentsSummary,
          closingNotes: editClosingNotes,
          linkedVoteIds: editLinkedVoteIds,
          requiredSignatoryRoles: editRequiredRoles,
          aiGeneratedSections: editAiSections,
          structuredData: editStructuredData,
        },
      });
      window.localStorage.removeItem(`cmj_acta_draft_${selectedActa.id}`);
      setHasLocalDraft(false);
      setLastAutosavedTs(Date.now());
      showToast('Cambios guardados en el acta', 'success');
    } catch (error) {
      showToast(
        error instanceof ApiRequestError ? error.message : 'No fue posible guardar el acta',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleRunAiMode = async (mode: 'redactar' | 'resumir' | 'corregir' | 'compromisos') => {
    if (!selectedActa) return;
    setGeneratingAi(mode);
    try {
      const resp = await apiRequest<{
        development?: string;
        propositions?: string;
        commitmentsSummary?: string;
      }>(`/api/actas/${selectedActa.id}/ai-draft`, {
        method: 'POST',
        body: {
          mode,
          notes: aiNotes,
          currentAgenda: editAgenda,
          currentDevelopment: editDevelopment,
          currentPropositions: editPropositions,
          sessionId: editSessionId || selectedActa.sessionId,
          linkedVoteIds: editLinkedVoteIds,
        },
      });
      if (mode === 'compromisos') {
        if (resp.commitmentsSummary) setEditCommitmentsSummary(resp.commitmentsSummary);
        setEditAiSections((prev) => Array.from(new Set([...prev, 'commitmentsSummary'])));
      } else {
        if (resp.development) setEditDevelopment(resp.development);
        if (resp.propositions) setEditPropositions(resp.propositions);
        if (resp.commitmentsSummary) setEditCommitmentsSummary(resp.commitmentsSummary);
        setEditAiSections((prev) =>
          Array.from(new Set([...prev, 'development', 'propositions', 'commitmentsSummary']))
        );
      }
      showToast('Borrador IA insertado — revísalo antes de guardar o aprobar', 'success');
    } catch (error) {
      showToast(
        error instanceof ApiRequestError ? error.message : 'Error generando asistencia IA',
        'error'
      );
    } finally {
      setGeneratingAi(null);
    }
  };

  const handleSaveScannedPdf = async (url: string, name: string) => {
    if (!selectedActa) return;
    try {
      await apiRequest(`/api/actas/${selectedActa.id}`, {
        method: 'PATCH',
        body: { scannedPdfUrl: url, scannedPdfName: name },
      });
      showToast(url ? 'PDF escaneado guardado en el acta' : 'PDF escaneado retirado', 'success');
    } catch (error) {
      showToast(
        error instanceof ApiRequestError ? error.message : 'No se pudo guardar el adjunto PDF',
        'error'
      );
    }
  };

  const handleGenerateSelectedPdf = async () => {
    const p = buildSelectedActaPayload();
    if (!p) return;
    setGeneratingPdf(true);
    try {
      await downloadActaPdf({
        ...p,
        includeQr: Boolean(selectedActa?.verificationHash),
      });
      showToast(`PDF generado para ${p.acta.consecutive}`, 'success');
    } catch {
      showToast('No fue posible generar el PDF del acta.', 'error');
    } finally {
      setGeneratingPdf(false);
    }
  };

  const buildActaPayloadFor = (targetActa: PortalActa) => {
    if (selectedActa && targetActa.id === selectedActa.id) {
      return buildSelectedActaPayload();
    }
    const commId = targetActa.commissionId || '';
    const sid = targetActa.sessionId || '';
    const sess = sid ? sessions.find((s) => s.id === sid) : undefined;
    const effMap = sess ? getEffectiveAttendanceMap(sess, attendanceRecords) : {};
    const attList = sess
      ? activeCouncilors.map((c) => ({
          councilor: c,
          status: ATTENDANCE_STATUS_META[effMap[c.uid] || 'ausente'].label,
        }))
      : [];
    return {
      acta: targetActa,
      commissionName: commId ? commissions.find((c) => c.id === commId)?.name : undefined,
      attendanceList: attList,
      votes: votes.filter((v) => (targetActa.linkedVoteIds || []).includes(v.id)),
      roleTerms,
      publicCouncilors,
      commissions,
    };
  };

  const handleSavePublication = async (payload: {
    publicVisibility: ActaPublicVisibility;
    publicPublishAt: string;
    redactSensitive: boolean;
    allowComments: boolean;
  }) => {
    if (!selectedActa) return;
    setPublishingActaId(selectedActa.id);
    try {
      let extraPdf: { scannedPdfUrl?: string; scannedPdfName?: string } = {};
      if (
        (payload.publicVisibility === 'publicado' || payload.publicVisibility === 'programado') &&
        !selectedActa.scannedPdfUrl
      ) {
        const exportPayload = buildSelectedActaPayload();
        if (exportPayload) {
          try {
            const pdfBlob = await buildActaPdfBlob({
              ...exportPayload,
              watermark: '',
              includeQr: true,
            });
            const fileName = buildCleanExportFileName(
              'Acta',
              'pdf',
              exportPayload.acta.consecutive
            );
            const uploaded = await uploadBlobToMedia(
              pdfBlob,
              fileName,
              'application/pdf',
              `actas/generated/${selectedActa.id}`
            );
            extraPdf = {
              scannedPdfUrl: uploaded.url,
              scannedPdfName: fileName,
            };
          } catch {
            // Publica aun si la subida automática del PDF falla
          }
        }
      }

      const unsavedBody =
        !isImmutable && canEditContent && isDirty
          ? {
              consecutive: editConsecutive.trim(),
              templateType: editTemplateType,
              title: editTitle.trim(),
              meetingDate: editMeetingDate,
              timeRange: editTimeRange.trim(),
              location: editLocation.trim(),
              commissionId: editCommissionId,
              sessionId: editSessionId,
              quorumCount: editQuorumCount,
              quorumRequired: editQuorumRequired,
              agenda: editAgenda,
              development: editDevelopment,
              propositions: editPropositions,
              commitmentsSummary: editCommitmentsSummary,
              closingNotes: editClosingNotes,
              linkedVoteIds: editLinkedVoteIds,
              requiredSignatoryRoles: editRequiredRoles,
              aiGeneratedSections: editAiSections,
              structuredData: editStructuredData,
            }
          : {};

      await apiRequest(`/api/actas/${selectedActa.id}`, {
        method: 'PATCH',
        body: { ...unsavedBody, ...payload, ...extraPdf },
      });
      if (Object.keys(unsavedBody).length > 0) {
        window.localStorage.removeItem(`cmj_acta_draft_${selectedActa.id}`);
        setHasLocalDraft(false);
      }
      showToast(
        payload.publicVisibility === 'publicado'
          ? 'Acta publicada en el portal público (Transparencia)'
          : 'Configuración de Transparencia actualizada',
        'success'
      );
    } catch (error) {
      showToast(
        error instanceof ApiRequestError ? error.message : 'No fue posible actualizar la publicación',
        'error'
      );
    } finally {
      setPublishingActaId(null);
    }
  };

  const handleQuickPublishToggle = async (
    targetActa: PortalActa,
    nextVisibility: ActaPublicVisibility
  ) => {
    setPublishingActaId(targetActa.id);
    try {
      let extraPdf: { scannedPdfUrl?: string; scannedPdfName?: string } = {};
      if (nextVisibility === 'publicado' && !targetActa.scannedPdfUrl) {
        const exportPayload = buildActaPayloadFor(targetActa);
        if (exportPayload) {
          try {
            const pdfBlob = await buildActaPdfBlob({
              ...exportPayload,
              watermark: '',
              includeQr: true,
            });
            const fileName = buildCleanExportFileName(
              'Acta',
              'pdf',
              exportPayload.acta.consecutive
            );
            const uploaded = await uploadBlobToMedia(
              pdfBlob,
              fileName,
              'application/pdf',
              `actas/generated/${targetActa.id}`
            );
            extraPdf = {
              scannedPdfUrl: uploaded.url,
              scannedPdfName: fileName,
            };
          } catch {
            // Publica aun si la subida automática del PDF falla
          }
        }
      }

      const targetImmutable = targetActa.status === 'firmada' || targetActa.status === 'archivada';
      const targetCanEditContent = !targetImmutable && (canEditActa || targetActa.authorUid === uid);
      const unsavedBody =
        selectedActa && targetActa.id === selectedActa.id && targetCanEditContent && isDirty
          ? {
              consecutive: editConsecutive.trim(),
              templateType: editTemplateType,
              title: editTitle.trim(),
              meetingDate: editMeetingDate,
              timeRange: editTimeRange.trim(),
              location: editLocation.trim(),
              commissionId: editCommissionId,
              sessionId: editSessionId,
              quorumCount: editQuorumCount,
              quorumRequired: editQuorumRequired,
              agenda: editAgenda,
              development: editDevelopment,
              propositions: editPropositions,
              commitmentsSummary: editCommitmentsSummary,
              closingNotes: editClosingNotes,
              linkedVoteIds: editLinkedVoteIds,
              requiredSignatoryRoles: editRequiredRoles,
              aiGeneratedSections: editAiSections,
              structuredData: editStructuredData,
            }
          : {};

      await apiRequest(`/api/actas/${targetActa.id}`, {
        method: 'PATCH',
        body: {
          ...unsavedBody,
          publicVisibility: nextVisibility,
          ...extraPdf,
        },
      });
      if (Object.keys(unsavedBody).length > 0) {
        window.localStorage.removeItem(`cmj_acta_draft_${targetActa.id}`);
        setHasLocalDraft(false);
      }
      showToast(
        nextVisibility === 'publicado'
          ? `${targetActa.consecutive} ahora es visible al público sin alterar su fecha (${targetActa.meetingDate || 'sin fecha'})`
          : `${targetActa.consecutive} ocultada del portal público`,
        nextVisibility === 'publicado' ? 'success' : 'info'
      );
    } catch (error) {
      showToast(
        error instanceof ApiRequestError ? error.message : 'No fue posible actualizar la publicación',
        'error'
      );
    } finally {
      setPublishingActaId(null);
    }
  };

  const handleCreateCorrection = async (reason: string) => {
    if (!selectedActa) return;
    setCreatingCorrection(true);
    try {
      const resp = await apiRequest<{ id: string; consecutive: string }>(
        `/api/actas/${selectedActa.id}/correction`,
        {
          method: 'POST',
          body: { correctionReason: reason },
        }
      );
      setSelectedActaId(resp.id);
      setWorkspaceTab('editar');
      showToast(`Adenda ${resp.consecutive} creada en borrador`, 'success');
    } catch (error) {
      showToast(
        error instanceof ApiRequestError ? error.message : 'No fue posible crear la adenda',
        'error'
      );
    } finally {
      setCreatingCorrection(false);
    }
  };

  const handleTransitionStatus = async (status: ActaStatus) => {
    if (!selectedActa) return;
    try {
      await apiRequest(`/api/actas/${selectedActa.id}`, {
        method: 'PATCH',
        body: { status },
      });
      showToast(`Estado del acta actualizado a ${status}`, 'success');
    } catch (error) {
      showToast(
        error instanceof ApiRequestError ? error.message : 'Error cambiando estado del acta',
        'error'
      );
    }
  };

  const handleSignActa = async (opts?: {
    decision?: 'firmado' | 'rechazado';
    observation?: string;
  }) => {
    if (!selectedActa) return;
    try {
      const resp = await apiRequest<{
        signatureHash: string;
        completedCount?: number;
        requiredCount?: number;
        isFullySigned?: boolean;
      }>(`/api/actas/${selectedActa.id}/sign`, {
        method: 'POST',
        body: opts || {},
      });
      if (opts?.decision === 'rechazado') {
        showToast('Observación de firma registrada en el acta', 'info');
      } else {
        setConfettiTrigger((n) => n + 1);
        showToast(
          resp.isFullySigned
            ? `Acta firmada completamente (${resp.completedCount}/${resp.requiredCount}) · Sello ${resp.signatureHash}`
            : `Firma digital registrada (${resp.completedCount || 1} de ${resp.requiredCount || 3}) · Sello ${resp.signatureHash}`,
          'success'
        );
      }
    } catch (error) {
      showToast(
        error instanceof ApiRequestError ? error.message : 'No fue posible firmar el acta',
        'error'
      );
    }
  };

  const handleQuickAttendanceSync = async (
    sessionId: string,
    councilorUid: string,
    status: ActaAttendanceDetailStatus
  ) => {
    const mappedStatus = status === 'salio_antes' ? 'presente' : status;
    try {
      await apiRequest(`/api/sessions/${sessionId}/attendance`, {
        method: 'POST',
        body: {
          targetUid: councilorUid,
          status: mappedStatus,
          reason: 'Actualización desde editor de acta',
        },
      });
    } catch {
      // Mantiene registro en structuredData del acta si no tiene permiso de sesiones
    }
  };

  const handleSendForReviewOrSign = async () => {
    if (!selectedActa) return;
    await handleSaveEdits();
    if (selectedActa.status === 'borrador') {
      await handleTransitionStatus('revision');
    }
    setWorkspaceTab('revision');
  };

  const handleSendSignReminder = async () => {
    if (!selectedActa) return;
    try {
      const resp = await apiRequest<{ notifiedCount: number }>(
        `/api/actas/${selectedActa.id}/sign-reminder`,
        { method: 'POST', body: {} }
      );
      showToast(
        resp.notifiedCount > 0
          ? `Solicitud de firma enviada a ${resp.notifiedCount} dignatarios`
          : 'No hay firmas pendientes por notificar',
        'success'
      );
    } catch (error) {
      showToast(
        error instanceof ApiRequestError ? error.message : 'No fue posible enviar recordatorio',
        'error'
      );
    }
  };

  const handleAddComment = async (payload: {
    body: string;
    section: ActaSectionKey;
    mentions: Array<{ uid: string; name: string }>;
  }) => {
    if (!selectedActa) return;
    try {
      await apiRequest(`/api/actas/${selectedActa.id}/comment`, {
        method: 'POST',
        body: payload,
      });
      showToast('Observación registrada', 'success');
    } catch (error) {
      showToast(
        error instanceof ApiRequestError ? error.message : 'Error publicando observación',
        'error'
      );
    }
  };

  const buildSelectedActaPayload = () => {
    if (!selectedActa) return null;
    const commId = editCommissionId || selectedActa.commissionId;
    return {
      acta: {
        ...selectedActa,
        commissionId: commId,
        consecutive: editConsecutive,
        title: editTitle,
        meetingDate: editMeetingDate,
        timeRange: editTimeRange,
        location: editLocation,
        quorumCount: editQuorumCount,
        quorumRequired: editQuorumRequired,
        agenda: editAgenda,
        development: editDevelopment,
        propositions: editPropositions,
        commitmentsSummary: editCommitmentsSummary,
        closingNotes: editClosingNotes,
        linkedVoteIds: editLinkedVoteIds,
      },
      commissionName: commId ? commissions.find((c) => c.id === commId)?.name : undefined,
      attendanceList: attendanceListForSelected,
      votes: votes.filter((v) => editLinkedVoteIds.includes(v.id)),
      roleTerms,
      publicCouncilors,
      commissions,
    };
  };

  const handleDeleteActa = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/actas/${deleteTarget.id}`, { method: 'DELETE' });
      if (selectedActaId === deleteTarget.id) setSelectedActaId('');
      setDeleteTarget(null);
      showToast('Borrador de acta eliminado', 'info');
    } catch (error) {
      showToast(
        error instanceof ApiRequestError ? error.message : 'No fue posible eliminar el acta',
        'error'
      );
    } finally {
      setDeleting(false);
    }
  };

  const isImmutable = Boolean(
    selectedActa && (selectedActa.status === 'firmada' || selectedActa.status === 'archivada')
  );
  const canEditContent = Boolean(
    selectedActa && !isImmutable && (canEditActa || selectedActa.authorUid === uid)
  );

  return (
    <div className="space-y-6">
      <ConfettiBurst active={confettiTrigger > 0} />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white">
            Actas Oficiales CMJ
          </h2>
          <p className="text-sm text-slate-500">
            Redacción estructurada en 7 secciones, autoguardado, asistente IA de 4 modos, firma digital SHA-256 y exportación Word/PDF/Excel.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canExportActas && (
            <ExportMenu
              label="Exportar Libro"
              formats={['xlsx', 'pdf', 'csv']}
              getOptions={() => {
                const isCommissionScope = commissionFilter !== 'todas';
                return {
                  fileType: 'Libro-Actas',
                  reportTitle: 'Libro Oficial de Actas CMJ Flandes',
                  moduleName: 'Actas Oficiales',
                  generatedBy: actorName,
                  filtersSummary: `Vigencia: ${yearFilter}${isCommissionScope ? ` · Comisión` : ''}`,
                  signatures: {
                    scope: isCommissionScope ? 'commission' : 'cmj',
                    commissionId: isCommissionScope ? commissionFilter : undefined,
                    roleTerms,
                    publicCouncilors,
                    commissions,
                  },
                  kpis: [
                    { label: 'Total actas', value: filteredActas.length },
                    {
                      label: 'Firmadas/Archivadas',
                      value: filteredActas.filter((a) => a.status === 'firmada' || a.status === 'archivada').length,
                    },
                    {
                      label: 'Publicadas en Transparencia',
                      value: filteredActas.filter((a) => a.publicVisibility === 'publicado').length,
                    },
                  ],
                  columns: [
                    { key: 'consecutivo', header: 'Consecutivo', type: 'text', minWidth: 18 },
                    { key: 'titulo', header: 'Título', type: 'text', minWidth: 32 },
                    { key: 'fecha', header: 'Fecha', type: 'text', minWidth: 13 },
                    { key: 'estado', header: 'Estado', type: 'text', minWidth: 14 },
                    { key: 'publico', header: 'Portal Público', type: 'text', minWidth: 18 },
                    { key: 'firmas', header: 'Firmas', type: 'integer', minWidth: 10 },
                    { key: 'hash', header: 'Verificación SHA-256', type: 'text', minWidth: 22 },
                  ],
                  rows: filteredActas.map((a) => ({
                    consecutivo: a.consecutive,
                    titulo: a.title,
                    fecha: a.meetingDate,
                    estado: a.status.toUpperCase(),
                    publico: PUBLIC_VISIBILITY_META[a.publicVisibility || 'oculto'].label,
                    firmas: a.signatures.length,
                    hash: a.verificationHash || 'Pendiente',
                  })),
                };
              }}
            />
          )}
          {actas.length > 0 && (
            <button
              type="button"
              onClick={() => setShowPublishModal(true)}
              className="min-h-[40px] inline-flex items-center gap-2 rounded-xl border border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-2 text-sm font-semibold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 cursor-pointer whitespace-nowrap"
            >
              <Globe className="h-4 w-4" /> Publicar actas
            </button>
          )}
          {canCreateActa && (
            <button
              type="button"
              onClick={() => setShowCreateModal(true)}
              className="min-h-[40px] inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 cursor-pointer whitespace-nowrap"
            >
              <Plus className="h-4 w-4" /> Nueva Acta
            </button>
          )}
        </div>
      </div>

      {!canEditActa && !canCreateActa && (
        <PermissionDeniedBanner
          permission="actas.editar"
          customText="Puedes revisar actas, publicar observaciones por sección y firmar según tu cargo."
        />
      )}

      {/* Filtros avanzados */}
      <DataToolbar
        search={searchText}
        onSearchChange={(v) => {
          setSearchText(v);
          setPage(1);
        }}
        searchPlaceholder="Buscar por consecutivo, título, contenido o hash..."
      >
        <select
          aria-label="Filtrar por vigencia"
          value={yearFilter}
          onChange={(e) => {
            setYearFilter(e.target.value);
            setPage(1);
          }}
          className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
        >
          <option value="todos">Todos los años</option>
          {availableYears.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
        <select
          aria-label="Filtrar por plantilla"
          value={templateFilter}
          onChange={(e) => {
            setTemplateFilter(e.target.value);
            setPage(1);
          }}
          className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
        >
          <option value="todas">Todas las plantillas</option>
          {ACTA_TEMPLATES.map((t) => (
            <option key={t.id} value={t.id}>
              {t.label}
            </option>
          ))}
        </select>
        <select
          aria-label="Filtrar por estado"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
        >
          <option value="todos">Todos los estados</option>
          {STATUS_STEPS.map((st) => (
            <option key={st.id} value={st.id}>
              {st.label}
            </option>
          ))}
        </select>
        <select
          aria-label="Filtrar por comisión"
          value={commissionFilter}
          onChange={(e) => {
            setCommissionFilter(e.target.value);
            setPage(1);
          }}
          className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
        >
          <option value="todas">Todas las comisiones</option>
          {commissions.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Filtrar pendientes"
          value={pendienteFilter}
          onChange={(e) => {
            setPendienteFilter(e.target.value as typeof pendienteFilter);
            setPage(1);
          }}
          className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
        >
          <option value="todas">Todas las bandejas</option>
          <option value="mi_firma">Pendientes de mi firma</option>
          <option value="mi_revision">En revisión</option>
        </select>
      </DataToolbar>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Lista lateral de Actas */}
        <div className="lg:col-span-4 space-y-2 no-print">
          {paginatedActas.length === 0 ? (
            <EmptyState
              icon={FileText}
              title="Sin actas coincidentes"
              description="Crea una nueva acta o ajusta los filtros de búsqueda."
            />
          ) : (
            <>
              {paginatedActas.map((a) => {
                const stMeta = STATUS_STEPS.find((s) => s.id === a.status) || STATUS_STEPS[0];
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => setSelectedActaId(a.id)}
                    className={`w-full text-left rounded-2xl border p-4 transition-all cursor-pointer space-y-1.5 ${
                      selectedActa?.id === a.id
                        ? 'border-emerald-700 bg-emerald-50/70 dark:bg-emerald-950/30 shadow-sm'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-emerald-300'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-num text-xs font-extrabold text-emerald-700 dark:text-emerald-400">
                        {a.consecutive}
                      </span>
                      <span className={`rounded-lg px-2 py-0.5 text-[10px] font-bold ${stMeta.badgeCls}`}>
                        {stMeta.label}
                      </span>
                    </div>
                    <p className="text-sm font-bold text-slate-900 dark:text-white line-clamp-2">
                      {a.title}
                    </p>
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span>{a.meetingDate}</span>
                      <span>
                        {a.signatures.length} firma(s) ·{' '}
                        {a.publicVisibility === 'publicado' ? 'Pública' : 'Interna'}
                      </span>
                    </div>
                  </button>
                );
              })}
              <PaginationBar
                totalItems={filteredActas.length}
                page={page}
                pageSize={pageSize}
                onPageChange={setPage}
                onPageSizeChange={setPageSize}
                pageSizeOptions={[8, 16, 24]}
              />
            </>
          )}
        </div>

        {/* Área de trabajo de Acta seleccionada */}
        <div className="lg:col-span-8">
          {!selectedActa ? (
            <div className="cmj-card p-10 text-center text-sm text-slate-500">
              Selecciona o crea un acta para comenzar a redactar.
            </div>
          ) : (
            <div className="cmj-card p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4 no-print">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono-num text-xs font-extrabold text-emerald-700 dark:text-emerald-400">
                      {selectedActa.consecutive}
                    </span>
                    {selectedActa.isCorrection && (
                      <span className="text-[11px] font-bold uppercase text-blue-700 dark:text-cyan-400">
                        · Adenda de corrección
                      </span>
                    )}
                    {isImmutable && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-blue-700 dark:text-cyan-300">
                        <Lock className="h-3 w-3" /> Inmutable
                      </span>
                    )}
                  </div>
                  <h3 className="mt-0.5 text-xl font-bold text-slate-900 dark:text-white">
                    {selectedActa.title}
                  </h3>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setWorkspaceTab('editar')}
                    className={`min-h-[38px] rounded-xl px-3 py-1.5 text-xs font-bold cursor-pointer ${
                      workspaceTab === 'editar'
                        ? 'bg-emerald-700 text-white'
                        : 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    Editor 7 secciones
                  </button>
                  <button
                    type="button"
                    onClick={() => setWorkspaceTab('vista_previa')}
                    className={`min-h-[38px] rounded-xl px-3 py-1.5 text-xs font-bold cursor-pointer ${
                      workspaceTab === 'vista_previa'
                        ? 'bg-emerald-700 text-white'
                        : 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    Vista previa y PDF
                  </button>
                  <button
                    type="button"
                    onClick={() => setWorkspaceTab('revision')}
                    className={`min-h-[38px] inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-bold cursor-pointer ${
                      workspaceTab === 'revision'
                        ? 'bg-emerald-700 text-white'
                        : 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <FileSignature className="h-3.5 w-3.5" /> Firmas y Revisión
                  </button>
                  <button
                    type="button"
                    onClick={() => setWorkspaceTab('interaccion')}
                    className={`min-h-[38px] inline-flex items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-bold cursor-pointer ${
                      workspaceTab === 'interaccion'
                        ? 'bg-emerald-700 text-white'
                        : 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <BarChart3 className="h-3.5 w-3.5" /> Interacción y Moderación
                  </button>
                  {selectedActa && (
                    <button
                      type="button"
                      disabled={publishingActaId === selectedActa.id}
                      onClick={() =>
                        void handleQuickPublishToggle(
                          selectedActa,
                          selectedActa.publicVisibility === 'publicado' ? 'oculto' : 'publicado'
                        )
                      }
                      className={`min-h-[38px] inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold cursor-pointer disabled:opacity-60 whitespace-nowrap ${
                        selectedActa.publicVisibility === 'publicado'
                          ? 'border border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50'
                          : 'bg-sky-700 hover:bg-sky-800 text-white'
                      }`}
                      title={
                        selectedActa.publicVisibility === 'publicado'
                          ? 'Ya visible al público · Haz clic para ocultar (puedes modificarla en cualquier momento sin afectar su fecha)'
                          : 'Mostrar esta acta al público en Transparencia sin cambiar su fecha'
                      }
                    >
                      <Globe className="h-3.5 w-3.5" />
                      {publishingActaId === selectedActa.id
                        ? 'Actualizando...'
                        : selectedActa.publicVisibility === 'publicado'
                          ? 'Publicada · Ocultar'
                          : 'Publicar acta'}
                    </button>
                  )}
                  {selectedActa && (
                    <button
                      type="button"
                      disabled={generatingPdf}
                      onClick={() => void handleGenerateSelectedPdf()}
                      className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-3 py-1.5 text-xs font-bold text-white cursor-pointer disabled:opacity-60 whitespace-nowrap"
                    >
                      <FileDown className="h-3.5 w-3.5" />
                      {generatingPdf ? 'Generando PDF...' : 'Generar PDF'}
                    </button>
                  )}
                  {canExportActas && selectedActa && (
                    <ExportMenu
                      compact
                      label="Word / Más"
                      formats={['pdf', 'docx', 'print']}
                      defaultWatermarkDraft={selectedActa.status === 'borrador'}
                      defaultIncludeQr={Boolean(selectedActa.verificationHash)}
                      allowColumnPicker={false}
                      options={{
                        fileType: 'Acta',
                        fileDetail: editConsecutive,
                        reportTitle: `${editConsecutive} — ${editTitle}`,
                        moduleName: 'Actas Oficiales',
                      }}
                      customHandlers={{
                        docx: async ({ watermark, includeQr }) => {
                          const p = buildSelectedActaPayload();
                          if (p) await downloadActaDocx({ ...p, watermark, includeQr });
                        },
                        pdf: async ({ watermark, includeQr }) => {
                          const p = buildSelectedActaPayload();
                          if (p) await downloadActaPdf({ ...p, watermark, includeQr });
                        },
                      }}
                    />
                  )}
                  {onEmitLetter && selectedActa && (
                    <button
                      type="button"
                      onClick={() =>
                        onEmitLetter({
                          templateCategory: 'Oficio',
                          subject: `Remisión oficial ${selectedActa.consecutive}: ${selectedActa.title}`,
                          commissionId: selectedActa.commissionId || undefined,
                          linkedEntityType: 'acta',
                          linkedEntityId: selectedActa.id,
                          variables: {
                            asunto: `Remisión oficial ${selectedActa.consecutive}`,
                            contenido: `Por medio del presente me permito remitir el Acta Oficial ${selectedActa.consecutive} (${selectedActa.title}) celebrada el ${selectedActa.meetingDate} en ${selectedActa.location}, para su conocimiento y fines institucionales pertinentes.`,
                          },
                        })
                      }
                      className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-emerald-500 cursor-pointer"
                    >
                      Oficio remisorio
                    </button>
                  )}
                  {onOpenDocuments && selectedActa && (
                    <button
                      type="button"
                      onClick={() =>
                        onOpenDocuments({
                          folder: 'Actas',
                          linkedEntityType: 'acta',
                          linkedEntityId: selectedActa.id,
                        })
                      }
                      className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-emerald-500 cursor-pointer"
                    >
                      Anexos en Documentos
                    </button>
                  )}
                  {canDeleteActa && !isImmutable && (
                    <button
                      type="button"
                      aria-label="Eliminar borrador"
                      onClick={() => setDeleteTarget(selectedActa)}
                      className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </div>
              </div>

              {workspaceTab === 'editar' && (
                <ActaEditorWorkspace
                  acta={selectedActa}
                  isImmutable={isImmutable}
                  canEditContent={canEditContent}
                  canEditActa={canEditActa}
                  canApproveActa={canApproveActa}
                  canCreateVote={canCreateVote}
                  commissions={commissions}
                  sessions={sessions}
                  attendanceRecords={attendanceRecords}
                  votes={votes}
                  commitments={commitments}
                  activeCouncilors={activeCouncilors}
                  roleTerms={roleTerms}
                  attendanceList={attendanceListForSelected}
                  editConsecutive={editConsecutive}
                  onConsecutiveChange={setEditConsecutive}
                  editTemplateType={editTemplateType}
                  onTemplateTypeChange={setEditTemplateType}
                  editTitle={editTitle}
                  onTitleChange={setEditTitle}
                  editMeetingDate={editMeetingDate}
                  onMeetingDateChange={setEditMeetingDate}
                  editTimeRange={editTimeRange}
                  onTimeRangeChange={setEditTimeRange}
                  editLocation={editLocation}
                  onLocationChange={setEditLocation}
                  editCommissionId={editCommissionId}
                  onCommissionIdChange={setEditCommissionId}
                  editSessionId={editSessionId}
                  onSessionIdChange={setEditSessionId}
                  editQuorumCount={editQuorumCount}
                  onQuorumCountChange={setEditQuorumCount}
                  editQuorumRequired={editQuorumRequired}
                  onQuorumRequiredChange={setEditQuorumRequired}
                  editAgenda={editAgenda}
                  onAgendaChange={setEditAgenda}
                  editDevelopment={editDevelopment}
                  onDevelopmentChange={setEditDevelopment}
                  editPropositions={editPropositions}
                  onPropositionsChange={setEditPropositions}
                  editCommitmentsSummary={editCommitmentsSummary}
                  onCommitmentsSummaryChange={setEditCommitmentsSummary}
                  editClosingNotes={editClosingNotes}
                  onClosingNotesChange={setEditClosingNotes}
                  editLinkedVoteIds={editLinkedVoteIds}
                  onToggleVoteId={(vid) =>
                    setEditLinkedVoteIds((prev) =>
                      prev.includes(vid) ? prev.filter((x) => x !== vid) : [...prev, vid]
                    )
                  }
                  editRequiredRoles={editRequiredRoles}
                  onToggleRequiredRole={(role) =>
                    setEditRequiredRoles((prev) =>
                      prev.includes(role) ? prev.filter((x) => x !== role) : [...prev, role]
                    )
                  }
                  editAiSections={editAiSections}
                  onClearAiBadge={() => setEditAiSections([])}
                  editStructuredData={editStructuredData}
                  onStructuredDataChange={setEditStructuredData}
                  onQuickAttendanceSync={handleQuickAttendanceSync}
                  onSendForReviewOrSign={handleSendForReviewOrSign}
                  hasLocalDraft={hasLocalDraft}
                  lastAutosavedTs={lastAutosavedTs}
                  onDiscardLocalDraft={handleDiscardLocalDraft}
                  aiNotes={aiNotes}
                  onAiNotesChange={setAiNotes}
                  generatingAi={generatingAi}
                  onRunAiMode={handleRunAiMode}
                  saving={saving}
                  generatingPdf={generatingPdf}
                  onGeneratePdf={handleGenerateSelectedPdf}
                  onSaveEdits={handleSaveEdits}
                  onSaveScannedPdf={handleSaveScannedPdf}
                  onSavePublication={handleSavePublication}
                  onCreateCorrection={handleCreateCorrection}
                  creatingCorrection={creatingCorrection}
                />
              )}

              {workspaceTab === 'vista_previa' && (
                <ActaDocumentPreview
                  acta={{
                    ...selectedActa,
                    requiredSignatoryRoles: editRequiredRoles,
                    commissionId: editCommissionId,
                  }}
                  editConsecutive={editConsecutive}
                  editTitle={editTitle}
                  editMeetingDate={editMeetingDate}
                  editTimeRange={editTimeRange}
                  editLocation={editLocation}
                  editQuorumCount={editQuorumCount}
                  editQuorumRequired={editQuorumRequired}
                  editAgenda={editAgenda}
                  editDevelopment={editDevelopment}
                  editPropositions={editPropositions}
                  editCommitmentsSummary={editCommitmentsSummary}
                  editClosingNotes={editClosingNotes}
                  editLinkedVoteIds={editLinkedVoteIds}
                  attendanceList={attendanceListForSelected}
                  votes={votes}
                  commissions={commissions}
                  publicCouncilors={publicCouncilors}
                  roleTerms={roleTerms}
                  canExport={canExportActas}
                />
              )}

              {workspaceTab === 'revision' && (
                <ActaReviewAndHistoryPanel
                  acta={selectedActa}
                  uid={uid}
                  activeCouncilors={activeCouncilors}
                  commissions={commissions}
                  roleTerms={roleTerms}
                  canEditActa={canEditActa}
                  canApproveActa={canApproveActa}
                  canSignActa={canSignActa}
                  canCommentActa={canCommentActa}
                  onTransitionStatus={handleTransitionStatus}
                  onSignActa={handleSignActa}
                  onSendSignReminder={handleSendSignReminder}
                  onAddComment={handleAddComment}
                />
              )}

              {workspaceTab === 'interaccion' && (
                <ActaModerationAndStatsPanel
                  selectedActaId={selectedActa.id}
                  selectedActaConsecutive={selectedActa.consecutive}
                  canModerate={canModerateComments}
                />
              )}
            </div>
          )}
        </div>
      </div>

      <ActaCreateModal
        open={showCreateModal}
        onClose={() => setShowCreateModal(false)}
        sessions={sessions}
        attendanceRecords={attendanceRecords}
        votes={votes}
        commissions={commissions}
        createMode={createMode}
        onCreateModeChange={setCreateMode}
        newConsecutive={newConsecutive}
        onConsecutiveChange={setNewConsecutive}
        newTemplateId={newTemplateId}
        onTemplateChange={(tplId) => {
          setNewTemplateId(tplId);
          const tpl = ACTA_TEMPLATES.find((t) => t.id === tplId);
          if (tpl && !newSessionId && !newTitle) {
            setNewTitle(tpl.titlePrefix);
          }
        }}
        newSessionId={newSessionId}
        onSessionSelect={handleSessionSelectForNew}
        newCommissionId={newCommissionId}
        onCommissionChange={setNewCommissionId}
        newYear={newYear}
        onYearChange={setNewYear}
        newTitle={newTitle}
        onTitleChange={setNewTitle}
        newDate={newDate}
        onDateChange={setNewDate}
        newLocation={newLocation}
        onLocationChange={setNewLocation}
        newScannedPdfUrl={newScannedPdfUrl}
        newScannedPdfName={newScannedPdfName}
        onScannedPdfChange={(url, name) => {
          setNewScannedPdfUrl(url);
          setNewScannedPdfName(name);
        }}
        newPublishImmediately={newPublishImmediately}
        onPublishImmediatelyChange={setNewPublishImmediately}
        newRedactImmediately={newRedactImmediately}
        onRedactImmediatelyChange={setNewRedactImmediately}
        creating={creating}
        onSubmit={handleCreateActa}
      />

      <ResponsiveModal
        open={showPublishModal}
        onClose={() => setShowPublishModal(false)}
        title="Publicar Actas en el Portal Público"
        subtitle="Muestra u oculta actas en Transparencia en cualquier momento. Editar o publicar nunca modifica la fecha que registraste."
        maxWidthClass="sm:max-w-3xl"
      >
        <div className="space-y-3">
          <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/20 px-3.5 py-2.5 text-xs text-emerald-900 dark:text-emerald-200">
            Cualquier acta publicada aparece de inmediato en <strong>Transparencia → Actas Oficiales</strong> y puedes seguir editando su contenido o fecha cuando lo necesites (salvo actas ya firmadas/archivadas).
          </div>
          {actas.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">No hay actas registradas aún.</p>
          ) : (
            <div className="max-h-[60vh] overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
              {actas.map((a) => {
                const isPub = a.publicVisibility === 'publicado';
                const isBusy = publishingActaId === a.id;
                const actaImmutable = a.status === 'firmada' || a.status === 'archivada';
                return (
                  <div
                    key={a.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3.5 bg-white dark:bg-slate-900"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono-num font-extrabold text-emerald-700 dark:text-emerald-400">
                          {a.consecutive}
                        </span>
                        <span className="font-mono-num text-[11px] text-slate-500">
                          Fecha del acta: <strong>{a.meetingDate || 'Sin fecha'}</strong>
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 text-[11px] font-bold ${
                            isPub
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : 'text-slate-500'
                          }`}
                        >
                          {isPub ? (
                            <>
                              <CheckCircle2 className="h-3.5 w-3.5" /> Visible al público
                            </>
                          ) : (
                            <>
                              <EyeOff className="h-3.5 w-3.5" /> Solo uso interno
                            </>
                          )}
                        </span>
                      </div>
                      <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                        {a.title}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {!actaImmutable && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedActaId(a.id);
                            setWorkspaceTab('editar');
                            setShowPublishModal(false);
                          }}
                          className="min-h-[36px] inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-emerald-500 cursor-pointer whitespace-nowrap"
                        >
                          <Edit3 className="h-3.5 w-3.5" /> Modificar
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          void handleQuickPublishToggle(a, isPub ? 'oculto' : 'publicado')
                        }
                        className={`min-h-[36px] inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold cursor-pointer disabled:opacity-60 whitespace-nowrap ${
                          isPub
                            ? 'border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 hover:bg-amber-100'
                            : 'bg-emerald-700 text-white hover:bg-emerald-800'
                        }`}
                      >
                        <Globe className="h-3.5 w-3.5" />
                        {isBusy
                          ? 'Guardando...'
                          : isPub
                            ? 'Ocultar del público'
                            : 'Publicar acta'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          <div className="flex justify-end pt-1">
            <button
              type="button"
              onClick={() => setShowPublishModal(false)}
              className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-1.5 text-xs font-semibold cursor-pointer"
            >
              Cerrar
            </button>
          </div>
        </div>
      </ResponsiveModal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Eliminar borrador de acta"
        description={`¿Deseas eliminar "${deleteTarget?.consecutive || ''}"? Solo los borradores no firmados pueden eliminarse.`}
        confirmLabel="Eliminar borrador"
        tone="danger"
        loading={deleting}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDeleteActa}
      />
    </div>
  );
}
