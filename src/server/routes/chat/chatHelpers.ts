import { and, eq, inArray, ne, or, sql } from 'drizzle-orm';
import { db } from '../../../db/index.ts';
import {
  chatJoinRequests,
  chatMediaAccess,
  chatMembers,
  chatMessageReceipts,
  chatMessages,
  chatPins,
  chatPresence,
  chatReactions,
  chatRooms,
  chatStarredMessages,
  chatUserBlocks,
  chatViewOnceOpens,
  citizenAccounts,
  citizenCases,
  commissions,
  mediaFiles,
  publicCouncilors,
  users,
} from '../../../db/schema.ts';
import { newId } from '../../helpers.ts';
import { isLeadershipTier } from '../../security.ts';
import { ensureDefaultChatRoomsAndBackfill } from '../../services/chatSync.ts';
import type {
  ChatAttachment,
  ChatGroupCategory,
  ChatMessage,
  ChatMessageDeliveryStatus,
  ChatMessageKind,
  ChatMessageReceiptDetail,
  ChatMessageReceiptSummary,
  ChatReactionSummary,
  ChatReplyPreview,
  ChatRoom,
  ChatRoomMemberSummary,
  ChatRoomType,
  ChatSystemMeta,
  CitizenCase,
  CitizenCaseStatus,
  CitizenTargetType,
  RoleLabel,
} from '../../../types/cmj.ts';

export const ONLINE_WINDOW_MS = 60_000;
export const TYPING_WINDOW_MS = 6_000;

const sendRateMap = new Map<string, number[]>();
const RATE_WINDOW_MS = 15_000;
const RATE_MAX_MSGS = 20;

