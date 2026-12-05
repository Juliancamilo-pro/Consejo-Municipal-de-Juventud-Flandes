import crypto from 'node:crypto';
import type express from 'express';
import { desc, eq, inArray, ne } from 'drizzle-orm';
import { GoogleGenAI, Type } from '@google/genai';
import { db } from '../../db/index.ts';
import {
  actas,
  attendanceHistory,
  attendanceRecords,
  commissions,
  commitments,
  publicCouncilors,
  sessionAgendaProposals,
  sessions,
  users,
  votes,
} from '../../db/schema.ts';
import {
  computeSessionQuorum,
  formatActaAttendanceSummary,
  getEffectiveAttendanceMap,
  isAttendanceStatus,
} from '../../lib/attendanceUtils.ts';
import {
  mapSignaturesToInstitutionalSlots,
} from '../../lib/actasLogic.ts';
import type {
  ActaPublicVisibility,
  ActaSectionKey,
  ActaSignature,
  ActaTemplateType,
  AttendanceChannel,
  AttendanceStatus,
  PublicCouncilor,
  RoleLabel,
} from '../../types/cmj.ts';
import {
  type AuthedRequest,
  createPortalNotification,
  isSafeUrl,
  logServerAudit,
  newId,
  requireAuth,
  requirePermission,
  sendPermissionDenied,
  userHasPermission,
} from '../helpers.ts';

const VALID_TEMPLATES: ActaTemplateType[] = [
  'plenaria_ordinaria',
  'extraordinaria',
  'comision',
  'mesa_directiva',
  'correccion',
];

const VALID_ACTA_STATUSES = ['borrador', 'revision', 'aprobada', 'firmada', 'archivada'] as const;
const VALID_PUBLIC_VISIBILITY: ActaPublicVisibility[] = ['oculto', 'publicado', 'programado'];
const VALID_SECTIONS: ActaSectionKey[] = [
  'general',
  'quorum',
  'agenda',
  'development',
  'propositions',
  'commitmentsSummary',
  'closingNotes',
];

export function computeActaVerificationHash(acta: {
  id: string;
  consecutive: string;
  title: string;
  meetingDate: string;
  agenda: string;
  development: string;
  propositions: string;
  commitmentsSummary: string;
  closingNotes?: string;
}): string {
  return crypto
    .createHash('sha256')
    .update(
      [
        acta.id,
        acta.consecutive,
        acta.title,
        acta.meetingDate,
        acta.agenda,
        acta.development,
        acta.propositions,
        acta.commitmentsSummary,
        acta.closingNotes || '',
      ].join('|')
    )
    .digest('hex')
    .slice(0, 24)
    .toUpperCase();
}

async function generateGaplessConsecutive(year: number): Promise<string> {
  const existing = await db
    .select({ consecutive: actas.consecutive })
    .from(actas)
    .where(eq(actas.year, year));

  let maxNum = 0;
  const usedStrings = new Set(existing.map((r) => r.consecutive.trim().toUpperCase()));
  for (const row of existing) {
    const match =
      row.consecutive.match(/Acta\s*No\.?\s*(\d+)/i) ||
      row.consecutive.match(/^\s*(\d+)/) ||
      row.consecutive.match(/(\d{2,4})/);
    if (match) {
      const parsed = Number.parseInt(match[1], 10);
      if (Number.isFinite(parsed) && parsed > maxNum) {
        maxNum = parsed;
      }
    }
  }

  let candidateNum = maxNum + 1;
  let candidate = `Acta No. ${String(candidateNum).padStart(3, '0')} de ${year}`;
  while (usedStrings.has(candidate.toUpperCase())) {
    candidateNum += 1;
    candidate = `Acta No. ${String(candidateNum).padStart(3, '0')} de ${year}`;
  }
  return candidate;
}

async function upsertAttendanceAndHistory(params: {
  sessionId: string;
  uid: string;
  previousStatus: string;
  newStatus: AttendanceStatus;
  channel: AttendanceChannel;
  actorUid: string;
  actorName: string;
  reason?: string;
  checkInAt?: string;
}) {
  const nowIso = new Date().toISOString();
  const cleanReason = (params.reason || '').trim().slice(0, 400);
  await db
    .insert(attendanceRecords)
    .values({
      id: `${params.sessionId}:${params.uid}`,
      sessionId: params.sessionId,
      uid: params.uid,
      status: params.newStatus,
      channel: params.channel,
      checkInAt: params.checkInAt || (params.channel === 'qr' ? nowIso : ''),
      recordedByUid: params.actorUid,
      recordedByName: params.actorName,
      reason: cleanReason,
    })
    .onConflictDoUpdate({
      target: [attendanceRecords.sessionId, attendanceRecords.uid],
      set: {
        status: params.newStatus,
        channel: params.channel,
        checkInAt: params.checkInAt || (params.channel === 'qr' ? nowIso : ''),
        recordedByUid: params.actorUid,
        recordedByName: params.actorName,
        reason: cleanReason,
        updatedAt: new Date(),
      },
    });

  if (params.previousStatus !== params.newStatus || cleanReason.length > 0) {
    await db.insert(attendanceHistory).values({
      id: newId('ahist'),
      sessionId: params.sessionId,
      uid: params.uid,
      previousStatus: params.previousStatus,
      newStatus: params.newStatus,
      channel: params.channel,
      actorUid: params.actorUid,
      actorName: params.actorName,
      reason: cleanReason,
    });
  }
}

