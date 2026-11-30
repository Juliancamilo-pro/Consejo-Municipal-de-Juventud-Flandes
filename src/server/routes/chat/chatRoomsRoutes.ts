import crypto from 'node:crypto';
import express from 'express';
import { and, desc, eq, ilike, inArray, ne, or } from 'drizzle-orm';
import { db } from '../../../db/index.ts';
import {
  chatJoinRequests,
  chatMembers,
  chatMessageReceipts,
  chatMessages,
  chatPins,
  chatReports,
  chatRooms,
  chatStarredMessages,
  chatUserBlocks,
  users,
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
import { isLeadershipTier } from '../../security.ts';
import { ensureCitizenPortalConfig } from '../../services/citizenConfig.ts';
import { buildDirectKey, getUserChatUnreadTotal } from '../../services/chatSync.ts';
import type {
  ChatAttachment,
  ChatCouncilorItem,
  ChatGroupCategory,
  ChatJoinRequest,
  ChatLinkPreview,
  ChatRoomMemberSummary,
  ChatSearchHit,
  RoleLabel,
} from '../../../types/cmj.ts';
import {
  buildRoomsForUser,
  createSystemMessage,
  getMemberOrNull,
  hydrateMessages,
  isMessageVisibleToUser,
  isUsersBlocked,
  loadUsersDirectoryMap,
  sanitizeMessageBody,
  touchUserPresence,
} from './chatHelpers.ts';

const ALLOWED_DISAPPEARING_SEC = new Set([0, 86400, 604800, 2592000]);
const ALLOWED_GROUP_CATEGORIES = new Set<ChatGroupCategory>(['comision', 'mesa', 'trabajo', 'temporal']);

function isRoomAdminOrOwner(
  member: { role: string },
  roomRow: { createdByUid?: string | null },
  uid: string
): boolean {
  return member.role === 'owner' || member.role === 'admin' || roomRow.createdByUid === uid;
}

function generateInviteCode(): string {
  return crypto.randomBytes(5).toString('hex').toUpperCase();
}

export function registerChatRoomsRoutes(app: express.Express) {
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

      const blockStatus = await isUsersBlocked(me.uid, targetUid);
      if (blockStatus.blockedByA) {
        res.status(403).json({ error: 'Has bloqueado a este usuario. Desbloquéalo primero para escribirle.' });
        return;
      }
      if (blockStatus.blockedByB) {
        res.status(403).json({ error: 'No es posible iniciar un chat directo con este usuario.' });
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
          .onConflictDoUpdate({
            target: [chatMembers.roomId, chatMembers.uid],
            set: { archivedAt: '', leftAt: '' },
          }),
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

  // Crear grupo personalizado
  app.post('/api/chat/groups', requireAuth, requirePermission('chat.usar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const name = sanitizeMessageBody(req.body?.name).slice(0, 80);
      const description = sanitizeMessageBody(req.body?.description).slice(0, 300);
      const photoUrlRaw = typeof req.body?.photoUrl === 'string' ? req.body.photoUrl.trim() : '';
      const photoUrl =
        photoUrlRaw.startsWith('https://') || photoUrlRaw.startsWith('/')
          ? photoUrlRaw.slice(0, 500)
          : '';
      const rawDisappearing = Number(req.body?.disappearingSec || 0);
      const disappearingSec = ALLOWED_DISAPPEARING_SEC.has(rawDisappearing) ? rawDisappearing : 0;

      const rawCategory = String(req.body?.groupCategory || 'trabajo').trim() as ChatGroupCategory;
      const groupCategory: ChatGroupCategory = ALLOWED_GROUP_CATEGORIES.has(rawCategory)
        ? rawCategory
        : 'trabajo';
      const onlyAdminsSend = Boolean(req.body?.onlyAdminsSend);
      const onlyAdminsEditInfo =
        req.body?.onlyAdminsEditInfo === undefined ? true : Boolean(req.body.onlyAdminsEditInfo);
      const requireApproval = Boolean(req.body?.requireApproval);

      if (!name || name.length < 2) {
        res.status(400).json({ error: 'Escribe un nombre de al menos 2 caracteres para el grupo.' });
        return;
      }

      const rawMembers = Array.isArray(req.body?.memberUids) ? req.body.memberUids : [];
      const candidateUids: string[] = Array.from(
        new Set<string>(
          rawMembers
            .map((u: unknown) => String(u || '').trim())
            .filter((u: string) => Boolean(u) && u !== me.uid)
        )
      ).slice(0, 80);

      const activeUsers =
        candidateUids.length > 0
          ? await db
              .select({ uid: users.uid })
              .from(users)
              .where(and(inArray(users.uid, candidateUids), eq(users.active, true)))
          : [];
      const validMemberUids = activeUsers.map((u) => u.uid);

      const roomId = newId('chat_grp');
      const inviteCode = generateInviteCode();
      const nowIso = new Date().toISOString();

      await db.insert(chatRooms).values({
        id: roomId,
        type: 'group',
        name,
        description,
        photoUrl,
        inviteCode,
        inviteRevoked: false,
        groupCategory,
        onlyAdminsSend,
        onlyAdminsEditInfo,
        requireApproval,
        deletedAt: '',
        createdByUid: me.uid,
        disappearingSec,
        commissionId: '',
        directKey: null,
        lastMessageAt: nowIso,
        lastMessagePreview: `${me.fullName} creó el grupo "${name}"`.slice(0, 110),
        lastMessageSenderName: '',
      });

      const memberInserts = [
        { roomId, uid: me.uid, role: 'owner' },
        ...validMemberUids.map((uid) => ({ roomId, uid, role: 'member' })),
      ];
      await db.insert(chatMembers).values(memberInserts).onConflictDoNothing();

      await createSystemMessage(roomId, me.uid, `${me.fullName} creó el grupo «${name}»`, {
        event: 'group_created',
        actorUid: me.uid,
        actorName: me.fullName,
        detail: name,
      });

      await logServerAudit(me, `Creó grupo de chat "${name}"`, 'Chat Interno', `Sala ${roomId}`);

      const { rooms } = await buildRoomsForUser(me.uid, me.accessTier);
      const hydrated = rooms.find((r) => r.id === roomId) || null;
      res.json({ ok: true, room: hydrated });
    } catch (error) {
      console.error('POST /api/chat/groups error:', error);
      res.status(500).json({ error: 'No fue posible crear el grupo de chat.' });
    }
  });

  // Editar nombre, descripción, foto o mensajes temporales de una sala
  app.patch('/api/chat/rooms/:id', requireAuth, requirePermission('chat.usar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const roomId = String(req.params.id || '').trim();
      const member = await getMemberOrNull(roomId, me.uid);
      if (!member || member.leftAt) {
        res.status(403).json({ error: 'No perteneces a esta conversación.' });
        return;
      }

      const [roomRow] = await db.select().from(chatRooms).where(eq(chatRooms.id, roomId)).limit(1);
      if (!roomRow || roomRow.deletedAt) {
        res.status(404).json({ error: 'Sala no encontrada.' });
        return;
      }

      const isAdmin = isRoomAdminOrOwner(member, roomRow, me.uid) || userHasPermission(me, 'chat.moderar');
      const canEditGroupSettings = roomRow.type === 'group' && isAdmin;
      const canEditGroupInfo =
        roomRow.type === 'group' && (isAdmin || roomRow.onlyAdminsEditInfo === false);
      const canEditDisappearing =
        canEditGroupSettings ||
        roomRow.type === 'direct' ||
        ((roomRow.type === 'general' || roomRow.type === 'commission' || roomRow.type === 'board') &&
          isAdmin);

      const patch: Partial<typeof chatRooms.$inferInsert> = {};
      const systemChanges: string[] = [];

      if (typeof req.body?.name === 'string') {
        if (!canEditGroupInfo) {
          res.status(403).json({ error: 'Solo administradores del grupo pueden cambiar el nombre.' });
          return;
        }
        const nextName = sanitizeMessageBody(req.body.name).slice(0, 80);
        if (nextName.length < 2) {
          res.status(400).json({ error: 'El nombre del grupo debe tener al menos 2 caracteres.' });
          return;
        }
        if (nextName !== roomRow.name) {
          patch.name = nextName;
          systemChanges.push(`cambió el nombre a «${nextName}»`);
        }
      }

      if (typeof req.body?.description === 'string') {
        if (!canEditGroupInfo) {
          res.status(403).json({ error: 'Solo administradores del grupo pueden editar la descripción.' });
          return;
        }
        const nextDesc = sanitizeMessageBody(req.body.description).slice(0, 300);
        if (nextDesc !== roomRow.description) {
          patch.description = nextDesc;
          systemChanges.push('actualizó la descripción del grupo');
        }
      }

      if (typeof req.body?.photoUrl === 'string') {
        if (!canEditGroupInfo) {
          res.status(403).json({ error: 'Solo administradores del grupo pueden cambiar la foto.' });
          return;
        }
        const rawPhoto = req.body.photoUrl.trim();
        const nextPhoto =
          !rawPhoto || rawPhoto.startsWith('https://') || rawPhoto.startsWith('/')
            ? rawPhoto.slice(0, 500)
            : roomRow.photoUrl;
        if (nextPhoto !== roomRow.photoUrl) {
          patch.photoUrl = nextPhoto;
          systemChanges.push('actualizó la imagen del grupo');
        }
      }

      if (typeof req.body?.groupCategory === 'string') {
        if (!canEditGroupSettings) {
          res.status(403).json({ error: 'Solo administradores pueden cambiar la categoría del grupo.' });
          return;
        }
        const cat = req.body.groupCategory.trim() as ChatGroupCategory;
        if (ALLOWED_GROUP_CATEGORIES.has(cat) && cat !== roomRow.groupCategory) {
          patch.groupCategory = cat;
        }
      }

      if (typeof req.body?.onlyAdminsSend === 'boolean') {
        if (!canEditGroupSettings) {
          res.status(403).json({ error: 'Solo administradores pueden cambiar quién envía mensajes.' });
          return;
        }
        if (req.body.onlyAdminsSend !== roomRow.onlyAdminsSend) {
          patch.onlyAdminsSend = req.body.onlyAdminsSend;
          systemChanges.push(
            req.body.onlyAdminsSend
              ? 'configuró el grupo para que solo administradores envíen mensajes'
              : 'permitió que todos los integrantes envíen mensajes'
          );
        }
      }

      if (typeof req.body?.onlyAdminsEditInfo === 'boolean') {
        if (!canEditGroupSettings) {
          res.status(403).json({ error: 'Solo administradores pueden cambiar este ajuste.' });
          return;
        }
        patch.onlyAdminsEditInfo = req.body.onlyAdminsEditInfo;
      }

      if (typeof req.body?.requireApproval === 'boolean') {
        if (!canEditGroupSettings) {
          res.status(403).json({ error: 'Solo administradores pueden cambiar la aprobación de ingreso.' });
          return;
        }
        if (req.body.requireApproval !== roomRow.requireApproval) {
          patch.requireApproval = req.body.requireApproval;
          systemChanges.push(
            req.body.requireApproval
              ? 'activó la aprobación de ingreso por enlace'
              : 'permitió el ingreso directo mediante código'
          );
        }
      }

      if (req.body?.disappearingSec !== undefined) {
        if (!canEditDisappearing) {
          res.status(403).json({ error: 'No tienes permiso para cambiar mensajes temporales aquí.' });
          return;
        }
        const nextSec = Number(req.body.disappearingSec);
        if (!ALLOWED_DISAPPEARING_SEC.has(nextSec)) {
          res.status(400).json({ error: 'Duración de mensajes temporales no válida.' });
          return;
        }
        if (nextSec !== roomRow.disappearingSec) {
          patch.disappearingSec = nextSec;
          const label =
            nextSec === 0
              ? 'desactivó los mensajes temporales'
              : nextSec === 86400
              ? 'activó mensajes temporales (24 horas)'
              : nextSec === 604800
              ? 'activó mensajes temporales (7 días)'
              : 'activó mensajes temporales (30 días)';
          systemChanges.push(label);
        }
      }

      if (Object.keys(patch).length > 0) {
        await db.update(chatRooms).set(patch).where(eq(chatRooms.id, roomId));
        if (systemChanges.length > 0) {
          await createSystemMessage(roomId, me.uid, `${me.fullName} ${systemChanges.join(' y ')}`, {
            event: 'room_updated',
            actorUid: me.uid,
            actorName: me.fullName,
            detail: systemChanges.join(', '),
          });
        }
      }

      const { rooms } = await buildRoomsForUser(me.uid, me.accessTier);
      res.json({ ok: true, room: rooms.find((r) => r.id === roomId) || null });
    } catch (error) {
      console.error('PATCH /api/chat/rooms/:id error:', error);
      res.status(500).json({ error: 'No fue posible actualizar la sala.' });
    }
  });

  // Agregar miembros a grupo personalizado
  app.post('/api/chat/rooms/:id/members', requireAuth, requirePermission('chat.usar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const roomId = String(req.params.id || '').trim();
      const member = await getMemberOrNull(roomId, me.uid);
      if (!member || member.leftAt) {
        res.status(403).json({ error: 'No perteneces a esta conversación.' });
        return;
      }
      const [roomRow] = await db.select().from(chatRooms).where(eq(chatRooms.id, roomId)).limit(1);
      if (!roomRow || roomRow.type !== 'group') {
        res.status(400).json({ error: 'Solo los grupos personalizados admiten gestión manual de miembros.' });
        return;
      }
      if (!isRoomAdminOrOwner(member, roomRow, me.uid) && !userHasPermission(me, 'chat.moderar')) {
        res.status(403).json({ error: 'Solo administradores del grupo pueden agregar integrantes.' });
        return;
      }

      const rawUids = Array.isArray(req.body?.memberUids)
        ? req.body.memberUids
        : req.body?.targetUid
        ? [req.body.targetUid]
        : [];
      const uids: string[] = Array.from(
        new Set<string>(rawUids.map((u: unknown) => String(u || '').trim()).filter(Boolean))
      ).slice(0, 50);
      if (uids.length === 0) {
        res.status(400).json({ error: 'Selecciona al menos un consejero para agregar.' });
        return;
      }

      const dir = await loadUsersDirectoryMap();
      const addedNames: string[] = [];
      for (const targetUid of uids) {
        const u = dir.userMap.get(targetUid);
        if (!u || !u.active) continue;
        await db
          .insert(chatMembers)
          .values({ roomId, uid: targetUid, role: 'member', leftAt: '' })
          .onConflictDoUpdate({
            target: [chatMembers.roomId, chatMembers.uid],
            set: { leftAt: '' },
          });
        addedNames.push(u.fullName);
      }

      if (addedNames.length > 0) {
        await createSystemMessage(
          roomId,
          me.uid,
          `${me.fullName} agregó a ${addedNames.join(', ')}`,
          {
            event: 'member_added',
            actorUid: me.uid,
            actorName: me.fullName,
            detail: addedNames.join(', '),
          }
        );
      }

      res.json({ ok: true, addedCount: addedNames.length });
    } catch (error) {
      console.error('POST /api/chat/rooms/:id/members error:', error);
      res.status(500).json({ error: 'No fue posible agregar integrantes al grupo.' });
    }
  });

  // Promover/degradar admin en grupo personalizado
  app.patch(
    '/api/chat/rooms/:id/members/:targetUid',
    requireAuth,
    requirePermission('chat.usar'),
    async (req: AuthedRequest, res) => {
      try {
        const me = req.authUser!;
        const roomId = String(req.params.id || '').trim();
        const targetUid = String(req.params.targetUid || '').trim();
        const nextRole = req.body?.role === 'admin' ? 'admin' : 'member';

        const member = await getMemberOrNull(roomId, me.uid);
        if (!member || member.leftAt) {
          res.status(403).json({ error: 'No perteneces a esta conversación.' });
          return;
        }
        const [roomRow] = await db.select().from(chatRooms).where(eq(chatRooms.id, roomId)).limit(1);
        if (!roomRow || roomRow.type !== 'group' || roomRow.deletedAt) {
          res.status(400).json({ error: 'Solo los grupos personalizados tienen roles administrables.' });
          return;
        }
        if (!isRoomAdminOrOwner(member, roomRow, me.uid) && !userHasPermission(me, 'chat.moderar')) {
          res.status(403).json({ error: 'Solo administradores del grupo pueden cambiar roles.' });
          return;
        }
        const targetMem = await getMemberOrNull(roomId, targetUid);
        if (!targetMem || targetMem.leftAt) {
          res.status(404).json({ error: 'El integrante no pertenece al grupo.' });
          return;
        }
        if (roomRow.createdByUid === targetUid || targetMem.role === 'owner') {
          res.status(400).json({
            error: 'El propietario del grupo no puede ser degradado directamente. Transfiere la propiedad primero.',
          });
          return;
        }

        await db
          .update(chatMembers)
          .set({ role: nextRole })
          .where(and(eq(chatMembers.roomId, roomId), eq(chatMembers.uid, targetUid)));

        const dir = await loadUsersDirectoryMap();
        const targetName = dir.userMap.get(targetUid)?.fullName || 'Integrante';
        await createSystemMessage(
          roomId,
          me.uid,
          nextRole === 'admin'
            ? `${me.fullName} nombró administrador a ${targetName}`
            : `${me.fullName} retiró permisos de administrador a ${targetName}`,
          {
            event: nextRole === 'admin' ? 'member_promoted' : 'member_demoted',
            actorUid: me.uid,
            actorName: me.fullName,
            targetUid,
            targetName,
          }
        );

        res.json({ ok: true, role: nextRole });
      } catch (error) {
        console.error('PATCH /api/chat/rooms/:id/members/:targetUid error:', error);
        res.status(500).json({ error: 'No fue posible actualizar el rol del integrante.' });
      }
    }
  );

  // Expulsar miembro de grupo personalizado
  app.delete(
    '/api/chat/rooms/:id/members/:targetUid',
    requireAuth,
    requirePermission('chat.usar'),
    async (req: AuthedRequest, res) => {
      try {
        const me = req.authUser!;
        const roomId = String(req.params.id || '').trim();
        const targetUid = String(req.params.targetUid || '').trim();
        const member = await getMemberOrNull(roomId, me.uid);
        if (!member || member.leftAt) {
          res.status(403).json({ error: 'No perteneces a esta conversación.' });
          return;
        }
        const [roomRow] = await db.select().from(chatRooms).where(eq(chatRooms.id, roomId)).limit(1);
        if (!roomRow || roomRow.type !== 'group' || roomRow.deletedAt) {
          res.status(400).json({ error: 'No se pueden retirar integrantes de salas institucionales fijas.' });
          return;
        }
        if (!isRoomAdminOrOwner(member, roomRow, me.uid) && !userHasPermission(me, 'chat.moderar')) {
          res.status(403).json({ error: 'Solo administradores del grupo pueden retirar integrantes.' });
          return;
        }
        const targetMem = await getMemberOrNull(roomId, targetUid);
        if (targetMem && (roomRow.createdByUid === targetUid || targetMem.role === 'owner')) {
          res.status(400).json({ error: 'No puedes retirar al propietario del grupo.' });
          return;
        }

        const nowIso = new Date().toISOString();
        await db
          .update(chatMembers)
          .set({ leftAt: nowIso, role: 'member' })
          .where(and(eq(chatMembers.roomId, roomId), eq(chatMembers.uid, targetUid)));

        const dir = await loadUsersDirectoryMap();
        const targetName = dir.userMap.get(targetUid)?.fullName || 'Integrante';
        await createSystemMessage(roomId, me.uid, `${me.fullName} retiró a ${targetName} del grupo`, {
          event: 'member_removed',
          actorUid: me.uid,
          actorName: me.fullName,
          targetUid,
          targetName,
        });

        res.json({ ok: true });
      } catch (error) {
        console.error('DELETE /api/chat/rooms/:id/members/:targetUid error:', error);
        res.status(500).json({ error: 'No fue posible retirar al integrante.' });
      }
    }
  );

  // Salir de grupo personalizado
  app.post('/api/chat/rooms/:id/leave', requireAuth, requirePermission('chat.usar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const roomId = String(req.params.id || '').trim();
      const member = await getMemberOrNull(roomId, me.uid);
      if (!member) {
        res.json({ ok: true });
        return;
      }
      const [roomRow] = await db.select().from(chatRooms).where(eq(chatRooms.id, roomId)).limit(1);
      if (!roomRow || roomRow.type !== 'group' || roomRow.deletedAt) {
        res.status(400).json({ error: 'No es posible abandonar salas institucionales obligatorias del CMJ.' });
        return;
      }

      const nowIso = new Date().toISOString();
      const allMembers = await db.select().from(chatMembers).where(eq(chatMembers.roomId, roomId));
      const remainingActive = allMembers.filter((m) => m.uid !== me.uid && !m.leftAt);
      const isCurrentOwner = roomRow.createdByUid === me.uid || member.role === 'owner';

      if (isCurrentOwner && remainingActive.length > 0) {
        const nextOwner = remainingActive.find((m) => m.role === 'admin') || remainingActive[0];
        await Promise.all([
          db
            .update(chatMembers)
            .set({ role: 'owner' })
            .where(and(eq(chatMembers.roomId, roomId), eq(chatMembers.uid, nextOwner.uid))),
          db
            .update(chatRooms)
            .set({ createdByUid: nextOwner.uid })
            .where(eq(chatRooms.id, roomId)),
        ]);
      } else {
        const hasOtherAdmin = remainingActive.some((m) => m.role === 'admin' || m.role === 'owner');
        if (!hasOtherAdmin && remainingActive.length > 0) {
          await db
            .update(chatMembers)
            .set({ role: 'admin' })
            .where(and(eq(chatMembers.roomId, roomId), eq(chatMembers.uid, remainingActive[0].uid)));
        }
      }

      await db
        .update(chatMembers)
        .set({ leftAt: nowIso, role: 'member' })
        .where(and(eq(chatMembers.roomId, roomId), eq(chatMembers.uid, me.uid)));

      await createSystemMessage(roomId, me.uid, `${me.fullName} salió del grupo`, {
        event: 'member_left',
        actorUid: me.uid,
        actorName: me.fullName,
      });

      const unreadTotal = await getUserChatUnreadTotal(me.uid);
      res.json({ ok: true, leftAt: nowIso, unreadTotal });
    } catch (error) {
      console.error('POST /api/chat/rooms/:id/leave error:', error);
      res.status(500).json({ error: 'No fue posible salir del grupo.' });
    }
  });

  // Regenerar enlace de invitación de grupo
  app.post('/api/chat/rooms/:id/invite-code', requireAuth, requirePermission('chat.usar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const roomId = String(req.params.id || '').trim();
      const member = await getMemberOrNull(roomId, me.uid);
      if (!member || member.leftAt) {
        res.status(403).json({ error: 'No perteneces a esta conversación.' });
        return;
      }
      const [roomRow] = await db.select().from(chatRooms).where(eq(chatRooms.id, roomId)).limit(1);
      if (!roomRow || roomRow.type !== 'group' || roomRow.deletedAt) {
        res.status(400).json({ error: 'Solo los grupos personalizados tienen código de invitación.' });
        return;
      }
      if (!isRoomAdminOrOwner(member, roomRow, me.uid) && !userHasPermission(me, 'chat.moderar')) {
        res.status(403).json({ error: 'Solo administradores del grupo pueden regenerar el código.' });
        return;
      }
      const nextCode = generateInviteCode();
      await db
        .update(chatRooms)
        .set({ inviteCode: nextCode, inviteRevoked: false })
        .where(eq(chatRooms.id, roomId));
      res.json({ ok: true, inviteCode: nextCode, inviteRevoked: false });
    } catch (error) {
      console.error('POST /api/chat/rooms/:id/invite-code error:', error);
      res.status(500).json({ error: 'No fue posible regenerar el código.' });
    }
  });

  // Revocar o reactivar invitación de grupo
  app.post('/api/chat/rooms/:id/invite-revoke', requireAuth, requirePermission('chat.usar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const roomId = String(req.params.id || '').trim();
      const member = await getMemberOrNull(roomId, me.uid);
      if (!member || member.leftAt) {
        res.status(403).json({ error: 'No perteneces a esta conversación.' });
        return;
      }
      const [roomRow] = await db.select().from(chatRooms).where(eq(chatRooms.id, roomId)).limit(1);
      if (!roomRow || roomRow.type !== 'group' || roomRow.deletedAt) {
        res.status(400).json({ error: 'Solo aplica para grupos personalizados.' });
        return;
      }
      if (!isRoomAdminOrOwner(member, roomRow, me.uid) && !userHasPermission(me, 'chat.moderar')) {
        res.status(403).json({ error: 'Solo administradores pueden revocar el código.' });
        return;
      }
      const revoked = req.body?.revoked === undefined ? !roomRow.inviteRevoked : Boolean(req.body.revoked);
      const nextCode = roomRow.inviteCode || (!revoked ? generateInviteCode() : '');
      await db
        .update(chatRooms)
        .set({ inviteRevoked: revoked, inviteCode: nextCode })
        .where(eq(chatRooms.id, roomId));
      res.json({ ok: true, inviteRevoked: revoked, inviteCode: revoked ? undefined : nextCode });
    } catch (error) {
      console.error('POST /api/chat/rooms/:id/invite-revoke error:', error);
      res.status(500).json({ error: 'No fue posible actualizar el estado del enlace.' });
    }
  });

  // Unirse a grupo por código de invitación (con soporte de aprobación si requireApproval está activo)
  app.post('/api/chat/join/:code', requireAuth, requirePermission('chat.usar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const code = String(req.params.code || '').trim().toUpperCase();
      if (!code || code.length < 4) {
        res.status(400).json({ error: 'Código de invitación inválido.' });
        return;
      }

      const [roomRow] = await db
        .select()
        .from(chatRooms)
        .where(and(eq(chatRooms.type, 'group'), eq(chatRooms.inviteCode, code)))
        .limit(1);
      if (!roomRow || roomRow.deletedAt || roomRow.inviteRevoked) {
        res.status(404).json({ error: 'El código de invitación no existe o fue revocado.' });
        return;
      }

      const existing = await getMemberOrNull(roomRow.id, me.uid);
      const alreadyActive = Boolean(existing && !existing.leftAt);

      if (roomRow.requireApproval && !alreadyActive) {
        const [pending] = await db
          .select()
          .from(chatJoinRequests)
          .where(
            and(
              eq(chatJoinRequests.roomId, roomRow.id),
              eq(chatJoinRequests.uid, me.uid),
              eq(chatJoinRequests.status, 'pendiente')
            )
          )
          .limit(1);

        if (!pending) {
          await db.insert(chatJoinRequests).values({
            id: newId('cjreq'),
            roomId: roomRow.id,
            uid: me.uid,
            message: sanitizeMessageBody(req.body?.message).slice(0, 240),
            status: 'pendiente',
          });

          const allMembers = await db
            .select()
            .from(chatMembers)
            .where(eq(chatMembers.roomId, roomRow.id));
          for (const adm of allMembers) {
            if (!adm.leftAt && (adm.role === 'owner' || adm.role === 'admin' || roomRow.createdByUid === adm.uid)) {
              await createPortalNotification({
                userUid: adm.uid,
                type: 'chat_solicitud',
                title: `Solicitud de ingreso a ${roomRow.name}`,
                message: `${me.fullName} solicitó unirse al grupo mediante código.`,
                linkModule: 'chat',
                relatedId: roomRow.id,
              });
            }
          }
        }

        res.json({
          ok: true,
          pendingApproval: true,
          roomName: roomRow.name,
        });
        return;
      }

      await db
        .insert(chatMembers)
        .values({ roomId: roomRow.id, uid: me.uid, role: 'member', leftAt: '', archivedAt: '' })
        .onConflictDoUpdate({
          target: [chatMembers.roomId, chatMembers.uid],
          set: { leftAt: '', archivedAt: '' },
        });

      if (!alreadyActive) {
        await createSystemMessage(roomRow.id, me.uid, `${me.fullName} se unió con código de invitación`, {
          event: 'member_joined_invite',
          actorUid: me.uid,
          actorName: me.fullName,
        });
      }

      const { rooms } = await buildRoomsForUser(me.uid, me.accessTier);
      res.json({ ok: true, pendingApproval: false, room: rooms.find((r) => r.id === roomRow.id) || null });
    } catch (error) {
      console.error('POST /api/chat/join/:code error:', error);
      res.status(500).json({ error: 'No fue posible unirse al grupo.' });
    }
  });

  // Listar solicitudes pendientes de ingreso a un grupo
  app.get('/api/chat/rooms/:id/join-requests', requireAuth, requirePermission('chat.usar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const roomId = String(req.params.id || '').trim();
      const member = await getMemberOrNull(roomId, me.uid);
      const [roomRow] = await db.select().from(chatRooms).where(eq(chatRooms.id, roomId)).limit(1);
      if (!member || member.leftAt || !roomRow || roomRow.deletedAt) {
        res.status(404).json({ error: 'Grupo no encontrado.' });
        return;
      }
      if (!isRoomAdminOrOwner(member, roomRow, me.uid) && !userHasPermission(me, 'chat.moderar')) {
        res.status(403).json({ error: 'Solo administradores pueden ver solicitudes de ingreso.' });
        return;
      }

      const [reqRows, dir] = await Promise.all([
        db
          .select()
          .from(chatJoinRequests)
          .where(and(eq(chatJoinRequests.roomId, roomId), eq(chatJoinRequests.status, 'pendiente')))
          .orderBy(desc(chatJoinRequests.createdAt)),
        loadUsersDirectoryMap(),
      ]);

      const requests: ChatJoinRequest[] = reqRows.map((r) => {
        const u = dir.userMap.get(r.uid);
        return {
          id: r.id,
          roomId: r.roomId,
          uid: r.uid,
          fullName: u?.fullName || 'Consejero CMJ',
          roleLabel: u?.roleLabel || 'Consejero',
          commissionName: u?.commissionName || 'Sin comisión',
          photoUrl: u?.thumbUrl || u?.photoUrl,
          message: r.message || undefined,
          status: 'pendiente',
          createdAt: new Date(r.createdAt).toISOString(),
        };
      });

      res.json({ requests });
    } catch (error) {
      console.error('GET /api/chat/rooms/:id/join-requests error:', error);
      res.status(500).json({ error: 'Error al consultar solicitudes de ingreso.' });
    }
  });

  // Aprobar o rechazar solicitud de ingreso
  app.patch('/api/chat/join-requests/:reqId', requireAuth, requirePermission('chat.usar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const reqId = String(req.params.reqId || '').trim();
      const action = req.body?.action === 'approve' ? 'approve' : 'reject';

      const [reqRow] = await db
        .select()
        .from(chatJoinRequests)
        .where(eq(chatJoinRequests.id, reqId))
        .limit(1);
      if (!reqRow || reqRow.status !== 'pendiente') {
        res.status(404).json({ error: 'Solicitud no encontrada o ya atendida.' });
        return;
      }

      const [roomRow] = await db.select().from(chatRooms).where(eq(chatRooms.id, reqRow.roomId)).limit(1);
      const member = await getMemberOrNull(reqRow.roomId, me.uid);
      if (!roomRow || roomRow.deletedAt || !member || member.leftAt) {
        res.status(403).json({ error: 'No tienes acceso a este grupo.' });
        return;
      }
      if (!isRoomAdminOrOwner(member, roomRow, me.uid) && !userHasPermission(me, 'chat.moderar')) {
        res.status(403).json({ error: 'Solo administradores pueden resolver solicitudes.' });
        return;
      }

      const nowIso = new Date().toISOString();
      const nextStatus = action === 'approve' ? 'aprobada' : 'rechazada';
      await db
        .update(chatJoinRequests)
        .set({ status: nextStatus, reviewedByUid: me.uid, reviewedAt: nowIso })
        .where(eq(chatJoinRequests.id, reqId));

      const dir = await loadUsersDirectoryMap();
      const applicantName = dir.userMap.get(reqRow.uid)?.fullName || 'Consejero';

      if (action === 'approve') {
        await db
          .insert(chatMembers)
          .values({ roomId: roomRow.id, uid: reqRow.uid, role: 'member', leftAt: '', archivedAt: '' })
          .onConflictDoUpdate({
            target: [chatMembers.roomId, chatMembers.uid],
            set: { leftAt: '', archivedAt: '' },
          });

        await createSystemMessage(
          roomRow.id,
          me.uid,
          `${me.fullName} aprobó el ingreso de ${applicantName}`,
          {
            event: 'member_approved',
            actorUid: me.uid,
            actorName: me.fullName,
            targetUid: reqRow.uid,
            targetName: applicantName,
          }
        );

        await createPortalNotification({
          userUid: reqRow.uid,
          type: 'chat_solicitud',
          title: `Solicitud aprobada en ${roomRow.name}`,
          message: `Ya haces parte del grupo "${roomRow.name}".`,
          linkModule: 'chat',
          relatedId: roomRow.id,
        });
      }

      res.json({ ok: true, status: nextStatus });
    } catch (error) {
      console.error('PATCH /api/chat/join-requests/:reqId error:', error);
      res.status(500).json({ error: 'No fue posible procesar la solicitud.' });
    }
  });

  // Transferir propiedad del grupo
  app.post('/api/chat/rooms/:id/transfer-owner', requireAuth, requirePermission('chat.usar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const roomId = String(req.params.id || '').trim();
      const targetUid = String(req.body?.targetUid || '').trim();
      const [roomRow] = await db.select().from(chatRooms).where(eq(chatRooms.id, roomId)).limit(1);
      const member = await getMemberOrNull(roomId, me.uid);
      if (!roomRow || roomRow.type !== 'group' || roomRow.deletedAt || !member || member.leftAt) {
        res.status(404).json({ error: 'Grupo no encontrado.' });
        return;
      }
      const isOwner = roomRow.createdByUid === me.uid || member.role === 'owner' || userHasPermission(me, 'chat.moderar');
      if (!isOwner) {
        res.status(403).json({ error: 'Solo el propietario del grupo puede transferir la propiedad.' });
        return;
      }
      if (!targetUid || targetUid === me.uid) {
        res.status(400).json({ error: 'Selecciona otro integrante activo del grupo.' });
        return;
      }
      const targetMem = await getMemberOrNull(roomId, targetUid);
      if (!targetMem || targetMem.leftAt) {
        res.status(400).json({ error: 'El nuevo propietario debe ser miembro activo del grupo.' });
        return;
      }

      await Promise.all([
        db.update(chatRooms).set({ createdByUid: targetUid }).where(eq(chatRooms.id, roomId)),
        db
          .update(chatMembers)
          .set({ role: 'admin' })
          .where(and(eq(chatMembers.roomId, roomId), eq(chatMembers.uid, roomRow.createdByUid))),
        db
          .update(chatMembers)
          .set({ role: 'owner' })
          .where(and(eq(chatMembers.roomId, roomId), eq(chatMembers.uid, targetUid))),
      ]);

      const dir = await loadUsersDirectoryMap();
      const targetName = dir.userMap.get(targetUid)?.fullName || 'Consejero';
      await createSystemMessage(
        roomId,
        me.uid,
        `${me.fullName} transfirió la propiedad del grupo a ${targetName}`,
        {
          event: 'owner_transferred',
          actorUid: me.uid,
          actorName: me.fullName,
          targetUid,
          targetName,
        }
      );

      res.json({ ok: true, newOwnerUid: targetUid });
    } catch (error) {
      console.error('POST /api/chat/rooms/:id/transfer-owner error:', error);
      res.status(500).json({ error: 'No fue posible transferir la propiedad del grupo.' });
    }
  });

  // Eliminar grupo personalizado (solo propietario o moderador CMJ)
  app.delete('/api/chat/rooms/:id', requireAuth, requirePermission('chat.usar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const roomId = String(req.params.id || '').trim();
      const [roomRow] = await db.select().from(chatRooms).where(eq(chatRooms.id, roomId)).limit(1);
      if (!roomRow || roomRow.deletedAt) {
        res.status(404).json({ error: 'Sala no encontrada.' });
        return;
      }
      if (roomRow.type !== 'group') {
        res.status(400).json({ error: 'Solo se pueden eliminar grupos creados por los consejeros.' });
        return;
      }
      const member = await getMemberOrNull(roomId, me.uid);
      const isOwner = Boolean(member && !member.leftAt && (roomRow.createdByUid === me.uid || member.role === 'owner'));
      if (!isOwner && !userHasPermission(me, 'chat.moderar')) {
        res.status(403).json({ error: 'Solo el propietario o un moderador CMJ puede eliminar este grupo.' });
        return;
      }

      const nowIso = new Date().toISOString();
      await Promise.all([
        db
          .update(chatRooms)
          .set({ deletedAt: nowIso, inviteRevoked: true, inviteCode: '' })
          .where(eq(chatRooms.id, roomId)),
        db.delete(chatPins).where(eq(chatPins.roomId, roomId)),
        db.delete(chatStarredMessages).where(eq(chatStarredMessages.roomId, roomId)),
        db.delete(chatJoinRequests).where(eq(chatJoinRequests.roomId, roomId)),
      ]);

      await logServerAudit(me, `Eliminó grupo de chat "${roomRow.name}"`, 'Chat Interno', `Sala ${roomId}`);
      const unreadTotal = await getUserChatUnreadTotal(me.uid);
      res.json({ ok: true, unreadTotal });
    } catch (error) {
      console.error('DELETE /api/chat/rooms/:id error:', error);
      res.status(500).json({ error: 'No fue posible eliminar el grupo.' });
    }
  });

  app.get('/api/chat/rooms/:id/members', requireAuth, requirePermission('chat.usar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const roomId = String(req.params.id);
      const member = await getMemberOrNull(roomId, me.uid);
      if (!member) {
        res.status(403).json({ error: 'No perteneces a esta conversación.' });
        return;
      }

      const [[roomRow], memberRows, dir] = await Promise.all([
        db.select().from(chatRooms).where(eq(chatRooms.id, roomId)).limit(1),
        db.select().from(chatMembers).where(eq(chatMembers.roomId, roomId)),
        loadUsersDirectoryMap(),
      ]);

      const members: ChatRoomMemberSummary[] = [];
      for (const m of memberRows) {
        if (m.leftAt) continue;
        const u = dir.userMap.get(m.uid);
        if (!u || !u.active) continue;
        const roomRole: 'owner' | 'admin' | 'member' =
          roomRow?.type === 'group' && (roomRow.createdByUid === m.uid || m.role === 'owner')
            ? 'owner'
            : m.role === 'admin'
            ? 'admin'
            : 'member';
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
          roomRole,
          online: u.online,
          lastSeenAt: u.lastSeenAt,
          lastReadAt: m.lastReadAt,
        });
      }

      const roleWeight = { owner: 0, admin: 1, member: 2 };
      members.sort((a, b) => {
        const wDiff = roleWeight[a.roomRole] - roleWeight[b.roomRole];
        if (wDiff !== 0) return wDiff;
        if (a.online !== b.online) return a.online ? -1 : 1;
        return a.fullName.localeCompare(b.fullName, 'es');
      });

      res.json({ members });
    } catch (error) {
      console.error('GET /api/chat/rooms/:id/members error:', error);
      res.status(500).json({ error: 'Error al consultar integrantes de la sala.' });
    }
  });

  app.post('/api/chat/rooms/:id/pins', requireAuth, requirePermission('chat.usar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const roomId = String(req.params.id);
      const messageId = String(req.body?.messageId || '').trim();
      const member = await getMemberOrNull(roomId, me.uid);
      if (!member || member.leftAt) {
        res.status(403).json({ error: 'No perteneces a esta conversación.' });
        return;
      }
      const [roomRow] = await db.select().from(chatRooms).where(eq(chatRooms.id, roomId)).limit(1);
      if (!isRoomAdminOrOwner(member, roomRow || {}, me.uid) && !userHasPermission(me, 'chat.moderar')) {
        sendPermissionDenied(res, 'chat.moderar', undefined, 'Solo coordinadores o Mesa Directiva pueden fijar mensajes.');
        return;
      }
      const [msg] = await db
        .select()
        .from(chatMessages)
        .where(and(eq(chatMessages.id, messageId), eq(chatMessages.roomId, roomId)))
        .limit(1);
      if (!msg || msg.deletedAt || msg.isSystem) {
        res.status(404).json({ error: 'Mensaje no disponible para fijar.' });
        return;
      }
      if (msg.viewOnce) {
        res.status(400).json({ error: 'No se pueden fijar mensajes de una sola vista.' });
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
      if (!member || member.leftAt) {
        res.status(403).json({ error: 'No perteneces a esta conversación.' });
        return;
      }
      const [roomRow] = await db.select().from(chatRooms).where(eq(chatRooms.id, roomId)).limit(1);
      if (!isRoomAdminOrOwner(member, roomRow || {}, me.uid) && !userHasPermission(me, 'chat.moderar')) {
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
        .set({ lastReadAt, lastReadMessageId, markedUnread: false })
        .where(and(eq(chatMembers.roomId, roomId), eq(chatMembers.uid, me.uid)));

      const unreadTotal = await getUserChatUnreadTotal(me.uid);
      res.json({ ok: true, lastReadAt, unreadTotal });
    } catch (error) {
      console.error('POST /api/chat/rooms/:id/read error:', error);
      res.status(500).json({ error: 'No fue posible actualizar lectura.' });
    }
  });

  app.post('/api/chat/rooms/:id/seen', requireAuth, requirePermission('chat.usar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const roomId = String(req.params.id);
      const member = await getMemberOrNull(roomId, me.uid);
      if (!member || member.leftAt) {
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
          .set({ lastReadAt: finalReadAt, lastReadMessageId: maxSeenId, markedUnread: false })
          .where(and(eq(chatMembers.roomId, roomId), eq(chatMembers.uid, me.uid)));
      }

      const unreadTotal = await getUserChatUnreadTotal(me.uid);
      res.json({ ok: true, unreadTotal });
    } catch (error) {
      console.error('POST /api/chat/rooms/:id/seen error:', error);
      res.status(500).json({ error: 'No fue posible registrar lectura.' });
    }
  });

  // Silenciar sala (con duración opcional 8h | 1w | forever | off)
  app.patch('/api/chat/rooms/:id/mute', requireAuth, requirePermission('chat.usar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const roomId = String(req.params.id);
      const member = await getMemberOrNull(roomId, me.uid);
      if (!member) {
        res.status(403).json({ error: 'No perteneces a esta conversación.' });
        return;
      }

      const duration = typeof req.body?.duration === 'string' ? req.body.duration : '';
      let nextMuted: boolean;
      let nextMutedUntil = '';

      if (duration === '8h') {
        nextMuted = true;
        nextMutedUntil = new Date(Date.now() + 8 * 3600 * 1000).toISOString();
      } else if (duration === '1w') {
        nextMuted = true;
        nextMutedUntil = new Date(Date.now() + 7 * 24 * 3600 * 1000).toISOString();
      } else if (duration === 'forever') {
        nextMuted = true;
        nextMutedUntil = '';
      } else if (duration === 'off') {
        nextMuted = false;
        nextMutedUntil = '';
      } else {
        nextMuted = typeof req.body?.muted === 'boolean' ? req.body.muted : !member.muted;
        nextMutedUntil = '';
      }

      await db
        .update(chatMembers)
        .set({ muted: nextMuted, mutedUntil: nextMutedUntil })
        .where(and(eq(chatMembers.roomId, roomId), eq(chatMembers.uid, me.uid)));
      const unreadTotal = await getUserChatUnreadTotal(me.uid);
      res.json({ ok: true, muted: nextMuted, mutedUntil: nextMutedUntil || undefined, unreadTotal });
    } catch (error) {
      console.error('PATCH /api/chat/rooms/:id/mute error:', error);
      res.status(500).json({ error: 'No fue posible actualizar silencio de sala.' });
    }
  });

  // Archivar / desarchivar chat para este usuario
  app.patch('/api/chat/rooms/:id/archive', requireAuth, requirePermission('chat.usar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const roomId = String(req.params.id);
      const member = await getMemberOrNull(roomId, me.uid);
      if (!member) {
        res.status(403).json({ error: 'No perteneces a esta conversación.' });
        return;
      }
      const nextArchived = typeof req.body?.archived === 'boolean' ? req.body.archived : !member.archivedAt;
      const archivedAt = nextArchived ? new Date().toISOString() : '';
      await db
        .update(chatMembers)
        .set({ archivedAt })
        .where(and(eq(chatMembers.roomId, roomId), eq(chatMembers.uid, me.uid)));
      const unreadTotal = await getUserChatUnreadTotal(me.uid);
      res.json({ ok: true, archivedAt: archivedAt || undefined, unreadTotal });
    } catch (error) {
      console.error('PATCH /api/chat/rooms/:id/archive error:', error);
      res.status(500).json({ error: 'No fue posible archivar la conversación.' });
    }
  });

  // Fijar / desfijar conversación arriba de la lista
  app.patch('/api/chat/rooms/:id/pin', requireAuth, requirePermission('chat.usar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const roomId = String(req.params.id);
      const member = await getMemberOrNull(roomId, me.uid);
      if (!member) {
        res.status(403).json({ error: 'No perteneces a esta conversación.' });
        return;
      }
      const nextPinned = typeof req.body?.pinned === 'boolean' ? req.body.pinned : !member.pinnedAt;
      const pinnedAt = nextPinned ? new Date().toISOString() : '';
      await db
        .update(chatMembers)
        .set({ pinnedAt })
        .where(and(eq(chatMembers.roomId, roomId), eq(chatMembers.uid, me.uid)));
      res.json({ ok: true, pinnedAt: pinnedAt || undefined });
    } catch (error) {
      console.error('PATCH /api/chat/rooms/:id/pin error:', error);
      res.status(500).json({ error: 'No fue posible fijar la conversación.' });
    }
  });

  // Marcar conversación como no leída manualmente
  app.post('/api/chat/rooms/:id/mark-unread', requireAuth, requirePermission('chat.usar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const roomId = String(req.params.id);
      const member = await getMemberOrNull(roomId, me.uid);
      if (!member) {
        res.status(403).json({ error: 'No perteneces a esta conversación.' });
        return;
      }
      const unread = req.body?.unread !== false;
      await db
        .update(chatMembers)
        .set({ markedUnread: unread })
        .where(and(eq(chatMembers.roomId, roomId), eq(chatMembers.uid, me.uid)));
      const unreadTotal = await getUserChatUnreadTotal(me.uid);
      res.json({ ok: true, markedUnread: unread, unreadTotal });
    } catch (error) {
      console.error('POST /api/chat/rooms/:id/mark-unread error:', error);
      res.status(500).json({ error: 'No fue posible marcar la conversación.' });
    }
  });

  // Vaciar historial local del chat para este usuario
  app.post('/api/chat/rooms/:id/clear', requireAuth, requirePermission('chat.usar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const roomId = String(req.params.id);
      const member = await getMemberOrNull(roomId, me.uid);
      if (!member) {
        res.status(403).json({ error: 'No perteneces a esta conversación.' });
        return;
      }
      const nowIso = new Date().toISOString();
      await db
        .update(chatMembers)
        .set({ clearedAt: nowIso, lastReadAt: nowIso, markedUnread: false })
        .where(and(eq(chatMembers.roomId, roomId), eq(chatMembers.uid, me.uid)));
      const unreadTotal = await getUserChatUnreadTotal(me.uid);
      res.json({ ok: true, clearedAt: nowIso, unreadTotal });
    } catch (error) {
      console.error('POST /api/chat/rooms/:id/clear error:', error);
      res.status(500).json({ error: 'No fue posible vaciar la conversación.' });
    }
  });

  app.post('/api/chat/rooms/:id/typing', requireAuth, requirePermission('chat.usar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const roomId = String(req.params.id);
      const member = await getMemberOrNull(roomId, me.uid);
      if (!member || member.leftAt) {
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

  // Búsqueda global entre todos los chats del usuario
  app.get('/api/chat/search', requireAuth, requirePermission('chat.usar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const q = String(req.query.q || '').trim().slice(0, 120);
      if (q.length < 2) {
        res.json({ hits: [] });
        return;
      }

      const memberships = await db.select().from(chatMembers).where(eq(chatMembers.uid, me.uid));
      const memberByRoom = new Map(memberships.map((m) => [m.roomId, m]));
      const roomIds = memberships.filter((m) => !m.leftAt).map((m) => m.roomId);
      if (roomIds.length === 0) {
        res.json({ hits: [] });
        return;
      }

      const [matchedRows, dir, roomBundle] = await Promise.all([
        db
          .select()
          .from(chatMessages)
          .where(
            and(
              inArray(chatMessages.roomId, roomIds),
              eq(chatMessages.deletedAt, ''),
              eq(chatMessages.viewOnce, false),
              eq(chatMessages.isSystem, false),
              ilike(chatMessages.body, `%${q}%`)
            )
          )
          .orderBy(desc(chatMessages.createdAt))
          .limit(60),
        loadUsersDirectoryMap(),
        buildRoomsForUser(me.uid, me.accessTier),
      ]);

      const nowMs = Date.now();
      const visibleRows = matchedRows.filter((row) => {
        const mem = memberByRoom.get(row.roomId);
        return mem ? isMessageVisibleToUser(row, mem, nowMs) : false;
      });

      const roomMap = new Map(roomBundle.rooms.map((r) => [r.id, r]));
      const byRoom = new Map<string, typeof visibleRows>();
      for (const r of visibleRows) {
        const arr = byRoom.get(r.roomId) || [];
        arr.push(r);
        byRoom.set(r.roomId, arr);
      }

      const hits: ChatSearchHit[] = [];
      for (const [rId, rows] of byRoom.entries()) {
        const roomMeta = roomMap.get(rId);
        if (!roomMeta) continue;
        const hydrated = await hydrateMessages(rows, rId, me.uid, dir.userMap, dir.citizenMap);
        for (const msg of hydrated) {
          hits.push({
            message: msg,
            roomId: rId,
            roomName: roomMeta.name,
            roomType: roomMeta.type,
          });
        }
      }
      hits.sort((a, b) => Date.parse(b.message.createdAt) - Date.parse(a.message.createdAt));

      res.json({ hits: hits.slice(0, 40) });
    } catch (error) {
      console.error('GET /api/chat/search error:', error);
      res.status(500).json({ error: 'No fue posible realizar la búsqueda global.' });
    }
  });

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
            eq(chatMessages.viewOnce, false),
            eq(chatMessages.isSystem, false),
            ilike(chatMessages.body, `%${q}%`)
          )
        )
        .orderBy(desc(chatMessages.createdAt))
        .limit(50);

      const nowMs = Date.now();
      const visible = rows.filter((r) => isMessageVisibleToUser(r, member, nowMs)).slice(0, 40);
      const dir = await loadUsersDirectoryMap();
      const results = await hydrateMessages(visible, roomId, me.uid, dir.userMap, dir.citizenMap);
      res.json({ results });
    } catch (error) {
      console.error('GET /api/chat/rooms/:id/search error:', error);
      res.status(500).json({ error: 'No fue posible buscar mensajes.' });
    }
  });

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
        .where(
          and(
            eq(chatMessages.roomId, roomId),
            eq(chatMessages.deletedAt, ''),
            eq(chatMessages.viewOnce, false)
          )
        )
        .orderBy(desc(chatMessages.createdAt))
        .limit(300);

      const nowMs = Date.now();
      const visibleRows = rows.filter((r) => isMessageVisibleToUser(r, member, nowMs));
      const dir = await loadUsersDirectoryMap();

      if (category === 'enlaces') {
        const links: Array<{
          messageId: string;
          senderUid: string;
          senderName: string;
          createdAt: string;
          url: string;
          linkPreview?: ChatLinkPreview | null;
        }> = [];
        for (const row of visibleRows) {
          const sender = dir.userMap.get(row.senderUid);
          const senderName = sender?.fullName || dir.citizenMap.get(row.senderUid)?.fullName || 'Usuario CMJ';
          if (row.linkPreview?.url) {
            links.push({
              messageId: row.id,
              senderUid: row.senderUid,
              senderName,
              createdAt: new Date(row.createdAt).toISOString(),
              url: row.linkPreview.url,
              linkPreview: row.linkPreview,
            });
            continue;
          }
          const matches = row.body.match(/https?:\/\/[^\s<>"{}|\\^`[\]]+/gi) || [];
          for (const u of matches.slice(0, 2)) {
            links.push({
              messageId: row.id,
              senderUid: row.senderUid,
              senderName,
              createdAt: new Date(row.createdAt).toISOString(),
              url: u,
              linkPreview: null,
            });
          }
        }
        res.json({ files: [], links });
        return;
      }

      const items: Array<
        ChatAttachment & {
          messageId: string;
          senderUid: string;
          senderName: string;
          senderRoleLabel: RoleLabel;
          createdAt: string;
        }
      > = [];

      for (const row of visibleRows) {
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

      res.json({ files: items, links: [] });
    } catch (error) {
      console.error('GET /api/chat/rooms/:id/files error:', error);
      res.status(500).json({ error: 'No fue posible consultar los archivos compartidos.' });
    }
  });

  // Bloqueos en chats privados
  app.get('/api/chat/blocks', requireAuth, requirePermission('chat.usar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const rows = await db
        .select()
        .from(chatUserBlocks)
        .where(or(eq(chatUserBlocks.blockerUid, me.uid), eq(chatUserBlocks.blockedUid, me.uid)));
      const blockedByMe = rows.filter((r) => r.blockerUid === me.uid).map((r) => r.blockedUid);
      const blockedMe = rows.filter((r) => r.blockedUid === me.uid).map((r) => r.blockerUid);
      res.json({ blockedByMe, blockedMe });
    } catch (error) {
      console.error('GET /api/chat/blocks error:', error);
      res.status(500).json({ error: 'No fue posible consultar bloqueos.' });
    }
  });

  app.post('/api/chat/blocks/:uid', requireAuth, requirePermission('chat.usar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const targetUid = String(req.params.uid || '').trim();
      if (!targetUid || targetUid === me.uid) {
        res.status(400).json({ error: 'Usuario inválido para bloqueo.' });
        return;
      }
      await db
        .insert(chatUserBlocks)
        .values({
          blockerUid: me.uid,
          blockedUid: targetUid,
        })
        .onConflictDoNothing();
      await logServerAudit(me, 'Bloqueó usuario en Chat Interno CMJ', 'Chat Interno', targetUid);
      res.json({ ok: true });
    } catch (error) {
      console.error('POST /api/chat/blocks/:uid error:', error);
      res.status(500).json({ error: 'No fue posible bloquear al usuario.' });
    }
  });

  app.delete('/api/chat/blocks/:uid', requireAuth, requirePermission('chat.usar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const targetUid = String(req.params.uid || '').trim();
      await db
        .delete(chatUserBlocks)
        .where(and(eq(chatUserBlocks.blockerUid, me.uid), eq(chatUserBlocks.blockedUid, targetUid)));
      await logServerAudit(me, 'Desbloqueó usuario en Chat Interno CMJ', 'Chat Interno', targetUid);
      res.json({ ok: true });
    } catch (error) {
      console.error('DELETE /api/chat/blocks/:uid error:', error);
      res.status(500).json({ error: 'No fue posible desbloquear al usuario.' });
    }
  });

  // Reportes de moderación en el chat
  app.post('/api/chat/reports', requireAuth, requirePermission('chat.usar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const roomId = String(req.body?.roomId || '').trim();
      const messageId = String(req.body?.messageId || '').trim();
      const reason = sanitizeMessageBody(req.body?.reason).slice(0, 140);
      const details = sanitizeMessageBody(req.body?.details).slice(0, 800);

      if (!roomId || !reason) {
        res.status(400).json({ error: 'Indica la sala y el motivo del reporte.' });
        return;
      }

      const member = await getMemberOrNull(roomId, me.uid);
      if (!member) {
        res.status(403).json({ error: 'No perteneces a la sala reportada.' });
        return;
      }

      const reportId = newId('crep');
      await db.insert(chatReports).values({
        id: reportId,
        reporterUid: me.uid,
        roomId,
        messageId,
        reason,
        details,
        status: 'pendiente',
      });

      const activeUsers = await db.select().from(users).where(eq(users.active, true));
      for (const u of activeUsers) {
        if (u.uid !== me.uid && isLeadershipTier(u.accessTier)) {
          await createPortalNotification({
            userUid: u.uid,
            type: 'chat_reporte',
            title: 'Nuevo reporte en Chat CMJ',
            message: `${me.fullName} reportó un incidente: ${reason}`,
            linkModule: 'chat',
            relatedId: roomId,
          });
        }
      }

      await logServerAudit(
        me,
        'Envió reporte de moderación en Chat CMJ',
        'Chat Interno',
        `${reason} (${roomId})`
      );

      res.json({ ok: true, id: reportId });
    } catch (error) {
      console.error('POST /api/chat/reports error:', error);
      res.status(500).json({ error: 'No fue posible registrar el reporte.' });
    }
  });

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
}
