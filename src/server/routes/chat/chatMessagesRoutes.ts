import dns from 'node:dns/promises';
import net from 'node:net';
import express from 'express';
import { and, desc, eq, inArray, lt, sql } from 'drizzle-orm';
import { db } from '../../../db/index.ts';
import {
  chatMediaAccess,
  chatMembers,
  chatMessageReceipts,
  chatMessages,
  chatPins,
  chatReactions,
  chatRooms,
  chatStarredMessages,
  chatViewOnceOpens,
  citizenAccounts,
  citizenCases,
  contactMessages,
  publicCouncilors,
} from '../../../db/schema.ts';
import {
  type AuthedRequest,
  createPortalNotification,
  logServerAudit,
  newId,
  requireAuth,
  requirePermission,
  sendPermissionDenied,
  userHasPermission,
} from '../../helpers.ts';
import { signViewOnceToken } from '../../security.ts';
import { sendCitizenReplyNotificationEmail } from '../../services/mailer.ts';
import { classifyAttachmentKind } from '../../services/chatMediaValidation.ts';
import { ALLOWED_CHAT_EMOJI_KEYS } from '../../services/chatSync.ts';
import type {
  ChatAttachment,
  ChatContactData,
  ChatForwardedMeta,
  ChatLinkPreview,
  ChatLocationData,
  ChatMeetingData,
  ChatMeetingRsvpStatus,
  ChatMessage,
  ChatMessageKind,
  ChatPinItem,
  ChatPollData,
} from '../../../types/cmj.ts';
import {
  TYPING_WINDOW_MS,
  buildMessagePreviewText,
  buildRoomsForUser,
  canUserAccessCitizenCase,
  checkSendRateLimit,
  cleanupUnusedChatMedia,
  getMemberOrNull,
  hydrateMessages,
  hydrateReactionsForMessages,
  hydrateReceiptsForMessages,
  hydrateViewOnceOpens,
  isMemberMutedNow,
  isMessageVisibleToUser,
  isUsersBlocked,
  loadUsersDirectoryMap,
  markMessagesDeliveredForUser,
  sanitizeMessageBody,
  touchUserPresence,
} from './chatHelpers.ts';

function isPrivateOrDisallowedIp(ipRaw: string): boolean {
  const ip = ipRaw.replace(/^::ffff:/i, '');
  const version = net.isIP(ip);
  if (version === 4) {
    const parts = ip.split('.').map(Number);
    if (parts.length !== 4 || parts.some((n) => !Number.isFinite(n))) return true;
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true; // multicast / reserved
    return false;
  }
  if (version === 6) {
    const lower = ip.toLowerCase();
    if (lower === '::' || lower === '::1') return true;
    if (lower.startsWith('fc') || lower.startsWith('fd')) return true; // unique local
    if (lower.startsWith('fe80') || lower.startsWith('ff')) return true; // link-local / multicast
    return false;
  }
  return true;
}

async function assertPublicHttpUrl(rawUrl: string): Promise<URL> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('URL no válida');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('Solo se admiten enlaces HTTP/HTTPS');
  }
  if (parsed.username || parsed.password) {
    throw new Error('URL no permitida');
  }
  const hostname = parsed.hostname.toLowerCase();
  if (
    !hostname ||
    hostname === 'localhost' ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    throw new Error('Destino restringido');
  }
  if (net.isIP(hostname)) {
    if (isPrivateOrDisallowedIp(hostname)) {
      throw new Error('IP privada o restringida');
    }
    return parsed;
  }
  const records = await dns.lookup(hostname, { all: true, verbatim: true });
  if (!records.length || records.some((r) => isPrivateOrDisallowedIp(r.address))) {
    throw new Error('Destino resuelto en red privada o no pública');
  }
  return parsed;
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function extractMetaTag(html: string, key: string): string {
  const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re1 = new RegExp(
    `<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']{1,400})["']`,
    'i'
  );
  const m1 = html.match(re1);
  if (m1?.[1]) return decodeHtmlEntities(m1[1]);
  const re2 = new RegExp(
    `<meta[^>]+content=["']([^"']{1,400})["'][^>]+(?:property|name)=["']${escaped}["']`,
    'i'
  );
  const m2 = html.match(re2);
  return m2?.[1] ? decodeHtmlEntities(m2[1]) : '';
}

function sanitizeLinkPreviewInput(raw: unknown): ChatLinkPreview | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const url = typeof obj.url === 'string' ? obj.url.trim() : '';
  const title = sanitizeMessageBody(obj.title).slice(0, 140);
  if (!url || !/^https?:\/\//i.test(url) || !title) return null;
  const description = sanitizeMessageBody(obj.description).slice(0, 220) || undefined;
  const siteName = sanitizeMessageBody(obj.siteName).slice(0, 80) || undefined;
  const imgRaw = typeof obj.imageUrl === 'string' ? obj.imageUrl.trim() : '';
  const imageUrl = /^https?:\/\//i.test(imgRaw) ? imgRaw.slice(0, 500) : undefined;
  return { url: url.slice(0, 500), title, description, imageUrl, siteName };
}

