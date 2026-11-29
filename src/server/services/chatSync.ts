import { and, eq, inArray, ne } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  chatMembers,
  chatMessages,
  chatRooms,
  commissions,
  users,
} from '../../db/schema.ts';
import { normalizeRoleLabel } from '../../lib/permissions.ts';
import type { RoleLabel } from '../../types/cmj.ts';

export const BOARD_CAN_ACCESS_ALL_COMMISSIONS = true;
export const BOARD_ROLES: RoleLabel[] = ['Presidente', 'Vicepresidente', 'Secretario'];
export const GENERAL_ROOM_ID = 'chat_general';
export const BOARD_ROOM_ID = 'chat_board';

export const ALLOWED_CHAT_EMOJI_KEYS = new Set<string>([
  ':cmj_corazon:',
  ':cmj_palabra:',
  ':cmj_voto:',
  ':cmj_megafono:',
  ':cmj_idea:',
  ':cmj_union:',
  ':cmj_aplausos:',
  ':cmj_fuerza:',
  ':cmj_acta:',
  ':cmj_sol:',
]);

export function isBoardRole(roleLabel: string): boolean {
  return BOARD_ROLES.includes(normalizeRoleLabel(roleLabel));
}

export function commissionRoomId(commissionId: string): string {
  return `chat_comm_${commissionId}`;
}

export function buildDirectKey(uidA: string, uidB: string): string {
  return [uidA, uidB].sort().join('__');
}

async function upsertRoomIfMissing(input: {
  id: string;
  type: 'general' | 'commission' | 'board';
  name: string;
  commissionId?: string;
}) {
  await db
    .insert(chatRooms)
    .values({
      id: input.id,
      type: input.type,
      name: input.name,
      commissionId: input.commissionId || '',
      directKey: null,
    })
    .onConflictDoUpdate({
      target: chatRooms.id,
      set: {
        name: input.name,
        commissionId: input.commissionId || '',
      },
    });
}

async function upsertMemberRole(roomId: string, uid: string, role: 'admin' | 'member') {
  await db
    .insert(chatMembers)
    .values({
      roomId,
      uid,
      role,
    })
    .onConflictDoUpdate({
      target: [chatMembers.roomId, chatMembers.uid],
      set: { role },
    });
}

export async function ensureDefaultChatRooms(): Promise<typeof commissions.$inferSelect[]> {
  const commRows = await db.select().from(commissions);

  await upsertRoomIfMissing({
    id: GENERAL_ROOM_ID,
    type: 'general',
    name: 'CMJ Flandes · General',
  });

  await upsertRoomIfMissing({
    id: BOARD_ROOM_ID,
    type: 'board',
    name: 'Mesa Directiva CMJ',
  });

  for (const c of commRows) {
    await upsertRoomIfMissing({
      id: commissionRoomId(c.id),
      type: 'commission',
      name: c.name,
      commissionId: c.id,
    });
  }

  return commRows;
}

/**
 * Sincroniza todas las membresías automáticas (General, Comisiones 1-5, Mesa Directiva)
 * para un usuario específico según su cargo, comisión y si coordina alguna comisión.
 * Nunca elimina mensajes históricos de las salas.
 */
export async function syncUserChatMemberships(uid: string): Promise<void> {
  if (!uid) return;
  try {
    const [commRows, userRows] = await Promise.all([
      ensureDefaultChatRooms(),
      db.select().from(users).where(eq(users.uid, uid)).limit(1),
    ]);

    const user = userRows[0];
    if (!user || !user.active) {
      // Usuarios desactivados pierden visibilidad de salas inmediatamente
      await db.delete(chatMembers).where(eq(chatMembers.uid, uid));
      return;
    }

    const board = isBoardRole(user.roleLabel);

    // A) General: todos los consejeros activos
    await upsertMemberRole(GENERAL_ROOM_ID, uid, board ? 'admin' : 'member');

    // B) Mesa Directiva: solo Presidente, Vicepresidente, Secretario
    if (board) {
      await upsertMemberRole(BOARD_ROOM_ID, uid, 'admin');
    } else {
      await db
        .delete(chatMembers)
        .where(and(eq(chatMembers.roomId, BOARD_ROOM_ID), eq(chatMembers.uid, uid)));
    }

    // C) Comisiones (1-5)
    for (const c of commRows) {
      const roomId = commissionRoomId(c.id);
      const isCoord = c.coordinatorUid === uid;
      const isAssigned = user.commissionId === c.id;
      const shouldBelong = isAssigned || isCoord || (BOARD_CAN_ACCESS_ALL_COMMISSIONS && board);

      if (shouldBelong) {
        await upsertMemberRole(roomId, uid, isCoord || board ? 'admin' : 'member');
      } else {
        await db
          .delete(chatMembers)
          .where(and(eq(chatMembers.roomId, roomId), eq(chatMembers.uid, uid)));
      }
    }
  } catch (err) {
    console.error('syncUserChatMemberships error:', err);
  }
}

/**
 * Sincroniza el grupo de chat de una comisión (nombre y rol admin del coordinador).
 */
export async function syncCommissionChatRoom(commissionId: string): Promise<void> {
  if (!commissionId) return;
  try {
    const [comm] = await db
      .select()
      .from(commissions)
      .where(eq(commissions.id, commissionId))
      .limit(1);
    if (!comm) return;

    const roomId = commissionRoomId(comm.id);
    await upsertRoomIfMissing({
      id: roomId,
      type: 'commission',
      name: comm.name,
      commissionId: comm.id,
    });

    const activeUsers = await db.select().from(users).where(eq(users.active, true));
    for (const u of activeUsers) {
      const board = isBoardRole(u.roleLabel);
      const isCoord = comm.coordinatorUid === u.uid;
      const isAssigned = u.commissionId === comm.id;
      const shouldBelong = isAssigned || isCoord || (BOARD_CAN_ACCESS_ALL_COMMISSIONS && board);

      if (shouldBelong) {
        await upsertMemberRole(roomId, u.uid, isCoord || board ? 'admin' : 'member');
      } else {
        await db
          .delete(chatMembers)
          .where(and(eq(chatMembers.roomId, roomId), eq(chatMembers.uid, u.uid)));
      }
    }
  } catch (err) {
    console.error('syncCommissionChatRoom error:', err);
  }
}

