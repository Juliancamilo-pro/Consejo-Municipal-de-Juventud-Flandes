import express from 'express';
import { and, desc, eq, ilike, inArray, lt, ne, or, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  chatMediaAccess,
  chatMembers,
  chatMessageReceipts,
  chatMessages,
  chatPins,
  chatPresence,
  chatReactions,
  chatRooms,
  citizenAccounts,
  citizenCases,
  commissions,
  contactMessages,
  mediaFiles,
  publicCouncilors,
  users,
} from '../../db/schema.ts';
import {
  type AuthedRequest,
  createPortalNotification,
  logServerAudit,
  newId,
  requireAuth,
  requirePermission,
  sendPermissionDenied,
  userHasPermission,
} from '../helpers.ts';
import { isLeadershipTier } from '../security.ts';
import { ensureCitizenPortalConfig } from '../services/citizenConfig.ts';
import { sendCitizenReplyNotificationEmail } from '../services/mailer.ts';
import {
  ALLOWED_CHAT_EMOJI_KEYS,
  buildDirectKey,
  ensureDefaultChatRoomsAndBackfill,
  getUserChatUnreadTotal,
} from '../services/chatSync.ts';
import type {
  ChatAttachment,
  ChatAttachmentKind,
  ChatCouncilorItem,
  ChatForwardedMeta,
  ChatMessage,
  ChatMessageDeliveryStatus,
  ChatMessageKind,
  ChatMessageReceiptDetail,
  ChatMessageReceiptSummary,
  ChatPinItem,
  ChatReactionSummary,
  ChatReplyPreview,
  ChatRoom,
  ChatRoomMemberSummary,
  ChatRoomType,
  CitizenCase,
  CitizenCaseStatus,
  CitizenTargetType,
  RoleLabel,
} from '../../types/cmj.ts';

const ONLINE_WINDOW_MS = 60_000;
const TYPING_WINDOW_MS = 6_000;

const sendRateMap = new Map<string, number[]>();
const RATE_WINDOW_MS = 15_000;
const RATE_MAX_MSGS = 20;

function checkSendRateLimit(uid: string): boolean {
  const now = Date.now();
  const prev = (sendRateMap.get(uid) || []).filter((t) => now - t < RATE_WINDOW_MS);
  if (prev.length >= RATE_MAX_MSGS) {
    sendRateMap.set(uid, prev);
    return false;
  }
  prev.push(now);
  sendRateMap.set(uid, prev);
  return true;
}

const DANGEROUS_EXTS = new Set([
  '.exe', '.bat', '.cmd', '.sh', '.bash', '.ps1', '.vbs', '.js', '.mjs', '.cjs',
  '.msi', '.scr', '.com', '.pif', '.dll', '.jar', '.php', '.html', '.htm', '.hta', '.svg',
]);

const ALLOWED_CHAT_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'video/x-m4v',
  'audio/webm',
  'audio/ogg',
  'audio/mpeg',
  'audio/mp3',
  'audio/mp4',
  'audio/aac',
  'audio/wav',
  'audio/x-wav',
  'audio/flac',
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/csv',
  'application/csv',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/zip',
  'application/x-zip-compressed',
  'application/x-rar-compressed',
  'text/plain',
  'text/markdown',
]);

function inspectChatMediaMagic(buf: Buffer, mimeType: string): { ok: boolean; reason?: string } {
  if (buf.length < 2) return { ok: false, reason: 'El archivo está vacío o dañado.' };
  if (buf[0] === 0x4d && buf[1] === 0x5a) {
    return { ok: false, reason: 'No se permiten archivos ejecutables (MZ).' };
  }
  if (buf.length >= 4 && buf[0] === 0x7f && buf[1] === 0x45 && buf[2] === 0x4c && buf[3] === 0x46) {
    return { ok: false, reason: 'No se permiten binarios ejecutables (ELF).' };
  }
  if (buf[0] === 0x23 && buf[1] === 0x21) {
    return { ok: false, reason: 'No se permiten scripts ejecutables (#!).' };
  }
  const headStr = buf.subarray(0, 64).toString('utf8').trim().toLowerCase();
  if (headStr.startsWith('<!doctype html') || headStr.startsWith('<html') || headStr.startsWith('<script')) {
    return { ok: false, reason: 'No se permiten documentos HTML ni scripts embebidos.' };
  }

  const lower = mimeType.toLowerCase();
  if (lower === 'application/pdf') {
    if (buf.subarray(0, 5).toString('ascii') !== '%PDF-') {
      return { ok: false, reason: 'Firma PDF inválida.' };
    }
  } else if (lower === 'image/png') {
    if (!(buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47)) {
      return { ok: false, reason: 'Firma PNG inválida.' };
    }
  } else if (lower === 'image/jpeg' || lower === 'image/jpg') {
    if (!(buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff)) {
      return { ok: false, reason: 'Firma JPEG inválida.' };
    }
  } else if (lower === 'image/webp') {
    if (
      buf.length < 12 ||
      buf.subarray(0, 4).toString('ascii') !== 'RIFF' ||
      buf.subarray(8, 12).toString('ascii') !== 'WEBP'
    ) {
      return { ok: false, reason: 'Firma WebP inválida.' };
    }
  } else if (lower === 'image/gif') {
    if (buf.subarray(0, 4).toString('ascii') !== 'GIF8') {
      return { ok: false, reason: 'Firma GIF inválida.' };
    }
  }
  return { ok: true };
}

function resolveMimeByExt(rawMime: string, fileName: string): string {
  const clean = (rawMime || '').split(';')[0].trim().toLowerCase();
  if (clean && clean !== 'application/octet-stream') return clean;
  const ext = fileName.split('.').pop()?.toLowerCase() || '';
  const map: Record<string, string> = {
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
    gif: 'image/gif',
    avif: 'image/avif',
    mp4: 'video/mp4',
    webm: 'video/webm',
    mov: 'video/quicktime',
    m4v: 'video/x-m4v',
    mp3: 'audio/mpeg',
    ogg: 'audio/ogg',
    wav: 'audio/wav',
    m4a: 'audio/mp4',
    aac: 'audio/aac',
    pdf: 'application/pdf',
    doc: 'application/msword',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xls: 'application/vnd.ms-excel',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    csv: 'text/csv',
    ppt: 'application/vnd.ms-powerpoint',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    zip: 'application/zip',
    txt: 'text/plain',
    md: 'text/markdown',
  };
  return map[ext] || clean;
}

function classifyAttachmentKind(mimeType: string, fileName: string, requestedKind?: string): ChatAttachmentKind {
  if (requestedKind === 'voice') return 'voice';
  const m = mimeType.toLowerCase();
  const n = fileName.toLowerCase();
  if (m.startsWith('image/')) return 'image';
  if (m.startsWith('video/')) return 'video';
  if (m.startsWith('audio/')) return 'audio';
  if (m === 'application/pdf' || n.endsWith('.pdf')) return 'pdf';
  if (m.includes('word') || /\.(doc|docx)$/i.test(n)) return 'word';
  if (m.includes('spreadsheet') || m.includes('excel') || m === 'text/csv' || /\.(xls|xlsx|csv)$/i.test(n)) return 'excel';
  if (m.includes('presentation') || m.includes('powerpoint') || /\.(ppt|pptx)$/i.test(n)) return 'powerpoint';
  if (m.includes('zip') || m.includes('rar') || /\.(zip|rar)$/i.test(n)) return 'zip';
  if (m.startsWith('text/') || /\.(txt|md)$/i.test(n)) return 'text';
  return 'file';
}

function sanitizeMessageBody(raw: unknown): string {
  return String(raw ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/[<>]/g, '')
    .replace(/\r\n/g, '\n')
    .trim()
    .slice(0, 4000);
}

function buildMessagePreviewText(kind: ChatMessageKind, body: string, attachments: ChatAttachment[]): string {
  if (body) return body.replace(/\s+/g, ' ').slice(0, 110);
  if (kind === 'voice') return 'Nota de voz';
  if (kind === 'image') return attachments.length > 1 ? `${attachments.length} fotos` : 'Foto';
  if (kind === 'video') return 'Video';
  if (kind === 'audio') return 'Audio';
  if (attachments.length > 0) return `Archivo: ${attachments[0].fileName}`.slice(0, 110);
  return 'Mensaje';
}

