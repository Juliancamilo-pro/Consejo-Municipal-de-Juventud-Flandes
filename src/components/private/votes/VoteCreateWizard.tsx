import React, { useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Award,
  Check,
  FileUp,
  Hand,
  Lock,
  Plus,
  ShieldAlert,
  Trash2,
  Users,
} from 'lucide-react';
import { ApiRequestError, apiRequest, triggerPortalRefresh } from '../../../lib/apiClient';
import {
  BLANK_VOTE_OPTION,
  ELECTIVE_ROLE_OPTIONS,
  bogotaLocalInputToUtcIso,
  requiresCommissionForRole,
} from '../../../lib/roleTerms';
import {
  BOARD_ELECTION_ROLES,
  type BoardPositionRole,
  type Commission,
  type CouncilSession,
  type ElectiveRoleLabel,
  type MajorityType,
  type PublicCouncilor,
  type RoleLabel,
  type VoteAttachment,
  type VoteKind,
  type VoteMode,
  type VoteScope,
} from '../../../types/cmj';
import { MediaUploader, type UploadedFileInfo } from '../../MediaUploader';
import { AvatarBadge } from '../../public/AvatarBadge';
import { useToast } from '../../ToastProvider';
import { recordAudit } from '../auditHelper';
import { MODE_LABELS } from './voteShared';

const VOTING_ELIGIBLE_ROLES: RoleLabel[] = [
  'Presidente',
  'Vicepresidente',
  'Secretario',
  'Consejero Departamental',
  'Consejero',
];

const OPTION_TEMPLATES: Array<{ label: string; value: string }> = [
  { label: 'Estándar CMJ', value: 'A favor\nEn contra\nAbstención\nEn blanco' },
  { label: 'Sí / No / Abstención', value: 'Sí\nNo\nAbstención\nEn blanco' },
  { label: 'Aprobar / Aplazar / Rechazar', value: 'Aprobar\nAplazar\nRechazar\nAbstención' },
];

