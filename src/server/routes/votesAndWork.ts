import crypto from 'node:crypto';
import type express from 'express';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  attendanceRecords,
  certificates,
  commissions,
  commitments,
  ideasInbox,
  publicCouncilors,
  roleTerms,
  sessionAgendaProposals,
  sessions,
  users,
  voteReceipts,
  votes,
  workPlans,
} from '../../db/schema.ts';
import { computeCouncilorAttendanceStats } from '../../lib/attendanceUtils.ts';
import {
  BLANK_VOTE_OPTION,
  computeBoardElectionTermWindow,
  isElectiveRole,
  requiresCommissionForRole,
} from '../../lib/roleTerms.ts';
import {
  type AuthedRequest,
  createPortalNotification,
  isSafeUrl,
  logServerAudit,
  newId,
  requireAuth,
  requireLeader,
  requirePermission,
  sendPermissionDenied,
  userHasPermission,
} from '../helpers.ts';
import { isLeadershipTier } from '../security.ts';
import {
  closeExpiredVotes,
  computeVoteOutcomeServer,
  handleElectionClosure,
} from '../services/roleTransitions.ts';
import {
  type AttendanceStatus,
  BOARD_ELECTION_ROLES,
  type BoardElectionPosition,
  type BoardPositionRole,
  type CertificateEligibilityItem,
  type CertificateMetrics,
  type CertificateType,
  type IdeaComment,
  type IdeaStatus,
  type PortalAttachment,
  type RoleLabel,
  type VoteAttachment,
  type VoteAuditEntry,
  type VoteCandidate,
  type VoteKind,
  type VotePublicVisibility,
  type VoteScope,
  type WorkPlanComment,
  type WorkPlanPriority,
  type WorkPlanSubtask,
} from '../../types/cmj.ts';

function computeVoteResultSummary(v: {
  options: string[];
  tallies: Record<string, number>;
  voterUids: string[];
  quorumRequired: number;
  majorityType: string;
}): string {
  const total = v.voterUids.length;
  if (total < (v.quorumRequired || 1)) {
    return `Sin quórum (${total}/${v.quorumRequired || 1})`;
  }
  const entries = v.options.map((opt) => ({ opt, count: v.tallies?.[opt] || 0 }));
  entries.sort((a, b) => b.count - a.count);
  const leader = entries[0];
  const runnerUp = entries[1];
  if (!leader || leader.count === 0) return 'Sin votos emitidos';

  const maj = v.majorityType || 'simple';
  if (maj === 'unanimidad') {
    return leader.count === total ? `Aprobada por unanimidad (${leader.opt})` : `Rechazada · sin unanimidad`;
  }
  if (maj === 'dos_tercios') {
    const needed = Math.ceil((total * 2) / 3);
    return leader.count >= needed
      ? `Aprobada por 2/3 (${leader.opt}: ${leader.count}/${total})`
      : `No alcanza 2/3 (${leader.count}/${needed} requeridos)`;
  }
  if (maj === 'absoluta') {
    const needed = Math.floor(total / 2) + 1;
    return leader.count >= needed
      ? `Aprobada por mayoría absoluta (${leader.opt}: ${leader.count}/${total})`
      : `Empate o sin mayoría absoluta (${leader.count}/${needed})`;
  }
  if (runnerUp && leader.count === runnerUp.count) {
    return `Empate (${leader.opt} vs ${runnerUp.opt}: ${leader.count} votos)`;
  }
  return `Aprobada (${leader.opt}: ${leader.count}/${total})`;
}

