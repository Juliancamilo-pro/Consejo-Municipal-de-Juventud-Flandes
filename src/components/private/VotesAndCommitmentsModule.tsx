import React, { useEffect, useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  Award,
  BellRing,
  CalendarClock,
  Check,
  CheckCircle2,
  ClipboardList,
  Clock,
  Edit3,
  FileText,
  Hand,
  History,
  Lock,
  Play,
  Plus,
  Printer,
  RotateCcw,
  ShieldAlert,
  Trash2,
  Unlock,
  UserX,
  Vote,
} from 'lucide-react';
import { ApiRequestError, apiRequest, triggerPortalRefresh } from '../../lib/apiClient';
import { BLANK_VOTE_OPTION, formatBogotaDate, formatBogotaDateTime } from '../../lib/roleTerms';
import { useUnsavedChangesGuard } from '../../lib/unsavedChanges';
import {
  type AccessTier,
  type BoardPositionRole,
  type Commission,
  type Commitment,
  type CouncilSession,
  type CouncilVote,
  type LetterComposerPrefill,
  type MajorityType,
  type PortalActa,
  type PublicCouncilor,
  type RoleLabel,
  type RoleTerm,
  type VoteMode,
  type VoteReceiptSummary,
  type VoteScope,
  type VoteStatus,
} from '../../types/cmj';
import { AvatarBadge } from '../public/AvatarBadge';
import { ExportMenu } from '../export/ExportMenu';
import { useToast } from '../ToastProvider';
import { AnimatedCounter, ConfettiBurst, EmptyState } from '../ui/AnimatedPrimitives';
import { ConfirmDialog, DataToolbar, PaginationBar } from '../ui/DataTableUI';
import { BoardElectionBallot } from './votes/BoardElectionBallot';
import { CommitmentsSection } from './votes/CommitmentsSection';
import { PrintableVoteModal } from './votes/PrintableVoteModal';
import { VoteAuditDrawer } from './votes/VoteAuditDrawer';
import { VoteCreateWizard } from './votes/VoteCreateWizard';
import { VotePublicPublishPanel } from './votes/VotePublicPublishPanel';
import {
  MAJORITY_LABELS,
  MODE_LABELS,
  VOTE_COLORS,
  VOTE_SCOPE_LABELS,
  VOTE_STATUS_META,
  VoteComparisonBarSvg,
  VoteDonutChart,
} from './votes/voteShared';
import { PermissionDeniedBanner, usePermissions } from './PermissionGate';

