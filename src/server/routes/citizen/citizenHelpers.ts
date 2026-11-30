import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { and, eq, ilike, inArray } from 'drizzle-orm';
import { db } from '../../../db/index.ts';
import {
  chatMessageReceipts,
  chatMessages,
  citizenAccounts,
  citizenCases,
  citizenTokens,
  commissions,
  publicCouncilors,
  users,
} from '../../../db/schema.ts';
import {
  CITIZEN_COOKIE_NAME,
  newId,
  parseCookies,
} from '../../helpers.ts';
import { sha256Hex, verifyCitizenSessionToken } from '../../security.ts';
import { ensureCitizenPortalConfig } from '../../services/citizenConfig.ts';
import type {
  ChatAttachment,
  ChatAttachmentKind,
  ChatMessage,
  ChatMessageKind,
  ChatMessageReceiptSummary,
  CitizenAccount,
  CitizenStatus,
  RoleLabel,
} from '../../../types/cmj.ts';

export interface CitizenAuthedRequest extends Request {
  citizenAccount?: typeof citizenAccounts.$inferSelect;
}

export const CITIZEN_MSG_HOURLY_LIMIT = Math.max(
  3,
  Number(process.env.CITIZEN_MSG_HOURLY_LIMIT || '12') || 12
);
export const CITIZEN_REG_HOURLY_LIMIT = Math.max(
  2,
  Number(process.env.CITIZEN_REG_HOURLY_LIMIT || '6') || 6
);

export function isStrongCitizenPassword(pwd: string): { ok: boolean; error?: string } {
  if (pwd.length < 8 || pwd.length > 100) {
    return { ok: false, error: 'La contraseña debe tener entre 8 y 100 caracteres.' };
  }
  if (!/[a-z]/.test(pwd) || !/[A-Z]/.test(pwd) || !/\d/.test(pwd)) {
    return {
      ok: false,
      error: 'La contraseña debe incluir al menos una mayúscula, una minúscula y un número.',
    };
  }
  return { ok: true };
}

export function classifyCitizenAttachmentKind(mime: string, name: string): ChatAttachmentKind {
  const m = mime.toLowerCase();
  const n = name.toLowerCase();
  if (m.startsWith('image/')) return 'image';
  if (m === 'application/pdf' || n.endsWith('.pdf')) return 'pdf';
  if (m.includes('word') || /\.(doc|docx)$/i.test(n)) return 'word';
  if (m.startsWith('text/')) return 'text';
  return 'file';
}

export function serializeCitizenAccount(row: typeof citizenAccounts.$inferSelect): CitizenAccount {
  return {
    uid: row.uid,
    fullName: row.fullName,
    email: row.email,
    phone: row.phone,
    occupation: row.occupation,
    neighborhoodOrSchool: row.neighborhoodOrSchool,
    photoUrl: row.photoUrl,
    photoMediaId: row.photoMediaId || undefined,
    isMinor: Boolean(row.isMinor),
    guardianName: row.guardianName,
    guardianPhoneOrId: row.guardianPhoneOrId,
    guardianAuthorized: Boolean(row.guardianAuthorized),
    acceptedTermsAt: row.acceptedTermsAt,
    acceptedDataPolicyAt: row.acceptedDataPolicyAt,
    emailVerified: Boolean(row.emailVerified),
    status: (row.status as CitizenStatus) || 'aprobada',
    rejectionReason: row.rejectionReason,
    suspensionReason: row.suspensionReason,
    reviewedByName: row.reviewedByName || undefined,
    reviewedAt: row.reviewedAt || undefined,
    notifyOnReply: row.notifyOnReply !== false,
    notifyOnStatus: row.notifyOnStatus !== false,
    createdAt: new Date(row.createdAt).toISOString(),
    updatedAt: row.updatedAt ? new Date(row.updatedAt).toISOString() : undefined,
  };
}

export function addBusinessDaysIso(baseDate: Date, businessDays: number): string {
  const d = new Date(baseDate.getTime());
  let remaining = Math.max(1, Math.min(90, businessDays));
  while (remaining > 0) {
    d.setDate(d.getDate() + 1);
    const day = d.getDay();
    if (day !== 0 && day !== 6) {
      remaining -= 1;
    }
  }
  return d.toISOString().slice(0, 10);
}

export function computeDueDateForCategory(
  category: string,
  config: { daysGeneral: number; daysDocuments: number; daysConsultations: number }
): string {
  const lower = category.toLowerCase();
  let days = config.daysGeneral;
  if (lower.includes('documento') || lower.includes('información') || lower.includes('acta')) {
    days = config.daysDocuments;
  } else if (lower.includes('consulta') || lower.includes('concepto')) {
    days = config.daysConsultations;
  }
  return addBusinessDaysIso(new Date(), days);
}

