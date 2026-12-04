import type { NextFunction, Request, Response } from 'express';
import { inArray } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { citizenAccounts, publicCouncilors } from '../../db/schema.ts';
import { type AuthedUser, resolveAuthUser } from '../helpers.ts';
import { getClientIpAddress } from '../services/captchaAndRateLimit.ts';
import { getRuntimeSessionSecret, sha256Hex } from '../security.ts';
import { resolveCitizenSession } from '../routes/citizen/citizenHelpers.ts';

export type AuthenticatedActorType = 'councilor' | 'citizen';

export interface AuthenticatedActor {
  actorType: AuthenticatedActorType;
  actorUid: string;
  actorName: string;
  actorRoleBadge: string;
  voterKey: string;
  councilorUser?: AuthedUser;
  citizenRow?: typeof citizenAccounts.$inferSelect;
}

export interface ActorAuthedRequest extends Request {
  actor?: AuthenticatedActor;
}

const BOT_UA_RE =
  /(bot|crawler|spider|slurp|headless|lighthouse|pingdom|uptimerobot|wget|curl|python-requests|go-http-client|facebookexternalhit|whatsapp|telegrambot|slackbot|discordbot)/i;

const BLOCKED_PROFANITY_RE =
  /\b(hijueputa|gonorrea|malparido|malparida|careverga|marica\s+hp|pirobo|triplehijueputa|pendejo\s+de\s+mierda|mierda\s+hp|imbecil\s+de\s+mierda)\b/i;

export function isBotUserAgent(ua: string | undefined): boolean {
  if (!ua || ua.trim().length < 6) return true;
  return BOT_UA_RE.test(ua);
}

export function getBogotaDayKey(date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/Bogota',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(date);
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

export function isPublicActaPublished(row: {
  status: string;
  publicVisibility?: string;
  publicPublishAt?: string;
}): boolean {
  if (!['aprobada', 'firmada', 'archivada'].includes(row.status)) return false;
  if (row.publicVisibility === 'publicado') return true;
  if (row.publicVisibility === 'programado' && row.publicPublishAt) {
    const publishMs = Date.parse(row.publicPublishAt);
    return !Number.isNaN(publishMs) && publishMs <= Date.now();
  }
  return false;
}

export function buildAnonymousViewKey(req: Request): string {
  const ip = getClientIpAddress(req);
  const ua = String(req.headers['user-agent'] || 'unknown').slice(0, 180);
  return `anon:${sha256Hex(`${getRuntimeSessionSecret()}:view:${ip}:${ua}`)}`;
}

export function sanitizeCommentBody(raw: unknown): string {
  return String(raw || '')
    .replace(/<[^>]*>/g, '')
    .replace(/\u0000/g, '')
    .replace(/\r/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function containsProfanityOrSpam(text: string): string | null {
  if (!text || text.length < 2) {
    return 'Escribe un comentario de al menos 2 caracteres.';
  }
  if (text.length > 1000) {
    return 'El comentario no puede superar los 1.000 caracteres.';
  }
  if (BLOCKED_PROFANITY_RE.test(text)) {
    return 'Tu comentario contiene lenguaje ofensivo que incumple las normas de respeto ciudadano.';
  }
  const urlMatches = text.match(/https?:\/\/|www\./gi) || [];
  if (urlMatches.length >= 3) {
    return 'Por seguridad antispam no se permiten múltiples enlaces en un mismo comentario.';
  }
  if (/(.)\1{14,}/.test(text)) {
    return 'Evita repetir caracteres de forma excesiva en tu comentario.';
  }
  return null;
}

export async function resolveAuthenticatedActor(req: Request): Promise<{
  actor: AuthenticatedActor | null;
  blockedReason?: string;
}> {
  try {
    const authUser = await resolveAuthUser(req);
    if (authUser && authUser.active) {
      return {
        actor: {
          actorType: 'councilor',
          actorUid: authUser.uid,
          actorName: authUser.fullName,
          actorRoleBadge: authUser.roleLabel || 'Consejero',
          voterKey: `uid:${authUser.uid}`,
          councilorUser: authUser,
        },
      };
    }
  } catch {
    // intentar sesión ciudadana a continuación
  }

  try {
    const citizen = await resolveCitizenSession(req);
    if (citizen) {
      if (citizen.status === 'rechazada') {
        return { actor: null, blockedReason: 'Tu cuenta ciudadana fue rechazada.' };
      }
      if (citizen.status === 'suspendida') {
        return {
          actor: null,
          blockedReason: citizen.suspensionReason
            ? `Tu cuenta ciudadana está suspendida: ${citizen.suspensionReason}`
            : 'Tu cuenta ciudadana está suspendida.',
        };
      }
      if (!['aprobada', 'pendiente', 'verificando_correo'].includes(citizen.status)) {
        return { actor: null, blockedReason: 'Cuenta ciudadana inactiva.' };
      }
      return {
        actor: {
          actorType: 'citizen',
          actorUid: citizen.uid,
          actorName: citizen.fullName,
          actorRoleBadge: 'Ciudadano',
          voterKey: `citizen:${citizen.uid}`,
          citizenRow: citizen,
        },
      };
    }
  } catch {
    // sin sesión ciudadana
  }

  return { actor: null };
}

export async function requireCitizenOrCouncilor(
  req: ActorAuthedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { actor, blockedReason } = await resolveAuthenticatedActor(req);
    if (!actor) {
      res.status(401).json({
        error:
          blockedReason ||
          'Inicia sesión o regístrate con tu cuenta de Ciudadano o Consejero para participar.',
        code: 'AUTH_REQUIRED',
      });
      return;
    }
    req.actor = actor;
    next();
  } catch (err) {
    console.error('Actor auth error:', err);
    res.status(500).json({ error: 'No fue posible verificar tu sesión.' });
  }
}

export async function getActorAvatarMap(
  authors: Array<{ authorType: string; authorUid: string }>
): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  const councilorUids = Array.from(
    new Set(authors.filter((a) => a.authorType === 'councilor').map((a) => a.authorUid))
  );
  const citizenUids = Array.from(
    new Set(authors.filter((a) => a.authorType === 'citizen').map((a) => a.authorUid))
  );

  const [pubRows, citRows] = await Promise.all([
    councilorUids.length
      ? db
          .select({
            uid: publicCouncilors.uid,
            photoThumbUrl: publicCouncilors.photoThumbUrl,
            photoUrl: publicCouncilors.photoUrl,
          })
          .from(publicCouncilors)
          .where(inArray(publicCouncilors.uid, councilorUids))
      : Promise.resolve([]),
    citizenUids.length
      ? db
          .select({ uid: citizenAccounts.uid, photoUrl: citizenAccounts.photoUrl })
          .from(citizenAccounts)
          .where(inArray(citizenAccounts.uid, citizenUids))
      : Promise.resolve([]),
  ]);

  for (const r of pubRows) {
    const pic = r.photoThumbUrl || r.photoUrl || '';
    if (pic) result.set(`councilor:${r.uid}`, pic);
  }
  for (const r of citRows) {
    if (r.photoUrl) result.set(`citizen:${r.uid}`, r.photoUrl);
  }
  return result;
}
