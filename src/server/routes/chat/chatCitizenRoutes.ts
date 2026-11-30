import express from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../../../db/index.ts';
import {
  chatMembers,
  citizenAccounts,
  citizenCases,
  commissions,
  contactMessages,
  publicCouncilors,
  users,
} from '../../../db/schema.ts';
import {
  type AuthedRequest,
  createPortalNotification,
  logServerAudit,
  requireAuth,
  requirePermission,
} from '../../helpers.ts';
import { isLeadershipTier } from '../../security.ts';
import type { CitizenCaseStatus } from '../../../types/cmj.ts';
import { canUserAccessCitizenCase } from './chatHelpers.ts';

export function registerChatCitizenRoutes(app: express.Express) {
  app.patch(
    '/api/chat/citizen-cases/:caseId/status',
    requireAuth,
    requirePermission('chat.usar'),
    async (req: AuthedRequest, res) => {
      try {
        const me = req.authUser!;
        const caseId = String(req.params.caseId || '').trim();
        const nextStatus = String(req.body?.status || '').trim() as CitizenCaseStatus;

        if (!['recibido', 'en_tramite', 'respondido', 'cerrado'].includes(nextStatus)) {
          res.status(400).json({ error: 'Estado de caso ciudadano inválido.' });
          return;
        }

        const [cCase] = await db
          .select()
          .from(citizenCases)
          .where(eq(citizenCases.id, caseId))
          .limit(1);
        if (!cCase) {
          res.status(404).json({ error: 'Caso ciudadano no encontrado.' });
          return;
        }
        if (!canUserAccessCitizenCase(me.uid, me.accessTier, cCase)) {
          res.status(403).json({ error: 'No tienes permiso para gestionar este caso ciudadano.' });
          return;
        }

        const now = new Date();
        const nowIso = now.toISOString();
        const closing = nextStatus === 'cerrado';

        await db
          .update(citizenCases)
          .set({
            status: nextStatus,
            assignedUid: cCase.assignedUid || me.uid,
            assignedName: cCase.assignedUid ? cCase.assignedName : me.fullName,
            closedAt: closing ? nowIso : '',
            closedByUid: closing ? me.uid : '',
            closedByName: closing ? `${me.fullName} (${me.roleLabel})` : '',
            updatedAt: now,
          })
          .where(eq(citizenCases.id, caseId));

        if (cCase.radicado) {
          const legacyStatus =
            nextStatus === 'cerrado' || nextStatus === 'respondido'
              ? 'respondido'
              : nextStatus === 'en_tramite'
              ? 'en_proceso'
              : 'nuevo';
          await db
            .update(contactMessages)
            .set({ status: legacyStatus })
            .where(eq(contactMessages.radicado, cCase.radicado))
            .catch(() => undefined);
        }

        if (cCase.citizenUid && nextStatus !== cCase.status) {
          const [citAcc] = await db
            .select({ notifyOnStatus: citizenAccounts.notifyOnStatus })
            .from(citizenAccounts)
            .where(eq(citizenAccounts.uid, cCase.citizenUid))
            .limit(1);
          if (!citAcc || citAcc.notifyOnStatus !== false) {
            const statusLabels: Record<CitizenCaseStatus, string> = {
              recibido: 'Recibido',
              en_tramite: 'En trámite',
              respondido: 'Respondido',
              cerrado: 'Cerrado',
            };
            await createPortalNotification({
              userUid: cCase.citizenUid,
              type: 'ciudadano_estado',
              title: `Actualización en ${cCase.radicado}`,
              message: `Tu solicitud "${cCase.subject}" pasó a estado: ${statusLabels[nextStatus]}.`,
              linkModule: 'ciudadano',
              relatedId: cCase.id,
            });
          }
        }

        await logServerAudit(
          me,
          `Cambió estado de caso ciudadano a "${nextStatus}"`,
          'Chat Ciudadano',
          `${cCase.radicado} · ${cCase.citizenName}`
        );

        res.json({ ok: true, status: nextStatus });
      } catch (error) {
        console.error('PATCH /api/chat/citizen-cases/:caseId/status error:', error);
        res.status(500).json({ error: 'No se pudo actualizar el estado del caso.' });
      }
    }
  );

  app.patch(
    '/api/chat/citizen-cases/:caseId/reassign',
    requireAuth,
    requirePermission('chat.usar'),
    async (req: AuthedRequest, res) => {
      try {
        const me = req.authUser!;
        const caseId = String(req.params.caseId || '').trim();
        const targetUid = String(req.body?.targetUid || '').trim();
        const targetCommissionId = String(req.body?.targetCommissionId || '').trim();

        const [cCase] = await db
          .select()
          .from(citizenCases)
          .where(eq(citizenCases.id, caseId))
          .limit(1);
        if (!cCase) {
          res.status(404).json({ error: 'Caso ciudadano no encontrado.' });
          return;
        }
        if (!canUserAccessCitizenCase(me.uid, me.accessTier, cCase)) {
          res.status(403).json({ error: 'No tienes permiso para reasignar este caso.' });
          return;
        }

        const [activeUsers, pubRows, commRows] = await Promise.all([
          db.select().from(users).where(eq(users.active, true)),
          db.select().from(publicCouncilors).where(eq(publicCouncilors.active, true)),
          db.select().from(commissions),
        ]);
        const pubMap = new Map(pubRows.map((p) => [p.uid, p]));
        const commMap = new Map(commRows.map((c) => [c.id, c]));

        let assignedUid = '';
        let assignedName = '';
        let assignedCommissionId = '';
        const newMemberUids = new Set<string>(
          activeUsers.filter((u) => isLeadershipTier(u.accessTier)).map((u) => u.uid)
        );

        if (targetUid) {
          const targetUser = activeUsers.find((u) => u.uid === targetUid);
          if (!targetUser) {
            res.status(404).json({ error: 'El consejero destinatario no está activo.' });
            return;
          }
          assignedUid = targetUser.uid;
          assignedName = pubMap.get(targetUser.uid)?.fullName || targetUser.roleLabel;
          assignedCommissionId = targetUser.commissionId || '';
          newMemberUids.add(targetUser.uid);
        } else if (targetCommissionId) {
          const comm = commMap.get(targetCommissionId);
          if (!comm) {
            res.status(404).json({ error: 'Comisión no encontrada.' });
            return;
          }
          assignedCommissionId = comm.id;
          assignedName = comm.name;
          if (comm.coordinatorUid) {
            assignedUid = comm.coordinatorUid;
            newMemberUids.add(comm.coordinatorUid);
          }
          for (const u of activeUsers) {
            if (u.commissionId === comm.id) {
              newMemberUids.add(u.uid);
            }
          }
        } else {
          res.status(400).json({ error: 'Selecciona un consejero o comisión para reasignar el caso.' });
          return;
        }

        await db
          .update(citizenCases)
          .set({
            targetType: targetUid ? 'councilor' : 'board',
            targetUid: targetUid || '',
            assignedUid,
            assignedName,
            assignedCommissionId,
            status: cCase.status === 'recibido' ? 'en_tramite' : cCase.status,
            updatedAt: new Date(),
          })
          .where(eq(citizenCases.id, caseId));

        for (const mUid of newMemberUids) {
          const u = activeUsers.find((x) => x.uid === mUid);
          await db
            .insert(chatMembers)
            .values({
              roomId: cCase.roomId,
              uid: mUid,
              role: u && isLeadershipTier(u.accessTier) ? 'admin' : 'member',
            })
            .onConflictDoNothing();
        }

        for (const mUid of newMemberUids) {
          if (mUid === me.uid) continue;
          if (assignedUid && mUid !== assignedUid && !targetCommissionId) continue;
          await createPortalNotification({
            userUid: mUid,
            type: 'ciudadano_mensaje',
            title: `Caso ciudadano ${cCase.radicado} reasignado`,
            message: `${me.fullName} asignó el caso "${cCase.subject}" a ${assignedName}.`,
            linkModule: 'chat',
            relatedId: cCase.roomId,
          });
        }

        await logServerAudit(
          me,
          `Reasignó caso ciudadano a ${assignedName}`,
          'Chat Ciudadano',
          `${cCase.radicado} · ${cCase.citizenName}`
        );

        res.json({ ok: true, assignedUid, assignedName, assignedCommissionId });
      } catch (error) {
        console.error('PATCH /api/chat/citizen-cases/:caseId/reassign error:', error);
        res.status(500).json({ error: 'No fue posible reasignar el caso ciudadano.' });
      }
    }
  );
}
