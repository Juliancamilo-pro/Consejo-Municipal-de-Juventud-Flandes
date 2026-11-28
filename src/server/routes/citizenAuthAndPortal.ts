import crypto from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import { and, desc, eq, ilike, inArray, ne, or } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  chatMediaAccess,
  chatMembers,
  chatMessageReceipts,
  chatMessages,
  chatRooms,
  citizenAccounts,
  citizenCases,
  citizenPortalConfig,
  citizenTokens,
  commissions,
  contactMessages,
  mediaFiles,
  publicCouncilors,
  users,
} from '../../db/schema.ts';
import {
  CITIZEN_COOKIE_NAME,
  clearCitizenSessionCookie,
  createPortalNotification,
  logServerAudit,
  newId,
  requireAuth,
  requireLeader,
  resolveAuthUser,
  setCitizenSessionCookie,
  type AuthedRequest,
} from '../helpers.ts';
import {
  hashPasswordScrypt,
  isLeadershipTier,
  sha256Hex,
  signCitizenSessionToken,
  verifyCitizenSessionToken,
  verifySecretHash,
} from '../security.ts';
import {
  sendCitizenAccountStatusEmail,
  sendCitizenPasswordResetEmail,
  sendCitizenVerificationEmail,
} from '../services/mailer.ts';
import {
  checkAndIncrementHourlyRateLimit,
  createCaptchaChallenge,
  getClientIpAddress,
  verifyHumanCaptcha,
} from '../services/captchaAndRateLimit.ts';
import {
  DEFAULT_QUICK_REPLIES,
  ensureCitizenPortalConfig,
} from '../services/citizenConfig.ts';
import type {
  ChatAttachment,
  ChatAttachmentKind,
  ChatMessage,
  ChatMessageKind,
  ChatMessageReceiptSummary,
  ChatQuickReply,
  CitizenAccount,
  CitizenCase,
  CitizenCaseStatus,
  CitizenRecipientOption,
  CitizenStatus,
  CitizenTargetType,
  RoleLabel,
} from '../../types/cmj.ts';

export interface CitizenAuthedRequest extends Request {
  citizenAccount?: typeof citizenAccounts.$inferSelect;
}

const CITIZEN_MSG_HOURLY_LIMIT = Math.max(
  3,
  Number(process.env.CITIZEN_MSG_HOURLY_LIMIT || '12') || 12
);
const CITIZEN_REG_HOURLY_LIMIT = Math.max(
  2,
  Number(process.env.CITIZEN_REG_HOURLY_LIMIT || '6') || 6
);

const DANGEROUS_EXTS = new Set([
  '.exe', '.bat', '.cmd', '.sh', '.bash', '.ps1', '.vbs', '.js', '.mjs', '.cjs',
  '.msi', '.scr', '.com', '.pif', '.dll', '.jar', '.php', '.html', '.htm', '.hta', '.svg',
]);

const ALLOWED_CITIZEN_ATTACHMENT_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain',
]);

function parseCookies(header?: string): Record<string, string> {
  const result: Record<string, string> = {};
  if (!header) return result;
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    try {
      result[key] = decodeURIComponent(val);
    } catch {
      result[key] = val;
    }
  }
  return result;
}

function sanitizePlainText(raw: unknown, maxLen = 2000): string {
  return String(raw ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/[<>]/g, '')
    .replace(/\r\n/g, '\n')
    .trim()
    .slice(0, maxLen);
}