function isOnlineTimestamp(iso: string | undefined): boolean {
  if (!iso) return false;
  const ms = Date.parse(iso);
  return !Number.isNaN(ms) && Date.now() - ms <= ONLINE_WINDOW_MS;
}

async function touchUserPresence(uid: string, typingRoomId?: string): Promise<void> {
  const nowIso = new Date().toISOString();
  const patch: Record<string, unknown> = {
    lastSeenAt: nowIso,
    updatedAt: new Date(),
  };
  if (typingRoomId !== undefined) {
    patch.typingRoomId = typingRoomId;
    patch.typingUpdatedAt = typingRoomId ? nowIso : '';
  }
  await db
    .insert(chatPresence)
    .values({
      uid,
      lastSeenAt: nowIso,
      typingRoomId: typingRoomId || '',
      typingUpdatedAt: typingRoomId ? nowIso : '',
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: chatPresence.uid,
      set: patch,
    })
    .catch(() => undefined);
}

async function getMemberOrNull(roomId: string, uid: string) {
  const [member] = await db
    .select()
    .from(chatMembers)
    .where(and(eq(chatMembers.roomId, roomId), eq(chatMembers.uid, uid)))
    .limit(1);
  return member || null;
}

async function loadUsersDirectoryMap() {
  const [userRows, pubRows, commRows, presRows, citizenRows] = await Promise.all([
    db.select().from(users),
    db.select().from(publicCouncilors),
    db.select().from(commissions),
    db.select().from(chatPresence),
    db
      .select({
        uid: citizenAccounts.uid,
        fullName: citizenAccounts.fullName,
        email: citizenAccounts.email,
        photoUrl: citizenAccounts.photoUrl,
        occupation: citizenAccounts.occupation,
        neighborhoodOrSchool: citizenAccounts.neighborhoodOrSchool,
      })
      .from(citizenAccounts),
  ]);
  const pubMap = new Map(pubRows.map((p) => [p.uid, p]));
  const commMap = new Map(commRows.map((c) => [c.id, c]));
  const presMap = new Map(presRows.map((pr) => [pr.uid, pr]));
  const citizenMap = new Map(citizenRows.map((c) => [c.uid, c]));
  const userMap = new Map<
    string,
    {
      uid: string;
      active: boolean;
      accessTier: string;
      fullName: string;
      roleLabel: RoleLabel;
      commissionId: string;
      commissionName: string;
      photoUrl: string;
      thumbUrl: string;
      accentColor: string;
      verificado: boolean;
      online: boolean;
      lastSeenAt: string;
    }
  >();

  for (const u of userRows) {
    const p = pubMap.get(u.uid);
    const comm = u.commissionId ? commMap.get(u.commissionId) : undefined;
    const pr = presMap.get(u.uid);
    const lastSeenAt = pr?.lastSeenAt || '';
    userMap.set(u.uid, {
      uid: u.uid,
      active: u.active,
      accessTier: u.accessTier,
      fullName: p?.fullName || u.email.split('@')[0] || 'Consejero CMJ',
      roleLabel: (u.roleLabel as RoleLabel) || 'Consejero',
      commissionId: u.commissionId || '',
      commissionName: comm?.name || p?.commissionName || 'Sin comisión',
      photoUrl: p?.photoUrl || '',
      thumbUrl: p?.photoThumbUrl || p?.photoMediumUrl || p?.photoUrl || '',
      accentColor: comm?.accentColor || '#059669',
      verificado: Boolean(u.verificado),
      online: isOnlineTimestamp(lastSeenAt),
      lastSeenAt,
    });
  }
  return { userMap, commMap, presMap, citizenMap };
}

async function markMessagesDeliveredForUser(messageIds: string[], recipientUid: string): Promise<void> {
  if (!recipientUid || messageIds.length === 0) return;
  const nowIso = new Date().toISOString();
  await db
    .update(chatMessageReceipts)
    .set({ deliveredAt: nowIso })
    .where(
      and(
        inArray(chatMessageReceipts.messageId, messageIds),
        eq(chatMessageReceipts.recipientUid, recipientUid),
        eq(chatMessageReceipts.deliveredAt, '')
      )
    )
    .catch(() => undefined);
}

async function hydrateReceiptsForMessages(
  rows: Array<typeof chatMessages.$inferSelect>,
  userMap: Awaited<ReturnType<typeof loadUsersDirectoryMap>>['userMap'],
  citizenMap: Awaited<ReturnType<typeof loadUsersDirectoryMap>>['citizenMap']
): Promise<Record<string, ChatMessageReceiptSummary>> {
  const out: Record<string, ChatMessageReceiptSummary> = {};
  const activeRows = rows.filter((r) => !r.deletedAt);
  if (activeRows.length === 0) return out;

  const messageIds = activeRows.map((r) => r.id);
  const receiptRows = await db
    .select()
    .from(chatMessageReceipts)
    .where(inArray(chatMessageReceipts.messageId, messageIds));

  const byMsg = new Map<string, Array<typeof chatMessageReceipts.$inferSelect>>();
  for (const r of receiptRows) {
    const arr = byMsg.get(r.messageId) || [];
    arr.push(r);
    byMsg.set(r.messageId, arr);
  }

  for (const msg of activeRows) {
    const recs = byMsg.get(msg.id) || [];
    const details: ChatMessageReceiptDetail[] = recs.map((r) => {
      const name =
        r.recipientType === 'citizen'
          ? citizenMap.get(r.recipientUid)?.fullName || 'Ciudadano'
          : userMap.get(r.recipientUid)?.fullName || 'Consejero';
      return {
        uid: r.recipientUid,
        fullName: name,
        recipientType: r.recipientType === 'citizen' ? 'citizen' : 'councilor',
        sentAt: r.sentAt || new Date(msg.createdAt).toISOString(),
        deliveredAt: r.deliveredAt || undefined,
        seenAt: r.seenAt || undefined,
      };
    });

    const totalRecipients = details.length;
    const deliveredList = details.filter((d) => Boolean(d.deliveredAt) || Boolean(d.seenAt));
    const seenList = details.filter((d) => Boolean(d.seenAt));

    let status: ChatMessageDeliveryStatus = 'sent';
    if (totalRecipients > 0 && seenList.length >= totalRecipients) {
      status = 'seen';
    } else if (deliveredList.length > 0 || seenList.length > 0) {
      status = 'delivered';
    }

    const latestDelivered = deliveredList.reduce(
      (maxIso, d) => ((d.deliveredAt || d.seenAt || '') > maxIso ? (d.deliveredAt || d.seenAt || '') : maxIso),
      ''
    );
    const latestSeen = seenList.reduce(
      (maxIso, d) => ((d.seenAt || '') > maxIso ? (d.seenAt || '') : maxIso),
      ''
    );

    out[msg.id] = {
      status,
      sentAt: msg.sentAt || new Date(msg.createdAt).toISOString(),
      deliveredAt: latestDelivered || undefined,
      seenAt: latestSeen || undefined,
      deliveredCount: deliveredList.length,
      seenCount: seenList.length,
      totalRecipients,
      recipients: details,
    };
  }
  return out;
}

async function hydrateReactionsForMessages(
  messageIds: string[],
  myUid: string,
  userMap: Awaited<ReturnType<typeof loadUsersDirectoryMap>>['userMap'],
  citizenMap?: Awaited<ReturnType<typeof loadUsersDirectoryMap>>['citizenMap']
): Promise<Record<string, ChatReactionSummary[]>> {
  const out: Record<string, ChatReactionSummary[]> = {};
  if (messageIds.length === 0) return out;

  const rows = await db
    .select()
    .from(chatReactions)
    .where(inArray(chatReactions.messageId, messageIds));

  const byMsgEmoji = new Map<string, Map<string, Array<{ uid: string; fullName: string }>>>();
  for (const r of rows) {
    let emojiMap = byMsgEmoji.get(r.messageId);
    if (!emojiMap) {
      emojiMap = new Map();
      byMsgEmoji.set(r.messageId, emojiMap);
    }
    const list = emojiMap.get(r.emojiKey) || [];
    list.push({
      uid: r.uid,
      fullName: userMap.get(r.uid)?.fullName || citizenMap?.get(r.uid)?.fullName || 'Usuario',
    });
    emojiMap.set(r.emojiKey, list);
  }

  for (const msgId of messageIds) {
    const emojiMap = byMsgEmoji.get(msgId);
    if (!emojiMap) {
      out[msgId] = [];
      continue;
    }
    const summaries: ChatReactionSummary[] = [];
    for (const [emojiKey, reactors] of emojiMap.entries()) {
      summaries.push({
        emojiKey,
        count: reactors.length,
        reactedByMe: reactors.some((u) => u.uid === myUid),
        users: reactors,
      });
    }
    out[msgId] = summaries;
  }
  return out;
}