export function checkSendRateLimit(uid: string): boolean {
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

export function sanitizeMessageBody(raw: unknown): string {
  return String(raw ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/[<>]/g, '')
    .replace(/\r\n/g, '\n')
    .trim()
    .slice(0, 4000);
}

export function buildMessagePreviewText(
  kind: ChatMessageKind,
  body: string,
  attachments: ChatAttachment[],
  viewOnce = false,
  extra?: { pollQuestion?: string; locationLabel?: string; contactName?: string; meetingTitle?: string }
): string {
  if (viewOnce) {
    if (attachments.length > 0) {
      const fk = attachments[0].kind;
      if (fk === 'image') return '🔒 Foto para ver una vez';
      if (fk === 'video') return '🔒 Video para ver una vez';
      if (fk === 'voice') return '🔒 Nota de voz para ver una vez';
      if (fk === 'audio') return '🔒 Audio para ver una vez';
      if (fk === 'pdf') return '🔒 PDF para ver una vez';
      return '🔒 Archivo para ver una vez';
    }
    return '🔒 Mensaje para ver una vez';
  }
  if (kind === 'poll') {
    return `📊 Encuesta: ${extra?.pollQuestion || body || 'Votación en sala'}`.slice(0, 110);
  }
  if (kind === 'meeting') {
    return `📅 Reunión: ${extra?.meetingTitle || body || 'Convocatoria CMJ'}`.slice(0, 110);
  }
  if (kind === 'location') {
    return `📍 Ubicación: ${extra?.locationLabel || body || 'Punto compartido'}`.slice(0, 110);
  }
  if (kind === 'contact') {
    return `👤 Contacto: ${extra?.contactName || body || 'Consejero CMJ'}`.slice(0, 110);
  }
  if (kind === 'system') {
    return (body || 'Evento de sala').slice(0, 110);
  }
  if (body) return body.replace(/\s+/g, ' ').slice(0, 110);
  if (kind === 'voice') return 'Nota de voz';
  if (kind === 'image') return attachments.length > 1 ? `${attachments.length} fotos` : 'Foto';
  if (kind === 'video') return 'Video';
  if (kind === 'audio') return 'Audio';
  if (attachments.length > 0) return `Archivo: ${attachments[0].fileName}`.slice(0, 110);
  return 'Mensaje';
}

export function isOnlineTimestamp(iso: string | undefined): boolean {
  if (!iso) return false;
  const ms = Date.parse(iso);
  return !Number.isNaN(ms) && Date.now() - ms <= ONLINE_WINDOW_MS;
}

export function isMemberMutedNow(member: { muted: boolean; mutedUntil?: string | null }): boolean {
  if (!member.muted) return false;
  if (!member.mutedUntil) return true;
  const untilMs = Date.parse(member.mutedUntil);
  return Number.isNaN(untilMs) || untilMs > Date.now();
}

export function isMessageVisibleToUser(
  row: {
    createdAt: Date | string;
    expiresAt?: string | null;
    hiddenForUids?: string[] | null;
  },
  member: { uid: string; clearedAt?: string | null },
  nowMs = Date.now()
): boolean {
  if (row.expiresAt) {
    const expMs = Date.parse(row.expiresAt);
    if (!Number.isNaN(expMs) && expMs <= nowMs) {
      return false;
    }
  }
  if (Array.isArray(row.hiddenForUids) && row.hiddenForUids.includes(member.uid)) {
    return false;
  }
  if (member.clearedAt) {
    const clearedMs = Date.parse(member.clearedAt);
    const createdMs = new Date(row.createdAt).getTime();
    if (!Number.isNaN(clearedMs) && createdMs <= clearedMs) {
      return false;
    }
  }
  return true;
}

export async function touchUserPresence(uid: string, typingRoomId?: string): Promise<void> {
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

export async function getMemberOrNull(roomId: string, uid: string) {
  const [member] = await db
    .select()
    .from(chatMembers)
    .where(and(eq(chatMembers.roomId, roomId), eq(chatMembers.uid, uid)))
    .limit(1);
  return member || null;
}

export async function createSystemMessage(
  roomId: string,
  actorUid: string,
  body: string,
  systemMeta: ChatSystemMeta
): Promise<void> {
  const now = new Date();
  const nowIso = now.toISOString();
  const id = newId('csys');
  await db.insert(chatMessages).values({
    id,
    roomId,
    senderUid: actorUid,
    senderType: 'councilor',
    kind: 'system',
    body: body.slice(0, 500),
    replyToId: '',
    forwardedFrom: null,
    attachments: [],
    mentions: [],
    viewOnce: false,
    isSystem: true,
    systemMeta,
    sentAt: nowIso,
    createdAt: now,
  });
  await db
    .update(chatRooms)
    .set({
      lastMessageAt: nowIso,
      lastMessagePreview: body.slice(0, 110),
      lastMessageSenderName: '',
    })
    .where(eq(chatRooms.id, roomId));
}

export async function isUsersBlocked(uidA: string, uidB: string): Promise<{
  blockedByA: boolean;
  blockedByB: boolean;
  anyBlocked: boolean;
}> {
  const rows = await db
    .select()
    .from(chatUserBlocks)
    .where(
      or(
        and(eq(chatUserBlocks.blockerUid, uidA), eq(chatUserBlocks.blockedUid, uidB)),
        and(eq(chatUserBlocks.blockerUid, uidB), eq(chatUserBlocks.blockedUid, uidA))
      )
    );
  const blockedByA = rows.some((r) => r.blockerUid === uidA && r.blockedUid === uidB);
  const blockedByB = rows.some((r) => r.blockerUid === uidB && r.blockedUid === uidA);
  return {
    blockedByA,
    blockedByB,
    anyBlocked: blockedByA || blockedByB,
  };
}

export async function loadUsersDirectoryMap() {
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
      email: string;
      phone: string;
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
      email: u.email,
      phone: u.phone || p?.phone || '',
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

export async function markMessagesDeliveredForUser(messageIds: string[], recipientUid: string): Promise<void> {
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

export async function hydrateReceiptsForMessages(
  rows: Array<typeof chatMessages.$inferSelect>,
  userMap: Awaited<ReturnType<typeof loadUsersDirectoryMap>>['userMap'],
  citizenMap: Awaited<ReturnType<typeof loadUsersDirectoryMap>>['citizenMap']
): Promise<Record<string, ChatMessageReceiptSummary>> {
  const out: Record<string, ChatMessageReceiptSummary> = {};
  const activeRows = rows.filter((r) => !r.deletedAt && !r.isSystem);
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

export async function hydrateReactionsForMessages(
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

export async function hydrateViewOnceOpens(
  rows: Array<typeof chatMessages.$inferSelect>,
  myUid: string
): Promise<Record<string, { openedByMe: boolean; openedAt?: string; openedCount: number }>> {
  const out: Record<string, { openedByMe: boolean; openedAt?: string; openedCount: number }> = {};
  const voIds = rows.filter((r) => r.viewOnce && !r.deletedAt).map((r) => r.id);
  if (voIds.length === 0) return out;

  const openRows = await db
    .select()
    .from(chatViewOnceOpens)
    .where(inArray(chatViewOnceOpens.messageId, voIds));

  const byMsg = new Map<string, Array<typeof chatViewOnceOpens.$inferSelect>>();
  for (const r of openRows) {
    const arr = byMsg.get(r.messageId) || [];
    arr.push(r);
    byMsg.set(r.messageId, arr);
  }

  for (const msgId of voIds) {
    const list = byMsg.get(msgId) || [];
    const mine = list.find((o) => o.uid === myUid);
    out[msgId] = {
      openedByMe: Boolean(mine),
      openedAt: mine?.openedAt || undefined,
      openedCount: list.length,
    };
  }
  return out;
}

export async function hydrateMessages(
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

  const [reactionsMap, receiptsMap, voMap, pinRows, starredRows, replyRows] = await Promise.all([
    hydrateReactionsForMessages(messageIds, myUid, userMap, cMap),
    hydrateReceiptsForMessages(rows, userMap, cMap),
    hydrateViewOnceOpens(rows, myUid),
    db
      .select({ messageId: chatPins.messageId })
      .from(chatPins)
      .where(and(eq(chatPins.roomId, roomId), inArray(chatPins.messageId, messageIds))),
    db
      .select({ messageId: chatStarredMessages.messageId })
      .from(chatStarredMessages)
      .where(and(eq(chatStarredMessages.uid, myUid), inArray(chatStarredMessages.messageId, messageIds))),
    replyIds.length > 0
      ? db.select().from(chatMessages).where(inArray(chatMessages.id, replyIds))
      : Promise.resolve([]),
  ]);

  const pinnedSet = new Set(pinRows.map((p) => p.messageId));
  const starredSet = new Set(starredRows.map((s) => s.messageId));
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
              replySrc.attachments || [],
              Boolean(replySrc.viewOnce),
              {
                pollQuestion: replySrc.pollData?.question,
                locationLabel: replySrc.locationData?.label,
                contactName: replySrc.contactData?.fullName,
                meetingTitle: replySrc.meetingData?.title,
              }
            ),
      };
    }

    const isDeleted = Boolean(row.deletedAt);
    const isViewOnce = Boolean(row.viewOnce) && !isDeleted;
    const voInfo = isViewOnce ? voMap[row.id] : undefined;
    const maskForRecipient = isViewOnce && row.senderUid !== myUid;
    const rawAttachments = Array.isArray(row.attachments) ? row.attachments : [];
    const safeAttachments: ChatAttachment[] = isDeleted
      ? []
      : maskForRecipient
      ? rawAttachments.map((att) => ({
          id: att.id,
          mediaId: att.mediaId,
          url: '',
          fileName: '',
          mimeType: att.mimeType,
          fileSize: att.fileSize,
          kind: att.kind,
          durationSec: att.durationSec,
        }))
      : rawAttachments;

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
      body: isDeleted || maskForRecipient ? '' : row.body,
      replyToId: row.replyToId || undefined,
      replyTo,
      forwardedFrom: isDeleted ? null : row.forwardedFrom || null,
      attachments: safeAttachments,
      mentions: isDeleted ? [] : row.mentions || [],
      reactions: isDeleted ? [] : reactionsMap[row.id] || [],
      receiptSummary: isDeleted || row.isSystem ? undefined : receiptsMap[row.id],
      isPinned: !isDeleted && !isViewOnce && !row.isSystem && pinnedSet.has(row.id),
      isStarred: !isDeleted && !isViewOnce && starredSet.has(row.id),
      isSystem: Boolean(row.isSystem) || row.kind === 'system',
      systemMeta: row.systemMeta || null,
      expiresAt: row.expiresAt || undefined,
      pollData: isDeleted ? null : row.pollData || null,
      locationData: isDeleted ? null : row.locationData || null,
      contactData: isDeleted ? null : row.contactData || null,
      meetingData: isDeleted ? null : row.meetingData || null,
      linkPreview: isDeleted || maskForRecipient ? null : row.linkPreview || null,
      viewOnce: isViewOnce || undefined,
      viewOnceOpenedByMe: voInfo?.openedByMe,
      viewOnceOpenedAt: voInfo?.openedAt,
      viewOnceOpenedCount: voInfo?.openedCount,
      editedAt: row.editedAt || undefined,
      deletedAt: row.deletedAt || undefined,
      createdAt: new Date(row.createdAt).toISOString(),
    };
  });
}

