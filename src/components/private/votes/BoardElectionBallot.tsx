import React, { useMemo, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertTriangle,
  Award,
  CheckCircle2,
  Crown,
  FileCheck2,
  Lock,
  Send,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import { BLANK_VOTE_OPTION } from '../../../lib/roleTerms';
import {
  BOARD_ELECTION_ROLES,
  type BoardElectionPosition,
  type BoardPositionRole,
  type CouncilVote,
  type PublicCouncilor,
  type PublicVoteSummary,
  type VoteMode,
} from '../../../types/cmj';
import { AvatarBadge } from '../../public/AvatarBadge';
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
  onSubmitBallot: (selections: Record<BoardPositionRole, string>) => Promise<void>;
}) {
  const positions = useMemo(
    () =>
      (vote.boardPositions || []).length > 0
        ? (vote.boardPositions as BoardElectionPosition[])
        : BOARD_ELECTION_ROLES.map((role) => ({ role, candidates: [] })),
    [vote.boardPositions]
  );

  const [selections, setSelections] = useState<Partial<Record<BoardPositionRole, string>>>({});
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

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

  const allSelected = positions.every((pos) => Boolean(selections[pos.role]));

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

  return (
    <div className="space-y-4">
      {canInteract ? (
        <>
          <div className="rounded-2xl border border-emerald-200/80 dark:border-emerald-900/50 bg-emerald-50/60 dark:bg-emerald-950/25 px-3.5 py-2.5 text-xs text-emerald-900 dark:text-emerald-200 flex items-center justify-between gap-2 flex-wrap">
            <span className="inline-flex items-center gap-1.5 font-semibold">
              <FileCheck2 className="h-4 w-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
              Tarjetón único: elige 1 opción para cada uno de los 3 cargos de la Mesa Directiva.
            </span>
            {vote.voteMode === 'secreto' && (
              <span className="inline-flex items-center gap-1 font-bold text-amber-700 dark:text-amber-300">
                <Lock className="h-3.5 w-3.5" /> Voto secreto garantizado
              </span>
            )}
          </div>

          <div className="space-y-3.5">
            {positions.map((pos, posIdx) => {
              const chosen = selections[pos.role] || '';
              return (
                <div
                  key={pos.role}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-950/60 p-3.5 sm:p-4 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="h-6 w-6 rounded-lg bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 text-xs font-extrabold inline-flex items-center justify-center font-mono-num">
                        {posIdx + 1}
                      </span>
                      <h4 className="font-display text-sm font-extrabold text-slate-900 dark:text-white">
                        {pos.role}
                      </h4>
                    </div>
                    <span
                      className={`text-[11px] font-bold ${
                        chosen
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-slate-400 dark:text-slate-500'
                      }`}
                    >
                      {chosen ? `Seleccionado: ${chosen}` : 'Pendiente por elegir'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {pos.candidates.map((cand) => {
                      const profile = councilorMap.get(cand.uid);
                      const isSelfBlocked =
                        vote.allowSelfVote === false && cand.uid === uid;
                      const isPicked = chosen === cand.fullName;

                      return (
                        <button
                          key={cand.uid}
                          type="button"
                          disabled={isSelfBlocked}
                          onClick={() => handleSelect(pos.role, cand.fullName)}
                          className={`min-h-[52px] rounded-xl border p-2.5 text-left transition-all flex items-center gap-2.5 ${
                            isSelfBlocked
                              ? 'border-slate-200 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-900/40 opacity-60 cursor-not-allowed'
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
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                              {cand.fullName}
                            </p>
                            <p className="text-[11px] text-slate-500 truncate">
                              {isSelfBlocked
                                ? 'Tu candidatura (autovoto deshabilitado)'
                                : profile?.commissionName || profile?.roleLabel || 'Candidato(a)'}
                            </p>
                          </div>
                          <span
                            className={`h-5 w-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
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
                      onClick={() => handleSelect(pos.role, BLANK_VOTE_OPTION)}
                      className={`min-h-[52px] rounded-xl border p-2.5 text-left transition-all flex items-center justify-between gap-2.5 cursor-pointer ${
                        chosen === BLANK_VOTE_OPTION
                          ? 'border-slate-700 dark:border-slate-300 bg-slate-100 dark:bg-slate-800 ring-2 ring-slate-400/30'
                          : 'border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-900/40 hover:border-slate-400'
                      }`}
                    >
                      <div>
                        <p className="text-xs font-bold text-slate-700 dark:text-slate-200">
                          {BLANK_VOTE_OPTION}
                        </p>
                        <p className="text-[11px] text-slate-500">Para el cargo de {pos.role}</p>
                      </div>
                      <span
                        className={`h-5 w-5 rounded-full border-2 flex items-center justify-center shrink-0 ${
                          chosen === BLANK_VOTE_OPTION
                            ? 'border-slate-800 bg-slate-800 text-white dark:border-white dark:bg-white dark:text-slate-900'
                            : 'border-slate-300 dark:border-slate-600'
                        }`}
                      >
                        {chosen === BLANK_VOTE_OPTION && <CheckCircle2 className="h-3.5 w-3.5" />}
                      </span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/80 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-slate-600 dark:text-slate-300 space-y-0.5">
              <p className="font-bold text-slate-900 dark:text-white">Resumen de tu tarjetón</p>
              <p className="text-[11px]">
                {positions
                  .map((p) => `${p.role}: ${selections[p.role] || 'Sin elegir'}`)
                  .join(' · ')}
              </p>
            </div>
            <button
              type="button"
              disabled={!allSelected}
              onClick={() => setConfirmOpen(true)}
              className="cmj-btn-primary shrink-0 disabled:opacity-50"
            >
              <Send className="h-4 w-4" />
              Revisar y emitir tarjetón
            </button>
          </div>
        </>
      ) : (
        <BoardElectionResultsView
          boardPositions={positions}
          boardTallies={vote.boardTallies}
          totalVotesCast={vote.voterUids.length}
          voteMode={vote.voteMode}
          boardNominalBallots={vote.boardNominalBallots}
          publicCouncilors={publicCouncilors}
        />
      )}

      {alreadyVoted && vote.status === 'abierta' && (
        <BoardElectionResultsView
          boardPositions={positions}
          boardTallies={vote.boardTallies}
          totalVotesCast={vote.voterUids.length}
          voteMode={vote.voteMode}
          boardNominalBallots={vote.boardNominalBallots}
          publicCouncilors={publicCouncilors}
        />
      )}

      {isTechAdmin ? (
        <p className="text-[11px] font-semibold text-violet-700 dark:text-violet-300">
          Rol técnico sin voto en mociones ni elecciones.
        </p>
      ) : alreadyVoted ? (
        <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1">
          <CheckCircle2 className="h-3.5 w-3.5" /> Tu tarjetón de Mesa Directiva ya quedó registrado
        </p>
      ) : !isRoleEligible ? (
        <p className="text-[11px] text-slate-500">
          Tu cargo ({actorRoleLabel}) no está incluido en los roles habilitados para esta elección.
        </p>
      ) : vote.status !== 'abierta' ? (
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
                    Verifica tus 3 elecciones antes de enviar definitivamente.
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
                ? 'Esta votación es secreta: tu identidad quedará desvinculada del sentido de tu tarjetón.'
                : 'Al confirmar se registrará tu voto en el escrutinio oficial y no podrá modificarse.'}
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
                      {BOARD_ELECTION_ROLES.map((r) => `${r}: ${picks?.[r] || '—'}`).join(' · ')}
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
