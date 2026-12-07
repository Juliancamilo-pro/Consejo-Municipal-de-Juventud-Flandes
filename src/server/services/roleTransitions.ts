import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  allowedAccounts,
  auditLogs,
  commissions,
  grantedPermissions,
  notifications,
  publicCouncilors,
  roleTerms,
  users,
  votes,
} from '../../db/schema.ts';
import {
  BLANK_VOTE_OPTION,
  HANDOVER_DEADLINE_DAYS,
  computeBoardElectionTermWindow,
  formatBogotaDate,
  formatBogotaDateTime,
  getStartOfTodayBogotaIso,
  isElectiveRole,
  isUniqueRole,
  requiresCommissionForRole,
} from '../../lib/roleTerms.ts';
import { roleLabelToAccessTier } from '../security.ts';
import {
  INITIAL_PRESIDENT_BOOTSTRAP_UID,
  createPortalNotification,
  newId,
  roleDefaultDisplayOrder,
} from '../helpers.ts';
import {
  syncCommissionChatRoom,
  syncUserChatMemberships,
} from './chatSync.ts';
import type {
  BoardElectionPosition,
  ElectiveRoleLabel,
  MajorityType,
  RoleLabel,
  VoteCandidate,
} from '../../types/cmj.ts';

let transitionMutex: Promise<void> = Promise.resolve();

function withTransitionMutex<T>(fn: () => Promise<T>): Promise<T> {
  const run = transitionMutex.then(fn, fn);
  transitionMutex = run.then(
    () => undefined,
    () => undefined
  );
  return run;
}

export interface ElectionOutcomeResult {
  status: 'cerrada' | 'empate' | 'sin_resultado';
  winnerUid: string;
  winnerName: string;
  tiedCandidateUids: string[];
  resultSummary: string;
  boardPositions?: BoardElectionPosition[];
}

export interface BoardElectionOutcomeResult {
  status: 'cerrada' | 'empate' | 'sin_resultado';
  boardPositions: BoardElectionPosition[];
  winnerUid: string;
  winnerName: string;
  tiedCandidateUids: string[];
  resultSummary: string;
}

export function computeMajorityThreshold(totalVotes: number, majorityType: MajorityType): number {
  if (totalVotes <= 0) return 1;
  switch (majorityType) {
    case 'absoluta':
      return Math.floor(totalVotes / 2) + 1;
    case 'dos_tercios':
      return Math.ceil((totalVotes * 2) / 3);
    case 'unanimidad':
      return totalVotes;
    case 'simple':
    default:
      return 1;
  }
}

export function computeBoardElectionOutcomeServer(params: {
  boardPositions: BoardElectionPosition[];
  boardTallies: Record<string, Record<string, number>>;
  totalVotes: number;
  quorumRequired: number;
  majorityType: MajorityType;
}): BoardElectionOutcomeResult {
  const quorumReq = Math.max(1, Number(params.quorumRequired) || 1);
  const totalVotes = Math.max(0, Number(params.totalVotes) || 0);
  const majorityType = (params.majorityType || 'simple') as MajorityType;
  const positions = Array.isArray(params.boardPositions) ? params.boardPositions : [];

  if (totalVotes < quorumReq) {
    const emptyPositions: BoardElectionPosition[] = positions.map((pos) => ({
      ...pos,
      winnerUid: '',
      winnerName: '',
      tiedCandidateUids: [],
      status: 'sin_resultado',
      resultSummary: `Quórum insuficiente (${totalVotes}/${quorumReq})`,
    }));
    return {
      status: 'sin_resultado',
      boardPositions: emptyPositions,
      winnerUid: '',
      winnerName: '',
      tiedCandidateUids: [],
      resultSummary: `Sin resultado: quórum insuficiente (${totalVotes}/${quorumReq} tarjetones).`,
    };
  }

  const evaluatedPositions: BoardElectionPosition[] = positions.map((pos) => {
    const candidates = Array.isArray(pos.candidates) ? pos.candidates : [];
    if (candidates.length === 0) {
      return {
        ...pos,
        winnerUid: '',
        winnerName: '',
        tiedCandidateUids: [],
        status: 'sin_resultado',
        resultSummary: 'Sin candidaturas registradas',
      };
    }

    const roleTallies = params.boardTallies?.[pos.role] || {};
    const candidateScores = candidates.map((c) => ({
      uid: c.uid,
      fullName: c.fullName,
      count: Number(roleTallies[c.fullName] || 0),
    }));
    const blankCount = Number(roleTallies[BLANK_VOTE_OPTION] || 0);
    const maxCandCount = Math.max(0, ...candidateScores.map((c) => c.count));

    if (maxCandCount === 0 && blankCount === 0) {
      return {
        ...pos,
        winnerUid: '',
        winnerName: '',
        tiedCandidateUids: [],
        status: 'sin_resultado',
        resultSummary: 'Sin votos válidos',
      };
    }

    if (blankCount > maxCandCount) {
      return {
        ...pos,
        winnerUid: '',
        winnerName: '',
        tiedCandidateUids: [],
        status: 'sin_resultado',
        resultSummary: `Ganó ${BLANK_VOTE_OPTION} (${blankCount}/${totalVotes})`,
      };
    }

    const topCandidates = candidateScores.filter((c) => c.count === maxCandCount);
    if (blankCount === maxCandCount) {
      return {
        ...pos,
        winnerUid: '',
        winnerName: '',
        tiedCandidateUids: [],
        status: 'sin_resultado',
        resultSummary: `Empate con ${BLANK_VOTE_OPTION} (${blankCount} votos)`,
      };
    }

    if (topCandidates.length > 1) {
      const names = topCandidates.map((c) => c.fullName).join(', ');
      return {
        ...pos,
        winnerUid: '',
        winnerName: '',
        tiedCandidateUids: topCandidates.map((c) => c.uid),
        status: 'empate',
        resultSummary: `Empate entre ${names} (${maxCandCount} votos c/u)`,
      };
    }

    const leader = topCandidates[0];
    const needed = computeMajorityThreshold(totalVotes, majorityType);
    const meetsMajority = majorityType === 'simple' ? true : leader.count >= needed;

    if (!meetsMajority) {
      return {
        ...pos,
        winnerUid: '',
        winnerName: '',
        tiedCandidateUids: [],
        status: 'sin_resultado',
        resultSummary: `${leader.fullName} obtuvo ${leader.count}/${totalVotes} (requería ${needed})`,
      };
    }

    return {
      ...pos,
      winnerUid: leader.uid,
      winnerName: leader.fullName,
      tiedCandidateUids: [],
      status: 'cerrada',
      resultSummary: `Electo(a): ${leader.fullName} (${leader.count}/${totalVotes})`,
    };
  });

  const hasTie = evaluatedPositions.some((p) => p.status === 'empate');
  const hasWinner = evaluatedPositions.some((p) => p.status === 'cerrada' && Boolean(p.winnerUid));
  const overallStatus: 'cerrada' | 'empate' | 'sin_resultado' = hasTie
    ? 'empate'
    : hasWinner
      ? 'cerrada'
      : 'sin_resultado';

  const summaryParts = evaluatedPositions.map((p) =>
    p.winnerName
      ? `${p.role}: ${p.winnerName}`
      : p.status === 'empate'
        ? `${p.role}: Empate`
        : `${p.role}: Sin resultado`
  );

  const winnersOnly = evaluatedPositions
    .filter((p) => p.winnerName)
    .map((p) => `${p.role}: ${p.winnerName}`);

  return {
    status: overallStatus,
    boardPositions: evaluatedPositions,
    winnerUid: evaluatedPositions.find((p) => p.winnerUid)?.winnerUid || '',
    winnerName: winnersOnly.join(' · '),
    tiedCandidateUids: Array.from(
      new Set(evaluatedPositions.flatMap((p) => p.tiedCandidateUids || []))
    ),
    resultSummary:
      summaryParts.length > 0
        ? summaryParts.join(' · ')
        : 'Sin cargos configurados en el tarjetón.',
  };
}