async function hydrateMessages(
  rows: Array<typeof chatMessages.$inferSelect>,
  roomId: string,
  myUid: string,
  userMap: Awaited<ReturnType<typeof loadUsersDirectoryMap>>['userMap'],
  citizenMap?: Awaited<ReturnType<typeof loadUsersDirectoryMap>>['citizenMap']
): Promise<ChatMessage[]> {
  if (rows.length === 0) return [];
  const messageIds = rows.map((r) => r.id);
  const replyIds = Array.from(new Set(rows.map((r) => r.replyToId).filter(Boolean)));
  const cMap = citizenMap || new Map();

  const [reactionsMap, receiptsMap, pinRows, replyRows] = await Promise.all([
    hydrateReactionsForMessages(messageIds, myUid, userMap, cMap),
    hydrateReceiptsForMessages(rows, userMap, cMap),
    db
      .select({ messageId: chatPins.messageId })
      .from(chatPins)
      .where(and(eq(chatPins.roomId, roomId), inArray(chatPins.messageId, messageIds))),
    replyIds.length > 0
      ? db.select().from(chatMessages).where(inArray(chatMessages.id, replyIds))
      : Promise.resolve([]),
  ]);

  const pinnedSet = new Set(pinRows.map((p) => p.messageId));
  const replyMap = new Map(replyRows.map((r) => [r.id, r]));

  return rows.map((row) => {
    const isCitizen = row.senderType === 'citizen' || cMap.has(row.senderUid);
    const sender = !isCitizen ? userMap.get(row.senderUid) : undefined;
    const citizenSender = isCitizen ? cMap.get(row.senderUid) : undefined;
    const replySrc = row.replyToId ? replyMap.get(row.replyToId) : undefined;
    let replyTo: ChatReplyPreview | null = null;
    if (replySrc) {
      const replyCitizen = cMap.get(replySrc.senderUid);
      const replySender = userMap.get(replySrc.senderUid);
      replyTo = {
        id: replySrc.id,
        senderUid: replySrc.senderUid,
        senderName: replyCitizen?.fullName || replySender?.fullName || 'Consejero',
        kind: (replySrc.kind as ChatMessageKind) || 'text',
        bodyPreview: replySrc.deletedAt
          ? 'Mensaje eliminado'
          : buildMessagePreviewText(
              (replySrc.kind as ChatMessageKind) || 'text',
              replySrc.body,
              replySrc.attachments || []
            ),
      };
    }

    const isDeleted = Boolean(row.deletedAt);
    return {
      id: row.id,
      roomId: row.roomId,
      senderUid: row.senderUid,
      senderType: isCitizen ? 'citizen' : 'councilor',
      senderName: isCitizen
        ? citizenSender?.fullName || 'Ciudadano'
        : sender?.fullName || 'Consejero CMJ',
      senderRoleLabel: isCitizen ? 'Ciudadano' : sender?.roleLabel || 'Consejero',
      senderCommissionName: isCitizen ? '' : sender?.commissionName || '',
      senderVerificado: isCitizen ? false : Boolean(sender?.verificado),
      senderPhotoUrl: isCitizen ? citizenSender?.photoUrl || '' : sender?.photoUrl || '',
      senderThumbUrl: isCitizen ? citizenSender?.photoUrl || '' : sender?.thumbUrl || '',
      senderAccentColor: isCitizen ? '#0F766E' : sender?.accentColor || '#059669',
      kind: (row.kind as ChatMessageKind) || 'text',
      body: isDeleted ? '' : row.body,
      replyToId: row.replyToId || undefined,
      replyTo,
      forwardedFrom: isDeleted ? null : row.forwardedFrom || null,
      attachments: isDeleted ? [] : row.attachments || [],
      mentions: isDeleted ? [] : row.mentions || [],
      reactions: isDeleted ? [] : reactionsMap[row.id] || [],
      receiptSummary: isDeleted ? undefined : receiptsMap[row.id],
      isPinned: !isDeleted && pinnedSet.has(row.id),
      editedAt: row.editedAt || undefined,
      deletedAt: row.deletedAt || undefined,
      createdAt: new Date(row.createdAt).toISOString(),
    };
  });
}

function canUserAccessCitizenCase(
  myUid: string,
  myAccessTier: string,
  cCase: typeof citizenCases.$inferSelect
): boolean {
  if (isLeadershipTier(myAccessTier)) return true;
  if (cCase.targetUid === myUid || cCase.assignedUid === myUid) return true;
  if (cCase.targetType === 'any' && !cCase.assignedUid) return true;
  return false;
}

