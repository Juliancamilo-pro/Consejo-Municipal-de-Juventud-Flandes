import type express from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import { authRateLimits } from '../../db/schema.ts';
import { sha256Hex } from '../security.ts';

export function getClientIpAddress(req: express.Request): string {
  const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return (fwd || req.socket.remoteAddress || req.ip || 'unknown').slice(0, 120);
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
