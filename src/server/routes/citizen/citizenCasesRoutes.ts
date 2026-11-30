import express from 'express';
import { and, desc, eq, inArray, ne } from 'drizzle-orm';
import { db } from '../../../db/index.ts';
import {
  chatMediaAccess,
  chatMembers,
  chatMessageReceipts,
  chatMessages,
  chatRooms,
  citizenCases,
  contactMessages,
  mediaFiles,
  publicCouncilors,
  users,
} from '../../../db/schema.ts';
import { createPortalNotification, newId } from '../../helpers.ts';
import { isLeadershipTier } from '../../security.ts';
import {
  checkAndIncrementHourlyRateLimit,
  getClientIpAddress,
} from '../../services/captchaAndRateLimit.ts';
import { ensureCitizenPortalConfig } from '../../services/citizenConfig.ts';
import {
  ALLOWED_CITIZEN_ATTACHMENT_MIMES,
  DANGEROUS_EXTS,
  inspectMediaMagic,
  sanitizePlainText,
} from '../../services/chatMediaValidation.ts';
import type {
  ChatAttachment,
  ChatMessageKind,
  CitizenCase,
  CitizenCaseStatus,
  CitizenTargetType,
} from '../../../types/cmj.ts';
import {
  CITIZEN_MSG_HOURLY_LIMIT,
  type CitizenAuthedRequest,
  classifyCitizenAttachmentKind,
  computeDueDateForCategory,
  generateSequentialRadicado,
  hydrateMessagesForCitizen,
  requireCitizenAuth,
} from './citizenHelpers.ts';