async function buildRoomsForUser(myUid: string, myAccessTier = ''): Promise<{
  rooms: ChatRoom[];
  unreadTotal: number;
}> {
  await ensureDefaultChatRoomsAndBackfill();
  const myMemberships = await db.select().from(chatMembers).where(eq(chatMembers.uid, myUid));
  if (myMemberships.length === 0) return { rooms: [], unreadTotal: 0 };

  const roomIds = myMemberships.map((m) => m.roomId);
  const myMemberMap = new Map(myMemberships.map((m) => [m.roomId, m]));

  const [roomRows, allMembersRows, pinRows, msgRows, dir, caseRows] = await Promise.all([
    db.select().from(chatRooms).where(inArray(chatRooms.id, roomIds)),
    db.select().from(chatMembers).where(inArray(chatMembers.roomId, roomIds)),
    db.select({ roomId: chatPins.roomId }).from(chatPins).where(inArray(chatPins.roomId, roomIds)),
    db
      .select({
        id: chatMessages.id,
        roomId: chatMessages.roomId,
        senderUid: chatMessages.senderUid,
        createdAt: chatMessages.createdAt,
      })
      .from(chatMessages)
      .where(
        and(
          inArray(chatMessages.roomId, roomIds),
          ne(chatMessages.senderUid, myUid),
          eq(chatMessages.deletedAt, '')
        )
      ),
    loadUsersDirectoryMap(),
    db.select().from(citizenCases).where(inArray(citizenCases.roomId, roomIds)),
  ]);

  const resolvedAccessTier = myAccessTier || dir.userMap.get(myUid)?.accessTier || '';
  const caseByRoomId = new Map(caseRows.map((c) => [c.roomId, c]));

  // Marcar mensajes de estas salas como entregados al consejero al consultar la bandeja
  const incomingMsgIds = msgRows.map((m) => m.id);
  if (incomingMsgIds.length > 0) {
    await markMessagesDeliveredForUser(incomingMsgIds, myUid);
  }

  const membersByRoom = new Map<string, Array<typeof chatMembers.$inferSelect>>();
  for (const m of allMembersRows) {
    const arr = membersByRoom.get(m.roomId) || [];
    arr.push(m);
    membersByRoom.set(m.roomId, arr);
  }

  const pinCountByRoom = new Map<string, number>();
  for (const p of pinRows) {
    pinCountByRoom.set(p.roomId, (pinCountByRoom.get(p.roomId) || 0) + 1);
  }

  const unreadByRoom = new Map<string, number>();
  for (const msg of msgRows) {
    const myMem = myMemberMap.get(msg.roomId);
    if (!myMem) continue;
    const lastReadMs = myMem.lastReadAt ? Date.parse(myMem.lastReadAt) : 0;
    const msgMs = new Date(msg.createdAt).getTime();
    if (!lastReadMs || Number.isNaN(lastReadMs) || msgMs > lastReadMs) {
      unreadByRoom.set(msg.roomId, (unreadByRoom.get(msg.roomId) || 0) + 1);
    }
  }

  let unreadTotal = 0;
  const rooms: ChatRoom[] = [];

  for (const r of roomRows) {
    const myMem = myMemberMap.get(r.id);
    if (!myMem) continue;
    const roomMembers = membersByRoom.get(r.id) || [];
    const activeMembers = roomMembers.filter((m) => dir.userMap.get(m.uid)?.active !== false);

    let citizenCaseSummary: CitizenCase | null = null;
    if (r.type === 'citizen') {
      const cCase = caseByRoomId.get(r.id);
      if (!cCase || !canUserAccessCitizenCase(myUid, resolvedAccessTier, cCase)) {
        continue;
      }
      const cInfo = dir.citizenMap.get(cCase.citizenUid);
      citizenCaseSummary = {
        id: cCase.id,
        radicado: cCase.radicado,
        citizenUid: cCase.citizenUid,
        citizenName: cCase.citizenName,
        citizenEmail: isLeadershipTier(resolvedAccessTier) ? cCase.citizenEmail : undefined,
        citizenOccupation: cInfo?.occupation || '',
        citizenNeighborhood: cInfo?.neighborhoodOrSchool || '',
        citizenPhotoUrl: cInfo?.photoUrl || '',
        targetType: (cCase.targetType as CitizenTargetType) || 'board',
        targetUid: cCase.targetUid,
        targetName: cCase.targetUid ? dir.userMap.get(cCase.targetUid)?.fullName : undefined,
        targetCommissionId: cCase.targetCommissionId || undefined,
        assignedUid: cCase.assignedUid,
        assignedName: cCase.assignedName,
        assignedCommissionId: cCase.assignedCommissionId || undefined,
        category: cCase.category,
        subject: cCase.subject,
        message: cCase.message,
        status: (cCase.status as CitizenCaseStatus) || 'recibido',
        roomId: cCase.roomId,
        dueDate: cCase.dueDate,
        closedAt: cCase.closedAt || undefined,
        closedByName: cCase.closedByName || undefined,
        createdAt: new Date(cCase.createdAt).toISOString(),
        updatedAt: new Date(cCase.updatedAt).toISOString(),
      };
    }

    const otherMembers = activeMembers.filter((m) => m.uid !== myUid);
    const otherLastReadAt = otherMembers.reduce((maxIso, m) => {
      if (!m.lastReadAt) return maxIso;
      if (!maxIso) return m.lastReadAt;
      return Date.parse(m.lastReadAt) > Date.parse(maxIso) ? m.lastReadAt : maxIso;
    }, '');

    let otherSummary: ChatRoomMemberSummary | null = null;
    let resolvedName = r.name;
    let iconName: string | undefined;
    let accentColor: string | undefined;

    if (r.type === 'commission' && r.commissionId) {
      const comm = dir.commMap.get(r.commissionId);
      if (comm) {
        resolvedName = comm.name;
        iconName = comm.iconName;
        accentColor = comm.accentColor;
      }
    } else if (r.type === 'citizen' && citizenCaseSummary) {
      resolvedName = `${citizenCaseSummary.radicado} · ${citizenCaseSummary.citizenName}`;
      accentColor = '#0F766E';
    } else if (r.type === 'direct') {
      const otherMem = otherMembers[0] || roomMembers.find((m) => m.uid !== myUid);
      if (otherMem) {
        const u = dir.userMap.get(otherMem.uid);
        if (!u || !u.active) continue;
        resolvedName = u.fullName;
        accentColor = u.accentColor;
        otherSummary = {
          uid: u.uid,
          fullName: u.fullName,
          roleLabel: u.roleLabel,
          commissionId: u.commissionId,
          commissionName: u.commissionName,
          photoUrl: u.photoUrl,
          thumbUrl: u.thumbUrl,
          accentColor: u.accentColor,
          verificado: u.verificado,
          roomRole: otherMem.role === 'admin' ? 'admin' : 'member',
          online: u.online,
          lastSeenAt: u.lastSeenAt,
          lastReadAt: otherMem.lastReadAt,
        };
      }
    }

    const unreadCount = unreadByRoom.get(r.id) || 0;
    if (!myMem.muted) {
      unreadTotal += unreadCount;
    }

    rooms.push({
      id: r.id,
      type: r.type as ChatRoomType,
      name: resolvedName,
      commissionId: r.commissionId,
      citizenCaseId: r.citizenCaseId || undefined,
      citizenCase: citizenCaseSummary,
      iconName,
      accentColor,
      directKey: r.directKey,
      otherMember: otherSummary,
      myRole: myMem.role === 'admin' ? 'admin' : 'member',
      muted: myMem.muted,
      lastReadAt: myMem.lastReadAt,
      otherLastReadAt,
      unreadCount,
      pinnedCount: pinCountByRoom.get(r.id) || 0,
      memberCount: activeMembers.length,
      lastMessageAt: r.lastMessageAt,
      lastMessagePreview: r.lastMessagePreview,
      lastMessageSenderName: r.lastMessageSenderName,
      createdAt: new Date(r.createdAt).toISOString(),
    });
  }

  const typeOrder: Record<ChatRoomType, number> = {
    general: 0,
    board: 1,
    commission: 2,
    direct: 3,
    citizen: 4,
  };
  rooms.sort((a, b) => {
    const tDiff = typeOrder[a.type] - typeOrder[b.type];
    if (tDiff !== 0) return tDiff;
    if (a.type === 'commission' && b.type === 'commission') {
      const nA = dir.commMap.get(a.commissionId)?.number ?? 99;
      const nB = dir.commMap.get(b.commissionId)?.number ?? 99;
      if (nA !== nB) return nA - nB;
    }
    const timeA = a.lastMessageAt ? Date.parse(a.lastMessageAt) : 0;
    const timeB = b.lastMessageAt ? Date.parse(b.lastMessageAt) : 0;
    if (timeA !== timeB) return timeB - timeA;
    return a.name.localeCompare(b.name, 'es');
  });

  return { rooms, unreadTotal };
}

