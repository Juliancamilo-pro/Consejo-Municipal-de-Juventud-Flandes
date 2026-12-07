import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { db, ensureDatabaseTables } from '../db/index.ts';
import {
  actaComments,
  actaHearts,
  actas,
  actaViews,
  agendaEvents,
  agendaRsvps,
  allowedAccounts,
  attendanceHistory,
  attendanceRecords,
  auditLogs,
  callsSurveys,
  certificates,
  commissions,
  commissionTasks,
  commitments,
  contactMessages,
  customThemes,
  deptOversight,
  deptProposals,
  deptReports,
  documents,
  documentShares,
  galleryAlbums,
  galleryItems,
  grantedPermissions,
  ideasInbox,
  internalAnnouncements,
  issuedLetters,
  letterTemplates,
  newsEvents,
  notifications,
  permissionApprovalSteps,
  permissionRequests,
  portalSecurity,
  portalSettings,
  publicCouncilors,
  roleChangeHistory,
  rolePermissionOverrides,
  roleTerms,
  sessionAgendaProposals,
  sessions,
  spreadsheets,
  themeSchedules,
  users,
  voteReceipts,
  votes,
  workPlans,
} from '../db/schema.ts';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { resolveActiveThemeForDate } from '../lib/festiveThemes.ts';
import type { CustomFestiveTheme, DocumentAccessScope, ThemeScheduleEntry } from '../types/cmj.ts';
import { syncElectionsAndTransitionsIfNeeded } from './services/roleTransitions.ts';
import {
  ensureDefaultChatRoomsAndBackfill,
  getUserChatUnreadTotal,
} from './services/chatSync.ts';
import { ensureCitizenPortalConfig } from './services/citizenConfig.ts';
import { seedDefaultLetterTemplatesIfMissing } from './routes/letters.ts';
import {
  getInitialSecurityHashesFromEnvOrDefaults,
  hashEmail,
  hasEnvSessionSecret,
  isLeadershipTier,
  setRuntimeSessionSecret,
  verifySessionToken,
} from './security.ts';
import {
  getPermissionMeta,
  hasPermission,
  normalizeRoleLabel,
  resolveEffectivePermissions,
} from '../lib/permissions.ts';
import type {
  ActaEngagementSummary,
  AuditDiffSnapshot,
  AuditSeverity,
  BoardPositionRole,
  GrantedPermission,
  MajorityType,
  PermissionKey,
  PortalNotification,
  PrivateModule,
  PublicVoteSummary,
  RoleLabel,
  VoteKind,
  VoteMode,
  VotePublicVisibility,
  VoteScope,
  VoteStatus,
} from '../types/cmj.ts';

export const COOKIE_NAME = 'cmj_session';
export const CITIZEN_COOKIE_NAME = 'cmj_citizen_session';
export const INITIAL_PRESIDENT_BOOTSTRAP_UID = 'uid_presidente_bootstrap';
export const INITIAL_PRESIDENT_NAME = 'Juan Felipe Diaz Martinez';

export const STRUCTURAL_COMMISSIONS_BASE = [
  {
    id: 'comision-1',
    number: 1,
    name: 'Comisión 1 - Educación, Emprendimiento y Empleo',
    iconName: 'BookOpen',
    accentColor: '#2563EB',
    description:
      'Espacio de trabajo del Consejo Municipal de Juventudes de Flandes para fortalecer la educación, el emprendimiento y la empleabilidad juvenil.',
    objective:
      'Impulsar oportunidades de educación, emprendimiento juvenil y empleabilidad digna para los jóvenes de Flandes.',
    coordinatorName: 'Por asignar',
  },
  {
    id: 'comision-2',
    number: 2,
    name: 'Comisión 2 - Libertad Religiosa, Inclusión Social y Medio Ambiente',
    iconName: 'Leaf',
    accentColor: '#059669',
    description:
      'Espacio de articulación juvenil enfocado en libertad de conciencia y culto, inclusión social y sostenibilidad ambiental en el territorio.',
    objective:
      'Promover el respeto por la diversidad espiritual, la inclusión social sin barreras y el cuidado sostenible del ambiente en Flandes.',
    coordinatorName: 'Por asignar',
  },
  {
    id: 'comision-3',
    number: 3,
    name: 'Comisión 3 - Equidad de Género, Salud y Deporte',
    iconName: 'HeartPulse',
    accentColor: '#E11D48',
    description:
      'Espacio de seguimiento a equidad de género, salud integral, bienestar mental, actividad física y deporte juvenil en Flandes.',
    objective:
      'Fomentar la equidad de género, el bienestar físico y mental, y los escenarios deportivos y recreativos juveniles.',
    coordinatorName: 'Por asignar',
  },
  {
    id: 'comision-4',
    number: 4,
    name: 'Comisión 4 - Cultura, Turismo, Arte y Tecnologías de la Información',
    iconName: 'Sparkles',
    accentColor: '#0D9488',
    description:
      'Espacio dedicado al fomento artístico, patrimonio cultural, turismo juvenil y apropiación de tecnologías de la información.',
    objective:
      'Visibilizar el talento artístico, fortalecer el turismo local y acercar la apropiación tecnológica a la juventud flandense.',
    coordinatorName: 'Por asignar',
  },
  {
    id: 'comision-5',
    number: 5,
    name: 'Comisión 5 - Participación Política, Agendas Públicas y Liderazgo',
    iconName: 'Scale',
    accentColor: '#4F46E5',
    description:
      'Espacio de control social, incidencia en agendas públicas, participación democrática y formación de liderazgos juveniles en Flandes.',
    objective:
      'Consolidar el liderazgo juvenil, la incidencia en políticas públicas municipales y el control social transparente.',
    coordinatorName: 'Por asignar',
  },
];

export type AffiliationType = '' | 'partido' | 'fundacion' | 'independiente';

export interface AuthedUser {
  uid: string;
  email: string;
  accessTier: string;
  roleLabel: RoleLabel;
  commissionId: string;
  phone: string;
  active: boolean;
  verificado: boolean;
  verificadoAt: string;
  cargoDeclarado: string;
  coordDeclaradaPendiente: boolean;
  mustChangePassword: boolean;
  fullName: string;
  coordinatorCommissionIds: string[];
  grantedPermissions: GrantedPermission[];
  rolePermissionOverrides: Record<string, PermissionKey[]>;
  effectivePermissions: PermissionKey[];
}

export interface AuthedRequest extends Request {
  authUser?: AuthedUser;
}

export function isSafeUrl(url: unknown): boolean {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return true;
  if (trimmed.length > 2048) return false;
  return (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('/')
  );
}

export function normalizeAffiliationType(value: unknown): AffiliationType {
  if (value === 'partido' || value === 'fundacion' || value === 'independiente') {
    return value;
  }
  return '';
}