/**
 * Calcula autoritativamente en el servidor el resultado de una votación
 * (soporta votaciones generales, elecciones de cargo y elección única de Mesa Directiva
 * con Voto en blanco, empates, quórum y reglas de mayoría).
 */
export function computeVoteOutcomeServer(
  voteRow: typeof votes.$inferSelect
): ElectionOutcomeResult {
  const voterUids = Array.isArray(voteRow.voterUids) ? voteRow.voterUids : [];
  const totalVotes = voterUids.length;
  const quorumReq = Math.max(1, Number(voteRow.quorumRequired) || 1);
  const tallies = (voteRow.tallies || {}) as Record<string, number>;
  const majorityType = (voteRow.majorityType || 'simple') as MajorityType;
  const options = Array.isArray(voteRow.options) ? voteRow.options : [];

  if (voteRow.kind === 'eleccion_mesa_directiva') {
    const boardOutcome = computeBoardElectionOutcomeServer({
      boardPositions: Array.isArray(voteRow.boardPositions)
        ? (voteRow.boardPositions as BoardElectionPosition[])
        : [],
      boardTallies: (voteRow.boardTallies || {}) as Record<string, Record<string, number>>,
      totalVotes,
      quorumRequired: quorumReq,
      majorityType,
    });
    return {
      status: boardOutcome.status,
      winnerUid: boardOutcome.winnerUid,
      winnerName: boardOutcome.winnerName,
      tiedCandidateUids: boardOutcome.tiedCandidateUids,
      resultSummary: boardOutcome.resultSummary,
      boardPositions: boardOutcome.boardPositions,
    };
  }

  if (voteRow.kind !== 'eleccion_cargo') {
    if (totalVotes < quorumReq) {
      return {
        status: 'cerrada',
        winnerUid: '',
        winnerName: '',
        tiedCandidateUids: [],
        resultSummary: `Sin quórum (${totalVotes}/${quorumReq})`,
      };
    }
    const sorted = options
      .map((o) => ({ o, c: tallies[o] || 0 }))
      .sort((a, b) => b.c - a.c);
    const winner = sorted[0];
    const tie = sorted.length > 1 && sorted[0].c === sorted[1].c;
    const needed = computeMajorityThreshold(totalVotes, majorityType);
    const approved =
      Boolean(winner) &&
      !tie &&
      (majorityType === 'simple' ? winner.c > (sorted[1]?.c || 0) : winner.c >= needed);

    return {
      status: 'cerrada',
      winnerUid: '',
      winnerName: '',
      tiedCandidateUids: [],
      resultSummary: tie
        ? `Empate (${winner?.c || 0} votos)`
        : approved
          ? `Aprobada: "${winner.o}" (${winner.c}/${totalVotes})`
          : `No alcanzó mayoría requerida (${winner?.c || 0}/${totalVotes})`,
    };
  }

  // Elección de cargo
  if (totalVotes < quorumReq) {
    return {
      status: 'sin_resultado',
      winnerUid: '',
      winnerName: '',
      tiedCandidateUids: [],
      resultSummary: `Sin resultado: quórum insuficiente (${totalVotes}/${quorumReq} votos).`,
    };
  }

  const candidates = Array.isArray(voteRow.candidates)
    ? (voteRow.candidates as VoteCandidate[])
    : [];

  if (candidates.length === 0) {
    return {
      status: 'sin_resultado',
      winnerUid: '',
      winnerName: '',
      tiedCandidateUids: [],
      resultSummary: 'Sin resultado: no hay candidaturas registradas.',
    };
  }

  const candidateScores = candidates.map((c) => ({
    uid: c.uid,
    fullName: c.fullName,
    count: Number(tallies[c.fullName] || 0),
  }));

  const blankCount = Number(tallies[BLANK_VOTE_OPTION] || 0);
  const maxCandCount = Math.max(0, ...candidateScores.map((c) => c.count));

  if (maxCandCount === 0 && blankCount === 0) {
    return {
      status: 'sin_resultado',
      winnerUid: '',
      winnerName: '',
      tiedCandidateUids: [],
      resultSummary: 'Sin resultado: no se registraron votos válidos.',
    };
  }

  // Regla: si "Voto en blanco" gana o iguala a la candidatura más votada, no hay elección
  if (blankCount > maxCandCount) {
    return {
      status: 'sin_resultado',
      winnerUid: '',
      winnerName: '',
      tiedCandidateUids: [],
      resultSummary: `Sin resultado: ganó el ${BLANK_VOTE_OPTION} (${blankCount}/${totalVotes} votos). Debe repetirse la elección.`,
    };
  }

  const topCandidates = candidateScores.filter((c) => c.count === maxCandCount);

  if (blankCount === maxCandCount) {
    return {
      status: 'sin_resultado',
      winnerUid: '',
      winnerName: '',
      tiedCandidateUids: [],
      resultSummary: `Sin resultado: empate entre ${BLANK_VOTE_OPTION} y candidatura(s) con ${blankCount} votos.`,
    };
  }

  if (topCandidates.length > 1) {
    const names = topCandidates.map((c) => c.fullName).join(', ');
    return {
      status: 'empate',
      winnerUid: '',
      winnerName: '',
      tiedCandidateUids: topCandidates.map((c) => c.uid),
      resultSummary: `Empate entre ${names} (${maxCandCount} votos cada uno). Convoca desempate de segunda vuelta.`,
    };
  }

  const leader = topCandidates[0];
  const needed = computeMajorityThreshold(totalVotes, majorityType);
  const meetsMajority =
    majorityType === 'simple' ? true : leader.count >= needed;

  if (!meetsMajority) {
    return {
      status: 'sin_resultado',
      winnerUid: '',
      winnerName: '',
      tiedCandidateUids: [],
      resultSummary: `Sin resultado: ${leader.fullName} obtuvo ${leader.count}/${totalVotes} votos y no alcanzó la mayoría requerida (${needed}).`,
    };
  }

  return {
    status: 'cerrada',
    winnerUid: leader.uid,
    winnerName: leader.fullName,
    tiedCandidateUids: [],
    resultSummary: `Electo(a) para ${voteRow.targetRole}: ${leader.fullName} (${leader.count}/${totalVotes} votos). Relevo pendiente de fecha de entrega.`,
  };
}