export function registerChatRoutes(app: express.Express) {
  // 1. Listar salas accesibles + unreadTotal
  app.get('/api/chat/rooms', requireAuth, requirePermission('chat.usar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      await touchUserPresence(me.uid);
      const data = await buildRoomsForUser(me.uid, me.accessTier);
      res.json(data);
    } catch (error) {
      console.error('GET /api/chat/rooms error:', error);
      res.status(500).json({ error: 'No fue posible cargar las conversaciones.' });
    }
  });

  // 2. Directorio de consejeros activos para iniciar chat directo o mencionar
  app.get('/api/chat/councilors', requireAuth, requirePermission('chat.usar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      await touchUserPresence(me.uid);
      const dir = await loadUsersDirectoryMap();
      const list: ChatCouncilorItem[] = [];
      for (const u of dir.userMap.values()) {
        if (!u.active) continue;
        list.push({
          uid: u.uid,
          fullName: u.fullName,
          roleLabel: u.roleLabel,
          commissionId: u.commissionId,
          commissionName: u.commissionName,
          photoUrl: u.photoUrl,
          thumbUrl: u.thumbUrl,
          accentColor: u.accentColor,
          verificado: u.verificado,
          online: u.online,
          lastSeenAt: u.lastSeenAt,
        });
      }
      list.sort((a, b) => a.fullName.localeCompare(b.fullName, 'es'));
      res.json({ councilors: list });
    } catch (error) {
      console.error('GET /api/chat/councilors error:', error);
      res.status(500).json({ error: 'No fue posible cargar el directorio de consejeros.' });
    }
  });

  // 3. Crear u obtener chat privado 1 a 1 sin duplicados
  app.post('/api/chat/direct', requireAuth, requirePermission('chat.usar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const targetUid = String(req.body?.targetUid || '').trim();
      if (!targetUid || targetUid === me.uid) {
        res.status(400).json({ error: 'Selecciona otro consejero activo para iniciar el chat.' });
        return;
      }

      const [targetUser] = await db
        .select()
        .from(users)
        .where(and(eq(users.uid, targetUid), eq(users.active, true)))
        .limit(1);
      if (!targetUser) {
        res.status(404).json({ error: 'El consejero seleccionado no está activo en el portal.' });
        return;
      }

      const directKey = buildDirectKey(me.uid, targetUid);
      let [room] = await db
        .select()
        .from(chatRooms)
        .where(eq(chatRooms.directKey, directKey))
        .limit(1);

      if (!room) {
        const roomId = newId('chat_dm');
        await db
          .insert(chatRooms)
          .values({
            id: roomId,
            type: 'direct',
            name: 'Chat directo',
            commissionId: '',
            directKey,
          })
          .onConflictDoNothing();
        const [fetched] = await db
          .select()
          .from(chatRooms)
          .where(eq(chatRooms.directKey, directKey))
          .limit(1);
        room = fetched;
      }

      if (!room) {
        res.status(500).json({ error: 'No fue posible abrir el chat privado.' });
        return;
      }

      await Promise.all([
        db
          .insert(chatMembers)
          .values({ roomId: room.id, uid: me.uid, role: 'member' })
          .onConflictDoNothing(),
        db
          .insert(chatMembers)
          .values({ roomId: room.id, uid: targetUid, role: 'member' })
          .onConflictDoNothing(),
      ]);

      const { rooms } = await buildRoomsForUser(me.uid, me.accessTier);
      const hydrated = rooms.find((r) => r.id === room.id);
      res.json({ room: hydrated || null });
    } catch (error) {
      console.error('POST /api/chat/direct error:', error);
      res.status(500).json({ error: 'No fue posible abrir el chat privado.' });
    }
  });

  // 4. Miembros de una sala
  app.get('/api/chat/rooms/:id/members', requireAuth, requirePermission('chat.usar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const roomId = String(req.params.id);
      const member = await getMemberOrNull(roomId, me.uid);
      if (!member) {
        res.status(403).json({ error: 'No perteneces a esta conversación.' });
        return;
      }

      const [memberRows, dir] = await Promise.all([
        db.select().from(chatMembers).where(eq(chatMembers.roomId, roomId)),
        loadUsersDirectoryMap(),
      ]);

      const members: ChatRoomMemberSummary[] = [];
      for (const m of memberRows) {
        const u = dir.userMap.get(m.uid);
        if (!u || !u.active) continue;
        members.push({
          uid: u.uid,
          fullName: u.fullName,
          roleLabel: u.roleLabel,
          commissionId: u.commissionId,
          commissionName: u.commissionName,
          photoUrl: u.photoUrl,
          thumbUrl: u.thumbUrl,
          accentColor: u.accentColor,
          verificado: u.verificado,
          roomRole: m.role === 'admin' ? 'admin' : 'member',
          online: u.online,
          lastSeenAt: u.lastSeenAt,
          lastReadAt: m.lastReadAt,
        });
      }

      members.sort((a, b) => {
        if (a.roomRole !== b.roomRole) return a.roomRole === 'admin' ? -1 : 1;
        if (a.online !== b.online) return a.online ? -1 : 1;
        return a.fullName.localeCompare(b.fullName, 'es');
      });

      res.json({ members });
    } catch (error) {
      console.error('GET /api/chat/rooms/:id/members error:', error);
      res.status(500).json({ error: 'Error al consultar integrantes de la sala.' });
    }
  });

  // 5. Historial paginado de mensajes (cursor before ISO)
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
          .limit(limit + 1),
        loadUsersDirectoryMap(),
        db
          .select()
          .from(chatPins)
          .where(eq(chatPins.roomId, roomId))
          .orderBy(desc(chatPins.createdAt)),
        db.select().from(chatMembers).where(eq(chatMembers.roomId, roomId)),
      ]);

      const hasMore = rowsDesc.length > limit;
      const sliced = rowsDesc.slice(0, limit).reverse();

      const incomingIds = sliced
        .filter((r) => r.senderUid !== me.uid && !r.deletedAt)
        .map((r) => r.id);
      if (incomingIds.length > 0) {
        await markMessagesDeliveredForUser(incomingIds, me.uid);
      }

      const messages = await hydrateMessages(sliced, roomId, me.uid, dir.userMap, dir.citizenMap);

      const lastReadMs = member.lastReadAt ? Date.parse(member.lastReadAt) : 0;
      const firstUnreadMsg = messages.find(
        (m) =>
          m.senderUid !== me.uid &&
          !m.deletedAt &&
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
      const hydratedPinnedMsgs = await hydrateMessages(
        pinnedMsgsRaw,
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
        .filter((m) => m.uid !== me.uid && dir.userMap.get(m.uid)?.active !== false)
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

  // 6. Polling incremental inteligente (?since=ISO) con estados de entrega/lectura en vivo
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
      const recentWindowRows = await db
        .select()
        .from(chatMessages)
        .where(eq(chatMessages.roomId, roomId))
        .orderBy(desc(chatMessages.createdAt))
        .limit(70);

      const incomingRecentIds = recentWindowRows
        .filter((r) => r.senderUid !== me.uid && !r.deletedAt)
        .map((r) => r.id);
      if (incomingRecentIds.length > 0) {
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

      const [messages, reactionsByMessage, receiptUpdates] = await Promise.all([
        hydrateMessages(changedRows, roomId, me.uid, dir.userMap, dir.citizenMap),
        hydrateReactionsForMessages(
          recentWindowRows.map((r) => r.id),
          me.uid,
          dir.userMap,
          dir.citizenMap
        ),
        hydrateReceiptsForMessages(recentWindowRows, dir.userMap, dir.citizenMap),
      ]);

      const pinnedMsgIds = pinRows.map((p) => p.messageId);
      const pinnedMsgsRaw =
        pinnedMsgIds.length > 0
          ? await db
              .select()
              .from(chatMessages)
              .where(and(eq(chatMessages.roomId, roomId), inArray(chatMessages.id, pinnedMsgIds)))
          : [];
      const hydratedPinnedMsgs = await hydrateMessages(
        pinnedMsgsRaw,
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

      const nowMs = Date.now();
      const typingUsers: Array<{ uid: string; fullName: string }> = [];
      const membersPresence: Record<string, { online: boolean; lastSeenAt: string }> = {};

      for (const rm of allRoomMembers) {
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
        .filter((m) => m.uid !== me.uid && dir.userMap.get(m.uid)?.active !== false)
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

  // 7. Enviar mensaje (texto, adjuntos, reply, forward, @menciones, y respuesta a caso ciudadano)
  app.post('/api/chat/rooms/:id/messages', requireAuth, requirePermission('chat.usar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const roomId = String(req.params.id);
      const member = await getMemberOrNull(roomId, me.uid);
      if (!member) {
        res.status(403).json({ error: 'No perteneces a esta conversación.' });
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
      if (!roomRow) {
        res.status(404).json({ error: 'Conversación no encontrada.' });
        return;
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
      let bodyText = sanitizeMessageBody(raw.body);
      let kind: ChatMessageKind = ['text', 'image', 'video', 'audio', 'voice', 'file'].includes(raw.kind)
        ? raw.kind
        : 'text';
      let replyToId = typeof raw.replyToId === 'string' ? raw.replyToId.trim() : '';
      let forwardedFrom: ChatForwardedMeta | null = null;
      let sanitizedAttachments: ChatAttachment[] = [];

      // Reenvío seguro desde otra sala a la que pertenezca el usuario
      if (typeof raw.forwardFromMessageId === 'string' && raw.forwardFromMessageId.trim()) {
        const srcId = raw.forwardFromMessageId.trim();
        const [srcMsg] = await db
          .select()
          .from(chatMessages)
          .where(eq(chatMessages.id, srcId))
          .limit(1);
        if (!srcMsg || srcMsg.deletedAt) {
          res.status(404).json({ error: 'El mensaje a reenviar ya no está disponible.' });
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

      if (!bodyText && sanitizedAttachments.length === 0) {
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

      // Validar menciones contra miembros activos de la sala
      const roomMembers = await db
        .select()
        .from(chatMembers)
        .where(eq(chatMembers.roomId, roomId));
      const roomMemberUidSet = new Set(roomMembers.map((m) => m.uid));
      const mentions: string[] = Array.isArray(raw.mentions)
        ? Array.from(
            new Set(
              raw.mentions
                .map((u: unknown) => String(u || '').trim())
                .filter((u: string) => u && u !== me.uid && roomMemberUidSet.has(u))
            )
          )
        : [];

      const id = newId('cmsg');
      const now = new Date();
      const nowIso = now.toISOString();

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
        sentAt: nowIso,
        createdAt: now,
      });

      const dir = await loadUsersDirectoryMap();

      // Crear registros de recibo (1 chulo = Enviado) para todos los destinatarios activos
      const receiptRowsToInsert: Array<{
        messageId: string;
        recipientUid: string;
        recipientType: string;
        sentAt: string;
        deliveredAt: string;
        seenAt: string;
      }> = [];

      for (const rm of roomMembers) {
        if (rm.uid === me.uid) continue;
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

      const preview = buildMessagePreviewText(kind, bodyText, sanitizedAttachments);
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
          .set({ lastReadAt: nowIso, lastReadMessageId: id })
          .where(and(eq(chatMembers.roomId, roomId), eq(chatMembers.uid, me.uid))),
        touchUserPresence(me.uid, ''),
      ]);

      // Si es caso ciudadano: marcar como "respondido", autoasignar si estaba libre y notificar por correo al ciudadano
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

      // Notificaciones por @mención o chat directo si no está activo en línea justo ahora
      const notifiedSet = new Set<string>();

      for (const mentionedUid of mentions) {
        const targetMember = roomMembers.find((m) => m.uid === mentionedUid);
        const targetUser = dir.userMap.get(mentionedUid);
        if (!targetMember || !targetUser?.active || targetMember.muted) continue;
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
        const recipient = roomMembers.find((m) => m.uid !== me.uid);
        if (recipient && !recipient.muted && !notifiedSet.has(recipient.uid)) {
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

  // 8. Editar mensaje propio
  app.patch('/api/chat/messages/:id', requireAuth, requirePermission('chat.usar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const id = String(req.params.id);
      const [msg] = await db.select().from(chatMessages).where(eq(chatMessages.id, id)).limit(1);
      if (!msg || msg.deletedAt) {
        res.status(404).json({ error: 'Mensaje no encontrado.' });
        return;
      }
      const member = await getMemberOrNull(msg.roomId, me.uid);
      if (!member || msg.senderUid !== me.uid) {
        res.status(403).json({ error: 'Solo el autor puede editar este mensaje.' });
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

  // Limpieza segura de archivos multimedia huérfanos en PostgreSQL cuando no quedan referencias activas
  async function cleanupUnusedChatMedia(mediaIds: string[]): Promise<void> {
    const uniqueIds = Array.from(new Set(mediaIds.map((m) => String(m || '').trim()).filter(Boolean)));
    if (uniqueIds.length === 0) return;

    const activeMsgsWithAtts = await db
      .select({ attachments: chatMessages.attachments })
      .from(chatMessages)
      .where(and(eq(chatMessages.deletedAt, ''), sql`jsonb_array_length(${chatMessages.attachments}) > 0`));

    const stillReferenced = new Set<string>();
    for (const row of activeMsgsWithAtts) {
      if (!Array.isArray(row.attachments)) continue;
      for (const att of row.attachments) {
        if (att?.mediaId && uniqueIds.includes(att.mediaId)) {
          stillReferenced.add(att.mediaId);
        }
      }
    }

    const orphanIds = uniqueIds.filter((mId) => !stillReferenced.has(mId));
    if (orphanIds.length === 0) return;

    await Promise.all([
      db.delete(chatMediaAccess).where(inArray(chatMediaAccess.mediaId, orphanIds)),
      db.delete(mediaFiles).where(inArray(mediaFiles.id, orphanIds)),
    ]);
  }

  // 9. Eliminar mensaje completo (texto + fotos + videos + audios + documentos)
  app.delete('/api/chat/messages/:id', requireAuth, requirePermission('chat.usar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const id = String(req.params.id);
      const [msg] = await db.select().from(chatMessages).where(eq(chatMessages.id, id)).limit(1);
      if (!msg) {
        res.json({ ok: true });
        return;
      }
      const member = await getMemberOrNull(msg.roomId, me.uid);
      if (!member) {
        res.status(403).json({ error: 'No perteneces a esta conversación.' });
        return;
      }

      const canModerate = member.role === 'admin' || userHasPermission(me, 'chat.moderar');
      if (msg.senderUid !== me.uid && !canModerate) {
        sendPermissionDenied(res, 'chat.moderar', undefined, 'Solo el autor o un moderador puede eliminar este mensaje.');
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
          })
          .where(eq(chatMessages.id, id));
        await tx.delete(chatPins).where(eq(chatPins.messageId, id));
        await tx.delete(chatReactions).where(eq(chatReactions.messageId, id));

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

      res.json({ ok: true, deletedAt: nowIso });
    } catch (error) {
      console.error('DELETE /api/chat/messages/:id error:', error);
      res.status(500).json({ error: 'No fue posible eliminar el mensaje.' });
    }
  });

  // 9b. Eliminar un archivo adjunto individual (foto, video, audio, nota de voz o documento)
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

        const canModerate = member.role === 'admin' || userHasPermission(me, 'chat.moderar');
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
              : buildMessagePreviewText(nextKind, msg.body, remaining);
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

  // 10. Reacciones con los 10 emojis CMJ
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
      if (!msg || msg.deletedAt) {
        res.status(404).json({ error: 'Mensaje no encontrado.' });
        return;
      }
      const member = await getMemberOrNull(msg.roomId, me.uid);
      if (!member) {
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

  // 11. Fijar / desfijar mensajes (admins de sala o Mesa Directiva)
  app.post('/api/chat/rooms/:id/pins', requireAuth, requirePermission('chat.usar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const roomId = String(req.params.id);
      const messageId = String(req.body?.messageId || '').trim();
      const member = await getMemberOrNull(roomId, me.uid);
      if (!member) {
        res.status(403).json({ error: 'No perteneces a esta conversación.' });
        return;
      }
      if (member.role !== 'admin' && !userHasPermission(me, 'chat.moderar')) {
        sendPermissionDenied(res, 'chat.moderar', undefined, 'Solo coordinadores o Mesa Directiva pueden fijar mensajes.');
        return;
      }
      const [msg] = await db
        .select()
        .from(chatMessages)
        .where(and(eq(chatMessages.id, messageId), eq(chatMessages.roomId, roomId)))
        .limit(1);
      if (!msg || msg.deletedAt) {
        res.status(404).json({ error: 'Mensaje no disponible para fijar.' });
        return;
      }

      await db
        .insert(chatPins)
        .values({
          id: newId('cpin'),
          roomId,
          messageId,
          pinnedByUid: me.uid,
        })
        .onConflictDoNothing();

      await logServerAudit(me, 'Fijó un mensaje en Chat Interno CMJ', 'Chat Interno', `Sala ${roomId}`);
      res.json({ ok: true });
    } catch (error) {
      console.error('POST /api/chat/rooms/:id/pins error:', error);
      res.status(500).json({ error: 'No fue posible fijar el mensaje.' });
    }
  });

  app.delete('/api/chat/rooms/:id/pins/:messageId', requireAuth, requirePermission('chat.usar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const roomId = String(req.params.id);
      const messageId = String(req.params.messageId);
      const member = await getMemberOrNull(roomId, me.uid);
      if (!member) {
        res.status(403).json({ error: 'No perteneces a esta conversación.' });
        return;
      }
      if (member.role !== 'admin' && !userHasPermission(me, 'chat.moderar')) {
        sendPermissionDenied(res, 'chat.moderar', undefined, 'Solo coordinadores o Mesa Directiva pueden desfijar mensajes.');
        return;
      }

      await db
        .delete(chatPins)
        .where(and(eq(chatPins.roomId, roomId), eq(chatPins.messageId, messageId)));
      await logServerAudit(me, 'Desfijó un mensaje en Chat Interno CMJ', 'Chat Interno', `Sala ${roomId}`);
      res.json({ ok: true });
    } catch (error) {
      console.error('DELETE /api/chat/rooms/:id/pins/:messageId error:', error);
      res.status(500).json({ error: 'No fue posible desfijar el mensaje.' });
    }
  });

  // 12. Marcar leído y registrar "visto" en recibos de mensaje (3er chulo)
  app.post('/api/chat/rooms/:id/read', requireAuth, requirePermission('chat.usar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const roomId = String(req.params.id);
      const member = await getMemberOrNull(roomId, me.uid);
      if (!member) {
        res.status(403).json({ error: 'No perteneces a esta conversación.' });
        return;
      }

      const lastReadMessageId = typeof req.body?.lastReadMessageId === 'string' ? req.body.lastReadMessageId.trim() : '';
      let lastReadAt = new Date().toISOString();
      if (lastReadMessageId) {
        const [msg] = await db
          .select({ createdAt: chatMessages.createdAt })
          .from(chatMessages)
          .where(and(eq(chatMessages.id, lastReadMessageId), eq(chatMessages.roomId, roomId)))
          .limit(1);
        if (msg?.createdAt) {
          const msgIso = new Date(msg.createdAt).toISOString();
          if (Date.parse(msgIso) > Date.parse(lastReadAt)) {
            lastReadAt = msgIso;
          }
        }
      }

      await db
        .update(chatMembers)
        .set({ lastReadAt, lastReadMessageId })
        .where(and(eq(chatMembers.roomId, roomId), eq(chatMembers.uid, me.uid)));

      const unreadTotal = await getUserChatUnreadTotal(me.uid);
      res.json({ ok: true, lastReadAt, unreadTotal });
    } catch (error) {
      console.error('POST /api/chat/rooms/:id/read error:', error);
      res.status(500).json({ error: 'No fue posible actualizar lectura.' });
    }
  });

  // 12b. Registrar "visto" por lote desde IntersectionObserver (3er chulo real)
  app.post('/api/chat/rooms/:id/seen', requireAuth, requirePermission('chat.usar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const roomId = String(req.params.id);
      const member = await getMemberOrNull(roomId, me.uid);
      if (!member) {
        res.status(403).json({ error: 'No perteneces a esta conversación.' });
        return;
      }

      const rawIds = Array.isArray(req.body?.messageIds) ? req.body.messageIds : [];
      const messageIds: string[] = rawIds
        .map((id: unknown) => String(id || '').trim())
        .filter(Boolean)
        .slice(0, 80);

      if (messageIds.length === 0) {
        res.json({ ok: true });
        return;
      }

      const validMsgs = await db
        .select({ id: chatMessages.id, createdAt: chatMessages.createdAt })
        .from(chatMessages)
        .where(
          and(
            eq(chatMessages.roomId, roomId),
            inArray(chatMessages.id, messageIds),
            ne(chatMessages.senderUid, me.uid)
          )
        );

      const nowIso = new Date().toISOString();
      let maxSeenIso = member.lastReadAt || '';
      let maxSeenId = member.lastReadMessageId || '';

      for (const m of validMsgs) {
        await db
          .insert(chatMessageReceipts)
          .values({
            messageId: m.id,
            recipientUid: me.uid,
            recipientType: 'councilor',
            sentAt: new Date(m.createdAt).toISOString(),
            deliveredAt: nowIso,
            seenAt: nowIso,
          })
          .onConflictDoUpdate({
            target: [chatMessageReceipts.messageId, chatMessageReceipts.recipientUid],
            set: {
              deliveredAt: nowIso,
              seenAt: nowIso,
            },
          });

        const msgIso = new Date(m.createdAt).toISOString();
        if (!maxSeenIso || Date.parse(msgIso) >= Date.parse(maxSeenIso)) {
          maxSeenIso = msgIso;
          maxSeenId = m.id;
        }
      }

      if (maxSeenIso) {
        const finalReadAt =
          Date.parse(nowIso) > Date.parse(maxSeenIso) ? nowIso : maxSeenIso;
        await db
          .update(chatMembers)
          .set({ lastReadAt: finalReadAt, lastReadMessageId: maxSeenId })
          .where(and(eq(chatMembers.roomId, roomId), eq(chatMembers.uid, me.uid)));
      }

      const unreadTotal = await getUserChatUnreadTotal(me.uid);
      res.json({ ok: true, unreadTotal });
    } catch (error) {
      console.error('POST /api/chat/rooms/:id/seen error:', error);
      res.status(500).json({ error: 'No fue posible registrar lectura.' });
    }
  });

  // 13. Silenciar / reactivar notificaciones de sala
  app.patch('/api/chat/rooms/:id/mute', requireAuth, requirePermission('chat.usar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const roomId = String(req.params.id);
      const member = await getMemberOrNull(roomId, me.uid);
      if (!member) {
        res.status(403).json({ error: 'No perteneces a esta conversación.' });
        return;
      }
      const nextMuted = typeof req.body?.muted === 'boolean' ? req.body.muted : !member.muted;
      await db
        .update(chatMembers)
        .set({ muted: nextMuted })
        .where(and(eq(chatMembers.roomId, roomId), eq(chatMembers.uid, me.uid)));
      const unreadTotal = await getUserChatUnreadTotal(me.uid);
      res.json({ ok: true, muted: nextMuted, unreadTotal });
    } catch (error) {
      console.error('PATCH /api/chat/rooms/:id/mute error:', error);
      res.status(500).json({ error: 'No fue posible actualizar silencio de sala.' });
    }
  });

  // 14. Indicador "escribiendo..." y presencia
  app.post('/api/chat/rooms/:id/typing', requireAuth, requirePermission('chat.usar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const roomId = String(req.params.id);
      const member = await getMemberOrNull(roomId, me.uid);
      if (!member) {
        res.status(403).json({ error: 'No perteneces a esta conversación.' });
        return;
      }
      const isTyping = req.body?.typing !== false;
      await touchUserPresence(me.uid, isTyping ? roomId : '');
      res.json({ ok: true });
    } catch {
      res.json({ ok: false });
    }
  });

  app.post('/api/chat/presence', requireAuth, requirePermission('chat.usar'), async (req: AuthedRequest, res) => {
    await touchUserPresence(req.authUser!.uid);
    res.json({ ok: true });
  });

  // 15. Búsqueda de mensajes dentro de la sala
  app.get('/api/chat/rooms/:id/search', requireAuth, requirePermission('chat.usar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const roomId = String(req.params.id);
      const member = await getMemberOrNull(roomId, me.uid);
      if (!member) {
        res.status(403).json({ error: 'No tienes acceso a esta sala.' });
        return;
      }
      const q = String(req.query.q || '').trim().slice(0, 120);
      if (!q) {
        res.json({ results: [] });
        return;
      }
      const rows = await db
        .select()
        .from(chatMessages)
        .where(
          and(
            eq(chatMessages.roomId, roomId),
            eq(chatMessages.deletedAt, ''),
            ilike(chatMessages.body, `%${q}%`)
          )
        )
        .orderBy(desc(chatMessages.createdAt))
        .limit(40);
      const dir = await loadUsersDirectoryMap();
      const results = await hydrateMessages(rows, roomId, me.uid, dir.userMap);
      res.json({ results });
    } catch (error) {
      console.error('GET /api/chat/rooms/:id/search error:', error);
      res.status(500).json({ error: 'No fue posible buscar mensajes.' });
    }
  });

  // 16. Archivos compartidos en la sala
  app.get('/api/chat/rooms/:id/files', requireAuth, requirePermission('chat.usar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const roomId = String(req.params.id);
      const member = await getMemberOrNull(roomId, me.uid);
      if (!member) {
        res.status(403).json({ error: 'No tienes acceso a esta sala.' });
        return;
      }
      const category = String(req.query.category || 'todos').toLowerCase();
      const rows = await db
        .select()
        .from(chatMessages)
        .where(and(eq(chatMessages.roomId, roomId), eq(chatMessages.deletedAt, '')))
        .orderBy(desc(chatMessages.createdAt))
        .limit(300);

      const dir = await loadUsersDirectoryMap();
      const items: Array<
        ChatAttachment & {
          messageId: string;
          senderUid: string;
          senderName: string;
          senderRoleLabel: RoleLabel;
          createdAt: string;
        }
      > = [];

      for (const row of rows) {
        const atts = Array.isArray(row.attachments) ? row.attachments : [];
        if (atts.length === 0) continue;
        const sender = dir.userMap.get(row.senderUid);
        const senderName = sender?.fullName || 'Consejero CMJ';
        const senderRoleLabel = sender?.roleLabel || 'Consejero';
        for (const att of atts) {
          const matchesCategory =
            category === 'todos' ||
            (category === 'fotos' && att.kind === 'image') ||
            (category === 'videos' && att.kind === 'video') ||
            (category === 'audios' && (att.kind === 'audio' || att.kind === 'voice')) ||
            (category === 'documentos' &&
              ['pdf', 'word', 'excel', 'powerpoint', 'zip', 'text', 'file'].includes(att.kind));
          if (matchesCategory) {
            items.push({
              ...att,
              messageId: row.id,
              senderUid: row.senderUid,
              senderName,
              senderRoleLabel,
              createdAt: new Date(row.createdAt).toISOString(),
            });
          }
        }
      }

      res.json({ files: items });
    } catch (error) {
      console.error('GET /api/chat/rooms/:id/files error:', error);
      res.status(500).json({ error: 'No fue posible consultar los archivos compartidos.' });
    }
  });

  // 17. Subida segura de adjuntos de chat (raw binary stream o JSON base64 fallback, máx 50MB video)
  app.post(
    '/api/chat/media/upload',
    requireAuth,
    requirePermission('chat.usar'),
    express.raw({ type: 'application/octet-stream', limit: '52mb' }),
    async (req: AuthedRequest, res) => {
      try {
        const me = req.authUser!;
        let roomId = String(req.headers['x-chat-room-id'] || '').trim();
        let rawName = String(req.headers['x-file-name'] || '');
        try {
          rawName = decodeURIComponent(rawName);
        } catch {
          // keep raw
        }
        let rawMime = String(req.headers['x-mime-type'] || '');
        let requestedKind = String(req.headers['x-attachment-kind'] || '');
        let durationSec = Number(req.headers['x-duration-sec']);
        let width = Number(req.headers['x-width']);
        let height = Number(req.headers['x-height']);
        let buffer: Buffer | null = null;

        if (Buffer.isBuffer(req.body)) {
          buffer = req.body;
        } else if (req.body && typeof req.body === 'object' && typeof req.body.base64Data === 'string') {
          roomId = String(req.body.roomId || roomId).trim();
          rawName = String(req.body.fileName || rawName);
          rawMime = String(req.body.mimeType || rawMime);
          requestedKind = String(req.body.kind || requestedKind);
          durationSec = Number(req.body.durationSec);
          width = Number(req.body.width);
          height = Number(req.body.height);
          buffer = Buffer.from(req.body.base64Data, 'base64');
        }

        if (!roomId || !buffer || buffer.length === 0) {
          res.status(400).json({ error: 'Solicitud de carga inválida o archivo vacío.' });
          return;
        }

        const member = await getMemberOrNull(roomId, me.uid);
        if (!member) {
          res.status(403).json({ error: 'No perteneces a esta conversación para adjuntar archivos.' });
          return;
        }

        const safeFileName = (rawName || 'archivo').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 180) || 'archivo';
        const dotIdx = safeFileName.lastIndexOf('.');
        const ext = dotIdx >= 0 ? safeFileName.slice(dotIdx).toLowerCase() : '';
        if (DANGEROUS_EXTS.has(ext)) {
          res.status(400).json({ error: `Extensión bloqueada por seguridad institucional (${ext}).` });
          return;
        }

        const resolvedMime = resolveMimeByExt(rawMime, safeFileName);
        if (!ALLOWED_CHAT_MIMES.has(resolvedMime)) {
          res.status(400).json({
            error: `Tipo de archivo no admitido en el chat (${resolvedMime || 'desconocido'}).`,
          });
          return;
        }

        const maxBytes = resolvedMime.startsWith('image/')
          ? 10 * 1024 * 1024
          : resolvedMime.startsWith('audio/')
          ? 15 * 1024 * 1024
          : resolvedMime.startsWith('video/')
          ? 50 * 1024 * 1024
          : 20 * 1024 * 1024;

        if (buffer.length > maxBytes) {
          res.status(400).json({
            error: `El archivo supera el límite máximo permitido (${Math.round(maxBytes / (1024 * 1024))} MB).`,
          });
          return;
        }

        const magicCheck = inspectChatMediaMagic(buffer, resolvedMime);
        if (!magicCheck.ok) {
          res.status(400).json({ error: magicCheck.reason || 'Archivo rechazado por validación.' });
          return;
        }

        const id = newId('cmedia');
        const kind = classifyAttachmentKind(resolvedMime, safeFileName, requestedKind);

        await db.insert(mediaFiles).values({
          id,
          fileName: safeFileName,
          mimeType: resolvedMime,
          fileSize: buffer.length,
          contentBase64: buffer.toString('base64'),
          uploadedByUid: me.uid,
        });

        await db.insert(chatMediaAccess).values({
          mediaId: id,
          roomId,
          uploadedByUid: me.uid,
        });

        res.json({
          id,
          mediaId: id,
          url: `/api/chat/media/${id}`,
          fileName: safeFileName,
          mimeType: resolvedMime,
          fileSize: buffer.length,
          kind,
          durationSec: Number.isFinite(durationSec) && durationSec > 0 ? Math.round(durationSec) : undefined,
          width: Number.isFinite(width) && width > 0 ? Math.round(width) : undefined,
          height: Number.isFinite(height) && height > 0 ? Math.round(height) : undefined,
        });
      } catch (error) {
        console.error('POST /api/chat/media/upload error:', error);
        res.status(500).json({ error: 'No fue posible subir el archivo al chat.' });
      }
    }
  );

  // 18. Descarga/stream protegido por membresía de sala (soporta Range para video/audio)
  app.get('/api/chat/media/:id', requireAuth, requirePermission('chat.usar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const mediaId = String(req.params.id || '').trim();
      const [access] = await db
        .select()
        .from(chatMediaAccess)
        .where(eq(chatMediaAccess.mediaId, mediaId))
        .limit(1);

      if (!access) {
        res.status(404).send('Archivo no encontrado');
        return;
      }

      const directMem = await getMemberOrNull(access.roomId, me.uid);
      let authorized = Boolean(directMem);

      // Si el archivo fue reenviado a otra sala donde el usuario sí es miembro
      if (!authorized) {
        const myRooms = await db
          .select({ roomId: chatMembers.roomId })
          .from(chatMembers)
          .where(eq(chatMembers.uid, me.uid));
        if (myRooms.length > 0) {
          const myRoomIds = myRooms.map((r) => r.roomId);
          const candidateMsgs = await db
            .select({ attachments: chatMessages.attachments })
            .from(chatMessages)
            .where(and(inArray(chatMessages.roomId, myRoomIds), eq(chatMessages.deletedAt, '')));
          authorized = candidateMsgs.some((m) =>
            (m.attachments || []).some((att) => att.mediaId === mediaId)
          );
        }
      }

      if (!authorized) {
        res.status(403).send('No tienes permiso para acceder a este archivo del chat.');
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

      const buffer = Buffer.from(file.contentBase64, 'base64');
      const mime = (file.mimeType || 'application/octet-stream').toLowerCase();
      const total = buffer.length;

      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
      res.setHeader('Cache-Control', 'private, max-age=3600');
      res.setHeader('Accept-Ranges', 'bytes');

      const inlineSafe =
        mime.startsWith('image/') ||
        mime.startsWith('video/') ||
        mime.startsWith('audio/') ||
        mime === 'application/pdf';

      if (!inlineSafe) {
        res.setHeader('Content-Security-Policy', 'sandbox');
        const cleanName = (file.fileName || 'archivo').replace(/["\r\n]/g, '');
        res.setHeader('Content-Disposition', `attachment; filename="${cleanName}"`);
      }

      const rangeHeader = req.headers.range;
      if (rangeHeader && (mime.startsWith('video/') || mime.startsWith('audio/'))) {
        const m = rangeHeader.match(/bytes=(\d+)-(\d*)/);
        if (m) {
          const start = Math.min(Number(m[1]), total - 1);
          const end = m[2] ? Math.min(Number(m[2]), total - 1) : total - 1;
          const chunk = buffer.subarray(start, end + 1);
          res.status(206);
          res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
          res.setHeader('Content-Length', String(chunk.length));
          res.setHeader('Content-Type', mime);
          res.send(chunk);
          return;
        }
      }

      res.setHeader('Content-Type', mime);
      res.setHeader('Content-Length', String(total));
      res.send(buffer);
    } catch (error) {
      console.error('GET /api/chat/media/:id error:', error);
      res.status(500).send('Error al leer archivo del chat');
    }
  });

  // 19. Respuestas rápidas y aviso legal del chat para el compositor
  app.get('/api/chat/quick-replies', requireAuth, requirePermission('chat.usar'), async (_req, res) => {
    try {
      const config = await ensureCitizenPortalConfig();
      res.json({
        quickReplies: config.quickReplies,
        legalNoticeChat: config.legalNoticeChat,
      });
    } catch (error) {
      console.error('GET /api/chat/quick-replies error:', error);
      res.status(500).json({ error: 'No fue posible cargar respuestas rápidas.' });
    }
  });

  // 20. Actualizar estado de un caso ciudadano (recibido, en_tramite, respondido, cerrado)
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

  // 21. Reasignar caso ciudadano a otro consejero o comisión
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
