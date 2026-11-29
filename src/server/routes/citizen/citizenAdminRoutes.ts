import express from 'express';
import { desc, eq } from 'drizzle-orm';
import { db } from '../../../db/index.ts';
import {
  citizenAccounts,
  citizenPortalConfig,
  citizenTokens,
  mediaFiles,
} from '../../../db/schema.ts';
import {
  type AuthedRequest,
  logServerAudit,
  requireAuth,
  requireLeader,
} from '../../helpers.ts';
import { sendCitizenAccountStatusEmail } from '../../services/mailer.ts';
import {
  DEFAULT_QUICK_REPLIES,
  ensureCitizenPortalConfig,
} from '../../services/citizenConfig.ts';
import { sanitizePlainText } from '../../services/chatMediaValidation.ts';
import type { ChatQuickReply, CitizenStatus } from '../../../types/cmj.ts';
import { serializeCitizenAccount } from './citizenHelpers.ts';

export function registerCitizenAdminRoutes(app: express.Express) {
  app.get('/api/admin/citizens', requireAuth, requireLeader, async (req: AuthedRequest, res) => {
    try {
      const statusFilter = String(req.query.status || 'todas').trim().toLowerCase();
      const q = String(req.query.q || '').trim().toLowerCase();

      const allRows = await db
        .select()
        .from(citizenAccounts)
        .orderBy(desc(citizenAccounts.createdAt));

      const counts: Record<string, number> = {
        todas: allRows.length,
        verificando_correo: 0,
        pendiente: 0,
        aprobada: 0,
        rechazada: 0,
        suspendida: 0,
        eliminada: 0,
      };
      for (const r of allRows) {
        counts[r.status] = (counts[r.status] || 0) + 1;
      }

      const filtered = allRows
        .filter((r) => (statusFilter === 'todas' ? true : r.status === statusFilter))
        .filter((r) => {
          if (!q) return true;
          return (
            r.fullName.toLowerCase().includes(q) ||
            r.email.toLowerCase().includes(q) ||
            r.neighborhoodOrSchool.toLowerCase().includes(q) ||
            r.occupation.toLowerCase().includes(q)
          );
        })
        .map(serializeCitizenAccount);

      res.json({ accounts: filtered, counts });
    } catch (error) {
      console.error('GET /api/admin/citizens error:', error);
      res.status(500).json({ error: 'No fue posible consultar las cuentas ciudadanas.' });
    }
  });

  app.patch('/api/admin/citizens/:uid/status', requireAuth, requireLeader, async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const targetUid = String(req.params.uid || '').trim();
      const nextStatus = String(req.body?.status || '').trim() as CitizenStatus;
      const reason = sanitizePlainText(req.body?.reason || '', 500);

      if (!['aprobada', 'rechazada', 'suspendida'].includes(nextStatus)) {
        res.status(400).json({ error: 'Estado de moderación inválido.' });
        return;
      }
      if ((nextStatus === 'rechazada' || nextStatus === 'suspendida') && reason.length < 4) {
        res.status(400).json({
          error: 'Debes indicar un motivo claro para rechazar o suspender la cuenta.',
        });
        return;
      }

      const [acc] = await db
        .select()
        .from(citizenAccounts)
        .where(eq(citizenAccounts.uid, targetUid))
        .limit(1);
      if (!acc || acc.deletedAt || acc.status === 'eliminada') {
        res.status(404).json({ error: 'Cuenta ciudadana no encontrada o ya eliminada.' });
        return;
      }
      const portalConfig = await ensureCitizenPortalConfig();
      if (nextStatus === 'aprobada' && portalConfig.requireEmailVerification && !acc.emailVerified) {
        res.status(400).json({
          error: 'El ciudadano aún no ha verificado su correo electrónico.',
        });
        return;
      }

      const nowIso = new Date().toISOString();
      await db
        .update(citizenAccounts)
        .set({
          status: nextStatus,
          rejectionReason: nextStatus === 'rechazada' ? reason : acc.rejectionReason,
          suspensionReason:
            nextStatus === 'suspendida' ? reason : nextStatus === 'aprobada' ? '' : acc.suspensionReason,
          reviewedByUid: me.uid,
          reviewedByName: `${me.fullName} (${me.roleLabel})`,
          reviewedAt: nowIso,
          updatedAt: new Date(),
        })
        .where(eq(citizenAccounts.uid, targetUid));

      const actionLabel =
        nextStatus === 'aprobada'
          ? 'Activó/Reactivó cuenta ciudadana'
          : nextStatus === 'rechazada'
          ? 'Deshabilitó cuenta ciudadana'
          : 'Suspendió cuenta ciudadana';
      await logServerAudit(me, actionLabel, 'Cuentas Ciudadanas', `${acc.fullName} (${acc.email})`);

      sendCitizenAccountStatusEmail({
        to: acc.email,
        fullName: acc.fullName,
        status: nextStatus as 'aprobada' | 'rechazada' | 'suspendida',
        reason,
      }).catch((err) => console.error('Citizen status email error:', err));

      const [updated] = await db
        .select()
        .from(citizenAccounts)
        .where(eq(citizenAccounts.uid, targetUid))
        .limit(1);

      res.json({ ok: true, account: serializeCitizenAccount(updated || acc) });
    } catch (error) {
      console.error('PATCH /api/admin/citizens/:uid/status error:', error);
      res.status(500).json({ error: 'No fue posible actualizar el estado de la cuenta ciudadana.' });
    }
  });

  app.delete('/api/admin/citizens/:uid', requireAuth, requireLeader, async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const targetUid = String(req.params.uid || '').trim();
      const reason = sanitizePlainText(req.body?.reason || 'Eliminación administrativa', 400);

      const [acc] = await db
        .select()
        .from(citizenAccounts)
        .where(eq(citizenAccounts.uid, targetUid))
        .limit(1);
      if (!acc) {
        res.status(404).json({ error: 'Cuenta ciudadana no encontrada.' });
        return;
      }

      const nowIso = new Date().toISOString();
      const shortId = acc.uid.slice(-6);
      if (acc.photoMediaId) {
        await db.delete(mediaFiles).where(eq(mediaFiles.id, acc.photoMediaId)).catch(() => undefined);
      }

      await Promise.all([
        db.delete(citizenTokens).where(eq(citizenTokens.citizenUid, acc.uid)),
        db
          .update(citizenAccounts)
          .set({
            fullName: `Ciudadano eliminado (${shortId})`,
            email: `deleted_${acc.uid}_${Date.now()}@anonymized.local`,
            phone: '',
            occupation: 'Cuenta eliminada',
            neighborhoodOrSchool: '',
            photoUrl: '',
            photoMediaId: '',
            guardianName: '',
            guardianPhoneOrId: '',
            guardianAuthorized: false,
            status: 'eliminada',
            rejectionReason: reason,
            reviewedByUid: me.uid,
            reviewedByName: `${me.fullName} (${me.roleLabel})`,
            reviewedAt: nowIso,
            deletedAt: nowIso,
            updatedAt: new Date(),
          })
          .where(eq(citizenAccounts.uid, acc.uid)),
      ]);

      await logServerAudit(me, 'Eliminó cuenta ciudadana', 'Cuentas Ciudadanas', `${acc.fullName} (${reason})`);
      res.json({ ok: true });
    } catch (error) {
      console.error('DELETE /api/admin/citizens/:uid error:', error);
      res.status(500).json({ error: 'No fue posible eliminar la cuenta ciudadana.' });
    }
  });

  app.get('/api/admin/citizen-config', requireAuth, requireLeader, async (_req, res) => {
    try {
      const config = await ensureCitizenPortalConfig();
      res.json({ config });
    } catch (error) {
      console.error('GET /api/admin/citizen-config error:', error);
      res.status(500).json({ error: 'No fue posible cargar la configuración legal.' });
    }
  });

  app.put('/api/admin/citizen-config', requireAuth, requireLeader, async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const current = await ensureCitizenPortalConfig();
      const b = req.body || {};

      const daysGeneral = Math.max(1, Math.min(60, Number(b.daysGeneral ?? current.daysGeneral) || 15));
      const daysDocuments = Math.max(1, Math.min(60, Number(b.daysDocuments ?? current.daysDocuments) || 10));
      const daysConsultations = Math.max(
        1,
        Math.min(90, Number(b.daysConsultations ?? current.daysConsultations) || 30)
      );
      const showSeenToCitizen =
        typeof b.showSeenToCitizen === 'boolean' ? b.showSeenToCitizen : current.showSeenToCitizen;
      const requireEmailVerification =
        typeof b.requireEmailVerification === 'boolean'
          ? b.requireEmailVerification
          : current.requireEmailVerification;
      const legalNoticeRegister = sanitizePlainText(
        b.legalNoticeRegister ?? current.legalNoticeRegister,
        2500
      );
      const legalNoticeMailbox = sanitizePlainText(
        b.legalNoticeMailbox ?? current.legalNoticeMailbox,
        2500
      );
      const legalNoticeChat = sanitizePlainText(b.legalNoticeChat ?? current.legalNoticeChat, 1500);
      const dataPolicyText = sanitizePlainText(b.dataPolicyText ?? current.dataPolicyText, 3000);
      const reviewedByLegal =
        typeof b.reviewedByLegal === 'boolean' ? b.reviewedByLegal : current.reviewedByLegal;
      const legalReviewNote = sanitizePlainText(b.legalReviewNote ?? current.legalReviewNote, 500);

      let quickReplies: ChatQuickReply[] = current.quickReplies || DEFAULT_QUICK_REPLIES;
      if (Array.isArray(b.quickReplies)) {
        quickReplies = b.quickReplies
          .slice(0, 20)
          .map((item: { id?: string; label?: string; body?: string }, idx: number) => ({
            id: sanitizePlainText(item?.id || `qr_${idx + 1}`, 40) || `qr_${idx + 1}`,
            label: sanitizePlainText(item?.label || 'Plantilla', 80),
            body: sanitizePlainText(item?.body || '', 1500),
          }))
          .filter((item: ChatQuickReply) => item.label && item.body);
      }

      await db
        .update(citizenPortalConfig)
        .set({
          daysGeneral,
          daysDocuments,
          daysConsultations,
          showSeenToCitizen,
          requireEmailVerification,
          legalNoticeRegister,
          legalNoticeMailbox,
          legalNoticeChat,
          dataPolicyText,
          quickReplies,
          reviewedByLegal,
          legalReviewNote,
          updatedByUid: me.uid,
          updatedByName: `${me.fullName} (${me.roleLabel})`,
          updatedAt: new Date(),
        })
        .where(eq(citizenPortalConfig.id, 'default'));

      await logServerAudit(
        me,
        'Actualizó configuración legal y plantillas ciudadanas',
        'Cuentas Ciudadanas',
        `Plazos ${daysGeneral}/${daysDocuments}/${daysConsultations} · Visto: ${showSeenToCitizen ? 'Sí' : 'No'} · Verif. correo: ${requireEmailVerification ? 'Sí' : 'No'}`
      );

      const updated = await ensureCitizenPortalConfig();
      res.json({ ok: true, config: updated });
    } catch (error) {
      console.error('PUT /api/admin/citizen-config error:', error);
      res.status(500).json({ error: 'No fue posible guardar la configuración legal.' });
    }
  });
}