/**
 * Asegura que los titulares actuales (Mesa Directiva, Consejero Departamental
 * y Coordinadores de Comisión) tengan un registro 'vigente' inicial en role_terms
 * si aún no existía uno, permitiendo relevos ordenados e historial completo.
 */
export async function bootstrapInitialRoleTermsIfEmpty(): Promise<void> {
  try {
    const [activeTerms, activeUsers, pubRows, commRows] = await Promise.all([
      db.select().from(roleTerms).where(eq(roleTerms.status, 'vigente')),
      db.select().from(users).where(eq(users.active, true)),
      db.select().from(publicCouncilors),
      db.select().from(commissions),
    ]);

    const nameByUid = new Map(pubRows.map((p) => [p.uid, p.fullName]));
    const activeByUid = new Map(activeUsers.map((u) => [u.uid, u]));
    const nowIso = new Date().toISOString();

    const uniqueBoardRoles: RoleLabel[] = [
      'Presidente',
      'Vicepresidente',
      'Secretario',
      'Consejero Departamental',
    ];

    for (const r of uniqueBoardRoles) {
      const hasVigente = activeTerms.some(
        (t) => t.roleLabel === r && (t.commissionId || '') === ''
      );
      if (hasVigente) continue;

      const holder = activeUsers.find((u) => u.roleLabel === r);
      if (holder) {
        const startIso = holder.createdAt
          ? new Date(holder.createdAt).toISOString()
          : nowIso;
        await db
          .insert(roleTerms)
          .values({
            id: newId('term'),
            councilorUid: holder.uid,
            councilorName: nameByUid.get(holder.uid) || holder.email.split('@')[0],
            roleLabel: r,
            commissionId: '',
            status: 'vigente',
            startDate: startIso,
            endDate: '',
            electedByVoteId: '',
            previousTermId: '',
            handoverNotes: 'Periodo inicial reconocido en el sistema',
            createdByUid: 'system',
          })
          .onConflictDoNothing();
      } else if (r === 'Presidente') {
        const holderPub = pubRows.find((p) => p.active && p.roleLabel === 'Presidente');
        if (holderPub) {
          await db
            .insert(roleTerms)
            .values({
              id:
                holderPub.uid === INITIAL_PRESIDENT_BOOTSTRAP_UID
                  ? 'term_presidente_bootstrap'
                  : newId('term'),
              councilorUid: holderPub.uid,
              councilorName: holderPub.fullName,
              roleLabel: 'Presidente',
              commissionId: '',
              status: 'vigente',
              startDate: nowIso,
              endDate: '',
              electedByVoteId: '',
              previousTermId: '',
              handoverNotes: 'Presidencia actual registrada en el sistema',
              createdByUid: 'system',
            })
            .onConflictDoNothing();
        }
      }
    }

    for (const c of commRows) {
      if (!c.coordinatorUid) continue;
      const coordUser = activeByUid.get(c.coordinatorUid);
      if (!coordUser) continue;

      const hasVigente = activeTerms.some(
        (t) => t.roleLabel === 'Coordinador de Comisión' && t.commissionId === c.id
      );
      if (hasVigente) continue;

      await db
        .insert(roleTerms)
        .values({
          id: newId('term'),
          councilorUid: coordUser.uid,
          councilorName:
            nameByUid.get(coordUser.uid) || c.coordinatorName || coordUser.email.split('@')[0],
          roleLabel: 'Coordinador de Comisión',
          commissionId: c.id,
          status: 'vigente',
          startDate: coordUser.createdAt
            ? new Date(coordUser.createdAt).toISOString()
            : nowIso,
          endDate: '',
          electedByVoteId: '',
          previousTermId: '',
          handoverNotes: `Coordinación inicial de ${c.name}`,
          createdByUid: 'system',
        })
        .onConflictDoNothing();
    }
  } catch (err) {
    console.error('Bootstrap initial role terms error:', err);
  }
}