export async function generateSequentialRadicado(): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `CMJ-${year}-`;
  const existing = await db
    .select({ radicado: citizenCases.radicado })
    .from(citizenCases)
    .where(ilike(citizenCases.radicado, `${prefix}%`));

  let maxNum = 0;
  for (const row of existing) {
    const suffix = row.radicado.slice(prefix.length);
    const num = Number.parseInt(suffix, 10);
    if (Number.isFinite(num) && num > maxNum) {
      maxNum = num;
    }
  }
  const nextNum = maxNum + 1;
  return `${prefix}${String(nextNum).padStart(4, '0')}`;
}

export async function resolveCitizenSession(
  req: Request
): Promise<typeof citizenAccounts.$inferSelect | null> {
  const authHeader = req.headers.authorization;
  let token = '';
  let usedCookie = false;

  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice('Bearer '.length).trim();
  } else {
    const cookies = parseCookies(req.headers.cookie);
    if (cookies[CITIZEN_COOKIE_NAME]) {
      token = cookies[CITIZEN_COOKIE_NAME];
      usedCookie = true;
    }
  }

  if (!token) return null;

  if (usedCookie && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
    const xRequestedWith = req.headers['x-requested-with'];
    const origin = req.headers.origin;
    const host = (req.headers['x-forwarded-host'] || req.headers.host || '') as string;
    const originMatchesHost =
      typeof origin === 'string' &&
      Boolean(host) &&
      (origin.endsWith(`://${host}`) || origin === `https://${host}` || origin === `http://${host}`);
    if (xRequestedWith !== 'CMJ-Flandes' && !originMatchesHost) {
      return null;
    }
  }

  const payload = verifyCitizenSessionToken(token);
  if (!payload) return null;

  const [acc] = await db
    .select()
    .from(citizenAccounts)
    .where(eq(citizenAccounts.uid, payload.uid))
    .limit(1);
  if (!acc || acc.deletedAt) return null;
  return acc;
}

export async function requireCitizenAuth(
  req: CitizenAuthedRequest,
  res: Response,
  next: NextFunction
) {
  try {
    const acc = await resolveCitizenSession(req);
    if (!acc) {
      res.status(401).json({ error: 'Inicia sesión con tu cuenta ciudadana para continuar.' });
      return;
    }
    if (acc.status === 'rechazada') {
      res.status(403).json({
        error: acc.rejectionReason
          ? `Tu cuenta fue rechazada: ${acc.rejectionReason}`
          : 'Tu cuenta ciudadana fue rechazada.',
      });
      return;
    }
    if (acc.status === 'suspendida') {
      res.status(403).json({
        error: acc.suspensionReason
          ? `Tu cuenta está suspendida: ${acc.suspensionReason}`
          : 'Tu cuenta ciudadana está suspendida.',
      });
      return;
    }
    const config = await ensureCitizenPortalConfig();
    if (config.requireEmailVerification && (!acc.emailVerified || acc.status === 'verificando_correo')) {
      res.status(403).json({ error: 'Debes verificar tu correo electrónico antes de continuar.' });
      return;
    }
    if (acc.status !== 'aprobada' && acc.status !== 'pendiente' && acc.status !== 'verificando_correo') {
      res.status(403).json({ error: 'Cuenta ciudadana inactiva.' });
      return;
    }
    req.citizenAccount = acc;
    next();
  } catch (err) {
    console.error('Citizen auth error:', err);
    res.status(500).json({ error: 'No fue posible verificar tu sesión ciudadana.' });
  }
}

export async function issueCitizenVerificationToken(
  citizenUid: string,
  email: string
): Promise<string> {
  const code = String(crypto.randomInt(100000, 999999));
  const tokenHash = sha256Hex(`verify:${citizenUid}:${code}`);
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();

  await db
    .update(citizenTokens)
    .set({ usedAt: new Date().toISOString() })
    .where(
      and(
        eq(citizenTokens.citizenUid, citizenUid),
        eq(citizenTokens.purpose, 'verify_email'),
        eq(citizenTokens.usedAt, '')
      )
    );

  await db.insert(citizenTokens).values({
    id: newId('ctok'),
    citizenUid,
    email,
    purpose: 'verify_email',
    tokenHash,
    expiresAt,
    usedAt: '',
  });
  return code;
}