export function registerSessionsAndActasRoutes(app: express.Express) {
  app.post('/api/sessions', requireAuth, requirePermission('sesiones.crear'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const {
        title,
        sessionType,
        commissionId,
        dateIso,
        timeRange,
        location,
        agenda,
        checkInCode,
        quorumRequired,
        checkInDurationMinutes,
        lateAfterMinutes,
      } = req.body || {};
      if (!title || !dateIso || !location) {
        res.status(400).json({ error: 'Título, fecha y lugar son obligatorios.' });
        return;
      }
      const now = Date.now();
      const mins = Math.max(5, Math.min(720, Number(checkInDurationMinutes || 120)));
      const lateMins = Math.max(5, Math.min(120, Number(lateAfterMinutes || 15)));
      const id = newId('sess');
      const cleanTitle = String(title).trim().slice(0, 180);

      await db.insert(sessions).values({
        id,
        title: cleanTitle,
        sessionType: String(sessionType || 'Ordinaria').slice(0, 64),
        commissionId: typeof commissionId === 'string' ? commissionId.trim().slice(0, 64) : '',
        dateIso: String(dateIso).slice(0, 40),
        timeRange: String(timeRange || '').slice(0, 64),
        location: String(location).trim().slice(0, 160),
        agenda: String(agenda || '').slice(0, 2000),
        status: 'programada',
        startedAt: '',
        lateAfterMinutes: lateMins,
        actaUrl: '',
        attendance: {},
        excuses: {},
        checkInCode: String(checkInCode || crypto.randomBytes(3).toString('hex').toUpperCase()).slice(0, 16),
        checkInExpiresAt: new Date(now + mins * 60_000).toISOString(),
        qrRotatedAt: new Date(now).toISOString(),
        quorumRequired: Math.max(1, Number(quorumRequired || 1)),
        createdByUid: me.uid,
      });

      const activeUsers = await db.select({ uid: users.uid }).from(users).where(eq(users.active, true));
      await Promise.all(
        activeUsers
          .filter((u) => u.uid !== me.uid)
          .map((u) =>
            createPortalNotification({
              userUid: u.uid,
              type: 'sesion_convocada',
              title: 'Nueva sesión convocada',
              message: `${me.fullName} convocó "${cleanTitle}" para el ${String(dateIso).slice(0, 40)} en ${String(location).trim().slice(0, 80)}.`,
              linkModule: 'sesiones',
              relatedId: id,
            })
          )
      );

      await logServerAudit(me, 'Convocó nueva sesión', 'Sesiones', cleanTitle);
      res.json({ id, ok: true });
    } catch (error) {
      console.error('Session create failed:', error);
      res.status(500).json({ error: 'No fue posible convocar la sesión.' });
    }
  });

  app.patch('/api/sessions/:id', requireAuth, requirePermission('sesiones.editar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const id = String(req.params.id);
      const [existing] = await db.select().from(sessions).where(eq(sessions.id, id)).limit(1);
      if (!existing) {
        res.status(404).json({ error: 'Sesión no encontrada.' });
        return;
      }

      const body = req.body || {};
      const patch: Record<string, unknown> = { updatedAt: new Date() };
      if (['programada', 'en_curso', 'finalizada'].includes(body.status)) {
        patch.status = body.status;
        if (body.status === 'en_curso' && !existing.startedAt) {
          patch.startedAt = new Date().toISOString();
        }
      }
      if (typeof body.startedAt === 'string' && body.startedAt.trim()) {
        patch.startedAt = body.startedAt.trim().slice(0, 48);
      }
      if (typeof body.lateAfterMinutes === 'number' || typeof body.lateAfterMinutes === 'string') {
        const lm = Number(body.lateAfterMinutes);
        if (!Number.isNaN(lm)) patch.lateAfterMinutes = Math.max(5, Math.min(120, Math.round(lm)));
      }
      if (typeof body.commissionId === 'string') {
        patch.commissionId = body.commissionId.trim().slice(0, 64);
      }
      if (typeof body.title === 'string' && body.title.trim()) {
        patch.title = body.title.trim().slice(0, 180);
      }
      if (typeof body.sessionType === 'string' && body.sessionType.trim()) {
        patch.sessionType = body.sessionType.trim().slice(0, 64);
      }
      if (typeof body.dateIso === 'string' && body.dateIso.trim()) {
        patch.dateIso = body.dateIso.trim().slice(0, 40);
      }
      if (typeof body.timeRange === 'string') patch.timeRange = body.timeRange.trim().slice(0, 64);
      if (typeof body.location === 'string' && body.location.trim()) {
        patch.location = body.location.trim().slice(0, 160);
      }
      if (typeof body.quorumRequired === 'number' || typeof body.quorumRequired === 'string') {
        const q = Number(body.quorumRequired);
        if (!Number.isNaN(q) && q >= 1) patch.quorumRequired = Math.round(q);
      }
      if (typeof body.actaUrl === 'string' && (body.actaUrl === '' || isSafeUrl(body.actaUrl))) {
        patch.actaUrl = body.actaUrl;
      }
      if (typeof body.agenda === 'string') patch.agenda = body.agenda.slice(0, 2000);

      await db.update(sessions).set(patch).where(eq(sessions.id, id));
      if (patch.status && patch.status !== existing.status) {
        await logServerAudit(me, `Cambió estado de sesión a ${patch.status}`, 'Sesiones', existing.title);
      }
      res.json({ ok: true });
    } catch (error) {
      console.error('Session update failed:', error);
      res.status(500).json({ error: 'No fue posible actualizar la sesión.' });
    }
  });

  app.post('/api/sessions/:id/attendance', requireAuth, requirePermission('sesiones.asistencia_gestionar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const id = String(req.params.id);
      const { targetUid, status, reason } = req.body || {};
      if (!targetUid || !isAttendanceStatus(status)) {
        res.status(400).json({ error: 'Datos de asistencia inválidos.' });
        return;
      }
      const [sess] = await db.select().from(sessions).where(eq(sessions.id, id)).limit(1);
      if (!sess) {
        res.status(404).json({ error: 'Sesión no encontrada.' });
        return;
      }
      const cleanReason = String(reason || '').trim();
      if (sess.status === 'finalizada' && cleanReason.length < 5) {
        res.status(400).json({
          error: 'Esta sesión ya finalizó. Indica un motivo de corrección (mínimo 5 caracteres) para auditar el cambio.',
        });
        return;
      }

      const existingRecords = await db
        .select()
        .from(attendanceRecords)
        .where(eq(attendanceRecords.sessionId, id));
      const effectiveMap = getEffectiveAttendanceMap(
        { id: sess.id, attendance: sess.attendance as Record<string, AttendanceStatus> },
        existingRecords
      );
      const uidStr = String(targetUid);
      const prevStatus = effectiveMap[uidStr] || '';
      const nextAttendance = { ...(sess.attendance || {}), ...effectiveMap, [uidStr]: status };

      await upsertAttendanceAndHistory({
        sessionId: id,
        uid: uidStr,
        previousStatus: prevStatus,
        newStatus: status,
        channel: 'manual',
        actorUid: me.uid,
        actorName: me.fullName,
        reason: cleanReason || (sess.status === 'finalizada' ? 'Corrección post-cierre' : ''),
      });

      await db
        .update(sessions)
        .set({ attendance: nextAttendance, updatedAt: new Date() })
        .where(eq(sessions.id, id));

      if (sess.status === 'finalizada') {
        await logServerAudit(me, `Corrigió asistencia (${status}) en sesión finalizada`, 'Asistencias', `${sess.title} · ${uidStr}`);
      }
      res.json({ ok: true });
    } catch (error) {
      console.error('Attendance mark failed:', error);
      res.status(500).json({ error: 'No fue posible registrar asistencia.' });
    }
  });

  app.post('/api/sessions/:id/attendance-bulk', requireAuth, requirePermission('sesiones.asistencia_gestionar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const id = String(req.params.id);
      const { entries, reason } = req.body || {};
      if (!entries || typeof entries !== 'object') {
        res.status(400).json({ error: 'Envía el mapa de asistencias a actualizar.' });
        return;
      }
      const [sess] = await db.select().from(sessions).where(eq(sessions.id, id)).limit(1);
      if (!sess) {
        res.status(404).json({ error: 'Sesión no encontrada.' });
        return;
      }
      const cleanReason = String(reason || '').trim();
      if (sess.status === 'finalizada' && cleanReason.length < 5) {
        res.status(400).json({
          error: 'Esta sesión ya finalizó. Indica un motivo de corrección (mínimo 5 caracteres) para guardar cambios masivos.',
        });
        return;
      }

      const existingRecords = await db
        .select()
        .from(attendanceRecords)
        .where(eq(attendanceRecords.sessionId, id));
      const effectiveMap = getEffectiveAttendanceMap(
        { id: sess.id, attendance: sess.attendance as Record<string, AttendanceStatus> },
        existingRecords
      );
      const nextAttendance: Record<string, string> = { ...(sess.attendance || {}), ...effectiveMap };
      let changedCount = 0;

      for (const [uidKey, val] of Object.entries(entries as Record<string, unknown>)) {
        const strVal = String(val);
        if (isAttendanceStatus(strVal)) {
          const prevStatus = effectiveMap[uidKey] || '';
          nextAttendance[uidKey] = strVal;
          await upsertAttendanceAndHistory({
            sessionId: id,
            uid: uidKey,
            previousStatus: prevStatus,
            newStatus: strVal,
            channel: 'manual',
            actorUid: me.uid,
            actorName: me.fullName,
            reason: cleanReason || 'Registro masivo de asistencia',
          });
          if (prevStatus !== strVal) changedCount += 1;
        }
      }

      await db
        .update(sessions)
        .set({ attendance: nextAttendance, updatedAt: new Date() })
        .where(eq(sessions.id, id));

      await logServerAudit(me, `Actualizó asistencia masiva (${changedCount} cambios)`, 'Asistencias', sess.title);
      res.json({ ok: true, changedCount });
    } catch (error) {
      console.error('Bulk attendance failed:', error);
      res.status(500).json({ error: 'No fue posible actualizar la asistencia masiva.' });
    }
  });

  app.post('/api/sessions/:id/rotate-code', requireAuth, requirePermission('sesiones.asistencia_gestionar'), async (req: AuthedRequest, res) => {
    try {
      const id = String(req.params.id);
      const mins = Math.max(5, Math.min(720, Number(req.body?.durationMinutes || 30)));
      const [sess] = await db.select().from(sessions).where(eq(sessions.id, id)).limit(1);
      if (!sess) {
        res.status(404).json({ error: 'Sesión no encontrada.' });
        return;
      }
      const now = Date.now();
      const nextCode = `CMJ-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
      const expiresAt = new Date(now + mins * 60_000).toISOString();
      const rotatedAt = new Date(now).toISOString();
      await db
        .update(sessions)
        .set({
          checkInCode: nextCode,
          checkInExpiresAt: expiresAt,
          qrRotatedAt: rotatedAt,
          updatedAt: new Date(),
        })
        .where(eq(sessions.id, id));
      await logServerAudit(req.authUser!, 'Rotó código QR de asistencia', 'Asistencias', sess.title);
      res.json({ ok: true, checkInCode: nextCode, checkInExpiresAt: expiresAt });
    } catch (error) {
      console.error('Rotate QR code failed:', error);
      res.status(500).json({ error: 'No se pudo rotar el código QR.' });
    }
  });

  app.post('/api/sessions/:id/excuse', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const id = String(req.params.id);
      const { targetUid, reason, attachmentUrl, attachmentName } = req.body || {};
      const canManageAtt = userHasPermission(me, 'sesiones.asistencia_gestionar');
      if (!canManageAtt && !userHasPermission(me, 'sesiones.autoregistro')) {
        sendPermissionDenied(res, 'sesiones.autoregistro');
        return;
      }
      const resolvedUid =
        canManageAtt && typeof targetUid === 'string' && targetUid.trim()
          ? targetUid.trim()
          : me.uid;

      const cleanReason = String(reason || '').trim();
      if (cleanReason.length < 4) {
        res.status(400).json({ error: 'Describe el motivo de la excusa (mínimo 4 caracteres).' });
        return;
      }
      const [sess] = await db.select().from(sessions).where(eq(sessions.id, id)).limit(1);
      if (!sess) {
        res.status(404).json({ error: 'Sesión no encontrada.' });
        return;
      }

      const safeAttachmentUrl =
        typeof attachmentUrl === 'string' && isSafeUrl(attachmentUrl) ? attachmentUrl : undefined;
      const nowIso = new Date().toISOString();
      const nextExcuses = {
        ...(sess.excuses || {}),
        [resolvedUid]: {
          reason: cleanReason.slice(0, 600),
          attachmentUrl: safeAttachmentUrl,
          attachmentName: typeof attachmentName === 'string' ? attachmentName.slice(0, 160) : undefined,
          submittedAt: nowIso,
          status: 'pendiente' as const,
        },
      };

      await db
        .update(sessions)
        .set({ excuses: nextExcuses, updatedAt: new Date() })
        .where(eq(sessions.id, id));

      const reviewers = await db
        .select({ uid: users.uid })
        .from(users)
        .where(inArray(users.roleLabel, ['Presidente', 'Vicepresidente', 'Secretario']));
      await Promise.all(
        reviewers
          .filter((r) => r.uid !== me.uid)
          .map((r) =>
            createPortalNotification({
              userUid: r.uid,
              type: 'excusa_recibida',
              title: 'Nueva excusa pendiente de revisión',
              message: `${me.fullName} radicó soporte de excusa para la sesión "${sess.title}".`,
              linkModule: 'sesiones',
              relatedId: id,
            })
          )
      );

      await logServerAudit(me, 'Radicó excusa de inasistencia (pendiente)', 'Asistencias', sess.title);
      res.json({ ok: true, status: 'pendiente' });
    } catch (error) {
      console.error('Submit excuse failed:', error);
      res.status(500).json({ error: 'No fue posible registrar la excusa.' });
    }
  });

  app.post(
    '/api/sessions/:id/excuses/:targetUid/decide',
    requireAuth,
    requirePermission('sesiones.asistencia_gestionar'),
    async (req: AuthedRequest, res) => {
      try {
        const me = req.authUser!;
        const id = String(req.params.id);
        const targetUid = String(req.params.targetUid);
        const decision = String(req.body?.decision || '');
        const reviewNote = String(req.body?.reviewNote || '').trim().slice(0, 400);

        if (decision !== 'aprobada' && decision !== 'rechazada') {
          res.status(400).json({ error: 'La decisión debe ser aprobada o rechazada.' });
          return;
        }

        const [sess] = await db.select().from(sessions).where(eq(sessions.id, id)).limit(1);
        if (!sess) {
          res.status(404).json({ error: 'Sesión no encontrada.' });
          return;
        }
        const existingExcuse = (sess.excuses || {})[targetUid];
        if (!existingExcuse) {
          res.status(404).json({ error: 'No existe una excusa radicada para ese consejero.' });
          return;
        }

        const nowIso = new Date().toISOString();
        const nextExcuses = {
          ...(sess.excuses || {}),
          [targetUid]: {
            ...existingExcuse,
            status: decision as 'aprobada' | 'rechazada',
            reviewedByUid: me.uid,
            reviewedByName: me.fullName,
            reviewedAt: nowIso,
            reviewNote: reviewNote || undefined,
          },
        };

        const existingRecords = await db
          .select()
          .from(attendanceRecords)
          .where(eq(attendanceRecords.sessionId, id));
        const effectiveMap = getEffectiveAttendanceMap(
          { id: sess.id, attendance: sess.attendance as Record<string, AttendanceStatus> },
          existingRecords
        );
        const prevStatus = effectiveMap[targetUid] || '';
        const nextAttendance: Record<string, string> = { ...(sess.attendance || {}), ...effectiveMap };

        let resolvedNewStatus: AttendanceStatus | null = null;
        if (decision === 'aprobada') {
          resolvedNewStatus = 'excusa';
        } else if (!prevStatus || prevStatus === 'excusa') {
          resolvedNewStatus = 'ausente';
        }

        if (resolvedNewStatus) {
          nextAttendance[targetUid] = resolvedNewStatus;
          await upsertAttendanceAndHistory({
            sessionId: id,
            uid: targetUid,
            previousStatus: prevStatus,
            newStatus: resolvedNewStatus,
            channel: 'excuse',
            actorUid: me.uid,
            actorName: me.fullName,
            reason:
              reviewNote ||
              (decision === 'aprobada' ? 'Excusa formal aprobada' : 'Excusa rechazada por Secretaría/Mesa'),
          });
        }

        await db
          .update(sessions)
          .set({
            excuses: nextExcuses,
            attendance: nextAttendance,
            updatedAt: new Date(),
          })
          .where(eq(sessions.id, id));

        await createPortalNotification({
          userUid: targetUid,
          type: 'excusa_decidida',
          title: decision === 'aprobada' ? 'Excusa aprobada' : 'Excusa rechazada',
          message:
            decision === 'aprobada'
              ? `${me.fullName} aprobó tu excusa para "${sess.title}"${reviewNote ? `: ${reviewNote}` : '.'}`
              : `${me.fullName} rechazó tu excusa para "${sess.title}"${reviewNote ? `: ${reviewNote}` : '.'}`,
          linkModule: 'sesiones',
          relatedId: id,
        });

        await logServerAudit(
          me,
          decision === 'aprobada' ? 'Aprobó excusa de sesión' : 'Rechazó excusa de sesión',
          'Asistencias',
          `${sess.title} · ${targetUid}`
        );

        res.json({ ok: true, decision, attendanceStatus: resolvedNewStatus || prevStatus });
      } catch (error) {
        console.error('Decide excuse failed:', error);
        res.status(500).json({ error: 'No fue posible resolver la excusa.' });
      }
    }
  );

  app.post('/api/sessions/:id/checkin', requireAuth, requirePermission('sesiones.autoregistro'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const id = String(req.params.id);
      const code = String(req.body?.code || '').trim().toUpperCase();
      const [sess] = await db.select().from(sessions).where(eq(sessions.id, id)).limit(1);
      if (!sess || sess.status === 'finalizada') {
        res.status(400).json({ error: 'La sesión no está abierta para registro.' });
        return;
      }
      if (!sess.checkInCode || sess.checkInCode.toUpperCase() !== code) {
        res.status(400).json({ error: 'El código de asistencia no coincide con la sesión.' });
        return;
      }
      if (sess.checkInExpiresAt && Date.now() > Date.parse(sess.checkInExpiresAt)) {
        res.status(400).json({
          error: 'El código de asistencia ha expirado. Solicita a Mesa Directiva generar uno nuevo.',
        });
        return;
      }

      const existingRecords = await db
        .select()
        .from(attendanceRecords)
        .where(eq(attendanceRecords.sessionId, id));
      const effectiveMap = getEffectiveAttendanceMap(
        { id: sess.id, attendance: sess.attendance as Record<string, AttendanceStatus> },
        existingRecords
      );
      const prevStatus = effectiveMap[me.uid];
      if (prevStatus === 'presente' || prevStatus === 'tarde') {
        res.status(400).json({ error: 'Ya registraste tu asistencia en esta sesión.' });
        return;
      }

      const lateMinutes = Math.max(5, Number(sess.lateAfterMinutes || 15));
      let resolvedStatus: AttendanceStatus = 'presente';
      if (sess.status === 'en_curso' && sess.startedAt) {
        const startedMs = Date.parse(sess.startedAt);
        if (!Number.isNaN(startedMs) && Date.now() - startedMs > lateMinutes * 60_000) {
          resolvedStatus = 'tarde';
        }
      }

      const nowIso = new Date().toISOString();
      const nextAttendance = { ...(sess.attendance || {}), ...effectiveMap, [me.uid]: resolvedStatus };

      await upsertAttendanceAndHistory({
        sessionId: id,
        uid: me.uid,
        previousStatus: prevStatus || '',
        newStatus: resolvedStatus,
        channel: 'qr',
        actorUid: me.uid,
        actorName: me.fullName,
        reason:
          resolvedStatus === 'tarde'
            ? `Auto-registro QR después de ${lateMinutes} min de iniciada la sesión`
            : 'Auto-registro QR a tiempo',
        checkInAt: nowIso,
      });

      await db
        .update(sessions)
        .set({ attendance: nextAttendance, updatedAt: new Date() })
        .where(eq(sessions.id, id));

      res.json({ ok: true, status: resolvedStatus, checkInAt: nowIso });
    } catch (error) {
      console.error('Check-in failed:', error);
      res.status(500).json({ error: 'No fue posible registrar tu asistencia.' });
    }
  });

  app.post('/api/sessions/:id/remind', requireAuth, requirePermission('sesiones.editar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const id = String(req.params.id);
      const [sess] = await db.select().from(sessions).where(eq(sessions.id, id)).limit(1);
      if (!sess) {
        res.status(404).json({ error: 'Sesión no encontrada.' });
        return;
      }
      if (sess.status === 'finalizada') {
        res.status(400).json({ error: 'No puedes enviar recordatorios para una sesión finalizada.' });
        return;
      }

      const [activeUsers, existingRecords] = await Promise.all([
        db.select({ uid: users.uid }).from(users).where(eq(users.active, true)),
        db.select().from(attendanceRecords).where(eq(attendanceRecords.sessionId, id)),
      ]);

      const effectiveMap = getEffectiveAttendanceMap(
        { id: sess.id, attendance: sess.attendance as Record<string, AttendanceStatus> },
        existingRecords
      );
      const targets = activeUsers.filter((u) => {
        const st = effectiveMap[u.uid];
        return st !== 'presente' && st !== 'tarde' && u.uid !== me.uid;
      });

      await Promise.all(
        targets.map((u) =>
          createPortalNotification({
            userUid: u.uid,
            type: 'sesion_recordatorio',
            title: 'Recordatorio de asistencia a sesión',
            message: `${me.fullName} te recuerda registrar asistencia o presentar excusa para "${sess.title}" (${sess.dateIso}${sess.timeRange ? ` · ${sess.timeRange}` : ''}).`,
            linkModule: 'sesiones',
            relatedId: id,
          })
        )
      );

      await logServerAudit(me, `Envió recordatorio de asistencia (${targets.length} avisos)`, 'Sesiones', sess.title);
      res.json({ ok: true, notifiedCount: targets.length });
    } catch (error) {
      console.error('Session remind failed:', error);
      res.status(500).json({ error: 'No fue posible enviar el recordatorio.' });
    }
  });

  app.get('/api/sessions/:id/history', requireAuth, requirePermission('sesiones.ver'), async (req, res) => {
    try {
      const id = String(req.params.id);
      const rows = await db
        .select()
        .from(attendanceHistory)
        .where(eq(attendanceHistory.sessionId, id))
        .orderBy(desc(attendanceHistory.createdAt));
      res.json({ history: rows });
    } catch (error) {
      console.error('Session history fetch failed:', error);
      res.status(500).json({ error: 'No fue posible cargar el historial de asistencia.' });
    }
  });

  app.delete('/api/sessions/:id', requireAuth, requirePermission('sesiones.eliminar'), async (req: AuthedRequest, res) => {
    try {
      const id = String(req.params.id);
      await db.delete(attendanceRecords).where(eq(attendanceRecords.sessionId, id));
      await db.delete(attendanceHistory).where(eq(attendanceHistory.sessionId, id));
      await db.delete(sessions).where(eq(sessions.id, id));
      await logServerAudit(req.authUser!, 'Eliminó sesión', 'Sesiones', id);
      res.json({ ok: true });
    } catch (error) {
      console.error('Session delete failed:', error);
      res.status(500).json({ error: 'No fue posible eliminar la sesión.' });
    }
  });

  app.post('/api/actas', requireAuth, requirePermission('actas.crear'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const body = req.body || {};
      const title = String(body.title || '').trim();
      if (!title) {
        res.status(400).json({ error: 'El título del acta es obligatorio.' });
        return;
      }
      const year = Number(body.year) || new Date().getFullYear();
      const consecutive =
        typeof body.consecutive === 'string' && body.consecutive.trim()
          ? body.consecutive.trim().slice(0, 64)
          : await generateGaplessConsecutive(year);

      let commissionId = typeof body.commissionId === 'string' ? body.commissionId.trim().slice(0, 64) : '';
      const sessionId = typeof body.sessionId === 'string' ? body.sessionId.trim() : '';

      let sessionMeta = {
        location: String(body.location || 'Recinto CMJ Flandes, Tolima').trim(),
        meetingDate: String(body.meetingDate || new Date().toISOString().slice(0, 10)).trim(),
        timeRange: String(body.timeRange || '').trim(),
        quorumCount: Number(body.quorumCount || 0),
        quorumRequired: Math.max(1, Number(body.quorumRequired || 1)),
        agenda: String(body.agenda || '').trim(),
      };
      let autoDevelopment = String(body.development || '');
      let autoPropositions = String(body.propositions || '');
      let autoCommitments = String(body.commitmentsSummary || '');
      let autoVoteIds: string[] = Array.isArray(body.linkedVoteIds)
        ? body.linkedVoteIds.map(String).slice(0, 25)
        : [];

      if (sessionId) {
        const [sess] = await db.select().from(sessions).where(eq(sessions.id, sessionId)).limit(1);
        if (sess) {
          if (!commissionId && sess.commissionId) {
            commissionId = sess.commissionId;
          }
          const [sessRecords, allCouncilors, sessVotes, activeComms] = await Promise.all([
            db.select().from(attendanceRecords).where(eq(attendanceRecords.sessionId, sess.id)),
            db.select().from(publicCouncilors),
            db.select().from(votes).where(eq(votes.sessionId, sess.id)),
            db.select().from(commitments).orderBy(desc(commitments.createdAt)).limit(15),
          ]);
          const normalizedSess = {
            ...sess,
            status: (
              sess.status === 'en_curso' || sess.status === 'finalizada' ? sess.status : 'programada'
            ) as 'programada' | 'en_curso' | 'finalizada',
            attendance: sess.attendance as Record<string, AttendanceStatus>,
          };
          const activeCouncilorsList = allCouncilors.filter(
            (c) => c.active
          ) as unknown as PublicCouncilor[];
          const quorumStats = computeSessionQuorum(normalizedSess, activeCouncilorsList, sessRecords);

          sessionMeta = {
            location: String(body.location || sess.location || 'Recinto CMJ Flandes, Tolima').trim(),
            meetingDate: String(body.meetingDate || sess.dateIso).trim(),
            timeRange: String(body.timeRange || sess.timeRange || '').trim(),
            quorumCount: Number(body.quorumCount ?? quorumStats.presentForQuorum),
            quorumRequired: Math.max(1, Number(body.quorumRequired || sess.quorumRequired || 1)),
            agenda: String(body.agenda || sess.agenda || '').trim(),
          };

          if (!autoDevelopment.trim()) {
            const attSummary = formatActaAttendanceSummary(
              normalizedSess,
              activeCouncilorsList,
              sessRecords
            );
            autoDevelopment = [
              `1. VERIFICACIÓN DE ASISTENCIA Y QUÓRUM (${quorumStats.presentForQuorum}/${quorumStats.quorumRequired} — ${quorumStats.hasQuorum ? 'Quórum reglamentario alcanzado' : 'Quórum pendiente'})`,
              attSummary,
              '',
              '2. DESARROLLO DEL ORDEN DEL DÍA',
              sess.agenda ? `Se dio lectura y aprobación al orden del día:\n${sess.agenda}` : 'Desarrollo de los puntos tratados en la sesión...',
            ].join('\n');
          }

          if (autoVoteIds.length === 0 && sessVotes.length > 0) {
            autoVoteIds = sessVotes.map((v) => v.id).slice(0, 25);
          }

          if (!autoPropositions.trim() && sessVotes.length > 0) {
            autoPropositions = sessVotes
              .map(
                (v, idx) =>
                  `${idx + 1}. ${v.title} (${v.voteMode || 'nominal'}, mayoría ${v.majorityType || 'simple'}): ${
                    v.resultSummary || JSON.stringify(v.tallies)
                  }`
              )
              .join('\n');
          }

          if (!autoCommitments.trim()) {
            const scopedCommitments = activeComms.filter(
              (c) => (c.status === 'pendiente' || c.status === 'en_progreso') && (!commissionId || c.commissionId === commissionId)
            );
            if (scopedCommitments.length > 0) {
              autoCommitments = scopedCommitments
                .slice(0, 8)
                .map(
                  (c, idx) =>
                    `${idx + 1}. ${c.title} — Responsable: ${c.responsibleName}${c.dueDate ? ` (Plazo: ${c.dueDate})` : ''}`
                )
                .join('\n');
            }
          }
        }
      }

      const rawTemplate = String(body.templateType || (commissionId ? 'comision' : 'plenaria_ordinaria'));
      const templateType: ActaTemplateType = VALID_TEMPLATES.includes(rawTemplate as ActaTemplateType)
        ? (rawTemplate as ActaTemplateType)
        : 'plenaria_ordinaria';

      const requiredSignatoryRoles: RoleLabel[] = Array.isArray(body.requiredSignatoryRoles)
        ? (body.requiredSignatoryRoles.filter(Boolean).slice(0, 6) as RoleLabel[])
        : templateType === 'comision'
          ? ['Presidente', 'Secretario']
          : ['Presidente', 'Vicepresidente', 'Secretario'];

      const rawScannedPdfUrl = typeof body.scannedPdfUrl === 'string' ? body.scannedPdfUrl.trim() : '';
      if (rawScannedPdfUrl && !isSafeUrl(rawScannedPdfUrl)) {
        res.status(400).json({ error: 'La URL del PDF escaneado no es válida.' });
        return;
      }
      const cleanScannedPdfName =
        typeof body.scannedPdfName === 'string' ? body.scannedPdfName.trim().slice(0, 180) : '';

      const rawVisibility = typeof body.publicVisibility === 'string' ? body.publicVisibility : 'oculto';
      const initialVisibility: ActaPublicVisibility = VALID_PUBLIC_VISIBILITY.includes(
        rawVisibility as ActaPublicVisibility
      )
        ? (rawVisibility as ActaPublicVisibility)
        : 'oculto';
      const initialPublishAt =
        typeof body.publicPublishAt === 'string' ? body.publicPublishAt.trim().slice(0, 40) : '';
      const id = newId('acta');
      const nowIso = new Date().toISOString();
      const initialPublishedAt = initialVisibility === 'publicado' ? nowIso : '';
      const cleanClosingNotes = String(body.closingNotes || '').slice(0, 4000);
      const cleanStructuredData =
        body.structuredData && typeof body.structuredData === 'object' && !Array.isArray(body.structuredData)
          ? (body.structuredData as Record<string, unknown>)
          : {};
      const initialHash =
        initialVisibility === 'publicado' || initialVisibility === 'programado'
          ? computeActaVerificationHash({
              id,
              consecutive,
              title: title.slice(0, 200),
              meetingDate: sessionMeta.meetingDate.slice(0, 40),
              agenda: sessionMeta.agenda.slice(0, 4000),
              development: autoDevelopment.slice(0, 16000),
              propositions: autoPropositions.slice(0, 8000),
              commitmentsSummary: autoCommitments.slice(0, 8000),
              closingNotes: cleanClosingNotes,
            })
          : '';

      await db.insert(actas).values({
        id,
        consecutive,
        year,
        title: title.slice(0, 200),
        templateType,
        sessionId,
        commissionId,
        location: sessionMeta.location.slice(0, 180),
        meetingDate: sessionMeta.meetingDate.slice(0, 40),
        timeRange: sessionMeta.timeRange.slice(0, 64),
        quorumCount: sessionMeta.quorumCount,
        quorumRequired: sessionMeta.quorumRequired,
        agenda: sessionMeta.agenda.slice(0, 4000),
        development: autoDevelopment.slice(0, 16000),
        propositions: autoPropositions.slice(0, 8000),
        commitmentsSummary: autoCommitments.slice(0, 8000),
        closingNotes: cleanClosingNotes,
        structuredData: cleanStructuredData,
        linkedVoteIds: autoVoteIds,
        status: 'borrador',
        parentActaId: '',
        isCorrection: false,
        correctionReason: '',
        publicVisibility: initialVisibility,
        publicPublishAt: initialPublishAt,
        publicPublishedAt: initialPublishedAt,
        redactSensitive: Boolean(body.redactSensitive),
        allowComments: body.allowComments !== false,
        scannedPdfUrl: rawScannedPdfUrl,
        scannedPdfName: cleanScannedPdfName,
        aiGeneratedSections: [],
        requiredSignatoryRoles,
        authorUid: me.uid,
        authorName: me.fullName,
        signatures: [],
        comments: [],
        history: [
          {
            at: nowIso,
            actorName: me.fullName,
            action: `Creó ${consecutive}${rawScannedPdfUrl ? ' con PDF adjunto' : ' en estado borrador'}${
              sessionId ? ' (autocompletada desde sesión)' : ''
            }${initialVisibility === 'publicado' ? ' y publicó en Transparencia' : ''}`,
            changedFields: [
              'creacion',
              ...(rawScannedPdfUrl ? ['pdf_escaneado'] : []),
              ...(initialVisibility !== 'oculto' ? ['visibilidad_publica'] : []),
            ],
          },
        ],
        verificationHash: initialHash,
      });

      if (initialVisibility === 'publicado') {
        const activeUsers = await db.select({ uid: users.uid }).from(users).where(eq(users.active, true));
        await Promise.all(
          activeUsers
            .filter((u) => u.uid !== me.uid)
            .map((u) =>
              createPortalNotification({
                userUid: u.uid,
                type: 'acta_publicada',
                title: 'Acta publicada en Transparencia',
                message: `${consecutive} ya es visible en el portal público de Transparencia.`,
                linkModule: 'actas',
                relatedId: id,
              })
            )
        );
      }

      await logServerAudit(
        me,
        initialVisibility === 'publicado'
          ? 'Creó y publicó acta en Transparencia'
          : 'Creó borrador de acta',
        'Actas',
        consecutive
      );
      res.json({ id, consecutive, ok: true });
    } catch (error) {
      console.error('Acta create failed:', error);
      res.status(500).json({ error: 'No fue posible crear el acta.' });
    }
  });

  app.post('/api/actas/:id/correction', requireAuth, requirePermission('actas.crear'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const parentId = String(req.params.id);
      const correctionReason = String(req.body?.correctionReason || '').trim();
      if (correctionReason.length < 10) {
        res.status(400).json({ error: 'Describe el motivo de la adenda o corrección (mínimo 10 caracteres).' });
        return;
      }

      const [parent] = await db.select().from(actas).where(eq(actas.id, parentId)).limit(1);
      if (!parent) {
        res.status(404).json({ error: 'Acta original no encontrada.' });
        return;
      }
      if (parent.status !== 'firmada' && parent.status !== 'archivada') {
        res.status(400).json({ error: 'Solo se crean adendas o actas de corrección sobre actas firmadas o archivadas.' });
        return;
      }

      const year = new Date().getFullYear();
      const consecutive = await generateGaplessConsecutive(year);
      const id = newId('acta');
      const nowIso = new Date().toISOString();

      await db.insert(actas).values({
        id,
        consecutive,
        year,
        title: `Adenda / Corrección a ${parent.consecutive}: ${parent.title}`.slice(0, 200),
        templateType: 'correccion',
        sessionId: parent.sessionId,
        commissionId: parent.commissionId,
        location: parent.location,
        meetingDate: new Date().toISOString().slice(0, 10),
        timeRange: parent.timeRange,
        quorumCount: parent.quorumCount,
        quorumRequired: parent.quorumRequired,
        agenda: `1. Objeto de la adenda o corrección respecto a ${parent.consecutive}.\n2. Aprobación de rectificación puntual.`,
        development: `En virtud de la facultad secretarial del CMJ Flandes, se deja constancia de la rectificación solicitada sobre ${parent.consecutive} (${parent.meetingDate}):\n\nMotivo: ${correctionReason}\n\nTexto rectificado:\n`,
        propositions: '',
        commitmentsSummary: '',
        closingNotes: `Esta adenda se incorpora al expediente oficial de ${parent.consecutive}.`,
        linkedVoteIds: [],
        status: 'borrador',
        parentActaId: parent.id,
        isCorrection: true,
        correctionReason: correctionReason.slice(0, 600),
        publicVisibility: 'oculto',
        publicPublishAt: '',
        publicPublishedAt: '',
        redactSensitive: parent.redactSensitive,
        scannedPdfUrl: '',
        scannedPdfName: '',
        aiGeneratedSections: [],
        requiredSignatoryRoles: parent.requiredSignatoryRoles || ['Presidente', 'Secretario'],
        authorUid: me.uid,
        authorName: me.fullName,
        signatures: [],
        comments: [],
        history: [
          {
            at: nowIso,
            actorName: me.fullName,
            action: `Creó adenda / acta de corrección ${consecutive} vinculada a ${parent.consecutive}`,
            changedFields: ['correccion'],
          },
        ],
        verificationHash: '',
      });

      await logServerAudit(me, 'Creó acta de corrección / adenda', 'Actas', `${consecutive} -> ${parent.consecutive}`);
      res.json({ id, consecutive, ok: true });
    } catch (error) {
      console.error('Acta correction failed:', error);
      res.status(500).json({ error: 'No fue posible crear el acta de corrección.' });
    }
  });

  const isAuthorizedActaManager = (me: NonNullable<AuthedRequest['authUser']>) =>
    ['Presidente', 'Secretario', 'Administrador técnico'].includes(me.roleLabel) ||
    userHasPermission(me, 'actas.eliminar');

  const isAuthorizedActaReopener = (me: NonNullable<AuthedRequest['authUser']>) =>
    ['Presidente', 'Secretario', 'Administrador técnico'].includes(me.roleLabel) ||
    userHasPermission(me, 'actas.aprobar');

  app.get('/api/actas/trash', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      if (!isAuthorizedActaManager(me)) {
        sendPermissionDenied(
          res,
          'actas.eliminar',
          undefined,
          'Solo Presidente, Secretario o Administrador técnico pueden consultar la papelera de actas.'
        );
        return;
      }

      const trashed = await db
        .select()
        .from(actas)
        .where(ne(actas.deletedAt, ''))
        .orderBy(desc(actas.deletedAt));

      const nowMs = Date.now();
      const maxRetentionMs = 30 * 86400_000;
      const expiredIds: string[] = [];
      const activeTrash: Array<typeof trashed[number] & { daysRemaining: number }> = [];

      for (const row of trashed) {
        const deletedMs = Date.parse(row.deletedAt);
        if (!Number.isNaN(deletedMs) && nowMs - deletedMs >= maxRetentionMs) {
          expiredIds.push(row.id);
        } else {
          const elapsedDays = Number.isNaN(deletedMs)
            ? 0
            : Math.floor((nowMs - deletedMs) / 86400_000);
          activeTrash.push({
            ...row,
            daysRemaining: Math.max(0, 30 - elapsedDays),
          });
        }
      }

      if (expiredIds.length > 0) {
        await db.delete(actas).where(inArray(actas.id, expiredIds));
      }

      res.json({ ok: true, trashedActas: activeTrash });
    } catch (error) {
      console.error('GET /api/actas/trash error:', error);
      res.status(500).json({ error: 'No fue posible cargar la papelera de actas.' });
    }
  });

  app.post('/api/actas/:id/restore', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      if (!isAuthorizedActaManager(me)) {
        sendPermissionDenied(
          res,
          'actas.eliminar',
          undefined,
          'Solo Presidente, Secretario o Administrador técnico pueden restaurar actas.'
        );
        return;
      }
      const id = String(req.params.id);
      const [existing] = await db.select().from(actas).where(eq(actas.id, id)).limit(1);
      if (!existing) {
        res.status(404).json({ error: 'Acta no encontrada.' });
        return;
      }
      if (!existing.deletedAt) {
        res.json({ ok: true, alreadyActive: true });
        return;
      }

      const nowIso = new Date().toISOString();
      await db
        .update(actas)
        .set({
          deletedAt: '',
          deletedByUid: '',
          deletedByName: '',
          deleteReason: '',
          history: [
            {
              at: nowIso,
              actorName: me.fullName,
              action: 'Restauró el acta desde la papelera',
              changedFields: ['restauracion'],
            },
            ...(existing.history || []),
          ].slice(0, 50),
          updatedAt: new Date(),
        })
        .where(eq(actas.id, id));

      await logServerAudit(me, 'Restauró acta desde papelera', 'Actas', existing.consecutive);
      res.json({ ok: true });
    } catch (error) {
      console.error('Restore acta failed:', error);
      res.status(500).json({ error: 'No fue posible restaurar el acta.' });
    }
  });

  app.post('/api/actas/:id/reopen', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      if (!isAuthorizedActaReopener(me)) {
        sendPermissionDenied(
          res,
          'actas.aprobar',
          undefined,
          'Solo Presidente, Secretario o Administrador técnico pueden reabrir un acta bloqueada para edición.'
        );
        return;
      }
      const id = String(req.params.id);
      const [existing] = await db.select().from(actas).where(eq(actas.id, id)).limit(1);
      if (!existing || existing.deletedAt) {
        res.status(404).json({ error: 'Acta no encontrada.' });
        return;
      }
      const reason = String(req.body?.reason || '').trim().slice(0, 400);
      const nowIso = new Date().toISOString();
      await db
        .update(actas)
        .set({
          status: 'revision',
          history: [
            {
              at: nowIso,
              actorName: me.fullName,
              action: `Reabrió el acta a estado En revisión${reason ? `: ${reason}` : ''}`,
              changedFields: ['estado'],
            },
            ...(existing.history || []),
          ].slice(0, 50),
          updatedAt: new Date(),
        })
        .where(eq(actas.id, id));

      await logServerAudit(me, 'Reabrió acta bloqueada a revisión', 'Actas', existing.consecutive, {
        severity: 'warning',
      });
      res.json({ ok: true, status: 'revision' });
    } catch (error) {
      console.error('Reopen acta failed:', error);
      res.status(500).json({ error: 'No fue posible reabrir el acta.' });
    }
  });

  app.patch('/api/actas/:id', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const id = String(req.params.id);
      const [existing] = await db.select().from(actas).where(eq(actas.id, id)).limit(1);
      if (!existing || existing.deletedAt) {
        res.status(404).json({ error: 'Acta no encontrada o enviada a la papelera.' });
        return;
      }

      const me = req.authUser!;
      const canEdit = userHasPermission(me, 'actas.editar');
      const canApprove = userHasPermission(me, 'actas.aprobar');
      const canManageAttendance = userHasPermission(me, 'sesiones.asistencia_gestionar');
      const body = req.body || {};
      const PUB_AND_PDF_KEYS = new Set([
        'publicVisibility',
        'publicPublishAt',
        'redactSensitive',
        'allowComments',
        'scannedPdfUrl',
        'scannedPdfName',
        'publishedFormatMode',
      ]);
      const ATTENDANCE_KEYS = new Set(['structuredData', 'quorumCount', 'quorumRequired']);
      const bodyKeys = Object.keys(body).filter((k) => body[k] !== undefined);
      const onlyPubOrPdf = bodyKeys.length > 0 && bodyKeys.every((k) => PUB_AND_PDF_KEYS.has(k));
      const onlyAttendanceKeys = bodyKeys.length > 0 && bodyKeys.every((k) => ATTENDANCE_KEYS.has(k));
      const isSmartPublishAdaptation =
        body.isSmartPublishAdaptation === true &&
        (body.publicVisibility !== undefined || body.publishedFormatMode !== undefined);

      if (
        !me.active ||
        (!onlyPubOrPdf &&
          !isSmartPublishAdaptation &&
          !(onlyAttendanceKeys && canManageAttendance) &&
          !canEdit &&
          !canApprove &&
          existing.authorUid !== me.uid)
      ) {
        sendPermissionDenied(res, 'actas.editar');
        return;
      }
      const isImmutable =
        existing.status === 'aprobada' ||
        existing.status === 'firmada' ||
        existing.status === 'archivada';

      if (isImmutable && !isSmartPublishAdaptation) {
        const contentAttempted =
          body.title !== undefined ||
          body.consecutive !== undefined ||
          body.templateType !== undefined ||
          body.sessionId !== undefined ||
          body.commissionId !== undefined ||
          body.location !== undefined ||
          body.meetingDate !== undefined ||
          body.timeRange !== undefined ||
          body.quorumCount !== undefined ||
          body.quorumRequired !== undefined ||
          body.agenda !== undefined ||
          body.development !== undefined ||
          body.propositions !== undefined ||
          body.commitmentsSummary !== undefined ||
          body.closingNotes !== undefined ||
          body.structuredData !== undefined ||
          body.linkedVoteIds !== undefined ||
          body.requiredSignatoryRoles !== undefined ||
          (typeof body.status === 'string' &&
            body.status !== existing.status &&
            body.status !== 'archivada' &&
            !(body.status === 'revision' && isAuthorizedActaReopener(me)));

        if (contentAttempted) {
          res.status(403).json({
            error:
              existing.status === 'aprobada'
                ? 'Esta acta está aprobada en recolección de firmas y no permite editar asistentes ni texto. Solo Presidente, Secretario o Administrador técnico pueden reabrirla a revisión.'
                : 'Esta acta está firmada o archivada y no permite edición directa. Solo Presidente, Secretario o Administrador técnico pueden reabrirla a revisión o crear una adenda.',
          });
          return;
        }
      }

      const patch: Record<string, unknown> = { updatedAt: new Date() };
      const actions: string[] = [];
      const changedFields: string[] = [];
      const snapshot: Record<string, string> = {};

      if (!isImmutable) {
        if (typeof body.title === 'string' && body.title.trim() && body.title.trim() !== existing.title) {
          patch.title = body.title.trim().slice(0, 200);
          changedFields.push('título');
          snapshot.title = String(patch.title);
        }
        if (typeof body.consecutive === 'string' && body.consecutive.trim() && body.consecutive.trim() !== existing.consecutive) {
          patch.consecutive = body.consecutive.trim().slice(0, 64);
          changedFields.push('consecutivo');
        }
        if (typeof body.templateType === 'string' && VALID_TEMPLATES.includes(body.templateType as ActaTemplateType)) {
          patch.templateType = body.templateType;
          if (body.templateType !== existing.templateType) changedFields.push('plantilla');
        }
        if (typeof body.sessionId === 'string') patch.sessionId = body.sessionId.trim().slice(0, 64);
        if (typeof body.commissionId === 'string') patch.commissionId = body.commissionId.trim().slice(0, 64);
        if (typeof body.location === 'string') patch.location = body.location.trim().slice(0, 180);
        if (typeof body.meetingDate === 'string' && body.meetingDate.trim()) {
          const nextMeetingDate = body.meetingDate.trim().slice(0, 40);
          if (nextMeetingDate !== existing.meetingDate) {
            patch.meetingDate = nextMeetingDate;
            changedFields.push('fecha_reunion');
          }
        }
        if (typeof body.timeRange === 'string') patch.timeRange = body.timeRange.trim().slice(0, 64);
        if (typeof body.quorumCount === 'number') patch.quorumCount = Math.max(0, Math.round(body.quorumCount));
        if (typeof body.quorumRequired === 'number') {
          patch.quorumRequired = Math.max(1, Math.round(body.quorumRequired));
        }
        if (typeof body.agenda === 'string' && body.agenda !== existing.agenda) {
          patch.agenda = body.agenda.slice(0, 4000);
          changedFields.push('orden del día');
        }
        if (typeof body.development === 'string' && body.development !== existing.development) {
          patch.development = body.development.slice(0, 16000);
          changedFields.push('desarrollo');
          snapshot.developmentExcerpt = body.development.trim().slice(0, 240);
        }
        if (typeof body.propositions === 'string' && body.propositions !== existing.propositions) {
          patch.propositions = body.propositions.slice(0, 8000);
          changedFields.push('proposiciones');
        }
        if (typeof body.commitmentsSummary === 'string' && body.commitmentsSummary !== existing.commitmentsSummary) {
          patch.commitmentsSummary = body.commitmentsSummary.slice(0, 8000);
          changedFields.push('compromisos');
        }
        if (typeof body.closingNotes === 'string' && body.closingNotes !== existing.closingNotes) {
          patch.closingNotes = body.closingNotes.slice(0, 4000);
          changedFields.push('cierre');
        }
        if (body.structuredData && typeof body.structuredData === 'object' && !Array.isArray(body.structuredData)) {
          patch.structuredData = body.structuredData as Record<string, unknown>;
          if (onlyAttendanceKeys) {
            changedFields.push('asistencia');
            actions.push('Actualizó asistencia y quórum del acta');
          }
        }
        if (Array.isArray(body.linkedVoteIds)) {
          patch.linkedVoteIds = body.linkedVoteIds.map(String).slice(0, 25);
        }
        if (Array.isArray(body.aiGeneratedSections)) {
          patch.aiGeneratedSections = body.aiGeneratedSections.map(String).slice(0, 10);
        }
        if (Array.isArray(body.requiredSignatoryRoles)) {
          patch.requiredSignatoryRoles = body.requiredSignatoryRoles.map(String).slice(0, 6) as RoleLabel[];
        }
      }

      if (body.publishedFormatMode === 'original' || body.publishedFormatMode === 'oficial') {
        const baseStructured =
          (patch.structuredData as Record<string, unknown> | undefined) ??
          ((existing.structuredData && typeof existing.structuredData === 'object'
            ? existing.structuredData
            : {}) as Record<string, unknown>);
        patch.structuredData = {
          ...baseStructured,
          publishedFormatMode: body.publishedFormatMode,
        };
        actions.push(
          body.publishedFormatMode === 'original'
            ? 'Publicación manteniendo formato original'
            : 'Adaptó al formato oficial del sistema'
        );
        changedFields.push('formato_publicacion');
      }

      if (typeof body.scannedPdfUrl === 'string') {
        if (body.scannedPdfUrl === '' || isSafeUrl(body.scannedPdfUrl)) {
          patch.scannedPdfUrl = body.scannedPdfUrl;
          patch.scannedPdfName = typeof body.scannedPdfName === 'string' ? body.scannedPdfName.slice(0, 180) : '';
          actions.push(body.scannedPdfUrl ? 'Adjuntó acta escaneada PDF' : 'Retiró adjunto PDF');
          changedFields.push('pdf_escaneado');
        } else {
          res.status(400).json({ error: 'La URL del PDF escaneado no es válida.' });
          return;
        }
      }

      let becamePublicNow = false;
      let becameHiddenNow = false;
      let becameScheduledNow = false;
      if (
        body.publicVisibility !== undefined ||
        body.publicPublishAt !== undefined ||
        body.redactSensitive !== undefined ||
        body.allowComments !== undefined
      ) {
        if (
          typeof body.publicVisibility === 'string' &&
          VALID_PUBLIC_VISIBILITY.includes(body.publicVisibility as ActaPublicVisibility)
        ) {
          patch.publicVisibility = body.publicVisibility;
          if (body.publicVisibility === 'publicado' && existing.publicVisibility !== 'publicado') {
            patch.publicPublishedAt = new Date().toISOString();
            becamePublicNow = true;
          } else if (body.publicVisibility === 'oculto' && existing.publicVisibility !== 'oculto') {
            becameHiddenNow = true;
          } else if (
            body.publicVisibility === 'programado' &&
            existing.publicVisibility !== 'programado'
          ) {
            becameScheduledNow = true;
          }
          actions.push(`Visibilidad pública: ${body.publicVisibility}`);
          changedFields.push('visibilidad_publica');
        }
        if (typeof body.publicPublishAt === 'string') {
          patch.publicPublishAt = body.publicPublishAt.slice(0, 40);
        }
        if (typeof body.redactSensitive === 'boolean') {
          patch.redactSensitive = body.redactSensitive;
          changedFields.push('proteccion_datos');
        }
        if (typeof body.allowComments === 'boolean') {
          patch.allowComments = body.allowComments;
          actions.push(body.allowComments ? 'Habilitó comentarios públicos' : 'Deshabilitó comentarios públicos');
          changedFields.push('comentarios_publicos');
        }
      }

      const resultingVisibility =
        (patch.publicVisibility as ActaPublicVisibility | undefined) ?? existing.publicVisibility;
      const hashContentChanged =
        patch.consecutive !== undefined ||
        patch.title !== undefined ||
        patch.meetingDate !== undefined ||
        patch.agenda !== undefined ||
        patch.development !== undefined ||
        patch.propositions !== undefined ||
        patch.commitmentsSummary !== undefined ||
        patch.closingNotes !== undefined;
      if (
        (resultingVisibility === 'publicado' || resultingVisibility === 'programado') &&
        (!existing.verificationHash || hashContentChanged) &&
        !patch.verificationHash
      ) {
        patch.verificationHash = computeActaVerificationHash({
          id: existing.id,
          consecutive: (patch.consecutive as string) ?? existing.consecutive,
          title: (patch.title as string) ?? existing.title,
          meetingDate: (patch.meetingDate as string) ?? existing.meetingDate,
          agenda: (patch.agenda as string) ?? existing.agenda,
          development: (patch.development as string) ?? existing.development,
          propositions: (patch.propositions as string) ?? existing.propositions,
          commitmentsSummary: (patch.commitmentsSummary as string) ?? existing.commitmentsSummary,
          closingNotes: (patch.closingNotes as string) ?? existing.closingNotes,
        });
      }

      let statusNotificationType: 'acta_revision' | 'acta_aprobada' | null = null;
      if (
        typeof body.status === 'string' &&
        VALID_ACTA_STATUSES.includes(body.status as typeof VALID_ACTA_STATUSES[number]) &&
        body.status !== existing.status
      ) {
        if ((body.status === 'aprobada' || body.status === 'archivada') && !canApprove) {
          sendPermissionDenied(
            res,
            'actas.aprobar',
            undefined,
            'La aprobación definitiva o archivo oficial de actas requiere permiso de Presidencia.'
          );
          return;
        }
        if (body.status === 'firmada' && !userHasPermission(me, 'actas.firmar')) {
          sendPermissionDenied(res, 'actas.firmar');
          return;
        }
        patch.status = body.status;
        snapshot.status = body.status;
        actions.push(`Cambió estado de ${existing.status} a ${body.status}`);
        changedFields.push('estado');

        if (body.status === 'revision') statusNotificationType = 'acta_revision';
        if (body.status === 'aprobada') statusNotificationType = 'acta_aprobada';

        if (['aprobada', 'firmada', 'archivada'].includes(body.status)) {
          await logServerAudit(me, `Cambió estado de acta a ${body.status}`, 'Actas', existing.consecutive);
          patch.verificationHash = computeActaVerificationHash({
            id: existing.id,
            consecutive: (patch.consecutive as string) ?? existing.consecutive,
            title: (patch.title as string) ?? existing.title,
            meetingDate: (patch.meetingDate as string) ?? existing.meetingDate,
            agenda: (patch.agenda as string) ?? existing.agenda,
            development: (patch.development as string) ?? existing.development,
            propositions: (patch.propositions as string) ?? existing.propositions,
            commitmentsSummary: (patch.commitmentsSummary as string) ?? existing.commitmentsSummary,
            closingNotes: (patch.closingNotes as string) ?? existing.closingNotes,
          });
        }
      } else if (actions.length === 0) {
        actions.push(
          changedFields.length > 0
            ? `Editó: ${changedFields.join(', ')}`
            : 'Actualizó contenido del acta'
        );
      }

      patch.history = [
        {
          at: new Date().toISOString(),
          actorName: me.fullName,
          action: actions.join(' · '),
          changedFields,
          snapshot: Object.keys(snapshot).length > 0 ? snapshot : undefined,
        },
        ...(existing.history || []),
      ].slice(0, 50);

      await db.update(actas).set(patch).where(eq(actas.id, id));

      if (statusNotificationType === 'acta_revision') {
        const reviewers = await db
          .select({ uid: users.uid })
          .from(users)
          .where(inArray(users.roleLabel, ['Presidente', 'Vicepresidente', 'Secretario']));
        await Promise.all(
          reviewers
            .filter((u) => u.uid !== me.uid)
            .map((u) =>
              createPortalNotification({
                userUid: u.uid,
                type: 'acta_revision',
                title: 'Acta enviada a revisión',
                message: `${me.fullName} envió "${existing.consecutive}" a revisión para aprobación y firmas.`,
                linkModule: 'actas',
                relatedId: id,
              })
            )
        );
      } else if (statusNotificationType === 'acta_aprobada') {
        const activeUsers = await db.select({ uid: users.uid }).from(users).where(eq(users.active, true));
        await Promise.all(
          activeUsers
            .filter((u) => u.uid !== me.uid)
            .map((u) =>
              createPortalNotification({
                userUid: u.uid,
                type: 'acta_aprobada',
                title: 'Acta aprobada por Presidencia',
                message: `${me.fullName} aprobó "${existing.consecutive}". Lista para recolección de firmas digitales.`,
                linkModule: 'actas',
                relatedId: id,
              })
            )
        );
      }

      if (becamePublicNow) {
        const activeUsers = await db.select({ uid: users.uid }).from(users).where(eq(users.active, true));
        await Promise.all(
          activeUsers
            .filter((u) => u.uid !== me.uid)
            .map((u) =>
              createPortalNotification({
                userUid: u.uid,
                type: 'acta_publicada',
                title: 'Acta publicada en Transparencia',
                message: `${existing.consecutive} ya es visible en el portal público de Transparencia.`,
                linkModule: 'actas',
                relatedId: id,
              })
            )
        );
        await logServerAudit(me, 'Publicó acta en portal ciudadano', 'Actas', existing.consecutive);
      } else if (becameHiddenNow) {
        await logServerAudit(me, 'Ocultó acta de Transparencia', 'Actas', existing.consecutive);
      } else if (becameScheduledNow) {
        await logServerAudit(me, 'Programó publicación de acta', 'Actas', existing.consecutive);
      }

      res.json({ ok: true });
    } catch (error) {
      console.error('Acta update failed:', error);
      res.status(500).json({ error: 'No fue posible actualizar el acta.' });
    }
  });

  app.post('/api/actas/:id/sign', requireAuth, requirePermission('actas.firmar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const id = String(req.params.id);
      const [existing] = await db.select().from(actas).where(eq(actas.id, id)).limit(1);
      if (!existing) {
        res.status(404).json({ error: 'Acta no encontrada.' });
        return;
      }
      if (existing.status === 'archivada') {
        res.status(400).json({ error: 'El acta archivada ya cerró su ciclo de firmas.' });
        return;
      }

      const decision = req.body?.decision === 'rechazado' ? 'rechazado' : 'firmado';
      const observation =
        typeof req.body?.observation === 'string' ? req.body.observation.trim().slice(0, 500) : '';
      if (decision === 'rechazado' && observation.length < 5) {
        res.status(400).json({
          error: 'Indica el motivo o la observación de rechazo (mínimo 5 caracteres).',
        });
        return;
      }

      const prevSigs = (existing.signatures || []) as ActaSignature[];
      const existingByMe = prevSigs.find((s) => s.uid === me.uid);
      if (decision === 'firmado' && existingByMe && (existingByMe.status || 'firmado') === 'firmado') {
        res.status(400).json({ error: 'Ya registraste tu firma digital en esta acta.' });
        return;
      }

      const signedAt = new Date().toISOString();
      const docHash = computeActaVerificationHash(existing);
      const sigHash = crypto
        .createHash('sha256')
        .update(`${docHash}:${me.uid}:${signedAt}:${decision}`)
        .digest('hex')
        .slice(0, 16)
        .toUpperCase();

      const newSigEntry = {
        uid: me.uid,
        name: me.fullName,
        roleLabel: me.roleLabel,
        signedAt,
        hash: sigHash,
        status: decision as 'firmado' | 'rechazado',
        ...(observation ? { observation } : {}),
      };

      const nextSignatures = [
        ...prevSigs.filter((s) => s.uid !== me.uid),
        newSigEntry,
      ];

      const [allCouncilors, allComms] = await Promise.all([
        db.select().from(publicCouncilors),
        db.select().from(commissions),
      ]);

      const completion = mapSignaturesToInstitutionalSlots({
        scope: existing.commissionId ? 'commission' : 'cmj',
        commissionId: existing.commissionId,
        requiredSignatoryRoles: existing.requiredSignatoryRoles || [],
        signatures: nextSignatures,
        publicCouncilors: allCouncilors as unknown as PublicCouncilor[],
        commissions: allComms as unknown as import('../../types/cmj.ts').Commission[],
      });

      let nextStatus = existing.status;
      if (decision === 'rechazado') {
        nextStatus = existing.status === 'firmada' ? 'revision' : 'revision';
      } else if (completion.isFullySigned) {
        nextStatus = 'firmada';
      } else if (existing.status === 'borrador' || existing.status === 'revision') {
        nextStatus = 'aprobada';
      }

      const actionLabel =
        decision === 'rechazado'
          ? `Observó / rechazó firma (${me.roleLabel}): ${observation}`
          : completion.isFullySigned
            ? `Firmó digitalmente (${me.roleLabel}) · Sello ${sigHash} · Acta firmada completamente (${completion.completedCount}/${completion.requiredCount})`
            : `Firmó digitalmente (${me.roleLabel}) · Sello ${sigHash} (${completion.completedCount}/${completion.requiredCount} firmas)`;

      await db
        .update(actas)
        .set({
          signatures: nextSignatures,
          status: nextStatus,
          verificationHash: docHash,
          history: [
            {
              at: signedAt,
              actorName: me.fullName,
              action: actionLabel,
              changedFields: ['firma_digital'],
            },
            ...(existing.history || []),
          ].slice(0, 50),
          updatedAt: new Date(),
        })
        .where(eq(actas.id, id));

      if (existing.authorUid && existing.authorUid !== me.uid) {
        await createPortalNotification({
          userUid: existing.authorUid,
          type: decision === 'rechazado' ? 'acta_revision' : 'acta_aprobada',
          title:
            decision === 'rechazado'
              ? 'Firma observada / rechazada en acta'
              : completion.isFullySigned
                ? 'Acta firmada completamente'
                : 'Nueva firma digital registrada',
          message:
            decision === 'rechazado'
              ? `${me.fullName} (${me.roleLabel}) registró observación de firma en ${existing.consecutive}: "${observation}".`
              : `${me.fullName} (${me.roleLabel}) firmó digitalmente ${existing.consecutive} (${completion.completedCount}/${completion.requiredCount} firmas).`,
          linkModule: 'actas',
          relatedId: id,
        });
      }

      await logServerAudit(
        me,
        decision === 'rechazado' ? 'Observó firma de acta' : 'Firmó acta digitalmente',
        'Actas',
        `${existing.consecutive} (${sigHash})`
      );
      res.json({
        ok: true,
        verificationHash: docHash,
        signatureHash: sigHash,
        status: nextStatus,
        completedCount: completion.completedCount,
        requiredCount: completion.requiredCount,
        isFullySigned: completion.isFullySigned,
      });
    } catch (error) {
      console.error('Acta sign failed:', error);
      res.status(500).json({ error: 'No fue posible firmar el acta.' });
    }
  });

  app.post('/api/actas/:id/notify-commitment', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const commitmentId = String(req.body?.commitmentId || '').trim();
      const actaId = String(req.params.id);
      if (!commitmentId) {
        res.status(400).json({ error: 'Indica el compromiso a notificar.' });
        return;
      }
      const [comm] = await db
        .select()
        .from(commitments)
        .where(eq(commitments.id, commitmentId))
        .limit(1);
      if (!comm) {
        res.status(404).json({ error: 'Compromiso no encontrado.' });
        return;
      }
      await createPortalNotification({
        userUid: comm.responsibleUid,
        type: 'aviso_interno',
        title: 'Recordatorio de compromiso de acta',
        message: `${me.fullName} te recuerda el compromiso "${comm.title}"${comm.dueDate ? ` (plazo: ${comm.dueDate})` : ''}.`,
        linkModule: 'votaciones',
        relatedId: actaId,
      });
      await logServerAudit(me, 'Notificó responsable de compromiso', 'Compromisos', comm.title);
      res.json({ ok: true });
    } catch (error) {
      console.error('Notify commitment failed:', error);
      res.status(500).json({ error: 'No fue posible notificar al responsable.' });
    }
  });

  app.post('/api/actas/:id/sign-reminder', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      if (!userHasPermission(me, 'actas.editar') && !userHasPermission(me, 'actas.aprobar')) {
        sendPermissionDenied(res, 'actas.editar');
        return;
      }
      const id = String(req.params.id);
      const [existing] = await db.select().from(actas).where(eq(actas.id, id)).limit(1);
      if (!existing) {
        res.status(404).json({ error: 'Acta no encontrada.' });
        return;
      }

      const requiredRoles =
        Array.isArray(existing.requiredSignatoryRoles) && existing.requiredSignatoryRoles.length > 0
          ? existing.requiredSignatoryRoles
          : ['Presidente', 'Vicepresidente', 'Secretario'];
      const signedUids = new Set((existing.signatures || []).map((s) => s.uid));

      const candidates = await db
        .select({
          uid: publicCouncilors.uid,
          fullName: publicCouncilors.fullName,
          roleLabel: publicCouncilors.roleLabel,
        })
        .from(publicCouncilors)
        .where(eq(publicCouncilors.active, true));

      const pendingUsers = candidates.filter(
        (u) => requiredRoles.includes(u.roleLabel) && !signedUids.has(u.uid) && u.uid !== me.uid
      );

      await Promise.all(
        pendingUsers.map((u) =>
          createPortalNotification({
            userUid: u.uid,
            type: 'acta_firma_pendiente',
            title: 'Firma digital pendiente en acta',
            message: `${me.fullName} solicita tu firma digital (${u.roleLabel}) en ${existing.consecutive}: "${existing.title}".`,
            linkModule: 'actas',
            relatedId: id,
          })
        )
      );

      await logServerAudit(me, `Solicitó firmas pendientes (${pendingUsers.length})`, 'Actas', existing.consecutive);
      res.json({ ok: true, notifiedCount: pendingUsers.length });
    } catch (error) {
      console.error('Acta sign reminder failed:', error);
      res.status(500).json({ error: 'No fue posible enviar recordatorio de firmas.' });
    }
  });

  app.post('/api/actas/:id/comment', requireAuth, requirePermission('actas.comentar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const id = String(req.params.id);
      const bodyText = String(req.body?.body || '').trim();
      if (bodyText.length < 2) {
        res.status(400).json({ error: 'Escribe una observación válida.' });
        return;
      }
      const [existing] = await db.select().from(actas).where(eq(actas.id, id)).limit(1);
      if (!existing) {
        res.status(404).json({ error: 'Acta no encontrada.' });
        return;
      }

      const rawSection = String(req.body?.section || 'general') as ActaSectionKey;
      const section: ActaSectionKey = VALID_SECTIONS.includes(rawSection) ? rawSection : 'general';
      const mentions = Array.isArray(req.body?.mentions)
        ? (req.body.mentions as Array<{ uid?: unknown; name?: unknown }>)
            .filter((m) => m && typeof m.uid === 'string' && typeof m.name === 'string')
            .map((m) => ({ uid: String(m.uid), name: String(m.name).slice(0, 120) }))
            .slice(0, 10)
        : [];

      const nextComments = [
        {
          id: newId('acmt'),
          authorUid: me.uid,
          authorName: me.fullName,
          authorRoleLabel: me.roleLabel,
          section,
          mentions: mentions.length > 0 ? mentions : undefined,
          body: bodyText.slice(0, 1200),
          createdAt: new Date().toISOString(),
        },
        ...(existing.comments || []),
      ].slice(0, 80);

      await db
        .update(actas)
        .set({ comments: nextComments, updatedAt: new Date() })
        .where(eq(actas.id, id));

      const notified = new Set<string>([me.uid]);
      for (const m of mentions) {
        if (!notified.has(m.uid)) {
          notified.add(m.uid);
          await createPortalNotification({
            userUid: m.uid,
            type: 'acta_mencion',
            title: 'Te mencionaron en una revisión de acta',
            message: `${me.fullName} te mencionó en ${existing.consecutive}: "${bodyText.slice(0, 90)}"`,
            linkModule: 'actas',
            relatedId: id,
          });
        }
      }
      if (existing.authorUid && !notified.has(existing.authorUid)) {
        await createPortalNotification({
          userUid: existing.authorUid,
          type: 'acta_comentario',
          title: 'Nueva observación en acta',
          message: `${me.fullName} comentó en ${existing.consecutive}: "${bodyText.slice(0, 90)}"`,
          linkModule: 'actas',
          relatedId: id,
        });
      }

      res.json({ ok: true });
    } catch (error) {
      console.error('Acta comment failed:', error);
      res.status(500).json({ error: 'No fue posible guardar la observación.' });
    }
  });

  app.post('/api/actas/:id/ai-draft', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      if (!userHasPermission(me, 'actas.crear') && !userHasPermission(me, 'actas.editar')) {
        sendPermissionDenied(res, 'actas.editar');
        return;
      }
      const apiKey = process.env.GEMINI_API_KEY;
      if (!apiKey) {
        res.status(503).json({
          error:
            'El asistente inteligente de redacción no tiene GEMINI_API_KEY configurada en el servidor.',
        });
        return;
      }

      const id = String(req.params.id);
      const [acta] = await db.select().from(actas).where(eq(actas.id, id)).limit(1);
      if (!acta) {
        res.status(404).json({ error: 'Acta no encontrada.' });
        return;
      }

      const rawMode = String(req.body?.mode || 'redactar');
      const mode: 'redactar' | 'resumir' | 'corregir' | 'compromisos' =
        rawMode === 'resumir' || rawMode === 'corregir' || rawMode === 'compromisos'
          ? rawMode
          : 'redactar';

      const notes = String(req.body?.notes || '').trim().slice(0, 4000);
      const currentDevelopment = String(req.body?.currentDevelopment || acta.development || '').trim().slice(0, 12000);
      const currentPropositions = String(req.body?.currentPropositions || acta.propositions || '').trim().slice(0, 6000);
      const currentAgenda = String(req.body?.currentAgenda || acta.agenda || '').trim().slice(0, 3000);
      const sessionId = String(req.body?.sessionId || acta.sessionId || '').trim();

      let sessionContext = 'Sin sesión vinculada.';
      if (sessionId) {
        const [sess] = await db.select().from(sessions).where(eq(sessions.id, sessionId)).limit(1);
        if (sess) {
          const [allCouncilors, sessRecords] = await Promise.all([
            db.select().from(publicCouncilors),
            db.select().from(attendanceRecords).where(eq(attendanceRecords.sessionId, sess.id)),
          ]);
          const effectiveMap = getEffectiveAttendanceMap(
            { id: sess.id, attendance: sess.attendance as Record<string, AttendanceStatus> },
            sessRecords
          );
          const attEntries = Object.entries(effectiveMap).map(([cUid, st]) => {
            const cName = allCouncilors.find((c) => c.uid === cUid)?.fullName || cUid;
            return `- ${cName}: ${st}`;
          });
          sessionContext = [
            `Sesión: ${sess.title} (${sess.sessionType})`,
            `Fecha: ${sess.dateIso} ${sess.timeRange || ''}`,
            `Lugar: ${sess.location}`,
            `Orden del día: ${sess.agenda || 'No registrado'}`,
            `Asistencia (${attEntries.length} registros):\n${attEntries.join('\n') || 'Sin registro'}`,
          ].join('\n');
        }
      }

      const linkedVoteIds = Array.isArray(req.body?.linkedVoteIds)
        ? req.body.linkedVoteIds.map(String)
        : acta.linkedVoteIds || [];
      let votesContext = 'Sin votaciones vinculadas.';
      if (linkedVoteIds.length > 0) {
        const voteRows = await db
          .select()
          .from(votes)
          .where(inArray(votes.id, linkedVoteIds));
        if (voteRows.length > 0) {
          votesContext = voteRows
            .map(
              (v) =>
                `- ${v.title} (${v.voteMode || 'nominal'}, mayoría ${v.majorityType || 'simple'}): ${
                  v.resultSummary || JSON.stringify(v.tallies)
                }`
            )
            .join('\n');
        }
      }

      const commitmentRows = await db
        .select()
        .from(commitments)
        .orderBy(desc(commitments.createdAt))
        .limit(12);
      const commitmentsContext =
        commitmentRows.length > 0
          ? commitmentRows
              .map(
                (c) =>
                  `- ${c.title} (Responsable: ${c.responsibleName}, Estado: ${c.status}, Vence: ${
                    c.dueDate || 'Por definir'
                  })`
              )
              .join('\n')
          : 'Sin compromisos activos.';

      const modeInstructions = {
        redactar:
          'Redacta un borrador formal completo de Desarrollo, Proposiciones y Compromisos integrando el contexto de sesión y apuntes.',
        resumir:
          'Sintetiza en párrafos ejecutivos y puntuales el texto actual del acta manteniendo fidelidad absoluta a hechos, quórum y decisiones.',
        corregir:
          'Mejora la ortografía, puntuación, estilo jurídico-administrativo colombiano (Ley 1622 de 2013 y Ley 1885 de 2018) y claridad formal del texto actual sin alterar datos ni cifras.',
        compromisos:
          'Extrae y estructura en formato numerado todos los compromisos, tareas, responsables y plazos mencionados en las notas, texto actual y compromisos activos.',
      }[mode];

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: {
          headers: {
            'User-Agent': 'aistudio-build',
          },
        },
      });

      const prompt = [
        `TAREA (${mode.toUpperCase()}): ${modeInstructions}`,
        `Acta "${acta.consecutive} — ${acta.title}" del Consejo Municipal de Juventudes (CMJ) de Flandes, Tolima.`,
        `Lugar: ${acta.location} | Fecha: ${acta.meetingDate} ${acta.timeRange || ''}`,
        `Orden del día:\n${currentAgenda || 'Por definir'}`,
        currentDevelopment ? `Texto actual de Desarrollo:\n${currentDevelopment}` : '',
        currentPropositions ? `Texto actual de Proposiciones:\n${currentPropositions}` : '',
        `Contexto de sesión y asistencia:\n${sessionContext}`,
        `Votaciones:\n${votesContext}`,
        `Compromisos registrados:\n${commitmentsContext}`,
        notes ? `Notas o apuntes adicionales de secretaría:\n${notes}` : '',
        'Regla estricta: No inventes cifras, votos, asistentes ni acuerdos que no estén respaldados en el texto o contexto entregado.',
      ]
        .filter(Boolean)
        .join('\n\n');

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: prompt,
        config: {
          systemInstruction:
            'Eres secretario técnico institucional del Consejo Municipal de Juventudes de Flandes, Tolima (Colombia). Responde únicamente en JSON válido en español formal colombiano.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              development: {
                type: Type.STRING,
                description:
                  'Desarrollo cronológico y formal de la sesión o versión corregida/resumida según la tarea.',
              },
              propositions: {
                type: Type.STRING,
                description:
                  'Proposiciones presentadas, decisiones tomadas y resultados de votaciones.',
              },
              commitmentsSummary: {
                type: Type.STRING,
                description:
                  'Listado numerado de compromisos, responsables y fechas acordadas.',
              },
            },
            required: ['development', 'propositions', 'commitmentsSummary'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim()) as {
        development?: string;
        propositions?: string;
        commitmentsSummary?: string;
      };

      res.json({
        ok: true,
        mode,
        aiGenerated: true,
        development: parsed.development || currentDevelopment || '',
        propositions: parsed.propositions || currentPropositions || '',
        commitmentsSummary: parsed.commitmentsSummary || acta.commitmentsSummary || '',
      });
    } catch (error) {
      console.error('Acta AI draft failed:', error);
      res.status(500).json({
        error: 'No se pudo generar el borrador asistido. Verifica la configuración del servicio de IA.',
      });
    }
  });

  app.delete('/api/actas/:id', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      if (!isAuthorizedActaManager(me)) {
        sendPermissionDenied(
          res,
          'actas.eliminar',
          undefined,
          'Solo Presidente, Secretario o Administrador técnico pueden borrar actas.'
        );
        return;
      }

      const id = String(req.params.id);
      const [existing] = await db.select().from(actas).where(eq(actas.id, id)).limit(1);
      if (!existing) {
        res.status(404).json({ error: 'Acta no encontrada.' });
        return;
      }

      const body = req.body || {};
      const permanent = body.permanent === true || req.query.permanent === 'true';
      const confirmText = String(body.confirmText || '').trim().toUpperCase();
      const confirmSigned = body.confirmSigned === true;
      const reason = String(body.reason || '').trim().slice(0, 400);

      const expectedConsecutive = existing.consecutive.trim().toUpperCase();
      if (confirmText !== 'BORRAR' && confirmText !== expectedConsecutive) {
        res.status(400).json({
          error: `Para confirmar, escribe BORRAR o el consecutivo exacto (${existing.consecutive}).`,
        });
        return;
      }

      if ((existing.status === 'firmada' || existing.status === 'archivada') && !confirmSigned) {
        res.status(400).json({
          error: 'Esta acta ya cuenta con firmas oficiales. Marca la confirmación adicional para continuar.',
        });
        return;
      }

      if (permanent) {
        await db.delete(actas).where(eq(actas.id, id));
        await logServerAudit(
          me,
          'Eliminó definitivamente acta',
          'Actas',
          `${existing.consecutive}${reason ? ` · Motivo: ${reason}` : ''}`,
          { severity: 'warning' }
        );
        res.json({ ok: true, permanent: true });
        return;
      }

      const nowIso = new Date().toISOString();
      await db
        .update(actas)
        .set({
          deletedAt: nowIso,
          deletedByUid: me.uid,
          deletedByName: me.fullName,
          deleteReason: reason,
          publicVisibility: 'oculto',
          history: [
            {
              at: nowIso,
              actorName: me.fullName,
              action: `Envió el acta a la papelera (recuperable 30 días)${reason ? `: ${reason}` : ''}`,
              changedFields: ['papelera'],
            },
            ...(existing.history || []),
          ].slice(0, 50),
          updatedAt: new Date(),
        })
        .where(eq(actas.id, id));

      await logServerAudit(
        me,
        'Envió acta a papelera (30 días)',
        'Actas',
        `${existing.consecutive}${reason ? ` · Motivo: ${reason}` : ''}`,
        { severity: 'warning' }
      );
      res.json({ ok: true, deletedAt: nowIso, softDeleted: true });
    } catch (error) {
      console.error('Acta delete failed:', error);
      res.status(500).json({ error: 'No fue posible borrar el acta.' });
    }
  });

  // Proponer puntos al orden del día de una sesión (Consejero Departamental / autorizado)
  app.post(
    '/api/sessions/:id/agenda-proposals',
    requireAuth,
    requirePermission('sesiones.proponer_agenda'),
    async (req: AuthedRequest, res) => {
      try {
        const me = req.authUser!;
        const sessionId = String(req.params.id);
        const title = String(req.body?.title || '').trim().slice(0, 180);
        const justification = String(req.body?.justification || '').trim().slice(0, 1500);

        if (title.length < 4 || justification.length < 10) {
          res.status(400).json({
            error: 'Escribe un título (mín. 4 caracteres) y justificación (mín. 10 caracteres) para el punto propuesto.',
          });
          return;
        }

        const [sess] = await db.select().from(sessions).where(eq(sessions.id, sessionId)).limit(1);
        if (!sess) {
          res.status(404).json({ error: 'Sesión no encontrada.' });
          return;
        }
        if (sess.status === 'finalizada') {
          res.status(400).json({ error: 'No es posible proponer puntos en una sesión finalizada.' });
          return;
        }

        const id = newId('agprop');
        await db.insert(sessionAgendaProposals).values({
          id,
          sessionId,
          title,
          justification,
          proposerUid: me.uid,
          proposerName: me.fullName,
          proposerRoleLabel: me.roleLabel,
          status: 'pendiente',
        });

        const leaders = await db
          .select({ uid: users.uid })
          .from(users)
          .where(inArray(users.roleLabel, ['Presidente', 'Vicepresidente', 'Secretario']));

        await Promise.all(
          leaders
            .filter((l) => l.uid !== me.uid)
            .map((l) =>
              createPortalNotification({
                userUid: l.uid,
                type: 'agenda_propuesta',
                title: 'Nueva propuesta para orden del día',
                message: `${me.fullName} (${me.roleLabel}) propuso "${title}" para la sesión "${sess.title}".`,
                linkModule: 'sesiones',
                relatedId: sessionId,
              })
            )
        );

        await logServerAudit(me, 'Propuso punto en orden del día', 'Sesiones', `${sess.title}: ${title}`);
        res.json({ id, ok: true });
      } catch (error) {
        console.error('Create session agenda proposal failed:', error);
        res.status(500).json({ error: 'No fue posible enviar la propuesta de orden del día.' });
      }
    }
  );

  // Mesa Directiva aprueba o rechaza puntos propuestos al orden del día
  app.patch(
    '/api/sessions/:id/agenda-proposals/:proposalId',
    requireAuth,
    requirePermission('sesiones.editar'),
    async (req: AuthedRequest, res) => {
      try {
        const me = req.authUser!;
        const sessionId = String(req.params.id);
        const proposalId = String(req.params.proposalId);
        const nextStatus = String(req.body?.status || '');
        const decisionNotes = String(req.body?.decisionNotes || '').trim().slice(0, 500);

        if (nextStatus !== 'aprobada' && nextStatus !== 'rechazada') {
          res.status(400).json({ error: 'El estado debe ser aprobada o rechazada.' });
          return;
        }

        const [existing] = await db
          .select()
          .from(sessionAgendaProposals)
          .where(eq(sessionAgendaProposals.id, proposalId))
          .limit(1);
        if (!existing || existing.sessionId !== sessionId) {
          res.status(404).json({ error: 'Propuesta de orden del día no encontrada.' });
          return;
        }

        const [sess] = await db.select().from(sessions).where(eq(sessions.id, sessionId)).limit(1);
        if (!sess) {
          res.status(404).json({ error: 'Sesión no encontrada.' });
          return;
        }

        const nowIso = new Date().toISOString();
        await db
          .update(sessionAgendaProposals)
          .set({
            status: nextStatus,
            decisionNotes,
            decidedByUid: me.uid,
            decidedByName: me.fullName,
            decidedAt: nowIso,
            updatedAt: new Date(),
          })
          .where(eq(sessionAgendaProposals.id, proposalId));

        if (nextStatus === 'aprobada') {
          const line = `[Propuesta aprobada — ${existing.title} (${existing.proposerName})]`;
          const currentAgenda = (sess.agenda || '').trim();
          if (!currentAgenda.includes(line)) {
            const updatedAgenda = currentAgenda ? `${currentAgenda}\n${line}` : line;
            await db
              .update(sessions)
              .set({ agenda: updatedAgenda, updatedAt: new Date() })
              .where(eq(sessions.id, sessionId));
          }
        }

        await createPortalNotification({
          userUid: existing.proposerUid,
          type: 'agenda_propuesta',
          title:
            nextStatus === 'aprobada'
              ? 'Punto incluido en orden del día'
              : 'Propuesta de orden del día no aprobada',
          message:
            nextStatus === 'aprobada'
              ? `${me.fullName} aprobó incluir "${existing.title}" en "${sess.title}".`
              : `${me.fullName} no incorporó "${existing.title}" en "${sess.title}"${decisionNotes ? `: ${decisionNotes}` : '.'}`,
          linkModule: 'sesiones',
          relatedId: sessionId,
        });

        await logServerAudit(
          me,
          nextStatus === 'aprobada' ? 'Aprobó punto de agenda' : 'Rechazó punto de agenda',
          'Sesiones',
          `${sess.title}: ${existing.title}`
        );

        res.json({ ok: true });
      } catch (error) {
        console.error('Decide session agenda proposal failed:', error);
        res.status(500).json({ error: 'No fue posible actualizar la propuesta de agenda.' });
      }
    }
  );
}
