import crypto from 'node:crypto';
import type express from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { authRateLimits } from '../../db/schema.ts';
import { getRuntimeSessionSecret, sha256Hex } from '../security.ts';

const CAPTCHA_TTL_MS = 5 * 60 * 1000;
const usedCaptchaNonces = new Map<string, number>();

function cleanupUsedNonces() {
  const now = Date.now();
  if (usedCaptchaNonces.size < 200) return;
  for (const [k, exp] of usedCaptchaNonces.entries()) {
    if (exp <= now) usedCaptchaNonces.delete(k);
  }
}

export function getClientIpAddress(req: express.Request): string {
  const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return (fwd || req.socket.remoteAddress || req.ip || 'unknown').slice(0, 120);
}

export interface SignedCaptchaChallenge {
  mode: 'turnstile' | 'builtin';
  turnstileSiteKey?: string;
  token: string;
  question: string;
  svgDataUri: string;
  expiresInSec: number;
}

export function createCaptchaChallenge(): SignedCaptchaChallenge {
  const turnstileSiteKey = (process.env.TURNSTILE_SITE_KEY || '').trim();
  const hasTurnstile = Boolean(turnstileSiteKey && process.env.TURNSTILE_SECRET_KEY?.trim());

  const a = crypto.randomInt(2, 19);
  const b = crypto.randomInt(1, 12);
  const useSub = a > b && crypto.randomInt(0, 2) === 1;
  const answer = useSub ? a - b : a + b;
  const op = useSub ? '−' : '+';
  const promptText = `¿Cuánto es ${a} ${op} ${b}?`;
  const nonce = crypto.randomBytes(8).toString('hex');
  const exp = Date.now() + CAPTCHA_TTL_MS;

  const payload = {
    n: nonce,
    ansHash: sha256Hex(`${nonce}:${answer}`),
    exp,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getRuntimeSessionSecret())
    .update(`captcha:${payloadB64}`)
    .digest('base64url');

  const noiseLine1Y = crypto.randomInt(8, 36);
  const noiseLine2Y = crypto.randomInt(10, 38);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="180" height="44" viewBox="0 0 180 44">
    <rect width="180" height="44" rx="10" fill="#ecfdf5"/>
    <line x1="6" y1="${noiseLine1Y}" x2="174" y2="${noiseLine2Y}" stroke="#a7f3d0" stroke-width="1.5"/>
    <line x1="12" y1="${44 - noiseLine2Y}" x2="168" y2="${44 - noiseLine1Y}" stroke="#6ee7b7" stroke-width="1"/>
    <text x="90" y="28" text-anchor="middle" font-family="monospace" font-size="18" font-weight="700" fill="#064e3b" letter-spacing="1">${a} ${op} ${b} = ?</text>
  </svg>`;

  return {
    mode: hasTurnstile ? 'turnstile' : 'builtin',
    turnstileSiteKey: hasTurnstile ? turnstileSiteKey : undefined,
    token: `${payloadB64}.${sig}`,
    question: promptText,
    svgDataUri: `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`,
    expiresInSec: Math.round(CAPTCHA_TTL_MS / 1000),
  };
}

export async function verifyHumanCaptcha(input: {
  token?: unknown;
  answer?: unknown;
  turnstileResponse?: unknown;
  honeypot?: unknown;
  remoteIp?: string;
}): Promise<{ ok: boolean; error?: string }> {
  // Honeypot anti-bot
  if (typeof input.honeypot === 'string' && input.honeypot.trim().length > 0) {
    return { ok: false, error: 'Solicitud rechazada por verificación automática.' };
  }

  const turnstileSecret = (process.env.TURNSTILE_SECRET_KEY || '').trim();
  const turnstileToken =
    typeof input.turnstileResponse === 'string' ? input.turnstileResponse.trim() : '';

  if (turnstileSecret && turnstileToken) {
    try {
      const form = new URLSearchParams();
      form.append('secret', turnstileSecret);
      form.append('response', turnstileToken);
      if (input.remoteIp) form.append('remoteip', input.remoteIp);

      const resp = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
        method: 'POST',
        body: form,
      });
      const json = (await resp.json()) as { success?: boolean };
      if (json.success) return { ok: true };
      return { ok: false, error: 'Verificación CAPTCHA expirada o inválida. Intenta nuevamente.' };
    } catch {
      return { ok: false, error: 'No fue posible validar el CAPTCHA externo. Reintenta.' };
    }
  }

  const rawToken = typeof input.token === 'string' ? input.token.trim() : '';
  const rawAnswer = String(input.answer ?? '').trim();
  if (!rawToken || !rawAnswer || !rawToken.includes('.')) {
    return { ok: false, error: 'Completa la verificación humana (CAPTCHA) antes de enviar.' };
  }

  const [payloadB64, sig] = rawToken.split('.');
  const expectedSig = crypto
    .createHmac('sha256', getRuntimeSessionSecret())
    .update(`captcha:${payloadB64}`)
    .digest('base64url');
  const sigBuf = Buffer.from(sig || '');
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return { ok: false, error: 'El reto CAPTCHA es inválido. Recárgalo e intenta de nuevo.' };
  }

  let parsed: { n: string; ansHash: string; exp: number };
  try {
    parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
  } catch {
    return { ok: false, error: 'Token CAPTCHA ilegible. Recarga el reto.' };
  }

  if (!parsed.n || !parsed.ansHash || Date.now() > parsed.exp) {
    return { ok: false, error: 'El reto CAPTCHA expiró. Responde el nuevo cálculo.' };
  }

  cleanupUsedNonces();
  if (usedCaptchaNonces.has(parsed.n)) {
    return { ok: false, error: 'Este reto CAPTCHA ya fue utilizado. Resuelve uno nuevo.' };
  }

  const candidateHash = sha256Hex(`${parsed.n}:${rawAnswer}`);
  if (candidateHash !== parsed.ansHash) {
    return { ok: false, error: 'La respuesta del CAPTCHA es incorrecta. Intenta nuevamente.' };
  }

  usedCaptchaNonces.set(parsed.n, parsed.exp);
  return { ok: true };
}

/**
 * Control de tasa por hora persistido en PostgreSQL (auth_rate_limits)
 * para registro, envío de correos y mensajes ciudadanos.
 */
export async function checkAndIncrementHourlyRateLimit(
  bucketId: string,
  maxPerHour: number
): Promise<{ allowed: boolean; remaining: number; retryAfterMinutes?: number }> {
  const cleanId = `rl_${sha256Hex(bucketId).slice(0, 32)}`;
  const now = Date.now();
  const windowMs = 60 * 60 * 1000;

  const [row] = await db
    .select()
    .from(authRateLimits)
    .where(eq(authRateLimits.id, cleanId))
    .limit(1);

  if (!row) {
    await db.insert(authRateLimits).values({
      id: cleanId,
      attempts: 1,
      firstAttemptAt: new Date(now).toISOString(),
      lockedUntil: '',
    });
    return { allowed: true, remaining: Math.max(0, maxPerHour - 1) };
  }

  const firstMs = row.firstAttemptAt ? Date.parse(row.firstAttemptAt) : 0;
  if (!firstMs || Number.isNaN(firstMs) || now - firstMs >= windowMs) {
    await db
      .update(authRateLimits)
      .set({
        attempts: 1,
        firstAttemptAt: new Date(now).toISOString(),
        lockedUntil: '',
        updatedAt: new Date(),
      })
      .where(eq(authRateLimits.id, cleanId));
    return { allowed: true, remaining: Math.max(0, maxPerHour - 1) };
  }

  if (row.attempts >= maxPerHour) {
    const retryAfterMinutes = Math.max(1, Math.ceil((firstMs + windowMs - now) / 60000));
    return { allowed: false, remaining: 0, retryAfterMinutes };
  }

  await db
    .update(authRateLimits)
    .set({
      attempts: row.attempts + 1,
      updatedAt: new Date(),
    })
    .where(eq(authRateLimits.id, cleanId));

  return { allowed: true, remaining: Math.max(0, maxPerHour - (row.attempts + 1)) };
}