function sanitizeCandidateProposal(raw: unknown): string {
  return String(raw || '')
    .replace(/[\u0000-\u001F\u007F<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 240);
}

async function resolveActiveCandidates(
  rawCandidates: unknown[],
  proposalMapOverride?: Map<string, string>
): Promise<VoteCandidate[]> {
  const proposalByUid = new Map<string, string>(proposalMapOverride || []);
  const orderedUids: string[] = [];

  for (const item of rawCandidates) {
    if (typeof item === 'string') {
      const uid = item.trim();
      if (uid && !orderedUids.includes(uid)) orderedUids.push(uid);
    } else if (item && typeof item === 'object') {
      const obj = item as { uid?: unknown; proposal?: unknown };
      const uid = String(obj.uid || '').trim();
      if (!uid) continue;
      if (!orderedUids.includes(uid)) orderedUids.push(uid);
      const cleanProp = sanitizeCandidateProposal(obj.proposal);
      if (cleanProp) proposalByUid.set(uid, cleanProp);
    }
  }

  const uniqueUids = orderedUids.slice(0, 20);
  if (uniqueUids.length === 0) return [];

  const [activeUsers, pubRows, commRows] = await Promise.all([
    db
      .select({
        uid: users.uid,
        email: users.email,
        active: users.active,
        roleLabel: users.roleLabel,
        commissionId: users.commissionId,
      })
      .from(users)
      .where(and(inArray(users.uid, uniqueUids), eq(users.active, true))),
    db
      .select({
        uid: publicCouncilors.uid,
        fullName: publicCouncilors.fullName,
        active: publicCouncilors.active,
        commissionName: publicCouncilors.commissionName,
      })
      .from(publicCouncilors)
      .where(inArray(publicCouncilors.uid, uniqueUids)),
    db.select({ id: commissions.id, name: commissions.name }).from(commissions),
  ]);

  const userMap = new Map(activeUsers.map((u) => [u.uid, u]));
  const pubMap = new Map(pubRows.map((p) => [p.uid, p]));
  const commNameMap = new Map(commRows.map((c) => [c.id, c.name]));

  const baseCandidates: Array<{
    uid: string;
    fullName: string;
    emailPrefix: string;
    proposal?: string;
    commissionName?: string;
  }> = [];

  for (const candUid of uniqueUids) {
    const u = userMap.get(candUid);
    if (!u || !u.active || u.roleLabel === 'Administrador técnico') continue;
    const pub = pubMap.get(candUid);
    if (pub && !pub.active) continue;
    const rawName = (pub?.fullName || u.email.split('@')[0] || candUid).trim();
    const proposal = proposalByUid.get(candUid);
    const commissionName = pub?.commissionName || commNameMap.get(u.commissionId) || undefined;
    baseCandidates.push({
      uid: candUid,
      fullName: rawName,
      emailPrefix: u.email.split('@')[0] || candUid.slice(-4),
      ...(proposal ? { proposal } : {}),
      ...(commissionName ? { commissionName } : {}),
    });
  }

  const nameCounts = new Map<string, number>();
  for (const c of baseCandidates) {
    nameCounts.set(c.fullName.toLowerCase(), (nameCounts.get(c.fullName.toLowerCase()) || 0) + 1);
  }

  return baseCandidates.map((c) => ({
    uid: c.uid,
    fullName:
      (nameCounts.get(c.fullName.toLowerCase()) || 0) > 1
        ? `${c.fullName} (${c.emailPrefix})`
        : c.fullName,
    ...(c.proposal ? { proposal: c.proposal } : {}),
    ...(c.commissionName ? { commissionName: c.commissionName } : {}),
  }));
}

export function registerVotesAndWorkRoutes(app: express.Express) {
  app.post('/api/votes', requireAuth, requirePermission('votaciones.crear'), async (req: AuthedRequest, res) => {
    try {
      const {
        title,
        description,
        kind,
        voteScope,
        targetRole,
        targetCommissionId,
        candidateUids,
        boardPositions: rawBoardPositions,
        allowSelfVote,
        allowMultiRoleCandidate,
        commissionId,
        sessionId,
        voteMode,
        majorityType,
        eligibleRoles,
        attachments,
        options,
        quorumRequired,
        opensAt,
        closesAt,
        deadline,
      } = req.body || {};

      const resolvedKind: VoteKind =
        kind === 'eleccion_mesa_directiva'
          ? 'eleccion_mesa_directiva'
          : kind === 'eleccion_cargo'
            ? 'eleccion_cargo'
            : 'general';
      const resolvedScope: VoteScope =
        resolvedKind === 'eleccion_mesa_directiva'
          ? 'mesa_directiva'
          : resolvedKind === 'eleccion_cargo'
            ? 'eleccion_cargo'
            : voteScope === 'comision'
              ? 'comision'
              : 'plenaria';
      const resolvedMode =
        voteMode === 'secreto' || voteMode === 'mano_alzada' ? voteMode : 'nominal';
      const resolvedMajority = ['simple', 'absoluta', 'dos_tercios', 'unanimidad'].includes(
        majorityType
      )
        ? String(majorityType)
        : 'simple';

      const validVotingRoles: RoleLabel[] = [
        'Presidente',
        'Vicepresidente',
        'Secretario',
        'Consejero Departamental',
        'Consejero',
      ];
      const resolvedEligibleRoles: RoleLabel[] = Array.isArray(eligibleRoles)
        ? eligibleRoles.filter((r): r is RoleLabel => validVotingRoles.includes(r))
        : [];
      const resolvedAttachments: VoteAttachment[] = Array.isArray(attachments)
        ? attachments
            .filter(
              (a: unknown): a is VoteAttachment =>
                Boolean(a && typeof a === 'object' && typeof (a as VoteAttachment).name === 'string' && typeof (a as VoteAttachment).url === 'string')
            )
            .slice(0, 6)
        : [];

      let cleanOpts: string[] = [];
      let resolvedTargetRole = '';
      let resolvedTargetCommissionId = '';
      let resolvedCandidates: VoteCandidate[] = [];
      let resolvedBoardPositions: BoardElectionPosition[] = [];
      const boardTallies: Record<string, Record<string, number>> = {};
      let resolvedAllowSelfVote = true;
      const resolvedAllowMultiRole = allowMultiRoleCandidate === true;

      if (resolvedKind === 'eleccion_mesa_directiva') {
        const inputPositions = Array.isArray(rawBoardPositions) ? rawBoardPositions : [];
        const seenCandidateUids = new Map<string, BoardPositionRole>();
        const unionCandidatesMap = new Map<string, VoteCandidate>();

        for (const role of BOARD_ELECTION_ROLES) {
          const entry = inputPositions.find(
            (p: unknown) => p && typeof p === 'object' && (p as { role?: string }).role === role
          ) as
            | {
                candidateUids?: unknown[];
                candidates?: Array<{ uid?: string; proposal?: string }>;
                proposals?: Record<string, string>;
              }
            | undefined;

          const proposalMap = new Map<string, string>();
          if (entry?.proposals && typeof entry.proposals === 'object') {
            for (const [uid, prop] of Object.entries(entry.proposals)) {
              const clean = sanitizeCandidateProposal(prop);
              if (clean) proposalMap.set(uid, clean);
            }
          }

          const rawItems = Array.isArray(entry?.candidates) && entry.candidates.length > 0
            ? entry.candidates
            : Array.isArray(entry?.candidateUids)
              ? entry.candidateUids
              : [];

          const roleCandidates = await resolveActiveCandidates(rawItems, proposalMap);
          if (roleCandidates.length < 1) {
            res.status(400).json({
              error: `Selecciona al menos un candidato activo para el cargo de ${role}.`,
            });
            return;
          }

          if (!resolvedAllowMultiRole) {
            for (const cand of roleCandidates) {
              const previousRole = seenCandidateUids.get(cand.uid);
              if (previousRole) {
                res.status(400).json({
                  error: `${cand.fullName} está postulado(a) en ${previousRole} y ${role}. Activa la opción de postulación múltiple si deseas permitirlo.`,
                });
                return;
              }
              seenCandidateUids.set(cand.uid, role);
            }
          }

          for (const cand of roleCandidates) {
            unionCandidatesMap.set(cand.uid, cand);
          }

          resolvedBoardPositions.push({
            role,
            candidates: roleCandidates,
          });
          boardTallies[role] = {};
          for (const cand of roleCandidates) {
            boardTallies[role][cand.fullName] = 0;
          }
          boardTallies[role][BLANK_VOTE_OPTION] = 0;
        }

        resolvedCandidates = Array.from(unionCandidatesMap.values());
        cleanOpts = ['Tarjetón Único Mesa Directiva'];
        resolvedAllowSelfVote = allowSelfVote === true;
      } else if (resolvedKind === 'eleccion_cargo') {
        if (!isElectiveRole(targetRole) || targetRole === 'Consejero') {
          res.status(400).json({
            error:
              'Selecciona un cargo electivo válido (Presidente, Vicepresidente, Secretario, Consejero Departamental o Coordinador de Comisión).',
          });
          return;
        }
        resolvedTargetRole = targetRole;

        if (requiresCommissionForRole(targetRole)) {
          const cleanTargetComm = typeof targetCommissionId === 'string' ? targetCommissionId.trim() : '';
          const [commRow] = cleanTargetComm
            ? await db
                .select({ id: commissions.id })
                .from(commissions)
                .where(eq(commissions.id, cleanTargetComm))
                .limit(1)
            : [];
          if (!commRow) {
            res.status(400).json({
              error: 'Para elegir Coordinador de Comisión debes seleccionar una comisión válida.',
            });
            return;
          }
          resolvedTargetCommissionId = commRow.id;
        }

        if (!Array.isArray(candidateUids) || candidateUids.length < 1) {
          res.status(400).json({
            error: 'Selecciona al menos un candidato activo para la elección del cargo.',
          });
          return;
        }

        resolvedCandidates = await resolveActiveCandidates(candidateUids);
        if (resolvedCandidates.length < 1) {
          res.status(400).json({
            error: 'Los candidatos seleccionados deben ser consejeros activos del CMJ.',
          });
          return;
        }

        cleanOpts = [...resolvedCandidates.map((c) => c.fullName), BLANK_VOTE_OPTION];
        resolvedAllowSelfVote = allowSelfVote === true;
      } else {
        cleanOpts = Array.isArray(options)
          ? options.map((o) => String(o).trim()).filter(Boolean).slice(0, 8)
          : [];
        if (cleanOpts.length < 2) {
          res.status(400).json({ error: 'Agrega título y al menos 2 opciones de votación.' });
          return;
        }
      }

      if (!title || !String(title).trim()) {
        res.status(400).json({ error: 'Ingresa un título para la votación.' });
        return;
      }

      const tallies: Record<string, number> = {};
      for (const opt of cleanOpts) tallies[opt] = 0;

      const cleanOpensAt = typeof opensAt === 'string' ? opensAt.slice(0, 40) : '';
      const cleanClosesAt = typeof closesAt === 'string' ? closesAt.slice(0, 40) : '';
      const opensMs = cleanOpensAt ? Date.parse(cleanOpensAt) : NaN;
      const initialStatus = !Number.isNaN(opensMs) && opensMs > Date.now() ? 'programada' : 'abierta';
      const nowIso = new Date().toISOString();
      const initialAudit: VoteAuditEntry[] = [
        {
          at: nowIso,
          actorUid: req.authUser!.uid,
          actorName: req.authUser!.fullName,
          action: initialStatus === 'programada' ? 'Votación programada' : 'Votación abierta',
          details: `Modalidad: ${resolvedMode} · Mayoría: ${resolvedMajority} · Alcance: ${resolvedScope}`,
        },
      ];

      const boardTermPreview =
        resolvedKind === 'eleccion_mesa_directiva'
          ? computeBoardElectionTermWindow(
              cleanClosesAt || nowIso,
              process.env.BOARD_TERM_START_DATE
            )
          : null;

      const id = newId('vote');
      await db.insert(votes).values({
        id,
        title: String(title).trim().slice(0, 180),
        description: String(
          description ||
            (resolvedKind === 'eleccion_mesa_directiva'
              ? 'Elección simultánea de Mesa Directiva (Presidente, Vicepresidente y Secretario) en tarjetón único.'
              : resolvedKind === 'eleccion_cargo'
                ? `Elección democrática interna para el cargo de ${resolvedTargetRole}`
                : 'Votación plenaria CMJ')
        )
          .trim()
          .slice(0, 1000),
        kind: resolvedKind,
        voteScope: resolvedScope,
        targetRole: resolvedTargetRole,
        targetCommissionId: resolvedTargetCommissionId,
        candidates: resolvedCandidates,
        boardPositions: resolvedBoardPositions,
        boardTallies,
        boardNominalBallots: {},
        allowSelfVote: resolvedAllowSelfVote,
        allowMultiRoleCandidate: resolvedAllowMultiRole,
        winnerUid: '',
        winnerName: '',
        tiedCandidateUids: [],
        parentVoteId: '',
        termStartDate: boardTermPreview?.startDateUtcIso || '',
        termEndDate: boardTermPreview?.endDateUtcIso || '',
        scrutinyCompletedAt: '',
        commissionId:
          resolvedTargetCommissionId ||
          (typeof commissionId === 'string' ? commissionId.trim().slice(0, 64) : ''),
        sessionId: typeof sessionId === 'string' ? sessionId.trim().slice(0, 64) : '',
        voteMode: resolvedMode,
        majorityType: resolvedMajority,
        eligibleRoles: resolvedEligibleRoles,
        attachments: resolvedAttachments,
        options: cleanOpts,
        tallies,
        nominalBallots: {},
        voterUids: [],
        quorumRequired: Math.max(1, Number(quorumRequired || 1)),
        opensAt: cleanOpensAt,
        closesAt: cleanClosesAt,
        status: initialStatus,
        resultSummary: '',
        deadline: String(deadline || cleanClosesAt || '').slice(0, 40),
        publicVisibility: 'oculto',
        publicPublishAt: '',
        publicPublishedAt: '',
        publicScheduledByUid: '',
        publicScheduledByName: '',
        auditHistory: initialAudit,
        createdByUid: req.authUser!.uid,
      });

      await logServerAudit(
        req.authUser!,
        resolvedKind === 'eleccion_mesa_directiva'
          ? 'Abrió elección de Mesa Directiva (tarjetón único)'
          : resolvedKind === 'eleccion_cargo'
            ? `Abrió elección de cargo (${resolvedTargetRole})`
            : `Creó votación (${resolvedMode} · ${resolvedScope})`,
        'Votaciones',
        String(title).trim().slice(0, 180)
      );

      res.json({ id, ok: true });
    } catch (error) {
      console.error('Vote create failed:', error);
      res.status(500).json({ error: 'No fue posible abrir la votación.' });
    }
  });

  app.post('/api/votes/:id/cast', requireAuth, requirePermission('votaciones.votar'), async (req: AuthedRequest, res) => {
    try {
      const id = String(req.params.id);
      const option = String(req.body?.option || '');
      const rawBoardSelections = req.body?.boardSelections;
      const me = req.authUser!;

      if (me.roleLabel === 'Administrador técnico') {
        res.status(403).json({
          error: 'El perfil Administrador técnico gestiona la plataforma pero no tiene voto en mociones ni elecciones.',
        });
        return;
      }

      await closeExpiredVotes();

      const txOutcome = await db.transaction(async (tx) => {
        const locked = await tx.execute<{ id: string }>(
          sql`SELECT id FROM votes WHERE id = ${id} FOR UPDATE`
        );
        if (!locked.rows[0]) {
          return { status: 404, error: 'Votación no encontrada.' } as const;
        }

        const [vote] = await tx.select().from(votes).where(eq(votes.id, id)).limit(1);
        if (!vote || vote.status !== 'abierta') {
          return { status: 400, error: 'La votación no está abierta para recibir votos.' } as const;
        }
        const allowedRoles = Array.isArray(vote.eligibleRoles) ? vote.eligibleRoles : [];
        if (allowedRoles.length > 0 && !allowedRoles.includes(me.roleLabel)) {
          return {
            status: 403,
            error: `Solo los roles habilitados (${allowedRoles.join(', ')}) pueden votar en esta moción.`,
          } as const;
        }
        if (vote.opensAt) {
          const openTs = Date.parse(vote.opensAt);
          if (!Number.isNaN(openTs) && Date.now() < openTs) {
            return {
              status: 400,
              error: 'Esta votación aún no inicia según su horario programado.',
            } as const;
          }
        }
        if (vote.closesAt) {
          const closeTs = Date.parse(vote.closesAt);
          if (!Number.isNaN(closeTs) && Date.now() > closeTs) {
            return {
              status: 400,
              error: 'El tiempo programado para esta votación ya cerró.',
            } as const;
          }
        }
        const [existingReceipt] = await tx
          .select({ id: voteReceipts.id })
          .from(voteReceipts)
          .where(and(eq(voteReceipts.voteId, id), eq(voteReceipts.voterUid, me.uid)))
          .limit(1);

        if (vote.voterUids.includes(me.uid) || existingReceipt) {
          return { status: 400, error: 'Ya emitiste tu voto en esta moción.' } as const;
        }

        const nextVoterUids = [...vote.voterUids, me.uid];
        const prevAudit = Array.isArray(vote.auditHistory) ? vote.auditHistory : [];
        const castAt = new Date().toISOString();
        const receiptCode = `CMJ-VOTO-${id.slice(-4).toUpperCase()}-${crypto
          .randomBytes(4)
          .toString('hex')
          .toUpperCase()}`;

        if (vote.kind === 'eleccion_mesa_directiva') {
          if (!rawBoardSelections || typeof rawBoardSelections !== 'object') {
            return {
              status: 400,
              error: 'Debes seleccionar una opción para cada cargo del tarjetón de Mesa Directiva.',
            } as const;
          }

          const positions = Array.isArray(vote.boardPositions)
            ? (vote.boardPositions as BoardElectionPosition[])
            : [];
          if (positions.length === 0) {
            return {
              status: 400,
              error: 'El tarjetón de Mesa Directiva no tiene cargos configurados.',
            } as const;
          }

          const selectionsObj = rawBoardSelections as Record<string, unknown>;
          const normalizedSelections: Record<string, string> = {};
          const nextBoardTallies: Record<string, Record<string, number>> = {
            ...(vote.boardTallies || {}),
          };

          for (const pos of positions) {
            const picked = String(selectionsObj[pos.role] || '').trim();
            const validChoices = [
              ...pos.candidates.map((c) => c.fullName),
              BLANK_VOTE_OPTION,
            ];
            if (!picked || !validChoices.includes(picked)) {
              return {
                status: 400,
                error: `Selecciona una candidatura válida o Voto en blanco para ${pos.role}.`,
              } as const;
            }
            if (!vote.allowSelfVote) {
              const selfCand = pos.candidates.find((c) => c.uid === me.uid);
              if (selfCand && picked === selfCand.fullName) {
                return {
                  status: 403,
                  error: `No está permitido votar por ti mismo(a) en el cargo de ${pos.role}.`,
                } as const;
              }
            }
            normalizedSelections[pos.role] = picked;
            const roleMap = { ...(nextBoardTallies[pos.role] || {}) };
            roleMap[picked] = (roleMap[picked] || 0) + 1;
            nextBoardTallies[pos.role] = roleMap;
          }

          const nextBoardNominal =
            vote.voteMode === 'secreto'
              ? {}
              : { ...(vote.boardNominalBallots || {}), [me.uid]: normalizedSelections };

          const summary = `${nextVoterUids.length}/${vote.quorumRequired || 1} tarjetones registrados (resultados reservados hasta el cierre)`;
          const auditEntry: VoteAuditEntry = {
            at: castAt,
            actorUid: vote.voteMode === 'secreto' ? undefined : me.uid,
            actorName:
              vote.voteMode === 'secreto'
                ? 'Consejero habilitado (voto secreto)'
                : me.fullName,
            action: 'Tarjetón de Mesa Directiva emitido',
            details:
              vote.voteMode === 'secreto'
                ? `Constancia anónima registrada (${receiptCode})`
                : positions.map((p) => `${p.role}: ${normalizedSelections[p.role]}`).join(' · '),
          };

          await tx.insert(voteReceipts).values({
            id: newId('rcpt'),
            voteId: id,
            voterUid: me.uid,
            receiptCode,
            castAt,
          });

          await tx
            .update(votes)
            .set({
              voterUids: nextVoterUids,
              boardTallies: nextBoardTallies,
              boardNominalBallots: nextBoardNominal,
              nominalBallots: {},
              resultSummary: summary,
              auditHistory: [...prevAudit, auditEntry].slice(-80),
              updatedAt: new Date(),
            })
            .where(eq(votes.id, id));

          return { status: 200, ok: true, resultSummary: summary, receiptCode, castAt } as const;
        }

        if (!vote.options.includes(option)) {
          return { status: 400, error: 'Opción no válida.' } as const;
        }

        if (vote.kind === 'eleccion_cargo' && !vote.allowSelfVote) {
          const candidates = Array.isArray(vote.candidates)
            ? (vote.candidates as VoteCandidate[])
            : [];
          const selfCandidate = candidates.find((c) => c.uid === me.uid);
          if (selfCandidate && option === selfCandidate.fullName) {
            return {
              status: 403,
              error: 'No está permitido votar por ti mismo(a) en esta elección de cargo.',
            } as const;
          }
        }

        const nextTallies = { ...(vote.tallies || {}) };
        nextTallies[option] = (nextTallies[option] || 0) + 1;
        const nextNominal =
          vote.voteMode === 'secreto'
            ? {}
            : { ...(vote.nominalBallots || {}), [me.uid]: option };

        const summary =
          vote.kind === 'eleccion_cargo' || vote.voteMode === 'secreto'
            ? `${nextVoterUids.length}/${vote.quorumRequired || 1} votos registrados (resultados reservados hasta el cierre)`
            : computeVoteResultSummary({
                options: vote.options,
                tallies: nextTallies,
                voterUids: nextVoterUids,
                quorumRequired: vote.quorumRequired,
                majorityType: vote.majorityType,
              });

        const auditEntry: VoteAuditEntry = {
          at: castAt,
          actorUid: vote.voteMode === 'secreto' ? undefined : me.uid,
          actorName: vote.voteMode === 'secreto' ? 'Consejero habilitado (voto secreto)' : me.fullName,
          action: 'Voto emitido',
          details:
            vote.voteMode === 'secreto'
              ? `Papeleta secreta registrada (${receiptCode})`
              : `Opción: ${option}`,
        };

        await tx.insert(voteReceipts).values({
          id: newId('rcpt'),
          voteId: id,
          voterUid: me.uid,
          receiptCode,
          castAt,
        });

        await tx
          .update(votes)
          .set({
            voterUids: nextVoterUids,
            tallies: nextTallies,
            nominalBallots: nextNominal,
            resultSummary: summary,
            auditHistory: [...prevAudit, auditEntry].slice(-80),
            updatedAt: new Date(),
          })
          .where(eq(votes.id, id));

        return { status: 200, ok: true, resultSummary: summary, receiptCode, castAt } as const;
      });

      if (txOutcome.status !== 200) {
        res.status(txOutcome.status).json({ error: txOutcome.error });
        return;
      }

      res.json({
        ok: true,
        resultSummary: txOutcome.resultSummary,
        receiptCode: txOutcome.receiptCode,
        castAt: txOutcome.castAt,
      });
    } catch (error) {
      console.error('Cast vote failed:', error);
      res.status(500).json({ error: 'No fue posible registrar tu voto.' });
    }
  });

  app.post('/api/votes/:id/complete-scrutiny', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      if (!userHasPermission(me, 'votaciones.cerrar') && !isLeadershipTier(me.accessTier)) {
        sendPermissionDenied(res, 'votaciones.cerrar');
        return;
      }

      const id = String(req.params.id);
      const [existing] = await db.select().from(votes).where(eq(votes.id, id)).limit(1);
      if (!existing) {
        res.status(404).json({ error: 'Votación no encontrada.' });
        return;
      }

      if (!['cerrada', 'empate', 'sin_resultado'].includes(existing.status)) {
        res.status(400).json({ error: 'Solo se puede registrar el escrutinio sobre una votación cerrada.' });
        return;
      }

      const completedAt = existing.scrutinyCompletedAt || new Date().toISOString();
      if (!existing.scrutinyCompletedAt) {
        const prevAudit = Array.isArray(existing.auditHistory) ? existing.auditHistory : [];
        await db
          .update(votes)
          .set({
            scrutinyCompletedAt: completedAt,
            auditHistory: [
              ...prevAudit,
              {
                at: completedAt,
                actorUid: me.uid,
                actorName: me.fullName,
                action: 'Escrutinio oficial completado',
                details: existing.resultSummary || 'Conteo verificado',
              },
            ].slice(-80),
            updatedAt: new Date(),
          })
          .where(eq(votes.id, id));
      }

      res.json({ ok: true, scrutinyCompletedAt: completedAt });
    } catch (error) {
      console.error('Complete scrutiny failed:', error);
      res.status(500).json({ error: 'No fue posible registrar la finalización del escrutinio.' });
    }
  });

  app.post('/api/votes/:id/runoff', requireAuth, requirePermission('votaciones.crear'), async (req: AuthedRequest, res) => {
    try {
      const parentId = String(req.params.id);
      const [parent] = await db.select().from(votes).where(eq(votes.id, parentId)).limit(1);

      if (!parent) {
        res.status(404).json({ error: 'Votación original no encontrada.' });
        return;
      }
      if (
        (parent.kind !== 'eleccion_cargo' && parent.kind !== 'eleccion_mesa_directiva') ||
        parent.status !== 'empate'
      ) {
        res.status(400).json({
          error: 'Solo se puede abrir desempate sobre una elección cerrada en empate.',
        });
        return;
      }

      const existingRunoffs = await db
        .select({ id: votes.id, status: votes.status })
        .from(votes)
        .where(eq(votes.parentVoteId, parent.id));

      if (existingRunoffs.some((r) => r.status === 'abierta' || r.status === 'programada')) {
        res.status(409).json({
          error: 'Ya existe una votación de desempate abierta para esta elección.',
        });
        return;
      }

      const runoffId = newId('vote');
      const customTitle =
        typeof req.body?.title === 'string' && req.body.title.trim()
          ? req.body.title.trim().slice(0, 180)
          : `Desempate: ${parent.title}`.slice(0, 180);

      const closesAt =
        typeof req.body?.closesAt === 'string' ? req.body.closesAt.slice(0, 40) : '';

      if (parent.kind === 'eleccion_mesa_directiva') {
        const parentPositions = Array.isArray(parent.boardPositions)
          ? (parent.boardPositions as BoardElectionPosition[])
          : [];
        const tiedPositions = parentPositions.filter(
          (pos) => pos.status === 'empate' && (pos.tiedCandidateUids?.length || 0) >= 2
        );

        if (tiedPositions.length === 0) {
          res.status(400).json({
            error: 'No se encontraron cargos en empate dentro del tarjetón de Mesa Directiva.',
          });
          return;
        }

        const runoffBoardPositions: BoardElectionPosition[] = [];
        const runoffBoardTallies: Record<string, Record<string, number>> = {};
        const unionCandidates = new Map<string, VoteCandidate>();

        for (const pos of tiedPositions) {
          const tiedSet = new Set(pos.tiedCandidateUids || []);
          const matchedEntries = (pos.candidates || [])
            .filter((c) => tiedSet.has(c.uid))
            .map((c) => ({ uid: c.uid, proposal: c.proposal }));
          const resolvedRoleCands = await resolveActiveCandidates(
            matchedEntries.length > 0 ? matchedEntries : pos.tiedCandidateUids || []
          );
          if (resolvedRoleCands.length < 2) {
            res.status(400).json({
              error: `Al menos dos candidaturas empatadas de ${pos.role} deben seguir activas para abrir el desempate.`,
            });
            return;
          }

          for (const c of resolvedRoleCands) unionCandidates.set(c.uid, c);
          runoffBoardPositions.push({ role: pos.role, candidates: resolvedRoleCands });
          runoffBoardTallies[pos.role] = {};
          for (const c of resolvedRoleCands) {
            runoffBoardTallies[pos.role][c.fullName] = 0;
          }
          runoffBoardTallies[pos.role][BLANK_VOTE_OPTION] = 0;
        }

        const tiedRolesLabel = runoffBoardPositions.map((p) => p.role).join(', ');
        const nowIso = new Date().toISOString();

        await db.insert(votes).values({
          id: runoffId,
          title: customTitle,
          description: `Segunda vuelta de desempate en Mesa Directiva para: ${tiedRolesLabel}. Participan únicamente las candidaturas empatadas.`,
          kind: 'eleccion_mesa_directiva',
          voteScope: 'mesa_directiva',
          targetRole: '',
          targetCommissionId: '',
          candidates: Array.from(unionCandidates.values()),
          boardPositions: runoffBoardPositions,
          boardTallies: runoffBoardTallies,
          boardNominalBallots: {},
          allowSelfVote: parent.allowSelfVote,
          allowMultiRoleCandidate: parent.allowMultiRoleCandidate,
          winnerUid: '',
          winnerName: '',
          tiedCandidateUids: [],
          parentVoteId: parent.id,
          termStartDate: parent.termStartDate,
          termEndDate: parent.termEndDate,
          scrutinyCompletedAt: '',
          commissionId: parent.commissionId,
          sessionId: parent.sessionId,
          voteMode: parent.voteMode,
          majorityType: parent.majorityType,
          eligibleRoles: parent.eligibleRoles,
          options: ['Tarjetón Único Desempate Mesa Directiva'],
          tallies: { 'Tarjetón Único Desempate Mesa Directiva': 0 },
          nominalBallots: {},
          voterUids: [],
          quorumRequired: parent.quorumRequired,
          opensAt: '',
          closesAt,
          status: 'abierta',
          resultSummary: '',
          deadline: closesAt,
          auditHistory: [
            {
              at: nowIso,
              actorUid: req.authUser!.uid,
              actorName: req.authUser!.fullName,
              action: 'Segunda vuelta Mesa Directiva abierta',
              details: `Cargos en desempate: ${tiedRolesLabel}`,
            },
          ],
          createdByUid: req.authUser!.uid,
        });

        await logServerAudit(
          req.authUser!,
          `Convocó desempate de Mesa Directiva (${tiedRolesLabel})`,
          'Votaciones',
          customTitle
        );

        res.json({ id: runoffId, ok: true });
        return;
      }

      const tiedUids = Array.isArray(parent.tiedCandidateUids) ? parent.tiedCandidateUids : [];
      if (tiedUids.length < 2) {
        res.status(400).json({ error: 'No hay suficientes candidatos empatados para segunda vuelta.' });
        return;
      }

      const parentCands = Array.isArray(parent.candidates) ? (parent.candidates as VoteCandidate[]) : [];
      const proposalOverrides = new Map(
        parentCands.filter((c) => c.proposal).map((c) => [c.uid, c.proposal!])
      );
      const tiedCandidates = await resolveActiveCandidates(tiedUids, proposalOverrides);
      if (tiedCandidates.length < 2) {
        res.status(400).json({
          error: 'Al menos dos candidatos empatados deben permanecer activos para abrir el desempate.',
        });
        return;
      }

      const cleanOpts = [...tiedCandidates.map((c) => c.fullName), BLANK_VOTE_OPTION];
      const tallies: Record<string, number> = {};
      for (const opt of cleanOpts) tallies[opt] = 0;

      await db.insert(votes).values({
        id: runoffId,
        title: customTitle,
        description: `Segunda vuelta de desempate para ${parent.targetRole}. Participan únicamente las candidaturas empatadas.`,
        kind: 'eleccion_cargo',
        voteScope: 'eleccion_cargo',
        targetRole: parent.targetRole,
        targetCommissionId: parent.targetCommissionId,
        candidates: tiedCandidates,
        allowSelfVote: parent.allowSelfVote,
        winnerUid: '',
        winnerName: '',
        tiedCandidateUids: [],
        parentVoteId: parent.id,
        commissionId: parent.commissionId,
        sessionId: parent.sessionId,
        voteMode: parent.voteMode,
        majorityType: parent.majorityType,
        eligibleRoles: parent.eligibleRoles,
        options: cleanOpts,
        tallies,
        nominalBallots: {},
        voterUids: [],
        quorumRequired: parent.quorumRequired,
        opensAt: '',
        closesAt,
        status: 'abierta',
        resultSummary: '',
        deadline: closesAt,
        createdByUid: req.authUser!.uid,
      });

      await logServerAudit(
        req.authUser!,
        `Convocó desempate de elección (${parent.targetRole})`,
        'Votaciones',
        customTitle
      );

      res.json({ id: runoffId, ok: true });
    } catch (error) {
      console.error('Create runoff vote failed:', error);
      res.status(500).json({ error: 'No fue posible abrir la votación de desempate.' });
    }
  });

  app.patch('/api/votes/:id', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const body = req.body || {};
      if (body.status === 'cerrada') {
        if (!userHasPermission(me, 'votaciones.cerrar')) {
          sendPermissionDenied(res, 'votaciones.cerrar');
          return;
        }
      } else if (!userHasPermission(me, 'votaciones.editar')) {
        sendPermissionDenied(res, 'votaciones.editar');
        return;
      }

      const id = String(req.params.id);
      const [existing] = await db.select().from(votes).where(eq(votes.id, id)).limit(1);
      if (!existing) {
        res.status(404).json({ error: 'Votación no encontrada.' });
        return;
      }

      const isAnyElection =
        existing.kind === 'eleccion_cargo' || existing.kind === 'eleccion_mesa_directiva';

      if (isAnyElection && body.status === 'abierta' && existing.status !== 'abierta') {
        const [linkedTerm] = await db
          .select({ id: roleTerms.id })
          .from(roleTerms)
          .where(eq(roleTerms.electedByVoteId, existing.id))
          .limit(1);
        if (linkedTerm || existing.status === 'empate' || existing.status === 'sin_resultado') {
          res.status(400).json({
            error:
              'Una elección de cargo concluida no puede reabrirse; si hubo empate o quedó sin resultado, abre una nueva vuelta.',
          });
          return;
        }
      }

      const patch: Record<string, unknown> = { updatedAt: new Date() };
      if (typeof body.title === 'string' && body.title.trim()) {
        patch.title = body.title.trim().slice(0, 180);
      }
      if (typeof body.description === 'string') {
        patch.description = body.description.trim().slice(0, 1000);
      }
      if (typeof body.sessionId === 'string') patch.sessionId = body.sessionId.trim().slice(0, 64);
      if (typeof body.commissionId === 'string') patch.commissionId = body.commissionId.trim().slice(0, 64);
      if (typeof body.opensAt === 'string') patch.opensAt = body.opensAt.slice(0, 40);
      if (typeof body.closesAt === 'string') patch.closesAt = body.closesAt.slice(0, 40);
      if (['simple', 'absoluta', 'dos_tercios', 'unanimidad'].includes(body.majorityType)) {
        patch.majorityType = body.majorityType;
      }
      if (['nominal', 'secreto', 'mano_alzada'].includes(body.voteMode)) {
        if (existing.voterUids.length === 0) {
          patch.voteMode = body.voteMode;
          if (body.voteMode === 'secreto') {
            patch.nominalBallots = {};
            patch.boardNominalBallots = {};
          }
        }
      }
      if (typeof body.quorumRequired === 'number' || typeof body.quorumRequired === 'string') {
        const q = Number(body.quorumRequired);
        if (!Number.isNaN(q) && q >= 1) patch.quorumRequired = Math.round(q);
      }
      if (typeof body.deadline === 'string') patch.deadline = body.deadline.slice(0, 40);

      // En elecciones no se sobrescriben opciones arbitrariamente después de creada
      if (!isAnyElection && Array.isArray(body.options) && existing.voterUids.length === 0) {
        const cleanOpts = body.options
          .map((o: unknown) => String(o).trim())
          .filter(Boolean)
          .slice(0, 8);
        if (cleanOpts.length >= 2) {
          const tallies: Record<string, number> = {};
          for (const opt of cleanOpts) tallies[opt] = 0;
          patch.options = cleanOpts;
          patch.tallies = tallies;
        }
      }

      const prevAudit = Array.isArray(existing.auditHistory) ? existing.auditHistory : [];
      if (body.status === 'cerrada') {
        const candidateSnapshot: typeof votes.$inferSelect = {
          ...existing,
          majorityType: (patch.majorityType as string) || existing.majorityType,
          quorumRequired: (patch.quorumRequired as number) ?? existing.quorumRequired,
          options: (patch.options as string[]) || existing.options,
          tallies: (patch.tallies as Record<string, number>) || existing.tallies,
        };
        const outcome = computeVoteOutcomeServer(candidateSnapshot);
        patch.status = outcome.status;
        patch.winnerUid = outcome.winnerUid;
        patch.winnerName = outcome.winnerName;
        patch.tiedCandidateUids = outcome.tiedCandidateUids;
        patch.resultSummary = outcome.resultSummary;
        if (outcome.boardPositions) {
          patch.boardPositions = outcome.boardPositions;
        }
        patch.auditHistory = [
          ...prevAudit,
          {
            at: new Date().toISOString(),
            actorUid: me.uid,
            actorName: me.fullName,
            action: `Votación cerrada (${outcome.status})`,
            details: outcome.resultSummary,
          },
        ].slice(-80);

        await db.update(votes).set(patch).where(eq(votes.id, id));

        let createdTermId: string | null = null;
        if (isAnyElection) {
          const closureRes = await handleElectionClosure(id, outcome, me.uid);
          createdTermId = closureRes.createdTermId;
          if (outcome.status === 'empate' || outcome.status === 'sin_resultado') {
            const leaders = await db
              .select({ uid: users.uid })
              .from(users)
              .where(
                and(
                  eq(users.active, true),
                  inArray(users.roleLabel, ['Presidente', 'Vicepresidente', 'Secretario'])
                )
              );
            for (const l of leaders) {
              await createPortalNotification({
                userUid: l.uid,
                type: 'eleccion_resultado',
                title:
                  outcome.status === 'empate'
                    ? `Empate en elección: ${candidateSnapshot.title}`
                    : `Elección sin resultado: ${candidateSnapshot.title}`,
                message: outcome.resultSummary,
                linkModule: 'votaciones',
                relatedId: id,
              });
            }
          }
        }

        await logServerAudit(
          me,
          existing.kind === 'eleccion_mesa_directiva'
            ? `Cerró elección de Mesa Directiva (${outcome.status})`
            : existing.kind === 'eleccion_cargo'
              ? `Cerró elección de cargo (${outcome.status})`
              : 'Cerró votación plenaria',
          'Votaciones',
          `${candidateSnapshot.title} · ${outcome.resultSummary}`.slice(0, 180)
        );

        res.json({
          ok: true,
          status: outcome.status,
          winnerUid: outcome.winnerUid,
          winnerName: outcome.winnerName,
          tiedCandidateUids: outcome.tiedCandidateUids,
          boardPositions: outcome.boardPositions,
          resultSummary: outcome.resultSummary,
          createdTermId,
        });
        return;
      }

      if (body.status === 'abierta' || body.status === 'programada' || body.status === 'en_escrutinio') {
        patch.status = body.status;
        patch.auditHistory = [
          ...prevAudit,
          {
            at: new Date().toISOString(),
            actorUid: me.uid,
            actorName: me.fullName,
            action: `Cambio de estado a "${body.status}"`,
          },
        ].slice(-80);
      } else {
        patch.auditHistory = [
          ...prevAudit,
          {
            at: new Date().toISOString(),
            actorUid: me.uid,
            actorName: me.fullName,
            action: 'Configuración de votación actualizada',
          },
        ].slice(-80);
      }

      if (!isAnyElection) {
        patch.resultSummary = computeVoteResultSummary({
          options: (patch.options as string[]) || existing.options,
          tallies: (patch.tallies as Record<string, number>) || existing.tallies,
          voterUids: existing.voterUids,
          quorumRequired: (patch.quorumRequired as number) ?? existing.quorumRequired,
          majorityType: (patch.majorityType as string) || existing.majorityType,
        });
      }

      await db.update(votes).set(patch).where(eq(votes.id, id));
      res.json({ ok: true });
    } catch (error) {
      console.error('Vote status update failed:', error);
      res.status(500).json({ error: 'No fue posible actualizar la votación.' });
    }
  });

  // Control exclusivo de publicación pública de resultados (solo Presidente, Vicepresidente, Secretario)
  app.patch(
    '/api/votes/:id/publication',
    requireAuth,
    requireLeader,
    requirePermission('votaciones.publicar'),
    async (req: AuthedRequest, res) => {
      try {
        const me = req.authUser!;
        if (!['Presidente', 'Vicepresidente', 'Secretario'].includes(me.roleLabel)) {
          res.status(403).json({
            error: 'Solo Presidente, Vicepresidente o Secretario pueden publicar o programar resultados al portal público.',
          });
          return;
        }

        const id = String(req.params.id);
        const [existing] = await db.select().from(votes).where(eq(votes.id, id)).limit(1);
        if (!existing) {
          res.status(404).json({ error: 'Votación no encontrada.' });
          return;
        }

        const rawVis = String(
          req.body?.visibility ?? req.body?.publicVisibility ?? 'oculto'
        ) as VotePublicVisibility;
        if (!['oculto', 'publicado', 'programado'].includes(rawVis)) {
          res.status(400).json({ error: 'Modo de visibilidad inválido (oculto, publicado, programado).' });
          return;
        }

        const rawPublishAtRaw = req.body?.publishAt ?? req.body?.publicPublishAt;
        const rawPublishAt =
          typeof rawPublishAtRaw === 'string' ? rawPublishAtRaw.trim().slice(0, 48) : '';
        if (rawVis === 'programado') {
          const ms = rawPublishAt ? Date.parse(rawPublishAt) : NaN;
          if (Number.isNaN(ms)) {
            res.status(400).json({
              error: 'Indica una fecha y hora válida para programar la publicación.',
            });
            return;
          }
        }

        const nowIso = new Date().toISOString();
        const prevAudit = Array.isArray(existing.auditHistory) ? existing.auditHistory : [];
        const auditAction =
          rawVis === 'publicado'
            ? 'Resultados publicados al portal ciudadano'
            : rawVis === 'programado'
              ? `Publicación programada para ${rawPublishAt}`
              : 'Resultados ocultados del portal ciudadano';

        await db
          .update(votes)
          .set({
            publicVisibility: rawVis,
            publicPublishAt: rawVis === 'programado' ? rawPublishAt : '',
            publicPublishedAt: rawVis === 'publicado' ? existing.publicPublishedAt || nowIso : '',
            publicScheduledByUid: me.uid,
            publicScheduledByName: me.fullName,
            auditHistory: [
              ...prevAudit,
              {
                at: nowIso,
                actorUid: me.uid,
                actorName: me.fullName,
                action: auditAction,
              },
            ].slice(-80),
            updatedAt: new Date(),
          })
          .where(eq(votes.id, id));

        await logServerAudit(
          me,
          auditAction,
          'Transparencia y Votaciones',
          existing.title
        );

        res.json({ ok: true, publicVisibility: rawVis, publicPublishAt: rawVis === 'programado' ? rawPublishAt : '' });
      } catch (error) {
        console.error('Update vote publication failed:', error);
        res.status(500).json({ error: 'No fue posible actualizar la publicación pública de resultados.' });
      }
    }
  );

  app.delete('/api/votes/:id', requireAuth, requirePermission('votaciones.eliminar'), async (req: AuthedRequest, res) => {
    try {
      const id = String(req.params.id);
      await db.delete(votes).where(eq(votes.id, id));
      await logServerAudit(req.authUser!, 'Eliminó votación', 'Votaciones', id);
      res.json({ ok: true });
    } catch (error) {
      console.error('Vote delete failed:', error);
      res.status(500).json({ error: 'No fue posible eliminar la votación.' });
    }
  });

  app.post('/api/commitments', requireAuth, requirePermission('compromisos.crear'), async (req: AuthedRequest, res) => {
    try {
      const { title, description, origin, notes, responsibleUid, responsibleName, commissionId, dueDate } =
        req.body || {};
      if (!title || !responsibleUid || !responsibleName) {
        res.status(400).json({ error: 'Completa título y responsable.' });
        return;
      }
      const cleanOrigin =
        origin === 'comision' || origin === 'mesa_directiva' ? origin : 'plenaria';
      const id = newId('commt');
      await db.insert(commitments).values({
        id,
        title: String(title).trim().slice(0, 180),
        description: String(description || '').slice(0, 800),
        origin: cleanOrigin,
        notes: String(notes || '').trim().slice(0, 1000),
        responsibleUid: String(responsibleUid),
        responsibleName: String(responsibleName).slice(0, 120),
        commissionId: typeof commissionId === 'string' ? commissionId.trim() : '',
        dueDate: String(dueDate || '').slice(0, 40),
        status: 'pendiente',
        progress: 0,
        createdByUid: req.authUser!.uid,
      });
      await logServerAudit(req.authUser!, 'Asignó compromiso', 'Compromisos', String(title).trim().slice(0, 180));
      res.json({ id, ok: true });
    } catch (error) {
      console.error('Commitment create failed:', error);
      res.status(500).json({ error: 'No fue posible crear el compromiso.' });
    }
  });

  app.patch('/api/commitments/:id', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const id = String(req.params.id);
      const [item] = await db.select().from(commitments).where(eq(commitments.id, id)).limit(1);
      if (!item) {
        res.status(404).json({ error: 'Compromiso no encontrado.' });
        return;
      }
      const me = req.authUser!;
      const canEditAll = userHasPermission(me, 'compromisos.editar_todos');
      const canUpdateOwn =
        item.responsibleUid === me.uid && userHasPermission(me, 'compromisos.actualizar_propio');
      if (!canEditAll && !canUpdateOwn) {
        sendPermissionDenied(res, 'compromisos.editar_todos');
        return;
      }
      const body = req.body || {};
      const patch: Record<string, unknown> = { updatedAt: new Date() };
      if (['pendiente', 'en_progreso', 'cumplido'].includes(body.status)) patch.status = body.status;
      if (typeof body.progress === 'number') {
        patch.progress = Math.max(0, Math.min(100, Math.round(body.progress)));
      }
      if (typeof body.notes === 'string') {
        patch.notes = body.notes.trim().slice(0, 1000);
      }
      if (canEditAll) {
        if (typeof body.title === 'string' && body.title.trim()) {
          patch.title = body.title.trim().slice(0, 180);
        }
        if (typeof body.description === 'string') {
          patch.description = body.description.trim().slice(0, 800);
        }
        if (body.origin === 'plenaria' || body.origin === 'comision' || body.origin === 'mesa_directiva') {
          patch.origin = body.origin;
        }
        if (typeof body.responsibleUid === 'string' && body.responsibleUid.trim()) {
          patch.responsibleUid = body.responsibleUid.trim();
        }
        if (typeof body.responsibleName === 'string' && body.responsibleName.trim()) {
          patch.responsibleName = body.responsibleName.trim().slice(0, 120);
        }
        if (typeof body.commissionId === 'string') {
          patch.commissionId = body.commissionId.trim();
        }
        if (typeof body.dueDate === 'string') {
          patch.dueDate = body.dueDate.trim().slice(0, 40);
        }
      }
      await db.update(commitments).set(patch).where(eq(commitments.id, id));
      await logServerAudit(me, 'Actualizó compromiso', 'Compromisos', item.title);
      res.json({ ok: true });
    } catch (error) {
      console.error('Commitment update failed:', error);
      res.status(500).json({ error: 'No fue posible actualizar el compromiso.' });
    }
  });

  app.delete('/api/commitments/:id', requireAuth, requirePermission('compromisos.eliminar'), async (req: AuthedRequest, res) => {
    try {
      const id = String(req.params.id);
      await db.delete(commitments).where(eq(commitments.id, id));
      await logServerAudit(req.authUser!, 'Eliminó compromiso', 'Compromisos', id);
      res.json({ ok: true });
    } catch (error) {
      console.error('Commitment delete failed:', error);
      res.status(500).json({ error: 'No fue posible eliminar.' });
    }
  });

  const VALID_IDEA_STATUSES: IdeaStatus[] = [
    'nueva',
    'en_revision',
    'aprobada',
    'en_ejecucion',
    'completada',
    'descartada',
  ];

  function sanitizeAttachments(raw: unknown): PortalAttachment[] {
    if (!Array.isArray(raw)) return [];
    const out: PortalAttachment[] = [];
    for (const item of raw.slice(0, 6)) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const url = typeof obj.url === 'string' ? obj.url.trim() : '';
      const name = typeof obj.name === 'string' ? obj.name.trim().slice(0, 180) : '';
      if (!url || !name || !isSafeUrl(url)) continue;
      out.push({
        id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim().slice(0, 64) : newId('att'),
        name,
        url: url.slice(0, 600),
        mimeType: typeof obj.mimeType === 'string' ? obj.mimeType.slice(0, 120) : undefined,
        size: Number.isFinite(Number(obj.size)) ? Math.max(0, Number(obj.size)) : undefined,
      });
    }
    return out;
  }

  app.post('/api/ideas', requireAuth, requirePermission('ideas.crear'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const { title, description, category, commissionId, attachments, publicVisible } = req.body || {};
      if (!title || !description) {
        res.status(400).json({ error: 'Título y descripción obligatorios.' });
        return;
      }
      const id = newId('idea');
      const canModerate = userHasPermission(me, 'ideas.moderar');
      await db.insert(ideasInbox).values({
        id,
        title: String(title).trim().slice(0, 160),
        description: String(description).trim().slice(0, 2000),
        category: String(category || 'Iniciativa').slice(0, 64),
        commissionId:
          typeof commissionId === 'string' ? commissionId.trim() : (me.commissionId ?? ''),
        authorUid: me.uid,
        authorName: me.fullName,
        status: 'nueva',
        upvoterUids: [me.uid],
        comments: [],
        attachments: sanitizeAttachments(attachments),
        rejectionReason: '',
        publicVisible: canModerate ? Boolean(publicVisible) : false,
        linkedEntityType: '',
        linkedEntityId: '',
      });
      await logServerAudit(me, 'Propuso iniciativa en Banco de Ideas', 'Banco de Ideas', String(title).trim().slice(0, 160));
      res.json({ id, ok: true });
    } catch (error) {
      console.error('Idea create failed:', error);
      res.status(500).json({ error: 'No fue posible enviar la idea.' });
    }
  });

  app.post('/api/ideas/:id/upvote', requireAuth, requirePermission('ideas.votar'), async (req: AuthedRequest, res) => {
    try {
      const id = String(req.params.id);
      const [idea] = await db.select().from(ideasInbox).where(eq(ideasInbox.id, id)).limit(1);
      if (!idea) {
        res.status(404).json({ error: 'Idea no encontrada.' });
        return;
      }
      const exists = idea.upvoterUids.includes(req.authUser!.uid);
      const next = exists
        ? idea.upvoterUids.filter((u) => u !== req.authUser!.uid)
        : [...idea.upvoterUids, req.authUser!.uid];
      await db
        .update(ideasInbox)
        .set({ upvoterUids: next, updatedAt: new Date() })
        .where(eq(ideasInbox.id, id));
      res.json({ ok: true, upvoterUids: next });
    } catch (error) {
      console.error('Idea upvote failed:', error);
      res.status(500).json({ error: 'No fue posible votar la idea.' });
    }
  });

  app.patch('/api/ideas/:id', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const id = String(req.params.id);
      const [idea] = await db.select().from(ideasInbox).where(eq(ideasInbox.id, id)).limit(1);
      if (!idea) {
        res.status(404).json({ error: 'Propuesta no encontrada.' });
        return;
      }
      const canModerate = userHasPermission(me, 'ideas.moderar');
      if (!canModerate && idea.authorUid !== me.uid) {
        sendPermissionDenied(res, 'ideas.moderar');
        return;
      }
      const body = req.body || {};
      const patch: Record<string, unknown> = { updatedAt: new Date() };
      if (typeof body.title === 'string' && body.title.trim()) {
        patch.title = body.title.trim().slice(0, 160);
      }
      if (typeof body.description === 'string' && body.description.trim()) {
        patch.description = body.description.trim().slice(0, 2000);
      }
      if (typeof body.category === 'string' && body.category.trim()) {
        patch.category = body.category.trim().slice(0, 64);
      }
      if (typeof body.commissionId === 'string') {
        patch.commissionId = body.commissionId.trim();
      }
      if (Array.isArray(body.attachments)) {
        patch.attachments = sanitizeAttachments(body.attachments);
      }

      let statusChangedTo: IdeaStatus | null = null;
      if (canModerate && VALID_IDEA_STATUSES.includes(body.status)) {
        const nextStatus = body.status as IdeaStatus;
        if (nextStatus === 'descartada') {
          const reason = typeof body.rejectionReason === 'string' ? body.rejectionReason.trim() : '';
          if (reason.length < 5) {
            res.status(400).json({
              error: 'Al descartar una iniciativa debes indicar el motivo (mínimo 5 caracteres).',
            });
            return;
          }
          patch.rejectionReason = reason.slice(0, 500);
        } else if (typeof body.rejectionReason === 'string') {
          patch.rejectionReason = body.rejectionReason.trim().slice(0, 500);
        } else {
          patch.rejectionReason = '';
        }
        if (nextStatus !== idea.status) {
          statusChangedTo = nextStatus;
        }
        patch.status = nextStatus;
      }
      if (canModerate && typeof body.publicVisible === 'boolean') {
        patch.publicVisible = body.publicVisible;
      }

      await db.update(ideasInbox).set(patch).where(eq(ideasInbox.id, id));

      if (statusChangedTo && idea.authorUid !== me.uid) {
        await createPortalNotification({
          userUid: idea.authorUid,
          type: 'idea_actualizada',
          title: 'Actualización en tu propuesta del Banco de Ideas',
          message: `Tu iniciativa "${String(patch.title || idea.title)}" cambió a estado "${statusChangedTo}".`,
          linkModule: 'buzon',
          relatedId: id,
        });
      }

      await logServerAudit(
        me,
        statusChangedTo
          ? `Cambió estado de idea a "${statusChangedTo}"`
          : 'Actualizó iniciativa en Banco de Ideas',
        'Banco de Ideas',
        String(patch.title || idea.title)
      );
      res.json({ ok: true });
    } catch (error) {
      console.error('Idea update failed:', error);
      res.status(500).json({ error: 'No fue posible actualizar la iniciativa.' });
    }
  });

  app.post('/api/ideas/:id/comments', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      if (
        !userHasPermission(me, 'ideas.votar') &&
        !userHasPermission(me, 'ideas.crear') &&
        !userHasPermission(me, 'ideas.moderar')
      ) {
        sendPermissionDenied(res, 'ideas.votar');
        return;
      }
      const id = String(req.params.id);
      const bodyText = typeof req.body?.body === 'string' ? req.body.body.trim().slice(0, 1000) : '';
      if (bodyText.length < 2) {
        res.status(400).json({ error: 'Escribe un comentario de al menos 2 caracteres.' });
        return;
      }

      const [idea] = await db.select().from(ideasInbox).where(eq(ideasInbox.id, id)).limit(1);
      if (!idea) {
        res.status(404).json({ error: 'Iniciativa no encontrada.' });
        return;
      }

      const comment: IdeaComment = {
        id: newId('icmt'),
        authorUid: me.uid,
        authorName: me.fullName,
        authorRoleLabel: me.roleLabel,
        body: bodyText,
        createdAt: new Date().toISOString(),
      };
      const prev = Array.isArray(idea.comments) ? idea.comments : [];
      const next = [...prev, comment].slice(-120);

      await db
        .update(ideasInbox)
        .set({ comments: next, updatedAt: new Date() })
        .where(eq(ideasInbox.id, id));

      if (idea.authorUid !== me.uid) {
        await createPortalNotification({
          userUid: idea.authorUid,
          type: 'idea_actualizada',
          title: 'Nuevo comentario en tu iniciativa',
          message: `${me.fullName} comentó en "${idea.title}": ${bodyText.slice(0, 90)}`,
          linkModule: 'buzon',
          relatedId: id,
        });
      }

      res.json({ ok: true, comment });
    } catch (error) {
      console.error('Idea comment failed:', error);
      res.status(500).json({ error: 'No fue posible guardar el comentario.' });
    }
  });

  app.delete('/api/ideas/:id/comments/:commentId', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const id = String(req.params.id);
      const commentId = String(req.params.commentId);
      const [idea] = await db.select().from(ideasInbox).where(eq(ideasInbox.id, id)).limit(1);
      if (!idea) {
        res.status(404).json({ error: 'Iniciativa no encontrada.' });
        return;
      }
      const prev = Array.isArray(idea.comments) ? idea.comments : [];
      const target = prev.find((c) => c.id === commentId);
      if (!target) {
        res.status(404).json({ error: 'Comentario no encontrado.' });
        return;
      }
      if (target.authorUid !== me.uid && !userHasPermission(me, 'ideas.moderar')) {
        sendPermissionDenied(res, 'ideas.moderar');
        return;
      }
      const next = prev.filter((c) => c.id !== commentId);
      await db
        .update(ideasInbox)
        .set({ comments: next, updatedAt: new Date() })
        .where(eq(ideasInbox.id, id));
      res.json({ ok: true });
    } catch (error) {
      console.error('Idea comment delete failed:', error);
      res.status(500).json({ error: 'No fue posible eliminar el comentario.' });
    }
  });

  app.post(
    '/api/ideas/:id/convert',
    requireAuth,
    requirePermission('ideas.moderar'),
    async (req: AuthedRequest, res) => {
      try {
        const me = req.authUser!;
        const id = String(req.params.id);
        const body = req.body || {};
        const targetType = String(body.targetType || '');

        if (!['work_plan', 'vote', 'agenda_proposal'].includes(targetType)) {
          res.status(400).json({
            error: 'Selecciona un destino válido (meta de plan de trabajo, votación o punto de agenda).',
          });
          return;
        }

        const [idea] = await db.select().from(ideasInbox).where(eq(ideasInbox.id, id)).limit(1);
        if (!idea) {
          res.status(404).json({ error: 'Iniciativa no encontrada.' });
          return;
        }

        let createdId = '';
        const cleanCommId =
          typeof body.commissionId === 'string' && body.commissionId.trim()
            ? body.commissionId.trim()
            : idea.commissionId || '';

        if (targetType === 'work_plan') {
          createdId = newId('plan');
          await db.insert(workPlans).values({
            id: createdId,
            title: idea.title.slice(0, 180),
            description: idea.description.slice(0, 1500),
            axis: String(body.axis || idea.category || 'Iniciativa Juvenil').trim().slice(0, 100),
            commissionId: cleanCommId,
            quarter: String(body.quarter || 'Q2-2026').slice(0, 24),
            status: 'planeado',
            priority: 'media',
            progress: 0,
            evidenceCount: 0,
            assigneeUid: '',
            assigneeName: '',
            dueDate: typeof body.dueDate === 'string' ? body.dueDate.slice(0, 40) : '',
            subtasks: [],
            comments: [],
            linkedIdeaId: idea.id,
            linkedSessionId: '',
            createdByUid: me.uid,
            updatedByUid: me.uid,
          });
        } else if (targetType === 'vote') {
          const rawOpts = Array.isArray(body.options)
            ? body.options.map((o: unknown) => String(o).trim()).filter(Boolean).slice(0, 8)
            : [];
          const cleanOpts = rawOpts.length >= 2 ? rawOpts : ['A favor', 'En contra', 'Abstención'];
          const tallies: Record<string, number> = {};
          for (const o of cleanOpts) tallies[o] = 0;

          createdId = newId('vote');
          await db.insert(votes).values({
            id: createdId,
            title: idea.title.slice(0, 180),
            description: idea.description.slice(0, 1000),
            kind: 'general',
            voteScope: cleanCommId ? 'comision' : 'plenaria',
            commissionId: cleanCommId,
            voteMode: body.voteMode === 'secreto' || body.voteMode === 'mano_alzada' ? body.voteMode : 'nominal',
            majorityType: ['simple', 'absoluta', 'dos_tercios', 'unanimidad'].includes(body.majorityType)
              ? body.majorityType
              : 'simple',
            options: cleanOpts,
            tallies,
            nominalBallots: {},
            voterUids: [],
            quorumRequired: Math.max(1, Number(body.quorumRequired || 1)),
            status: 'abierta',
            createdByUid: me.uid,
          });
        } else {
          const sessionId = typeof body.sessionId === 'string' ? body.sessionId.trim() : '';
          if (!sessionId) {
            res.status(400).json({ error: 'Selecciona la sesión a la que deseas proponer el punto de agenda.' });
            return;
          }
          const [sess] = await db.select().from(sessions).where(eq(sessions.id, sessionId)).limit(1);
          if (!sess || sess.status === 'finalizada') {
            res.status(400).json({ error: 'La sesión seleccionada no existe o ya fue finalizada.' });
            return;
          }
          createdId = newId('aprop');
          await db.insert(sessionAgendaProposals).values({
            id: createdId,
            sessionId: sess.id,
            title: idea.title.slice(0, 180),
            justification: `${idea.description}\n\n[Convertido desde Banco de Ideas por ${me.fullName}]`.slice(0, 1500),
            proposerUid: me.uid,
            proposerName: me.fullName,
            proposerRoleLabel: me.roleLabel,
            status: 'pendiente',
          });
        }

        const nextStatus: IdeaStatus =
          idea.status === 'completada' ? 'completada' : 'en_ejecucion';

        await db
          .update(ideasInbox)
          .set({
            status: nextStatus,
            linkedEntityType: targetType,
            linkedEntityId: createdId,
            updatedAt: new Date(),
          })
          .where(eq(ideasInbox.id, idea.id));

        if (idea.authorUid !== me.uid) {
          const labelMap: Record<string, string> = {
            work_plan: 'Meta en Plan de Trabajo',
            vote: 'Votación Plenaria/Comisión',
            agenda_proposal: 'Propuesta en Orden del Día',
          };
          await createPortalNotification({
            userUid: idea.authorUid,
            type: 'idea_actualizada',
            title: 'Tu iniciativa fue convertida en acción oficial',
            message: `"${idea.title}" pasó a ${labelMap[targetType]}.`,
            linkModule:
              targetType === 'work_plan'
                ? 'plan_trabajo'
                : targetType === 'vote'
                  ? 'votaciones'
                  : 'sesiones',
            relatedId: createdId,
          });
        }

        await logServerAudit(
          me,
          `Convirtió iniciativa en ${targetType}`,
          'Banco de Ideas',
          idea.title
        );

        res.json({ ok: true, targetType, createdId, status: nextStatus });
      } catch (error) {
        console.error('Idea convert failed:', error);
        res.status(500).json({ error: 'No fue posible convertir la iniciativa.' });
      }
    }
  );

  app.delete('/api/ideas/:id', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const id = String(req.params.id);
      const [idea] = await db.select().from(ideasInbox).where(eq(ideasInbox.id, id)).limit(1);
      if (!idea) {
        res.json({ ok: true });
        return;
      }
      if (!userHasPermission(req.authUser!, 'ideas.moderar') && idea.authorUid !== req.authUser!.uid) {
        sendPermissionDenied(res, 'ideas.moderar');
        return;
      }
      await db.delete(ideasInbox).where(eq(ideasInbox.id, id));
      await logServerAudit(req.authUser!, 'Eliminó iniciativa del Banco de Ideas', 'Banco de Ideas', idea.title);
      res.json({ ok: true });
    } catch (error) {
      console.error('Idea delete failed:', error);
      res.status(500).json({ error: 'No fue posible eliminar.' });
    }
  });

  function sanitizeSubtasks(raw: unknown): WorkPlanSubtask[] {
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((s) => s && typeof s === 'object' && typeof (s as WorkPlanSubtask).title === 'string')
      .map((s) => ({
        id:
          typeof (s as WorkPlanSubtask).id === 'string' && (s as WorkPlanSubtask).id.trim()
            ? (s as WorkPlanSubtask).id.trim().slice(0, 64)
            : newId('sub'),
        title: (s as WorkPlanSubtask).title.trim().slice(0, 180),
        done: Boolean((s as WorkPlanSubtask).done),
      }))
      .filter((s) => Boolean(s.title))
      .slice(0, 25);
  }

  app.post('/api/work-plans', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const body = req.body || {};
      const {
        title,
        description,
        axis,
        commissionId,
        quarter,
        status,
        priority,
        progress,
        evidenceCount,
        assigneeUid,
        dueDate,
        subtasks,
        linkedIdeaId,
        linkedSessionId,
      } = body;
      const cleanCommId = typeof commissionId === 'string' ? commissionId.trim() : '';
      const canCreate =
        userHasPermission(me, 'plan_trabajo.crear') ||
        (cleanCommId && me.coordinatorCommissionIds.includes(cleanCommId));
      if (!canCreate) {
        sendPermissionDenied(res, 'plan_trabajo.crear', cleanCommId);
        return;
      }
      if (!title || !axis) {
        res.status(400).json({ error: 'Completa título y eje.' });
        return;
      }

      const cleanAssigneeUid = typeof assigneeUid === 'string' ? assigneeUid.trim() : '';
      let resolvedAssigneeName = '';
      if (cleanAssigneeUid) {
        const [pub] = await db
          .select({ fullName: publicCouncilors.fullName })
          .from(publicCouncilors)
          .where(eq(publicCouncilors.uid, cleanAssigneeUid))
          .limit(1);
        resolvedAssigneeName = pub?.fullName || '';
      }

      const cleanSubtasks = sanitizeSubtasks(subtasks);
      const autoProgress =
        cleanSubtasks.length > 0 && typeof progress !== 'number'
          ? Math.round((cleanSubtasks.filter((s) => s.done).length / cleanSubtasks.length) * 100)
          : Math.max(0, Math.min(100, Number(progress || 0)));

      const cleanPriority: WorkPlanPriority =
        priority === 'alta' || priority === 'baja' ? priority : 'media';

      const id = newId('plan');
      await db.insert(workPlans).values({
        id,
        title: String(title).trim().slice(0, 180),
        description: typeof description === 'string' ? description.trim().slice(0, 2000) : '',
        axis: String(axis).trim().slice(0, 100),
        commissionId: cleanCommId,
        quarter: String(quarter || 'Q1-2026').slice(0, 24),
        status: ['planeado', 'ejecucion', 'completado'].includes(status) ? status : 'planeado',
        priority: cleanPriority,
        progress: autoProgress,
        evidenceCount: Math.max(0, Number(evidenceCount || 0)),
        assigneeUid: cleanAssigneeUid,
        assigneeName: resolvedAssigneeName,
        dueDate: typeof dueDate === 'string' ? dueDate.trim().slice(0, 40) : '',
        subtasks: cleanSubtasks,
        comments: [],
        linkedIdeaId: typeof linkedIdeaId === 'string' ? linkedIdeaId.trim().slice(0, 64) : '',
        linkedSessionId: typeof linkedSessionId === 'string' ? linkedSessionId.trim().slice(0, 64) : '',
        createdByUid: me.uid,
        updatedByUid: me.uid,
      });

      if (cleanAssigneeUid && cleanAssigneeUid !== me.uid) {
        await createPortalNotification({
          userUid: cleanAssigneeUid,
          type: 'plan_asignado',
          title: 'Meta asignada en Plan de Trabajo',
          message: `${me.fullName} te asignó la meta "${String(title).trim().slice(0, 120)}".`,
          linkModule: 'plan_trabajo',
          relatedId: id,
        });
      }

      await logServerAudit(me, 'Creó meta en Plan de Trabajo', 'Plan de Trabajo', String(title).trim().slice(0, 180));
      res.json({ id, ok: true });
    } catch (error) {
      console.error('WorkPlan create failed:', error);
      res.status(500).json({ error: 'No fue posible crear la meta.' });
    }
  });

  app.patch('/api/work-plans/:id', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const id = String(req.params.id);
      const [existing] = await db.select().from(workPlans).where(eq(workPlans.id, id)).limit(1);
      if (!existing) {
        res.status(404).json({ error: 'Meta no encontrada.' });
        return;
      }
      const canEditPlan =
        userHasPermission(me, 'plan_trabajo.editar', existing.commissionId || undefined) ||
        existing.assigneeUid === me.uid;
      if (!canEditPlan) {
        sendPermissionDenied(res, 'plan_trabajo.editar', existing.commissionId || undefined);
        return;
      }

      const body = req.body || {};
      const patch: Record<string, unknown> = {
        updatedByUid: me.uid,
        updatedAt: new Date(),
      };
      if (Array.isArray(body.subtasks)) {
        const cleanSubs = sanitizeSubtasks(body.subtasks);
        patch.subtasks = cleanSubs;
        if (cleanSubs.length > 0 && typeof body.progress !== 'number') {
          patch.progress = Math.round((cleanSubs.filter((s) => s.done).length / cleanSubs.length) * 100);
        }
      }
      if (typeof body.progress === 'number') {
        patch.progress = Math.max(0, Math.min(100, Math.round(body.progress)));
      }
      if (typeof body.evidenceCount === 'number') {
        patch.evidenceCount = Math.max(0, Math.round(body.evidenceCount));
      }
      if (['planeado', 'ejecucion', 'completado'].includes(body.status)) {
        patch.status = body.status;
        if (body.status === 'completado' && typeof body.progress !== 'number' && !Array.isArray(body.subtasks)) {
          patch.progress = 100;
        }
      }
      if (typeof body.description === 'string') {
        patch.description = body.description.trim().slice(0, 2000);
      }
      if (body.priority === 'alta' || body.priority === 'media' || body.priority === 'baja') {
        patch.priority = body.priority;
      }
      if (typeof body.dueDate === 'string') {
        patch.dueDate = body.dueDate.trim().slice(0, 40);
      }

      const canAdminPlan =
        userHasPermission(me, 'plan_trabajo.crear') ||
        isLeadershipTier(me.accessTier) ||
        (existing.commissionId && me.coordinatorCommissionIds.includes(existing.commissionId));

      let notifyNewAssigneeUid = '';
      if (canAdminPlan) {
        if (typeof body.title === 'string' && body.title.trim()) {
          patch.title = body.title.trim().slice(0, 180);
        }
        if (typeof body.axis === 'string' && body.axis.trim()) {
          patch.axis = body.axis.trim().slice(0, 100);
        }
        if (typeof body.commissionId === 'string') {
          patch.commissionId = body.commissionId.trim();
        }
        if (typeof body.quarter === 'string' && body.quarter.trim()) {
          patch.quarter = body.quarter.trim().slice(0, 24);
        }
        if (typeof body.linkedSessionId === 'string') {
          patch.linkedSessionId = body.linkedSessionId.trim().slice(0, 64);
        }
        if (typeof body.assigneeUid === 'string') {
          const nextUid = body.assigneeUid.trim();
          patch.assigneeUid = nextUid;
          if (nextUid) {
            const [pub] = await db
              .select({ fullName: publicCouncilors.fullName })
              .from(publicCouncilors)
              .where(eq(publicCouncilors.uid, nextUid))
              .limit(1);
            patch.assigneeName = pub?.fullName || '';
            if (nextUid !== existing.assigneeUid && nextUid !== me.uid) {
              notifyNewAssigneeUid = nextUid;
            }
          } else {
            patch.assigneeName = '';
          }
        }
      }

      await db.update(workPlans).set(patch).where(eq(workPlans.id, id));

      if (notifyNewAssigneeUid) {
        await createPortalNotification({
          userUid: notifyNewAssigneeUid,
          type: 'plan_asignado',
          title: 'Meta asignada en Plan de Trabajo',
          message: `${me.fullName} te asignó la meta "${String(patch.title || existing.title)}".`,
          linkModule: 'plan_trabajo',
          relatedId: id,
        });
      }

      res.json({ ok: true });
    } catch (error) {
      console.error('WorkPlan update failed:', error);
      res.status(500).json({ error: 'No fue posible actualizar la meta.' });
    }
  });

  app.post('/api/work-plans/:id/comments', requireAuth, requirePermission('plan_trabajo.ver'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const id = String(req.params.id);
      const bodyText = typeof req.body?.body === 'string' ? req.body.body.trim().slice(0, 1000) : '';
      if (bodyText.length < 2) {
        res.status(400).json({ error: 'Escribe una nota o comentario de al menos 2 caracteres.' });
        return;
      }
      const [existing] = await db.select().from(workPlans).where(eq(workPlans.id, id)).limit(1);
      if (!existing) {
        res.status(404).json({ error: 'Meta no encontrada.' });
        return;
      }
      const comment: WorkPlanComment = {
        id: newId('wpc'),
        authorUid: me.uid,
        authorName: me.fullName,
        body: bodyText,
        createdAt: new Date().toISOString(),
      };
      const next = [...(existing.comments || []), comment].slice(-100);
      await db
        .update(workPlans)
        .set({ comments: next, updatedByUid: me.uid, updatedAt: new Date() })
        .where(eq(workPlans.id, id));
      res.json({ ok: true, comment });
    } catch (error) {
      console.error('WorkPlan comment failed:', error);
      res.status(500).json({ error: 'No fue posible guardar el comentario.' });
    }
  });

  app.delete('/api/work-plans/:id', requireAuth, requirePermission('plan_trabajo.eliminar'), async (req: AuthedRequest, res) => {
    try {
      const id = String(req.params.id);
      await db.delete(workPlans).where(eq(workPlans.id, id));
      await logServerAudit(req.authUser!, 'Eliminó meta del Plan de Trabajo', 'Plan de Trabajo', id);
      res.json({ ok: true });
    } catch (error) {
      console.error('WorkPlan delete failed:', error);
      res.status(500).json({ error: 'No fue posible eliminar.' });
    }
  });

  // ── Certificaciones oficiales CMJ Flandes (Fase 3) ──
  const VALID_CERT_TYPES: CertificateType[] = [
    'participacion',
    'asistencia',
    'mesa_directiva',
    'coordinacion',
    'gestion',
  ];

  async function computeCertificateEligibility(commissionFilterId?: string): Promise<CertificateEligibilityItem[]> {
    const [pubRows, commRows, sessionRows, attRows, wpRows, compRows, voteRows] = await Promise.all([
      db.select().from(publicCouncilors).where(eq(publicCouncilors.active, true)),
      db.select({ id: commissions.id, name: commissions.name }).from(commissions),
      db.select().from(sessions),
      db.select().from(attendanceRecords),
      db.select().from(workPlans),
      db.select().from(commitments),
      db.select().from(votes),
    ]);

    const commNameMap = new Map(commRows.map((c) => [c.id, c.name]));
    const normalizedSessions = sessionRows.map((s) => ({
      ...s,
      status: (s.status === 'en_curso' || s.status === 'finalizada' ? s.status : 'programada') as
        | 'programada'
        | 'en_curso'
        | 'finalizada',
      attendance: (s.attendance || {}) as Record<string, AttendanceStatus>,
    }));

    return pubRows
      .filter((c) => c.roleLabel !== 'Administrador técnico')
      .filter((c) => !commissionFilterId || c.commissionId === commissionFilterId)
      .sort((a, b) => a.fullName.localeCompare(b.fullName, 'es'))
      .map((c) => {
        const myAtt = attRows.filter((r) => r.uid === c.uid);
        const stats = computeCouncilorAttendanceStats(c.uid, normalizedSessions, myAtt);
        const sessionsTotal = stats.recordedCount;
        const sessionsAttended = stats.presentOnTime + stats.late;
        const attendanceRate = stats.pct;

        const wpCompleted = wpRows.filter(
          (w) =>
            w.status === 'completado' &&
            (w.assigneeUid === c.uid || (!w.assigneeUid && c.commissionId && w.commissionId === c.commissionId))
        ).length;
        const compCompleted = compRows.filter(
          (cp) => cp.responsibleUid === c.uid && cp.status === 'cumplido'
        ).length;
        const tasksCompleted = wpCompleted + compCompleted;
        const votesCast = voteRows.filter(
          (v) => Array.isArray(v.voterUids) && v.voterUids.includes(c.uid)
        ).length;

        const metrics: CertificateMetrics = {
          sessionsTotal,
          sessionsAttended,
          attendanceRate,
          tasksCompleted,
          votesCast,
        };

        const reasons: string[] = [];
        if (!c.verificado) reasons.push('Perfil pendiente de verificación');
        if (sessionsTotal > 0 && attendanceRate < 60) {
          reasons.push(`Asistencia de ${attendanceRate}% (mínimo sugerido 60%)`);
        }
        if (sessionsAttended === 0 && tasksCompleted === 0 && votesCast === 0) {
          reasons.push('Sin actividad institucional registrada en sesiones, votaciones ni metas');
        }

        return {
          uid: c.uid,
          fullName: c.fullName,
          roleLabel: c.roleLabel as RoleLabel,
          commissionId: c.commissionId,
          commissionName: c.commissionId ? commNameMap.get(c.commissionId) || c.commissionName : 'Sin comisión',
          verificado: Boolean(c.verificado),
          metrics,
          eligible: reasons.length === 0,
          reasons,
        };
      });
  }

  function buildCertificateVerificationCode(yearStr: string): string {
    const cleanYear = yearStr.replace(/[^0-9]/g, '').slice(0, 4) || String(new Date().getFullYear());
    const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
    return `CMJ-CERT-${cleanYear}-${rand}`;
  }

  app.get('/api/certificates', requireAuth, requirePermission('plan_trabajo.ver'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const canManage = isLeadershipTier(me.accessTier) || userHasPermission(me, 'plan_trabajo.crear');
      const rows = canManage
        ? await db.select().from(certificates).orderBy(desc(certificates.issuedAt))
        : await db
            .select()
            .from(certificates)
            .where(eq(certificates.recipientUid, me.uid))
            .orderBy(desc(certificates.issuedAt));
      res.json({
        items: rows.map((c) => ({
          ...c,
          issuedAt: c.issuedAt ? new Date(c.issuedAt).toISOString() : new Date().toISOString(),
        })),
      });
    } catch (error) {
      console.error('GET /api/certificates error:', error);
      res.status(500).json({ error: 'No fue posible consultar los certificados.' });
    }
  });

  app.get('/api/certificates/eligibility', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      if (!isLeadershipTier(me.accessTier) && !userHasPermission(me, 'plan_trabajo.crear')) {
        sendPermissionDenied(res, 'plan_trabajo.crear');
        return;
      }
      const commId = typeof req.query.commissionId === 'string' ? req.query.commissionId.trim() : '';
      const items = await computeCertificateEligibility(commId || undefined);
      res.json({ items });
    } catch (error) {
      console.error('GET /api/certificates/eligibility error:', error);
      res.status(500).json({ error: 'No fue posible calcular la elegibilidad de certificados.' });
    }
  });

  app.post('/api/certificates', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      if (!isLeadershipTier(me.accessTier) && !userHasPermission(me, 'plan_trabajo.crear')) {
        sendPermissionDenied(res, 'plan_trabajo.crear');
        return;
      }
      const body = req.body || {};
      const recipientUid = typeof body.recipientUid === 'string' ? body.recipientUid.trim() : '';
      const certType: CertificateType = VALID_CERT_TYPES.includes(body.certType)
        ? body.certType
        : 'participacion';
      const periodLabel = String(body.periodLabel || new Date().getFullYear()).trim().slice(0, 60);
      const customTitle = typeof body.title === 'string' ? body.title.trim().slice(0, 180) : '';
      const customSummary = typeof body.summary === 'string' ? body.summary.trim().slice(0, 800) : '';

      if (!recipientUid) {
        res.status(400).json({ error: 'Selecciona el consejero destinatario.' });
        return;
      }

      const eligibilityList = await computeCertificateEligibility();
      const target = eligibilityList.find((e) => e.uid === recipientUid);
      if (!target) {
        res.status(404).json({ error: 'Consejero activo no encontrado.' });
        return;
      }

      const defaultTitles: Record<CertificateType, string> = {
        participacion: `Certificado de Participación Activa CMJ Flandes (${periodLabel})`,
        asistencia: `Certificado de Asistencia y Compromiso Plenario (${periodLabel})`,
        mesa_directiva: `Certificado de Ejercicio en Mesa Directiva CMJ (${periodLabel})`,
        coordinacion: `Certificado de Coordinación de Comisión (${periodLabel})`,
        gestion: `Certificado de Gestión y Cumplimiento del Plan de Trabajo (${periodLabel})`,
      };

      const title = customTitle || defaultTitles[certType];
      const summary =
        customSummary ||
        `Certifica que ${target.fullName}, en calidad de ${target.roleLabel}, ejerció representación juvenil ante el Consejo Municipal de Juventudes de Flandes, Tolima durante el período ${periodLabel}.`;

      const id = newId('cert');
      const verificationCode = buildCertificateVerificationCode(periodLabel);

      const [inserted] = await db
        .insert(certificates)
        .values({
          id,
          verificationCode,
          recipientUid: target.uid,
          recipientName: target.fullName,
          recipientRole: target.roleLabel,
          commissionId: target.commissionId,
          commissionName: target.commissionName,
          periodLabel,
          certType,
          title,
          summary,
          metrics: target.metrics,
          issuedByUid: me.uid,
          issuedByName: me.fullName,
          revoked: false,
          revokeReason: '',
          revokedAt: '',
        })
        .returning();

      if (target.uid !== me.uid) {
        await createPortalNotification({
          userUid: target.uid,
          type: 'certificado_emitido',
          title: 'Nuevo certificado oficial emitido',
          message: `Se emitió tu certificado "${title}" (código ${verificationCode}). Puedes descargarlo en Plan de Trabajo.`,
          linkModule: 'plan_trabajo',
          relatedId: id,
        });
      }

      await logServerAudit(
        me,
        `Emitió certificado ${verificationCode}`,
        'Plan de Trabajo y Certificados',
        `${target.fullName} · ${title}`
      );

      res.json({
        ok: true,
        certificate: {
          ...inserted,
          issuedAt: inserted.issuedAt ? new Date(inserted.issuedAt).toISOString() : new Date().toISOString(),
        },
      });
    } catch (error) {
      console.error('POST /api/certificates error:', error);
      res.status(500).json({ error: 'No fue posible emitir el certificado.' });
    }
  });

  app.post('/api/certificates/bulk', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      if (!isLeadershipTier(me.accessTier) && !userHasPermission(me, 'plan_trabajo.crear')) {
        sendPermissionDenied(res, 'plan_trabajo.crear');
        return;
      }
      const body = req.body || {};
      const uids: string[] = Array.isArray(body.recipientUids)
        ? Array.from(new Set(body.recipientUids.map((u: unknown) => String(u).trim()).filter(Boolean)))
        : [];
      const certType: CertificateType = VALID_CERT_TYPES.includes(body.certType)
        ? body.certType
        : 'participacion';
      const periodLabel = String(body.periodLabel || new Date().getFullYear()).trim().slice(0, 60);
      const onlyEligible = body.onlyEligible !== false;

      const eligibilityList = await computeCertificateEligibility();
      const targets =
        uids.length > 0
          ? eligibilityList.filter((e) => uids.includes(e.uid))
          : eligibilityList.filter((e) => (onlyEligible ? e.eligible : true));

      if (targets.length === 0) {
        res.status(400).json({ error: 'No hay consejeros seleccionados o elegibles para certificar.' });
        return;
      }

      const defaultTitles: Record<CertificateType, string> = {
        participacion: `Certificado de Participación Activa CMJ Flandes (${periodLabel})`,
        asistencia: `Certificado de Asistencia y Compromiso Plenario (${periodLabel})`,
        mesa_directiva: `Certificado de Ejercicio en Mesa Directiva CMJ (${periodLabel})`,
        coordinacion: `Certificado de Coordinación de Comisión (${periodLabel})`,
        gestion: `Certificado de Gestión y Cumplimiento del Plan de Trabajo (${periodLabel})`,
      };
      const baseTitle = typeof body.title === 'string' && body.title.trim() ? body.title.trim().slice(0, 180) : defaultTitles[certType];

      const created: Array<Record<string, unknown>> = [];
      for (const target of targets) {
        const id = newId('cert');
        const verificationCode = buildCertificateVerificationCode(periodLabel);
        const summary = `Certifica que ${target.fullName}, en calidad de ${target.roleLabel}, ejerció representación juvenil ante el Consejo Municipal de Juventudes de Flandes, Tolima durante el período ${periodLabel}.`;

        const [inserted] = await db
          .insert(certificates)
          .values({
            id,
            verificationCode,
            recipientUid: target.uid,
            recipientName: target.fullName,
            recipientRole: target.roleLabel,
            commissionId: target.commissionId,
            commissionName: target.commissionName,
            periodLabel,
            certType,
            title: baseTitle,
            summary,
            metrics: target.metrics,
            issuedByUid: me.uid,
            issuedByName: me.fullName,
            revoked: false,
            revokeReason: '',
            revokedAt: '',
          })
          .returning();

        created.push({
          ...inserted,
          issuedAt: inserted.issuedAt ? new Date(inserted.issuedAt).toISOString() : new Date().toISOString(),
        });

        if (target.uid !== me.uid) {
          await createPortalNotification({
            userUid: target.uid,
            type: 'certificado_emitido',
            title: 'Nuevo certificado oficial emitido',
            message: `Se emitió tu certificado "${baseTitle}" (código ${verificationCode}).`,
            linkModule: 'plan_trabajo',
            relatedId: id,
          });
        }
      }

      await logServerAudit(
        me,
        `Emisión masiva de ${created.length} certificados (${periodLabel})`,
        'Plan de Trabajo y Certificados',
        baseTitle
      );

      res.json({ ok: true, count: created.length, certificates: created });
    } catch (error) {
      console.error('POST /api/certificates/bulk error:', error);
      res.status(500).json({ error: 'No fue posible realizar la emisión masiva.' });
    }
  });

  app.post('/api/certificates/:id/revoke', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      if (!isLeadershipTier(me.accessTier) && !userHasPermission(me, 'plan_trabajo.crear')) {
        sendPermissionDenied(res, 'plan_trabajo.crear');
        return;
      }
      const id = String(req.params.id);
      const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim().slice(0, 400) : '';
      if (reason.length < 5) {
        res.status(400).json({ error: 'Indica el motivo de anulación o revocación (mínimo 5 caracteres).' });
        return;
      }
      const [existing] = await db.select().from(certificates).where(eq(certificates.id, id)).limit(1);
      if (!existing) {
        res.status(404).json({ error: 'Certificado no encontrado.' });
        return;
      }
      const nowIso = new Date().toISOString();
      await db
        .update(certificates)
        .set({
          revoked: true,
          revokeReason: reason,
          revokedAt: nowIso,
        })
        .where(eq(certificates.id, id));

      if (existing.recipientUid !== me.uid) {
        await createPortalNotification({
          userUid: existing.recipientUid,
          type: 'certificado_emitido',
          title: `Certificado ${existing.verificationCode} revocado`,
          message: `${me.fullName} revocó el certificado "${existing.title}": ${reason}`,
          linkModule: 'plan_trabajo',
          relatedId: id,
        });
      }

      await logServerAudit(
        me,
        `Revocó certificado ${existing.verificationCode}`,
        'Plan de Trabajo y Certificados',
        `${existing.recipientName} · ${reason}`
      );
      res.json({ ok: true, revokedAt: nowIso });
    } catch (error) {
      console.error('POST /api/certificates/:id/revoke error:', error);
      res.status(500).json({ error: 'No fue posible revocar el certificado.' });
    }
  });
}