export async function hydrateMessagesForCitizen(
  rows: Array<typeof chatMessages.$inferSelect>,
  citizen: typeof citizenAccounts.$inferSelect,
  caseId: string,
  showSeenToCitizen: boolean
): Promise<ChatMessage[]> {
  if (rows.length === 0) return [];
  const messageIds = rows.map((r) => r.id);

  const [userRows, pubRows, commRows, receiptRows] = await Promise.all([
    db.select().from(users),
    db.select().from(publicCouncilors),
    db.select().from(commissions),
    db
      .select()
      .from(chatMessageReceipts)
      .where(inArray(chatMessageReceipts.messageId, messageIds)),
  ]);

  const pubMap = new Map(pubRows.map((p) => [p.uid, p]));
  const commMap = new Map(commRows.map((c) => [c.id, c]));
  const userMap = new Map(userRows.map((u) => [u.uid, u]));

  const receiptsByMsg = new Map<string, Array<typeof chatMessageReceipts.$inferSelect>>();
  for (const r of receiptRows) {
    const arr = receiptsByMsg.get(r.messageId) || [];
    arr.push(r);
    receiptsByMsg.set(r.messageId, arr);
  }

  return rows.map((row) => {
    const isCitizenSender = row.senderType === 'citizen' || row.senderUid === citizen.uid;
    const isDeleted = Boolean(row.deletedAt);
    const u = !isCitizenSender ? userMap.get(row.senderUid) : undefined;
    const p = !isCitizenSender ? pubMap.get(row.senderUid) : undefined;
    const comm = u?.commissionId ? commMap.get(u.commissionId) : undefined;

    const msgReceipts = receiptsByMsg.get(row.id) || [];
    let receiptSummary: ChatMessageReceiptSummary | undefined;
    if (isCitizenSender && !isDeleted) {
      const total = msgReceipts.length;
      const delivered = msgReceipts.filter((r) => Boolean(r.deliveredAt));
      const seen = msgReceipts.filter((r) => Boolean(r.seenAt));

      const rawStatus: ChatMessageReceiptSummary['status'] =
        total > 0 && seen.length > 0
          ? showSeenToCitizen
            ? 'seen'
            : 'delivered'
          : delivered.length > 0
          ? 'delivered'
          : 'sent';

      const maxDelivered = delivered.reduce(
        (acc, r) => (r.deliveredAt > acc ? r.deliveredAt : acc),
        ''
      );
      const maxSeen = seen.reduce((acc, r) => (r.seenAt > acc ? r.seenAt : acc), '');

      receiptSummary = {
        status: rawStatus,
        sentAt: row.sentAt || new Date(row.createdAt).toISOString(),
        deliveredAt: maxDelivered || (showSeenToCitizen ? maxSeen : '') || undefined,
        seenAt: showSeenToCitizen ? maxSeen || undefined : undefined,
        deliveredCount: delivered.length,
        seenCount: showSeenToCitizen ? seen.length : 0,
        totalRecipients: total,
        recipients: [],
      };
    }

    const isViewOnceMasked = Boolean(row.viewOnce) && !isDeleted && !isCitizenSender;
    const rewrittenAtts: ChatAttachment[] =
      isDeleted || isViewOnceMasked
        ? []
        : (Array.isArray(row.attachments) ? row.attachments : []).map((att) => ({
            ...att,
            url: `/api/citizen/cases/${caseId}/media/${att.mediaId}`,
          }));

    return {
      id: row.id,
      roomId: row.roomId,
      senderUid: row.senderUid,
      senderType: isCitizenSender ? 'citizen' : 'councilor',
      senderName: isCitizenSender
        ? citizen.fullName
        : p?.fullName || u?.email.split('@')[0] || 'Consejero CMJ',
      senderRoleLabel: isCitizenSender
        ? 'Ciudadano'
        : ((u?.roleLabel as RoleLabel) || 'Consejero'),
      senderCommissionName: isCitizenSender ? '' : comm?.name || p?.commissionName || '',
      senderVerificado: isCitizenSender ? false : Boolean(u?.verificado),
      senderPhotoUrl: isCitizenSender ? citizen.photoUrl : p?.photoUrl || '',
      senderThumbUrl: isCitizenSender
        ? citizen.photoUrl
        : p?.photoThumbUrl || p?.photoMediumUrl || p?.photoUrl || '',
      senderAccentColor: isCitizenSender ? '#0F766E' : comm?.accentColor || '#059669',
      kind: (row.kind as ChatMessageKind) || 'text',
      body: isDeleted || isViewOnceMasked ? '' : row.body,
      replyToId: row.replyToId || undefined,
      attachments: rewrittenAtts,
      mentions: [],
      reactions: [],
      receiptSummary,
      editedAt: row.editedAt || undefined,
      deletedAt: row.deletedAt || undefined,
      createdAt: new Date(row.createdAt).toISOString(),
    };
  });
}