export function canUserAccessCitizenCase(
  myUid: string,
  myAccessTier: string,
  cCase: typeof citizenCases.$inferSelect
): boolean {
  if (isLeadershipTier(myAccessTier)) return true;
  if (cCase.targetUid === myUid || cCase.assignedUid === myUid) return true;
  if (cCase.targetType === 'any' && !cCase.assignedUid) return true;
  return false;
}

export async function cleanupUnusedChatMedia(mediaIds: string[]): Promise<void> {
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

export async function buildRoomsForUser(myUid: string, myAccessTier = ''): Promise<{
  rooms: ChatRoom[];
  unreadTotal: number;
}> {
  await ensureDefaultChatRoomsAndBackfill();
  const myMemberships = await db.select().from(chatMembers).where(eq(chatMembers.uid, myUid));
  if (myMemberships.length === 0) return { rooms: [], unreadTotal: 0 };

  const roomIds = myMemberships.map((m) => m.roomId);
  const myMemberMap = new Map(myMemberships.map((m) => [m.roomId, m]));

  const [roomRows, allMembersRows, pinRows, pendingReqRows, msgRows, dir, caseRows] = await Promise.all([
    db.select().from(chatRooms).where(inArray(chatRooms.id, roomIds)),
    db.select().from(chatMembers).where(inArray(chatMembers.roomId, roomIds)),
    db.select({ roomId: chatPins.roomId }).from(chatPins).where(inArray(chatPins.roomId, roomIds)),
    db
      .select({ roomId: chatJoinRequests.roomId })
      .from(chatJoinRequests)
      .where(and(inArray(chatJoinRequests.roomId, roomIds), eq(chatJoinRequests.status, 'pendiente'))),
    db
      .select({
        id: chatMessages.id,
        roomId: chatMessages.roomId,
        senderUid: chatMessages.senderUid,
        expiresAt: chatMessages.expiresAt,
        hiddenForUids: chatMessages.hiddenForUids,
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
  const nowMs = Date.now();

  const incomingMsgIds = msgRows
    .filter((m) => {
      const mem = myMemberMap.get(m.roomId);
      return mem && !mem.leftAt && isMessageVisibleToUser(m, mem, nowMs);
    })
    .map((m) => m.id);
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

  const pendingReqCountByRoom = new Map<string, number>();
  for (const reqRow of pendingReqRows) {
    pendingReqCountByRoom.set(reqRow.roomId, (pendingReqCountByRoom.get(reqRow.roomId) || 0) + 1);
  }

  const unreadByRoom = new Map<string, number>();
  for (const msg of msgRows) {
    const myMem = myMemberMap.get(msg.roomId);
    if (!myMem || myMem.leftAt) continue;
    if (!isMessageVisibleToUser(msg, myMem, nowMs)) continue;
    const lastReadMs = myMem.lastReadAt ? Date.parse(myMem.lastReadAt) : 0;
    const msgMs = new Date(msg.createdAt).getTime();
    if (!lastReadMs || Number.isNaN(lastReadMs) || msgMs > lastReadMs) {
      unreadByRoom.set(msg.roomId, (unreadByRoom.get(msg.roomId) || 0) + 1);
    }
  }

  let unreadTotal = 0;
  const rooms: ChatRoom[] = [];

  for (const r of roomRows) {
    if (r.deletedAt) continue;
    const myMem = myMemberMap.get(r.id);
    if (!myMem) continue;
    const roomMembers = membersByRoom.get(r.id) || [];
    const activeMembers = roomMembers.filter(
      (m) => !m.leftAt && dir.userMap.get(m.uid)?.active !== false
    );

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
    } else if (r.type === 'group') {
      accentColor = '#0284c7';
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

    const mutedNow = isMemberMutedNow(myMem);
    const unreadCount = unreadByRoom.get(r.id) || 0;
    if (!mutedNow && !myMem.archivedAt && !myMem.leftAt) {
      unreadTotal += unreadCount > 0 ? unreadCount : myMem.markedUnread ? 1 : 0;
    }

    const clearedMs = myMem.clearedAt ? Date.parse(myMem.clearedAt) : 0;
    const lastMsgMs = r.lastMessageAt ? Date.parse(r.lastMessageAt) : 0;
    const hideClearedPreview = Boolean(clearedMs && lastMsgMs && lastMsgMs <= clearedMs);

    const resolvedMyRole: 'owner' | 'admin' | 'member' =
      r.type === 'group' && (r.createdByUid === myUid || myMem.role === 'owner')
        ? 'owner'
        : myMem.role === 'admin'
        ? 'admin'
        : 'member';
    const isAdminOrOwner = resolvedMyRole === 'owner' || resolvedMyRole === 'admin';

    rooms.push({
      id: r.id,
      type: r.type as ChatRoomType,
      name: resolvedName,
      description: r.description || undefined,
      photoUrl: r.photoUrl || undefined,
      inviteCode: r.type === 'group' && !r.inviteRevoked ? r.inviteCode || undefined : undefined,
      inviteRevoked: r.type === 'group' ? Boolean(r.inviteRevoked) : undefined,
      groupCategory:
        r.type === 'group'
          ? ((r.groupCategory as ChatGroupCategory) || 'trabajo')
          : undefined,
      onlyAdminsSend: r.type === 'group' ? Boolean(r.onlyAdminsSend) : undefined,
      onlyAdminsEditInfo: r.type === 'group' ? r.onlyAdminsEditInfo !== false : undefined,
      requireApproval: r.type === 'group' ? Boolean(r.requireApproval) : undefined,
      pendingJoinCount:
        r.type === 'group' && isAdminOrOwner ? pendingReqCountByRoom.get(r.id) || 0 : 0,
      createdByUid: r.createdByUid || undefined,
      disappearingSec: r.disappearingSec || 0,
      commissionId: r.commissionId,
      citizenCaseId: r.citizenCaseId || undefined,
      citizenCase: citizenCaseSummary,
      iconName,
      accentColor,
      directKey: r.directKey,
      otherMember: otherSummary,
      myRole: resolvedMyRole,
      muted: mutedNow,
      mutedUntil: mutedNow && myMem.mutedUntil ? myMem.mutedUntil : undefined,
      archivedAt: myMem.archivedAt || undefined,
      pinnedAt: myMem.pinnedAt || undefined,
      markedUnread: Boolean(myMem.markedUnread),
      clearedAt: myMem.clearedAt || undefined,
      leftAt: myMem.leftAt || undefined,
      lastReadAt: myMem.lastReadAt,
      otherLastReadAt,
      unreadCount,
      pinnedCount: pinCountByRoom.get(r.id) || 0,
      memberCount: activeMembers.length,
      lastMessageAt: hideClearedPreview ? '' : r.lastMessageAt,
      lastMessagePreview: hideClearedPreview ? '' : r.lastMessagePreview,
      lastMessageSenderName: hideClearedPreview ? '' : r.lastMessageSenderName,
      createdAt: new Date(r.createdAt).toISOString(),
    });
  }

  const typeOrder: Record<ChatRoomType, number> = {
    general: 0,
    board: 1,
    commission: 2,
    group: 3,
    direct: 4,
    citizen: 5,
  };
  rooms.sort((a, b) => {
    const pinA = a.pinnedAt ? 1 : 0;
    const pinB = b.pinnedAt ? 1 : 0;
    if (pinA !== pinB) return pinB - pinA;
    if (pinA && pinB && a.pinnedAt !== b.pinnedAt) {
      return Date.parse(b.pinnedAt!) - Date.parse(a.pinnedAt!);
    }
    const timeA = a.lastMessageAt ? Date.parse(a.lastMessageAt) : 0;
    const timeB = b.lastMessageAt ? Date.parse(b.lastMessageAt) : 0;
    if (timeA !== timeB) return timeB - timeA;
    const tDiff = typeOrder[a.type] - typeOrder[b.type];
    if (tDiff !== 0) return tDiff;
    if (a.type === 'commission' && b.type === 'commission') {
      const nA = dir.commMap.get(a.commissionId)?.number ?? 99;
      const nB = dir.commMap.get(b.commissionId)?.number ?? 99;
      if (nA !== nB) return nA - nB;
    }
    return a.name.localeCompare(b.name, 'es');
  });

  return { rooms, unreadTotal };
}
