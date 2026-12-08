import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Award,
  CalendarClock,
  Check,
  CheckCircle2,
  Copy,
  Crown,
  FileCheck2,
  Lock,
  Receipt,
  Send,
  ShieldCheck,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import {
  BLANK_VOTE_OPTION,
  formatBogotaDate,
  formatBogotaDateTime,
} from '../../../lib/roleTerms';
import {
  BOARD_ELECTION_ROLES,
  type BoardElectionPosition,
  type BoardPositionRole,
  type CouncilVote,
  type PublicCouncilor,
  type PublicVoteSummary,
  type VoteMode,
  type VoteReceiptSummary,
} from '../../../types/cmj';
import { AvatarBadge } from '../../public/AvatarBadge';
import { AnimatedCounter } from '../../ui/AnimatedPrimitives';
import { BoardElectionScrutiny } from './BoardElectionScrutiny';
import { VOTE_COLORS } from './voteShared';

export function BoardElectionBallot({
  vote,
  uid,
  publicCouncilors,
  canCastVote,
  alreadyVoted,
  isRoleEligible,
  isTechAdmin,
  actorRoleLabel,
  receiptOverride,
  canCreateRunoff = false,
  canMarkScrutinyComplete = false,
  creatingRunoff = false,
  onCreateRunoff,
  onCompleteScrutiny,
  onWinnerReveal,
  onSubmitBallot,
}: {
  vote: CouncilVote;
  uid: string;
  publicCouncilors: PublicCouncilor[];
  canCastVote: boolean;
  alreadyVoted: boolean;
  isRoleEligible: boolean;
  isTechAdmin: boolean;
  actorRoleLabel: string;
  receiptOverride?: VoteReceiptSummary;
  canCreateRunoff?: boolean;
  canMarkScrutinyComplete?: boolean;
  creatingRunoff?: boolean;
  onCreateRunoff?: () => void;
  onCompleteScrutiny?: () => Promise<void> | void;
  onWinnerReveal?: () => void;
  onSubmitBallot: (selections: Record<BoardPositionRole, string>) => Promise<void>;
}) {
  const positions = useMemo(
    () =>
      (vote.boardPositions || []).length > 0
        ? (vote.boardPositions as BoardElectionPosition[])
        : BOARD_ELECTION_ROLES.map((role) => ({ role, candidates: [] })),
    [vote.boardPositions]
  );

  // stepIndex === positions.length representa el paso final "Revisar y confirmar"
  const [stepIndex, setStepIndex] = useState(0);
  const [selections, setSelections] = useState<Partial<Record<BoardPositionRole, string>>>({});
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [copiedReceipt, setCopiedReceipt] = useState(false);

  const councilorMap = useMemo(
    () => new Map(publicCouncilors.map((c) => [c.uid, c])),
    [publicCouncilors]
  );

  const canInteract =
    vote.status === 'abierta' &&
    canCastVote &&
    !alreadyVoted &&
    isRoleEligible &&
    !isTechAdmin;

  const isClosedState =
    vote.status === 'cerrada' ||
    vote.status === 'empate' ||
    vote.status === 'sin_resultado' ||
    vote.status === 'en_escrutinio';

  const allSelected = positions.every((pos) => Boolean(selections[pos.role]));
  const currentPos = stepIndex < positions.length ? positions[stepIndex] : null;
  const activeReceipt = receiptOverride || vote.myReceipt;
  const totalVotes = vote.voterUids.length;
  const quorumReq = Math.max(1, vote.quorumRequired || 1);
  const quorumPct = Math.min(100, Math.round((totalVotes / quorumReq) * 100));

  const termBanner = useMemo(() => {
    if (vote.termStartDate && vote.termEndDate) {
      return `${formatBogotaDate(vote.termStartDate)} – ${formatBogotaDate(vote.termEndDate)}`;
    }
    return '1 ene 2027 – 31 dic 2027';
  }, [vote.termEndDate, vote.termStartDate]);

  const handleSelect = (role: BoardPositionRole, choice: string) => {
    if (!canInteract) return;
    setSelections((prev) => ({ ...prev, [role]: choice }));
  };

  const handleConfirmSubmit = async () => {
    if (!allSelected || submitting) return;
    setSubmitting(true);
    try {
      await onSubmitBallot(selections as Record<BoardPositionRole, string>);
      setConfirmOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyReceipt = async () => {
    if (!activeReceipt?.receiptCode) return;
    try {
      await navigator.clipboard.writeText(activeReceipt.receiptCode);
      setCopiedReceipt(true);
      window.setTimeout(() => setCopiedReceipt(false), 1800);
    } catch {
      // Clipboard no disponible
    }
  };

  if (isClosedState) {
    return (
      <div className="space-y-4">
        {alreadyVoted && activeReceipt && (
          <ReceiptCard
            receipt={activeReceipt}
            copied={copiedReceipt}
            onCopy={handleCopyReceipt}
            isSecret={vote.voteMode === 'secreto'}
          />
        )}
        <BoardElectionScrutiny
          vote={vote}
          publicCouncilors={publicCouncilors}
          canCreateRunoff={canCreateRunoff}
          canMarkScrutinyComplete={canMarkScrutinyComplete}
          creatingRunoff={creatingRunoff}
          onCreateRunoff={onCreateRunoff}
          onCompleteScrutiny={onCompleteScrutiny}
          onWinnerReveal={onWinnerReveal}
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Progreso en tiempo real SIN revelar conteos parciales */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 font-bold text-slate-800 dark:text-slate-100">
            <Users className="h-4 w-4 text-emerald-600 shrink-0" />
            Participación en tiempo real:{' '}
            <strong className="font-mono-num">
              <AnimatedCounter value={totalVotes} /> / {quorumReq}
            </strong>{' '}
            para quórum ({quorumPct}%)
          </span>
          <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 dark:text-amber-300">
            <Lock className="h-3.5 w-3.5 shrink-0" />
            Escrutinio reservado hasta el cierre
          </span>
        </div>
        <div className="w-full h-2.5 rounded-full bg-slate-200/80 dark:bg-slate-800 overflow-hidden">
          <div
            className="h-full rounded-full bg-emerald-600 transition-all duration-500"
            style={{ width: `${quorumPct}%` }}
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
          <span className="inline-flex items-center gap-1">
            <CalendarClock className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
            Periodo electivo de 1 año: <strong className="font-mono-num">{termBanner}</strong>
          </span>
          {vote.voteMode === 'secreto' && (
            <span className="font-semibold text-emerald-700 dark:text-emerald-400">
              Voto secreto garantizado
            </span>
          )}
        </div>
      </div>

      {alreadyVoted && (
        <div className="space-y-3">
          {activeReceipt ? (
            <ReceiptCard
              receipt={activeReceipt}
              copied={copiedReceipt}
              onCopy={handleCopyReceipt}
              isSecret={vote.voteMode === 'secreto'}
            />
          ) : (
            <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 p-4 flex items-center gap-3 text-xs text-emerald-900 dark:text-emerald-200">
              <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
              <div>
                <p className="font-extrabold">Tu tarjetón único ya quedó registrado en urna</p>
                <p className="text-[11px] opacity-85">
                  El escrutinio por candidatura se revelará automáticamente cuando cierre la votación.
                </p>
              </div>
            </div>
          )}
        </div>
      )}

      {canInteract && (
        <div className="space-y-4">
          <div className="rounded-2xl border border-emerald-200/80 dark:border-emerald-900/50 bg-emerald-50/50 dark:bg-emerald-950/20 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-2 text-xs font-bold text-emerald-900 dark:text-emerald-200">
              <FileCheck2 className="h-4 w-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
              Tarjetón guiado ·{' '}
              {stepIndex < positions.length
                ? `Paso ${stepIndex + 1} de ${positions.length}: ${currentPos?.role}`
                : 'Revisión final del tarjetón'}
            </span>
            <span className="text-[11px] font-mono-num font-bold text-emerald-800 dark:text-emerald-300">
              {positions.filter((p) => Boolean(selections[p.role])).length}/{positions.length} cargos marcados
            </span>
          </div>

          {/* Barra de navegación por pasos */}
          <div className="flex flex-wrap items-center gap-2.5">
            {positions.map((pos, idx) => {
              const isCurrent = stepIndex === idx;
              const isDone = Boolean(selections[pos.role]);
              return (
                <button
                  key={pos.role}
                  type="button"
                  onClick={() => setStepIndex(idx)}
                  className={`min-h-[34px] inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition-all cursor-pointer ${
                    isCurrent
                      ? 'border-emerald-600 bg-emerald-700 text-white shadow-sm'
                      : isDone
                        ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                        : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:border-emerald-400'
                  }`}
                >
                  <span className="font-mono-num">{idx + 1}.</span>
                  <span>{pos.role}</span>
                  {isDone && <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />}
                </button>
              );
            })}
            <button
              type="button"
              onClick={() => setStepIndex(positions.length)}
              className={`min-h-[34px] inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold transition-all cursor-pointer ${
                stepIndex === positions.length
                  ? 'border-slate-900 dark:border-white bg-slate-900 dark:bg-white text-white dark:text-slate-900 shadow-sm'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300 hover:border-slate-400'
              }`}
            >
              Revisar y confirmar
            </button>
          </div>

          {currentPos ? (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/90 dark:bg-slate-950/70 p-4 sm:p-5 space-y-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="h-7 w-7 rounded-xl bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 text-xs font-extrabold inline-flex items-center justify-center font-mono-num">
                    {stepIndex + 1}
                  </span>
                  <div>
                    <h4 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
                      {currentPos.role}
                    </h4>
                    <p className="text-[11px] text-slate-500">
                      Elige una candidatura o marca Voto en blanco para este cargo.
                    </p>
                  </div>
                </div>
                <span
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                    selections[currentPos.role]
                      ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                  }`}
                >
                  {selections[currentPos.role]
                    ? `Elegido: ${selections[currentPos.role]}`
                    : 'Sin selección'}
                </span>
              </div>

              <div
                role="radiogroup"
                aria-label={`Opciones para ${currentPos.role}`}
                className="grid grid-cols-1 sm:grid-cols-2 gap-3"
              >
                {currentPos.candidates.map((cand) => {
                  const profile = councilorMap.get(cand.uid);
                  const isSelfBlocked = vote.allowSelfVote === false && cand.uid === uid;
                  const isPicked = selections[currentPos.role] === cand.fullName;
                  const commLabel =
                    cand.commissionName || profile?.commissionName || profile?.roleLabel;

                  return (
                    <button
                      key={cand.uid}
                      type="button"
                      role="radio"
                      aria-checked={isPicked}
                      disabled={isSelfBlocked}
                      onClick={() => handleSelect(currentPos.role, cand.fullName)}
                      className={`rounded-2xl border p-3.5 text-left transition-all flex items-start gap-3 ${
                        isSelfBlocked
                          ? 'border-slate-200 dark:border-slate-800 bg-slate-100/80 dark:bg-slate-900/40 opacity-60 cursor-not-allowed'
                          : isPicked
                            ? 'border-emerald-600 bg-emerald-50/80 dark:bg-emerald-950/50 ring-2 ring-emerald-500/25 cursor-pointer'
                            : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-emerald-400 cursor-pointer'
                      }`}
                    >
                      <AvatarBadge
                        name={cand.fullName}
                        photoUrl={profile?.photoUrl}
                        thumbUrl={profile?.photoThumbUrl}
                        size="sm"
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="text-sm font-extrabold text-slate-900 dark:text-white leading-snug">
                          {cand.fullName}
                        </p>
                        <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                          {isSelfBlocked
                            ? 'Tu candidatura (autovoto deshabilitado)'
                            : commLabel || 'Candidatura CMJ'}
                        </p>
                        {cand.proposal && (
                          <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed bg-slate-50/90 dark:bg-slate-900/70 rounded-lg px-2.5 py-1.5 border border-slate-200/70 dark:border-slate-800">
                            {cand.proposal}
                          </p>
                        )}
                      </div>
                      <span
                        className={`mt-1 h-5 w-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                          isPicked
                            ? 'border-emerald-600 bg-emerald-600 text-white'
                            : 'border-slate-300 dark:border-slate-600'
                        }`}
                      >
                        {isPicked && <CheckCircle2 className="h-3.5 w-3.5" />}
                      </span>
                    </button>
                  );
                })}

                <button
                  type="button"
                  role="radio"
                  aria-checked={selections[currentPos.role] === BLANK_VOTE_OPTION}
                  onClick={() => handleSelect(currentPos.role, BLANK_VOTE_OPTION)}
                  className={`rounded-2xl border p-3.5 text-left transition-all flex items-start justify-between gap-3 cursor-pointer ${
                    selections[currentPos.role] === BLANK_VOTE_OPTION
                      ? 'border-slate-800 dark:border-slate-300 bg-slate-100 dark:bg-slate-800 ring-2 ring-slate-400/30'
                      : 'border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/40 hover:border-slate-400'
                  }`}
                >
                  <div className="space-y-1">
                    <p className="text-sm font-extrabold text-slate-800 dark:text-slate-100">
                      {BLANK_VOTE_OPTION}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-snug">
                      No respalda candidaturas en {currentPos.role}. Si obtiene mayoría, el cargo queda sin resultado.
                    </p>
                  </div>
                  <span
                    className={`mt-1 h-5 w-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                      selections[currentPos.role] === BLANK_VOTE_OPTION
                        ? 'border-slate-800 bg-slate-800 text-white dark:border-white dark:bg-white dark:text-slate-900'
                        : 'border-slate-300 dark:border-slate-600'
                    }`}
                  >
                    {selections[currentPos.role] === BLANK_VOTE_OPTION && (
                      <CheckCircle2 className="h-3.5 w-3.5" />
                    )}
                  </span>
                </button>
              </div>
            </div>
          ) : (
            /* Paso de revisión previa al envío */
            <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-white dark:bg-slate-950/70 p-4 sm:p-5 space-y-3.5">
              <div className="flex items-center gap-2.5">
                <ShieldCheck className="h-5 w-5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                <div>
                  <h4 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
                    Resumen final de tu tarjetón
                  </h4>
                  <p className="text-xs text-slate-500">
                    Verifica tus selecciones antes de confirmar el envío definitivo.
                  </p>
                </div>
              </div>

              <div className="divide-y divide-slate-200/80 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60">
                {positions.map((pos, idx) => {
                  const chosen = selections[pos.role];
                  return (
                    <div
                      key={pos.role}
                      className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-xs"
                    >
                      <div>
                        <span className="font-bold text-slate-500 mr-2 font-mono-num">
                          {idx + 1}.
                        </span>
                        <span className="font-bold text-slate-700 dark:text-slate-200">
                          {pos.role}
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <span
                          className={`font-extrabold ${
                            chosen
                              ? 'text-emerald-700 dark:text-emerald-300'
                              : 'text-rose-600 dark:text-rose-400'
                          }`}
                        >
                          {chosen || 'Sin seleccionar'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setStepIndex(idx)}
                          className="text-[11px] font-semibold text-slate-500 hover:text-emerald-700 underline cursor-pointer"
                        >
                          Cambiar
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Controles del paso */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <button
              type="button"
              disabled={stepIndex === 0}
              onClick={() => setStepIndex((prev) => Math.max(0, prev - 1))}
              className="cmj-btn-secondary disabled:opacity-40"
            >
              <ArrowLeft className="h-4 w-4" />
              Cargo anterior
            </button>

            {stepIndex < positions.length ? (
              <button
                type="button"
                onClick={() => setStepIndex((prev) => Math.min(positions.length, prev + 1))}
                className="cmj-btn-primary"
              >
                {stepIndex === positions.length - 1 ? 'Revisar tarjetón' : 'Siguiente cargo'}
                <ArrowRight className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="button"
                disabled={!allSelected}
                onClick={() => setConfirmOpen(true)}
                className="cmj-btn-primary disabled:opacity-50"
              >
                <Send className="h-4 w-4" />
                Emitir tarjetón definitivo
              </button>
            )}
          </div>
        </div>
      )}

      {isTechAdmin ? (
        <p className="text-[11px] font-semibold text-violet-700 dark:text-violet-300">
          Rol técnico sin voto en mociones ni elecciones.
        </p>
      ) : !alreadyVoted && !isRoleEligible ? (
        <p className="text-[11px] text-slate-500">
          Tu cargo ({actorRoleLabel}) no está incluido en los roles habilitados para esta elección.
        </p>
      ) : !alreadyVoted && vote.status !== 'abierta' ? (
        <p className="text-[11px] text-slate-500 inline-flex items-center gap-1">
          <Lock className="h-3 w-3" /> Elección {vote.status === 'programada' ? 'programada' : 'cerrada'}: boletas bloqueadas.
        </p>
      ) : null}

      {confirmOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirmar tarjetón único de Mesa Directiva"
          className="fixed inset-0 z-[90] bg-slate-950/75 backdrop-blur-sm p-4 flex items-center justify-center"
          onClick={() => !submitting && setConfirmOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="h-10 w-10 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <ShieldCheck className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
                    Confirmar tarjetón único
                  </h3>
                  <p className="text-xs text-slate-500">
                    Verifica tu elección antes de depositar el tarjetón definitivo.
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setConfirmOpen(false)}
                aria-label="Cerrar confirmación"
                className="min-h-[38px] min-w-[38px] rounded-xl flex items-center justify-center text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3.5">
              {positions.map((pos) => (
                <div
                  key={pos.role}
                  className="flex items-center justify-between gap-2 text-xs py-1 border-b last:border-b-0 border-slate-200/70 dark:border-slate-800"
                >
                  <span className="font-semibold text-slate-600 dark:text-slate-300">
                    {pos.role}
                  </span>
                  <span className="font-extrabold text-slate-900 dark:text-white text-right">
                    {selections[pos.role]}
                  </span>
                </div>
              ))}
            </div>

            <p className="text-[11px] text-slate-500 leading-relaxed">
              {vote.voteMode === 'secreto'
                ? 'Esta votación es secreta: recibirás un código comprobante sin vincular tu identidad con tu elección.'
                : 'Al confirmar se registrará tu voto en el escrutinio oficial y recibirás tu constancia de votación.'}
            </p>

            <div className="flex flex-col-reverse sm:flex-row justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setConfirmOpen(false)}
                className="cmj-btn-secondary"
              >
                Volver a revisar
              </button>
              <button
                type="button"
                disabled={submitting}
                onClick={handleConfirmSubmit}
                className="cmj-btn-primary"
              >
                <UserCheck className="h-4 w-4" />
                {submitting ? 'Registrando...' : 'Confirmar y votar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ReceiptCard({
  receipt,
  copied,
  onCopy,
  isSecret,
}: {
  receipt: VoteReceiptSummary;
  copied: boolean;
  onCopy: () => void;
  isSecret: boolean;
}) {
  return (
    <div className="rounded-2xl border border-emerald-300/80 dark:border-emerald-800 bg-emerald-50/75 dark:bg-emerald-950/35 p-4 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-extrabold text-emerald-900 dark:text-emerald-200">
          <Receipt className="h-4 w-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
          Comprobante oficial de sufragio emitido
        </span>
        <span className="text-[11px] font-mono-num text-emerald-800 dark:text-emerald-300">
          {formatBogotaDateTime(receipt.castAt)}
        </span>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-200 dark:border-emerald-800/80 bg-white dark:bg-slate-900 px-3 py-2">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
            Código verificable
          </p>
          <p className="font-mono-num text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white">
            {receipt.receiptCode}
          </p>
        </div>
        <button
          type="button"
          onClick={onCopy}
          className="min-h-[34px] inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:border-emerald-500 cursor-pointer"
        >
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
          {copied ? 'Copiado' : 'Copiar código'}
        </button>
      </div>
      <p className="text-[11px] text-emerald-800 dark:text-emerald-300 leading-snug">
        {isSecret
          ? 'Tu constancia acredita que participaste sin almacenar ni vincular tus candidatos elegidos.'
          : 'Tu tarjetón fue depositado de forma única e irreversible.'}
      </p>
    </div>
  );
}

export function BoardElectionResultsView({
  boardPositions = [],
  boardTallies = {},
  totalVotesCast,
  voteMode = 'nominal',
  boardNominalBallots,
  publicCouncilors = [],
  isPublicView = false,
}: {
  boardPositions?: BoardElectionPosition[];
  boardTallies?: Partial<Record<BoardPositionRole, Record<string, number>>>;
  totalVotesCast: number;
  voteMode?: VoteMode;
  boardNominalBallots?: PublicVoteSummary['boardNominalBallots'];
  publicCouncilors?: PublicCouncilor[];
  isPublicView?: boolean;
}) {
  const councilorMap = useMemo(
    () => new Map(publicCouncilors.map((c) => [c.uid, c])),
    [publicCouncilors]
  );

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-1 gap-3">
        {boardPositions.map((pos) => {
          const roleTallies = boardTallies?.[pos.role] || {};
          const optionNames = [...pos.candidates.map((c) => c.fullName), BLANK_VOTE_OPTION];

          return (
            <div
              key={pos.role}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3.5 space-y-2.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Award className="h-4 w-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                  <h4 className="font-display text-sm font-extrabold text-slate-900 dark:text-white">
                    {pos.role}
                  </h4>
                </div>
                {pos.winnerName ? (
                  <span className="inline-flex items-center gap-1 rounded-lg bg-emerald-100 dark:bg-emerald-950/70 text-emerald-800 dark:text-emerald-300 px-2 py-0.5 text-[11px] font-bold">
                    <Crown className="h-3 w-3" /> Electo(a): {pos.winnerName}
                  </span>
                ) : pos.status === 'empate' ? (
                  <span className="inline-flex items-center gap-1 rounded-lg bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 px-2 py-0.5 text-[11px] font-bold">
                    <AlertTriangle className="h-3 w-3" /> Empate
                  </span>
                ) : pos.resultSummary ? (
                  <span className="text-[11px] font-semibold text-slate-500">
                    {pos.resultSummary}
                  </span>
                ) : null}
              </div>

              <div className="space-y-2">
                {optionNames.map((opt, idx) => {
                  const count = roleTallies[opt] || 0;
                  const pct = totalVotesCast > 0 ? Math.round((count / totalVotesCast) * 100) : 0;
                  const isWinner = Boolean(pos.winnerName && pos.winnerName === opt);
                  const color =
                    opt === BLANK_VOTE_OPTION
                      ? '#94A3B8'
                      : VOTE_COLORS[idx % VOTE_COLORS.length];
                  return (
                    <div key={opt} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span
                          className={`truncate ${
                            isWinner
                              ? 'font-extrabold text-emerald-700 dark:text-emerald-300'
                              : 'font-semibold text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          {opt}
                        </span>
                        <span className="font-mono-num text-slate-600 dark:text-slate-300 shrink-0">
                          {count} ({pct}%)
                        </span>
                      </div>
                      <div className="w-full h-2.5 rounded-full bg-slate-200/70 dark:bg-slate-800 overflow-hidden">
                        <motion.div
                          initial={{ scaleX: 0 }}
                          animate={{ scaleX: pct / 100 }}
                          transition={{ duration: 0.45, ease: [0.16, 1, 0.3, 1] }}
                          style={{
                            transformOrigin: 'left center',
                            backgroundColor: color,
                          }}
                          className="h-full w-full"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      {voteMode !== 'secreto' &&
        boardNominalBallots &&
        Object.keys(boardNominalBallots).length > 0 && (
          <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
            <p className="text-[11px] font-bold text-slate-500">
              Registro nominal por tarjetón ({Object.keys(boardNominalBallots).length}):
            </p>
            <div className="space-y-1.5">
              {Object.entries(boardNominalBallots).map(([key, picks]) => {
                const profile = isPublicView ? undefined : councilorMap.get(key);
                const displayName = profile?.fullName || (isPublicView ? key : 'Consejero(a)');
                return (
                  <div
                    key={key}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60 px-3 py-2 text-[11px] flex flex-wrap items-center justify-between gap-2"
                  >
                    <span className="font-bold text-slate-900 dark:text-white">{displayName}</span>
                    <span className="text-slate-600 dark:text-slate-300">
                      {boardPositions.map((p) => `${p.role}: ${picks?.[p.role] || '—'}`).join(' · ')}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
    </div>
  );
}