async function getLeaderUids(txOrDb: typeof db): Promise<string[]> {
  const leaders = await txOrDb
    .select({ uid: users.uid, roleLabel: users.roleLabel })
    .from(users)
    .where(
      and(
        eq(users.active, true),
        inArray(users.roleLabel, ['Presidente', 'Vicepresidente', 'Secretario'])
      )
    );
  return leaders.map((l) => l.uid);
}

/**
 * Registra el/los periodo(s) 'programado' al cerrarse una votación de elección con ganador
 * (sin otorgar permisos todavía). Soporta elección individual y tarjetón único de Mesa Directiva.
 */
export async function handleElectionClosure(
  voteId: string,
  outcome: ElectionOutcomeResult,
  actorUid: string
): Promise<{ createdTermId: string | null; createdTermIds: string[] }> {
  await bootstrapInitialRoleTermsIfEmpty();

  const [voteRow] = await db.select().from(votes).where(eq(votes.id, voteId)).limit(1);
  if (!voteRow) {
    return { createdTermId: null, createdTermIds: [] };
  }

  const isBoardElection = voteRow.kind === 'eleccion_mesa_directiva';
  const boardWindow = isBoardElection
    ? computeBoardElectionTermWindow(
        new Date().toISOString(),
        process.env.BOARD_TERM_START_DATE
      )
    : null;

  if (boardWindow) {
    await db
      .update(votes)
      .set({
        termStartDate: boardWindow.startDateUtcIso,
        termEndDate: boardWindow.endDateUtcIso,
        updatedAt: new Date(),
      })
      .where(eq(votes.id, voteRow.id));
  }

  const createScheduledTermForRole = async (params: {
    targetRole: ElectiveRoleLabel;
    targetCommId: string;
    winnerUid: string;
    winnerName: string;
    predefinedStartDate?: string;
    predefinedEndDate?: string;
    outgoingCutoffDate?: string;
    autoActivateNote?: string;
  }): Promise<string | null> => {
    const {
      targetRole,
      targetCommId,
      winnerUid,
      predefinedStartDate = '',
      predefinedEndDate = '',
      outgoingCutoffDate = '',
      autoActivateNote = '',
    } = params;
    const existingForVote = await db
      .select()
      .from(roleTerms)
      .where(
        and(
          eq(roleTerms.electedByVoteId, voteRow.id),
          eq(roleTerms.roleLabel, targetRole)
        )
      );

    const activeOrScheduled = existingForVote.find((t) => t.status !== 'cancelado');
    if (activeOrScheduled) {
      return activeOrScheduled.id;
    }

    const [winnerPub] = await db
      .select({ fullName: publicCouncilors.fullName })
      .from(publicCouncilors)
      .where(eq(publicCouncilors.uid, winnerUid))
      .limit(1);

    const winnerName = winnerPub?.fullName || params.winnerName;

    let outgoingTerm: typeof roleTerms.$inferSelect | undefined;
    if (isUniqueRole(targetRole)) {
      const activeTerms = await db
        .select()
        .from(roleTerms)
        .where(
          and(
            eq(roleTerms.roleLabel, targetRole),
            eq(roleTerms.commissionId, targetCommId),
            eq(roleTerms.status, 'vigente')
          )
        )
        .orderBy(desc(roleTerms.createdAt));
      outgoingTerm = activeTerms[0];
    }

    const termId = newId('term');
    await db.insert(roleTerms).values({
      id: termId,
      councilorUid: winnerUid,
      councilorName: winnerName,
      roleLabel: targetRole,
      commissionId: targetCommId,
      status: 'programado',
      startDate: predefinedStartDate,
      endDate: predefinedEndDate,
      electedByVoteId: voteRow.id,
      previousTermId: outgoingTerm?.id || '',
      handoverNotes: autoActivateNote,
      createdByUid: actorUid || 'system',
    });

    if (outgoingTerm && outgoingCutoffDate && outgoingTerm.councilorUid !== winnerUid) {
      await db
        .update(roleTerms)
        .set({
          endDate: outgoingCutoffDate,
          updatedAt: new Date(),
        })
        .where(and(eq(roleTerms.id, outgoingTerm.id), eq(roleTerms.status, 'vigente')));
    }

    const commLabel = targetCommId ? ` (${targetCommId})` : '';
    const notifyTargets = new Set<string>();
    notifyTargets.add(winnerUid);
    if (outgoingTerm?.councilorUid) notifyTargets.add(outgoingTerm.councilorUid);
    const leaderUids = await getLeaderUids(db);
    for (const lUid of leaderUids) notifyTargets.add(lUid);

    const startFmt = predefinedStartDate ? formatBogotaDate(predefinedStartDate) : '';
    const endFmt = predefinedEndDate ? formatBogotaDate(predefinedEndDate) : '';

    for (const targetUid of notifyTargets) {
      const isWinner = targetUid === winnerUid;
      const isOutgoing = outgoingTerm?.councilorUid === targetUid;
      await createPortalNotification({
        userUid: targetUid,
        type: isOutgoing ? 'relevo_pendiente' : 'eleccion_resultado',
        title: isWinner
          ? `¡Fuiste electo(a) como ${targetRole}!`
          : isOutgoing
            ? predefinedStartDate
              ? `Relevo automático programado: ${targetRole}${commLabel}`
              : `Relevo pendiente: ${targetRole}${commLabel}`
            : `Elección cerrada: ${winnerName} electo(a) como ${targetRole}`,
        message: predefinedStartDate
          ? isOutgoing
            ? `${winnerName} fue electo(a) para sucederle en ${targetRole}${commLabel}. El cambio automático de periodo iniciará el ${startFmt}.`
            : isWinner
              ? `Has sido electo(a) en "${voteRow.title}" para el periodo de 1 año (${startFmt} – ${endFmt}). Tus permisos se activarán automáticamente al iniciar el periodo.`
              : `${winnerName} resultó electo(a) en "${voteRow.title}" como ${targetRole} para el periodo ${startFmt} – ${endFmt}.`
          : isOutgoing
            ? `${winnerName} fue electo(a) para sucederle en ${targetRole}${commLabel}. Registra la fecha de entrega del cargo en "Usuarios y Mesa → Relevos y Periodos".`
            : isWinner
              ? `Has sido electo(a) en la votación "${voteRow.title}". Tus nuevos permisos se activarán automáticamente cuando se cumpla la fecha de entrega del cargo.`
              : `${winnerName} resultó electo(a) en "${voteRow.title}". El periodo quedó programado pendiente de fecha de entrega.`,
        linkModule: isOutgoing ? 'usuarios' : 'votaciones',
        relatedId: termId,
      });
    }

    return termId;
  };

  if (isBoardElection) {
    const positions =
      Array.isArray(outcome.boardPositions) && outcome.boardPositions.length > 0
        ? outcome.boardPositions
        : Array.isArray(voteRow.boardPositions)
          ? (voteRow.boardPositions as BoardElectionPosition[])
          : [];
    const createdTermIds: string[] = [];
    for (const pos of positions) {
      if (pos.status === 'cerrada' && pos.winnerUid && isElectiveRole(pos.role)) {
        const termId = await createScheduledTermForRole({
          targetRole: pos.role,
          targetCommId: '',
          winnerUid: pos.winnerUid,
          winnerName: pos.winnerName || pos.winnerUid,
          predefinedStartDate: boardWindow?.startDateUtcIso || '',
          predefinedEndDate: boardWindow?.endDateUtcIso || '',
          outgoingCutoffDate: boardWindow?.outgoingEndDateUtcIso || '',
          autoActivateNote: boardWindow
            ? `Periodo institucional de Mesa Directiva (1 año: ${boardWindow.periodLabel})`
            : '',
        });
        if (termId) createdTermIds.push(termId);
      }
    }

    if (boardWindow?.activateImmediately && createdTermIds.length > 0) {
      await processDueRoleTransitions();
    }

    return { createdTermId: createdTermIds[0] || null, createdTermIds };
  }

  if (outcome.status !== 'cerrada' || !outcome.winnerUid) {
    return { createdTermId: null, createdTermIds: [] };
  }

  if (voteRow.kind !== 'eleccion_cargo' || !isElectiveRole(voteRow.targetRole)) {
    return { createdTermId: null, createdTermIds: [] };
  }

  const targetRole = voteRow.targetRole as ElectiveRoleLabel;
  const targetCommId = requiresCommissionForRole(targetRole)
    ? voteRow.targetCommissionId || ''
    : '';

  const createdTermId = await createScheduledTermForRole({
    targetRole,
    targetCommId,
    winnerUid: outcome.winnerUid,
    winnerName: outcome.winnerName,
  });

  return {
    createdTermId,
    createdTermIds: createdTermId ? [createdTermId] : [],
  };
}