function isStrongCitizenPassword(pwd: string): { ok: boolean; error?: string } {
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

function validateSafeAvatarBuffer(
  base64Input: string,
  mimeInput: string
): { ok: boolean; buffer?: Buffer; mime?: string; error?: string } {
  let cleanB64 = base64Input.trim();
  let detectedMime = mimeInput.trim().toLowerCase();
  const dataUrlMatch = cleanB64.match(/^data:([^;]+);base64,(.+)$/i);
  if (dataUrlMatch) {
    detectedMime = dataUrlMatch[1].toLowerCase();
    cleanB64 = dataUrlMatch[2];
  }
  if (!['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(detectedMime)) {
    return { ok: false, error: 'La foto de perfil debe estar en formato JPG, PNG o WebP.' };
  }
  const buffer = Buffer.from(cleanB64, 'base64');
  if (buffer.length === 0 || buffer.length > 2 * 1024 * 1024) {
    return { ok: false, error: 'La foto de perfil no debe superar los 2 MB.' };
  }
  if (detectedMime === 'image/png') {
    if (!(buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47)) {
      return { ok: false, error: 'Archivo PNG inválido.' };
    }
  } else if (detectedMime === 'image/jpeg' || detectedMime === 'image/jpg') {
    if (!(buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff)) {
      return { ok: false, error: 'Archivo JPEG inválido.' };
    }
  } else if (detectedMime === 'image/webp') {
    if (
      buffer.length < 12 ||
      buffer.subarray(0, 4).toString('ascii') !== 'RIFF' ||
      buffer.subarray(8, 12).toString('ascii') !== 'WEBP'
    ) {
      return { ok: false, error: 'Archivo WebP inválido.' };
    }
  }
  return { ok: true, buffer, mime: detectedMime === 'image/jpg' ? 'image/jpeg' : detectedMime };
}

function inspectAttachmentMagic(buf: Buffer, mimeType: string): { ok: boolean; reason?: string } {
  if (buf.length < 2) return { ok: false, reason: 'El archivo está vacío o dañado.' };
  if (buf[0] === 0x4d && buf[1] === 0x5a) return { ok: false, reason: 'Archivo ejecutable no permitido.' };
  if (buf.length >= 4 && buf[0] === 0x7f && buf[1] === 0x45 && buf[2] === 0x4c && buf[3] === 0x46) {
    return { ok: false, reason: 'Binario ejecutable no permitido.' };
  }
  const headStr = buf.subarray(0, 64).toString('utf8').trim().toLowerCase();
  if (headStr.startsWith('<!doctype html') || headStr.startsWith('<html') || headStr.startsWith('<script')) {
    return { ok: false, reason: 'Documentos HTML o scripts no permitidos.' };
  }
  const lower = mimeType.toLowerCase();
  if (lower === 'application/pdf' && buf.subarray(0, 5).toString('ascii') !== '%PDF-') {
    return { ok: false, reason: 'Firma PDF inválida.' };
  }
  if (lower === 'image/png' && !(buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47)) {
    return { ok: false, reason: 'Firma PNG inválida.' };
  }
  if ((lower === 'image/jpeg' || lower === 'image/jpg') && !(buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff)) {
    return { ok: false, reason: 'Firma JPEG inválida.' };
  }
  if (
    lower === 'image/webp' &&
    (buf.length < 12 || buf.subarray(0, 4).toString('ascii') !== 'RIFF' || buf.subarray(8, 12).toString('ascii') !== 'WEBP')
  ) {
    return { ok: false, reason: 'Firma WebP inválida.' };
  }
  return { ok: true };
}

function classifyCitizenAttachmentKind(mime: string, name: string): ChatAttachmentKind {
  const m = mime.toLowerCase();
  const n = name.toLowerCase();
  if (m.startsWith('image/')) return 'image';
  if (m === 'application/pdf' || n.endsWith('.pdf')) return 'pdf';
  if (m.includes('word') || /\.(doc|docx)$/i.test(n)) return 'word';
  if (m.startsWith('text/')) return 'text';
  return 'file';
}

function serializeCitizenAccount(row: typeof citizenAccounts.$inferSelect): CitizenAccount {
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
    status: (row.status as CitizenStatus) || 'pendiente',
    rejectionReason: row.rejectionReason,
    suspensionReason: row.suspensionReason,
    reviewedByName: row.reviewedByName || undefined,
    reviewedAt: row.reviewedAt || undefined,
    createdAt: new Date(row.createdAt).toISOString(),
    updatedAt: row.updatedAt ? new Date(row.updatedAt).toISOString() : undefined,
  };
}

function addBusinessDaysIso(baseDate: Date, businessDays: number): string {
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

function computeDueDateForCategory(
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

async function generateSequentialRadicado(): Promise<string> {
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

async function resolveCitizenSession(req: Request): Promise<typeof citizenAccounts.$inferSelect | null> {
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

async function requireCitizenAuth(req: CitizenAuthedRequest, res: Response, next: NextFunction) {
  try {
    const acc = await resolveCitizenSession(req);
    if (!acc) {
      res.status(401).json({ error: 'Inicia sesión con tu cuenta ciudadana para continuar.' });
      return;
    }
    if (!acc.emailVerified || acc.status === 'verificando_correo') {
      res.status(403).json({ error: 'Debes verificar tu correo electrónico antes de continuar.' });
      return;
    }
    if (acc.status === 'pendiente') {
      res.status(403).json({
        error: 'Tu cuenta ciudadana está pendiente de aprobación por la Mesa Directiva del CMJ.',
      });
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
    if (acc.status !== 'aprobada') {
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

async function issueCitizenVerificationToken(citizenUid: string, email: string): Promise<string> {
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

async function hydrateMessagesForCitizen(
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

    const rewrittenAtts: ChatAttachment[] = isDeleted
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
      body: isDeleted ? '' : row.body,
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

async function notifyLeadershipNewCitizenAccount(acc: typeof citizenAccounts.$inferSelect) {
  const leaders = await db
    .select()
    .from(users)
    .where(
      and(
        eq(users.active, true),
        inArray(users.roleLabel, ['Presidente', 'Vicepresidente', 'Secretario'])
      )
    );
  for (const leader of leaders) {
    await createPortalNotification({
      userUid: leader.uid,
      type: 'ciudadano_solicitud',
      title: 'Nueva solicitud de cuenta ciudadana',
      message: `${acc.fullName} (${acc.neighborhoodOrSchool}) verificó su correo y espera aprobación en Cuentas Ciudadanas.`,
      linkModule: 'usuarios',
      relatedId: acc.uid,
    });
  }
}

export function registerCitizenRoutes(app: express.Express) {
  // 1. Reto CAPTCHA público (Turnstile si está configurado + aritmético firmado)
  app.get('/api/public/captcha', (_req, res) => {
    try {
      res.json(createCaptchaChallenge());
    } catch (error) {
      console.error('GET /api/public/captcha error:', error);
      res.status(500).json({ error: 'No fue posible generar la verificación humana.' });
    }
  });

  // 2. Configuración legal pública + destinatarios consejeros activos para el Buzón
  app.get('/api/public/citizen-config', async (_req, res) => {
    try {
      const [config, pubRows, commRows] = await Promise.all([
        ensureCitizenPortalConfig(),
        db
          .select()
          .from(publicCouncilors)
          .where(eq(publicCouncilors.active, true)),
        db.select().from(commissions),
      ]);

      const commMap = new Map(commRows.map((c) => [c.id, c]));
      const recipients: CitizenRecipientOption[] = pubRows
        .sort((a, b) => (a.displayOrder ?? 50) - (b.displayOrder ?? 50) || a.fullName.localeCompare(b.fullName, 'es'))
        .map((c) => ({
          uid: c.uid,
          fullName: c.fullName,
          roleLabel: (c.roleLabel as RoleLabel) || 'Consejero',
          commissionId: c.commissionId || '',
          commissionName:
            (c.commissionId ? commMap.get(c.commissionId)?.name : '') ||
            c.commissionName ||
            'Sin comisión',
          photoUrl: c.photoThumbUrl || c.photoUrl || '',
          verificado: Boolean(c.verificado),
        }));

      res.json({
        config: {
          daysGeneral: config.daysGeneral,
          daysDocuments: config.daysDocuments,
          daysConsultations: config.daysConsultations,
          showSeenToCitizen: config.showSeenToCitizen,
          legalNoticeRegister: config.legalNoticeRegister,
          legalNoticeMailbox: config.legalNoticeMailbox,
          legalNoticeChat: config.legalNoticeChat,
          dataPolicyText: config.dataPolicyText,
          reviewedByLegal: config.reviewedByLegal,
          legalReviewNote: config.legalReviewNote,
        },
        recipients,
        turnstileSiteKey: (process.env.TURNSTILE_SITE_KEY || '').trim() || undefined,
      });
    } catch (error) {
      console.error('GET /api/public/citizen-config error:', error);
      res.status(500).json({ error: 'No fue posible cargar la configuración del canal ciudadano.' });
    }
  });

  // 3. Registro de cuenta ciudadana (con verificación de correo obligatoria y menor de edad)
  app.post('/api/citizen/register', async (req, res) => {
    try {
      const ip = getClientIpAddress(req);
      const rate = await checkAndIncrementHourlyRateLimit(
        `cit_reg:${ip}`,
        CITIZEN_REG_HOURLY_LIMIT
      );
      if (!rate.allowed) {
        res.status(429).json({
          error: `Demasiados intentos de registro desde esta red. Intenta en ${rate.retryAfterMinutes || 15} minutos.`,
        });
        return;
      }

      const body = req.body || {};
      const captchaCheck = await verifyHumanCaptcha({
        token: body.captchaToken,
        answer: body.captchaAnswer,
        turnstileResponse: body.turnstileResponse,
        honeypot: body.website || body.honeypot,
        remoteIp: ip,
      });
      if (!captchaCheck.ok) {
        res.status(400).json({ error: captchaCheck.error });
        return;
      }

      const fullName = sanitizePlainText(body.fullName, 120);
      const email = String(body.email || '').trim().toLowerCase().slice(0, 180);
      const password = String(body.password || '');
      const confirmPassword = String(body.confirmPassword || '');
      const phone = sanitizePlainText(body.phone || '', 40);
      const occupation = sanitizePlainText(body.occupation, 120);
      const neighborhoodOrSchool = sanitizePlainText(body.neighborhoodOrSchool, 160);
      const isMinor = Boolean(body.isMinor);
      const guardianName = sanitizePlainText(body.guardianName || '', 120);
      const guardianPhoneOrId = sanitizePlainText(body.guardianPhoneOrId || '', 80);
      const guardianAuthorized = Boolean(body.guardianAuthorized);
      const acceptedTerms = Boolean(body.acceptedTerms);
      const acceptedDataPolicy = Boolean(body.acceptedDataPolicy);

      if (!fullName || fullName.length < 3) {
        res.status(400).json({ error: 'Ingresa tu nombre completo.' });
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        res.status(400).json({ error: 'Ingresa un correo electrónico válido.' });
        return;
      }
      if (password !== confirmPassword) {
        res.status(400).json({ error: 'Las contraseñas no coinciden.' });
        return;
      }
      const pwdCheck = isStrongCitizenPassword(password);
      if (!pwdCheck.ok) {
        res.status(400).json({ error: pwdCheck.error });
        return;
      }
      if (!occupation) {
        res.status(400).json({ error: 'Indica tu cargo, actividad u ocupación.' });
        return;
      }
      if (!neighborhoodOrSchool) {
        res.status(400).json({
          error: 'Indica tu barrio, vereda o institución educativa en Flandes.',
        });
        return;
      }
      if (!acceptedTerms || !acceptedDataPolicy) {
        res.status(400).json({
          error: 'Debes aceptar los términos de uso y el tratamiento de datos personales (Ley 1581 de 2012).',
        });
        return;
      }
      if (isMinor && (!guardianName || !guardianPhoneOrId || !guardianAuthorized)) {
        res.status(400).json({
          error: 'Para menores de edad es obligatorio ingresar los datos y la autorización del padre, madre o acudiente.',
        });
        return;
      }

      // Evitar duplicado con cuentas existentes (no eliminadas) o correos de consejeros si se prefiere aislamiento
      const [existing] = await db
        .select()
        .from(citizenAccounts)
        .where(eq(citizenAccounts.email, email))
        .limit(1);

      if (existing && !existing.deletedAt) {
        if (existing.status === 'verificando_correo' && !existing.emailVerified) {
          const code = await issueCitizenVerificationToken(existing.uid, email);
          const mailRes = await sendCitizenVerificationEmail({
            to: email,
            fullName: existing.fullName,
            code,
          });
          res.json({
            ok: true,
            requiresVerification: true,
            email,
            previewCode: mailRes.previewCode,
            previewNote: mailRes.previewNote,
          });
          return;
        }
        res.status(409).json({
          error: 'Ya existe una cuenta ciudadana registrada con este correo electrónico.',
        });
        return;
      }

      const uid = newId('cit');
      let photoUrl = '';
      let photoMediaId = '';

      if (typeof body.photoBase64 === 'string' && body.photoBase64.trim()) {
        const photoCheck = validateSafeAvatarBuffer(
          body.photoBase64,
          String(body.photoMimeType || 'image/jpeg')
        );
        if (!photoCheck.ok || !photoCheck.buffer || !photoCheck.mime) {
          res.status(400).json({ error: photoCheck.error || 'Foto de perfil inválida.' });
          return;
        }
        photoMediaId = newId('cphoto');
        await db.insert(mediaFiles).values({
          id: photoMediaId,
          fileName: `citizen_avatar_${uid}.jpg`,
          mimeType: photoCheck.mime,
          fileSize: photoCheck.buffer.length,
          contentBase64: photoCheck.buffer.toString('base64'),
          uploadedByUid: uid,
        });
        photoUrl = `/api/citizen/media/${photoMediaId}`;
      }

      const nowIso = new Date().toISOString();
      const passwordHash = hashPasswordScrypt(password);

      if (existing && existing.deletedAt) {
        // Si fue eliminada previamente, liberar email viejo con sufijo y crear nuevo registro limpio
        await db
          .update(citizenAccounts)
          .set({ email: `deleted_${existing.uid}_${Date.now()}@anonymized.local` })
          .where(eq(citizenAccounts.uid, existing.uid));
      }

      await db.insert(citizenAccounts).values({
        uid,
        fullName,
        email,
        passwordHash,
        phone,
        occupation,
        neighborhoodOrSchool,
        photoUrl,
        photoMediaId,
        isMinor,
        guardianName: isMinor ? guardianName : '',
        guardianPhoneOrId: isMinor ? guardianPhoneOrId : '',
        guardianAuthorized: isMinor ? true : false,
        acceptedTermsAt: nowIso,
        acceptedDataPolicyAt: nowIso,
        emailVerified: false,
        status: 'verificando_correo',
        rejectionReason: '',
        suspensionReason: '',
        reviewedByUid: '',
        reviewedByName: '',
        reviewedAt: '',
        deletedAt: '',
      });

      const code = await issueCitizenVerificationToken(uid, email);
      const mailRes = await sendCitizenVerificationEmail({ to: email, fullName, code });

      res.json({
        ok: true,
        requiresVerification: true,
        email,
        previewCode: mailRes.previewCode,
        previewNote: mailRes.previewNote,
      });
    } catch (error) {
      console.error('POST /api/citizen/register error:', error);
      res.status(500).json({ error: 'No fue posible completar tu registro ciudadano.' });
    }
  });

  // 4. Verificar correo electrónico con código de 6 dígitos
  app.post('/api/citizen/verify-email', async (req, res) => {
    try {
      const ip = getClientIpAddress(req);
      const rate = await checkAndIncrementHourlyRateLimit(`cit_verify:${ip}`, 20);
      if (!rate.allowed) {
        res.status(429).json({
          error: `Demasiados intentos de verificación. Espera ${rate.retryAfterMinutes || 15} minutos.`,
        });
        return;
      }

      const email = String(req.body?.email || '').trim().toLowerCase();
      const code = String(req.body?.code || '').trim();
      if (!email || !/^\d{6}$/.test(code)) {
        res.status(400).json({ error: 'Ingresa tu correo y el código de 6 dígitos.' });
        return;
      }

      const [acc] = await db
        .select()
        .from(citizenAccounts)
        .where(eq(citizenAccounts.email, email))
        .limit(1);
      if (!acc || acc.deletedAt) {
        res.status(404).json({ error: 'No encontramos una cuenta ciudadana con ese correo.' });
        return;
      }
      if (acc.emailVerified) {
        res.json({
          ok: true,
          status: acc.status,
          message: 'Tu correo ya estaba verificado.',
        });
        return;
      }

      const candidateHash = sha256Hex(`verify:${acc.uid}:${code}`);
      const [tokenRow] = await db
        .select()
        .from(citizenTokens)
        .where(
          and(
            eq(citizenTokens.citizenUid, acc.uid),
            eq(citizenTokens.purpose, 'verify_email'),
            eq(citizenTokens.tokenHash, candidateHash),
            eq(citizenTokens.usedAt, '')
          )
        )
        .limit(1);

      if (!tokenRow) {
        res.status(400).json({ error: 'Código incorrecto o ya utilizado.' });
        return;
      }
      if (Date.now() > Date.parse(tokenRow.expiresAt)) {
        res.status(400).json({ error: 'El código expiró. Solicita un reenvío.' });
        return;
      }

      const nowIso = new Date().toISOString();
      await Promise.all([
        db
          .update(citizenTokens)
          .set({ usedAt: nowIso })
          .where(eq(citizenTokens.id, tokenRow.id)),
        db
          .update(citizenAccounts)
          .set({
            emailVerified: true,
            status: 'pendiente',
            updatedAt: new Date(),
          })
          .where(eq(citizenAccounts.uid, acc.uid)),
      ]);

      await notifyLeadershipNewCitizenAccount(acc);

      res.json({
        ok: true,
        status: 'pendiente',
        message:
          '¡Correo verificado! Tu cuenta pasó a revisión de la Mesa Directiva. Te notificaremos por correo cuando sea aprobada.',
      });
    } catch (error) {
      console.error('POST /api/citizen/verify-email error:', error);
      res.status(500).json({ error: 'No se pudo verificar tu correo electrónico.' });
    }
  });

  // 5. Reenviar código de verificación
  app.post('/api/citizen/resend-verification', async (req, res) => {
    try {
      const ip = getClientIpAddress(req);
      const rate = await checkAndIncrementHourlyRateLimit(`cit_resend:${ip}`, 5);
      if (!rate.allowed) {
        res.status(429).json({ error: 'Has solicitado demasiados reenvíos en esta hora.' });
        return;
      }

      const email = String(req.body?.email || '').trim().toLowerCase();
      const [acc] = await db
        .select()
        .from(citizenAccounts)
        .where(eq(citizenAccounts.email, email))
        .limit(1);

      if (!acc || acc.deletedAt || acc.emailVerified) {
        res.json({ ok: true });
        return;
      }

      const code = await issueCitizenVerificationToken(acc.uid, acc.email);
      const mailRes = await sendCitizenVerificationEmail({
        to: acc.email,
        fullName: acc.fullName,
        code,
      });

      res.json({
        ok: true,
        previewCode: mailRes.previewCode,
        previewNote: mailRes.previewNote,
      });
    } catch (error) {
      console.error('POST /api/citizen/resend-verification error:', error);
      res.status(500).json({ error: 'No fue posible reenviar el código.' });
    }
  });

  // 6. Login ciudadano (aislado del login de consejeros)
  app.post('/api/citizen/login', async (req, res) => {
    try {
      const ip = getClientIpAddress(req);
      const rate = await checkAndIncrementHourlyRateLimit(`cit_login:${ip}`, 25);
      if (!rate.allowed) {
        res.status(429).json({
          error: `Demasiados intentos de ingreso. Espera ${rate.retryAfterMinutes || 15} minutos.`,
        });
        return;
      }

      const email = String(req.body?.email || '').trim().toLowerCase();
      const password = String(req.body?.password || '');
      if (!email || !password) {
        res.status(400).json({ error: 'Ingresa tu correo y contraseña.' });
        return;
      }

      const [acc] = await db
        .select()
        .from(citizenAccounts)
        .where(eq(citizenAccounts.email, email))
        .limit(1);

      if (!acc || acc.deletedAt || !verifySecretHash(password, acc.passwordHash)) {
        res.status(401).json({ error: 'Correo o contraseña incorrectos.' });
        return;
      }

      if (!acc.emailVerified || acc.status === 'verificando_correo') {
        res.status(403).json({
          error: 'Debes verificar tu correo electrónico antes de ingresar.',
          code: 'CITIZEN_EMAIL_UNVERIFIED',
          email: acc.email,
        });
        return;
      }

      if (acc.status === 'pendiente') {
        res.status(403).json({
          error:
            'Tu cuenta aún está pendiente de aprobación por la Mesa Directiva del CMJ. Recibirás un correo cuando sea aprobada.',
          code: 'CITIZEN_PENDING_APPROVAL',
        });
        return;
      }

      if (acc.status === 'rechazada') {
        res.status(403).json({
          error: acc.rejectionReason
            ? `Tu cuenta fue rechazada: ${acc.rejectionReason}`
            : 'Tu cuenta ciudadana no fue aprobada.',
          code: 'CITIZEN_REJECTED',
        });
        return;
      }

      if (acc.status === 'suspendida') {
        res.status(403).json({
          error: acc.suspensionReason
            ? `Tu cuenta fue suspendida: ${acc.suspensionReason}`
            : 'Tu cuenta ciudadana está suspendida temporalmente.',
          code: 'CITIZEN_SUSPENDED',
        });
        return;
      }

      if (acc.status !== 'aprobada') {
        res.status(403).json({ error: 'Tu cuenta no se encuentra activa.' });
        return;
      }

      const token = signCitizenSessionToken(acc.uid, acc.email);
      setCitizenSessionCookie(req, res, token);

      res.json({
        token,
        citizen: serializeCitizenAccount(acc),
      });
    } catch (error) {
      console.error('POST /api/citizen/login error:', error);
      res.status(500).json({ error: 'No fue posible iniciar sesión.' });
    }
  });

  app.post('/api/citizen/logout', (req, res) => {
    clearCitizenSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.get('/api/citizen/me', async (req, res) => {
    try {
      const acc = await resolveCitizenSession(req);
      if (!acc || acc.status !== 'aprobada' || !acc.emailVerified) {
        res.json({ citizen: null });
        return;
      }
      res.json({ citizen: serializeCitizenAccount(acc) });
    } catch (error) {
      console.error('GET /api/citizen/me error:', error);
      res.status(500).json({ error: 'Error consultando sesión ciudadana.' });
    }
  });

  // 7. Recuperación de contraseña ciudadana
  app.post('/api/citizen/forgot-password', async (req, res) => {
    try {
      const ip = getClientIpAddress(req);
      const rate = await checkAndIncrementHourlyRateLimit(`cit_forgot:${ip}`, 6);
      if (!rate.allowed) {
        res.status(429).json({
          error: 'Has realizado demasiadas solicitudes de recuperación en esta hora.',
        });
        return;
      }

      const email = String(req.body?.email || '').trim().toLowerCase();
      if (!email) {
        res.status(400).json({ error: 'Ingresa tu correo electrónico.' });
        return;
      }

      const [acc] = await db
        .select()
        .from(citizenAccounts)
        .where(eq(citizenAccounts.email, email))
        .limit(1);

      if (!acc || acc.deletedAt || !acc.emailVerified) {
        // Respuesta uniforme para evitar enumeración
        res.json({
          ok: true,
          message: 'Si tu correo está registrado y verificado, recibirás un código de recuperación.',
        });
        return;
      }

      const code = String(crypto.randomInt(100000, 999999));
      const tokenHash = sha256Hex(`reset:${acc.uid}:${code}`);
      const expiresAt = new Date(Date.now() + 20 * 60 * 1000).toISOString();

      await db
        .update(citizenTokens)
        .set({ usedAt: new Date().toISOString() })
        .where(
          and(
            eq(citizenTokens.citizenUid, acc.uid),
            eq(citizenTokens.purpose, 'reset_password'),
            eq(citizenTokens.usedAt, '')
          )
        );

      await db.insert(citizenTokens).values({
        id: newId('ctok'),
        citizenUid: acc.uid,
        email: acc.email,
        purpose: 'reset_password',
        tokenHash,
        expiresAt,
        usedAt: '',
      });

      const mailRes = await sendCitizenPasswordResetEmail({
        to: acc.email,
        fullName: acc.fullName,
        code,
      });

      res.json({
        ok: true,
        message: 'Enviamos un código de 6 dígitos a tu correo para restablecer tu contraseña.',
        previewCode: mailRes.previewCode,
        previewNote: mailRes.previewNote,
      });
    } catch (error) {
      console.error('POST /api/citizen/forgot-password error:', error);
      res.status(500).json({ error: 'No fue posible procesar la recuperación.' });
    }
  });

  app.post('/api/citizen/reset-password', async (req, res) => {
    try {
      const ip = getClientIpAddress(req);
      const rate = await checkAndIncrementHourlyRateLimit(`cit_reset:${ip}`, 10);
      if (!rate.allowed) {
        res.status(429).json({ error: 'Demasiados intentos en esta hora. Espera un momento.' });
        return;
      }

      const email = String(req.body?.email || '').trim().toLowerCase();
      const code = String(req.body?.code || '').trim();
      const newPassword = String(req.body?.newPassword || '');
      const confirmPassword = String(req.body?.confirmPassword || '');

      if (!email || !/^\d{6}$/.test(code)) {
        res.status(400).json({ error: 'Ingresa tu correo y el código de 6 dígitos.' });
        return;
      }
      if (newPassword !== confirmPassword) {
        res.status(400).json({ error: 'Las contraseñas no coinciden.' });
        return;
      }
      const pwdCheck = isStrongCitizenPassword(newPassword);
      if (!pwdCheck.ok) {
        res.status(400).json({ error: pwdCheck.error });
        return;
      }

      const [acc] = await db
        .select()
        .from(citizenAccounts)
        .where(eq(citizenAccounts.email, email))
        .limit(1);
      if (!acc || acc.deletedAt) {
        res.status(400).json({ error: 'Código inválido o expirado.' });
        return;
      }

      const candidateHash = sha256Hex(`reset:${acc.uid}:${code}`);
      const [tokenRow] = await db
        .select()
        .from(citizenTokens)
        .where(
          and(
            eq(citizenTokens.citizenUid, acc.uid),
            eq(citizenTokens.purpose, 'reset_password'),
            eq(citizenTokens.tokenHash, candidateHash),
            eq(citizenTokens.usedAt, '')
          )
        )
        .limit(1);

      if (!tokenRow || Date.now() > Date.parse(tokenRow.expiresAt)) {
        res.status(400).json({ error: 'Código inválido o expirado.' });
        return;
      }

      const nowIso = new Date().toISOString();
      await Promise.all([
        db
          .update(citizenTokens)
          .set({ usedAt: nowIso })
          .where(eq(citizenTokens.id, tokenRow.id)),
        db
          .update(citizenAccounts)
          .set({
            passwordHash: hashPasswordScrypt(newPassword),
            updatedAt: new Date(),
          })
          .where(eq(citizenAccounts.uid, acc.uid)),
      ]);

      res.json({ ok: true, message: 'Contraseña actualizada correctamente. Ya puedes iniciar sesión.' });
    } catch (error) {
      console.error('POST /api/citizen/reset-password error:', error);
      res.status(500).json({ error: 'No fue posible restablecer tu contraseña.' });
    }
  });

  // 8. Perfil privado ciudadano + eliminación propia (Ley 1581 Habeas Data)
  app.patch('/api/citizen/profile', requireCitizenAuth, async (req: CitizenAuthedRequest, res) => {
    try {
      const acc = req.citizenAccount!;
      const body = req.body || {};
      const fullName = body.fullName !== undefined ? sanitizePlainText(body.fullName, 120) : acc.fullName;
      const phone = body.phone !== undefined ? sanitizePlainText(body.phone, 40) : acc.phone;
      const occupation =
        body.occupation !== undefined ? sanitizePlainText(body.occupation, 120) : acc.occupation;
      const neighborhoodOrSchool =
        body.neighborhoodOrSchool !== undefined
          ? sanitizePlainText(body.neighborhoodOrSchool, 160)
          : acc.neighborhoodOrSchool;

      if (!fullName || fullName.length < 3 || !occupation || !neighborhoodOrSchool) {
        res.status(400).json({ error: 'Nombre, ocupación y barrio/institución son obligatorios.' });
        return;
      }

      let nextPasswordHash = acc.passwordHash;
      if (typeof body.newPassword === 'string' && body.newPassword.length > 0) {
        const currentPassword = String(body.currentPassword || '');
        if (!verifySecretHash(currentPassword, acc.passwordHash)) {
          res.status(400).json({ error: 'La contraseña actual no es correcta.' });
          return;
        }
        const pwdCheck = isStrongCitizenPassword(body.newPassword);
        if (!pwdCheck.ok) {
          res.status(400).json({ error: pwdCheck.error });
          return;
        }
        nextPasswordHash = hashPasswordScrypt(body.newPassword);
      }

      let nextPhotoUrl = acc.photoUrl;
      let nextPhotoMediaId = acc.photoMediaId;
      if (body.removePhoto === true) {
        if (acc.photoMediaId) {
          await db.delete(mediaFiles).where(eq(mediaFiles.id, acc.photoMediaId)).catch(() => undefined);
        }
        nextPhotoUrl = '';
        nextPhotoMediaId = '';
      } else if (typeof body.photoBase64 === 'string' && body.photoBase64.trim()) {
        const photoCheck = validateSafeAvatarBuffer(
          body.photoBase64,
          String(body.photoMimeType || 'image/jpeg')
        );
        if (!photoCheck.ok || !photoCheck.buffer || !photoCheck.mime) {
          res.status(400).json({ error: photoCheck.error || 'Foto inválida.' });
          return;
        }
        const newMediaId = newId('cphoto');
        await db.insert(mediaFiles).values({
          id: newMediaId,
          fileName: `citizen_avatar_${acc.uid}.jpg`,
          mimeType: photoCheck.mime,
          fileSize: photoCheck.buffer.length,
          contentBase64: photoCheck.buffer.toString('base64'),
          uploadedByUid: acc.uid,
        });
        if (acc.photoMediaId) {
          await db.delete(mediaFiles).where(eq(mediaFiles.id, acc.photoMediaId)).catch(() => undefined);
        }
        nextPhotoMediaId = newMediaId;
        nextPhotoUrl = `/api/citizen/media/${newMediaId}`;
      }

      await db
        .update(citizenAccounts)
        .set({
          fullName,
          phone,
          occupation,
          neighborhoodOrSchool,
          passwordHash: nextPasswordHash,
          photoUrl: nextPhotoUrl,
          photoMediaId: nextPhotoMediaId,
          updatedAt: new Date(),
        })
        .where(eq(citizenAccounts.uid, acc.uid));

      // Sincronizar nombre en casos activos del ciudadano
      if (fullName !== acc.fullName) {
        await db
          .update(citizenCases)
          .set({ citizenName: fullName })
          .where(eq(citizenCases.citizenUid, acc.uid));
      }

      const [updated] = await db
        .select()
        .from(citizenAccounts)
        .where(eq(citizenAccounts.uid, acc.uid))
        .limit(1);

      res.json({ ok: true, citizen: serializeCitizenAccount(updated || acc) });
    } catch (error) {
      console.error('PATCH /api/citizen/profile error:', error);
      res.status(500).json({ error: 'No se pudo actualizar tu perfil ciudadano.' });
    }
  });

  app.delete('/api/citizen/account', requireCitizenAuth, async (req: CitizenAuthedRequest, res) => {
    try {
      const acc = req.citizenAccount!;
      const password = String(req.body?.password || '');
      if (!verifySecretHash(password, acc.passwordHash)) {
        res.status(400).json({ error: 'Confirma tu contraseña actual para eliminar la cuenta.' });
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
            deletedAt: nowIso,
            updatedAt: new Date(),
          })
          .where(eq(citizenAccounts.uid, acc.uid)),
        db
          .update(citizenCases)
          .set({
            citizenName: `Ciudadano eliminado (${shortId})`,
            citizenEmail: '',
          })
          .where(eq(citizenCases.citizenUid, acc.uid)),
      ]);

      clearCitizenSessionCookie(req, res);
      res.json({ ok: true });
    } catch (error) {
      console.error('DELETE /api/citizen/account error:', error);
      res.status(500).json({ error: 'No fue posible eliminar tu cuenta.' });
    }
  });

  // 9. Foto privada del ciudadano (solo visible para el ciudadano dueño, Mesa Directiva o consejero asignado a su caso)
  app.get('/api/citizen/media/:id', async (req, res) => {
    try {
      const mediaId = String(req.params.id || '').trim();
      const [file] = await db
        .select()
        .from(mediaFiles)
        .where(eq(mediaFiles.id, mediaId))
        .limit(1);
      if (!file) {
        res.status(404).send('Archivo no encontrado');
        return;
      }

      let allowed = false;
      const citizen = await resolveCitizenSession(req);
      if (citizen && file.uploadedByUid === citizen.uid) {
        allowed = true;
      }

      if (!allowed) {
        const councilor = await resolveAuthUser(req);
        if (councilor) {
          if (isLeadershipTier(councilor.accessTier)) {
            allowed = true;
          } else {
            // Verificar si el consejero participa en algún caso ciudadano de esa persona
            const casesForCitizen = await db
              .select({ roomId: citizenCases.roomId })
              .from(citizenCases)
              .where(eq(citizenCases.citizenUid, file.uploadedByUid));
            if (casesForCitizen.length > 0) {
              const mem = await db
                .select({ roomId: chatMembers.roomId })
                .from(chatMembers)
                .where(
                  and(
                    eq(chatMembers.uid, councilor.uid),
                    inArray(
                      chatMembers.roomId,
                      casesForCitizen.map((c) => c.roomId)
                    )
                  )
                )
                .limit(1);
              if (mem.length > 0) allowed = true;
            }
          }
        }
      }

      if (!allowed) {
        res.status(403).send('Acceso restringido');
        return;
      }

      const buf = Buffer.from(file.contentBase64, 'base64');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, max-age=1800');
      res.setHeader('Content-Type', file.mimeType || 'image/jpeg');
      res.setHeader('Content-Length', String(buf.length));
      res.send(buf);
    } catch (error) {
      console.error('GET /api/citizen/media/:id error:', error);
      res.status(500).send('Error leyendo imagen');
    }
  });

  // 10. Casos / Mensajes Ciudadanos (Fase 2)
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

      // Marcar entregados automáticamente si aún no tienen deliveredAt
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
      const captchaCheck = await verifyHumanCaptcha({
        token: body.captchaToken,
        answer: body.captchaAnswer,
        turnstileResponse: body.turnstileResponse,
        honeypot: body.website || body.honeypot,
        remoteIp: ip,
      });
      if (!captchaCheck.ok) {
        res.status(400).json({ error: captchaCheck.error });
        return;
      }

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

      const initialBody = `[${category}] ${subject}\n\n${message}`;
      const preview = `${radicado}: ${subject}`.slice(0, 110);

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

      await db.insert(chatMessages).values({
        id: firstMsgId,
        roomId,
        senderUid: citizen.uid,
        senderType: 'citizen',
        kind: 'text',
        body: initialBody,
        replyToId: '',
        forwardedFrom: null,
        attachments: [],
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

      // También guardar espejo en contact_messages con su radicado para trazabilidad en Buzón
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

      // Notificar al consejero elegido o a la Mesa Directiva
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

  // Historial de mensajes de un caso del ciudadano autenticado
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

      // Marcar entregados mensajes de consejeros para este ciudadano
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

  // Polling ligero para el ciudadano en "Mis mensajes"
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

  // Marcar mensajes como vistos por el ciudadano (al entrar en viewport)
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

  // Enviar mensaje de seguimiento dentro de un caso abierto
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

  // Subida y descarga segura de adjuntos dentro de un caso ciudadano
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

      const magic = inspectAttachmentMagic(buffer, mimeType);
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

  // 11. Panel de moderación ciudadana (ESTRICTAMENTE Presidente, Vicepresidente o Secretario)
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
      if (nextStatus === 'aprobada' && !acc.emailVerified) {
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
          ? 'Aprobó/Reactivó cuenta ciudadana'
          : nextStatus === 'rechazada'
          ? 'Rechazó cuenta ciudadana'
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

  // 12. Configuración legal, plazos Ley 1755 y respuestas rápidas (Mesa Directiva)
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
        `Plazos ${daysGeneral}/${daysDocuments}/${daysConsultations} · Visto ciudadano: ${showSeenToCitizen ? 'Sí' : 'No'}`
      );

      const updated = await ensureCitizenPortalConfig();
      res.json({ ok: true, config: updated });
    } catch (error) {
      console.error('PUT /api/admin/citizen-config error:', error);
      res.status(500).json({ error: 'No fue posible guardar la configuración legal.' });
    }
  });
}