let backfillPromise: Promise<void> | null = null;

/**
 * Crea salas institucionales por defecto y sincroniza/backfillea a todos los usuarios existentes
 * de forma idempotente al arrancar o inicializar la estructura mínima.
 */
export async function ensureDefaultChatRoomsAndBackfill(force = false): Promise<void> {
  if (backfillPromise && !force) return backfillPromise;

  const run = (async () => {
    try {
      const commRows = await ensureDefaultChatRooms();
      const allUsers = await db.select().from(users);
      const activeIds = new Set<string>();

      for (const u of allUsers) {
        if (!u.active) {
          await db.delete(chatMembers).where(eq(chatMembers.uid, u.uid));
          continue;
        }
        activeIds.add(u.uid);
        const board = isBoardRole(u.roleLabel);

        await upsertMemberRole(GENERAL_ROOM_ID, u.uid, board ? 'admin' : 'member');

        if (board) {
          await upsertMemberRole(BOARD_ROOM_ID, u.uid, 'admin');
        } else {
          await db
            .delete(chatMembers)
            .where(and(eq(chatMembers.roomId, BOARD_ROOM_ID), eq(chatMembers.uid, u.uid)));
        }

        for (const c of commRows) {
          const roomId = commissionRoomId(c.id);
          const isCoord = c.coordinatorUid === u.uid;
          const isAssigned = u.commissionId === c.id;
          const shouldBelong = isAssigned || isCoord || (BOARD_CAN_ACCESS_ALL_COMMISSIONS && board);

          if (shouldBelong) {
            await upsertMemberRole(roomId, u.uid, isCoord || board ? 'admin' : 'member');
          } else {
            await db
              .delete(chatMembers)
              .where(and(eq(chatMembers.roomId, roomId), eq(chatMembers.uid, u.uid)));
          }
        }
      }

      // Asegurar que no queden membresías huérfanas de usuarios inexistentes en salas institucionales
      if (activeIds.size > 0) {
        const institutionalRoomIds = [
          GENERAL_ROOM_ID,
          BOARD_ROOM_ID,
          ...commRows.map((c) => commissionRoomId(c.id)),
        ];
        const existingMembers = await db
          .select({ roomId: chatMembers.roomId, uid: chatMembers.uid })
          .from(chatMembers)
          .where(inArray(chatMembers.roomId, institutionalRoomIds));
        for (const em of existingMembers) {
          if (!activeIds.has(em.uid)) {
            await db
              .delete(chatMembers)
              .where(and(eq(chatMembers.roomId, em.roomId), eq(chatMembers.uid, em.uid)));
          }
        }
      }
    } catch (err) {
      backfillPromise = null;
      console.error('ensureDefaultChatRoomsAndBackfill error:', err);
    }
  })();

  if (!force) {
    backfillPromise = run;
  }
  return run;
}

/**
 * Calcula el total de mensajes no leídos en el chat para mostrar el badge de navegación.
 */
export async function getUserChatUnreadTotal(uid: string): Promise<number> {
  if (!uid) return 0;
  try {
    const memberships = await db
      .select()
      .from(chatMembers)
      .where(eq(chatMembers.uid, uid));

    if (memberships.length === 0) return 0;
    const activeMemberships = memberships.filter((m) => !m.leftAt && !m.archivedAt);
    if (activeMemberships.length === 0) return 0;

    const roomIds = activeMemberships.map((m) => m.roomId);
    const memberByRoom = new Map(activeMemberships.map((m) => [m.roomId, m]));

    const msgs = await db
      .select({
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
          ne(chatMessages.senderUid, uid),
          eq(chatMessages.deletedAt, '')
        )
      );

    const nowMs = Date.now();
    const countedRooms = new Set<string>();
    let total = 0;

    for (const msg of msgs) {
      const m = memberByRoom.get(msg.roomId);
      if (!m) continue;
      const effectivelyMuted =
        m.muted && (!m.mutedUntil || Date.parse(m.mutedUntil) > nowMs);
      if (effectivelyMuted) continue;
      if (msg.expiresAt && Date.parse(msg.expiresAt) <= nowMs) continue;
      if (Array.isArray(msg.hiddenForUids) && msg.hiddenForUids.includes(uid)) continue;

      const msgMs = new Date(msg.createdAt).getTime();
      const clearedMs = m.clearedAt ? Date.parse(m.clearedAt) : 0;
      if (clearedMs && !Number.isNaN(clearedMs) && msgMs <= clearedMs) continue;

      const lastReadMs = m.lastReadAt ? Date.parse(m.lastReadAt) : 0;
      if (!lastReadMs || Number.isNaN(lastReadMs) || msgMs > lastReadMs) {
        total += 1;
        countedRooms.add(msg.roomId);
      }
    }

    for (const m of activeMemberships) {
      const effectivelyMuted =
        m.muted && (!m.mutedUntil || Date.parse(m.mutedUntil) > nowMs);
      if (!effectivelyMuted && m.markedUnread && !countedRooms.has(m.roomId)) {
        total += 1;
      }
    }

    return total;
  } catch (err) {
    console.error('getUserChatUnreadTotal error:', err);
    return 0;
  }
}