export function registerCitizenCasesRoutes(app: express.Express) {
  app.get('/api/citizen/cases', requireCitizenAuth, async (req: CitizenAuthedRequest, res) => {
    try {
      const citizen = req.citizenAccount!;
      const rows = await db
        .select()
        .from(citizenCases)
        .where(eq(citizenCases.citizenUid, citizen.uid))
        .orderBy(desc(citizenCases.updatedAt));

      if (rows.length === 0) {
        res.json({ cases: [] });
        return;
      }

      const roomIds = rows.map((r) => r.roomId);
      const msgsInRooms = await db
        .select({
          id: chatMessages.id,
          roomId: chatMessages.roomId,
          senderType: chatMessages.senderType,
        })
        .from(chatMessages)
        .where(and(inArray(chatMessages.roomId, roomIds), eq(chatMessages.deletedAt, '')));

      const councilorMsgIds = msgsInRooms
        .filter((m) => m.senderType !== 'citizen')
        .map((m) => m.id);

      const myReceipts =
        councilorMsgIds.length > 0
          ? await db
              .select()
              .from(chatMessageReceipts)
              .where(
                and(
                  inArray(chatMessageReceipts.messageId, councilorMsgIds),
                  eq(chatMessageReceipts.recipientUid, citizen.uid)
                )
              )
          : [];

      const seenSet = new Set(myReceipts.filter((r) => Boolean(r.seenAt)).map((r) => r.messageId));
      const unreadByRoom = new Map<string, number>();
      for (const m of msgsInRooms) {
        if (m.senderType === 'citizen') continue;
        if (!seenSet.has(m.id)) {
          unreadByRoom.set(m.roomId, (unreadByRoom.get(m.roomId) || 0) + 1);
        }
      }

      const pendingDeliveryIds = myReceipts
        .filter((r) => !r.deliveredAt)
        .map((r) => r.messageId);
      if (pendingDeliveryIds.length > 0) {
        await db
          .update(chatMessageReceipts)
          .set({ deliveredAt: new Date().toISOString() })
          .where(
            and(
              inArray(chatMessageReceipts.messageId, pendingDeliveryIds),
              eq(chatMessageReceipts.recipientUid, citizen.uid)
            )
          );
      }

      const cases: CitizenCase[] = rows.map((c) => ({
        id: c.id,
        radicado: c.radicado,
        citizenUid: c.citizenUid,
        citizenName: c.citizenName,
        citizenEmail: c.citizenEmail,
        targetType: (c.targetType as CitizenTargetType) || 'board',
        targetUid: c.targetUid,
        assignedUid: c.assignedUid,
        assignedName: c.assignedName,
        assignedCommissionId: c.assignedCommissionId || undefined,
        category: c.category,
        subject: c.subject,
        message: c.message,
        status: (c.status as CitizenCaseStatus) || 'recibido',
        roomId: c.roomId,
        dueDate: c.dueDate,
        closedAt: c.closedAt || undefined,
        closedByName: c.closedByName || undefined,
        unreadForCitizen: unreadByRoom.get(c.roomId) || 0,
        createdAt: new Date(c.createdAt).toISOString(),
        updatedAt: new Date(c.updatedAt).toISOString(),
      }));

      res.json({ cases });
    } catch (error) {
      console.error('GET /api/citizen/cases error:', error);
      res.status(500).json({ error: 'No fue posible cargar tus casos ciudadanos.' });
    }
  });

  app.post('/api/citizen/cases', requireCitizenAuth, async (req: CitizenAuthedRequest, res) => {
    try {
      const citizen = req.citizenAccount!;
      const ip = getClientIpAddress(req);

      const [ipLimit, userLimit] = await Promise.all([
        checkAndIncrementHourlyRateLimit(`cit_case_ip:${ip}`, CITIZEN_MSG_HOURLY_LIMIT * 2),
        checkAndIncrementHourlyRateLimit(`cit_case_uid:${citizen.uid}`, CITIZEN_MSG_HOURLY_LIMIT),
      ]);
      if (!ipLimit.allowed || !userLimit.allowed) {
        res.status(429).json({
          error: 'Has alcanzado el límite de mensajes por hora. Intenta más tarde.',
        });
        return;
      }

      const body = req.body || {};
      const targetTypeRaw = String(body.targetType || 'board');
      const targetType: CitizenTargetType =
        targetTypeRaw === 'councilor' || targetTypeRaw === 'any' ? targetTypeRaw : 'board';
      const targetUid = targetType === 'councilor' ? String(body.targetUid || '').trim() : '';
      const category = sanitizePlainText(body.category || 'Propuesta', 64) || 'Propuesta';
      const subject = sanitizePlainText(body.subject, 180);
      const message = sanitizePlainText(body.message, 3000);

      if (!subject || subject.length < 3 || !message || message.length < 5) {
        res.status(400).json({ error: 'Completa el asunto y el mensaje de tu solicitud.' });
        return;
      }

      const activeCouncilors = await db
        .select()
        .from(users)
        .where(eq(users.active, true));
      const councilorByUid = new Map(activeCouncilors.map((u) => [u.uid, u]));
      const pubRows = await db.select().from(publicCouncilors).where(eq(publicCouncilors.active, true));
      const pubByUid = new Map(pubRows.map((p) => [p.uid, p]));

      let assignedUid = '';
      let assignedName = 'Mesa Directiva CMJ';
      let targetCommissionId = '';
      const recipientUids = new Set<string>();

      const boardUsers = activeCouncilors.filter((u) => isLeadershipTier(u.accessTier));
      for (const bu of boardUsers) recipientUids.add(bu.uid);

      if (targetType === 'councilor') {
        const chosen = councilorByUid.get(targetUid);
        if (!chosen) {
          res.status(400).json({ error: 'El consejero destinatario seleccionado no está activo.' });
          return;
        }
        assignedUid = chosen.uid;
        assignedName = pubByUid.get(chosen.uid)?.fullName || chosen.roleLabel;
        targetCommissionId = chosen.commissionId || '';
        recipientUids.add(chosen.uid);
      } else if (targetType === 'any') {
        assignedName = 'Primer consejero disponible';
        for (const u of activeCouncilors) recipientUids.add(u.uid);
      } else {
        assignedName = 'Mesa Directiva CMJ';
      }

      const config = await ensureCitizenPortalConfig();
      const dueDate = computeDueDateForCategory(category, config);

      const caseId = newId('ccase');
      const roomId = newId('chat_cit');
      const firstMsgId = newId('cmsg');
      const now = new Date();
      const nowIso = now.toISOString();

      let radicado = await generateSequentialRadicado();
      let insertedCase = false;
      for (let attempt = 0; attempt < 3 && !insertedCase; attempt++) {
        try {
          await db.insert(citizenCases).values({
            id: caseId,
            radicado,
            citizenUid: citizen.uid,
            citizenName: citizen.fullName,
            citizenEmail: citizen.email,
            targetType,
            targetUid,
            targetCommissionId,
            assignedUid,
            assignedName,
            assignedCommissionId: targetCommissionId,
            category,
            subject,
            message,
            status: 'recibido',
            roomId,
            dueDate,
            closedAt: '',
            closedByUid: '',
            closedByName: '',
          });
          insertedCase = true;
        } catch (err) {
          if (attempt < 2) {
            radicado = await generateSequentialRadicado();
          } else {
            throw err;
          }
        }
      }

      let initialAttachments: ChatAttachment[] = [];
      if (Array.isArray(body.attachments) && body.attachments.length > 0) {
        const reqMediaIds = body.attachments
          .slice(0, 4)
          .map((a: { mediaId?: string }) => String(a?.mediaId || '').trim())
          .filter(Boolean);
        const uploadedRows =
          reqMediaIds.length > 0
            ? await db
                .select({
                  id: mediaFiles.id,
                  fileName: mediaFiles.fileName,
                  mimeType: mediaFiles.mimeType,
                  fileSize: mediaFiles.fileSize,
                })
                .from(mediaFiles)
                .where(
                  and(
                    inArray(mediaFiles.id, reqMediaIds),
                    eq(mediaFiles.uploadedByUid, citizen.uid)
                  )
                )
            : [];
        const fileMap = new Map(uploadedRows.map((f) => [f.id, f]));
        for (const mId of reqMediaIds) {
          const f = fileMap.get(mId);
          if (!f) continue;
          initialAttachments.push({
            id: newId('att'),
            mediaId: f.id,
            url: `/api/chat/media/${f.id}`,
            fileName: f.fileName,
            mimeType: f.mimeType,
            fileSize: f.fileSize,
            kind: classifyCitizenAttachmentKind(f.mimeType, f.fileName),
          });
        }
      }

      const initialBody = `[${category}] ${subject}\n\n${message}`;
      const preview = `${radicado}: ${subject}`.slice(0, 110);
      const firstKind: ChatMessageKind =
        initialAttachments.length > 0
          ? initialAttachments[0].kind === 'image'
            ? 'image'
            : 'file'
          : 'text';

      await db.insert(chatRooms).values({
        id: roomId,
        type: 'citizen',
        name: `${radicado} · ${citizen.fullName}`,
        commissionId: targetCommissionId,
        citizenCaseId: caseId,
        directKey: null,
        lastMessageAt: nowIso,
        lastMessagePreview: preview,
        lastMessageSenderName: citizen.fullName,
      });

      const memberValues = Array.from(recipientUids).map((uid) => {
        const u = councilorByUid.get(uid);
        return {
          roomId,
          uid,
          role: u && isLeadershipTier(u.accessTier) ? 'admin' : 'member',
        };
      });
      if (memberValues.length > 0) {
        await db.insert(chatMembers).values(memberValues).onConflictDoNothing();
      }

      if (initialAttachments.length > 0) {
        await db
          .insert(chatMediaAccess)
          .values(
            initialAttachments.map((att) => ({
              mediaId: att.mediaId,
              roomId,
              uploadedByUid: citizen.uid,
            }))
          )
          .onConflictDoNothing();
      }

      await db.insert(chatMessages).values({
        id: firstMsgId,
        roomId,
        senderUid: citizen.uid,
        senderType: 'citizen',
        kind: firstKind,
        body: initialBody,
        replyToId: '',
        forwardedFrom: null,
        attachments: initialAttachments,
        mentions: [],
        sentAt: nowIso,
        createdAt: now,
      });

      if (recipientUids.size > 0) {
        await db
          .insert(chatMessageReceipts)
          .values(
            Array.from(recipientUids).map((rUid) => ({
              messageId: firstMsgId,
              recipientUid: rUid,
              recipientType: 'councilor',
              sentAt: nowIso,
              deliveredAt: '',
              seenAt: '',
            }))
          )
          .onConflictDoNothing();
      }

      await db.insert(contactMessages).values({
        id: newId('msg'),
        senderName: citizen.fullName,
        senderEmail: citizen.email,
        subject,
        message,
        category,
        targetType,
        targetUid,
        radicado,
        citizenUid: citizen.uid,
        status: 'nuevo',
      });

      const notifyTargets =
        targetType === 'councilor' && targetUid
          ? Array.from(new Set([targetUid, ...boardUsers.map((b) => b.uid)]))
          : boardUsers.map((b) => b.uid);

      for (const nUid of notifyTargets) {
        await createPortalNotification({
          userUid: nUid,
          type: 'ciudadano_mensaje',
          title: `Nuevo mensaje ciudadano (${radicado})`,
          message: `${citizen.fullName}: "${subject}" (${category})`,
          linkModule: 'chat',
          relatedId: roomId,
        });
      }

      res.json({
        ok: true,
        radicado,
        roomId,
        dueDate,
        case: {
          id: caseId,
          radicado,
          citizenUid: citizen.uid,
          citizenName: citizen.fullName,
          citizenEmail: citizen.email,
          targetType,
          targetUid,
          assignedUid,
          assignedName,
          category,
          subject,
          message,
          status: 'recibido',
          roomId,
          dueDate,
          unreadForCitizen: 0,
          createdAt: nowIso,
          updatedAt: nowIso,
        } satisfies CitizenCase,
      });
    } catch (error) {
      console.error('POST /api/citizen/cases error:', error);
      res.status(500).json({ error: 'No fue posible radicar tu mensaje ciudadano.' });
    }
  });

  app.get('/api/citizen/cases/:id/messages', requireCitizenAuth, async (req: CitizenAuthedRequest, res) => {
    try {
      const citizen = req.citizenAccount!;
      const caseId = String(req.params.id || '').trim();

      const [cCase] = await db
        .select()
        .from(citizenCases)
        .where(and(eq(citizenCases.id, caseId), eq(citizenCases.citizenUid, citizen.uid)))
        .limit(1);
      if (!cCase) {
        res.status(404).json({ error: 'Caso ciudadano no encontrado.' });
        return;
      }

      const [config, rows] = await Promise.all([
        ensureCitizenPortalConfig(),
        db
          .select()
          .from(chatMessages)
          .where(eq(chatMessages.roomId, cCase.roomId))
          .orderBy(chatMessages.createdAt),
      ]);

      const councilorMsgIds = rows
        .filter((r) => r.senderType !== 'citizen' && !r.deletedAt)
        .map((r) => r.id);
      if (councilorMsgIds.length > 0) {
        const nowIso = new Date().toISOString();
        await db
          .update(chatMessageReceipts)
          .set({ deliveredAt: nowIso })
          .where(
            and(
              inArray(chatMessageReceipts.messageId, councilorMsgIds),
              eq(chatMessageReceipts.recipientUid, citizen.uid),
              eq(chatMessageReceipts.deliveredAt, '')
            )
          );
      }

      const messages = await hydrateMessagesForCitizen(
        rows,
        citizen,
        cCase.id,
        config.showSeenToCitizen
      );

      res.json({
        case: {
          id: cCase.id,
          radicado: cCase.radicado,
          subject: cCase.subject,
          category: cCase.category,
          status: cCase.status,
          assignedName: cCase.assignedName,
          dueDate: cCase.dueDate,
          roomId: cCase.roomId,
        },
        messages,
        legalNoticeChat: config.legalNoticeChat,
        showSeenToCitizen: config.showSeenToCitizen,
        serverTime: new Date().toISOString(),
      });
    } catch (error) {
      console.error('GET /api/citizen/cases/:id/messages error:', error);
      res.status(500).json({ error: 'No fue posible cargar la conversación del caso.' });
    }
  });

  app.get('/api/citizen/cases/:id/poll', requireCitizenAuth, async (req: CitizenAuthedRequest, res) => {
    try {
      const citizen = req.citizenAccount!;
      const caseId = String(req.params.id || '').trim();
      const [cCase] = await db
        .select()
        .from(citizenCases)
        .where(and(eq(citizenCases.id, caseId), eq(citizenCases.citizenUid, citizen.uid)))
        .limit(1);
      if (!cCase) {
        res.status(404).json({ error: 'Caso ciudadano no encontrado.' });
        return;
      }

      const [config, rows] = await Promise.all([
        ensureCitizenPortalConfig(),
        db
          .select()
          .from(chatMessages)
          .where(eq(chatMessages.roomId, cCase.roomId))
          .orderBy(chatMessages.createdAt),
      ]);

      const councilorMsgIds = rows
        .filter((r) => r.senderType !== 'citizen' && !r.deletedAt)
        .map((r) => r.id);
      if (councilorMsgIds.length > 0) {
        const nowIso = new Date().toISOString();
        await db
          .update(chatMessageReceipts)
          .set({ deliveredAt: nowIso })
          .where(
            and(
              inArray(chatMessageReceipts.messageId, councilorMsgIds),
              eq(chatMessageReceipts.recipientUid, citizen.uid),
              eq(chatMessageReceipts.deliveredAt, '')
            )
          );
      }

      const messages = await hydrateMessagesForCitizen(
        rows,
        citizen,
        cCase.id,
        config.showSeenToCitizen
      );

      res.json({
        status: cCase.status,
        assignedName: cCase.assignedName,
        messages,
        serverTime: new Date().toISOString(),
      });
    } catch (error) {
      console.error('GET /api/citizen/cases/:id/poll error:', error);
      res.status(500).json({ error: 'Error actualizando conversación.' });
    }
  });

  app.post('/api/citizen/cases/:id/seen', requireCitizenAuth, async (req: CitizenAuthedRequest, res) => {
    try {
      const citizen = req.citizenAccount!;
      const caseId = String(req.params.id || '').trim();
      const [cCase] = await db
        .select()
        .from(citizenCases)
        .where(and(eq(citizenCases.id, caseId), eq(citizenCases.citizenUid, citizen.uid)))
        .limit(1);
      if (!cCase) {
        res.status(404).json({ error: 'Caso no encontrado.' });
        return;
      }

      const rawIds = Array.isArray(req.body?.messageIds) ? req.body.messageIds : [];
      const messageIds: string[] = rawIds
        .map((id: unknown) => String(id || '').trim())
        .filter(Boolean)
        .slice(0, 60);
      if (messageIds.length === 0) {
        res.json({ ok: true });
        return;
      }

      const validMsgs = await db
        .select({ id: chatMessages.id })
        .from(chatMessages)
        .where(
          and(
            eq(chatMessages.roomId, cCase.roomId),
            inArray(chatMessages.id, messageIds),
            ne(chatMessages.senderUid, citizen.uid)
          )
        );
      const validIds = validMsgs.map((m) => m.id);
      if (validIds.length > 0) {
        const nowIso = new Date().toISOString();
        for (const msgId of validIds) {
          await db
            .insert(chatMessageReceipts)
            .values({
              messageId: msgId,
              recipientUid: citizen.uid,
              recipientType: 'citizen',
              sentAt: nowIso,
              deliveredAt: nowIso,
              seenAt: nowIso,
            })
            .onConflictDoUpdate({
              target: [chatMessageReceipts.messageId, chatMessageReceipts.recipientUid],
              set: {
                seenAt: nowIso,
                deliveredAt: nowIso,
              },
            });
        }
      }
      res.json({ ok: true });
    } catch (error) {
      console.error('POST /api/citizen/cases/:id/seen error:', error);
      res.status(500).json({ error: 'No se pudo registrar lectura.' });
    }
  });

  app.post('/api/citizen/cases/:id/messages', requireCitizenAuth, async (req: CitizenAuthedRequest, res) => {
    try {
      const citizen = req.citizenAccount!;
      const caseId = String(req.params.id || '').trim();
      const [cCase] = await db
        .select()
        .from(citizenCases)
        .where(and(eq(citizenCases.id, caseId), eq(citizenCases.citizenUid, citizen.uid)))
        .limit(1);
      if (!cCase) {
        res.status(404).json({ error: 'Caso ciudadano no encontrado.' });
        return;
      }
      if (cCase.status === 'cerrado') {
        res.status(400).json({
          error: 'Este caso ya fue cerrado. Si tienes una nueva consulta, crea un nuevo mensaje en el buzón.',
        });
        return;
      }

      const rate = await checkAndIncrementHourlyRateLimit(
        `cit_msg_uid:${citizen.uid}`,
        CITIZEN_MSG_HOURLY_LIMIT * 2
      );
      if (!rate.allowed) {
        res.status(429).json({
          error: 'Has alcanzado el límite de mensajes por hora. Intenta nuevamente más tarde.',
        });
        return;
      }

      const bodyText = sanitizePlainText(req.body?.body, 3000);
      let attachments: ChatAttachment[] = [];
      if (Array.isArray(req.body?.attachments) && req.body.attachments.length > 0) {
        const mediaIds = req.body.attachments
          .slice(0, 5)
          .map((a: { mediaId?: string }) => String(a?.mediaId || '').trim())
          .filter(Boolean);
        const accessRows =
          mediaIds.length > 0
            ? await db
                .select()
                .from(chatMediaAccess)
                .where(
                  and(
                    inArray(chatMediaAccess.mediaId, mediaIds),
                    eq(chatMediaAccess.roomId, cCase.roomId)
                  )
                )
            : [];
        const allowedSet = new Set(accessRows.map((a) => a.mediaId));
        for (const a of req.body.attachments.slice(0, 5)) {
          const mediaId = String(a?.mediaId || '').trim();
          if (!mediaId || !allowedSet.has(mediaId)) continue;
          const fileName = String(a?.fileName || 'archivo').slice(0, 180);
          const mimeType = String(a?.mimeType || 'application/octet-stream').slice(0, 120);
          attachments.push({
            id: newId('att'),
            mediaId,
            url: `/api/chat/media/${mediaId}`,
            fileName,
            mimeType,
            fileSize: Math.max(0, Number(a?.fileSize) || 0),
            kind: classifyCitizenAttachmentKind(mimeType, fileName),
          });
        }
      }

      if (!bodyText && attachments.length === 0) {
        res.status(400).json({ error: 'Escribe un mensaje o adjunta un archivo.' });
        return;
      }

      let kind: ChatMessageKind = 'text';
      if (attachments.length > 0) {
        kind = attachments[0].kind === 'image' ? 'image' : 'file';
      }

      const msgId = newId('cmsg');
      const now = new Date();
      const nowIso = now.toISOString();

      await db.insert(chatMessages).values({
        id: msgId,
        roomId: cCase.roomId,
        senderUid: citizen.uid,
        senderType: 'citizen',
        kind,
        body: bodyText,
        replyToId: '',
        forwardedFrom: null,
        attachments,
        mentions: [],
        sentAt: nowIso,
        createdAt: now,
      });

      const preview = bodyText
        ? bodyText.replace(/\s+/g, ' ').slice(0, 110)
        : `Adjunto: ${attachments[0]?.fileName || 'archivo'}`;

      await Promise.all([
        db
          .update(chatRooms)
          .set({
            lastMessageAt: nowIso,
            lastMessagePreview: preview,
            lastMessageSenderName: citizen.fullName,
          })
          .where(eq(chatRooms.id, cCase.roomId)),
        db
          .update(citizenCases)
          .set({
            status: cCase.status === 'respondido' ? 'en_tramite' : cCase.status,
            updatedAt: now,
          })
          .where(eq(citizenCases.id, cCase.id)),
      ]);

      const roomMembers = await db
        .select()
        .from(chatMembers)
        .where(eq(chatMembers.roomId, cCase.roomId));

      if (roomMembers.length > 0) {
        await db
          .insert(chatMessageReceipts)
          .values(
            roomMembers.map((m) => ({
              messageId: msgId,
              recipientUid: m.uid,
              recipientType: 'councilor',
              sentAt: nowIso,
              deliveredAt: '',
              seenAt: '',
            }))
          )
          .onConflictDoNothing();
      }

      const notifyUids = cCase.assignedUid
        ? [cCase.assignedUid]
        : roomMembers.slice(0, 5).map((m) => m.uid);
      for (const nUid of notifyUids) {
        await createPortalNotification({
          userUid: nUid,
          type: 'ciudadano_mensaje',
          title: `Nuevo mensaje en ${cCase.radicado}`,
          message: `${citizen.fullName}: ${preview}`,
          linkModule: 'chat',
          relatedId: cCase.roomId,
        });
      }

      const config = await ensureCitizenPortalConfig();
      const [inserted] = await db
        .select()
        .from(chatMessages)
        .where(eq(chatMessages.id, msgId))
        .limit(1);
      const [hydrated] = await hydrateMessagesForCitizen(
        inserted ? [inserted] : [],
        citizen,
        cCase.id,
        config.showSeenToCitizen
      );
      res.json({ ok: true, message: hydrated });
    } catch (error) {
      console.error('POST /api/citizen/cases/:id/messages error:', error);
      res.status(500).json({ error: 'No fue posible enviar tu mensaje.' });
    }
  });

  app.post('/api/citizen/media/upload', requireCitizenAuth, async (req: CitizenAuthedRequest, res) => {
    try {
      const citizen = req.citizenAccount!;
      const fileNameRaw = String(req.body?.fileName || 'archivo');
      const safeFileName =
        fileNameRaw.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 180) || 'archivo';
      const dotIdx = safeFileName.lastIndexOf('.');
      const ext = dotIdx >= 0 ? safeFileName.slice(dotIdx).toLowerCase() : '';
      if (DANGEROUS_EXTS.has(ext)) {
        res.status(400).json({ error: 'Tipo de archivo no permitido por seguridad.' });
        return;
      }

      const mimeType = String(req.body?.mimeType || '').split(';')[0].trim().toLowerCase();
      if (!ALLOWED_CITIZEN_ATTACHMENT_MIMES.has(mimeType)) {
        res.status(400).json({
          error: 'Solo se permiten imágenes (JPG, PNG, WebP, GIF), PDF, Word o texto plano.',
        });
        return;
      }

      let b64 = String(req.body?.base64Data || '').trim();
      const match = b64.match(/^data:[^;]+;base64,(.+)$/i);
      if (match) b64 = match[1];
      const buffer = Buffer.from(b64, 'base64');
      if (buffer.length === 0 || buffer.length > 8 * 1024 * 1024) {
        res.status(400).json({ error: 'El archivo debe pesar máximo 8 MB.' });
        return;
      }

      const magic = inspectMediaMagic(buffer, mimeType);
      if (!magic.ok) {
        res.status(400).json({ error: magic.reason || 'Archivo inválido.' });
        return;
      }

      const mediaId = newId('cmedia');
      await db.insert(mediaFiles).values({
        id: mediaId,
        fileName: safeFileName,
        mimeType,
        fileSize: buffer.length,
        contentBase64: buffer.toString('base64'),
        uploadedByUid: citizen.uid,
      });

      res.json({
        id: mediaId,
        mediaId,
        url: `/api/citizen/media/${mediaId}`,
        fileName: safeFileName,
        mimeType,
        fileSize: buffer.length,
        kind: classifyCitizenAttachmentKind(mimeType, safeFileName),
      });
    } catch (error) {
      console.error('POST /api/citizen/media/upload error:', error);
      res.status(500).json({ error: 'No se pudo subir el archivo.' });
    }
  });

  app.post('/api/citizen/cases/:id/media/upload', requireCitizenAuth, async (req: CitizenAuthedRequest, res) => {
    try {
      const citizen = req.citizenAccount!;
      const caseId = String(req.params.id || '').trim();
      const [cCase] = await db
        .select()
        .from(citizenCases)
        .where(and(eq(citizenCases.id, caseId), eq(citizenCases.citizenUid, citizen.uid)))
        .limit(1);
      if (!cCase || cCase.status === 'cerrado') {
        res.status(403).json({ error: 'No puedes adjuntar archivos a este caso.' });
        return;
      }

      const fileNameRaw = String(req.body?.fileName || 'archivo');
      const safeFileName =
        fileNameRaw.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 180) || 'archivo';
      const dotIdx = safeFileName.lastIndexOf('.');
      const ext = dotIdx >= 0 ? safeFileName.slice(dotIdx).toLowerCase() : '';
      if (DANGEROUS_EXTS.has(ext)) {
        res.status(400).json({ error: 'Tipo de archivo no permitido por seguridad.' });
        return;
      }

      const mimeType = String(req.body?.mimeType || '').split(';')[0].trim().toLowerCase();
      if (!ALLOWED_CITIZEN_ATTACHMENT_MIMES.has(mimeType)) {
        res.status(400).json({
          error: 'Solo se permiten imágenes (JPG, PNG, WebP, GIF), PDF, Word o texto plano.',
        });
        return;
      }

      let b64 = String(req.body?.base64Data || '').trim();
      const match = b64.match(/^data:[^;]+;base64,(.+)$/i);
      if (match) b64 = match[1];
      const buffer = Buffer.from(b64, 'base64');
      if (buffer.length === 0 || buffer.length > 8 * 1024 * 1024) {
        res.status(400).json({ error: 'El archivo debe pesar máximo 8 MB.' });
        return;
      }

      const magic = inspectMediaMagic(buffer, mimeType);
      if (!magic.ok) {
        res.status(400).json({ error: magic.reason || 'Archivo inválido.' });
        return;
      }

      const mediaId = newId('cmedia');
      await db.insert(mediaFiles).values({
        id: mediaId,
        fileName: safeFileName,
        mimeType,
        fileSize: buffer.length,
        contentBase64: buffer.toString('base64'),
        uploadedByUid: citizen.uid,
      });

      await db.insert(chatMediaAccess).values({
        mediaId,
        roomId: cCase.roomId,
        uploadedByUid: citizen.uid,
      });

      res.json({
        id: mediaId,
        mediaId,
        url: `/api/citizen/cases/${cCase.id}/media/${mediaId}`,
        fileName: safeFileName,
        mimeType,
        fileSize: buffer.length,
        kind: classifyCitizenAttachmentKind(mimeType, safeFileName),
      });
    } catch (error) {
      console.error('POST /api/citizen/cases/:id/media/upload error:', error);
      res.status(500).json({ error: 'No se pudo subir el archivo.' });
    }
  });

  app.get('/api/citizen/cases/:id/media/:mediaId', requireCitizenAuth, async (req: CitizenAuthedRequest, res) => {
    try {
      const citizen = req.citizenAccount!;
      const caseId = String(req.params.id || '').trim();
      const mediaId = String(req.params.mediaId || '').trim();

      const [cCase] = await db
        .select()
        .from(citizenCases)
        .where(and(eq(citizenCases.id, caseId), eq(citizenCases.citizenUid, citizen.uid)))
        .limit(1);
      if (!cCase) {
        res.status(403).send('Acceso denegado');
        return;
      }

      const [access] = await db
        .select()
        .from(chatMediaAccess)
        .where(and(eq(chatMediaAccess.mediaId, mediaId), eq(chatMediaAccess.roomId, cCase.roomId)))
        .limit(1);
      if (!access) {
        res.status(404).send('Archivo no encontrado');
        return;
      }

      const [file] = await db
        .select()
        .from(mediaFiles)
        .where(eq(mediaFiles.id, mediaId))
        .limit(1);
      if (!file) {
        res.status(404).send('Archivo no encontrado');
        return;
      }

      const buf = Buffer.from(file.contentBase64, 'base64');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.setHeader('Content-Type', file.mimeType || 'application/octet-stream');
      res.setHeader('Content-Length', String(buf.length));
      if (!file.mimeType.startsWith('image/') && file.mimeType !== 'application/pdf') {
        const cleanName = (file.fileName || 'archivo').replace(/["\r\n]/g, '');
        res.setHeader('Content-Disposition', `attachment; filename="${cleanName}"`);
      }
      res.send(buf);
    } catch (error) {
      console.error('GET /api/citizen/cases/:id/media/:mediaId error:', error);
      res.status(500).send('Error al leer archivo');
    }
  });
}
