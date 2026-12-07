import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  Award,
  CalendarClock,
  CheckCircle2,
  Crown,
  FastForward,
  Lock,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import { BLANK_VOTE_OPTION, formatBogotaDate } from '../../../lib/roleTerms';
import {
  BOARD_ELECTION_ROLES,
  type BoardElectionPosition,
  type CouncilVote,
  type PublicCouncilor,
} from '../../../types/cmj';
import { AvatarBadge } from '../../public/AvatarBadge';
import { AnimatedCounter } from '../../ui/AnimatedPrimitives';
import { VOTE_COLORS } from './voteShared';

export function BoardElectionScrutiny({
  vote,
  publicCouncilors,
  canCreateRunoff = false,
  canMarkScrutinyComplete = false,
  creatingRunoff = false,
  onCreateRunoff,
  onCompleteScrutiny,
  onWinnerReveal,
}: {
  vote: CouncilVote;
  publicCouncilors: PublicCouncilor[];
  canCreateRunoff?: boolean;
  canMarkScrutinyComplete?: boolean;
  creatingRunoff?: boolean;
  onCreateRunoff?: () => void;
  onCompleteScrutiny?: () => Promise<void> | void;
  onWinnerReveal?: () => void;
}) {
  const prefersReducedMotion = useReducedMotion();
  const positions = useMemo<BoardElectionPosition[]>(
    () =>
      (vote.boardPositions || []).length > 0
        ? (vote.boardPositions as BoardElectionPosition[])
        : BOARD_ELECTION_ROLES.map((role): BoardElectionPosition => ({ role, candidates: [] })),
    [vote.boardPositions]
  );

  const councilorMap = useMemo(
    () => new Map(publicCouncilors.map((c) => [c.uid, c])),
    [publicCouncilors]
  );

  const alreadyPersistedComplete = Boolean(vote.scrutinyCompletedAt);
  const [revealedCount, setRevealedCount] = useState<number>(() =>
    prefersReducedMotion || alreadyPersistedComplete ? positions.length : 1
  );
  const [replaying, setReplaying] = useState<boolean>(
    () => !prefersReducedMotion && !alreadyPersistedComplete
  );
  const completedSentRef = useRef<boolean>(alreadyPersistedComplete);

  useEffect(() => {
    if (alreadyPersistedComplete && !replaying) {
      setRevealedCount(positions.length);
    }
  }, [alreadyPersistedComplete, positions.length, replaying]);

  useEffect(() => {
    if (!replaying) return;
    if (prefersReducedMotion) {
      setRevealedCount(positions.length);
      setReplaying(false);
      return;
    }

    if (revealedCount >= positions.length) {
      const doneTimer = window.setTimeout(() => {
        setReplaying(false);
        if (vote.status === 'cerrada') {
          onWinnerReveal?.();
        }
        if (canMarkScrutinyComplete && !completedSentRef.current) {
          completedSentRef.current = true;
          void onCompleteScrutiny?.();
        }
      }, 650);
      return () => window.clearTimeout(doneTimer);
    }

    const stepTimer = window.setTimeout(() => {
      setRevealedCount((prev) => Math.min(positions.length, prev + 1));
    }, 1050);

    return () => window.clearTimeout(stepTimer);
  }, [
    canMarkScrutinyComplete,
    onCompleteScrutiny,
    onWinnerReveal,
    positions.length,
    prefersReducedMotion,
    replaying,
    revealedCount,
    vote.status,
  ]);

  const handleSkipAnimation = () => {
    setRevealedCount(positions.length);
    setReplaying(false);
    if (vote.status === 'cerrada') {
      onWinnerReveal?.();
    }
    if (canMarkScrutinyComplete && !completedSentRef.current) {
      completedSentRef.current = true;
      void onCompleteScrutiny?.();
    }
  };

  const handleReplay = () => {
    setRevealedCount(1);
    setReplaying(true);
  };

  const totalVotes = vote.voterUids.length;
  const quorumReq = Math.max(1, vote.quorumRequired || 1);
  const quorumMet = totalVotes >= quorumReq;
  const scrutinyFinished = !replaying && revealedCount >= positions.length;

  const termPeriodLabel = useMemo(() => {
    if (vote.termStartDate && vote.termEndDate) {
      return `${formatBogotaDate(vote.termStartDate)} – ${formatBogotaDate(vote.termEndDate)}`;
    }
    return '1 ene 2027 – 31 dic 2027';
  }, [vote.termEndDate, vote.termStartDate]);

  return (
    <div className="space-y-4">
      {/* Encabezado oficial del escrutinio */}
      <div className="rounded-2xl border border-emerald-200/80 dark:border-emerald-900/50 bg-gradient-to-br from-emerald-50/90 via-white to-teal-50/70 dark:from-emerald-950/35 dark:via-slate-900 dark:to-slate-950 p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              <Sparkles className="h-3.5 w-3.5" />
              {replaying ? 'Escrutinio oficial en progreso...' : 'Escrutinio oficial verificado'}
            </div>
            <h4 className="font-display text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
              Resultados de Mesa Directiva (1 año)
            </h4>
            <p className="text-[11px] text-slate-600 dark:text-slate-300 inline-flex items-center gap-1.5">
              <CalendarClock className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
              Periodo programado: <strong className="font-mono-num">{termPeriodLabel}</strong>
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {replaying ? (
              <button
                type="button"
                onClick={handleSkipAnimation}
                className="min-h-[34px] inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-[11px] font-bold text-slate-700 dark:text-slate-200 hover:border-emerald-500 cursor-pointer"
              >
                <FastForward className="h-3.5 w-3.5" />
                Saltar animación
              </button>
            ) : (
              !prefersReducedMotion && (
                <button
                  type="button"
                  onClick={handleReplay}
                  className="min-h-[34px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-emerald-500 cursor-pointer"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Volver a reproducir escrutinio
                </button>
              )
            )}
          </div>
        </div>

        {/* Barra de quórum y participación */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
          <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white/80 dark:bg-slate-950/60 px-3 py-2 flex items-center justify-between gap-2">
            <span className="text-slate-500 inline-flex items-center gap-1.5">
              <Users className="h-3.5 w-3.5 text-emerald-600" />
              Tarjetones
            </span>
            <span className="font-mono-num font-extrabold text-slate-900 dark:text-white">
              <AnimatedCounter value={totalVotes} />
            </span>
          </div>
          <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white/80 dark:bg-slate-950/60 px-3 py-2 flex items-center justify-between gap-2">
            <span className="text-slate-500">Quórum requerido</span>
            <span
              className={`font-mono-num font-extrabold ${
                quorumMet
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-rose-700 dark:text-rose-400'
              }`}
            >
              {totalVotes}/{quorumReq} {quorumMet ? 'Cumplido' : 'Insuficiente'}
            </span>
          </div>
          <div className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-white/80 dark:bg-slate-950/60 px-3 py-2 flex items-center justify-between gap-2">
            <span className="text-slate-500">Modalidad</span>
            <span className="font-bold text-slate-800 dark:text-slate-200 inline-flex items-center gap-1">
              {vote.voteMode === 'secreto' && <Lock className="h-3 w-3 text-amber-600" />}
              {vote.voteMode === 'secreto'
                ? 'Secreta'
                : vote.voteMode === 'mano_alzada'
                  ? 'Mano alzada'
                  : 'Nominal'}
            </span>
          </div>
        </div>
      </div>

      {/* Conteo animado cargo por cargo */}
      <div className="space-y-3">
        {positions.map((pos, posIdx) => {
          const isVisible = posIdx < revealedCount;
          if (!isVisible) {
            return (
              <div
                key={pos.role}
                className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/50 dark:bg-slate-950/30 p-4 flex items-center justify-between text-xs text-slate-500"
              >
                <span className="font-bold">
                  {posIdx + 1}. {pos.role}
                </span>
                <span>Preparando conteo de papeletas...</span>
              </div>
            );
          }

          const roleTallies = vote.boardTallies?.[pos.role] || {};
          const optionEntries = [
            ...pos.candidates.map((c) => ({
              uid: c.uid,
              name: c.fullName,
              count: Number(roleTallies[c.fullName] || 0),
              isBlank: false,
            })),
            {
              uid: 'blank',
              name: BLANK_VOTE_OPTION,
              count: Number(roleTallies[BLANK_VOTE_OPTION] || 0),
              isBlank: true,
            },
          ].sort((a, b) => b.count - a.count);

          const winnerProfile = pos.winnerUid ? councilorMap.get(pos.winnerUid) : undefined;
          const isPosTie = pos.status === 'empate';
          const isPosNoResult = pos.status === 'sin_resultado';

          return (
            <motion.div
              key={pos.role}
              initial={prefersReducedMotion ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.4, ease: [0.16, 1, 0.3, 1] }}
              className={`rounded-2xl border p-4 space-y-3 ${
                pos.winnerName
                  ? 'border-emerald-200 dark:border-emerald-900/60 bg-white dark:bg-slate-900/80'
                  : isPosTie
                    ? 'border-amber-200 dark:border-amber-900/60 bg-amber-50/40 dark:bg-amber-950/15'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/70'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Award className="h-4 w-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                  <h5 className="font-display text-sm font-extrabold text-slate-900 dark:text-white">
                    {pos.role}
                  </h5>
                </div>
                {pos.winnerName ? (
                  <span className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-100 dark:bg-emerald-950/70 border border-emerald-200 dark:border-emerald-800 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-800 dark:text-emerald-300">
                    <Crown className="h-3.5 w-3.5" /> Electo(a): {pos.winnerName}
                  </span>
                ) : isPosTie ? (
                  <span className="inline-flex items-center gap-1 rounded-lg bg-amber-100 dark:bg-amber-950/70 border border-amber-200 dark:border-amber-800 px-2.5 py-0.5 text-[11px] font-bold text-amber-800 dark:text-amber-300">
                    <AlertTriangle className="h-3.5 w-3.5" /> Empate registrado
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-lg bg-rose-100 dark:bg-rose-950/60 border border-rose-200 dark:border-rose-900 px-2.5 py-0.5 text-[11px] font-bold text-rose-700 dark:text-rose-300">
                    <AlertTriangle className="h-3.5 w-3.5" />{' '}
                    {pos.resultSummary || 'Sin resultado'}
                  </span>
                )}
              </div>

              {pos.winnerName && (
                <div className="rounded-xl border border-emerald-200/70 dark:border-emerald-900/50 bg-emerald-50/70 dark:bg-emerald-950/30 p-3 flex flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <AvatarBadge
                      name={pos.winnerName}
                      photoUrl={winnerProfile?.photoUrl}
                      thumbUrl={winnerProfile?.photoThumbUrl}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-emerald-950 dark:text-emerald-100 truncate">
                        {pos.winnerName}
                      </p>
                      <p className="text-[11px] text-emerald-800 dark:text-emerald-300">
                        Asume {pos.role} · Periodo {termPeriodLabel}
                      </p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-700 dark:text-emerald-300 shrink-0">
                    <CheckCircle2 className="h-3.5 w-3.5" /> Relevo automático programado
                  </span>
                </div>
              )}

              <div className="space-y-2">
                {optionEntries.map((entry, idx) => {
                  const pct = totalVotes > 0 ? Math.round((entry.count / totalVotes) * 100) : 0;
                  const isWinner = Boolean(pos.winnerName && pos.winnerName === entry.name);
                  const isTied = Boolean(
                    isPosTie && pos.tiedCandidateUids?.includes(entry.uid)
                  );
                  const barColor = entry.isBlank
                    ? '#94A3B8'
                    : isWinner
                      ? '#047857'
                      : VOTE_COLORS[idx % VOTE_COLORS.length];

                  return (
                    <div key={entry.name} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span
                          className={`truncate ${
                            isWinner
                              ? 'font-extrabold text-emerald-700 dark:text-emerald-300'
                              : isTied
                                ? 'font-bold text-amber-800 dark:text-amber-300'
                                : 'font-semibold text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          {entry.name}
                          {isTied ? ' (empatado)' : ''}
                        </span>
                        <span className="font-mono-num text-slate-700 dark:text-slate-300 shrink-0">
                          <AnimatedCounter value={entry.count} /> ({pct}%)
                        </span>
                      </div>
                      <div className="w-full h-2.5 rounded-full bg-slate-200/70 dark:bg-slate-800 overflow-hidden">
                        <motion.div
                          initial={prefersReducedMotion ? false : { scaleX: 0 }}
                          animate={{ scaleX: pct / 100 }}
                          transition={{ duration: prefersReducedMotion ? 0 : 0.65, ease: [0.16, 1, 0.3, 1] }}
                          style={{
                            transformOrigin: 'left center',
                            backgroundColor: barColor,
                          }}
                          className="h-full w-full"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              {isPosNoResult && pos.resultSummary && (
                <p className="text-[11px] font-semibold text-rose-700 dark:text-rose-300">
                  {pos.resultSummary}. Debe convocarse nueva elección para este cargo.
                </p>
              )}
            </motion.div>
          );
        })}
      </div>

      {/* Alerta de desempate para Mesa Directiva */}
      {scrutinyFinished && vote.status === 'empate' && canCreateRunoff && onCreateRunoff && (
        <div className="rounded-2xl border border-amber-300 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/30 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5 text-xs text-amber-900 dark:text-amber-200">
            <p className="font-extrabold">Empate detectado en uno o más cargos de Mesa Directiva</p>
            <p className="text-[11px]">
              Los cargos que ya tuvieron ganador quedaron programados; puedes convocar segunda vuelta únicamente para los cargos empatados.
            </p>
          </div>
          <button
            type="button"
            disabled={creatingRunoff}
            onClick={onCreateRunoff}
            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-amber-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-amber-700 cursor-pointer disabled:opacity-60 shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {creatingRunoff ? 'Abriendo segunda vuelta...' : 'Convocar 2.ª vuelta (desempate)'}
          </button>
        </div>
      )}

      {/* Aviso de integridad secreta o tabla nominal */}
      {scrutinyFinished &&
        (vote.voteMode === 'secreto' ? (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 px-3.5 py-2.5 text-[11px] text-slate-600 dark:text-slate-300 flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-600 shrink-0" />
            <span>
              Votación secreta verificada: el registro de participación ({totalVotes} sufragantes) se mantuvo estrictamente separado de los votos emitidos.
            </span>
          </div>
        ) : (
          vote.boardNominalBallots &&
          Object.keys(vote.boardNominalBallots).length > 0 && (
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
              <p className="text-[11px] font-bold text-slate-500">
                Registro nominal por tarjetón ({Object.keys(vote.boardNominalBallots).length}):
              </p>
              <div className="space-y-1.5">
                {Object.entries(vote.boardNominalBallots).map(([voterKey, picks]) => {
                  const profile = councilorMap.get(voterKey);
                  const displayName = profile?.fullName || 'Consejero(a)';
                  return (
                    <div
                      key={voterKey}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-900/60 px-3 py-2 text-[11px] flex flex-wrap items-center justify-between gap-2"
                    >
                      <span className="font-bold text-slate-900 dark:text-white">{displayName}</span>
                      <span className="text-slate-600 dark:text-slate-300">
                        {positions.map((p) => `${p.role}: ${picks?.[p.role] || '—'}`).join(' · ')}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )
        ))}
    </div>
  );
}