export function VoteCreateWizard({
  uid,
  actorName,
  actorRoleLabel,
  commissions,
  sessions,
  activeCouncilors,
  onCreated,
  onCancel,
}: {
  uid: string;
  actorName: string;
  actorRoleLabel: RoleLabel;
  commissions: Commission[];
  sessions: CouncilSession[];
  activeCouncilors: PublicCouncilor[];
  onCreated: () => void;
  onCancel: () => void;
}) {
  const { showToast } = useToast();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [submitting, setSubmitting] = useState(false);

  // Paso 1
  const [voteScope, setVoteScope] = useState<VoteScope>('plenaria');
  const [voteTitle, setVoteTitle] = useState('');
  const [voteDesc, setVoteDesc] = useState('');
  const [sessionId, setSessionId] = useState('');
  const [commissionId, setCommissionId] = useState('');
  const [targetRole, setTargetRole] = useState<ElectiveRoleLabel>('Presidente');
  const [allowSelfVote, setAllowSelfVote] = useState(false);

  // Paso 2
  const [voteMode, setVoteMode] = useState<VoteMode>('nominal');
  const [majorityType, setMajorityType] = useState<MajorityType>('simple');
  const [quorumReq, setQuorumReq] = useState(() =>
    Math.max(1, Math.floor(activeCouncilors.length / 2) + 1)
  );
  const [eligibleRoles, setEligibleRoles] = useState<RoleLabel[]>(VOTING_ELIGIBLE_ROLES);
  const [attachments, setAttachments] = useState<VoteAttachment[]>([]);

  // Paso 3
  const [optionsText, setOptionsText] = useState('A favor\nEn contra\nAbstención\nEn blanco');
  const [selectedCandidateUids, setSelectedCandidateUids] = useState<string[]>([]);
  const [boardCandidateUids, setBoardCandidateUids] = useState<Record<BoardPositionRole, string[]>>({
    Presidente: [],
    Vicepresidente: [],
    Secretario: [],
  });
  const [boardProposals, setBoardProposals] = useState<
    Record<BoardPositionRole, Record<string, string>>
  >({
    Presidente: {},
    Vicepresidente: {},
    Secretario: {},
  });
  const [allowMultiRoleCandidate, setAllowMultiRoleCandidate] = useState(false);
  const [opensAt, setOpensAt] = useState('');
  const [closesAt, setClosesAt] = useState('');

  const isElection = voteScope === 'eleccion_cargo';
  const isBoardElection = voteScope === 'mesa_directiva';
  const voteKind: VoteKind = isBoardElection
    ? 'eleccion_mesa_directiva'
    : isElection
      ? 'eleccion_cargo'
      : 'general';

  const eligibleCandidateCouncilors = activeCouncilors.filter(
    (c) => c.roleLabel !== 'Administrador técnico'
  );

  const linkedSessionObj = sessions.find((s) => s.id === sessionId);
  const linkedSessionPresent = linkedSessionObj
    ? Object.values(linkedSessionObj.attendance || {}).filter(
        (v) => v === 'presente' || v === 'tarde'
      ).length
    : null;
  const linkedSessionQuorumMet =
    linkedSessionObj && linkedSessionPresent !== null
      ? linkedSessionPresent >= (linkedSessionObj.quorumRequired || 1)
      : true;

  const handleToggleRole = (r: RoleLabel) => {
    setEligibleRoles((prev) =>
      prev.includes(r) ? prev.filter((item) => item !== r) : [...prev, r]
    );
  };

  const handleAttachmentUploaded = (files: UploadedFileInfo[]) => {
    const mapped: VoteAttachment[] = files.map((f, idx) => ({
      id: `att_${Date.now()}_${idx}`,
      name: f.fileName,
      url: f.url,
      mimeType: f.mimeType,
      size: f.fileSize,
    }));
    setAttachments((prev) => [...prev, ...mapped]);
    showToast('Documento soporte adjuntado', 'success');
  };

  const validateStep = (targetStep: 1 | 2 | 3): boolean => {
    if (targetStep === 1) {
      if (!voteTitle.trim()) {
        showToast('Ingresa el título de la moción o votación', 'error');
        return false;
      }
      if (voteScope === 'comision' && !commissionId) {
        showToast('Selecciona la comisión responsable de esta votación', 'error');
        return false;
      }
      if (isElection && requiresCommissionForRole(targetRole) && !commissionId) {
        showToast('Selecciona la comisión a coordinar para esta elección', 'error');
        return false;
      }
      if (linkedSessionObj && !linkedSessionQuorumMet) {
        showToast(
          'Quórum insuficiente en la sesión vinculada',
          'error',
          `Asistencia actual ${linkedSessionPresent}/${linkedSessionObj.quorumRequired || 1}.`
        );
        return false;
      }
    }
    if (targetStep === 2) {
      if (eligibleRoles.length === 0) {
        showToast('Selecciona al menos un rol con derecho a voto', 'error');
        return false;
      }
    }
    return true;
  };

  const handleToggleBoardCandidate = (role: BoardPositionRole, candUid: string, checked: boolean) => {
    setBoardCandidateUids((prev) => {
      const next = { ...prev };
      if (checked) {
        if (!allowMultiRoleCandidate) {
          for (const r of BOARD_ELECTION_ROLES) {
            if (r !== role) {
              next[r] = next[r].filter((id) => id !== candUid);
            }
          }
        }
        next[role] = next[role].includes(candUid) ? next[role] : [...next[role], candUid];
      } else {
        next[role] = next[role].filter((id) => id !== candUid);
      }
      return next;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateStep(1) || !validateStep(2)) return;

    const opts =
      isElection || isBoardElection
        ? []
        : optionsText
            .split('\n')
            .map((s) => s.trim())
            .filter(Boolean);

    if (isBoardElection) {
      for (const role of BOARD_ELECTION_ROLES) {
        if ((boardCandidateUids[role] || []).length < 1) {
          showToast(`Selecciona al menos 1 candidato para el cargo de ${role}`, 'error');
          return;
        }
      }
    } else if (isElection) {
      if (selectedCandidateUids.length < 1) {
        showToast('Selecciona al menos 1 candidato activo para la elección', 'error');
        return;
      }
    } else if (opts.length < 2) {
      showToast('Ingresa al menos 2 opciones de votación', 'error');
      return;
    }

    const opensAtIso = opensAt ? bogotaLocalInputToUtcIso(opensAt) : '';
    const closesAtIso = closesAt ? bogotaLocalInputToUtcIso(closesAt) : '';

    setSubmitting(true);
    try {
      await apiRequest('/api/votes', {
        method: 'POST',
        body: {
          title: voteTitle.trim(),
          description:
            voteDesc.trim() ||
            (isBoardElection
              ? 'Elección simultánea de Mesa Directiva (Presidente, Vicepresidente y Secretario) en tarjetón único.'
              : isElection
                ? `Elección democrática para el cargo de ${targetRole}`
                : voteScope === 'comision'
                  ? 'Votación interna de comisión CMJ Flandes'
                  : 'Votación oficial de plenaria CMJ Flandes'),
          kind: voteKind,
          voteScope,
          commissionId:
            voteScope === 'comision' || (isElection && requiresCommissionForRole(targetRole))
              ? commissionId
              : '',
          targetRole: isElection ? targetRole : '',
          targetCommissionId:
            isElection && requiresCommissionForRole(targetRole) ? commissionId : '',
          candidateUids: isElection ? selectedCandidateUids : undefined,
          boardPositions: isBoardElection
            ? BOARD_ELECTION_ROLES.map((role) => ({
                role,
                candidateUids: boardCandidateUids[role] || [],
                candidates: (boardCandidateUids[role] || []).map((candUid) => ({
                  uid: candUid,
                  proposal: (boardProposals[role]?.[candUid] || '').trim().slice(0, 240),
                })),
              }))
            : undefined,
          allowSelfVote: isElection || isBoardElection ? allowSelfVote : true,
          allowMultiRoleCandidate: isBoardElection ? allowMultiRoleCandidate : false,
          eligibleRoles,
          attachments,
          sessionId,
          voteMode,
          majorityType,
          options: opts,
          quorumRequired: Math.max(1, Number(quorumReq) || 1),
          opensAt: opensAtIso,
          closesAt: closesAtIso,
          deadline: closesAtIso,
        },
      });
      await recordAudit({
        uid,
        actorName,
        actorRoleLabel,
        action: isBoardElection
          ? `Abrió elección de Mesa Directiva (${MODE_LABELS[voteMode]})`
          : isElection
            ? `Abrió elección de cargo (${targetRole} · ${MODE_LABELS[voteMode]})`
            : `Abrió votación (${voteScope} · ${MODE_LABELS[voteMode]})`,
        module: 'Votaciones',
        targetTitle: voteTitle.trim(),
      });
      triggerPortalRefresh();
      showToast(
        opensAtIso && Date.parse(opensAtIso) > Date.now()
          ? 'Votación programada correctamente'
          : 'Votación abierta y notificada',
        'success'
      );
      onCreated();
    } catch (err) {
      const msg = err instanceof ApiRequestError ? err.message : 'No se pudo crear la votación';
      showToast(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-2xl border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/40 dark:bg-slate-950 p-4 sm:p-5 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-emerald-200/70 dark:border-emerald-900/40">
        <div className="flex items-center gap-2">
          <span className="text-xs font-extrabold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
            Asistente de Votación · Paso {step} de 3
          </span>
        </div>
        <div className="flex items-center gap-1.5 text-[11px] font-bold">
          {[1, 2, 3].map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => {
                if (s < step || (s === 2 && validateStep(1)) || (s === 3 && validateStep(1) && validateStep(2))) {
                  setStep(s as 1 | 2 | 3);
                }
              }}
              className={`min-h-[30px] rounded-lg px-2.5 py-1 cursor-pointer transition-colors ${
                step === s
                  ? 'bg-emerald-700 text-white'
                  : step > s
                  ? 'bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-200'
                  : 'bg-white dark:bg-slate-900 text-slate-500 border border-slate-200 dark:border-slate-700'
              }`}
            >
              {s}. {s === 1 ? 'Alcance' : s === 2 ? 'Reglas' : 'Opciones'}
            </button>
          ))}
        </div>
      </div>

      {/* PASO 1 */}
      {step === 1 && (
        <div className="space-y-3.5">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
              Alcance de la votación *
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
              {(
                [
                  { id: 'plenaria' as VoteScope, title: 'Plenaria CMJ', desc: 'Mociones y acuerdos generales' },
                  { id: 'comision' as VoteScope, title: 'De Comisión', desc: 'Acuerdos de una comisión temática' },
                  { id: 'eleccion_cargo' as VoteScope, title: 'Elección de Cargo', desc: 'Cargo individual o coordinación' },
                  { id: 'mesa_directiva' as VoteScope, title: 'Mesa Directiva (Tarjetón)', desc: 'Presidente, Vicepres. y Sec. a la vez' },
                ] as const
              ).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setVoteScope(item.id);
                    if (item.id === 'mesa_directiva' && (!voteTitle.trim() || voteTitle.startsWith('Elección '))) {
                      setVoteTitle('Elección de Mesa Directiva CMJ');
                    } else if (item.id === 'eleccion_cargo' && !voteTitle.trim()) {
                      setVoteTitle(`Elección de ${targetRole}`);
                    }
                  }}
                  className={`min-h-[68px] rounded-xl border p-3 text-left transition-all cursor-pointer ${
                    voteScope === item.id
                      ? 'border-emerald-600 bg-white dark:bg-slate-900 ring-2 ring-emerald-500/20'
                      : 'border-slate-200 dark:border-slate-800 bg-white/70 dark:bg-slate-900/50'
                  }`}
                >
                  <p className="text-xs font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                    {(item.id === 'eleccion_cargo' || item.id === 'mesa_directiva') && (
                      <Award className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                    )}
                    {item.title}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">{item.desc}</p>
                </button>
              ))}
            </div>
          </div>

          {isBoardElection && (
            <div className="rounded-xl border border-emerald-200/70 dark:border-emerald-900/50 bg-white/80 dark:bg-slate-900/70 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="text-xs text-slate-600 dark:text-slate-300 space-y-0.5">
                <p>
                  Cada consejero elegirá en un único tarjetón a <strong>Presidente</strong>, <strong>Vicepresidente</strong> y <strong>Secretario</strong>.
                </p>
                <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                  Los ganadores asumirán automáticamente su cargo por 1 año a partir del 1 de enero de 2027 (hora Colombia).
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer shrink-0">
                <input
                  type="checkbox"
                  checked={!allowSelfVote}
                  onChange={(e) => setAllowSelfVote(!e.target.checked)}
                  className="h-4 w-4 accent-emerald-600"
                />
                <span>Impedir autovoto</span>
              </label>
            </div>
          )}

          {isElection && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl border border-emerald-200/70 dark:border-emerald-900/50 bg-white/80 dark:bg-slate-900/70 p-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-600 dark:text-slate-300 mb-1">
                  Cargo a elegir *
                </label>
                <select
                  aria-label="Cargo a elegir"
                  value={targetRole}
                  onChange={(e) => {
                    const nextRole = e.target.value as ElectiveRoleLabel;
                    setTargetRole(nextRole);
                    if (!voteTitle.trim() || voteTitle.startsWith('Elección de ')) {
                      setVoteTitle(`Elección de ${nextRole}`);
                    }
                  }}
                  className="cmj-input min-h-[40px] text-xs font-semibold"
                >
                  {ELECTIVE_ROLE_OPTIONS.map((opt) => (
                    <option key={opt.roleLabel} value={opt.roleLabel}>
                      {opt.roleLabel}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-end">
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer pb-2">
                  <input
                    type="checkbox"
                    checked={!allowSelfVote}
                    onChange={(e) => setAllowSelfVote(!e.target.checked)}
                    className="h-4 w-4 accent-emerald-600"
                  />
                  <span>Impedir autovoto de candidatos</span>
                </label>
              </div>
            </div>
          )}

          {(voteScope === 'comision' || (isElection && requiresCommissionForRole(targetRole))) && (
            <div>
              <label className="block text-xs font-semibold mb-1">Comisión vinculada *</label>
              <select
                value={commissionId}
                onChange={(e) => setCommissionId(e.target.value)}
                className="cmj-input min-h-[42px] text-xs"
              >
                <option value="">Selecciona una comisión...</option>
                {commissions.map((c) => (
                  <option key={c.id} value={c.id}>
                    Comisión {c.number}: {c.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">Título de la moción *</label>
              <input
                type="text"
                required
                value={voteTitle}
                onChange={(e) => setVoteTitle(e.target.value)}
                placeholder="Ej. Aprobación del Plan de Acción 2026"
                className="cmj-input min-h-[42px]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Sesión vinculada (opcional)</label>
              <select
                value={sessionId}
                onChange={(e) => setSessionId(e.target.value)}
                className="cmj-input min-h-[42px] text-xs"
              >
                <option value="">Sin sesión vinculada</option>
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.dateIso} · {s.title}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">Contexto o proposición</label>
            <textarea
              rows={2}
              value={voteDesc}
              onChange={(e) => setVoteDesc(e.target.value)}
              placeholder="Explica brevemente el alcance, artículo o acuerdo que se somete a votación..."
              className="cmj-input text-xs"
            />
          </div>

          {linkedSessionObj && !linkedSessionQuorumMet && (
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400">
              <ShieldAlert className="h-4 w-4" />
              Advertencia: la sesión tiene {linkedSessionPresent}/{linkedSessionObj.quorumRequired || 1} presentes (sin quórum aún).
            </p>
          )}
        </div>
      )}

      {/* PASO 2 */}
      {step === 2 && (
        <div className="space-y-3.5">
          <div>
            <label className="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
              Modalidad de sufragio *
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {(
                [
                  { id: 'nominal' as VoteMode, title: 'Nominal', desc: 'Registra nombre y voto en acta', icon: Users },
                  { id: 'secreto' as VoteMode, title: 'Secreta', desc: 'Escrutinio 100% anónimo', icon: Lock },
                  { id: 'mano_alzada' as VoteMode, title: 'Mano alzada', desc: 'Conteo rápido plenario', icon: Hand },
                ] as const
              ).map((m) => {
                const Icon = m.icon;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setVoteMode(m.id)}
                    className={`min-h-[64px] rounded-xl border p-3 text-left transition-all cursor-pointer ${
                      voteMode === m.id
                        ? 'border-emerald-600 bg-white dark:bg-slate-900 ring-2 ring-emerald-500/20'
                        : 'border-slate-200 dark:border-slate-800 bg-white/70 dark:bg-slate-900/50'
                    }`}
                  >
                    <p className="text-xs font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <Icon className="h-3.5 w-3.5 text-emerald-600" /> {m.title}
                    </p>
                    <p className="text-[11px] text-slate-500 mt-0.5">{m.desc}</p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">Tipo de mayoría *</label>
              <select
                value={majorityType}
                onChange={(e) => setMajorityType(e.target.value as MajorityType)}
                className="cmj-input min-h-[42px] text-xs"
              >
                <option value="simple">Mayoría simple</option>
                <option value="absoluta">Mayoría absoluta (50% + 1)</option>
                <option value="dos_tercios">Mayoría calificada (2/3)</option>
                <option value="unanimidad">Unanimidad (100%)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">Quórum mínimo requerido *</label>
              <input
                type="number"
                min={1}
                max={100}
                value={quorumReq}
                onChange={(e) => setQuorumReq(Number(e.target.value))}
                className="cmj-input min-h-[42px] font-mono-num"
              />
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
                Roles habilitados para votar
              </p>
              <span className="text-[10px] font-semibold text-slate-500">
                El Administrador técnico nunca vota en mociones
              </span>
            </div>
            <div className="flex flex-wrap gap-2">
              {VOTING_ELIGIBLE_ROLES.map((r) => {
                const checked = eligibleRoles.includes(r);
                return (
                  <label
                    key={r}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold cursor-pointer ${
                      checked
                        ? 'border-emerald-500 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200'
                        : 'border-slate-200 dark:border-slate-700 text-slate-500'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => handleToggleRole(r)}
                      className="h-3.5 w-3.5 accent-emerald-600"
                    />
                    <span>{r}</span>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-2">
            <p className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
              <FileUp className="h-3.5 w-3.5 text-emerald-600" /> Soportes o proposición adjunta (opcional)
            </p>
            <MediaUploader
              storageFolder="votes/attachments"
              helperText="Formatos permitidos: PDF o imagen de respaldo (máx. 20 MB)."
              label="Adjuntar documento PDF o imagen soporte"
              onUploaded={handleAttachmentUploaded}
            />
            {attachments.length > 0 && (
              <div className="space-y-1 pt-1">
                {attachments.map((att, i) => (
                  <div
                    key={`${att.url}-${i}`}
                    className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                  >
                    <span className="truncate font-medium">{att.name}</span>
                    <button
                      type="button"
                      onClick={() => setAttachments((prev) => prev.filter((_, idx) => idx !== i))}
                      className="text-rose-500 hover:underline cursor-pointer shrink-0"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* PASO 3 */}
      {step === 3 && (
        <div className="space-y-3.5">
          {isBoardElection ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Postulaciones por cargo (+ {BLANK_VOTE_OPTION} automático en cada uno)
                </span>
                <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-700 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={allowMultiRoleCandidate}
                    onChange={(e) => setAllowMultiRoleCandidate(e.target.checked)}
                    className="h-3.5 w-3.5 accent-emerald-600"
                  />
                  <span>Permitir postulación en más de un cargo</span>
                </label>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
                {BOARD_ELECTION_ROLES.map((role) => {
                  const selectedForRole = boardCandidateUids[role] || [];
                  return (
                    <div
                      key={role}
                      className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 space-y-2"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
                          <Award className="h-3.5 w-3.5 text-emerald-600" />
                          {role}
                        </span>
                        <span className="text-[11px] font-mono-num font-bold text-emerald-700 dark:text-emerald-400">
                          {selectedForRole.length} cand.
                        </span>
                      </div>

                      <div className="max-h-64 overflow-y-auto space-y-1.5 pr-1">
                        {eligibleCandidateCouncilors.map((c) => {
                          const checked = selectedForRole.includes(c.uid);
                          const otherRole = !checked
                            ? BOARD_ELECTION_ROLES.find(
                                (r) => r !== role && (boardCandidateUids[r] || []).includes(c.uid)
                              )
                            : undefined;
                          const lockedByOther = Boolean(otherRole && !allowMultiRoleCandidate);
                          return (
                            <div
                              key={`${role}-${c.uid}`}
                              className={`rounded-lg px-2 py-1.5 text-xs transition-colors ${
                                checked
                                  ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200'
                                  : lockedByOther
                                    ? 'opacity-50 text-slate-400'
                                    : 'hover:bg-slate-50 dark:hover:bg-slate-800/60 text-slate-700 dark:text-slate-300'
                              }`}
                            >
                              <label
                                className={`flex items-center gap-2 ${
                                  lockedByOther ? 'cursor-not-allowed' : 'cursor-pointer'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  disabled={lockedByOther}
                                  onChange={(e) =>
                                    handleToggleBoardCandidate(role, c.uid, e.target.checked)
                                  }
                                  className="h-3.5 w-3.5 accent-emerald-600 shrink-0"
                                />
                                <AvatarBadge
                                  name={c.fullName}
                                  photoUrl={c.photoUrl}
                                  thumbUrl={c.photoThumbUrl}
                                  size="xs"
                                />
                                <span className={`truncate flex-1 ${checked ? 'font-semibold' : ''}`}>
                                  {c.fullName}
                                </span>
                                {otherRole && (
                                  <span className="text-[10px] text-amber-600 dark:text-amber-400 shrink-0">
                                    En {otherRole}
                                  </span>
                                )}
                              </label>
                              {checked && (
                                <input
                                  type="text"
                                  maxLength={240}
                                  value={boardProposals[role]?.[c.uid] || ''}
                                  onChange={(e) =>
                                    setBoardProposals((prev) => ({
                                      ...prev,
                                      [role]: {
                                        ...(prev[role] || {}),
                                        [c.uid]: e.target.value,
                                      },
                                    }))
                                  }
                                  placeholder={`Propuesta breve de ${c.fullName.split(' ')[0]} (opcional)`}
                                  className="mt-1.5 w-full rounded-lg border border-emerald-200/80 dark:border-emerald-800/70 bg-white dark:bg-slate-950 px-2.5 py-1 text-[11px] text-slate-700 dark:text-slate-200 placeholder:text-slate-400"
                                />
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : isElection ? (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Candidatos postulados ({selectedCandidateUids.length}) + {BLANK_VOTE_OPTION}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedCandidateUids(eligibleCandidateCouncilors.map((c) => c.uid))}
                    className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                  >
                    Seleccionar todos
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedCandidateUids([])}
                    className="text-xs font-semibold text-slate-500 hover:underline cursor-pointer"
                  >
                    Limpiar
                  </button>
                </div>
              </div>
              <div className="max-h-48 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-2 space-y-1">
                {eligibleCandidateCouncilors.map((c) => {
                  const checked = selectedCandidateUids.includes(c.uid);
                  return (
                    <label
                      key={c.uid}
                      className={`flex items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs cursor-pointer transition-colors ${
                        checked
                          ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200 font-semibold'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/60 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={(e) =>
                          setSelectedCandidateUids((prev) =>
                            e.target.checked ? [...prev, c.uid] : prev.filter((id) => id !== c.uid)
                          )
                        }
                        className="h-3.5 w-3.5 accent-emerald-600 shrink-0"
                      />
                      <AvatarBadge
                        name={c.fullName}
                        photoUrl={c.photoUrl}
                        thumbUrl={c.photoThumbUrl}
                        size="xs"
                      />
                      <span className="truncate flex-1">{c.fullName}</span>
                      <span className="text-[10px] text-slate-400 shrink-0">{c.roleLabel}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Opciones de votación (1 por línea) *
                </label>
                <div className="flex flex-wrap gap-1.5">
                  {OPTION_TEMPLATES.map((tpl) => (
                    <button
                      key={tpl.label}
                      type="button"
                      onClick={() => setOptionsText(tpl.value)}
                      className="rounded-lg border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 cursor-pointer"
                    >
                      {tpl.label}
                    </button>
                  ))}
                </div>
              </div>
              <textarea
                rows={4}
                value={optionsText}
                onChange={(e) => setOptionsText(e.target.value)}
                className="cmj-input text-xs"
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold mb-1">
                Apertura programada (hora Bogotá, opcional)
              </label>
              <input
                type="datetime-local"
                value={opensAt}
                onChange={(e) => setOpensAt(e.target.value)}
                className="cmj-input min-h-[42px] text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold mb-1">
                Cierre automático (hora Bogotá, opcional)
              </label>
              <input
                type="datetime-local"
                value={closesAt}
                onChange={(e) => setClosesAt(e.target.value)}
                className="cmj-input min-h-[42px] text-xs"
              />
            </div>
          </div>
        </div>
      )}

      {/* Controles del asistente */}
      <div className="flex items-center justify-between gap-3 pt-2 border-t border-emerald-200/70 dark:border-emerald-900/40">
        {step > 1 ? (
          <button
            type="button"
            onClick={() => setStep((prev) => (prev - 1) as 1 | 2 | 3)}
            className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            <ArrowLeft className="h-3.5 w-3.5" /> Anterior
          </button>
        ) : (
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2 text-xs font-bold text-slate-600 dark:text-slate-300 cursor-pointer"
          >
            Cancelar
          </button>
        )}

        {step < 3 ? (
          <button
            type="button"
            onClick={() => {
              if (validateStep(step)) setStep((prev) => (prev + 1) as 1 | 2 | 3);
            }}
            className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-5 py-2 text-xs font-bold text-white hover:bg-emerald-800 cursor-pointer"
          >
            Siguiente <ArrowRight className="h-3.5 w-3.5" />
          </button>
        ) : (
          <button
            type="submit"
            disabled={submitting}
            className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-5 py-2 text-xs font-bold text-white hover:bg-emerald-800 cursor-pointer disabled:opacity-60"
          >
            {submitting ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
            {submitting ? 'Creando...' : opensAt ? 'Programar votación' : 'Abrir votación ahora'}
          </button>
        )}
      </div>
    </form>
  );
}
export default VoteCreateWizard;