export function roleDefaultDisplayOrder(roleLabel: RoleLabel): number {
  if (roleLabel === 'Presidente') return 1;
  if (roleLabel === 'Vicepresidente') return 2;
  if (roleLabel === 'Secretario') return 3;
  if (roleLabel === 'Consejero Departamental') return 4;
  if (roleLabel === 'Administrador técnico') return 35;
  return 20;
}

export function newId(prefix = 'id'): string {
  return `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
}

export function parseCookies(header?: string): Record<string, string> {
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

function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  if (process.env.VERCEL === '1' || Boolean(process.env.VERCEL_ENV)) return true;
  const proto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  if (proto.includes('https')) return true;
  const origin = String(req.headers.origin || '').toLowerCase();
  if (origin.startsWith('https://')) return true;
  const referer = String(req.headers.referer || '').toLowerCase();
  return referer.startsWith('https://');
}

function isIframeContext(req: Request): boolean {
  const ctxHeader = String(req.headers['x-cmj-context'] || '').toLowerCase();
  if (ctxHeader === 'iframe') return true;
  if (ctxHeader === 'top') return false;
  return String(req.headers['sec-fetch-dest'] || '').toLowerCase() === 'iframe';
}

function buildCookieAttributes(req: Request, maxAgeSeconds: number): string {
  const https = isHttpsRequest(req);
  const inIframe = isIframeContext(req);
  const expires =
    maxAgeSeconds <= 0
      ? 'Thu, 01 Jan 1970 00:00:00 GMT'
      : new Date(Date.now() + maxAgeSeconds * 1000).toUTCString();

  if (https) {
    return `Path=/; HttpOnly; Secure; SameSite=None${inIframe ? '; Partitioned' : ''}; Max-Age=${maxAgeSeconds}; Expires=${expires}`;
  }
  return `Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAgeSeconds}; Expires=${expires}`;
}

export function setSessionCookie(req: Request, res: Response, token: string) {
  res.setHeader(
    'Set-Cookie',
    `${COOKIE_NAME}=${encodeURIComponent(token)}; ${buildCookieAttributes(req, 604800)}`
  );
}

export function clearSessionCookie(req: Request, res: Response) {
  res.setHeader('Set-Cookie', `${COOKIE_NAME}=; ${buildCookieAttributes(req, 0)}`);
}

export function setCitizenSessionCookie(req: Request, res: Response, token: string) {
  res.setHeader(
    'Set-Cookie',
    `${CITIZEN_COOKIE_NAME}=${encodeURIComponent(token)}; ${buildCookieAttributes(req, 604800)}`
  );
}

export function clearCitizenSessionCookie(req: Request, res: Response) {
  res.setHeader('Set-Cookie', `${CITIZEN_COOKIE_NAME}=; ${buildCookieAttributes(req, 0)}`);
}

export async function buildAuthedUserProfile(userRow: typeof users.$inferSelect): Promise<AuthedUser> {
  const [pubRows, coordComms, grantRows, overrideRows] = await Promise.all([
    db.select().from(publicCouncilors).where(eq(publicCouncilors.uid, userRow.uid)).limit(1),
    db.select({ id: commissions.id }).from(commissions).where(eq(commissions.coordinatorUid, userRow.uid)),
    db
      .select()
      .from(grantedPermissions)
      .where(and(eq(grantedPermissions.userUid, userRow.uid), eq(grantedPermissions.active, true))),
    db.select().from(rolePermissionOverrides),
  ]);

  const roleOverrides: Record<string, PermissionKey[]> = {};
  for (const row of overrideRows) {
    if (row.roleLabel && Array.isArray(row.permissions)) {
      roleOverrides[row.roleLabel] = row.permissions as PermissionKey[];
    }
  }

  const nowMs = Date.now();
  const activeGrants: GrantedPermission[] = [];
  for (const g of grantRows) {
    if (g.durationType === 'temporal' && g.expiresAt) {
      const exp = Date.parse(g.expiresAt);
      if (!Number.isNaN(exp) && exp <= nowMs) {
        await db
          .update(grantedPermissions)
          .set({ active: false })
          .where(eq(grantedPermissions.id, g.id))
          .catch(() => undefined);
        continue;
      }
    }
    activeGrants.push({
      id: g.id,
      requestId: g.requestId,
      userUid: g.userUid,
      userName: g.userName,
      userEmail: g.userEmail,
      permissionKey: g.permissionKey as PermissionKey,
      permissionLabel: g.permissionLabel,
      targetModule: g.targetModule,
      targetCommissionId: g.targetCommissionId || undefined,
      durationType: g.durationType as 'temporal' | 'permanente',
      expiresAt: g.expiresAt || undefined,
      active: g.active,
      revokedAt: g.revokedAt || undefined,
      revokedByUid: g.revokedByUid || undefined,
      revokedByName: g.revokedByName || undefined,
      revocationReason: g.revocationReason || undefined,
      grantedAt: g.grantedAt,
    });
  }

  const roleLabel = normalizeRoleLabel(userRow.roleLabel);
  const coordinatorCommissionIds = coordComms.map((c) => c.id);
  const effectivePermissions = resolveEffectivePermissions({
    roleLabel,
    active: userRow.active,
    coordinatorCommissionIds,
    grantedPermissions: activeGrants,
    rolePermissionOverrides: roleOverrides,
    nowMs,
  });

  return {
    uid: userRow.uid,
    email: userRow.email,
    accessTier: userRow.accessTier,
    roleLabel,
    commissionId: userRow.commissionId,
    phone: userRow.phone,
    active: userRow.active,
    verificado: Boolean(userRow.verificado),
    verificadoAt: userRow.verificadoAt || '',
    cargoDeclarado: userRow.cargoDeclarado || '',
    coordDeclaradaPendiente: Boolean(userRow.coordDeclaradaPendiente),
    mustChangePassword: userRow.mustChangePassword,
    fullName: pubRows[0]?.fullName || userRow.email.split('@')[0] || 'Consejero CMJ',
    coordinatorCommissionIds,
    grantedPermissions: activeGrants,
    rolePermissionOverrides: roleOverrides,
    effectivePermissions,
  };
}

export async function expireOutdatedGrantedPermissions(): Promise<void> {
  try {
    const activeTemporal = await db
      .select()
      .from(grantedPermissions)
      .where(and(eq(grantedPermissions.active, true), eq(grantedPermissions.durationType, 'temporal')));

    const nowMs = Date.now();
    for (const g of activeTemporal) {
      if (!g.expiresAt) continue;
      const expMs = Date.parse(g.expiresAt);
      if (!Number.isNaN(expMs) && expMs <= nowMs) {
        await db
          .update(grantedPermissions)
          .set({ active: false })
          .where(eq(grantedPermissions.id, g.id));
      }
    }
  } catch (err) {
    console.error('Expire outdated grants error:', err);
  }
}

export async function resolveAuthUser(req: Request): Promise<AuthedUser | null> {
  const authHeader = req.headers.authorization;
  let token = '';
  let usedCookie = false;

  if (authHeader && authHeader.startsWith('Bearer ')) {
    token = authHeader.slice('Bearer '.length).trim();
  } else {
    const cookies = parseCookies(req.headers.cookie);
    if (cookies[COOKIE_NAME]) {
      token = cookies[COOKIE_NAME];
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

  const payload = verifySessionToken(token);
  if (!payload) return null;

  const [u] = await db.select().from(users).where(eq(users.uid, payload.uid)).limit(1);
  if (!u || !u.active) return null;

  return buildAuthedUserProfile(u);
}

export function userHasPermission(
  user: AuthedUser,
  permission: PermissionKey,
  targetCommissionId?: string
): boolean {
  return hasPermission(
    {
      roleLabel: user.roleLabel,
      active: user.active,
      coordinatorCommissionIds: user.coordinatorCommissionIds,
      grantedPermissions: user.grantedPermissions,
      rolePermissionOverrides: user.rolePermissionOverrides,
      effectivePermissions: user.effectivePermissions,
    },
    permission,
    targetCommissionId
  );
}

export function sendPermissionDenied(
  res: Response,
  permission: PermissionKey,
  commissionId?: string,
  customMessage?: string
) {
  const meta = getPermissionMeta(permission);
  res.status(403).json({
    error: customMessage || 'No tienes permiso para esta acción. Puedes solicitarlo aquí',
    code: 'PERMISSION_DENIED_REQUESTABLE',
    requiredPermission: permission,
    permissionLabel: meta.label,
    targetModule: meta.module,
    requestable: meta.requestable,
    commissionId: commissionId || '',
  });
}

export function requirePermission(permission: PermissionKey) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.authUser || !userHasPermission(req.authUser, permission)) {
      sendPermissionDenied(res, permission);
      return;
    }
    next();
  };
}

export async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  try {
    const user = await resolveAuthUser(req);
    if (!user) {
      res.status(401).json({ error: 'Sesión no válida o expirada. Inicia sesión nuevamente.' });
      return;
    }
    req.authUser = user;
    next();
  } catch (error) {
    console.error('Auth verification error:', error);
    res.status(500).json({ error: 'No fue posible verificar la sesión.' });
  }
}

export function requireLeader(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.authUser || !isLeadershipTier(req.authUser.accessTier)) {
    res.status(403).json({
      error: 'Esta acción está reservada para Presidencia, Vicepresidencia o Secretaría.',
    });
    return;
  }
  next();
}

export function computeAuditEntryHash(input: {
  prevHash: string;
  id: string;
  actorUid: string;
  actorName: string;
  actorRoleLabel: string;
  action: string;
  module: string;
  targetTitle: string;
  severity: AuditSeverity;
  diffJson?: AuditDiffSnapshot | null;
}): string {
  return crypto
    .createHash('sha256')
    .update(
      JSON.stringify({
        prevHash: input.prevHash || 'GENESIS',
        id: input.id,
        actorUid: input.actorUid,
        actorName: input.actorName,
        actorRoleLabel: input.actorRoleLabel,
        action: input.action,
        module: input.module,
        targetTitle: input.targetTitle,
        severity: input.severity || 'info',
        diffJson: input.diffJson || null,
      })
    )
    .digest('hex');
}

export async function logServerAudit(
  actor: Pick<AuthedUser, 'uid' | 'fullName' | 'roleLabel'>,
  action: string,
  module: string,
  targetTitle: string,
  options?: {
    severity?: AuditSeverity;
    diff?: AuditDiffSnapshot;
  }
) {
  try {
    const id = newId('audit');
    const cleanAction = action.slice(0, 180);
    const cleanModule = module.slice(0, 80);
    const cleanTarget = targetTitle.slice(0, 180);
    const severity: AuditSeverity =
      options?.severity === 'warning' || options?.severity === 'critical' ? options.severity : 'info';
    const diffJson: AuditDiffSnapshot | null = options?.diff || null;

    const [latest] = await db
      .select({ entryHash: auditLogs.entryHash })
      .from(auditLogs)
      .orderBy(desc(auditLogs.createdAt))
      .limit(1);
    const prevHash = latest?.entryHash || 'GENESIS';
    const entryHash = computeAuditEntryHash({
      prevHash,
      id,
      actorUid: actor.uid,
      actorName: actor.fullName,
      actorRoleLabel: actor.roleLabel,
      action: cleanAction,
      module: cleanModule,
      targetTitle: cleanTarget,
      severity,
      diffJson,
    });

    await db.insert(auditLogs).values({
      id,
      actorUid: actor.uid,
      actorName: actor.fullName,
      actorRoleLabel: actor.roleLabel,
      action: cleanAction,
      module: cleanModule,
      targetTitle: cleanTarget,
      severity,
      diffJson,
      prevHash,
      entryHash,
    });
  } catch (err) {
    console.error('Server audit log error:', err);
  }
}

export async function computeActaEngagementSummaries(
  actaIds: string[],
  viewerVoterKey?: string | null,
  canInteract = false,
  viewerActorType?: 'councilor' | 'citizen'
): Promise<Record<string, ActaEngagementSummary>> {
  const result: Record<string, ActaEngagementSummary> = {};
  if (!actaIds.length) return result;

  const [viewCounts, heartCounts, commentCounts, myHearts, allowRows] = await Promise.all([
    db
      .select({ actaId: actaViews.actaId, count: sql<number>`count(*)::int` })
      .from(actaViews)
      .where(inArray(actaViews.actaId, actaIds))
      .groupBy(actaViews.actaId),
    db
      .select({ actaId: actaHearts.actaId, count: sql<number>`count(*)::int` })
      .from(actaHearts)
      .where(inArray(actaHearts.actaId, actaIds))
      .groupBy(actaHearts.actaId),
    db
      .select({ actaId: actaComments.actaId, count: sql<number>`count(*)::int` })
      .from(actaComments)
      .where(and(inArray(actaComments.actaId, actaIds), eq(actaComments.status, 'visible')))
      .groupBy(actaComments.actaId),
    viewerVoterKey
      ? db
          .select({ actaId: actaHearts.actaId })
          .from(actaHearts)
          .where(and(inArray(actaHearts.actaId, actaIds), eq(actaHearts.voterKey, viewerVoterKey)))
      : Promise.resolve([]),
    db
      .select({ id: actas.id, allowComments: actas.allowComments })
      .from(actas)
      .where(inArray(actas.id, actaIds)),
  ]);

  const vMap = new Map(viewCounts.map((r) => [r.actaId, Number(r.count || 0)]));
  const hMap = new Map(heartCounts.map((r) => [r.actaId, Number(r.count || 0)]));
  const cMap = new Map(commentCounts.map((r) => [r.actaId, Number(r.count || 0)]));
  const myHeartSet = new Set(myHearts.map((r) => r.actaId));
  const allowMap = new Map(allowRows.map((r) => [r.id, r.allowComments !== false]));

  for (const id of actaIds) {
    result[id] = {
      actaId: id,
      views: vMap.get(id) || 0,
      hearts: hMap.get(id) || 0,
      commentsCount: cMap.get(id) || 0,
      viewerHasHearted: myHeartSet.has(id),
      canInteract,
      viewerActorType,
      allowComments: allowMap.get(id) ?? true,
    };
  }
  return result;
}

export async function createPortalNotification(input: {
  userUid: string;
  type: PortalNotification['type'];
  title: string;
  message: string;
  linkModule?: PrivateModule | 'ciudadano';
  relatedId?: string;
}) {
  if (!input.userUid) return;
  try {
    await db.insert(notifications).values({
      id: newId('notif'),
      userUid: input.userUid,
      type: input.type,
      title: input.title.slice(0, 160),
      message: input.message.slice(0, 600),
      linkModule: input.linkModule || '',
      relatedId: input.relatedId || '',
      read: false,
    });
  } catch (err) {
    console.error('Create portal notification error:', err);
  }
}

export async function syncPendingReminders48h() {
  try {
    const thresholdMs = Date.now() - 48 * 60 * 60 * 1000;
    const pendingSteps = await db
      .select()
      .from(permissionApprovalSteps)
      .where(eq(permissionApprovalSteps.status, 'pendiente'));

    if (!pendingSteps.length) return;

    const allRequests = await db.select().from(permissionRequests);
    const reqMap = new Map(allRequests.map((r) => [r.id, r]));

    for (const step of pendingSteps) {
      if (step.reminderSentAt) continue;
      const reqRecord = reqMap.get(step.requestId);
      if (!reqRecord || reqRecord.currentStepOrder !== step.stepOrder) continue;
      const refTime = new Date(reqRecord.updatedAt || reqRecord.createdAt).getTime();
      if (Number.isNaN(refTime) || refTime > thresholdMs) continue;

      const targetUids: string[] = [];
      if (step.expectedApproverUid) {
        targetUids.push(step.expectedApproverUid);
      } else {
        const roleUsers = await db
          .select({ uid: users.uid })
          .from(users)
          .where(and(eq(users.roleLabel, step.approverRole), eq(users.active, true)));
        for (const ru of roleUsers) targetUids.push(ru.uid);
      }

      const nowIso = new Date().toISOString();
      await db
        .update(permissionApprovalSteps)
        .set({ reminderSentAt: nowIso })
        .where(eq(permissionApprovalSteps.id, step.id));

      for (const uid of targetUids) {
        if (uid === reqRecord.requesterUid) continue;
        await createPortalNotification({
          userUid: uid,
          type: 'permiso_recordatorio_48h',
          title: `Recordatorio (+48h): Solicitud pendiente de ${step.approverRole}`,
          message: `La solicitud de ${reqRecord.requesterName} para "${reqRecord.permissionLabel}" lleva más de 48 horas esperando tu decisión.`,
          linkModule: 'permisos',
          relatedId: reqRecord.id,
        });
      }
    }
  } catch (err) {
    console.error('48h reminder sync error:', err);
  }
}

let structureInitPromise: Promise<void> | null = null;

async function syncSharedSessionSecret() {
  if (hasEnvSessionSecret()) return;
  const [existingKey] = await db
    .select()
    .from(portalSecurity)
    .where(eq(portalSecurity.id, 'session_key'))
    .limit(1);

  if (existingKey?.inviteCodeHash && existingKey.inviteCodeHash.length >= 32) {
    setRuntimeSessionSecret(existingKey.inviteCodeHash);
    return;
  }

  const generated = crypto.randomBytes(32).toString('hex');
  await db
    .insert(portalSecurity)
    .values({
      id: 'session_key',
      inviteCodeHash: generated,
      initialPasswordHash: 'hmac-sha256',
      updatedByUid: 'system',
    })
    .onConflictDoNothing();

  const [storedKey] = await db
    .select()
    .from(portalSecurity)
    .where(eq(portalSecurity.id, 'session_key'))
    .limit(1);
  if (storedKey?.inviteCodeHash) {
    setRuntimeSessionSecret(storedKey.inviteCodeHash);
  }
}

export async function ensureMinimalStructure() {
  if (structureInitPromise) {
    return structureInitPromise;
  }

  structureInitPromise = (async () => {
    try {
      await ensureDatabaseTables();
      await syncSharedSessionSecret();

      const existingSec = await db
        .select()
        .from(portalSecurity)
        .where(eq(portalSecurity.id, 'main'))
        .limit(1);
      if (!existingSec.length) {
        const defaults = getInitialSecurityHashesFromEnvOrDefaults();
        await db
          .insert(portalSecurity)
          .values({
            id: 'main',
            inviteCodeHash: defaults.inviteCodeHash,
            initialPasswordHash: defaults.initialPasswordHash,
            updatedByUid: 'system',
          })
          .onConflictDoNothing();
      }

      const existingSettings = await db
        .select()
        .from(portalSettings)
        .where(eq(portalSettings.id, 'site_content'))
        .limit(1);
      if (!existingSettings.length) {
        await db
          .insert(portalSettings)
          .values({
            id: 'site_content',
            heroTitle: 'Consejo Municipal de Juventudes de Flandes',
            heroSubtitle:
              'Participación, control social e iniciativas juveniles en Flandes, Tolima.',
            heroImageUrl: '',
            heroStoragePath: '',
            aboutText: '',
            missionText: '',
            visionText: '',
            contactEmail: '',
            contactAddress: 'Flandes, Tolima, Colombia',
            activeTheme: 'default',
          })
          .onConflictDoNothing();
      }

      const existingComms = await db.select().from(commissions);
      const existingCommMap = new Map(existingComms.map((row) => [row.id, row]));
      for (const c of STRUCTURAL_COMMISSIONS_BASE) {
        const cur = existingCommMap.get(c.id);
        if (!cur) {
          await db
            .insert(commissions)
            .values({
              id: c.id,
              number: c.number,
              name: c.name,
              iconName: c.iconName,
              accentColor: c.accentColor,
              coverUrl: '',
              storagePath: '',
              description: c.description,
              objective: c.objective,
              goals: [],
              coordinatorName: c.coordinatorName,
              coordinatorUid: '',
              workPlanSummary: '',
            })
            .onConflictDoNothing();
        } else if (cur.name !== c.name || !cur.objective) {
          await db
            .update(commissions)
            .set({
              name: c.name,
              objective: cur.objective || c.objective,
              updatedAt: new Date(),
            })
            .where(eq(commissions.id, c.id));
          if (cur.name !== c.name) {
            await db
              .update(publicCouncilors)
              .set({ commissionName: c.name, updatedAt: new Date() })
              .where(eq(publicCouncilors.commissionId, c.id));
          }
        }
      }

      const allUsers = await db.select().from(users);
      if (allUsers.length > 0) {
        const allPubs = await db.select().from(publicCouncilors);
        const pubByUid = new Map(allPubs.map((p) => [p.uid, p]));
        for (const u of allUsers) {
          const pub = pubByUid.get(u.uid);
          if (pub && (!pub.email || (!pub.phone && u.phone))) {
            await db
              .update(publicCouncilors)
              .set({
                email: pub.email || u.email,
                phone: pub.phone || u.phone || '',
              })
              .where(eq(publicCouncilors.uid, u.uid));
          }
          if (u.uid === 'uid_secretario_bootstrap' && !u.verificado) {
            const nowIso = new Date().toISOString();
            await db
              .update(users)
              .set({ verificado: true, verificadoAt: nowIso })
              .where(eq(users.uid, u.uid));
            if (pub) {
              await db
                .update(publicCouncilors)
                .set({ verificado: true, verificadoAt: nowIso })
                .where(eq(publicCouncilors.uid, u.uid));
            }
          }
        }
      }

      const [presUsers, presPubs, presTerms] = await Promise.all([
        db.select({ uid: users.uid }).from(users).where(eq(users.roleLabel, 'Presidente')).limit(1),
        db
          .select()
          .from(publicCouncilors)
          .where(eq(publicCouncilors.roleLabel, 'Presidente')),
        db.select().from(roleTerms).where(eq(roleTerms.roleLabel, 'Presidente')),
      ]);

      const hasNonBootstrapPresTerm = presTerms.some((t) => t.id !== 'term_presidente_bootstrap');

      if (presUsers.length === 0 && !hasNonBootstrapPresTerm) {
        const currentPubs = await db.select().from(publicCouncilors);
        const existingRealJuanFelipe = currentPubs.find(
          (p) =>
            p.uid !== INITIAL_PRESIDENT_BOOTSTRAP_UID &&
            p.active &&
            p.fullName.trim().toLowerCase() === INITIAL_PRESIDENT_NAME.toLowerCase()
        );

        const [realUser] = existingRealJuanFelipe
          ? await db
              .select()
              .from(users)
              .where(eq(users.uid, existingRealJuanFelipe.uid))
              .limit(1)
          : [];

        const nowIso = new Date().toISOString();

        if (existingRealJuanFelipe && realUser) {
          const verAt = realUser.verificadoAt || existingRealJuanFelipe.verificadoAt || nowIso;
          await db
            .update(users)
            .set({
              roleLabel: 'Presidente',
              accessTier: 'tier_1_pres',
              verificado: true,
              verificadoAt: verAt,
              cargoDeclarado: realUser.cargoDeclarado || 'Presidente',
              updatedAt: new Date(),
            })
            .where(eq(users.uid, realUser.uid));

          await db
            .update(allowedAccounts)
            .set({
              roleLabel: 'Presidente',
              accessTier: 'tier_1_pres',
              updatedAt: new Date(),
            })
            .where(eq(allowedAccounts.emailHash, hashEmail(realUser.email)));

          await db
            .update(publicCouncilors)
            .set({
              roleLabel: 'Presidente',
              displayOrder: 1,
              verificado: true,
              verificadoAt: verAt,
              cargoDeclarado: existingRealJuanFelipe.cargoDeclarado || 'Presidente',
              updatedAt: new Date(),
            })
            .where(eq(publicCouncilors.uid, realUser.uid));

          const existingBootstrapTerm = presTerms.find(
            (t) => t.id === 'term_presidente_bootstrap'
          );
          if (existingBootstrapTerm) {
            await db
              .update(roleTerms)
              .set({
                councilorUid: realUser.uid,
                councilorName: existingRealJuanFelipe.fullName,
                status: 'vigente',
                updatedAt: new Date(),
              })
              .where(eq(roleTerms.id, 'term_presidente_bootstrap'));
          } else {
            await db
              .insert(roleTerms)
              .values({
                id: 'term_presidente_bootstrap',
                councilorUid: realUser.uid,
                councilorName: existingRealJuanFelipe.fullName,
                roleLabel: 'Presidente',
                commissionId: '',
                status: 'vigente',
                startDate: nowIso,
                endDate: '',
                electedByVoteId: '',
                previousTermId: '',
                handoverNotes: 'Presidencia actual registrada en la plataforma CMJ.',
                createdByUid: 'system',
              })
              .onConflictDoNothing();
          }

          await db
            .delete(publicCouncilors)
            .where(eq(publicCouncilors.uid, INITIAL_PRESIDENT_BOOTSTRAP_UID));
        } else if (presPubs.length === 0 && presTerms.length === 0) {
          await db
            .insert(publicCouncilors)
            .values({
              id: INITIAL_PRESIDENT_BOOTSTRAP_UID,
              uid: INITIAL_PRESIDENT_BOOTSTRAP_UID,
              fullName: INITIAL_PRESIDENT_NAME,
              roleLabel: 'Presidente',
              commissionId: '',
              commissionName: 'Mesa Directiva CMJ',
              affiliationType: '',
              affiliationName: '',
              email: '',
              phone: '',
              bio: 'Presidente del Consejo Municipal de Juventudes de Flandes, Tolima.',
              photoUrl: '',
              storagePath: '',
              active: true,
              verificado: true,
              verificadoAt: nowIso,
              cargoDeclarado: 'Presidente',
              displayOrder: 1,
            })
            .onConflictDoNothing();

          await db
            .insert(roleTerms)
            .values({
              id: 'term_presidente_bootstrap',
              councilorUid: INITIAL_PRESIDENT_BOOTSTRAP_UID,
              councilorName: INITIAL_PRESIDENT_NAME,
              roleLabel: 'Presidente',
              commissionId: '',
              status: 'vigente',
              startDate: nowIso,
              endDate: '',
              electedByVoteId: '',
              previousTermId: '',
              handoverNotes: 'Presidencia actual registrada en la plataforma CMJ.',
              createdByUid: 'system',
            })
            .onConflictDoNothing();
        }
      }

      await Promise.all([ensureDefaultChatRoomsAndBackfill(), ensureCitizenPortalConfig()]);
    } catch (error) {
      structureInitPromise = null;
      throw error;
    }
  })();

  return structureInitPromise;
}

export async function getSecurityRecord() {
  await ensureMinimalStructure();
  const [sec] = await db
    .select()
    .from(portalSecurity)
    .where(eq(portalSecurity.id, 'main'))
    .limit(1);
  return sec;
}

let lastHousekeepingAt = 0;

export async function buildPrivatePayload(user: AuthedUser) {
  await ensureMinimalStructure();

  await syncElectionsAndTransitionsIfNeeded().catch((e) =>
    console.error('Passive transition sync error:', e)
  );

  const now = Date.now();
  if (now - lastHousekeepingAt > 90_000) {
    lastHousekeepingAt = now;
    await Promise.all([
      syncPendingReminders48h().catch((e) => console.error('Reminder sync error:', e)),
      expireOutdatedGrantedPermissions().catch((e) => console.error('Grant expiration error:', e)),
      seedDefaultLetterTemplatesIfMissing().catch((e) => console.error('Seed templates error:', e)),
    ]);
  }

  const canViewUsers = userHasPermission(user, 'usuarios.ver');
  const canViewBuzon = userHasPermission(user, 'buzon.ver');
  const canViewAudit = userHasPermission(user, 'auditoria.ver');
  const canViewDept =
    userHasPermission(user, 'departamental.ver') ||
    userHasPermission(user, 'departamental.publicacion_aprobar');
  const isApproverOrLeader =
    isLeadershipTier(user.accessTier) ||
    userHasPermission(user, 'permisos.aprobar_presidencia') ||
    userHasPermission(user, 'permisos.aprobar_vicepresidencia') ||
    userHasPermission(user, 'permisos.aprobar_secretaria') ||
    userHasPermission(user, 'permisos.revocar');

  const [
    settingsRows,
    commRows,
    taskRows,
    pubRows,
    privUserRows,
    newsRows,
    galleryRows,
    albumRows,
    docRows,
    surveyRows,
    contactRows,
    sessionRows,
  ] = await Promise.all([
    db.select().from(portalSettings).where(eq(portalSettings.id, 'site_content')).limit(1),
    db.select().from(commissions),
    db.select().from(commissionTasks),
    db.select().from(publicCouncilors),
    canViewUsers ? db.select().from(users) : db.select().from(users).where(eq(users.uid, user.uid)),
    db.select().from(newsEvents).orderBy(desc(newsEvents.createdAt)),
    db.select().from(galleryItems).orderBy(desc(galleryItems.createdAt)),
    db.select().from(galleryAlbums).orderBy(desc(galleryAlbums.createdAt)),
    db.select().from(documents).orderBy(desc(documents.createdAt)),
    db.select().from(callsSurveys).orderBy(desc(callsSurveys.createdAt)),
    canViewBuzon
      ? db.select().from(contactMessages).orderBy(desc(contactMessages.createdAt))
      : Promise.resolve([]),
    db.select().from(sessions).orderBy(desc(sessions.createdAt)),
  ]);

  const [
    attendanceRecordRows,
    attendanceHistoryRows,
    agendaPropRows,
    actaRows,
    voteRows,
    commitmentRows,
    ideaRows,
    auditRows,
    tplRows,
    workPlanRows,
    permRequestRows,
    permStepRows,
  ] = await Promise.all([
    db.select().from(attendanceRecords).orderBy(desc(attendanceRecords.updatedAt)),
    db.select().from(attendanceHistory).orderBy(desc(attendanceHistory.createdAt)).limit(300),
    db.select().from(sessionAgendaProposals).orderBy(desc(sessionAgendaProposals.createdAt)),
    db.select().from(actas).orderBy(desc(actas.year), desc(actas.createdAt)),
    db.select().from(votes).orderBy(desc(votes.createdAt)),
    db.select().from(commitments).orderBy(desc(commitments.createdAt)),
    db.select().from(ideasInbox).orderBy(desc(ideasInbox.createdAt)),
    canViewAudit
      ? db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(150)
      : Promise.resolve([]),
    db.select().from(letterTemplates),
    db.select().from(workPlans),
    db.select().from(permissionRequests).orderBy(desc(permissionRequests.createdAt)),
    db.select().from(permissionApprovalSteps),
  ]);

  const [
    grantRows,
    notifRows,
    deptProposalRows,
    deptOversightRows,
    deptReportRows,
    roleTermRows,
    themeScheduleRows,
    customThemeRows,
    roleOverrideRows,
    roleHistoryRows,
    chatUnreadTotal,
    announcementRows,
    certificateRows,
    spreadsheetRows,
    issuedLetterRows,
    docShareRows,
    agendaEventRows,
    agendaRsvpRows,
    myVoteReceiptRows,
  ] = await Promise.all([
    canViewUsers || isApproverOrLeader
      ? db.select().from(grantedPermissions).orderBy(desc(grantedPermissions.grantedAt))
      : db
          .select()
          .from(grantedPermissions)
          .where(eq(grantedPermissions.userUid, user.uid))
          .orderBy(desc(grantedPermissions.grantedAt)),
    db
      .select()
      .from(notifications)
      .where(eq(notifications.userUid, user.uid))
      .orderBy(desc(notifications.createdAt))
      .limit(80),
    canViewDept
      ? db.select().from(deptProposals).orderBy(desc(deptProposals.createdAt))
      : Promise.resolve([]),
    canViewDept
      ? db.select().from(deptOversight).orderBy(desc(deptOversight.createdAt))
      : Promise.resolve([]),
    canViewDept
      ? db.select().from(deptReports).orderBy(desc(deptReports.createdAt))
      : Promise.resolve([]),
    db.select().from(roleTerms).orderBy(desc(roleTerms.createdAt)),
    db.select().from(themeSchedules).orderBy(desc(themeSchedules.priority), desc(themeSchedules.createdAt)),
    db.select().from(customThemes).orderBy(desc(customThemes.createdAt)),
    db.select().from(rolePermissionOverrides),
    db.select().from(roleChangeHistory).orderBy(desc(roleChangeHistory.createdAt)).limit(100),
    getUserChatUnreadTotal(user.uid),
    db.select().from(internalAnnouncements).orderBy(desc(internalAnnouncements.createdAt)).limit(120),
    db.select().from(certificates).orderBy(desc(certificates.issuedAt)),
    db.select().from(spreadsheets).orderBy(desc(spreadsheets.updatedAt)),
    db.select().from(issuedLetters).orderBy(desc(issuedLetters.createdAt)).limit(200),
    db.select().from(documentShares).orderBy(desc(documentShares.createdAt)).limit(200),
    db.select().from(agendaEvents).orderBy(desc(agendaEvents.dateIso)),
    db.select().from(agendaRsvps),
    db
      .select({
        voteId: voteReceipts.voteId,
        receiptCode: voteReceipts.receiptCode,
        castAt: voteReceipts.castAt,
      })
      .from(voteReceipts)
      .where(eq(voteReceipts.voterUid, user.uid)),
  ]);

  const myReceiptByVoteId = new Map(
    myVoteReceiptRows.map((r) => [r.voteId, { receiptCode: r.receiptCode, castAt: r.castAt }])
  );

  const activeActaRows = actaRows.filter((a) => !a.deletedAt);

  const actaEngagementMap = await computeActaEngagementSummaries(
    activeActaRows.map((a) => a.id),
    `uid:${user.uid}`,
    true,
    'councilor'
  );

  const visibleDocuments = docRows.filter((doc) => {
    if (isLeadershipTier(user.accessTier) || doc.uploadedByUid === user.uid) return true;
    if (doc.status === 'papelera') return false;
    const scope = (doc.accessScope || (doc.visibility === 'publico' ? 'publico' : 'todos_consejeros')) as DocumentAccessScope;
    if (scope === 'publico' || scope === 'todos_consejeros') return true;
    if (scope === 'directiva') return false;
    if (scope === 'comision') {
      const allowed = Array.isArray(doc.allowedCommissionIds) ? doc.allowedCommissionIds : [];
      if (
        doc.commissionId &&
        (doc.commissionId === user.commissionId || user.coordinatorCommissionIds.includes(doc.commissionId))
      ) {
        return true;
      }
      return allowed.some(
        (cid) => cid === user.commissionId || user.coordinatorCommissionIds.includes(cid)
      );
    }
    return false;
  });
  const visibleDocIds = new Set(visibleDocuments.map((d) => d.id));
  const visibleDocShares = docShareRows.filter((s) => visibleDocIds.has(s.documentId));

  const canManageSurveys = isLeadershipTier(user.accessTier) || userHasPermission(user, 'encuestas.crear');
  const visibleAnnouncements = announcementRows.filter((a) => {
    if (canManageSurveys || a.authorUid === user.uid) return true;
    if (a.audienceType === 'todos') return true;
    if (a.audienceType === 'mesa') return isLeadershipTier(user.accessTier);
    if (a.audienceType === 'comision') {
      return (
        a.audienceTargetId === user.commissionId ||
        user.coordinatorCommissionIds.includes(a.audienceTargetId)
      );
    }
    return false;
  });

  const canManageCerts = isLeadershipTier(user.accessTier) || userHasPermission(user, 'plan_trabajo.crear');
  const visibleCertificates = canManageCerts
    ? certificateRows
    : certificateRows.filter((c) => c.recipientUid === user.uid);

  const rawSettings = settingsRows[0] || null;
  const typedSchedules = themeScheduleRows as ThemeScheduleEntry[];
  const typedCustomThemes = customThemeRows as CustomFestiveTheme[];
  const resolvedTheme = resolveActiveThemeForDate({
    settings: rawSettings
      ? {
          activeTheme: rawSettings.activeTheme,
          themeMode: (rawSettings.themeMode as 'manual' | 'auto' | 'programado') || 'manual',
          showThemeCountdown: rawSettings.showThemeCountdown ?? true,
        }
      : null,
    schedules: typedSchedules,
    customThemes: typedCustomThemes,
  });

  const sortedGallery = [...galleryRows].sort((a, b) => {
    const orderDiff = (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
    if (orderDiff !== 0) return orderDiff;
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  });

  // Filtrar solicitudes si el usuario no es aprobador ni está delegado en ningún paso
  const delegatedReqIds = new Set(
    permStepRows.filter((s) => s.expectedApproverUid === user.uid).map((s) => s.requestId)
  );
  const visibleRequests = isApproverOrLeader
    ? permRequestRows
    : permRequestRows.filter((r) => r.requesterUid === user.uid || delegatedReqIds.has(r.id));
  const visibleReqIds = new Set(visibleRequests.map((r) => r.id));
  const visibleSteps = permStepRows.filter((s) => visibleReqIds.has(s.requestId));

  const roleOverridesMap: Record<string, PermissionKey[]> = {};
  for (const r of roleOverrideRows) {
    if (r.roleLabel && Array.isArray(r.permissions)) {
      roleOverridesMap[r.roleLabel] = r.permissions as PermissionKey[];
    }
  }

  return {
    settings: rawSettings
      ? {
          ...rawSettings,
          themeMode: (rawSettings.themeMode as 'manual' | 'auto' | 'programado') || 'manual',
          showThemeCountdown: rawSettings.showThemeCountdown ?? true,
          resolvedTheme,
        }
      : null,
    themeSchedules: typedSchedules,
    customThemes: typedCustomThemes,
    commissions: commRows.sort((a, b) => a.number - b.number),
    commissionTasks: taskRows,
    publicCouncilors: pubRows,
    privateCouncilors: privUserRows.map((u) => ({
      uid: u.uid,
      email: u.email,
      phone: u.phone,
      accessTier: u.accessTier,
      roleLabel: u.roleLabel,
      commissionId: u.commissionId,
      active: u.active,
      suspensionReason: u.suspensionReason || '',
      verificado: Boolean(u.verificado),
      verificadoAt: u.verificadoAt || '',
      cargoDeclarado: u.cargoDeclarado || '',
      coordDeclaradaPendiente: Boolean(u.coordDeclaradaPendiente),
      coordDeclaradaComisionId: u.coordDeclaradaComisionId || '',
      documentNumber: u.documentNumber || '',
      neighborhood: u.neighborhood || '',
      birthDate: u.birthDate || '',
      mustChangePassword: u.mustChangePassword,
      createdAt: u.createdAt,
      updatedAt: u.updatedAt,
    })),
    newsEvents: newsRows,
    galleryItems: sortedGallery,
    galleryAlbums: albumRows,
    documents: visibleDocuments,
    documentShares: visibleDocShares,
    spreadsheets: spreadsheetRows,
    issuedLetters: issuedLetterRows,
    callsSurveys: surveyRows,
    contactMessages: contactRows,
    sessions: sessionRows,
    attendanceRecords: attendanceRecordRows,
    attendanceHistory: attendanceHistoryRows,
    sessionAgendaProposals: agendaPropRows,
    actas: activeActaRows,
    actaEngagementMap,
    agendaEvents: agendaEventRows,
    agendaRsvps: agendaRsvpRows,
    votes: voteRows.map((v) => {
      const myReceipt = myReceiptByVoteId.get(v.id);
      const isOpenOrScheduled = v.status === 'abierta' || v.status === 'programada';
      const hideOpenTallies =
        isOpenOrScheduled &&
        (v.kind === 'eleccion_mesa_directiva' ||
          v.kind === 'eleccion_cargo' ||
          v.voteMode === 'secreto');

      if (hideOpenTallies) {
        return {
          ...v,
          tallies: {},
          boardTallies: {},
          nominalBallots: {},
          boardNominalBallots: {},
          winnerUid: '',
          winnerName: '',
          tiedCandidateUids: [],
          resultSummary:
            v.status === 'programada'
              ? 'Votación programada'
              : `${Array.isArray(v.voterUids) ? v.voterUids.length : 0}/${v.quorumRequired || 1} votos registrados (resultados reservados hasta el cierre oficial)`,
          ...(myReceipt ? { myReceipt } : {}),
        };
      }

      if (v.voteMode === 'secreto') {
        return {
          ...v,
          nominalBallots: {},
          boardNominalBallots: {},
          ...(myReceipt ? { myReceipt } : {}),
        };
      }

      return {
        ...v,
        ...(myReceipt ? { myReceipt } : {}),
      };
    }),
    commitments: commitmentRows,
    ideas: ideaRows,
    auditLogs: auditRows,
    templates: tplRows,
    workPlans: workPlanRows,
    permissionRequests: visibleRequests,
    permissionApprovalSteps: visibleSteps,
    grantedPermissions: grantRows,
    portalNotifications: notifRows,
    deptProposals: deptProposalRows,
    deptOversight: deptOversightRows,
    deptReports: deptReportRows,
    roleTerms: roleTermRows,
    rolePermissionOverrides: roleOverridesMap,
    roleChangeHistory: roleHistoryRows,
    internalAnnouncements: visibleAnnouncements,
    certificates: visibleCertificates.map((c) => ({
      ...c,
      issuedAt: c.issuedAt ? new Date(c.issuedAt).toISOString() : new Date().toISOString(),
    })),
    chatUnreadTotal,
    effectivePermissions: user.effectivePermissions,
    coordinatorCommissionIds: user.coordinatorCommissionIds,
  };
}

export function sanitizePublicVotes(
  voteRows: Array<typeof votes.$inferSelect>,
  commList: Array<{ id: string; name: string }>,
  pubCouncilors: Array<{ uid: string; fullName: string }>
): PublicVoteSummary[] {
  const nowMs = Date.now();
  const commNameMap = new Map(commList.map((c) => [c.id, c.name]));
  const nameByUid = new Map(pubCouncilors.map((p) => [p.uid, p.fullName]));

  return voteRows
    .filter(
      (v) => v.publicVisibility === 'publicado' || v.publicVisibility === 'programado'
    )
    .map((v) => {
      const visibility = (v.publicVisibility || 'oculto') as VotePublicVisibility;
      const publishMs = v.publicPublishAt ? Date.parse(v.publicPublishAt) : NaN;
      const isScheduledFuture =
        visibility === 'programado' &&
        (Number.isNaN(publishMs) || nowMs < publishMs);

      const resolvedKind: VoteKind =
        v.kind === 'eleccion_mesa_directiva'
          ? 'eleccion_mesa_directiva'
          : v.kind === 'eleccion_cargo'
            ? 'eleccion_cargo'
            : 'general';

      const isOpenOrScheduled = v.status === 'abierta' || v.status === 'programada';
      const base: PublicVoteSummary = {
        id: v.id,
        title: v.title,
        description: v.description,
        kind: resolvedKind,
        voteScope: (v.voteScope as VoteScope) || 'plenaria',
        commissionId: v.commissionId || undefined,
        commissionName: v.commissionId ? commNameMap.get(v.commissionId) || '' : 'Plenaria CMJ',
        voteMode: (v.voteMode as VoteMode) || 'nominal',
        majorityType: (v.majorityType as MajorityType) || 'simple',
        options: Array.isArray(v.options) ? v.options : [],
        quorumRequired: v.quorumRequired || 1,
        status: (v.status as VoteStatus) || 'cerrada',
        publicVisibility: visibility,
        publicPublishAt: v.publicPublishAt || undefined,
        publicPublishedAt: v.publicPublishedAt || undefined,
        isScheduledFuture,
        totalVotesCast: isScheduledFuture ? 0 : (Array.isArray(v.voterUids) ? v.voterUids.length : 0),
        createdAt: v.createdAt,
        closesAt: v.closesAt || undefined,
        scrutinyCompletedAt: v.scrutinyCompletedAt || undefined,
        termStartDate: v.termStartDate || undefined,
        termEndDate: v.termEndDate || undefined,
      };

      if (isScheduledFuture || isOpenOrScheduled) {
        return base;
      }

      // Nunca exponer votos individuales ni identidades en votaciones secretas
      let publicNominal: Record<string, string> | undefined = undefined;
      let publicBoardNominal:
        | Record<string, Partial<Record<BoardPositionRole, string>>>
        | undefined = undefined;

      if (v.voteMode !== 'secreto') {
        if (v.nominalBallots && typeof v.nominalBallots === 'object') {
          const mapped: Record<string, string> = {};
          for (const [uid, choice] of Object.entries(v.nominalBallots)) {
            const displayName = nameByUid.get(uid) || 'Consejero(a)';
            mapped[displayName] = choice;
          }
          publicNominal = mapped;
        }
        if (v.boardNominalBallots && typeof v.boardNominalBallots === 'object') {
          const mappedBoard: Record<string, Partial<Record<BoardPositionRole, string>>> = {};
          for (const [uid, choices] of Object.entries(v.boardNominalBallots)) {
            const displayName = nameByUid.get(uid) || 'Consejero(a)';
            mappedBoard[displayName] = choices as Partial<Record<BoardPositionRole, string>>;
          }
          publicBoardNominal = mappedBoard;
        }
      }

      return {
        ...base,
        tallies: v.tallies || {},
        nominalBallots: publicNominal,
        boardPositions: Array.isArray(v.boardPositions) ? v.boardPositions : undefined,
        boardTallies:
          v.boardTallies && typeof v.boardTallies === 'object' ? v.boardTallies : undefined,
        boardNominalBallots: publicBoardNominal,
        resultSummary: v.resultSummary || '',
        winnerName: v.winnerName || undefined,
      };
    });
}

export function ensureServerlessPath(req: { url?: string }) {
  if (!req.url) return;
  try {
    const parsed = new URL(req.url, 'http://localhost');
    const vercelPath = parsed.searchParams.get('__vercel_path');
    if (vercelPath !== null) {
      parsed.searchParams.delete('__vercel_path');
      const cleanedSubpath = vercelPath.replace(/^\/+/, '');
      const qs = parsed.searchParams.toString();
      req.url = `/api/${cleanedSubpath}${qs ? `?${qs}` : ''}`;
    }
  } catch {
    // Keep original url
  }
}

export function isAllowedCorsOrigin(origin: string, req: Request): boolean {
  if (!origin) return false;
  try {
    const parsed = new URL(origin);
    const reqHost = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
    if (reqHost && parsed.host === reqHost) return true;

    const configuredUrls = [
      process.env.APP_URL,
      process.env.NEXT_PUBLIC_APP_URL,
      process.env.VITE_APP_URL,
      process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : '',
      process.env.VERCEL_BRANCH_URL ? `https://${process.env.VERCEL_BRANCH_URL}` : '',
      process.env.VERCEL_PROJECT_PRODUCTION_URL
        ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
        : '',
      ...(process.env.CORS_ALLOWED_ORIGINS || process.env.CORS_ORIGIN || '').split(','),
    ];

    for (const candidate of configuredUrls) {
      const trimmed = String(candidate || '').trim();
      if (!trimmed) continue;
      try {
        if (new URL(trimmed).origin === parsed.origin) return true;
      } catch {
        if (trimmed === parsed.origin || trimmed === parsed.host) return true;
      }
    }

    if (
      (parsed.protocol === 'http:' &&
        (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')) ||
      (parsed.protocol === 'https:' && parsed.hostname.endsWith('.vercel.app'))
    ) {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}