export function VotesAndCommitmentsModule({
  uid,
  actorName,
  actorRoleLabel,
  accessTier: _accessTier,
  commissions,
  publicCouncilors,
  sessions = [],
  actas = [],
  votes,
  commitments,
  roleTerms = [],
  onEmitAgreementLetter,
}: {
  uid: string;
  actorName: string;
  actorRoleLabel: RoleLabel;
  accessTier: AccessTier;
  commissions: Commission[];
  publicCouncilors: PublicCouncilor[];
  sessions?: CouncilSession[];
  actas?: PortalActa[];
  votes: CouncilVote[];
  commitments: Commitment[];
  roleTerms?: RoleTerm[];
  onEmitAgreementLetter?: (prefill: LetterComposerPrefill) => void;
}) {
  const { showToast } = useToast();
  const { can } = usePermissions();
  const canCreateVote = can('votaciones.crear');
  const canEditVote = can('votaciones.editar');
  const canCloseVote = can('votaciones.cerrar');
  const canDeleteVote = can('votaciones.eliminar');
  const canPublishResults =
    ['Presidente', 'Vicepresidente', 'Secretario'].includes(actorRoleLabel) ||
    can('votaciones.publicar');
  const isTechAdmin = actorRoleLabel === 'Administrador técnico';
  const canCastAnyVote = !isTechAdmin && can('votaciones.votar');

  const activeCouncilors = useMemo(
    () => publicCouncilors.filter((c) => c.active),
    [publicCouncilors]
  );

  // Asistente y modales
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [printableVote, setPrintableVote] = useState<CouncilVote | null>(null);
  const [auditVoteTarget, setAuditVoteTarget] = useState<CouncilVote | null>(null);
  const [confettiActive, setConfettiActive] = useState(false);
  const [creatingRunoffId, setCreatingRunoffId] = useState<string | null>(null);
  const [localReceipts, setLocalReceipts] = useState<Record<string, VoteReceiptSummary>>({});
  const [nowTick, setNowTick] = useState(() => Date.now());

  // Buscador, filtros y paginación
  const [voteSearch, setVoteSearch] = useState('');
  const [voteStatusFilter, setVoteStatusFilter] = useState<'todas' | VoteStatus>('todas');
  const [voteScopeFilter, setVoteScopeFilter] = useState<'todos' | VoteScope>('todos');
  const [voteModeFilter, setVoteModeFilter] = useState<'todas' | VoteMode>('todas');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(6);

  // Confirmación eliminar votación
  const [deleteVoteTarget, setDeleteVoteTarget] = useState<CouncilVote | null>(null);
  const [deletingVote, setDeletingVote] = useState(false);

  // Editar votación (solo antes de cierre)
  const [editingVoteId, setEditingVoteId] = useState<string | null>(null);
  const [editVoteTitle, setEditVoteTitle] = useState('');
  const [editVoteDesc, setEditVoteDesc] = useState('');
  const [editVoteMode, setEditVoteMode] = useState<VoteMode>('nominal');
  const [editVoteMajority, setEditVoteMajority] = useState<MajorityType>('simple');
  const [editVoteSessionId, setEditVoteSessionId] = useState('');
  const [editVoteQuorum, setEditVoteQuorum] = useState(1);
  const [editVoteDeadline, setEditVoteDeadline] = useState('');
  const [editVoteOptions, setEditVoteOptions] = useState('');

  useEffect(() => {
    const id = window.setInterval(() => setNowTick(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useUnsavedChangesGuard('votes-editor', showCreateForm || Boolean(editingVoteId));

  const triggerConfetti = () => {
    setConfettiActive(true);
    window.setTimeout(() => setConfettiActive(false), 1600);
  };

  const openPendingVotes = useMemo(
    () =>
      canCastAnyVote
        ? votes.filter(
            (v) =>
              v.status === 'abierta' &&
              !v.voterUids.includes(uid) &&
              (!v.eligibleRoles?.length || v.eligibleRoles.includes(actorRoleLabel))
          )
        : [],
    [votes, uid, canCastAnyVote, actorRoleLabel]
  );

  const filteredVotes = useMemo(() => {
    const q = voteSearch.trim().toLowerCase();
    return votes.filter((v) => {
      if (voteStatusFilter !== 'todas' && v.status !== voteStatusFilter) return false;
      const scope: VoteScope =
        v.voteScope ||
        (v.kind === 'eleccion_mesa_directiva'
          ? 'mesa_directiva'
          : v.kind === 'eleccion_cargo'
            ? 'eleccion_cargo'
            : 'plenaria');
      if (voteScopeFilter !== 'todos' && scope !== voteScopeFilter) return false;
      const mode: VoteMode = v.voteMode || 'nominal';
      if (voteModeFilter !== 'todas' && mode !== voteModeFilter) return false;
      if (!q) return true;
      return (
        v.title.toLowerCase().includes(q) ||
        (v.description || '').toLowerCase().includes(q) ||
        (v.resultSummary || '').toLowerCase().includes(q) ||
        (v.targetRole || '').toLowerCase().includes(q) ||
        (v.winnerName || '').toLowerCase().includes(q)
      );
    });
  }, [votes, voteSearch, voteStatusFilter, voteScopeFilter, voteModeFilter]);

  const paginatedVotes = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filteredVotes.slice(start, start + pageSize);
  }, [filteredVotes, page, pageSize]);

  const handleCastVote = async (vote: CouncilVote, option: string) => {
    if (isTechAdmin || !canCastAnyVote) {
      showToast('El perfil Administrador técnico no tiene derecho a voto en mociones ni elecciones.', 'info');
      return;
    }
    if (vote.status !== 'abierta') return;
    if (vote.eligibleRoles?.length && !vote.eligibleRoles.includes(actorRoleLabel)) {
      showToast('Tu cargo actual no hace parte de los roles habilitados para esta votación.', 'error');
      return;
    }
    if (vote.voterUids.includes(uid)) {
      showToast('Ya registraste tu voto en esta consulta', 'info');
      return;
    }
    try {
      const res = await apiRequest<{
        ok: boolean;
        resultSummary: string;
        receiptCode?: string;
        castAt?: string;
      }>(`/api/votes/${encodeURIComponent(vote.id)}/cast`, {
        method: 'POST',
        body: { option },
      });
      if (res.receiptCode && res.castAt) {
        setLocalReceipts((prev) => ({
          ...prev,
          [vote.id]: { receiptCode: res.receiptCode!, castAt: res.castAt! },
        }));
      }
      triggerPortalRefresh();
      showToast(
        vote.voteMode === 'secreto'
          ? 'Tu voto secreto quedó registrado de forma anónima'
          : `Voto registrado: ${option}`,
        'success',
        res.receiptCode ? `Comprobante: ${res.receiptCode}` : undefined
      );
    } catch (err) {
      const msg =
        err instanceof ApiRequestError ? err.message : 'No se pudo registrar el voto';
      showToast(msg, 'error');
    }
  };

  const handleCastBoardBallot = async (
    vote: CouncilVote,
    boardSelections: Record<BoardPositionRole, string>
  ) => {
    if (isTechAdmin || !canCastAnyVote) {
      showToast('El perfil Administrador técnico no tiene derecho a voto en mociones ni elecciones.', 'info');
      return;
    }
    if (vote.status !== 'abierta') return;
    if (vote.eligibleRoles?.length && !vote.eligibleRoles.includes(actorRoleLabel)) {
      showToast('Tu cargo actual no hace parte de los roles habilitados para esta elección.', 'error');
      return;
    }
    if (vote.voterUids.includes(uid)) {
      showToast('Ya registraste tu tarjetón en esta elección', 'info');
      return;
    }
    try {
      const res = await apiRequest<{
        ok: boolean;
        resultSummary: string;
        receiptCode?: string;
        castAt?: string;
      }>(`/api/votes/${encodeURIComponent(vote.id)}/cast`, {
        method: 'POST',
        body: { boardSelections },
      });
      if (res.receiptCode && res.castAt) {
        setLocalReceipts((prev) => ({
          ...prev,
          [vote.id]: { receiptCode: res.receiptCode!, castAt: res.castAt! },
        }));
      }
      triggerPortalRefresh();
      showToast(
        vote.voteMode === 'secreto'
          ? 'Tu tarjetón secreto quedó registrado de forma anónima'
          : 'Tarjetón único de Mesa Directiva registrado',
        'success',
        res.receiptCode ? `Comprobante: ${res.receiptCode}` : undefined
      );
    } catch (err) {
      const msg =
        err instanceof ApiRequestError ? err.message : 'No se pudo registrar tu tarjetón';
      showToast(msg, 'error');
    }
  };

  const handleCompleteScrutiny = async (vote: CouncilVote) => {
    try {
      await apiRequest(`/api/votes/${encodeURIComponent(vote.id)}/complete-scrutiny`, {
        method: 'POST',
        body: {},
      });
      triggerPortalRefresh();
    } catch {
      // Silencioso: no interrumpe la vista del escrutinio
    }
  };

  const handleSetVoteStatus = async (vote: CouncilVote, nextStatus: VoteStatus) => {
    try {
      await apiRequest(`/api/votes/${encodeURIComponent(vote.id)}`, {
        method: 'PATCH',
        body: { status: nextStatus },
      });
      triggerPortalRefresh();
      if (nextStatus === 'cerrada') {
        const total = vote.voterUids.length;
        const quorumMet = total >= (vote.quorumRequired || 1);
        const yesVotes = vote.tallies?.['Sí'] || vote.tallies?.['A favor'] || 0;
        const topOpt = vote.options
          .slice()
          .sort((a, b) => (vote.tallies?.[b] || 0) - (vote.tallies?.[a] || 0))[0];
        if (quorumMet && (yesVotes > 0 || topOpt === vote.options[0])) {
          triggerConfetti();
        }
      }
      const msg =
        nextStatus === 'abierta'
          ? vote.status === 'programada'
            ? 'Votación abierta ahora'
            : 'Votación reabierta'
          : nextStatus === 'en_escrutinio'
          ? 'Votación pasada a escrutinio oficial'
          : 'Votación cerrada y escrutada definitivamente';
      showToast(msg, 'info');
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'Error al actualizar votación',
        'error'
      );
    }
  };

  const handleCreateRunoff = async (vote: CouncilVote) => {
    setCreatingRunoffId(vote.id);
    try {
      await apiRequest(`/api/votes/${encodeURIComponent(vote.id)}/runoff`, {
        method: 'POST',
        body: {},
      });
      triggerPortalRefresh();
      showToast('Segunda vuelta (desempate) abierta y notificada', 'success');
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'No se pudo crear el desempate',
        'error'
      );
    } finally {
      setCreatingRunoffId(null);
    }
  };

  const startEditVote = (v: CouncilVote) => {
    setEditingVoteId(v.id);
    setEditVoteTitle(v.title);
    setEditVoteDesc(v.description || '');
    setEditVoteMode(v.voteMode || 'nominal');
    setEditVoteMajority(v.majorityType || 'simple');
    setEditVoteSessionId(v.sessionId || '');
    setEditVoteQuorum(v.quorumRequired || 1);
    setEditVoteDeadline(v.closesAt || v.deadline || '');
    setEditVoteOptions(v.options.join('\n'));
  };

  const handleSaveVoteEdit = async (v: CouncilVote) => {
    if (!editVoteTitle.trim()) return;
    try {
      const payload: Record<string, unknown> = {
        title: editVoteTitle.trim(),
        description: editVoteDesc.trim(),
        sessionId: editVoteSessionId,
        majorityType: editVoteMajority,
        quorumRequired: Math.max(1, Number(editVoteQuorum) || 1),
        closesAt: editVoteDeadline,
        deadline: editVoteDeadline,
      };
      if (v.voterUids.length === 0) {
        const opts = editVoteOptions
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean);
        if (opts.length >= 2) payload.options = opts;
        payload.voteMode = editVoteMode;
      }
      await apiRequest(`/api/votes/${encodeURIComponent(v.id)}`, {
        method: 'PATCH',
        body: payload,
      });
      setEditingVoteId(null);
      triggerPortalRefresh();
      showToast('Votación actualizada', 'success');
    } catch {
      showToast('No se pudo actualizar la votación', 'error');
    }
  };

  const handleConfirmDeleteVote = async () => {
    if (!deleteVoteTarget) return;
    setDeletingVote(true);
    try {
      await apiRequest(`/api/votes/${encodeURIComponent(deleteVoteTarget.id)}`, {
        method: 'DELETE',
      });
      triggerPortalRefresh();
      showToast('Votación eliminada', 'info');
      setDeleteVoteTarget(null);
    } catch {
      showToast('No se pudo eliminar', 'error');
    } finally {
      setDeletingVote(false);
    }
  };

  const buildVoteExportOptions = (v: CouncilVote) => {
    const total = v.voterUids.length;
    const scope: VoteScope =
      v.voteScope ||
      (v.kind === 'eleccion_mesa_directiva'
        ? 'mesa_directiva'
        : v.kind === 'eleccion_cargo'
          ? 'eleccion_cargo'
          : 'plenaria');

    const isBoard = v.kind === 'eleccion_mesa_directiva';

    const escrutinioRows = isBoard
      ? (v.boardPositions || []).flatMap((pos) => {
          const opts = [...pos.candidates.map((c) => c.fullName), BLANK_VOTE_OPTION];
          return opts.map((opt) => {
            const count = v.boardTallies?.[pos.role]?.[opt] || 0;
            const pctFraction = total > 0 ? count / total : 0;
            return {
              mocion: v.title,
              cargo: pos.role,
              ambito: VOTE_SCOPE_LABELS[scope],
              modalidad: MODE_LABELS[v.voteMode || 'nominal'],
              mayoria: MAJORITY_LABELS[v.majorityType || 'simple'],
              opcion: opt,
              votos: count,
              porcentaje: pctFraction,
              resultado: pos.resultSummary || v.resultSummary || 'En curso',
            };
          });
        })
      : v.options.map((opt) => {
          const count = v.tallies?.[opt] || 0;
          const pctFraction = total > 0 ? count / total : 0;
          return {
            mocion: v.title,
            cargo: v.targetRole || 'Moción general',
            ambito: VOTE_SCOPE_LABELS[scope],
            modalidad: MODE_LABELS[v.voteMode || 'nominal'],
            mayoria: MAJORITY_LABELS[v.majorityType || 'simple'],
            opcion: opt,
            votos: count,
            porcentaje: pctFraction,
            resultado: v.resultSummary || 'En curso',
          };
        });

    const columns = [
      { key: 'mocion', header: 'Moción / Elección', type: 'text' as const, minWidth: 26, wrap: true },
      ...(isBoard ? [{ key: 'cargo', header: 'Cargo', type: 'text' as const, minWidth: 16 }] : []),
      { key: 'ambito', header: 'Ámbito', type: 'text' as const, minWidth: 16 },
      { key: 'modalidad', header: 'Modalidad', type: 'text' as const, minWidth: 20 },
      { key: 'mayoria', header: 'Mayoría', type: 'text' as const, minWidth: 22 },
      { key: 'opcion', header: 'Opción / Candidatura', type: 'text' as const, minWidth: 20 },
      { key: 'votos', header: 'Votos', type: 'integer' as const, minWidth: 10 },
      { key: 'porcentaje', header: 'Porcentaje', type: 'percent' as const, minWidth: 13 },
      { key: 'resultado', header: 'Dictamen', type: 'text' as const, minWidth: 24 },
    ];

    const kpis = [
      { label: 'Total sufragantes', value: total },
      { label: 'Quórum requerido', value: v.quorumRequired || 1 },
      { label: 'Estado', value: (VOTE_STATUS_META[v.status] || VOTE_STATUS_META.cerrada).label },
    ];

    const sheets: Array<{
      name: string;
      title: string;
      kpis?: Array<{ label: string; value: string | number }>;
      columns: typeof columns;
      rows: Array<Record<string, unknown>>;
    }> = [
      {
        name: 'Escrutinio',
        title: `Escrutinio: ${v.title}`,
        kpis,
        columns,
        rows: escrutinioRows,
      },
    ];

    if (
      isBoard &&
      v.voteMode !== 'secreto' &&
      v.boardNominalBallots &&
      Object.keys(v.boardNominalBallots).length > 0
    ) {
      sheets.push({
        name: 'Tarjetones Nominales',
        title: 'Registro Nominal por Tarjetón de Mesa Directiva',
        kpis: [],
        columns: [
          { key: 'consejero', header: 'Consejero(a)', type: 'text' as const, minWidth: 24 },
          { key: 'presidente', header: 'Presidente', type: 'text' as const, minWidth: 20 },
          { key: 'vicepresidente', header: 'Vicepresidente', type: 'text' as const, minWidth: 20 },
          { key: 'secretario', header: 'Secretario', type: 'text' as const, minWidth: 20 },
        ] as never,
        rows: Object.entries(v.boardNominalBallots).map(([voterUid, sel]) => {
          const c = publicCouncilors.find((u) => u.uid === voterUid);
          return {
            consejero: c?.fullName || 'Consejero',
            presidente: sel?.Presidente || '—',
            vicepresidente: sel?.Vicepresidente || '—',
            secretario: sel?.Secretario || '—',
          };
        }),
      });
    } else if (v.voteMode !== 'secreto' && v.nominalBallots && Object.keys(v.nominalBallots).length > 0) {
      sheets.push({
        name: 'Voto Nominal',
        title: 'Registro Nominal por Consejero',
        kpis: [],
        columns: [
          { key: 'consejero', header: 'Consejero(a)', type: 'text' as const, minWidth: 24, wrap: false },
          { key: 'cargo', header: 'Cargo', type: 'text' as const, minWidth: 16, wrap: false },
          { key: 'comision', header: 'Comisión', type: 'text' as const, minWidth: 22, wrap: false },
          { key: 'voto', header: 'Decisión emitida', type: 'text' as const, minWidth: 16, wrap: false },
        ] as never,
        rows: Object.entries(v.nominalBallots).map(([voterUid, choice]) => {
          const c = publicCouncilors.find((u) => u.uid === voterUid);
          return {
            consejero: c?.fullName || 'Consejero',
            cargo: c?.roleLabel || 'Consejero',
            comision: c?.commissionName || 'Sin comisión',
            voto: choice,
          };
        }),
      });
    }

    return {
      fileType: 'Escrutinio',
      fileDetail: v.title.slice(0, 24),
      reportTitle: 'Acta de Escrutinio CMJ Flandes',
      subtitle: v.title,
      moduleName: 'Votaciones de Plenaria',
      generatedBy: actorName,
      includeSummarySheet: sheets.length > 1,
      signatures: {
        scope: (v.commissionId ? 'commission' : 'cmj') as 'commission' | 'cmj',
        commissionId: v.commissionId,
        roleTerms,
        publicCouncilors,
        commissions,
      },
      kpis,
      columns,
      rows: escrutinioRows,
      sheets: sheets as never,
    };
  };

  const buildAllVotesExportOptions = () => {
    const voteRows = votes.map((v) => {
      const scope =
        v.voteScope ||
        (v.kind === 'eleccion_mesa_directiva'
          ? 'mesa_directiva'
          : v.kind === 'eleccion_cargo'
            ? 'eleccion_cargo'
            : 'plenaria');
      return {
        titulo: v.title,
        ambito: VOTE_SCOPE_LABELS[scope],
        modalidad: MODE_LABELS[v.voteMode || 'nominal'],
        mayoria: MAJORITY_LABELS[v.majorityType || 'simple'],
        estado: (VOTE_STATUS_META[v.status] || VOTE_STATUS_META.cerrada).label.toUpperCase(),
        votos: v.voterUids.length,
        quorum: v.quorumRequired || 1,
        resultado: v.resultSummary || 'En curso',
      };
    });
    const voteCols = [
      { key: 'titulo', header: 'Moción / Proposición', type: 'text' as const, minWidth: 30, wrap: true },
      { key: 'ambito', header: 'Ámbito', type: 'text' as const, minWidth: 16 },
      { key: 'modalidad', header: 'Modalidad', type: 'text' as const, minWidth: 18 },
      { key: 'mayoria', header: 'Mayoría', type: 'text' as const, minWidth: 20 },
      { key: 'estado', header: 'Estado', type: 'text' as const, minWidth: 14 },
      { key: 'votos', header: 'Participantes', type: 'integer' as const, minWidth: 13 },
      { key: 'quorum', header: 'Quórum req.', type: 'integer' as const, minWidth: 12 },
      { key: 'resultado', header: 'Dictamen', type: 'text' as const, minWidth: 26, wrap: true },
    ];
    return {
      fileType: 'Votaciones-Compromisos',
      reportTitle: 'Consolidado de Votaciones y Compromisos CMJ',
      moduleName: 'Votaciones y Compromisos',
      generatedBy: actorName,
      includeSummarySheet: true,
      signatures: {
        scope: 'cmj' as const,
        roleTerms,
        publicCouncilors,
        commissions,
      },
      kpis: [
        { label: 'Votaciones registradas', value: votes.length },
        { label: 'Compromisos', value: commitments.length },
      ],
      columns: voteCols,
      rows: voteRows,
      sheets: [
        {
          name: 'Votaciones',
          title: 'Historial de Votaciones Plenarias y Comisiones',
          columns: voteCols,
          rows: voteRows,
        },
        {
          name: 'Compromisos',
          title: 'Matriz de Compromisos Institucionales',
          columns: [
            { key: 'titulo', header: 'Compromiso', type: 'text' as const, minWidth: 32, wrap: true },
            { key: 'origen', header: 'Origen', type: 'text' as const, minWidth: 16 },
            { key: 'responsable', header: 'Responsable', type: 'text' as const, minWidth: 22 },
            { key: 'estado', header: 'Estado', type: 'text' as const, minWidth: 14 },
            { key: 'avance', header: 'Avance', type: 'percent' as const, minWidth: 12 },
            { key: 'limite', header: 'Fecha límite', type: 'date' as const, minWidth: 13 },
          ],
          rows: commitments.map((c) => ({
            titulo: c.title,
            origen: c.origin === 'comision' ? 'Comisión' : c.origin === 'mesa_directiva' ? 'Mesa Directiva' : 'Plenaria',
            responsable: c.responsibleName,
            estado: c.status.replace('_', ' ').toUpperCase(),
            avance: (c.progress ?? 0) / 100,
            limite: c.dueDate || '',
          })),
        },
      ],
    };
  };

  const formatCountdown = (targetIso?: string) => {
    if (!targetIso) return null;
    const targetTs = Date.parse(targetIso);
    if (Number.isNaN(targetTs)) return null;
    const diff = targetTs - nowTick;
    if (diff <= 0) return 'Tiempo cumplido';
    const hrs = Math.floor(diff / 3_600_000);
    const mins = Math.floor((diff % 3_600_000) / 60_000);
    const secs = Math.floor((diff % 60_000) / 1000);
    if (hrs >= 24) return `${Math.floor(hrs / 24)}d ${hrs % 24}h`;
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  };

  return (
    <div className="space-y-6">
      <ConfettiBurst active={confettiActive} />

      {isTechAdmin && (
        <div className="rounded-2xl border border-violet-200 dark:border-violet-900/60 bg-violet-50/80 dark:bg-violet-950/30 p-4 flex items-center gap-3 no-print">
          <ShieldAlert className="h-5 w-5 text-violet-700 dark:text-violet-400 shrink-0" />
          <p className="text-xs font-semibold text-violet-900 dark:text-violet-100">
            Rol Administrador técnico: puedes supervisar el escrutinio y la trazabilidad operativa, sin derecho a voto en mociones ni elecciones del CMJ.
          </p>
        </div>
      )}

      {openPendingVotes.length > 0 && (
        <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/80 dark:bg-emerald-950/30 p-4 flex items-center gap-3 no-print">
          <BellRing className="h-5 w-5 text-emerald-700 dark:text-emerald-400 shrink-0" />
          <p className="text-xs font-semibold text-emerald-900 dark:text-emerald-100">
            Tienes {openPendingVotes.length}{' '}
            {openPendingVotes.length === 1
              ? 'votación abierta pendiente'
              : 'votaciones abiertas pendientes'}{' '}
            por emitir tu voto.
          </p>
        </div>
      )}

      {/* Votaciones */}
      <div className="space-y-5 no-print">
        <div className="cmj-card p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="h-10 w-10 rounded-2xl bg-gradient-to-br from-emerald-500/15 to-teal-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <Vote className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                  Sistema Unificado de Votaciones y Escrutinio
                </h2>
                <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                  Plenarias, acuerdos de comisión y elecciones de cargos bajo mayoría reglamentaria y control público.
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <ExportMenu
                compact
                label="Exportar consolidado"
                formats={['xlsx', 'pdf', 'csv']}
                getOptions={buildAllVotesExportOptions}
              />
              {canCreateVote ? (
                <button
                  type="button"
                  onClick={() => setShowCreateForm((v) => !v)}
                  className="min-h-[44px] sm:min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer whitespace-nowrap"
                >
                  <Plus className="h-4 w-4" />
                  {showCreateForm ? 'Cerrar asistente' : 'Nueva votación'}
                </button>
              ) : (
                <PermissionDeniedBanner
                  permission="votaciones.crear"
                  compact
                  customText="Solo Mesa Directiva o permiso especial puede abrir votaciones."
                />
              )}
            </div>
          </div>

          {canCreateVote && showCreateForm && (
            <VoteCreateWizard
              uid={uid}
              actorName={actorName}
              actorRoleLabel={actorRoleLabel}
              commissions={commissions}
              sessions={sessions}
              activeCouncilors={activeCouncilors}
              onCreated={() => setShowCreateForm(false)}
              onCancel={() => setShowCreateForm(false)}
            />
          )}

          <DataToolbar
            search={voteSearch}
            onSearchChange={(v) => {
              setVoteSearch(v);
              setPage(1);
            }}
            searchPlaceholder="Buscar votación, cargo o proposición..."
          >
            <select
              aria-label="Filtrar estado de votación"
              value={voteStatusFilter}
              onChange={(e) => {
                setVoteStatusFilter(e.target.value as typeof voteStatusFilter);
                setPage(1);
              }}
              className="cmj-input text-xs sm:w-auto"
            >
              <option value="todas">Todos los estados</option>
              <option value="programada">Programadas</option>
              <option value="abierta">Abiertas</option>
              <option value="en_escrutinio">En escrutinio</option>
              <option value="cerrada">Cerradas</option>
              <option value="empate">Empates</option>
              <option value="sin_resultado">Sin resultado</option>
            </select>
            <select
              aria-label="Filtrar ámbito de votación"
              value={voteScopeFilter}
              onChange={(e) => {
                setVoteScopeFilter(e.target.value as typeof voteScopeFilter);
                setPage(1);
              }}
              className="cmj-input text-xs sm:w-auto"
            >
              <option value="todos">Todos los ámbitos</option>
              <option value="plenaria">Plenaria CMJ</option>
              <option value="comision">De Comisión</option>
              <option value="eleccion_cargo">Elección de Cargo</option>
              <option value="mesa_directiva">Mesa Directiva (Tarjetón)</option>
            </select>
            <select
              aria-label="Filtrar modalidad de votación"
              value={voteModeFilter}
              onChange={(e) => {
                setVoteModeFilter(e.target.value as typeof voteModeFilter);
                setPage(1);
              }}
              className="cmj-input text-xs sm:w-auto"
            >
              <option value="todas">Todas las modalidades</option>
              <option value="nominal">Nominal</option>
              <option value="secreto">Secreta</option>
              <option value="mano_alzada">Mano alzada</option>
            </select>
          </DataToolbar>
        </div>

        {paginatedVotes.length === 0 ? (
          <EmptyState
            icon={Vote}
            title="Sin votaciones coincidentes"
            description="Ajusta los filtros o abre una nueva votación desde el asistente."
          />
        ) : (
          <div className="space-y-4">
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {paginatedVotes.map((v) => {
                const totalVotes = v.voterUids.length;
                const alreadyVoted = v.voterUids.includes(uid);
                const quorumMet = totalVotes >= (v.quorumRequired || 1);
                const countdown =
                  v.status === 'abierta'
                    ? formatCountdown(v.closesAt || v.deadline)
                    : v.status === 'programada'
                    ? formatCountdown(v.opensAt)
                    : null;
                const linkedSess = v.sessionId
                  ? sessions.find((s) => s.id === v.sessionId)
                  : null;
                const mode = v.voteMode || 'nominal';
                const statusMeta = VOTE_STATUS_META[v.status] || VOTE_STATUS_META.cerrada;
                const isBoardElection = v.kind === 'eleccion_mesa_directiva';
                const isSingleCargoElection = v.kind === 'eleccion_cargo';
                const isElection = isSingleCargoElection || isBoardElection;
                const resolvedScope: VoteScope =
                  v.voteScope ||
                  (isBoardElection
                    ? 'mesa_directiva'
                    : isSingleCargoElection
                      ? 'eleccion_cargo'
                      : 'plenaria');
                const scopeCommName = v.commissionId
                  ? commissions.find((c) => c.id === v.commissionId)?.name
                  : undefined;
                const linkedTerm = isSingleCargoElection
                  ? roleTerms.find((t) => t.electedByVoteId === v.id)
                  : undefined;
                const linkedBoardTerms = isBoardElection
                  ? roleTerms.filter((t) => t.electedByVoteId === v.id)
                  : [];
                const targetCommName = v.targetCommissionId
                  ? commissions.find((c) => c.id === v.targetCommissionId)?.name
                  : undefined;
                const isLockedClosed = ['cerrada', 'empate', 'sin_resultado'].includes(v.status);
                const isRoleEligible =
                  canCastAnyVote &&
                  (!v.eligibleRoles?.length || v.eligibleRoles.includes(actorRoleLabel));
                const linkedActa = actas.find(
                  (a) =>
                    (Array.isArray(a.linkedVoteIds) && a.linkedVoteIds.includes(v.id)) ||
                    (Boolean(v.sessionId) && a.sessionId === v.sessionId)
                );

                return (
                  <div key={v.id} className="cmj-card p-5 sm:p-6 space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                          <span className={`rounded-md px-2 py-0.5 ${statusMeta.badgeClass}`}>
                            {statusMeta.label}
                          </span>
                          <span className="rounded-md bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 px-2 py-0.5">
                            {VOTE_SCOPE_LABELS[resolvedScope]}
                            {resolvedScope === 'comision' && scopeCommName
                              ? ` · ${scopeCommName}`
                              : ''}
                          </span>
                          {isElection && v.targetRole && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-cyan-300 px-2 py-0.5">
                              <Award className="h-3 w-3" />
                              {v.targetRole}
                              {targetCommName ? ` (${targetCommName})` : ''}
                            </span>
                          )}
                          {v.parentVoteId && (
                            <span className="rounded-md bg-purple-50 dark:bg-purple-950/50 text-purple-700 dark:text-purple-300 px-2 py-0.5">
                              2.ª vuelta
                            </span>
                          )}
                          {isElection && v.allowSelfVote === false && (
                            <span className="inline-flex items-center gap-1 rounded-md bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 px-2 py-0.5">
                              <UserX className="h-3 w-3" /> Sin autovoto
                            </span>
                          )}
                          <span className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300">
                            {mode === 'mano_alzada' && <Hand className="h-3 w-3" />}
                            {MODE_LABELS[mode]}
                          </span>
                          <span className="text-slate-500">
                            · {MAJORITY_LABELS[v.majorityType || 'simple']}
                          </span>
                        </div>

                        <h3 className="mt-2 text-base font-bold text-slate-900 dark:text-white">
                          {v.title}
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5">{v.description}</p>
                        <div className="mt-1.5 flex flex-wrap items-center gap-3 text-[11px] text-slate-500 font-mono-num">
                          <span>
                            Quórum: <AnimatedCounter value={totalVotes} />/
                            {v.quorumRequired || 1} {quorumMet ? '✓' : '(pendiente)'}
                          </span>
                          {countdown && (
                            <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400">
                              <Clock className="h-3 w-3" />
                              {v.status === 'programada' ? `Abre en ${countdown}` : countdown}
                            </span>
                          )}
                          {linkedSess && (
                            <span className="text-emerald-700 dark:text-emerald-400 font-sans">
                              Sesión: {linkedSess.title}
                            </span>
                          )}
                          {linkedActa && (
                            <span className="rounded-md bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-900 px-2 py-0.5 font-mono-num text-[10px] font-bold text-emerald-800 dark:text-emerald-300">
                              Acta: {linkedActa.consecutive}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0 sm:justify-end">
                        <button
                          type="button"
                          onClick={() => setAuditVoteTarget(v)}
                          title="Ver bitácora de votación"
                          aria-label="Ver bitácora de votación"
                          className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <History className="h-4 w-4" />
                        </button>
                        <ExportMenu
                          compact
                          label="Escrutinio"
                          formats={['xlsx', 'pdf', 'csv']}
                          allowColumnPicker={false}
                          getOptions={() => buildVoteExportOptions(v)}
                        />
                        <button
                          type="button"
                          onClick={() => setPrintableVote(v)}
                          title="Imprimir acta de resultados"
                          aria-label="Imprimir acta de resultados"
                          className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                        >
                          <Printer className="h-4 w-4" />
                        </button>
                        {onEmitAgreementLetter && (v.status === 'cerrada' || v.status === 'en_escrutinio') && (
                          <button
                            type="button"
                            onClick={() =>
                              onEmitAgreementLetter({
                                templateCategory: 'Comunicado',
                                subject: `Comunicación de decisión CMJ: ${v.title}`,
                                commissionId: v.commissionId || undefined,
                                linkedEntityType: 'votacion',
                                linkedEntityId: v.id,
                                variables: {
                                  asunto: `Acuerdo de votación: ${v.title}`,
                                  contenido: `El Consejo Municipal de Juventudes de Flandes informa el resultado de la votación "${v.title}" (${VOTE_SCOPE_LABELS[resolvedScope]}): ${v.resultSummary || 'Escrutinio registrado'} con ${totalVotes} voto(s) válidos emitidos.`,
                                },
                              })
                            }
                            title="Notificar acuerdo por oficio"
                            aria-label="Notificar acuerdo por oficio"
                            className="min-h-[38px] rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-emerald-500 cursor-pointer whitespace-nowrap"
                          >
                            Oficio
                          </button>
                        )}
                        {canEditVote && !isLockedClosed && (
                          <button
                            type="button"
                            onClick={() =>
                              editingVoteId === v.id
                                ? setEditingVoteId(null)
                                : startEditVote(v)
                            }
                            title="Editar votación"
                            aria-label="Editar votación"
                            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-emerald-700 cursor-pointer"
                          >
                            <Edit3 className="h-4 w-4" />
                          </button>
                        )}
                        {canDeleteVote && (
                          <button
                            type="button"
                            onClick={() => setDeleteVoteTarget(v)}
                            title="Eliminar votación"
                            aria-label="Eliminar votación"
                            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Acciones de flujo de estado */}
                    {canCloseVote && (
                      <div className="flex flex-wrap items-center gap-2.5 pt-1">
                        {v.status === 'programada' && (
                          <button
                            type="button"
                            onClick={() => handleSetVoteStatus(v, 'abierta')}
                            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-800 cursor-pointer"
                          >
                            <Play className="h-3.5 w-3.5" /> Abrir ahora
                          </button>
                        )}
                        {v.status === 'abierta' && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleSetVoteStatus(v, 'en_escrutinio')}
                              className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-950/40 px-3.5 py-1.5 text-xs font-bold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 cursor-pointer"
                            >
                              <ClipboardList className="h-3.5 w-3.5" /> Pasar a escrutinio
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSetVoteStatus(v, 'cerrada')}
                              className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-white px-3.5 py-1.5 text-xs font-bold text-white dark:text-slate-900 hover:opacity-90 cursor-pointer"
                            >
                              <Lock className="h-3.5 w-3.5" /> Cerrar definitivo
                            </button>
                          </>
                        )}
                        {v.status === 'en_escrutinio' && (
                          <button
                            type="button"
                            onClick={() => handleSetVoteStatus(v, 'cerrada')}
                            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-white px-3.5 py-1.5 text-xs font-bold text-white dark:text-slate-900 hover:opacity-90 cursor-pointer"
                          >
                            <Lock className="h-3.5 w-3.5" /> Cerrar definitivo
                          </button>
                        )}
                        {v.status === 'cerrada' && !isElection && (
                          <button
                            type="button"
                            onClick={() => handleSetVoteStatus(v, 'abierta')}
                            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Unlock className="h-3.5 w-3.5" /> Reabrir moción
                          </button>
                        )}
                      </div>
                    )}

                    {/* Soportes adjuntos */}
                    {Array.isArray(v.attachments) && v.attachments.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2">
                        {v.attachments.map((att) => (
                          <a
                            key={att.id || att.url}
                            href={att.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 hover:underline"
                          >
                            <FileText className="h-3 w-3 shrink-0" />
                            <span className="truncate max-w-[180px]">{att.name}</span>
                          </a>
                        ))}
                      </div>
                    )}

                    {v.resultSummary && (
                      <div
                        className={`rounded-xl px-3 py-2 text-xs font-bold ${
                          v.status === 'empate'
                            ? 'bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300 border border-amber-200 dark:border-amber-900'
                            : v.status === 'sin_resultado'
                              ? 'bg-rose-50 text-rose-800 dark:bg-rose-950/40 dark:text-rose-300 border border-rose-200 dark:border-rose-900'
                              : v.resultSummary.startsWith('Aprobada') || Boolean(v.winnerUid)
                                ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300 border border-emerald-200/70 dark:border-emerald-900'
                                : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200'
                        }`}
                      >
                        Resultado: {v.resultSummary}
                      </div>
                    )}

                    {v.status === 'empate' && isSingleCargoElection && canCreateVote && (
                      <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/20 p-3 flex flex-wrap items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-amber-900 dark:text-amber-200">
                          Empate registrado entre candidatos punteros. Convoca la segunda vuelta oficial.
                        </p>
                        <button
                          type="button"
                          disabled={creatingRunoffId === v.id}
                          onClick={() => handleCreateRunoff(v)}
                          className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700 cursor-pointer disabled:opacity-60"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          {creatingRunoffId === v.id ? 'Creando...' : 'Crear desempate'}
                        </button>
                      </div>
                    )}

                    {linkedBoardTerms.length > 0 && (
                      <div className="rounded-xl border border-emerald-200/80 dark:border-emerald-900/50 bg-emerald-50/60 dark:bg-emerald-950/25 px-3 py-2 text-[11px] flex flex-wrap items-center gap-2">
                        <CalendarClock className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                        <span className="font-semibold text-emerald-950 dark:text-emerald-200">
                          Mandatos programados (1 año):{' '}
                          {linkedBoardTerms
                            .map((t) => {
                              const range =
                                t.startDate && t.endDate
                                  ? ` · ${formatBogotaDate(t.startDate)} – ${formatBogotaDate(t.endDate)}`
                                  : '';
                              return `${t.roleLabel}: ${t.councilorName}${range} (${t.status})`;
                            })
                            .join(' | ')}
                        </span>
                      </div>
                    )}

                    {linkedTerm && (
                      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 px-3 py-2 text-[11px] flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
                          <CalendarClock className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                          {linkedTerm.status === 'vigente'
                            ? `Relevo aplicado desde ${formatBogotaDateTime(linkedTerm.startDate)}`
                            : linkedTerm.status === 'programado' && linkedTerm.startDate
                              ? `Entrega programada para el ${formatBogotaDateTime(linkedTerm.startDate)}`
                              : linkedTerm.status === 'programado'
                                ? 'Relevo pendiente por definir fecha de entrega en Usuarios y Mesa'
                                : linkedTerm.status === 'cancelado'
                                  ? 'Relevo cancelado'
                                  : 'Periodo finalizado'}
                        </span>
                      </div>
                    )}

                    {editingVoteId === v.id && canEditVote && !isLockedClosed && (
                      <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-slate-950 p-4 space-y-3.5">
                        <div>
                          <label className="cmj-label">Título de la votación *</label>
                          <input
                            type="text"
                            value={editVoteTitle}
                            onChange={(e) => setEditVoteTitle(e.target.value)}
                            placeholder="Título"
                            className="cmj-input text-xs"
                          />
                        </div>
                        <div>
                          <label className="cmj-label">Descripción</label>
                          <input
                            type="text"
                            value={editVoteDesc}
                            onChange={(e) => setEditVoteDesc(e.target.value)}
                            placeholder="Descripción"
                            className="cmj-input text-xs"
                          />
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="cmj-label">Quórum requerido</label>
                            <input
                              type="number"
                              min={1}
                              value={editVoteQuorum}
                              onChange={(e) => setEditVoteQuorum(Number(e.target.value))}
                              className="cmj-input text-xs font-mono-num"
                            />
                          </div>
                          <div>
                            <label className="cmj-label">Regla de mayoría</label>
                            <select
                              value={editVoteMajority}
                              onChange={(e) => setEditVoteMajority(e.target.value as MajorityType)}
                              className="cmj-input text-xs"
                            >
                              <option value="simple">Mayoría simple</option>
                              <option value="absoluta">Mayoría absoluta</option>
                              <option value="dos_tercios">2/3</option>
                              <option value="unanimidad">Unanimidad</option>
                            </select>
                          </div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="cmj-label">Sesión vinculada</label>
                            <select
                              value={editVoteSessionId}
                              onChange={(e) => setEditVoteSessionId(e.target.value)}
                              className="cmj-input text-xs"
                            >
                              <option value="">Sin sesión vinculada</option>
                              {sessions.map((s) => (
                                <option key={s.id} value={s.id}>
                                  {s.dateIso} · {s.title}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="cmj-label">Fecha límite de cierre</label>
                            <input
                              type="datetime-local"
                              value={editVoteDeadline}
                              onChange={(e) => setEditVoteDeadline(e.target.value)}
                              className="cmj-input text-xs font-mono-num"
                            />
                          </div>
                        </div>
                        {v.voterUids.length === 0 && (
                          <div className="space-y-3">
                            <div>
                              <label className="cmj-label">Modalidad</label>
                              <select
                                value={editVoteMode}
                                onChange={(e) => setEditVoteMode(e.target.value as VoteMode)}
                                className="cmj-input text-xs"
                              >
                                <option value="nominal">Votación Nominal</option>
                                <option value="secreto">Votación Secreta</option>
                                <option value="mano_alzada">Mano Alzada</option>
                              </select>
                            </div>
                            <div>
                              <label className="cmj-label">Opciones (una por línea)</label>
                              <textarea
                                rows={2}
                                value={editVoteOptions}
                                onChange={(e) => setEditVoteOptions(e.target.value)}
                                className="cmj-textarea min-h-[88px] text-xs"
                              />
                            </div>
                          </div>
                        )}
                        <div className="flex flex-wrap gap-2.5 pt-1">
                          <button
                            type="button"
                            onClick={() => handleSaveVoteEdit(v)}
                            className="cmj-btn-primary"
                          >
                            <Check className="h-3.5 w-3.5" /> Guardar
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingVoteId(null)}
                            className="cmj-btn-secondary"
                          >
                            Cancelar
                          </button>
                        </div>
                      </div>
                    )}

                    {isBoardElection ? (
                      <BoardElectionBallot
                        vote={v}
                        uid={uid}
                        publicCouncilors={publicCouncilors}
                        canCastVote={canCastAnyVote}
                        alreadyVoted={alreadyVoted}
                        isRoleEligible={isRoleEligible}
                        isTechAdmin={isTechAdmin}
                        actorRoleLabel={actorRoleLabel}
                        receiptOverride={localReceipts[v.id]}
                        canCreateRunoff={canCreateVote}
                        canMarkScrutinyComplete={canCloseVote}
                        creatingRunoff={creatingRunoffId === v.id}
                        onCreateRunoff={() => handleCreateRunoff(v)}
                        onCompleteScrutiny={() => handleCompleteScrutiny(v)}
                        onWinnerReveal={triggerConfetti}
                        onSubmitBallot={(selections) => handleCastBoardBallot(v, selections)}
                      />
                    ) : (v.status === 'abierta' || v.status === 'programada') &&
                      (isElection || mode === 'secreto') ? (
                      <>
                        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 p-3.5 space-y-2">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="font-bold text-slate-800 dark:text-slate-100">
                              Participación:{' '}
                              <span className="font-mono-num">
                                <AnimatedCounter value={totalVotes} /> / {v.quorumRequired || 1}
                              </span>
                            </span>
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
                              <Lock className="h-3.5 w-3.5" />
                              Resultados reservados hasta el cierre
                            </span>
                          </div>
                          <div className="w-full h-2.5 rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-emerald-600 transition-all duration-500"
                              style={{
                                width: `${Math.min(100, Math.round((totalVotes / Math.max(1, v.quorumRequired || 1)) * 100))}%`,
                              }}
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                          {v.options.map((opt, idx) => {
                            const barColor = VOTE_COLORS[idx % VOTE_COLORS.length];
                            const myCandidateEntry =
                              isElection && v.allowSelfVote === false
                                ? v.candidates?.find((c) => c.uid === uid)
                                : undefined;
                            const isBlockedSelfOption = Boolean(
                              myCandidateEntry &&
                                myCandidateEntry.fullName.trim().toLowerCase() ===
                                  opt.trim().toLowerCase()
                            );
                            const optionDisabled =
                              v.status !== 'abierta' ||
                              alreadyVoted ||
                              isBlockedSelfOption ||
                              !isRoleEligible;

                            return (
                              <button
                                key={opt}
                                type="button"
                                disabled={optionDisabled}
                                onClick={() => handleCastVote(v, opt)}
                                className={`min-h-[46px] rounded-xl border px-3.5 py-2.5 text-left text-xs font-bold transition-all flex items-center justify-between gap-2 ${
                                  optionDisabled
                                    ? 'border-slate-200 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-900/40 text-slate-500 cursor-not-allowed opacity-70'
                                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-100 hover:border-emerald-500 cursor-pointer'
                                }`}
                              >
                                <span className="inline-flex items-center gap-2 truncate">
                                  <span
                                    className="h-2.5 w-2.5 rounded-full shrink-0"
                                    style={{ backgroundColor: barColor }}
                                  />
                                  <span className="truncate">{opt}</span>
                                </span>
                                {isBlockedSelfOption && (
                                  <span className="text-[10px] font-normal text-slate-500 shrink-0">
                                    Tu candidatura
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>

                        {isTechAdmin ? (
                          <p className="text-[11px] font-semibold text-violet-700 dark:text-violet-300">
                            Rol técnico sin voto en mociones ni elecciones.
                          </p>
                        ) : alreadyVoted ? (
                          <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1.5">
                            <CheckCircle2 className="h-3.5 w-3.5" /> Tu voto ya quedó registrado
                            {(localReceipts[v.id]?.receiptCode || v.myReceipt?.receiptCode) && (
                              <span className="font-mono-num text-slate-600 dark:text-slate-300">
                                · Comprobante:{' '}
                                {localReceipts[v.id]?.receiptCode || v.myReceipt?.receiptCode}
                              </span>
                            )}
                          </p>
                        ) : !isRoleEligible ? (
                          <p className="text-[11px] text-slate-500">
                            Tu cargo ({actorRoleLabel}) no está incluido en los roles habilitados para esta consulta.
                          </p>
                        ) : v.status === 'abierta' ? (
                          <p className="text-[11px] text-slate-500">
                            Haz clic en una opción para emitir tu voto único.
                          </p>
                        ) : null}
                      </>
                    ) : (
                      <>
                        <div className="flex flex-col sm:flex-row items-center gap-5">
                          <VoteDonutChart options={v.options} tallies={v.tallies} />
                          <div className="flex-1 w-full space-y-2.5">
                            {v.options.map((opt, idx) => {
                              const count = v.tallies?.[opt] || 0;
                              const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
                              const barColor = VOTE_COLORS[idx % VOTE_COLORS.length];
                              const myCandidateEntry =
                                isElection && v.allowSelfVote === false
                                  ? v.candidates?.find((c) => c.uid === uid)
                                  : undefined;
                              const isBlockedSelfOption = Boolean(
                                myCandidateEntry &&
                                  myCandidateEntry.fullName.trim().toLowerCase() ===
                                    opt.trim().toLowerCase()
                              );
                              const optionDisabled =
                                v.status !== 'abierta' ||
                                alreadyVoted ||
                                isBlockedSelfOption ||
                                !isRoleEligible;

                              return (
                                <div key={opt} className="space-y-1">
                                  <div className="flex items-center justify-between gap-2 text-xs">
                                    <button
                                      type="button"
                                      disabled={optionDisabled}
                                      title={
                                        isTechAdmin
                                          ? 'Administrador técnico no vota en mociones'
                                          : !isRoleEligible
                                            ? 'Tu rol no está habilitado en esta votación'
                                            : isBlockedSelfOption
                                              ? 'El autovoto está deshabilitado en esta elección'
                                              : undefined
                                      }
                                      onClick={() => handleCastVote(v, opt)}
                                      className="min-h-[32px] font-semibold text-left text-slate-800 dark:text-slate-100 hover:text-emerald-700 disabled:cursor-default disabled:opacity-70 cursor-pointer inline-flex items-center gap-1.5"
                                    >
                                      <span
                                        className="h-2.5 w-2.5 rounded-full inline-block shrink-0"
                                        style={{ backgroundColor: barColor }}
                                      />
                                      <span>{opt}</span>
                                      {isBlockedSelfOption && (
                                        <span className="rounded bg-slate-200 dark:bg-slate-700 px-1.5 py-0.5 text-[10px] font-normal text-slate-600 dark:text-slate-300">
                                          Tu candidatura
                                        </span>
                                      )}
                                    </button>
                                    <span className="font-mono-num text-slate-500">
                                      {count} ({pct}%)
                                    </span>
                                  </div>
                                  <button
                                    type="button"
                                    disabled={optionDisabled}
                                    title={
                                      isTechAdmin
                                        ? 'Administrador técnico no vota en mociones'
                                        : isBlockedSelfOption
                                          ? 'El autovoto está deshabilitado en esta elección'
                                          : undefined
                                    }
                                    onClick={() => handleCastVote(v, opt)}
                                    className="w-full h-3 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden cursor-pointer disabled:cursor-default text-left"
                                  >
                                    <motion.div
                                      initial={{ scaleX: 0 }}
                                      animate={{ scaleX: pct / 100 }}
                                      transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                                      style={{
                                        transformOrigin: 'left center',
                                        backgroundColor: barColor,
                                      }}
                                      className="h-full w-full"
                                    />
                                  </button>
                                </div>
                              );
                            })}
                          </div>
                        </div>

                        {totalVotes > 0 && (
                          <div className="rounded-xl border border-slate-100 dark:border-slate-800/80 bg-slate-50/60 dark:bg-slate-950/40 p-3">
                            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500 mb-2">
                              Comparativa de escrutinio
                            </p>
                            <VoteComparisonBarSvg options={v.options} tallies={v.tallies} />
                          </div>
                        )}

                        {isTechAdmin ? (
                          <p className="text-[11px] font-semibold text-violet-700 dark:text-violet-300">
                            Rol técnico sin voto en mociones ni elecciones.
                          </p>
                        ) : alreadyVoted ? (
                          <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1.5">
                            <CheckCircle2 className="h-3.5 w-3.5" /> Tu voto ya quedó registrado
                            {(localReceipts[v.id]?.receiptCode || v.myReceipt?.receiptCode) && (
                              <span className="font-mono-num text-slate-600 dark:text-slate-300">
                                · Comprobante:{' '}
                                {localReceipts[v.id]?.receiptCode || v.myReceipt?.receiptCode}
                              </span>
                            )}
                          </p>
                        ) : !isRoleEligible ? (
                          <p className="text-[11px] text-slate-500">
                            Tu cargo ({actorRoleLabel}) no está incluido en los roles habilitados para esta consulta.
                          </p>
                        ) : v.status === 'abierta' ? (
                          <p className="text-[11px] text-slate-500">
                            Haz clic en una barra u opción para emitir tu voto único.
                          </p>
                        ) : isLockedClosed ? (
                          <p className="text-[11px] text-slate-500 inline-flex items-center gap-1">
                            <Lock className="h-3 w-3" /> Votación cerrada: boletas bloqueadas.
                          </p>
                        ) : null}
                      </>
                    )}

                    {/* Control de visibilidad pública (solo Mesa Directiva / votaciones.publicar) */}
                    {canPublishResults && <VotePublicPublishPanel vote={v} />}

                    {!isBoardElection &&
                      mode !== 'secreto' &&
                      v.nominalBallots &&
                      Object.keys(v.nominalBallots).length > 0 && (
                        <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
                          <p className="text-[11px] font-bold text-slate-500 mb-2">
                            Registro nominal ({Object.keys(v.nominalBallots).length} consejeros):
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {Object.entries(v.nominalBallots).map(([voterId, choice]) => {
                              const c = publicCouncilors.find((u) => u.uid === voterId);
                              return (
                                <span
                                  key={voterId}
                                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 pl-1 pr-2.5 py-1 text-[11px]"
                                >
                                  <AvatarBadge
                                    name={c?.fullName || 'Consejero'}
                                    photoUrl={c?.photoUrl}
                                    thumbUrl={c?.photoThumbUrl}
                                    size="xs"
                                  />
                                  <strong className="leading-snug">
                                    {c?.fullName || 'Consejero'}:
                                  </strong>{' '}
                                  <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                                    {choice}
                                  </span>
                                </span>
                              );
                            })}
                          </div>
                        </div>
                      )}
                  </div>
                );
              })}
            </div>

            <PaginationBar
              totalItems={filteredVotes.length}
              page={page}
              pageSize={pageSize}
              onPageChange={setPage}
              onPageSizeChange={setPageSize}
              pageSizeOptions={[6, 12, 24]}
            />
          </div>
        )}
      </div>

      {/* Compromisos */}
      <CommitmentsSection
        uid={uid}
        actorName={actorName}
        isLeader={canEditVote || canCreateVote}
        commissions={commissions}
        activeCouncilors={activeCouncilors}
        publicCouncilors={publicCouncilors}
        commitments={commitments}
        roleTerms={roleTerms}
      />

      <PrintableVoteModal
        vote={printableVote}
        publicCouncilors={publicCouncilors}
        commissions={commissions}
        roleTerms={roleTerms}
        onClose={() => setPrintableVote(null)}
      />

      <VoteAuditDrawer
        vote={auditVoteTarget}
        onClose={() => setAuditVoteTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(deleteVoteTarget)}
        title="Eliminar votación"
        description={`¿Confirmas eliminar la votación "${deleteVoteTarget?.title || ''}" y su escrutinio?`}
        confirmLabel="Sí, eliminar votación"
        loading={deletingVote}
        onConfirm={handleConfirmDeleteVote}
        onCancel={() => setDeleteVoteTarget(null)}
      />
    </div>
  );
}
export default VotesAndCommitmentsModule;