export function registerChatMessagesRoutes(app: express.Express) {
  app.get('/api/chat/rooms/:id/messages', requireAuth, requirePermission('chat.usar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const roomId = String(req.params.id);
      const member = await getMemberOrNull(roomId, me.uid);
      if (!member) {
        res.status(403).json({ error: 'No tienes acceso a esta sala.' });
        return;
      }

      const limitRaw = Number(req.query.limit || 40);
      const limit = Math.min(80, Math.max(10, Number.isFinite(limitRaw) ? limitRaw : 40));
      const beforeRaw = typeof req.query.before === 'string' ? req.query.before.trim() : '';
      const beforeDate = beforeRaw && !Number.isNaN(Date.parse(beforeRaw)) ? new Date(beforeRaw) : null;

      const whereCond = beforeDate
        ? and(eq(chatMessages.roomId, roomId), lt(chatMessages.createdAt, beforeDate))
        : eq(chatMessages.roomId, roomId);

      const [rowsDesc, dir, pinRows, allMembers] = await Promise.all([
        db
          .select()
          .from(chatMessages)
          .where(whereCond)
          .orderBy(desc(chatMessages.createdAt))
          .limit(limit * 2 + 1),
        loadUsersDirectoryMap(),
        db
          .select()
          .from(chatPins)
          .where(eq(chatPins.roomId, roomId))
          .orderBy(desc(chatPins.createdAt)),
        db.select().from(chatMembers).where(eq(chatMembers.roomId, roomId)),
      ]);

      const nowMs = Date.now();
      const visibleDesc = rowsDesc.filter((r) => isMessageVisibleToUser(r, member, nowMs));
      const hasMore = visibleDesc.length > limit;
      const sliced = visibleDesc.slice(0, limit).reverse();

      const incomingIds = sliced
        .filter((r) => r.senderUid !== me.uid && !r.deletedAt && !r.isSystem)
        .map((r) => r.id);
      if (incomingIds.length > 0 && !member.leftAt) {
        await markMessagesDeliveredForUser(incomingIds, me.uid);
      }

      const messages = await hydrateMessages(sliced, roomId, me.uid, dir.userMap, dir.citizenMap);

      const lastReadMs = member.lastReadAt ? Date.parse(member.lastReadAt) : 0;
      const firstUnreadMsg = messages.find(
        (m) =>
          m.senderUid !== me.uid &&
          !m.deletedAt &&
          !m.isSystem &&
          (!lastReadMs || Number.isNaN(lastReadMs) || Date.parse(m.createdAt) > lastReadMs)
      );

      const pinnedMsgIds = pinRows.map((p) => p.messageId);
      const pinnedMsgsRaw =
        pinnedMsgIds.length > 0
          ? await db
              .select()
              .from(chatMessages)
              .where(and(eq(chatMessages.roomId, roomId), inArray(chatMessages.id, pinnedMsgIds)))
          : [];
      const visiblePinnedRaw = pinnedMsgsRaw.filter((r) => isMessageVisibleToUser(r, member, nowMs));
      const hydratedPinnedMsgs = await hydrateMessages(
        visiblePinnedRaw,
        roomId,
        me.uid,
        dir.userMap,
        dir.citizenMap
      );
      const pinnedMsgMap = new Map(hydratedPinnedMsgs.map((m) => [m.id, m]));

      const pins: ChatPinItem[] = pinRows
        .map((p) => ({
          id: p.id,
          roomId: p.roomId,
          messageId: p.messageId,
          pinnedByUid: p.pinnedByUid,
          pinnedByName: dir.userMap.get(p.pinnedByUid)?.fullName || 'Mesa Directiva',
          createdAt: new Date(p.createdAt).toISOString(),
          message: pinnedMsgMap.get(p.messageId) || null,
        }))
        .filter((p) => p.message && !p.message.deletedAt);

      const otherLastReadAt = allMembers
        .filter((m) => m.uid !== me.uid && !m.leftAt && dir.userMap.get(m.uid)?.active !== false)
        .reduce((maxIso, m) => {
          if (!m.lastReadAt) return maxIso;
          if (!maxIso) return m.lastReadAt;
          return Date.parse(m.lastReadAt) > Date.parse(maxIso) ? m.lastReadAt : maxIso;
        }, '');

      res.json({
        messages,
        hasMore,
        firstUnreadMessageId: firstUnreadMsg?.id || null,
        pins,
        otherLastReadAt,
        serverTime: new Date().toISOString(),
      });
    } catch (error) {
      console.error('GET /api/chat/rooms/:id/messages error:', error);
      res.status(500).json({ error: 'No fue posible cargar los mensajes.' });
    }
  });

  app.get('/api/chat/rooms/:id/poll', requireAuth, requirePermission('chat.usar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const roomId = String(req.params.id);
      const member = await getMemberOrNull(roomId, me.uid);
      if (!member) {
        res.status(403).json({ error: 'No tienes acceso a esta sala.' });
        return;
      }

      await touchUserPresence(me.uid);

      const sinceRaw = typeof req.query.since === 'string' ? req.query.since.trim() : '';
      const sinceMs = sinceRaw && !Number.isNaN(Date.parse(sinceRaw)) ? Date.parse(sinceRaw) : 0;
      const recentWindowRaw = await db
        .select()
        .from(chatMessages)
        .where(eq(chatMessages.roomId, roomId))
        .orderBy(desc(chatMessages.createdAt))
        .limit(70);

      const nowMs = Date.now();
      const recentWindowRows = recentWindowRaw.filter((r) => isMessageVisibleToUser(r, member, nowMs));

      const incomingRecentIds = recentWindowRows
        .filter((r) => r.senderUid !== me.uid && !r.deletedAt && !r.isSystem)
        .map((r) => r.id);
      if (incomingRecentIds.length > 0 && !member.leftAt) {
        await markMessagesDeliveredForUser(incomingRecentIds, me.uid);
      }

      const changedRows =
        sinceMs > 0
          ? recentWindowRows
              .filter((r) => {
                const createdMs = new Date(r.createdAt).getTime();
                const editedMs = r.editedAt ? Date.parse(r.editedAt) : 0;
                const deletedMs = r.deletedAt ? Date.parse(r.deletedAt) : 0;
                const cutoff = sinceMs - 2000;
                return createdMs > cutoff || editedMs > cutoff || deletedMs > cutoff;
              })
              .reverse()
          : recentWindowRows.slice(0, 40).reverse();

      const [dir, pinRows, allRoomMembers, roomSummaryBundle] = await Promise.all([
        loadUsersDirectoryMap(),
        db
          .select()
          .from(chatPins)
          .where(eq(chatPins.roomId, roomId))
          .orderBy(desc(chatPins.createdAt)),
        db.select().from(chatMembers).where(eq(chatMembers.roomId, roomId)),
        buildRoomsForUser(me.uid, me.accessTier),
      ]);

      const [messages, reactionsByMessage, receiptUpdates, viewOnceUpdates] = await Promise.all([
        hydrateMessages(changedRows, roomId, me.uid, dir.userMap, dir.citizenMap),
        hydrateReactionsForMessages(
          recentWindowRows.map((r) => r.id),
          me.uid,
          dir.userMap,
          dir.citizenMap
        ),
        hydrateReceiptsForMessages(recentWindowRows, dir.userMap, dir.citizenMap),
        hydrateViewOnceOpens(recentWindowRows, me.uid),
      ]);

      const pollUpdates: Record<string, ChatPollData | null> = {};
      const meetingUpdates: Record<string, ChatMeetingData | null> = {};
      for (const r of recentWindowRows) {
        if (r.kind === 'poll' && !r.deletedAt) {
          pollUpdates[r.id] = r.pollData || null;
        } else if (r.kind === 'meeting' && !r.deletedAt) {
          meetingUpdates[r.id] = r.meetingData || null;
        }
      }

      const pinnedMsgIds = pinRows.map((p) => p.messageId);
      const pinnedMsgsRaw =
        pinnedMsgIds.length > 0
          ? await db
              .select()
              .from(chatMessages)
              .where(and(eq(chatMessages.roomId, roomId), inArray(chatMessages.id, pinnedMsgIds)))
          : [];
      const visiblePinnedRaw = pinnedMsgsRaw.filter((r) => isMessageVisibleToUser(r, member, nowMs));
      const hydratedPinnedMsgs = await hydrateMessages(
        visiblePinnedRaw,
        roomId,
        me.uid,
        dir.userMap,
        dir.citizenMap
      );
      const pinnedMsgMap = new Map(hydratedPinnedMsgs.map((m) => [m.id, m]));

      const pins: ChatPinItem[] = pinRows
        .map((p) => ({
          id: p.id,
          roomId: p.roomId,
          messageId: p.messageId,
          pinnedByUid: p.pinnedByUid,
          pinnedByName: dir.userMap.get(p.pinnedByUid)?.fullName || 'Mesa Directiva',
          createdAt: new Date(p.createdAt).toISOString(),
          message: pinnedMsgMap.get(p.messageId) || null,
        }))
        .filter((p) => p.message && !p.message.deletedAt);

      const typingUsers: Array<{ uid: string; fullName: string }> = [];
      const membersPresence: Record<string, { online: boolean; lastSeenAt: string }> = {};

      for (const rm of allRoomMembers) {
        if (rm.leftAt) continue;
        const u = dir.userMap.get(rm.uid);
        if (!u || !u.active) continue;
        membersPresence[rm.uid] = { online: u.online, lastSeenAt: u.lastSeenAt };

        if (rm.uid !== me.uid) {
          const pr = dir.presMap.get(rm.uid);
          if (pr && pr.typingRoomId === roomId && pr.typingUpdatedAt) {
            const tMs = Date.parse(pr.typingUpdatedAt);
            if (!Number.isNaN(tMs) && nowMs - tMs <= TYPING_WINDOW_MS) {
              typingUsers.push({ uid: rm.uid, fullName: u.fullName });
            }
          }
        }
      }

      const otherLastReadAt = allRoomMembers
        .filter((m) => m.uid !== me.uid && !m.leftAt && dir.userMap.get(m.uid)?.active !== false)
        .reduce((maxIso, m) => {
          if (!m.lastReadAt) return maxIso;
          if (!maxIso) return m.lastReadAt;
          return Date.parse(m.lastReadAt) > Date.parse(maxIso) ? m.lastReadAt : maxIso;
        }, '');

      res.json({
        serverTime: new Date().toISOString(),
        messages,
        reactionsByMessage,
        receiptUpdates,
        viewOnceUpdates,
        pollUpdates,
        meetingUpdates,
        pins,
        typingUsers,
        otherLastReadAt,
        membersPresence,
        unreadTotal: roomSummaryBundle.unreadTotal,
        roomsSummary: roomSummaryBundle.rooms.map((rm) => ({
          id: rm.id,
          unreadCount: rm.unreadCount,
          lastMessageAt: rm.lastMessageAt,
          lastMessagePreview: rm.lastMessagePreview,
          lastMessageSenderName: rm.lastMessageSenderName || '',
        })),
      });
    } catch (error) {
      console.error('GET /api/chat/rooms/:id/poll error:', error);
      res.status(500).json({ error: 'Error al actualizar el chat.' });
    }
  });

  app.post('/api/chat/rooms/:id/messages', requireAuth, requirePermission('chat.usar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const roomId = String(req.params.id);
      const member = await getMemberOrNull(roomId, me.uid);
      if (!member || member.leftAt) {
        res.status(403).json({ error: 'Ya no perteneces a esta conversación.' });
        return;
      }
      if (!checkSendRateLimit(me.uid)) {
        res.status(429).json({
          error: 'Estás enviando mensajes muy rápido. Espera unos segundos.',
        });
        return;
      }

      const [roomRow] = await db
        .select()
        .from(chatRooms)
        .where(eq(chatRooms.id, roomId))
        .limit(1);
      if (!roomRow || roomRow.deletedAt) {
        res.status(404).json({ error: 'Conversación no encontrada.' });
        return;
      }

      if (
        roomRow.type === 'group' &&
        roomRow.onlyAdminsSend &&
        member.role !== 'owner' &&
        member.role !== 'admin' &&
        roomRow.createdByUid !== me.uid &&
        !userHasPermission(me, 'chat.moderar')
      ) {
        res.status(403).json({
          error: 'En este grupo solo los administradores pueden enviar mensajes.',
        });
        return;
      }

      const roomMembers = await db
        .select()
        .from(chatMembers)
        .where(eq(chatMembers.roomId, roomId));

      if (roomRow.type === 'direct') {
        const other = roomMembers.find((m) => m.uid !== me.uid);
        if (other) {
          const blk = await isUsersBlocked(me.uid, other.uid);
          if (blk.blockedByA) {
            res.status(403).json({ error: 'Has bloqueado a este usuario. Desbloquéalo para enviar mensajes.' });
            return;
          }
          if (blk.blockedByB) {
            res.status(403).json({ error: 'No puedes enviar mensajes en esta conversación.' });
            return;
          }
        }
      }

      let linkedCase: typeof citizenCases.$inferSelect | null = null;
      if (roomRow.type === 'citizen') {
        const [cRow] = await db
          .select()
          .from(citizenCases)
          .where(eq(citizenCases.roomId, roomId))
          .limit(1);
        linkedCase = cRow || null;
        if (linkedCase && !canUserAccessCitizenCase(me.uid, me.accessTier, linkedCase)) {
          res.status(403).json({ error: 'No tienes acceso a este caso ciudadano.' });
          return;
        }
        if (linkedCase?.status === 'cerrado') {
          res.status(400).json({
            error: 'Este caso ciudadano está cerrado. Reabre su estado si necesitas enviar otra respuesta.',
          });
          return;
        }
      }

      const raw = req.body || {};
      const viewOnce = Boolean(raw.viewOnce);
      if (viewOnce && roomRow.type === 'citizen') {
        res.status(400).json({
          error:
            'Los casos ciudadanos requieren historial auditable (Ley 1755) y no admiten mensajes de una sola vista.',
        });
        return;
      }

      let bodyText = sanitizeMessageBody(raw.body);
      let kind: ChatMessageKind = [
        'text',
        'image',
        'video',
        'audio',
        'voice',
        'file',
        'poll',
        'location',
        'contact',
        'meeting',
      ].includes(raw.kind)
        ? raw.kind
        : 'text';
      let replyToId = typeof raw.replyToId === 'string' ? raw.replyToId.trim() : '';
      let forwardedFrom: ChatForwardedMeta | null = null;
      let sanitizedAttachments: ChatAttachment[] = [];
      let pollData: ChatPollData | null = null;
      let locationData: ChatLocationData | null = null;
      let contactData: ChatContactData | null = null;
      let meetingData: ChatMeetingData | null = null;
      let linkPreview: ChatLinkPreview | null = null;

      if (typeof raw.forwardFromMessageId === 'string' && raw.forwardFromMessageId.trim()) {
        const srcId = raw.forwardFromMessageId.trim();
        const [srcMsg] = await db
          .select()
          .from(chatMessages)
          .where(eq(chatMessages.id, srcId))
          .limit(1);
        if (!srcMsg || srcMsg.deletedAt || srcMsg.isSystem) {
          res.status(404).json({ error: 'El mensaje a reenviar ya no está disponible.' });
          return;
        }
        if (srcMsg.viewOnce) {
          res.status(400).json({ error: 'No se pueden reenviar mensajes configurados para ver una vez.' });
          return;
        }
        const srcMem = await getMemberOrNull(srcMsg.roomId, me.uid);
        if (!srcMem) {
          res.status(403).json({ error: 'No tienes acceso al mensaje original.' });
          return;
        }
        const [srcRoom] = await db
          .select({ name: chatRooms.name })
          .from(chatRooms)
          .where(eq(chatRooms.id, srcMsg.roomId))
          .limit(1);
        const [srcSender] = await db
          .select({ fullName: publicCouncilors.fullName })
          .from(publicCouncilors)
          .where(eq(publicCouncilors.uid, srcMsg.senderUid))
          .limit(1);

        bodyText = srcMsg.body;
        kind = (srcMsg.kind as ChatMessageKind) || 'text';
        sanitizedAttachments = Array.isArray(srcMsg.attachments) ? srcMsg.attachments : [];
        locationData = srcMsg.locationData || null;
        contactData = srcMsg.contactData || null;
        meetingData = srcMsg.meetingData || null;
        linkPreview = srcMsg.linkPreview || null;
        forwardedFrom = {
          fromRoomName: srcRoom?.name || 'Chat CMJ',
          fromSenderName: srcSender?.fullName || 'Consejero CMJ',
          originalMessageId: srcMsg.id,
        };
        replyToId = '';
      } else {
        if (replyToId) {
          const [targetReply] = await db
            .select({ id: chatMessages.id, roomId: chatMessages.roomId })
            .from(chatMessages)
            .where(and(eq(chatMessages.id, replyToId), eq(chatMessages.roomId, roomId)))
            .limit(1);
          if (!targetReply) {
            replyToId = '';
          }
        }

        if (kind === 'poll') {
          if (roomRow.type === 'citizen') {
            res.status(400).json({ error: 'No se admiten encuestas internas en casos ciudadanos.' });
            return;
          }
          const q = sanitizeMessageBody(raw.pollData?.question).slice(0, 220);
          const rawOpts = Array.isArray(raw.pollData?.options) ? raw.pollData.options : [];
          const cleanOpts = rawOpts
            .map((o: { text?: string }, idx: number) => ({
              id: newId(`opt${idx}`),
              text: sanitizeMessageBody(typeof o === 'string' ? o : o?.text).slice(0, 120),
              voterUids: [] as string[],
            }))
            .filter((o: { text: string }) => Boolean(o.text))
            .slice(0, 10);
          if (!q || cleanOpts.length < 2) {
            res.status(400).json({ error: 'La encuesta requiere una pregunta y al menos 2 opciones.' });
            return;
          }
          pollData = {
            question: q,
            allowMultiple: Boolean(raw.pollData?.allowMultiple),
            options: cleanOpts,
          };
          bodyText = q;
        } else if (kind === 'location') {
          const lat = Number(raw.locationData?.lat);
          const lng = Number(raw.locationData?.lng);
          const label = sanitizeMessageBody(raw.locationData?.label || 'Ubicación compartida').slice(0, 140);
          const address = sanitizeMessageBody(raw.locationData?.address).slice(0, 220) || undefined;
          if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
            res.status(400).json({ error: 'Coordenadas de ubicación inválidas.' });
            return;
          }
          locationData = { lat, lng, label: label || 'Ubicación compartida', address };
          if (!bodyText) bodyText = label;
        } else if (kind === 'contact') {
          const targetUid = String(raw.contactData?.councilorUid || '').trim();
          const dirTmp = await loadUsersDirectoryMap();
          const target = dirTmp.userMap.get(targetUid);
          if (!target || !target.active) {
            res.status(404).json({ error: 'Consejero de contacto no encontrado o inactivo.' });
            return;
          }
          contactData = {
            councilorUid: target.uid,
            fullName: target.fullName,
            roleLabel: target.roleLabel,
            commissionName: target.commissionName,
            phone: target.phone || undefined,
            email: target.email || undefined,
            photoUrl: target.thumbUrl || target.photoUrl || undefined,
          };
          if (!bodyText) bodyText = target.fullName;
        } else if (kind === 'meeting') {
          if (roomRow.type === 'citizen') {
            res.status(400).json({ error: 'Las convocatorias de reunión son exclusivas de salas internas del CMJ.' });
            return;
          }
          const mRaw = raw.meetingData || {};
          const title = sanitizeMessageBody(mRaw.title).slice(0, 160);
          const dateIso = String(mRaw.dateIso || '').trim().slice(0, 16);
          const startTime = String(mRaw.startTime || '').trim().slice(0, 10);
          const endTime = String(mRaw.endTime || '').trim().slice(0, 10) || undefined;
          const location = sanitizeMessageBody(mRaw.location || 'Por definir').slice(0, 180);
          const description = sanitizeMessageBody(mRaw.description).slice(0, 600) || undefined;
          if (!title || !/^\d{4}-\d{2}-\d{2}$/.test(dateIso) || !startTime) {
            res.status(400).json({ error: 'La convocatoria requiere título, fecha (AAAA-MM-DD) y hora de inicio.' });
            return;
          }
          meetingData = {
            title,
            dateIso,
            startTime,
            endTime,
            location,
            description,
            rsvps: {
              [me.uid]: {
                fullName: me.fullName,
                roleLabel: me.roleLabel,
                status: 'asistire',
                updatedAt: new Date().toISOString(),
              },
            },
          };
          if (!bodyText) bodyText = title;
        }

        if (raw.linkPreview) {
          linkPreview = sanitizeLinkPreviewInput(raw.linkPreview);
        }

        if (Array.isArray(raw.attachments) && raw.attachments.length > 0) {
          const mediaIds = raw.attachments
            .slice(0, 8)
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
                      eq(chatMediaAccess.roomId, roomId)
                    )
                  )
              : [];
          const allowedMediaSet = new Set(accessRows.map((a) => a.mediaId));

          for (const a of raw.attachments.slice(0, 8)) {
            const mediaId = String(a?.mediaId || '').trim();
            if (!mediaId || !allowedMediaSet.has(mediaId)) continue;
            sanitizedAttachments.push({
              id: newId('att'),
              mediaId,
              url: `/api/chat/media/${mediaId}`,
              fileName: String(a?.fileName || 'archivo').slice(0, 180),
              mimeType: String(a?.mimeType || 'application/octet-stream').slice(0, 120),
              fileSize: Math.max(0, Number(a?.fileSize) || 0),
              kind: classifyAttachmentKind(
                String(a?.mimeType || ''),
                String(a?.fileName || ''),
                typeof a?.kind === 'string' ? a.kind : undefined
              ),
              durationSec: Number.isFinite(Number(a?.durationSec))
                ? Math.max(0, Math.round(Number(a.durationSec)))
                : undefined,
              width: Number.isFinite(Number(a?.width)) ? Number(a.width) : undefined,
              height: Number.isFinite(Number(a?.height)) ? Number(a.height) : undefined,
            });
          }
        }
      }

      if (
        !bodyText &&
        sanitizedAttachments.length === 0 &&
        !pollData &&
        !locationData &&
        !contactData &&
        !meetingData
      ) {
        res.status(400).json({ error: 'Escribe un mensaje o adjunta un archivo.' });
        return;
      }

      if (sanitizedAttachments.length > 0 && kind === 'text') {
        const firstKind = sanitizedAttachments[0].kind;
        if (firstKind === 'image') kind = 'image';
        else if (firstKind === 'video') kind = 'video';
        else if (firstKind === 'voice') kind = 'voice';
        else if (firstKind === 'audio') kind = 'audio';
        else kind = 'file';
      }

      const activeRoomMemberUidSet = new Set(
        roomMembers.filter((m) => !m.leftAt).map((m) => m.uid)
      );
      const mentions: string[] = Array.isArray(raw.mentions)
        ? Array.from(
            new Set(
              raw.mentions
                .map((u: unknown) => String(u || '').trim())
                .filter((u: string) => u && u !== me.uid && activeRoomMemberUidSet.has(u))
            )
          )
        : [];

      const id = newId('cmsg');
      const now = new Date();
      const nowIso = now.toISOString();
      const expiresAt =
        roomRow.disappearingSec && roomRow.disappearingSec > 0 && roomRow.type !== 'citizen'
          ? new Date(now.getTime() + roomRow.disappearingSec * 1000).toISOString()
          : '';

      await db.insert(chatMessages).values({
        id,
        roomId,
        senderUid: me.uid,
        senderType: 'councilor',
        kind,
        body: bodyText,
        replyToId,
        forwardedFrom,
        attachments: sanitizedAttachments,
        mentions,
        viewOnce,
        isSystem: false,
        systemMeta: null,
        expiresAt,
        pollData,
        locationData,
        contactData,
        meetingData,
        linkPreview,
        hiddenForUids: [],
        sentAt: nowIso,
        createdAt: now,
      });

      const dir = await loadUsersDirectoryMap();

      const receiptRowsToInsert: Array<{
        messageId: string;
        recipientUid: string;
        recipientType: string;
        sentAt: string;
        deliveredAt: string;
        seenAt: string;
      }> = [];

      for (const rm of roomMembers) {
        if (rm.uid === me.uid || rm.leftAt) continue;
        if (dir.userMap.get(rm.uid)?.active === false) continue;
        receiptRowsToInsert.push({
          messageId: id,
          recipientUid: rm.uid,
          recipientType: 'councilor',
          sentAt: nowIso,
          deliveredAt: '',
          seenAt: '',
        });
      }
      if (linkedCase?.citizenUid) {
        receiptRowsToInsert.push({
          messageId: id,
          recipientUid: linkedCase.citizenUid,
          recipientType: 'citizen',
          sentAt: nowIso,
          deliveredAt: '',
          seenAt: '',
        });
      }
      if (receiptRowsToInsert.length > 0) {
        await db.insert(chatMessageReceipts).values(receiptRowsToInsert).onConflictDoNothing();
      }

      const preview = buildMessagePreviewText(kind, bodyText, sanitizedAttachments, viewOnce, {
        pollQuestion: pollData?.question,
        locationLabel: locationData?.label,
        contactName: contactData?.fullName,
        meetingTitle: meetingData?.title,
      });
      await Promise.all([
        db
          .update(chatRooms)
          .set({
            lastMessageAt: nowIso,
            lastMessagePreview: preview,
            lastMessageSenderName: me.fullName,
          })
          .where(eq(chatRooms.id, roomId)),
        db
          .update(chatMembers)
          .set({ lastReadAt: nowIso, lastReadMessageId: id, markedUnread: false })
          .where(and(eq(chatMembers.roomId, roomId), eq(chatMembers.uid, me.uid))),
        touchUserPresence(me.uid, ''),
      ]);

      if (linkedCase) {
        const nextCaseStatus =
          linkedCase.status === 'recibido' || linkedCase.status === 'en_tramite'
            ? 'respondido'
            : linkedCase.status;
        await db
          .update(citizenCases)
          .set({
            status: nextCaseStatus,
            assignedUid: linkedCase.assignedUid || me.uid,
            assignedName: linkedCase.assignedUid ? linkedCase.assignedName : me.fullName,
            updatedAt: now,
          })
          .where(eq(citizenCases.id, linkedCase.id));

        if (linkedCase.radicado) {
          await db
            .update(contactMessages)
            .set({ status: 'respondido' })
            .where(eq(contactMessages.radicado, linkedCase.radicado))
            .catch(() => undefined);
        }

        if (linkedCase.citizenUid) {
          const [citAcc] = await db
            .select({ notifyOnReply: citizenAccounts.notifyOnReply })
            .from(citizenAccounts)
            .where(eq(citizenAccounts.uid, linkedCase.citizenUid))
            .limit(1);
          if (!citAcc || citAcc.notifyOnReply !== false) {
            await createPortalNotification({
              userUid: linkedCase.citizenUid,
              type: 'ciudadano_respuesta',
              title: `Nueva respuesta en ${linkedCase.radicado}`,
              message: `${me.fullName} respondió tu solicitud: ${preview}`,
              linkModule: 'ciudadano',
              relatedId: linkedCase.id,
            });
          }
        }

        if (linkedCase.citizenEmail && !linkedCase.citizenEmail.endsWith('@anonymized.local')) {
          sendCitizenReplyNotificationEmail({
            to: linkedCase.citizenEmail,
            citizenName: linkedCase.citizenName,
            radicado: linkedCase.radicado,
            councilorName: `${me.fullName} (${me.roleLabel})`,
            subjectTitle: linkedCase.subject,
            replyPreview: preview,
          }).catch((err) => console.error('Citizen reply email error:', err));
        }
      }

      const notifiedSet = new Set<string>();
      const mentionAll = Boolean(raw.mentionAll) || /(?:^|\s)@todos\b/i.test(bodyText);

      if (mentionAll) {
        for (const rm of roomMembers) {
          if (rm.uid === me.uid || rm.leftAt) continue;
          const targetUser = dir.userMap.get(rm.uid);
          if (!targetUser?.active || isMemberMutedNow(rm)) continue;
          notifiedSet.add(rm.uid);
          await createPortalNotification({
            userUid: rm.uid,
            type: 'chat_mencion',
            title: `${me.fullName} mencionó a @todos en ${roomRow.name}`,
            message: preview,
            linkModule: 'chat',
            relatedId: roomId,
          });
        }
      }

      for (const mentionedUid of mentions) {
        const targetMember = roomMembers.find((m) => m.uid === mentionedUid && !m.leftAt);
        const targetUser = dir.userMap.get(mentionedUid);
        if (!targetMember || !targetUser?.active || isMemberMutedNow(targetMember) || notifiedSet.has(mentionedUid)) continue;
        notifiedSet.add(mentionedUid);
        await createPortalNotification({
          userUid: mentionedUid,
          type: 'chat_mencion',
          title: `${me.fullName} te mencionó en ${roomRow.name}`,
          message: preview,
          linkModule: 'chat',
          relatedId: roomId,
        });
      }

      if (roomRow.type === 'direct') {
        const recipient = roomMembers.find((m) => m.uid !== me.uid && !m.leftAt);
        if (recipient && !isMemberMutedNow(recipient) && !notifiedSet.has(recipient.uid)) {
          const targetUser = dir.userMap.get(recipient.uid);
          const lastSeenMs = targetUser?.lastSeenAt ? Date.parse(targetUser.lastSeenAt) : 0;
          const recentlyActive = lastSeenMs && Date.now() - lastSeenMs < 20_000;
          if (targetUser?.active && !recentlyActive) {
            await createPortalNotification({
              userUid: recipient.uid,
              type: 'chat_privado',
              title: `Nuevo mensaje privado de ${me.fullName}`,
              message: preview,
              linkModule: 'chat',
              relatedId: roomId,
            });
          }
        }
      }

      const [inserted] = await db
        .select()
        .from(chatMessages)
        .where(eq(chatMessages.id, id))
        .limit(1);
      const [hydrated] = await hydrateMessages(
        inserted ? [inserted] : [],
        roomId,
        me.uid,
        dir.userMap,
        dir.citizenMap
      );
      res.json({ message: hydrated, ok: true });
    } catch (error) {
      console.error('POST /api/chat/rooms/:id/messages error:', error);
      res.status(500).json({ error: 'No fue posible enviar el mensaje.' });
    }
  });

  // Votar en encuesta dentro del chat
  app.post('/api/chat/messages/:id/poll/vote', requireAuth, requirePermission('chat.usar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const id = String(req.params.id || '').trim();
      const optionId = String(req.body?.optionId || '').trim();

      const [msg] = await db.select().from(chatMessages).where(eq(chatMessages.id, id)).limit(1);
      if (!msg || msg.deletedAt || msg.kind !== 'poll' || !msg.pollData) {
        res.status(404).json({ error: 'Encuesta no encontrada.' });
        return;
      }
      const member = await getMemberOrNull(msg.roomId, me.uid);
      if (!member || member.leftAt) {
        res.status(403).json({ error: 'No perteneces a esta conversación.' });
        return;
      }
      if (msg.pollData.closed) {
        res.status(400).json({ error: 'Esta encuesta ya está cerrada.' });
        return;
      }

      const targetOpt = msg.pollData.options.find((o) => o.id === optionId);
      if (!targetOpt) {
        res.status(400).json({ error: 'Opción de encuesta no válida.' });
        return;
      }

      const nextOptions = msg.pollData.options.map((opt) => {
        const voters = Array.isArray(opt.voterUids) ? opt.voterUids : [];
        if (opt.id === optionId) {
          const alreadyVoted = voters.includes(me.uid);
          return {
            ...opt,
            voterUids: alreadyVoted ? voters.filter((u) => u !== me.uid) : [...voters, me.uid],
          };
        }
        if (!msg.pollData!.allowMultiple) {
          return {
            ...opt,
            voterUids: voters.filter((u) => u !== me.uid),
          };
        }
        return opt;
      });

      const nextPollData: ChatPollData = {
        ...msg.pollData,
        options: nextOptions,
      };

      await db
        .update(chatMessages)
        .set({ pollData: nextPollData })
        .where(eq(chatMessages.id, id));

      res.json({ ok: true, pollData: nextPollData });
    } catch (error) {
      console.error('POST /api/chat/messages/:id/poll/vote error:', error);
      res.status(500).json({ error: 'No fue posible registrar tu voto.' });
    }
  });

  // Cerrar encuesta del chat (autor o administrador de sala)
  app.post('/api/chat/messages/:id/poll/close', requireAuth, requirePermission('chat.usar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const id = String(req.params.id || '').trim();
      const [msg] = await db.select().from(chatMessages).where(eq(chatMessages.id, id)).limit(1);
      if (!msg || msg.deletedAt || msg.kind !== 'poll' || !msg.pollData) {
        res.status(404).json({ error: 'Encuesta no encontrada.' });
        return;
      }
      const member = await getMemberOrNull(msg.roomId, me.uid);
      if (!member || member.leftAt) {
        res.status(403).json({ error: 'No perteneces a esta conversación.' });
        return;
      }
      const [roomRow] = await db.select().from(chatRooms).where(eq(chatRooms.id, msg.roomId)).limit(1);
      const canClose =
        msg.senderUid === me.uid ||
        member.role === 'owner' ||
        member.role === 'admin' ||
        roomRow?.createdByUid === me.uid ||
        userHasPermission(me, 'chat.moderar');
      if (!canClose) {
        res.status(403).json({ error: 'Solo quien creó la encuesta o un administrador puede cerrarla.' });
        return;
      }

      const nextPollData: ChatPollData = {
        ...msg.pollData,
        closed: true,
        closedByUid: me.uid,
        closedByName: me.fullName,
        closedAt: new Date().toISOString(),
      };
      await db.update(chatMessages).set({ pollData: nextPollData }).where(eq(chatMessages.id, id));
      res.json({ ok: true, pollData: nextPollData });
    } catch (error) {
      console.error('POST /api/chat/messages/:id/poll/close error:', error);
      res.status(500).json({ error: 'No fue posible cerrar la encuesta.' });
    }
  });

  // Confirmar asistencia (RSVP) a convocatoria de reunión en el chat
  app.post('/api/chat/messages/:id/meeting/rsvp', requireAuth, requirePermission('chat.usar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const id = String(req.params.id || '').trim();
      const rawStatus = String(req.body?.status || '').trim() as ChatMeetingRsvpStatus;
      if (!['asistire', 'no_puedo', 'pendiente'].includes(rawStatus)) {
        res.status(400).json({ error: 'Estado de asistencia inválido.' });
        return;
      }

      const [msg] = await db.select().from(chatMessages).where(eq(chatMessages.id, id)).limit(1);
      if (!msg || msg.deletedAt || msg.kind !== 'meeting' || !msg.meetingData) {
        res.status(404).json({ error: 'Convocatoria no encontrada.' });
        return;
      }
      const member = await getMemberOrNull(msg.roomId, me.uid);
      if (!member || member.leftAt) {
        res.status(403).json({ error: 'No perteneces a esta conversación.' });
        return;
      }

      const nextRsvps = {
        ...(msg.meetingData.rsvps || {}),
        [me.uid]: {
          fullName: me.fullName,
          roleLabel: me.roleLabel,
          status: rawStatus,
          updatedAt: new Date().toISOString(),
        },
      };

      const nextMeetingData: ChatMeetingData = {
        ...msg.meetingData,
        rsvps: nextRsvps,
      };

      await db
        .update(chatMessages)
        .set({ meetingData: nextMeetingData })
        .where(eq(chatMessages.id, id));

      res.json({ ok: true, meetingData: nextMeetingData });
    } catch (error) {
      console.error('POST /api/chat/messages/:id/meeting/rsvp error:', error);
      res.status(500).json({ error: 'No fue posible registrar tu asistencia.' });
    }
  });

  // Destacar / quitar de destacados un mensaje
  app.post('/api/chat/messages/:id/star', requireAuth, requirePermission('chat.usar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const id = String(req.params.id || '').trim();
      const [msg] = await db.select().from(chatMessages).where(eq(chatMessages.id, id)).limit(1);
      if (!msg || msg.deletedAt || msg.viewOnce || msg.isSystem) {
        res.status(404).json({ error: 'Mensaje no disponible para destacar.' });
        return;
      }
      const member = await getMemberOrNull(msg.roomId, me.uid);
      if (!member) {
        res.status(403).json({ error: 'No perteneces a esta conversación.' });
        return;
      }
      await db
        .insert(chatStarredMessages)
        .values({ messageId: id, uid: me.uid, roomId: msg.roomId })
        .onConflictDoNothing();
      res.json({ ok: true, isStarred: true });
    } catch (error) {
      console.error('POST /api/chat/messages/:id/star error:', error);
      res.status(500).json({ error: 'No fue posible destacar el mensaje.' });
    }
  });

  app.delete('/api/chat/messages/:id/star', requireAuth, requirePermission('chat.usar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const id = String(req.params.id || '').trim();
      await db
        .delete(chatStarredMessages)
        .where(and(eq(chatStarredMessages.messageId, id), eq(chatStarredMessages.uid, me.uid)));
      res.json({ ok: true, isStarred: false });
    } catch (error) {
      console.error('DELETE /api/chat/messages/:id/star error:', error);
      res.status(500).json({ error: 'No fue posible quitar el destacado.' });
    }
  });

  app.get('/api/chat/starred', requireAuth, requirePermission('chat.usar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const roomIdFilter = typeof req.query.roomId === 'string' ? req.query.roomId.trim() : '';

      const whereCond = roomIdFilter
        ? and(eq(chatStarredMessages.uid, me.uid), eq(chatStarredMessages.roomId, roomIdFilter))
        : eq(chatStarredMessages.uid, me.uid);

      const starRows = await db
        .select()
        .from(chatStarredMessages)
        .where(whereCond)
        .orderBy(desc(chatStarredMessages.createdAt))
        .limit(80);

      if (starRows.length === 0) {
        res.json({ items: [] });
        return;
      }

      const msgIds = starRows.map((s) => s.messageId);
      const [msgRows, dir, roomBundle] = await Promise.all([
        db.select().from(chatMessages).where(inArray(chatMessages.id, msgIds)),
        loadUsersDirectoryMap(),
        buildRoomsForUser(me.uid, me.accessTier),
      ]);

      const memberships = await db.select().from(chatMembers).where(eq(chatMembers.uid, me.uid));
      const memberByRoom = new Map(memberships.map((m) => [m.roomId, m]));
      const roomById = new Map(roomBundle.rooms.map((r) => [r.id, r]));
      const nowMs = Date.now();

      const validRows = msgRows.filter((r) => {
        if (r.deletedAt) return false;
        const mem = memberByRoom.get(r.roomId);
        return mem ? isMessageVisibleToUser(r, mem, nowMs) : false;
      });

      const byRoom = new Map<string, typeof validRows>();
      for (const r of validRows) {
        const arr = byRoom.get(r.roomId) || [];
        arr.push(r);
        byRoom.set(r.roomId, arr);
      }

      const items: Array<{ message: ChatMessage; roomName: string }> = [];
      for (const [rId, rows] of byRoom.entries()) {
        const hydrated = await hydrateMessages(rows, rId, me.uid, dir.userMap, dir.citizenMap);
        const rName = roomById.get(rId)?.name || 'Chat CMJ';
        for (const msg of hydrated) {
          items.push({ message: msg, roomName: rName });
        }
      }
      items.sort((a, b) => Date.parse(b.message.createdAt) - Date.parse(a.message.createdAt));

      res.json({ items });
    } catch (error) {
      console.error('GET /api/chat/starred error:', error);
      res.status(500).json({ error: 'No fue posible cargar los mensajes destacados.' });
    }
  });

  // SSRF-hardened link preview
  app.post('/api/chat/link-preview', requireAuth, requirePermission('chat.usar'), async (req: AuthedRequest, res) => {
    try {
      const rawUrl = String(req.body?.url || '').trim();
      if (!rawUrl) {
        res.status(400).json({ error: 'URL requerida.' });
        return;
      }

      let currentUrl = await assertPublicHttpUrl(rawUrl);
      let response = await fetch(currentUrl.toString(), {
        method: 'GET',
        redirect: 'manual',
        signal: AbortSignal.timeout(3500),
        headers: {
          'user-agent': 'CMJFlandesPortal/1.0 (+https://cmj-flandes.local)',
          accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5',
        },
      });

      if (response.status >= 300 && response.status < 400) {
        const loc = response.headers.get('location');
        if (!loc) {
          res.json({ preview: null });
          return;
        }
        const nextResolved = new URL(loc, currentUrl).toString();
        currentUrl = await assertPublicHttpUrl(nextResolved);
        response = await fetch(currentUrl.toString(), {
          method: 'GET',
          redirect: 'manual',
          signal: AbortSignal.timeout(3500),
          headers: {
            'user-agent': 'CMJFlandesPortal/1.0 (+https://cmj-flandes.local)',
            accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.5',
          },
        });
      }

      if (!response.ok) {
        res.json({ preview: null });
        return;
      }

      const ctype = (response.headers.get('content-type') || '').toLowerCase();
      if (!ctype.includes('text/html') && !ctype.includes('application/xhtml')) {
        res.json({
          preview: {
            url: currentUrl.toString(),
            title: currentUrl.hostname,
            siteName: currentUrl.hostname,
          } satisfies ChatLinkPreview,
        });
        return;
      }

      const reader = response.body?.getReader();
      let html = '';
      if (reader) {
        const decoder = new TextDecoder('utf-8');
        let bytesRead = 0;
        while (bytesRead < 256 * 1024) {
          const { done, value } = await reader.read();
          if (done || !value) break;
          bytesRead += value.byteLength;
          html += decoder.decode(value, { stream: true });
          if (html.includes('</head>')) break;
        }
        await reader.cancel().catch(() => undefined);
      }

      const titleMatch = html.match(/<title[^>]*>([^<]{1,200})<\/title>/i);
      const ogTitle = extractMetaTag(html, 'og:title') || extractMetaTag(html, 'twitter:title');
      const title = (ogTitle || (titleMatch?.[1] ? decodeHtmlEntities(titleMatch[1]) : '') || currentUrl.hostname).slice(0, 140);
      const description = (
        extractMetaTag(html, 'og:description') ||
        extractMetaTag(html, 'description') ||
        extractMetaTag(html, 'twitter:description')
      ).slice(0, 220);
      const siteName = (extractMetaTag(html, 'og:site_name') || currentUrl.hostname).slice(0, 80);
      let imageUrl = extractMetaTag(html, 'og:image') || extractMetaTag(html, 'twitter:image');
      if (imageUrl && !/^https?:\/\//i.test(imageUrl)) {
        try {
          imageUrl = new URL(imageUrl, currentUrl).toString();
        } catch {
          imageUrl = '';
        }
      }
      if (imageUrl && !/^https?:\/\//i.test(imageUrl)) imageUrl = '';

      res.json({
        preview: {
          url: currentUrl.toString(),
          title,
          description: description || undefined,
          imageUrl: imageUrl ? imageUrl.slice(0, 500) : undefined,
          siteName: siteName || undefined,
        } satisfies ChatLinkPreview,
      });
    } catch {
      res.json({ preview: null });
    }
  });

  app.patch('/api/chat/messages/:id', requireAuth, requirePermission('chat.usar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const id = String(req.params.id);
      const [msg] = await db.select().from(chatMessages).where(eq(chatMessages.id, id)).limit(1);
      if (!msg || msg.deletedAt || msg.isSystem) {
        res.status(404).json({ error: 'Mensaje no encontrado.' });
        return;
      }
      const member = await getMemberOrNull(msg.roomId, me.uid);
      if (!member || member.leftAt || msg.senderUid !== me.uid) {
        res.status(403).json({ error: 'Solo el autor puede editar este mensaje.' });
        return;
      }
      if (msg.viewOnce) {
        res.status(400).json({ error: 'Los mensajes para ver una vez no se pueden editar.' });
        return;
      }

      const nextBody = sanitizeMessageBody(req.body?.body);
      if (!nextBody && (!msg.attachments || msg.attachments.length === 0)) {
        res.status(400).json({ error: 'El mensaje no puede quedar vacío.' });
        return;
      }

      const nowIso = new Date().toISOString();
      await db
        .update(chatMessages)
        .set({
          body: nextBody,
          editedAt: nowIso,
        })
        .where(eq(chatMessages.id, id));

      const [latest] = await db
        .select({ id: chatMessages.id })
        .from(chatMessages)
        .where(eq(chatMessages.roomId, msg.roomId))
        .orderBy(desc(chatMessages.createdAt))
        .limit(1);
      if (latest?.id === id) {
        await db
          .update(chatRooms)
          .set({
            lastMessagePreview: buildMessagePreviewText(
              (msg.kind as ChatMessageKind) || 'text',
              nextBody,
              msg.attachments || []
            ),
          })
          .where(eq(chatRooms.id, msg.roomId));
      }

      const dir = await loadUsersDirectoryMap();
      const [updated] = await db.select().from(chatMessages).where(eq(chatMessages.id, id)).limit(1);
      const [hydrated] = await hydrateMessages(updated ? [updated] : [], msg.roomId, me.uid, dir.userMap);
      res.json({ message: hydrated, ok: true });
    } catch (error) {
      console.error('PATCH /api/chat/messages/:id error:', error);
      res.status(500).json({ error: 'No fue posible editar el mensaje.' });
    }
  });

  app.post(
    '/api/chat/messages/:id/view-once/open',
    requireAuth,
    requirePermission('chat.usar'),
    async (req: AuthedRequest, res) => {
      try {
        const me = req.authUser!;
        const id = String(req.params.id || '').trim();
        const [msg] = await db.select().from(chatMessages).where(eq(chatMessages.id, id)).limit(1);
        if (!msg || msg.deletedAt) {
          res.status(404).json({ error: 'Mensaje no encontrado o ya eliminado.' });
          return;
        }
        if (!msg.viewOnce) {
          res.status(400).json({ error: 'Este mensaje no es de una sola vista.' });
          return;
        }
        const member = await getMemberOrNull(msg.roomId, me.uid);
        if (!member || member.leftAt) {
          res.status(403).json({ error: 'No perteneces a esta conversación.' });
          return;
        }
        if (msg.senderUid === me.uid) {
          res.status(400).json({
            error: 'Solo los destinatarios pueden abrir el contenido de una sola vista.',
          });
          return;
        }

        const nowIso = new Date().toISOString();
        const inserted = await db
          .insert(chatViewOnceOpens)
          .values({
            messageId: id,
            uid: me.uid,
            openedAt: nowIso,
          })
          .onConflictDoNothing()
          .returning({ openedAt: chatViewOnceOpens.openedAt });

        if (inserted.length === 0) {
          res.status(410).json({
            expired: true,
            error: 'Este contenido para ver una vez ya fue abierto y expiró.',
          });
          return;
        }

        await db
          .insert(chatMessageReceipts)
          .values({
            messageId: id,
            recipientUid: me.uid,
            recipientType: 'councilor',
            sentAt: msg.sentAt || new Date(msg.createdAt).toISOString(),
            deliveredAt: nowIso,
            seenAt: nowIso,
          })
          .onConflictDoUpdate({
            target: [chatMessageReceipts.messageId, chatMessageReceipts.recipientUid],
            set: {
              deliveredAt: nowIso,
              seenAt: nowIso,
            },
          })
          .catch(() => undefined);

        const atts = Array.isArray(msg.attachments) ? msg.attachments : [];
        const mediaIds = atts.map((a) => a.mediaId).filter(Boolean);
        const mediaAccessToken =
          mediaIds.length > 0 ? signViewOnceToken(me.uid, msg.id, mediaIds) : undefined;

        res.json({
          ok: true,
          body: msg.body,
          attachments: atts,
          mediaAccessToken,
          openedAt: nowIso,
        });
      } catch (error) {
        console.error('POST /api/chat/messages/:id/view-once/open error:', error);
        res.status(500).json({ error: 'No fue posible abrir el contenido único.' });
      }
    }
  );

  // Eliminar mensaje (?scope=me | everyone)
  app.delete('/api/chat/messages/:id', requireAuth, requirePermission('chat.usar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const id = String(req.params.id);
      const scope = req.query.scope === 'me' || req.body?.scope === 'me' ? 'me' : 'everyone';

      const [msg] = await db.select().from(chatMessages).where(eq(chatMessages.id, id)).limit(1);
      if (!msg) {
        res.json({ ok: true, scope });
        return;
      }
      const member = await getMemberOrNull(msg.roomId, me.uid);
      if (!member) {
        res.status(403).json({ error: 'No perteneces a esta conversación.' });
        return;
      }

      if (scope === 'me') {
        const currentHidden = Array.isArray(msg.hiddenForUids) ? msg.hiddenForUids : [];
        if (!currentHidden.includes(me.uid)) {
          await db
            .update(chatMessages)
            .set({ hiddenForUids: [...currentHidden, me.uid] })
            .where(eq(chatMessages.id, id));
        }
        await db
          .delete(chatStarredMessages)
          .where(and(eq(chatStarredMessages.messageId, id), eq(chatStarredMessages.uid, me.uid)));
        res.json({ ok: true, scope: 'me' });
        return;
      }

      const canModerate = member.role === 'owner' || member.role === 'admin' || userHasPermission(me, 'chat.moderar');
      if (msg.senderUid !== me.uid && !canModerate) {
        sendPermissionDenied(
          res,
          'chat.moderar',
          undefined,
          'Solo el autor o un moderador puede eliminar este mensaje para todos.'
        );
        return;
      }

      const nowIso = new Date().toISOString();
      const removedMediaIds = Array.isArray(msg.attachments)
        ? msg.attachments.map((a) => a.mediaId).filter(Boolean)
        : [];

      await db.transaction(async (tx) => {
        await tx
          .update(chatMessages)
          .set({
            deletedAt: nowIso,
            body: '',
            attachments: [],
            mentions: [],
            pollData: null,
            locationData: null,
            contactData: null,
            linkPreview: null,
          })
          .where(eq(chatMessages.id, id));
        await tx.delete(chatPins).where(eq(chatPins.messageId, id));
        await tx.delete(chatReactions).where(eq(chatReactions.messageId, id));
        await tx.delete(chatStarredMessages).where(eq(chatStarredMessages.messageId, id));
        await tx.delete(chatViewOnceOpens).where(eq(chatViewOnceOpens.messageId, id));

        const [latest] = await tx
          .select({ id: chatMessages.id })
          .from(chatMessages)
          .where(eq(chatMessages.roomId, msg.roomId))
          .orderBy(desc(chatMessages.createdAt))
          .limit(1);
        if (latest?.id === id) {
          await tx
            .update(chatRooms)
            .set({ lastMessagePreview: 'Mensaje eliminado' })
            .where(eq(chatRooms.id, msg.roomId));
        }
      });

      await cleanupUnusedChatMedia(removedMediaIds);

      if (msg.senderUid !== me.uid) {
        await logServerAudit(me, 'Eliminó un mensaje en Chat Interno CMJ', 'Chat Interno', `Sala ${msg.roomId}`);
      }

      res.json({ ok: true, scope: 'everyone', deletedAt: nowIso });
    } catch (error) {
      console.error('DELETE /api/chat/messages/:id error:', error);
      res.status(500).json({ error: 'No fue posible eliminar el mensaje.' });
    }
  });

  app.delete(
    '/api/chat/messages/:id/attachments/:attachmentId',
    requireAuth,
    requirePermission('chat.usar'),
    async (req: AuthedRequest, res) => {
      try {
        const me = req.authUser!;
        const id = String(req.params.id);
        const attachmentId = String(req.params.attachmentId);

        const [msg] = await db.select().from(chatMessages).where(eq(chatMessages.id, id)).limit(1);
        if (!msg || msg.deletedAt) {
          res.status(404).json({ error: 'Mensaje no encontrado o ya eliminado.' });
          return;
        }

        const member = await getMemberOrNull(msg.roomId, me.uid);
        if (!member) {
          res.status(403).json({ error: 'No perteneces a esta conversación.' });
          return;
        }

        const canModerate = member.role === 'owner' || member.role === 'admin' || userHasPermission(me, 'chat.moderar');
        if (msg.senderUid !== me.uid && !canModerate) {
          sendPermissionDenied(
            res,
            'chat.moderar',
            undefined,
            'Solo quien envió el archivo o un moderador puede eliminarlo.'
          );
          return;
        }

        const currentAtts = Array.isArray(msg.attachments) ? msg.attachments : [];
        const targetAtt = currentAtts.find(
          (a) => a.id === attachmentId || a.mediaId === attachmentId
        );
        if (!targetAtt) {
          res.status(404).json({ error: 'Archivo adjunto no encontrado en este mensaje.' });
          return;
        }

        const remaining = currentAtts.filter(
          (a) => a.id !== targetAtt.id && a.mediaId !== targetAtt.mediaId
        );
        const nowIso = new Date().toISOString();
        const shouldDeleteWholeMsg = !msg.body.trim() && remaining.length === 0;

        let nextKind: ChatMessageKind = 'text';
        if (!shouldDeleteWholeMsg && remaining.length > 0) {
          const fk = remaining[0].kind;
          if (fk === 'image' || fk === 'video' || fk === 'voice' || fk === 'audio') {
            nextKind = fk;
          } else {
            nextKind = 'file';
          }
        }

        await db.transaction(async (tx) => {
          if (shouldDeleteWholeMsg) {
            await tx
              .update(chatMessages)
              .set({
                deletedAt: nowIso,
                body: '',
                attachments: [],
                mentions: [],
              })
              .where(eq(chatMessages.id, id));
            await tx.delete(chatPins).where(eq(chatPins.messageId, id));
            await tx.delete(chatReactions).where(eq(chatReactions.messageId, id));
            await tx.delete(chatStarredMessages).where(eq(chatStarredMessages.messageId, id));
          } else {
            await tx
              .update(chatMessages)
              .set({
                attachments: remaining,
                kind: nextKind,
                editedAt: nowIso,
              })
              .where(eq(chatMessages.id, id));
          }

          const [latest] = await tx
            .select({ id: chatMessages.id })
            .from(chatMessages)
            .where(eq(chatMessages.roomId, msg.roomId))
            .orderBy(desc(chatMessages.createdAt))
            .limit(1);
          if (latest?.id === id) {
            const nextPreview = shouldDeleteWholeMsg
              ? 'Mensaje eliminado'
              : buildMessagePreviewText(nextKind, msg.body, remaining, Boolean(msg.viewOnce));
            await tx
              .update(chatRooms)
              .set({ lastMessagePreview: nextPreview })
              .where(eq(chatRooms.id, msg.roomId));
          }
        });

        await cleanupUnusedChatMedia([targetAtt.mediaId]);

        if (msg.senderUid !== me.uid) {
          await logServerAudit(
            me,
            'Eliminó un archivo multimedia en Chat Interno CMJ',
            'Chat Interno',
            `${targetAtt.fileName} (Sala ${msg.roomId})`
          );
        }

        const dir = await loadUsersDirectoryMap();
        const [updated] = await db.select().from(chatMessages).where(eq(chatMessages.id, id)).limit(1);
        const [hydrated] = await hydrateMessages(updated ? [updated] : [], msg.roomId, me.uid, dir.userMap);
        res.json({
          ok: true,
          deletedWholeMessage: shouldDeleteWholeMsg,
          deletedAt: shouldDeleteWholeMsg ? nowIso : undefined,
          message: hydrated || null,
        });
      } catch (error) {
        console.error('DELETE /api/chat/messages/:id/attachments/:attachmentId error:', error);
        res.status(500).json({ error: 'No fue posible eliminar el archivo del chat.' });
      }
    }
  );

  app.post('/api/chat/messages/:id/reactions', requireAuth, requirePermission('chat.usar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const id = String(req.params.id);
      const emojiKey = String(req.body?.emojiKey || '').trim();
      if (!ALLOWED_CHAT_EMOJI_KEYS.has(emojiKey)) {
        res.status(400).json({ error: 'Emoji institucional CMJ no válido.' });
        return;
      }
      const [msg] = await db.select().from(chatMessages).where(eq(chatMessages.id, id)).limit(1);
      if (!msg || msg.deletedAt || msg.isSystem) {
        res.status(404).json({ error: 'Mensaje no encontrado.' });
        return;
      }
      const member = await getMemberOrNull(msg.roomId, me.uid);
      if (!member || member.leftAt) {
        res.status(403).json({ error: 'No perteneces a esta conversación.' });
        return;
      }

      await db
        .insert(chatReactions)
        .values({ messageId: id, uid: me.uid, emojiKey })
        .onConflictDoNothing();

      const dir = await loadUsersDirectoryMap();
      const map = await hydrateReactionsForMessages([id], me.uid, dir.userMap);
      res.json({ reactions: map[id] || [], ok: true });
    } catch (error) {
      console.error('POST /api/chat/messages/:id/reactions error:', error);
      res.status(500).json({ error: 'No fue posible registrar la reacción.' });
    }
  });

  app.delete('/api/chat/messages/:id/reactions', requireAuth, requirePermission('chat.usar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const id = String(req.params.id);
      const emojiKey = String(req.body?.emojiKey || req.query.emojiKey || '').trim();
      if (!ALLOWED_CHAT_EMOJI_KEYS.has(emojiKey)) {
        res.status(400).json({ error: 'Emoji institucional CMJ no válido.' });
        return;
      }
      const [msg] = await db.select().from(chatMessages).where(eq(chatMessages.id, id)).limit(1);
      if (!msg) {
        res.json({ reactions: [], ok: true });
        return;
      }
      const member = await getMemberOrNull(msg.roomId, me.uid);
      if (!member) {
        res.status(403).json({ error: 'No perteneces a esta conversación.' });
        return;
      }

      await db
        .delete(chatReactions)
        .where(
          and(
            eq(chatReactions.messageId, id),
            eq(chatReactions.uid, me.uid),
            eq(chatReactions.emojiKey, emojiKey)
          )
        );

      const dir = await loadUsersDirectoryMap();
      const map = await hydrateReactionsForMessages([id], me.uid, dir.userMap);
      res.json({ reactions: map[id] || [], ok: true });
    } catch (error) {
      console.error('DELETE /api/chat/messages/:id/reactions error:', error);
      res.status(500).json({ error: 'No fue posible quitar la reacción.' });
    }
  });

  app.post('/api/chat/share-entity', requireAuth, requirePermission('chat.usar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const roomId = String(req.body?.roomId || '').trim();
      const entityType = String(req.body?.entityType || '').trim().slice(0, 48);
      const entityId = String(req.body?.entityId || '').trim().slice(0, 80);
      const title = sanitizeMessageBody(req.body?.title).slice(0, 180);
      const summary = sanitizeMessageBody(req.body?.summary).slice(0, 600);
      const linkModule = String(req.body?.linkModule || '').trim().slice(0, 48);

      if (!roomId || !title) {
        res.status(400).json({ error: 'Selecciona una sala de chat y un elemento válido para compartir.' });
        return;
      }
      if (!checkSendRateLimit(me.uid)) {
        res.status(429).json({ error: 'Estás enviando mensajes muy rápido. Espera unos segundos.' });
        return;
      }

      const member = await getMemberOrNull(roomId, me.uid);
      if (!member || member.leftAt) {
        res.status(403).json({ error: 'No perteneces a la sala seleccionada.' });
        return;
      }

      const [roomRow] = await db.select().from(chatRooms).where(eq(chatRooms.id, roomId)).limit(1);
      if (!roomRow || roomRow.deletedAt) {
        res.status(404).json({ error: 'Sala de chat no encontrada.' });
        return;
      }
      if (roomRow.type === 'citizen') {
        res.status(400).json({ error: 'No se pueden compartir registros internos en un caso ciudadano.' });
        return;
      }
      if (
        roomRow.type === 'group' &&
        roomRow.onlyAdminsSend &&
        member.role !== 'owner' &&
        member.role !== 'admin' &&
        roomRow.createdByUid !== me.uid &&
        !userHasPermission(me, 'chat.moderar')
      ) {
        res.status(403).json({ error: 'En este grupo solo los administradores pueden enviar mensajes.' });
        return;
      }

      const typeLabelMap: Record<string, string> = {
        idea: 'Banco de Ideas',
        encuesta: 'Encuestas y Participación',
        aviso: 'Aviso Interno',
        departamental: 'Gestión Departamental',
        plan_trabajo: 'Plan de Trabajo',
        certificado: 'Certificación CMJ',
        sesion: 'Sesión CMJ',
        acta: 'Acta Oficial',
        votacion: 'Votación CMJ',
        permiso: 'Permisos Especiales',
        comision: 'Comisión CMJ',
      };
      const sourceLabel = typeLabelMap[entityType] || 'Portal CMJ';
      const bodyText = [
        `[${sourceLabel}] ${title}`,
        summary || undefined,
        linkModule ? `Referencia interna: módulo ${linkModule}${entityId ? ` · ID ${entityId}` : ''}` : undefined,
      ]
        .filter(Boolean)
        .join('\n');

      const id = newId('cmsg');
      const now = new Date();
      const nowIso = now.toISOString();

      await db.insert(chatMessages).values({
        id,
        roomId,
        senderUid: me.uid,
        senderType: 'councilor',
        kind: 'text',
        body: bodyText,
        replyToId: '',
        forwardedFrom: null,
        attachments: [],
        mentions: [],
        viewOnce: false,
        isSystem: false,
        systemMeta: {
          event: 'shared_entity',
          actorUid: me.uid,
          actorName: me.fullName,
          detail: `${entityType}:${entityId}`,
        },
        expiresAt: '',
        pollData: null,
        locationData: null,
        contactData: null,
        linkPreview: null,
        hiddenForUids: [],
        sentAt: nowIso,
        createdAt: now,
      });

      const [roomMembers, dir] = await Promise.all([
        db.select().from(chatMembers).where(eq(chatMembers.roomId, roomId)),
        loadUsersDirectoryMap(),
      ]);

      const receiptRowsToInsert = roomMembers
        .filter((rm) => rm.uid !== me.uid && !rm.leftAt && dir.userMap.get(rm.uid)?.active !== false)
        .map((rm) => ({
          messageId: id,
          recipientUid: rm.uid,
          recipientType: 'councilor',
          sentAt: nowIso,
          deliveredAt: '',
          seenAt: '',
        }));
      if (receiptRowsToInsert.length > 0) {
        await db.insert(chatMessageReceipts).values(receiptRowsToInsert).onConflictDoNothing();
      }

      const preview = buildMessagePreviewText('text', bodyText, []);
      await Promise.all([
        db
          .update(chatRooms)
          .set({
            lastMessageAt: nowIso,
            lastMessagePreview: preview,
            lastMessageSenderName: me.fullName,
          })
          .where(eq(chatRooms.id, roomId)),
        db
          .update(chatMembers)
          .set({ lastReadAt: nowIso, lastReadMessageId: id, markedUnread: false })
          .where(and(eq(chatMembers.roomId, roomId), eq(chatMembers.uid, me.uid))),
        touchUserPresence(me.uid, ''),
      ]);

      res.json({ ok: true, messageId: id, roomName: roomRow.name });
    } catch (error) {
      console.error('POST /api/chat/share-entity error:', error);
      res.status(500).json({ error: 'No fue posible compartir el elemento en el chat.' });
    }
  });
}