/**
 * Activa votaciones programadas cuya fecha de apertura (opensAt) ya llegó
 * y cierra automáticamente votaciones abiertas cuya fecha límite (closesAt) ya se cumplió.
 */
export async function closeExpiredVotes(): Promise<number> {
  const nowMs = Date.now();
  const scheduledVotes = await db.select().from(votes).where(eq(votes.status, 'programada'));
  for (const sv of scheduledVotes) {
    if (!sv.opensAt) continue;
    const openMs = Date.parse(sv.opensAt);
    if (!Number.isNaN(openMs) && openMs <= nowMs) {
      await db
        .update(votes)
        .set({ status: 'abierta', updatedAt: new Date() })
        .where(and(eq(votes.id, sv.id), eq(votes.status, 'programada')));
    }
  }

  const openVotes = await db.select().from(votes).where(eq(votes.status, 'abierta'));
  if (openVotes.length === 0) return 0;

  let closedCount = 0;

  for (const v of openVotes) {
    if (!v.closesAt) continue;
    const closeMs = Date.parse(v.closesAt);
    if (Number.isNaN(closeMs) || closeMs > nowMs) continue;

    const outcome = computeVoteOutcomeServer(v);
    const [updated] = await db
      .update(votes)
      .set({
        status: outcome.status,
        winnerUid: outcome.winnerUid,
        winnerName: outcome.winnerName,
        tiedCandidateUids: outcome.tiedCandidateUids,
        resultSummary: outcome.resultSummary,
        ...(outcome.boardPositions ? { boardPositions: outcome.boardPositions } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(votes.id, v.id), eq(votes.status, 'abierta')))
      .returning();

    if (!updated) continue;
    closedCount += 1;

    if (updated.kind === 'eleccion_cargo' || updated.kind === 'eleccion_mesa_directiva') {
      await handleElectionClosure(updated.id, outcome, 'system');
      if (outcome.status === 'empate' || outcome.status === 'sin_resultado') {
        const leaders = await getLeaderUids(db);
        for (const lUid of leaders) {
          await createPortalNotification({
            userUid: lUid,
            type: 'eleccion_resultado',
            title:
              outcome.status === 'empate'
                ? `Empate en elección: ${updated.title}`
                : `Elección sin resultado: ${updated.title}`,
            message: outcome.resultSummary,
            linkModule: 'votaciones',
            relatedId: updated.id,
          });
        }
      }
    }
  }

  return closedCount;
}

/**
 * Envía alerta si un periodo programado lleva más de 30 días sin fecha de entrega registrada.
 */
export async function syncOverdueHandoverAlerts(): Promise<void> {
  try {
    const scheduled = await db
      .select()
      .from(roleTerms)
      .where(eq(roleTerms.status, 'programado'));

    const thresholdMs = Date.now() - HANDOVER_DEADLINE_DAYS * 24 * 60 * 60 * 1000;
    const nowIso = new Date().toISOString();

    for (const term of scheduled) {
      if (term.startDate || term.overdueNotifiedAt) continue;
      const createdMs = new Date(term.createdAt).getTime();
      if (Number.isNaN(createdMs) || createdMs > thresholdMs) continue;

      await db
        .update(roleTerms)
        .set({ overdueNotifiedAt: nowIso, updatedAt: new Date() })
        .where(eq(roleTerms.id, term.id));

      const targets = new Set<string>(await getLeaderUids(db));
      if (term.previousTermId) {
        const [prev] = await db
          .select({ councilorUid: roleTerms.councilorUid })
          .from(roleTerms)
          .where(eq(roleTerms.id, term.previousTermId))
          .limit(1);
        if (prev?.councilorUid) targets.add(prev.councilorUid);
      }

      for (const targetUid of targets) {
        await createPortalNotification({
          userUid: targetUid,
          type: 'relevo_vencido',
          title: `Alerta (+${HANDOVER_DEADLINE_DAYS} días): Relevo sin fecha en ${term.roleLabel}`,
          message: `El relevo hacia ${term.councilorName} lleva más de ${HANDOVER_DEADLINE_DAYS} días sin fecha de entrega registrada.`,
          linkModule: 'usuarios',
          relatedId: term.id,
        });
      }
    }
  } catch (err) {
    console.error('Sync overdue handover alerts error:', err);
  }
}

/**
 * Procesa de forma atómica e idempotente todos los periodos 'programado'
 * cuya fecha de inicio ya se cumplió (startDate <= now).
 */
export async function processDueRoleTransitions(): Promise<number> {
  return withTransitionMutex(async () => {
    await bootstrapInitialRoleTermsIfEmpty();

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    const candidates = await db
      .select({ id: roleTerms.id, startDate: roleTerms.startDate })
      .from(roleTerms)
      .where(eq(roleTerms.status, 'programado'));

    const dueIds = candidates
      .filter((c) => c.startDate && !Number.isNaN(Date.parse(c.startDate)) && Date.parse(c.startDate) <= nowMs)
      .map((c) => c.id);

    if (dueIds.length === 0) return 0;

    interface BatchTransitionItem {
      termId: string;
      targetRole: ElectiveRoleLabel;
      targetCommId: string;
      incomingUid: string;
      incomingEmail: string;
      incomingName: string;
      incomingCommissionId: string;
      startDate: string;
      previousTermId: string;
      outgoingTerms: Array<{
        id: string;
        councilorUid: string;
        councilorName: string;
        endDate: string;
      }>;
      outgoingUids: string[];
    }

    const processedItems = await db.transaction(async (tx): Promise<BatchTransitionItem[]> => {
      const lockedScheduled = await tx.execute<{
        id: string;
        councilor_uid: string;
        councilor_name: string;
        role_label: string;
        commission_id: string;
        status: string;
        start_date: string;
        previous_term_id: string;
        elected_by_vote_id: string;
      }>(
        sql`SELECT id, councilor_uid, councilor_name, role_label, commission_id, status, start_date, previous_term_id, elected_by_vote_id
            FROM role_terms
            WHERE status = 'programado'
            FOR UPDATE`
      );

      const dueSet = new Set(dueIds);
      const dueRows = lockedScheduled.rows.filter((raw) => {
        if (!dueSet.has(raw.id) || raw.status !== 'programado' || !raw.start_date) return false;
        const startMs = Date.parse(raw.start_date);
        return !Number.isNaN(startMs) && startMs <= Date.now();
      });

      if (dueRows.length === 0) return [];

      const validItems: BatchTransitionItem[] = [];
      const allNonCommOutgoingUids = new Set<string>();
      const commOutgoingPairs: Array<{ uid: string; commId: string }> = [];

      for (const raw of dueRows) {
        const targetRole = raw.role_label as ElectiveRoleLabel;
        const targetCommId = requiresCommissionForRole(targetRole) ? raw.commission_id || '' : '';

        const [incomingUser] = await tx
          .select()
          .from(users)
          .where(eq(users.uid, raw.councilor_uid))
          .limit(1);

        const [incomingPub] = await tx
          .select()
          .from(publicCouncilors)
          .where(eq(publicCouncilors.uid, raw.councilor_uid))
          .limit(1);

        if (!incomingUser || !incomingUser.active) {
          await tx
            .update(roleTerms)
            .set({
              status: 'cancelado',
              cancelReason: 'El consejero electo no se encuentra activo al momento del relevo.',
              updatedAt: new Date(),
            })
            .where(eq(roleTerms.id, raw.id));
          continue;
        }

        const incomingName =
          incomingPub?.fullName || raw.councilor_name || incomingUser.email.split('@')[0];

        const vigenteTermsRes = await tx.execute<{
          id: string;
          councilor_uid: string;
          councilor_name: string;
          role_label: string;
          commission_id: string;
          end_date: string;
        }>(
          sql`SELECT id, councilor_uid, councilor_name, role_label, commission_id, end_date
              FROM role_terms
              WHERE status = 'vigente'
                AND role_label = ${targetRole}
                AND commission_id = ${targetCommId}
              FOR UPDATE`
        );

        const outgoingTerms = isUniqueRole(targetRole)
          ? vigenteTermsRes.rows
          : raw.previous_term_id
            ? vigenteTermsRes.rows.filter((r) => r.id === raw.previous_term_id)
            : [];

        const outgoingUids = Array.from(
          new Set(
            outgoingTerms
              .map((o) => o.councilor_uid)
              .filter((u) => u && u !== incomingUser.uid)
          )
        );

        if (isUniqueRole(targetRole) && targetRole !== 'Coordinador de Comisión') {
          const usersHoldingRole = await tx
            .select({ uid: users.uid })
            .from(users)
            .where(and(eq(users.roleLabel, targetRole), eq(users.active, true)));
          for (const uh of usersHoldingRole) {
            if (uh.uid !== incomingUser.uid && !outgoingUids.includes(uh.uid)) {
              outgoingUids.push(uh.uid);
            }
          }
        }

        for (const outUid of outgoingUids) {
          if (targetRole === 'Coordinador de Comisión') {
            commOutgoingPairs.push({ uid: outUid, commId: targetCommId });
          } else {
            allNonCommOutgoingUids.add(outUid);
          }
        }

        validItems.push({
          termId: raw.id,
          targetRole,
          targetCommId,
          incomingUid: incomingUser.uid,
          incomingEmail: incomingUser.email,
          incomingName,
          incomingCommissionId: incomingUser.commissionId,
          startDate: raw.start_date,
          previousTermId: raw.previous_term_id,
          outgoingTerms: outgoingTerms.map((o) => ({
            id: o.id,
            councilorUid: o.councilor_uid,
            councilorName: o.councilor_name,
            endDate: o.end_date || '',
          })),
          outgoingUids,
        });
      }

      if (validItems.length === 0) return [];

      // 1. Cerrar todos los periodos salientes de este lote antes de evaluar roles remanentes
      for (const item of validItems) {
        for (const outTerm of item.outgoingTerms) {
          await tx
            .update(roleTerms)
            .set({
              status: 'finalizado',
              endDate: outTerm.endDate || item.startDate || nowIso,
              updatedAt: new Date(),
            })
            .where(eq(roleTerms.id, outTerm.id));
        }
      }

      // 2. Activar todos los periodos entrantes como 'vigente' y promover a cada ganador
      const incomingNonCommRoleMap = new Map<string, ElectiveRoleLabel>();
      for (const item of validItems) {
        if (item.targetRole === 'Coordinador de Comisión') {
          const [commRow] = await tx
            .select()
            .from(commissions)
            .where(eq(commissions.id, item.targetCommId))
            .limit(1);

          if (commRow) {
            await tx
              .update(commissions)
              .set({
                coordinatorUid: item.incomingUid,
                coordinatorName: item.incomingName,
                updatedAt: new Date(),
              })
              .where(eq(commissions.id, item.targetCommId));

            if (item.incomingCommissionId !== item.targetCommId) {
              await tx
                .update(users)
                .set({ commissionId: item.targetCommId, updatedAt: new Date() })
                .where(eq(users.uid, item.incomingUid));
              await tx
                .update(allowedAccounts)
                .set({ commissionId: item.targetCommId, updatedAt: new Date() })
                .where(eq(allowedAccounts.email, item.incomingEmail));
              await tx
                .update(publicCouncilors)
                .set({
                  commissionId: item.targetCommId,
                  commissionName: commRow.name,
                  updatedAt: new Date(),
                })
                .where(eq(publicCouncilors.uid, item.incomingUid));
            }
          }
        } else {
          const nextInRole = item.targetRole as RoleLabel;
          const nextInTier = roleLabelToAccessTier(nextInRole);
          incomingNonCommRoleMap.set(item.incomingUid, item.targetRole);

          await tx
            .update(users)
            .set({
              roleLabel: nextInRole,
              accessTier: nextInTier,
              cargoDeclarado: nextInRole,
              updatedAt: new Date(),
            })
            .where(eq(users.uid, item.incomingUid));

          await tx
            .update(allowedAccounts)
            .set({
              roleLabel: nextInRole,
              accessTier: nextInTier,
              updatedAt: new Date(),
            })
            .where(eq(allowedAccounts.email, item.incomingEmail));

          await tx
            .update(publicCouncilors)
            .set({
              roleLabel: nextInRole,
              cargoDeclarado: nextInRole,
              displayOrder: roleDefaultDisplayOrder(nextInRole),
              updatedAt: new Date(),
            })
            .where(eq(publicCouncilors.uid, item.incomingUid));
        }

        await tx
          .update(roleTerms)
          .set({
            status: 'vigente',
            updatedAt: new Date(),
          })
          .where(eq(roleTerms.id, item.termId));
      }

      // 3. Revocar permisos temporales específicos de comisiones salientes (si no fueron reelegidos)
      for (const pair of commOutgoingPairs) {
        const reelectedSameComm = validItems.some(
          (i) =>
            i.targetRole === 'Coordinador de Comisión' &&
            i.targetCommId === pair.commId &&
            i.incomingUid === pair.uid
        );
        if (reelectedSameComm) continue;
        await tx
          .update(grantedPermissions)
          .set({
            active: false,
            revokedAt: nowIso,
            revokedByUid: 'system',
            revokedByName: 'Relevo Automático CMJ',
            revocationReason: `Finalización de período como Coordinador de ${pair.commId}`,
          })
          .where(
            and(
              eq(grantedPermissions.userUid, pair.uid),
              eq(grantedPermissions.active, true),
              eq(grantedPermissions.targetCommissionId, pair.commId)
            )
          );
      }

      // 4. Evaluar salientes de Mesa / Departamental solo después de aplicar todas las promociones del lote
      for (const outUid of allNonCommOutgoingUids) {
        // Si el consejero saliente asumió otro cargo de Mesa/Departamental en este mismo lote, NO degradar ni revocar
        if (incomingNonCommRoleMap.has(outUid)) {
          continue;
        }

        const [outUser] = await tx
          .select()
          .from(users)
          .where(eq(users.uid, outUid))
          .limit(1);

        if (!outUser) {
          await tx
            .update(publicCouncilors)
            .set({
              roleLabel: 'Consejero',
              cargoDeclarado: 'Consejero',
              displayOrder: roleDefaultDisplayOrder('Consejero'),
              updatedAt: new Date(),
            })
            .where(eq(publicCouncilors.uid, outUid));
          continue;
        }

        // Revisar si conserva otro cargo institucional vigente (ej. Consejero Departamental)
        const remainingActiveTerms = await tx
          .select()
          .from(roleTerms)
          .where(and(eq(roleTerms.councilorUid, outUid), eq(roleTerms.status, 'vigente')));

        const preservedRole = remainingActiveTerms.find(
          (t) => t.roleLabel !== 'Coordinador de Comisión' && t.roleLabel !== 'Consejero'
        )?.roleLabel as RoleLabel | undefined;

        const nextOutRole: RoleLabel = preservedRole || 'Consejero';
        const nextOutTier = roleLabelToAccessTier(nextOutRole);

        // Guardia de seguridad: nunca dejar al portal sin Presidente activo
        let safeToUpdate = true;
        if (outUser.roleLabel === 'Presidente' && nextOutRole !== 'Presidente') {
          const activePresidents = await tx
            .select({ uid: users.uid })
            .from(users)
            .where(and(eq(users.roleLabel, 'Presidente'), eq(users.active, true)));
          if (activePresidents.filter((p) => p.uid !== outUid).length === 0) {
            safeToUpdate = false;
          }
        }

        if (safeToUpdate) {
          await tx
            .update(users)
            .set({
              roleLabel: nextOutRole,
              accessTier: nextOutTier,
              cargoDeclarado: nextOutRole,
              updatedAt: new Date(),
            })
            .where(eq(users.uid, outUid));

          await tx
            .update(allowedAccounts)
            .set({
              roleLabel: nextOutRole,
              accessTier: nextOutTier,
              updatedAt: new Date(),
            })
            .where(eq(allowedAccounts.email, outUser.email));

          await tx
            .update(publicCouncilors)
            .set({
              roleLabel: nextOutRole,
              cargoDeclarado: nextOutRole,
              displayOrder: roleDefaultDisplayOrder(nextOutRole),
              updatedAt: new Date(),
            })
            .where(eq(publicCouncilors.uid, outUid));

          if (!preservedRole) {
            await tx
              .update(grantedPermissions)
              .set({
                active: false,
                revokedAt: nowIso,
                revokedByUid: 'system',
                revokedByName: 'Relevo Automático CMJ',
                revocationReason: 'Cierre de periodo en Mesa Directiva',
              })
              .where(
                and(
                  eq(grantedPermissions.userUid, outUid),
                  eq(grantedPermissions.active, true)
                )
              );
          }
        }
      }

      // 5. Registrar auditoría institucional por cada relevo ejecutado
      for (const item of validItems) {
        await tx.insert(auditLogs).values({
          id: newId('audit'),
          actorUid: 'system',
          actorName: 'Sistema de Relevos CMJ',
          actorRoleLabel: 'Presidente',
          action: `Ejecutó relevo automático en ${item.targetRole}${item.targetCommId ? ` (${item.targetCommId})` : ''}`,
          module: 'Usuarios y Mesa',
          targetTitle: `${item.incomingName}${item.outgoingUids.length ? ` (relevo de ${item.outgoingTerms.map((o) => o.councilorName).join(', ')})` : ''}`.slice(0, 180),
        });
      }

      return validItems;
    });

    if (processedItems.length === 0) return 0;

    const allIncomingUids = new Set(processedItems.map((i) => i.incomingUid));
    const chatSyncUids = new Set<string>();
    for (const item of processedItems) {
      chatSyncUids.add(item.incomingUid);
      for (const outUid of item.outgoingUids) chatSyncUids.add(outUid);
      if (item.targetCommId) {
        await syncCommissionChatRoom(item.targetCommId);
      }
    }
    for (const uid of chatSyncUids) {
      await syncUserChatMemberships(uid);
    }

    const leaderUids = await getLeaderUids(db);
    for (const item of processedItems) {
      const notifyUids = new Set<string>([
        item.incomingUid,
        ...item.outgoingUids,
        ...leaderUids,
      ]);

      for (const targetUid of notifyUids) {
        const isIncoming = targetUid === item.incomingUid;
        const isOutgoing = item.outgoingUids.includes(targetUid) && !allIncomingUids.has(targetUid);
        await createPortalNotification({
          userUid: targetUid,
          type: 'relevo_activado',
          title: isIncoming
            ? `¡Has asumido el cargo de ${item.targetRole}!`
            : isOutgoing
              ? `Cierre de periodo completado: ${item.targetRole}`
              : `Relevo activado: ${item.incomingName} asume ${item.targetRole}`,
          message: isIncoming
            ? `A partir de ${formatBogotaDateTime(item.startDate)} entraron en vigencia tus funciones y permisos de ${item.targetRole}.`
            : isOutgoing
              ? `Se completó tu entrega de cargo en ${item.targetRole} el ${formatBogotaDateTime(item.startDate)}. Gracias por tu gestión.`
              : `El relevo programado se aplicó automáticamente: ${item.incomingName} es ahora ${item.targetRole}.`,
          linkModule: 'usuarios',
          relatedId: item.termId,
        });
      }
    }

    return processedItems.length;
  });
}

let lastFastSyncMs = 0;

/**
 * Sincronización rápida segura para invocar en /api/auth/me, /api/auth/refresh y /api/private/state
 * sin penalizar lecturas repetidas en el mismo segundo, además del cron cada 60s.
 */
export async function syncElectionsAndTransitionsIfNeeded(force = false): Promise<void> {
  const now = Date.now();
  if (!force && now - lastFastSyncMs < 8000) return;
  lastFastSyncMs = now;
  try {
    await closeExpiredVotes();
    await processDueRoleTransitions();
    await syncOverdueHandoverAlerts();
  } catch (err) {
    console.error('Sync elections and transitions error:', err);
  }
}

export async function runRoleTransitionJobOnce(): Promise<{
  closedVotes: number;
  activatedTransitions: number;
}> {
  const closedVotes = await closeExpiredVotes();
  const activatedTransitions = await processDueRoleTransitions();
  await syncOverdueHandoverAlerts();
  return { closedVotes, activatedTransitions };
}

export function validateHandoverExitDate(
  rawExitDate: string,
  voteDateIso?: string
): { ok: true; exitDateIso: string } | { ok: false; error: string } {
  const parsed = new Date(rawExitDate);
  if (!rawExitDate || Number.isNaN(parsed.getTime())) {
    return { ok: false, error: 'Ingresa una fecha y hora de entrega válida.' };
  }

  const exitIso = parsed.toISOString();
  const exitMs = parsed.getTime();
  const startOfTodayMs = Date.parse(getStartOfTodayBogotaIso());

  if (exitMs < startOfTodayMs) {
    return {
      ok: false,
      error: 'La fecha de entrega no puede ser anterior al día de hoy (hora Colombia).',
    };
  }

  if (voteDateIso) {
    const voteMs = Date.parse(voteDateIso);
    // Tolerancia de 65s para entradas datetime-local con precisión de minutos en el instante de cierre
    if (!Number.isNaN(voteMs) && exitMs < voteMs - 65_000) {
      return {
        ok: false,
        error: 'La fecha de entrega no puede ser anterior a la fecha de la votación.',
      };
    }
  }

  return { ok: true, exitDateIso: exitIso };
}
