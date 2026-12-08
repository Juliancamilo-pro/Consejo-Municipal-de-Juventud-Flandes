import crypto from 'node:crypto';
import type express from 'express';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { db, hasDatabaseConfig } from '../../db/index.ts';
import {
  actas,
  agendaEvents,
  allowedAccounts,
  authRateLimits,
  callsSurveys,
  certificates,
  commissions,
  contactMessages,
  councilorHearts,
  councilorTokens,
  customThemes,
  deptOversight,
  deptProposals,
  deptReports,
  documents,
  galleryAlbums,
  galleryItems,
  ideasInbox,
  newsEvents,
  portalSecurity,
  portalSettings,
  publicCouncilors,
  roleTerms,
  sessions,
  surveyResponses,
  themeSchedules,
  users,
  votes,
} from '../../db/schema.ts';
import { mapSignaturesToInstitutionalSlots } from '../../lib/actasLogic.ts';
import {
  APP_DEFAULT_URGENCY,
  APP_RELEASE_DATE,
  APP_VERSION,
  CHANGELOG_RELEASES,
} from '../../lib/changelog.ts';
import {
  FESTIVE_THEMES,
  getBogotaDateParts,
  getUpcomingFestiveEvents,
  resolveActiveThemeForDate,
} from '../../lib/festiveThemes.ts';
import type { Commission, PublicCalendarEvent, PublicCouncilor, RoleTerm } from '../../types/cmj.ts';
import { getCivicPublicStateBundle } from './civicEngagement.ts';
import { resolveHeartContext } from './councilorPublicProfiles.ts';
import { computeActaVerificationHash } from './sessionsAndActas.ts';
import {
  hashEmail,
  hashPasswordScrypt,
  isLeadershipTier,
  roleLabelToAccessTier,
  SECRETARY_BOOTSTRAP_EMAIL,
  sha256Hex,
  signSessionToken,
  timingSafeEqualStrings,
  verifySecretHash,
} from '../security.ts';
import {
  type AuthedRequest,
  buildAuthedUserProfile,
  buildPrivatePayload,
  clearSessionCookie,
  computeActaEngagementSummaries,
  createPortalNotification,
  ensureMinimalStructure,
  getSecurityRecord,
  logServerAudit,
  newId,
  normalizeAffiliationType,
  requireAuth,
  resolveAuthUser,
  roleDefaultDisplayOrder,
  sanitizePublicVotes,
  setSessionCookie,
} from '../helpers.ts';
import {
  checkAndIncrementHourlyRateLimit,
  getClientIpAddress,
} from '../services/captchaAndRateLimit.ts';
import {
  closeExpiredVotes,
  syncElectionsAndTransitionsIfNeeded,
} from '../services/roleTransitions.ts';
import { syncUserChatMemberships } from '../services/chatSync.ts';
import { sendCouncilorPasswordResetEmail } from '../services/mailer.ts';
import type {
  CustomFestiveTheme,
  RoleLabel,
  ThemeScheduleEntry,
  UpdateUrgency,
} from '../../types/cmj.ts';

function sanitizePlainText(input: unknown, maxLen: number): string {
  return String(input || '')
    .replace(/[\u0000-\u001F\u007F<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function getClientIp(req: express.Request): string {
  const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return fwd || req.socket.remoteAddress || req.ip || 'unknown';
}

export function registerAuthAndPublicRoutes(app: express.Express) {
  app.get('/api/health', async (req, res) => {
    const dbConfigured = hasDatabaseConfig();
    if (req.query.db === '1') {
      if (!dbConfigured) {
        res.status(503).json({
          ok: false,
          dbConfigured: false,
          error: 'Falta configurar DATABASE_URL o SQL_HOST en las variables de entorno.',
        });
        return;
      }
      try {
        await ensureMinimalStructure();
        res.json({ ok: true, dbConfigured: true, dbConnected: true });
      } catch (err) {
        console.error('DB health ping failed:', err);
        const pgErr = err as { code?: string };
        res.status(503).json({
          ok: false,
          dbConfigured: true,
          dbConnected: false,
          error: 'No se pudo conectar con la base de datos PostgreSQL.',
          errorCode: pgErr?.code || 'DB_CONNECT_ERROR',
        });
      }
      return;
    }
    res.json({ ok: true, dbConfigured });
  });

  app.get('/api/version', (_req, res) => {
    const rawUrgency = String(process.env.CMJ_UPDATE_URGENCY || APP_DEFAULT_URGENCY).trim();
    const urgency: UpdateUrgency =
      rawUrgency === 'critical' || rawUrgency === 'recommended' ? rawUrgency : 'normal';
    const commitSha = String(
      process.env.VERCEL_GIT_COMMIT_SHA || process.env.BUILD_ID || APP_VERSION
    ).slice(0, 12);

    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    res.json({
      version: APP_VERSION,
      buildId: `${APP_VERSION}-${commitSha}`,
      releaseDate: APP_RELEASE_DATE,
      minSupportedVersion: process.env.CMJ_MIN_SUPPORTED_VERSION || undefined,
      urgency,
      criticalMessage: process.env.CMJ_CRITICAL_UPDATE_MESSAGE || undefined,
      changelog: CHANGELOG_RELEASES,
    });
  });

  app.use('/api', async (req, res, next) => {
    if (
      req.path === '/health' ||
      req.path === '/version' ||
      req.path === '/auth/logout' ||
      req.path === '/citizen/logout'
    ) {
      next();
      return;
    }
    if (!hasDatabaseConfig()) {
      res.status(503).json({
        error: 'La base de datos PostgreSQL aún no está conectada en este despliegue.',
        hint: 'En Vercel, ve a Settings → Environment Variables, agrega DATABASE_URL (o SQL_HOST, SQL_USER, SQL_PASSWORD, SQL_DB_NAME) y vuelve a desplegar.',
        code: 'DB_NOT_CONFIGURED',
      });
      return;
    }
    try {
      await ensureMinimalStructure();
      next();
    } catch (error) {
      console.error('Database initialization error:', error);
      res.status(503).json({
        error: 'No fue posible conectar con la base de datos del portal.',
        hint: 'Verifica que DATABASE_URL / credenciales PostgreSQL y las reglas de acceso estén activas.',
        code: 'DB_UNAVAILABLE',
      });
    }
  });

  app.get('/api/auth/me', async (req: AuthedRequest, res) => {
    try {
      await syncElectionsAndTransitionsIfNeeded();
      const user = await resolveAuthUser(req);
      if (!user) {
        res.json({ user: null });
        return;
      }
      const token = signSessionToken(user.uid, user.email);
      setSessionCookie(req, res, token);
      res.json({ user, token });
    } catch (error) {
      console.error('Error checking current session:', error);
      res.status(503).json({
        error: 'No se pudo verificar la sesión temporalmente. Reintentando...',
        code: 'SESSION_CHECK_RETRY',
      });
    }
  });

  app.post('/api/auth/refresh', async (req: AuthedRequest, res) => {
    try {
      await syncElectionsAndTransitionsIfNeeded();
      const user = await resolveAuthUser(req);
      if (!user) {
        clearSessionCookie(req, res);
        res.status(401).json({ error: 'Sesión no válida o expirada.' });
        return;
      }
      const token = signSessionToken(user.uid, user.email);
      setSessionCookie(req, res, token);
      res.json({ user, token });
    } catch (error) {
      console.error('Error refreshing session:', error);
      res.status(503).json({ error: 'No fue posible renovar la sesión.' });
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    try {
      const rawEmail = typeof req.body?.email === 'string' ? req.body.email : '';
      const rawPassword = typeof req.body?.password === 'string' ? req.body.password : '';
      const cleanEmail = rawEmail.trim().toLowerCase();

      if (!cleanEmail || !rawPassword) {
        res.status(400).json({ error: 'Ingresa tu correo electrónico y contraseña.' });
        return;
      }

      const sec = await getSecurityRecord();
      const emailH = hashEmail(cleanEmail);
      const isBootstrap = cleanEmail === SECRETARY_BOOTSTRAP_EMAIL;

      const [existingUser] = await db
        .select()
        .from(users)
        .where(eq(users.email, cleanEmail))
        .limit(1);

      let targetUser = existingUser;

      if (targetUser) {
        if (!targetUser.active) {
          res.status(403).json({
            error: 'Esta cuenta se encuentra deshabilitada temporalmente.',
            hint: 'Comunícate con el Secretario o Presidente del CMJ.',
          });
          return;
        }
        const ok = verifySecretHash(rawPassword, targetUser.passwordHash);
        if (!ok) {
          res.status(401).json({
            error: 'Correo o contraseña incorrectos.',
            hint: 'Si olvidaste tu clave o es tu primer ingreso, usa la pestaña "Activar / Cambiar clave" con el código institucional.',
          });
          return;
        }
      } else {
        const [allowRow] = await db
          .select()
          .from(allowedAccounts)
          .where(eq(allowedAccounts.emailHash, emailH))
          .limit(1);

        if (!isBootstrap && (!allowRow || !allowRow.active)) {
          res.status(403).json({
            error: 'Este correo no figura habilitado en el directorio oficial del CMJ Flandes.',
            hint: 'Solicita al Secretario, Presidente o Vicepresidente que agregue y active tu correo en "Usuarios y Mesa".',
          });
          return;
        }

        const initialOk = verifySecretHash(rawPassword, sec.initialPasswordHash);
        if (!initialOk) {
          res.status(401).json({
            error: 'Este correo aún no tiene clave personal activada o la contraseña inicial es incorrecta.',
            code: 'NEEDS_ACTIVATION_OR_WRONG_INITIAL',
            hint: 'Usa tu clave inicial institucional o ve a la pestaña "Activar clave" con el código de invitación.',
          });
          return;
        }

        const roleLabel: RoleLabel = isBootstrap
          ? 'Secretario'
          : ((allowRow?.roleLabel as RoleLabel) || 'Consejero');
        const accessTier = isBootstrap
          ? 'tier_3_sec'
          : allowRow?.accessTier || roleLabelToAccessTier(roleLabel);
        const commissionId = isBootstrap ? '' : (allowRow?.commissionId ?? '');
        const affiliationType = normalizeAffiliationType(allowRow?.affiliationType);
        const affiliationName = String(allowRow?.affiliationName || '').trim().slice(0, 120);
        const uid = isBootstrap ? 'uid_secretario_bootstrap' : newId('uid');

        const [inserted] = await db
          .insert(users)
          .values({
            uid,
            email: cleanEmail,
            passwordHash: hashPasswordScrypt(rawPassword),
            phone: '',
            accessTier,
            roleLabel,
            commissionId,
            active: true,
            verificado: isBootstrap,
            verificadoAt: isBootstrap ? new Date().toISOString() : '',
            mustChangePassword: !isBootstrap,
          })
          .onConflictDoNothing()
          .returning();

        if (inserted) {
          targetUser = inserted;
        } else {
          const [concurrentUser] = await db
            .select()
            .from(users)
            .where(eq(users.email, cleanEmail))
            .limit(1);
          if (!concurrentUser) {
            throw new Error('No fue posible aprovisionar el usuario.');
          }
          targetUser = concurrentUser;
        }

        await db
          .insert(allowedAccounts)
          .values({
            emailHash: emailH,
            email: cleanEmail,
            active: true,
            accessTier,
            roleLabel,
            commissionId,
            affiliationType,
            affiliationName,
            accountProvisioned: true,
            mustChangePassword: !isBootstrap,
          })
          .onConflictDoUpdate({
            target: allowedAccounts.emailHash,
            set: { accountProvisioned: true, updatedAt: new Date() },
          });

        const [comm] = commissionId
          ? await db
              .select()
              .from(commissions)
              .where(eq(commissions.id, commissionId))
              .limit(1)
          : [];

        const pendingId = `pending_${emailH.slice(0, 16)}`;
        const [pendingPub] = await db
          .select()
          .from(publicCouncilors)
          .where(eq(publicCouncilors.id, pendingId))
          .limit(1);

        const defaultName = isBootstrap
          ? 'Secretario General CMJ'
          : pendingPub?.fullName ||
            cleanEmail
              .split('@')[0]
              .replace(/[._-]+/g, ' ')
              .replace(/\b\w/g, (l: string) => l.toUpperCase());

        if (pendingPub) {
          await db.delete(publicCouncilors).where(eq(publicCouncilors.id, pendingId));
        }

        await db
          .insert(publicCouncilors)
          .values({
            id: uid,
            uid,
            fullName: defaultName,
            roleLabel,
            commissionId,
            commissionName: commissionId ? comm?.name || commissionId : 'Sin comisión',
            affiliationType,
            affiliationName,
            email: cleanEmail,
            phone: targetUser.phone || '',
            bio: isBootstrap
              ? 'Secretario del Consejo Municipal de Juventudes de Flandes, Tolima.'
              : pendingPub?.bio || '',
            photoUrl: pendingPub?.photoUrl || '',
            storagePath: pendingPub?.storagePath || '',
            active: true,
            verificado: isBootstrap,
            verificadoAt: isBootstrap ? new Date().toISOString() : '',
            displayOrder: isBootstrap
              ? 3
              : pendingPub?.displayOrder || roleDefaultDisplayOrder(roleLabel),
          })
          .onConflictDoNothing();
      }

      await syncUserChatMemberships(targetUser.uid);

      const [pub] = await db
        .select()
        .from(publicCouncilors)
        .where(eq(publicCouncilors.uid, targetUser.uid))
        .limit(1);

      if (pub && (!pub.email || (!pub.phone && targetUser.phone))) {
        await db
          .update(publicCouncilors)
          .set({
            email: pub.email || targetUser.email,
            phone: pub.phone || targetUser.phone || '',
          })
          .where(eq(publicCouncilors.uid, targetUser.uid));
      }

      const token = signSessionToken(targetUser.uid, targetUser.email);
      setSessionCookie(req, res, token);
      const userProfile = await buildAuthedUserProfile(targetUser);

      res.json({
        token,
        user: userProfile,
      });
    } catch (error) {
      console.error('Login error:', error);
      res.status(500).json({ error: 'No fue posible iniciar sesión. Intenta nuevamente.' });
    }
  });

  app.post('/api/auth/activate', async (req: AuthedRequest, res) => {
    try {
      const inviteCode = typeof req.body?.inviteCode === 'string' ? req.body.inviteCode.trim() : '';
      const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
      const rawEmail = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';

      if (!inviteCode) {
        res.status(400).json({ error: 'Escribe el código de invitación institucional del CMJ.' });
        return;
      }
      if (newPassword.length < 6) {
        res.status(400).json({ error: 'La nueva contraseña debe tener al menos 6 caracteres.' });
        return;
      }

      const sec = await getSecurityRecord();
      if (!verifySecretHash(inviteCode, sec.inviteCodeHash)) {
        res.status(403).json({
          error: 'El código de invitación no es válido.',
          hint: 'Solicita el código vigente a la Secretaría o Presidencia del CMJ.',
        });
        return;
      }

      const currentSessionUser = await resolveAuthUser(req);
      const targetEmail = currentSessionUser ? currentSessionUser.email : rawEmail;

      if (!targetEmail) {
        res.status(400).json({ error: 'Ingresa tu correo electrónico registrado.' });
        return;
      }

      const emailH = hashEmail(targetEmail);
      const isBootstrap = targetEmail === SECRETARY_BOOTSTRAP_EMAIL;
      const [allowRow] = await db
        .select()
        .from(allowedAccounts)
        .where(eq(allowedAccounts.emailHash, emailH))
        .limit(1);

      if (!isBootstrap && (!allowRow || !allowRow.active)) {
        res.status(403).json({
          error: 'Tu correo no figura activo en el directorio de consejeros.',
          hint: 'Pide a la Secretaría que registre tu correo antes de activar tu cuenta.',
        });
        return;
      }

      const [existingUser] = await db
        .select()
        .from(users)
        .where(eq(users.email, targetEmail))
        .limit(1);

      const passwordHash = hashPasswordScrypt(newPassword);
      let finalUser = existingUser;

      if (existingUser) {
        const [updated] = await db
          .update(users)
          .set({ passwordHash, mustChangePassword: false, updatedAt: new Date() })
          .where(eq(users.uid, existingUser.uid))
          .returning();
        finalUser = updated;
      } else {
        const roleLabel: RoleLabel = isBootstrap
          ? 'Secretario'
          : ((allowRow?.roleLabel as RoleLabel) || 'Consejero');
        const accessTier = isBootstrap
          ? 'tier_3_sec'
          : allowRow?.accessTier || roleLabelToAccessTier(roleLabel);
        const commissionId = isBootstrap ? '' : (allowRow?.commissionId ?? '');
        const affiliationType = normalizeAffiliationType(allowRow?.affiliationType);
        const affiliationName = String(allowRow?.affiliationName || '').trim().slice(0, 120);
        const uid = isBootstrap ? 'uid_secretario_bootstrap' : newId('uid');

        const [inserted] = await db
          .insert(users)
          .values({
            uid,
            email: targetEmail,
            passwordHash,
            phone: '',
            accessTier,
            roleLabel,
            commissionId,
            active: true,
            verificado: isBootstrap,
            verificadoAt: isBootstrap ? new Date().toISOString() : '',
            mustChangePassword: false,
          })
          .returning();
        finalUser = inserted;

        const [comm] = commissionId
          ? await db
              .select()
              .from(commissions)
              .where(eq(commissions.id, commissionId))
              .limit(1)
          : [];

        const pendingId = `pending_${emailH.slice(0, 16)}`;
        const [pendingPub] = await db
          .select()
          .from(publicCouncilors)
          .where(eq(publicCouncilors.id, pendingId))
          .limit(1);

        const defaultName = isBootstrap
          ? 'Secretario General CMJ'
          : pendingPub?.fullName ||
            targetEmail
              .split('@')[0]
              .replace(/[._-]+/g, ' ')
              .replace(/\b\w/g, (l: string) => l.toUpperCase());

        if (pendingPub) {
          await db.delete(publicCouncilors).where(eq(publicCouncilors.id, pendingId));
        }

        await db
          .insert(publicCouncilors)
          .values({
            id: uid,
            uid,
            fullName: defaultName,
            roleLabel,
            commissionId,
            commissionName: commissionId ? comm?.name || commissionId : 'Sin comisión',
            affiliationType,
            affiliationName,
            email: targetEmail,
            phone: finalUser.phone || '',
            bio: isBootstrap
              ? 'Secretario del Consejo Municipal de Juventudes de Flandes, Tolima.'
              : pendingPub?.bio || '',
            photoUrl: pendingPub?.photoUrl || '',
            storagePath: pendingPub?.storagePath || '',
            active: true,
            verificado: isBootstrap,
            verificadoAt: isBootstrap ? new Date().toISOString() : '',
            displayOrder: isBootstrap
              ? 3
              : pendingPub?.displayOrder || roleDefaultDisplayOrder(roleLabel),
          })
          .onConflictDoNothing();
      }

      await db
        .insert(allowedAccounts)
        .values({
          emailHash: emailH,
          email: targetEmail,
          active: true,
          accessTier: finalUser.accessTier,
          roleLabel: finalUser.roleLabel,
          commissionId: finalUser.commissionId,
          affiliationType: normalizeAffiliationType(allowRow?.affiliationType),
          affiliationName: String(allowRow?.affiliationName || '').trim().slice(0, 120),
          accountProvisioned: true,
          mustChangePassword: false,
        })
        .onConflictDoUpdate({
          target: allowedAccounts.emailHash,
          set: { accountProvisioned: true, mustChangePassword: false, updatedAt: new Date() },
        });

      await syncUserChatMemberships(finalUser.uid);

      const token = signSessionToken(finalUser.uid, finalUser.email);
      setSessionCookie(req, res, token);
      const userProfile = await buildAuthedUserProfile(finalUser);

      res.json({
        token,
        user: userProfile,
      });
    } catch (error) {
      console.error('Activate/change password error:', error);
      res.status(500).json({ error: 'No fue posible actualizar la contraseña.' });
    }
  });

  app.get('/api/auth/register-config', async (_req, res) => {
    try {
      const sec = await getSecurityRecord();
      const nowMs = Date.now();
      const expMs = sec.inviteExpiresAt ? Date.parse(sec.inviteExpiresAt) : NaN;
      const hasExpired = Boolean(sec.requireInviteCode && sec.inviteExpiresAt && !Number.isNaN(expMs) && nowMs > expMs);
      const maxUses = Math.max(0, Number(sec.inviteMaxUses || 0));
      const usedCount = Math.max(0, Number(sec.inviteUsedCount || 0));
      const maxUsesReached = Boolean(sec.requireInviteCode && maxUses > 0 && usedCount >= maxUses);
      const remainingUses = maxUses > 0 ? Math.max(0, maxUses - usedCount) : null;

      res.json({
        requireInviteCode: Boolean(sec.requireInviteCode),
        hasExpired,
        maxUsesReached,
        remainingUses,
      });
    } catch (error) {
      console.error('Register config fetch failed:', error);
      res.status(500).json({ error: 'No fue posible consultar la configuración de registro.' });
    }
  });

  app.post('/api/auth/register', async (req, res) => {
    try {
      const body = req.body || {};
      const ip = getClientIp(req);
      const fullName = sanitizePlainText(body.fullName, 120);
      const cleanEmail = sanitizePlainText(body.email, 180).toLowerCase();
      const phone = sanitizePlainText(body.phone, 40);
      const documentNumber = sanitizePlainText(body.documentNumber, 40);
      const neighborhood = sanitizePlainText(body.neighborhood, 120);
      const birthDate = sanitizePlainText(body.birthDate, 20);
      const cargoDeclarado = sanitizePlainText(body.cargo || 'Consejero', 80) || 'Consejero';
      const commissionId = sanitizePlainText(body.commissionId, 64);
      const isCoordinatorDeclared = body.isCoordinator === true || body.isCoordinator === 'si';
      const personalPassword =
        typeof body.password === 'string' && body.password
          ? body.password
          : typeof body.initialPassword === 'string'
            ? body.initialPassword
            : '';
      const confirmPassword =
        typeof body.confirmPassword === 'string' && body.confirmPassword
          ? body.confirmPassword
          : personalPassword;
      const activationCode = typeof body.activationCode === 'string' ? body.activationCode.trim() : '';

      const rateKey = `register:${sha256Hex(`${cleanEmail || 'anon'}|${ip}`)}`;
      const windowMs = 15 * 60 * 1000;
      const nowMs = Date.now();

      const [rateRow] = await db
        .select()
        .from(authRateLimits)
        .where(eq(authRateLimits.id, rateKey))
        .limit(1);

      if (rateRow?.lockedUntil) {
        const lockedMs = Date.parse(rateRow.lockedUntil);
        if (!Number.isNaN(lockedMs) && lockedMs > nowMs) {
          const remainingMin = Math.max(1, Math.ceil((lockedMs - nowMs) / 60_000));
          res.status(429).json({
            error: `Demasiados intentos fallidos para este correo. Intenta nuevamente en ${remainingMin} minuto(s).`,
          });
          return;
        }
      }

      if (fullName.length < 3) {
        res.status(400).json({ error: 'Ingresa tu nombre completo (mínimo 3 caracteres).' });
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        res.status(400).json({ error: 'Ingresa un correo electrónico válido.' });
        return;
      }
      if (isCoordinatorDeclared && !commissionId) {
        res.status(400).json({
          error: 'Si marcaste que eres coordinador(a) de una comisión, selecciona cuál comisión coordinas.',
        });
        return;
      }
      if (!personalPassword || personalPassword.length < 8) {
        res.status(400).json({
          error: 'Define una contraseña personal de al menos 8 caracteres.',
        });
        return;
      }
      if (personalPassword !== confirmPassword) {
        res.status(400).json({
          error: 'La confirmación no coincide con la contraseña ingresada.',
        });
        return;
      }

      const sec = await getSecurityRecord();
      const requireInvite = Boolean(sec.requireInviteCode);

      if (requireInvite) {
        const expMs = sec.inviteExpiresAt ? Date.parse(sec.inviteExpiresAt) : NaN;
        if (sec.inviteExpiresAt && !Number.isNaN(expMs) && nowMs > expMs) {
          res.status(403).json({
            error: 'El código de invitación institucional venció. Solicita a la Mesa Directiva ampliarlo o deshabilitar el requisito.',
          });
          return;
        }
        const maxUses = Math.max(0, Number(sec.inviteMaxUses || 0));
        const usedCount = Math.max(0, Number(sec.inviteUsedCount || 0));
        if (maxUses > 0 && usedCount >= maxUses) {
          res.status(403).json({
            error: 'El código de invitación alcanzó su límite máximo de usos. Solicita a la Mesa Directiva habilitar nuevos cupos.',
          });
          return;
        }

        const envCode = (process.env.CMJ_ACTIVATION_CODE || '').trim();
        const codeMatchesDb = Boolean(activationCode && verifySecretHash(activationCode, sec.inviteCodeHash));
        const codeMatchesEnv = Boolean(activationCode && envCode && timingSafeEqualStrings(activationCode, envCode));

        if (!codeMatchesDb && !codeMatchesEnv) {
          const firstMs = rateRow?.firstAttemptAt ? Date.parse(rateRow.firstAttemptAt) : 0;
          const windowExpired = !firstMs || Number.isNaN(firstMs) || nowMs - firstMs > windowMs;
          const nextAttempts = windowExpired ? 1 : (rateRow?.attempts || 0) + 1;
          const nextFirstIso = windowExpired ? new Date(nowMs).toISOString() : rateRow!.firstAttemptAt;
          const nextLockedUntil =
            nextAttempts >= 8 ? new Date(nowMs + windowMs).toISOString() : '';

          await db
            .insert(authRateLimits)
            .values({
              id: rateKey,
              attempts: nextAttempts,
              firstAttemptAt: nextFirstIso,
              lockedUntil: nextLockedUntil,
              updatedAt: new Date(),
            })
            .onConflictDoUpdate({
              target: authRateLimits.id,
              set: {
                attempts: nextAttempts,
                firstAttemptAt: nextFirstIso,
                lockedUntil: nextLockedUntil,
                updatedAt: new Date(),
              },
            });

          await logServerAudit(
            { uid: 'public_register', fullName: fullName || cleanEmail, roleLabel: 'Consejero' },
            nextAttempts >= 8
              ? 'Intento fallido de auto-registro (bloqueo temporal 15m)'
              : 'Intento fallido de auto-registro (código de invitación inválido)',
            'Seguridad',
            cleanEmail
          );

          res.status(nextAttempts >= 8 ? 429 : 401).json({
            error:
              nextAttempts >= 8
                ? 'Demasiados intentos fallidos para este correo. Intenta nuevamente en 15 minutos.'
                : 'El código de invitación institucional es incorrecto o está vacío.',
          });
          return;
        }
      }

      const emailH = hashEmail(cleanEmail);
      const [existingUser, existingAllow] = await Promise.all([
        db.select({ uid: users.uid }).from(users).where(eq(users.email, cleanEmail)).limit(1),
        db
          .select({ emailHash: allowedAccounts.emailHash })
          .from(allowedAccounts)
          .where(eq(allowedAccounts.emailHash, emailH))
          .limit(1),
      ]);

      if (existingUser.length > 0 || existingAllow.length > 0) {
        res.status(409).json({
          error: 'Este correo electrónico ya está registrado en el portal. Inicia sesión o usa "¿Olvidaste clave?".',
        });
        return;
      }

      let commName = 'Sin comisión';
      if (commissionId) {
        const [commRow] = await db
          .select()
          .from(commissions)
          .where(eq(commissions.id, commissionId))
          .limit(1);
        if (!commRow) {
          res.status(400).json({ error: 'La comisión seleccionada no es válida.' });
          return;
        }
        commName = commRow.name;
      }

      // Asignar SIEMPRE el rol base más bajo ('Consejero') independientemente del cargo declarado
      const forcedRole: RoleLabel = 'Consejero';
      const forcedTier = roleLabelToAccessTier(forcedRole);
      const coordDeclaradaPendiente = Boolean(isCoordinatorDeclared && commissionId);
      const coordDeclaradaComisionId = coordDeclaradaPendiente ? commissionId : '';
      const uid = newId('uid');
      const passwordHash = hashPasswordScrypt(personalPassword);

      const [insertedUser] = await db
        .insert(users)
        .values({
          uid,
          email: cleanEmail,
          passwordHash,
          phone,
          accessTier: forcedTier,
          roleLabel: forcedRole,
          commissionId,
          active: true,
          verificado: false,
          verificadoAt: '',
          cargoDeclarado,
          coordDeclaradaPendiente,
          coordDeclaradaComisionId,
          documentNumber,
          neighborhood,
          birthDate,
          mustChangePassword: false,
        })
        .returning();

      await db.insert(allowedAccounts).values({
        emailHash: emailH,
        email: cleanEmail,
        active: true,
        accessTier: forcedTier,
        roleLabel: forcedRole,
        commissionId,
        affiliationType: '',
        affiliationName: '',
        accountProvisioned: true,
        mustChangePassword: false,
      });

      await db.insert(publicCouncilors).values({
        id: uid,
        uid,
        fullName,
        roleLabel: forcedRole,
        commissionId,
        commissionName: commName,
        affiliationType: '',
        affiliationName: '',
        email: cleanEmail,
        phone,
        bio: '',
        photoUrl: '',
        storagePath: '',
        active: true,
        verificado: false,
        verificadoAt: '',
        cargoDeclarado,
        coordDeclaradaPendiente,
        coordDeclaradaComisionId,
        documentNumber,
        neighborhood,
        birthDate,
        displayOrder: roleDefaultDisplayOrder(forcedRole),
      });

      if (requireInvite && activationCode) {
        await db
          .update(portalSecurity)
          .set({
            inviteUsedCount: sql`${portalSecurity.inviteUsedCount} + 1`,
            updatedAt: new Date(),
          })
          .where(eq(portalSecurity.id, 'main'))
          .catch(() => undefined);
      }

      await syncUserChatMemberships(uid);
      await db.delete(authRateLimits).where(eq(authRateLimits.id, rateKey)).catch(() => undefined);

      // Notificar a toda la Mesa Directiva activa (Presidente, Vicepresidente, Secretario)
      const mesaMembers = await db
        .select({ uid: users.uid })
        .from(users)
        .where(
          and(
            eq(users.active, true),
            inArray(users.roleLabel, ['Presidente', 'Vicepresidente', 'Secretario'])
          )
        );
      const coordNote = coordDeclaradaPendiente
        ? ` Declaró coordinación en ${commName} (pendiente de confirmación).`
        : '';
      for (const m of mesaMembers) {
        await createPortalNotification({
          userUid: m.uid,
          type: 'general',
          title: 'Nuevo consejero auto-registrado (sin verificar)',
          message: `${fullName} (${cleanEmail}) se registró declarando cargo "${cargoDeclarado}".${coordNote} Verifica su perfil en Usuarios y Mesa.`,
          linkModule: 'usuarios',
          relatedId: uid,
        });
      }

      await logServerAudit(
        { uid, fullName, roleLabel: forcedRole },
        `Auto-registro completado (cargo declarado: ${cargoDeclarado}${coordDeclaradaPendiente ? ', coord. pendiente' : ''})`,
        'Usuarios y Mesa',
        `${fullName} (${cleanEmail})`
      );

      const token = signSessionToken(insertedUser.uid, insertedUser.email);
      setSessionCookie(req, res, token);
      const userProfile = await buildAuthedUserProfile(insertedUser);

      res.json({
        ok: true,
        token,
        user: userProfile,
        email: cleanEmail,
        message: 'Registro completado con éxito. Ya ingresaste al portal privado del CMJ Flandes.',
      });
    } catch (error) {
      console.error('Self-registration error:', error);
      res.status(500).json({ error: 'No fue posible completar el registro.' });
    }
  });

  app.post('/api/auth/forgot-password', async (req, res) => {
    try {
      const cleanEmail = sanitizePlainText(req.body?.email, 180).toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
        res.status(400).json({ error: 'Ingresa un correo electrónico válido.' });
        return;
      }

      const ip = getClientIp(req);
      const rateKey = `forgot:${sha256Hex(`${cleanEmail}|${ip}`)}`;
      const rate = await checkAndIncrementHourlyRateLimit(rateKey, 6);
      if (!rate.allowed) {
        res.status(429).json({
          error: `Demasiadas solicitudes de recuperación para este correo. Intenta en ${rate.retryAfterMinutes || 15} minutos.`,
        });
        return;
      }

      const [userRow] = await db
        .select()
        .from(users)
        .where(eq(users.email, cleanEmail))
        .limit(1);

      if (!userRow || !userRow.active) {
        res.json({
          ok: true,
          message:
            'Si el correo pertenece a un consejero activo, enviamos un código de 6 dígitos para restablecer la contraseña.',
        });
        return;
      }

      const [pubRow] = await db
        .select({ fullName: publicCouncilors.fullName })
        .from(publicCouncilors)
        .where(eq(publicCouncilors.uid, userRow.uid))
        .limit(1);

      const code = String(crypto.randomInt(100000, 999999));
      const expiresAt = new Date(Date.now() + 20 * 60_000).toISOString();

      await db.insert(councilorTokens).values({
        id: newId('ctok'),
        uid: userRow.uid,
        email: cleanEmail,
        purpose: 'reset_password',
        tokenHash: sha256Hex(`${cleanEmail}:${code}`),
        expiresAt,
      });

      const mailRes = await sendCouncilorPasswordResetEmail({
        to: cleanEmail,
        fullName: pubRow?.fullName || cleanEmail.split('@')[0] || 'Consejero CMJ',
        code,
      });

      res.json({
        ok: true,
        message: mailRes.sent
          ? 'Enviamos un código de 6 dígitos a tu correo electrónico (vence en 20 minutos).'
          : 'Código temporal generado para restablecer tu contraseña.',
        previewCode: mailRes.previewCode,
      });
    } catch (error) {
      console.error('Councilor forgot password failed:', error);
      res.status(500).json({ error: 'No fue posible procesar la solicitud de recuperación.' });
    }
  });

  app.post('/api/auth/reset-password', async (req, res) => {
    try {
      const cleanEmail = sanitizePlainText(req.body?.email, 180).toLowerCase();
      const code = String(req.body?.code || '').trim();
      const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
      const confirmPassword =
        typeof req.body?.confirmPassword === 'string' && req.body.confirmPassword
          ? req.body.confirmPassword
          : newPassword;

      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail) || !/^\d{6}$/.test(code)) {
        res.status(400).json({ error: 'Ingresa tu correo válido y el código de 6 dígitos.' });
        return;
      }
      if (newPassword.length < 8) {
        res.status(400).json({ error: 'La nueva contraseña debe tener al menos 8 caracteres.' });
        return;
      }
      if (newPassword !== confirmPassword) {
        res.status(400).json({ error: 'Las contraseñas no coinciden.' });
        return;
      }

      const [userRow] = await db
        .select()
        .from(users)
        .where(eq(users.email, cleanEmail))
        .limit(1);
      if (!userRow || !userRow.active) {
        res.status(404).json({ error: 'No encontramos una cuenta activa con ese correo.' });
        return;
      }

      const tokenRows = await db
        .select()
        .from(councilorTokens)
        .where(
          and(
            eq(councilorTokens.uid, userRow.uid),
            eq(councilorTokens.purpose, 'reset_password'),
            eq(councilorTokens.usedAt, '')
          )
        )
        .orderBy(desc(councilorTokens.createdAt))
        .limit(5);

      const expectedHash = sha256Hex(`${cleanEmail}:${code}`);
      const nowIso = new Date().toISOString();
      const validToken = tokenRows.find(
        (t) => t.tokenHash === expectedHash && (!t.expiresAt || t.expiresAt >= nowIso)
      );
      if (!validToken) {
        res.status(400).json({ error: 'El código es incorrecto o ya venció. Solicita uno nuevo.' });
        return;
      }

      const nextHash = hashPasswordScrypt(newPassword);
      const [updated] = await db
        .update(users)
        .set({
          passwordHash: nextHash,
          mustChangePassword: false,
          updatedAt: new Date(),
        })
        .where(eq(users.uid, userRow.uid))
        .returning();

      await Promise.all([
        db
          .update(councilorTokens)
          .set({ usedAt: nowIso })
          .where(eq(councilorTokens.id, validToken.id)),
        db
          .update(allowedAccounts)
          .set({
            mustChangePassword: false,
            accountProvisioned: true,
            updatedAt: new Date(),
          })
          .where(eq(allowedAccounts.emailHash, hashEmail(cleanEmail))),
      ]);

      await syncUserChatMemberships(updated.uid);

      const userProfile = await buildAuthedUserProfile(updated);
      await logServerAudit(
        { uid: updated.uid, fullName: userProfile.fullName, roleLabel: userProfile.roleLabel },
        'Restableció su contraseña mediante código por correo',
        'Seguridad',
        cleanEmail
      );

      const token = signSessionToken(updated.uid, updated.email);
      setSessionCookie(req, res, token);

      res.json({
        ok: true,
        token,
        user: userProfile,
      });
    } catch (error) {
      console.error('Councilor reset password failed:', error);
      res.status(500).json({ error: 'No fue posible restablecer la contraseña.' });
    }
  });

  app.post('/api/auth/change-password', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const currentPassword =
        typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
      const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
      const confirmPassword =
        typeof req.body?.confirmPassword === 'string' ? req.body.confirmPassword : '';

      if (!currentPassword || !newPassword) {
        res.status(400).json({ error: 'Completa tu contraseña actual y la nueva contraseña.' });
        return;
      }
      if (newPassword.length < 8) {
        res.status(400).json({
          error: 'La nueva contraseña debe tener al menos 8 caracteres.',
        });
        return;
      }
      if (newPassword !== confirmPassword) {
        res.status(400).json({ error: 'La confirmación no coincide con la nueva contraseña.' });
        return;
      }

      const [userRow] = await db
        .select()
        .from(users)
        .where(eq(users.uid, me.uid))
        .limit(1);
      if (!userRow) {
        res.status(404).json({ error: 'Cuenta de usuario no encontrada.' });
        return;
      }

      if (!verifySecretHash(currentPassword, userRow.passwordHash)) {
        res.status(401).json({ error: 'La contraseña actual es incorrecta.' });
        return;
      }
      if (currentPassword === newPassword) {
        res.status(400).json({ error: 'La nueva contraseña debe ser diferente a la actual.' });
        return;
      }

      const nextHash = hashPasswordScrypt(newPassword);
      const [updated] = await db
        .update(users)
        .set({
          passwordHash: nextHash,
          mustChangePassword: false,
          updatedAt: new Date(),
        })
        .where(eq(users.uid, me.uid))
        .returning();

      await db
        .update(allowedAccounts)
        .set({
          mustChangePassword: false,
          accountProvisioned: true,
          updatedAt: new Date(),
        })
        .where(eq(allowedAccounts.emailHash, hashEmail(userRow.email)));

      await logServerAudit(
        me,
        'Actualizó su contraseña personal',
        'Seguridad',
        userRow.email
      );

      const token = signSessionToken(updated.uid, updated.email);
      setSessionCookie(req, res, token);
      const userProfile = await buildAuthedUserProfile(updated);

      res.json({ ok: true, token, user: userProfile });
    } catch (error) {
      console.error('Change own password error:', error);
      res.status(500).json({ error: 'No fue posible actualizar tu contraseña.' });
    }
  });

  app.post('/api/auth/logout', (req, res) => {
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  app.get('/api/themes', async (_req, res) => {
    try {
      await ensureMinimalStructure();
      const [settingsRows, scheduleRows, customRows] = await Promise.all([
        db.select().from(portalSettings).where(eq(portalSettings.id, 'site_content')).limit(1),
        db
          .select()
          .from(themeSchedules)
          .orderBy(desc(themeSchedules.priority), desc(themeSchedules.createdAt)),
        db.select().from(customThemes).orderBy(desc(customThemes.createdAt)),
      ]);
      const rawSettings = settingsRows[0] || null;
      const typedSchedules = scheduleRows as ThemeScheduleEntry[];
      const typedCustom = customRows as CustomFestiveTheme[];
      const resolvedTheme = resolveActiveThemeForDate({
        settings: rawSettings
          ? {
              activeTheme: rawSettings.activeTheme,
              themeMode: (rawSettings.themeMode as 'manual' | 'auto' | 'programado') || 'manual',
              showThemeCountdown: rawSettings.showThemeCountdown ?? true,
            }
          : null,
        schedules: typedSchedules,
        customThemes: typedCustom,
      });
      const { isoDate: todayIso } = getBogotaDateParts();
      res.json({
        todayBogota: todayIso,
        resolvedTheme,
        settings: {
          activeTheme: rawSettings?.activeTheme || 'default',
          themeMode: rawSettings?.themeMode || 'manual',
          showThemeCountdown: rawSettings?.showThemeCountdown ?? true,
        },
        builtinThemes: FESTIVE_THEMES,
        customThemes: typedCustom,
        schedules: typedSchedules.filter((s) => s.enabled),
        upcomingEvents: getUpcomingFestiveEvents(todayIso, 10),
      });
    } catch (error) {
      console.error('Themes endpoint failed:', error);
      res.status(500).json({ error: 'No fue posible consultar los temas del portal.' });
    }
  });

  app.get('/api/public/state', async (req, res) => {
    try {
      await ensureMinimalStructure();
      await syncElectionsAndTransitionsIfNeeded();
      const { voterKey, actorType, isAuthenticated } = await resolveHeartContext(req);
      await closeExpiredVotes();
      const [
        settingsRows,
        commRows,
        pubRows,
        newsRows,
        galleryRows,
        albumRows,
        docRows,
        surveyRows,
        publicActaRows,
        publicDeptProposals,
        publicDeptOversight,
        publicDeptReports,
        heartCountRows,
        myHeartRows,
        themeScheduleRows,
        customThemeRows,
        voteRows,
        publicIdeasRows,
        agendaRows,
        publicSessionRows,
        civicBundle,
      ] = await Promise.all([
        db.select().from(portalSettings).where(eq(portalSettings.id, 'site_content')).limit(1),
        db.select().from(commissions),
        db.select().from(publicCouncilors).where(eq(publicCouncilors.active, true)),
        db
          .select()
          .from(newsEvents)
          .where(eq(newsEvents.status, 'publicado'))
          .orderBy(desc(newsEvents.createdAt)),
        db
          .select()
          .from(galleryItems)
          .where(eq(galleryItems.status, 'publicado'))
          .orderBy(desc(galleryItems.createdAt)),
        db
          .select()
          .from(galleryAlbums)
          .where(eq(galleryAlbums.status, 'publicado'))
          .orderBy(desc(galleryAlbums.createdAt)),
        db
          .select()
          .from(documents)
          .where(
            and(
              eq(documents.visibility, 'publico'),
              eq(documents.status, 'activo'),
              eq(documents.accessScope, 'publico')
            )
          )
          .orderBy(desc(documents.createdAt)),
        db
          .select()
          .from(callsSurveys)
          .where(eq(callsSurveys.audienceType, 'publico'))
          .orderBy(desc(callsSurveys.createdAt)),
        db
          .select()
          .from(actas)
          .where(and(inArray(actas.publicVisibility, ['publicado', 'programado']), eq(actas.deletedAt, '')))
          .orderBy(desc(actas.year), desc(actas.createdAt)),
        db
          .select()
          .from(deptProposals)
          .where(and(eq(deptProposals.publicApproved, true), eq(deptProposals.visibility, 'publico')))
          .orderBy(desc(deptProposals.createdAt)),
        db
          .select()
          .from(deptOversight)
          .where(and(eq(deptOversight.publicApproved, true), eq(deptOversight.visibility, 'publico')))
          .orderBy(desc(deptOversight.createdAt)),
        db
          .select()
          .from(deptReports)
          .where(and(eq(deptReports.publicApproved, true), eq(deptReports.visibility, 'publico')))
          .orderBy(desc(deptReports.createdAt)),
        db
          .select({
            councilorUid: councilorHearts.councilorUid,
            count: sql<number>`count(*)::int`,
          })
          .from(councilorHearts)
          .groupBy(councilorHearts.councilorUid),
        voterKey
          ? db
              .select({ councilorUid: councilorHearts.councilorUid })
              .from(councilorHearts)
              .where(eq(councilorHearts.voterKey, voterKey))
          : Promise.resolve([]),
        db
          .select()
          .from(themeSchedules)
          .where(eq(themeSchedules.enabled, true))
          .orderBy(desc(themeSchedules.priority)),
        db.select().from(customThemes).orderBy(desc(customThemes.createdAt)),
        db.select().from(votes).orderBy(desc(votes.createdAt)),
        db
          .select()
          .from(ideasInbox)
          .where(
            and(
              eq(ideasInbox.publicVisible, true),
              inArray(ideasInbox.status, ['nueva', 'en_revision', 'aprobada', 'en_ejecucion', 'completada'])
            )
          )
          .orderBy(desc(ideasInbox.createdAt))
          .limit(36),
        db.select().from(agendaEvents).orderBy(desc(agendaEvents.dateIso)).limit(40),
        db.select().from(sessions).orderBy(desc(sessions.dateIso)).limit(24),
        getCivicPublicStateBundle(),
      ]);

      const heartCounts: Record<string, number> = {};
      for (const row of heartCountRows) {
        heartCounts[row.councilorUid] = Number(row.count || 0);
      }
      const myHeartedUids = myHeartRows.map((r) => r.councilorUid);

      const sortedGallery = [...galleryRows].sort((a, b) => {
        const orderDiff = (a.sortOrder ?? 0) - (b.sortOrder ?? 0);
        if (orderDiff !== 0) return orderDiff;
        return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
      });

      const nowIso = new Date().toISOString();
      const isPublicActa = (a: typeof publicActaRows[number]) => {
        if (a.deletedAt) return false;
        if (a.publicVisibility === 'publicado') return true;
        if (a.publicVisibility === 'programado' && a.publicPublishAt && a.publicPublishAt <= nowIso) {
          return true;
        }
        return false;
      };

      const sanitizePublicActa = (a: typeof publicActaRows[number]) => ({
        ...a,
        development: a.redactSensitive
          ? 'Detalle reservado para protección de datos personales (Ley 1581 de 2012). Consulta el orden del día, proposiciones, compromisos, firmas y código de verificación.'
          : a.development,
        comments: [],
        history: [],
      });

      const publicActas = publicActaRows.filter(isPublicActa).map(sanitizePublicActa);
      const publishedNews = newsRows.filter((n) => !n.publishAt || n.publishAt <= nowIso);
      const actaEngagementMap = await computeActaEngagementSummaries(
        publicActas.map((a) => a.id),
        voterKey,
        isAuthenticated,
        actorType || undefined
      );

      const rawSettings = settingsRows[0] || null;
      const typedSchedules = themeScheduleRows as ThemeScheduleEntry[];
      const typedCustom = customThemeRows as CustomFestiveTheme[];
      const resolvedTheme = resolveActiveThemeForDate({
        settings: rawSettings
          ? {
              activeTheme: rawSettings.activeTheme,
              themeMode: (rawSettings.themeMode as 'manual' | 'auto' | 'programado') || 'manual',
              showThemeCountdown: rawSettings.showThemeCountdown ?? true,
            }
          : null,
        schedules: typedSchedules,
        customThemes: typedCustom,
      });

      const commMap = new Map(commRows.map((c) => [c.id, c.name]));
      const linkedSessionIds = new Set(
        agendaRows.map((ev) => ev.linkedSessionId).filter(Boolean)
      );
      const parseSessionTimeRange = (range: string): { start: string; end: string } => {
        const cleaned = (range || '').trim();
        const m = cleaned.match(/(\d{1,2}:\d{2})\s*[-–a]\s*(\d{1,2}:\d{2})/i);
        if (m) return { start: m[1], end: m[2] };
        const single = cleaned.match(/(\d{1,2}:\d{2})/);
        if (single) return { start: single[1], end: '' };
        return { start: '09:00', end: '11:00' };
      };

      const publicCalendarEvents: PublicCalendarEvent[] = [
        ...agendaRows.map((ev) => ({
          id: ev.id,
          title: ev.title,
          description: ev.description,
          eventType: (ev.eventType as PublicCalendarEvent['eventType']) || 'actividad',
          dateIso: ev.dateIso,
          startTime: ev.startTime || '09:00',
          endTime: ev.endTime || '11:00',
          location: ev.location || 'Flandes, Tolima',
          commissionId: ev.commissionId || '',
          commissionName: ev.commissionId ? commMap.get(ev.commissionId) || '' : '',
          source: 'agenda' as const,
        })),
        ...publicSessionRows
          .filter((s) => !linkedSessionIds.has(s.id))
          .map((s) => {
            const parsedTime = parseSessionTimeRange(s.timeRange);
            return {
              id: `sess-${s.id}`,
              title: s.title,
              description: s.agenda ? s.agenda.slice(0, 260) : `Sesión ${s.sessionType}`,
              eventType: 'sesion' as const,
              dateIso: s.dateIso,
              startTime: parsedTime.start,
              endTime: parsedTime.end,
              location: s.location || 'Recinto CMJ Flandes',
              commissionId: s.commissionId || '',
              commissionName: s.commissionId ? commMap.get(s.commissionId) || '' : '',
              source: 'sesion' as const,
            };
          }),
      ]
        .filter((ev) => Boolean(ev.dateIso))
        .sort((a, b) => `${a.dateIso} ${a.startTime}`.localeCompare(`${b.dateIso} ${b.startTime}`));

      res.json({
        settings: rawSettings
          ? {
              ...rawSettings,
              themeMode: (rawSettings.themeMode as 'manual' | 'auto' | 'programado') || 'manual',
              showThemeCountdown: rawSettings.showThemeCountdown ?? true,
              resolvedTheme,
            }
          : null,
        customThemes: typedCustom,
        themeSchedules: typedSchedules,
        commissions: commRows.sort((a, b) => a.number - b.number),
        publicCouncilors: pubRows.map((c) => ({
          ...c,
          email: '',
          phone: '',
          documentNumber: '',
          neighborhood: '',
          birthDate: '',
          suspensionReason: '',
        })),
        newsEvents: publishedNews,
        galleryItems: sortedGallery,
        galleryAlbums: albumRows,
        documents: docRows,
        callsSurveys: surveyRows,
        actas: publicActas,
        actaEngagementMap,
        publicVotes: sanitizePublicVotes(voteRows, commRows, pubRows),
        publicIdeas: publicIdeasRows.map((i) => ({
          id: i.id,
          title: i.title,
          description: i.description,
          category: i.category,
          commissionId: i.commissionId,
          authorName: i.authorName,
          status: i.status,
          upvotesCount: Array.isArray(i.upvoterUids) ? i.upvoterUids.length : 0,
          createdAt: i.createdAt,
        })),
        publicCalendarEvents,
        heartCounts,
        myHeartedUids,
        publicDepartamental: {
          proposals: publicDeptProposals.map(({ authorUid: _uid, ...rest }) => rest),
          oversight: publicDeptOversight.map(({ authorUid: _uid, ...rest }) => rest),
          reports: publicDeptReports.map(({ authorUid: _uid, ...rest }) => rest),
        },
        ...civicBundle,
      });
    } catch (error) {
      console.error('Public state fetch failed:', error);
      res.status(500).json({ error: 'Error al cargar datos públicos del portal.' });
    }
  });

  app.get('/api/public/actas/verify', async (req, res) => {
    try {
      await ensureMinimalStructure();
      const rawCode = decodeURIComponent(String(req.query.code || '').trim()).toUpperCase();
      if (!rawCode) {
        res.status(400).json({ verified: false, error: 'Ingresa el código SHA-256 o consecutivo del acta.' });
        return;
      }
      const [candidates, pubRows, commRows, termRows] = await Promise.all([
        db.select().from(actas),
        db.select().from(publicCouncilors),
        db.select().from(commissions),
        db.select().from(roleTerms),
      ]);

      const nowIso = new Date().toISOString();
      const match = candidates.find((a) => {
        if (a.deletedAt) return false;
        const isPub =
          a.publicVisibility === 'publicado' ||
          (a.publicVisibility === 'programado' && Boolean(a.publicPublishAt) && a.publicPublishAt <= nowIso);
        const isSignedOfficial =
          Boolean(a.verificationHash) &&
          (['aprobada', 'firmada', 'archivada'].includes(a.status) || (a.signatures || []).length > 0);
        if (!isPub && !isSignedOfficial) return false;
        return (
          a.verificationHash.toUpperCase() === rawCode ||
          a.consecutive.toUpperCase() === rawCode
        );
      });

      if (!match) {
        res.json({ verified: false });
        return;
      }

      const isPub =
        match.publicVisibility === 'publicado' ||
        (match.publicVisibility === 'programado' && Boolean(match.publicPublishAt) && match.publicPublishAt <= nowIso);

      const recomputedHash = computeActaVerificationHash({
        id: match.id,
        consecutive: match.consecutive,
        title: match.title,
        meetingDate: match.meetingDate,
        agenda: match.agenda,
        development: match.development,
        propositions: match.propositions,
        commitmentsSummary: match.commitmentsSummary,
        closingNotes: match.closingNotes,
      });
      const tampered = Boolean(match.verificationHash && recomputedHash !== match.verificationHash);

      const completion = mapSignaturesToInstitutionalSlots({
        scope: match.commissionId ? 'commission' : 'cmj',
        commissionId: match.commissionId,
        requiredSignatoryRoles: match.requiredSignatoryRoles || [],
        signatures: match.signatures || [],
        roleTerms: termRows as unknown as RoleTerm[],
        publicCouncilors: pubRows as unknown as PublicCouncilor[],
        commissions: commRows as unknown as Commission[],
      });

      res.json({
        verified: true,
        tampered,
        recomputedHash,
        acta: {
          id: match.id,
          consecutive: match.consecutive,
          year: match.year,
          title: match.title,
          meetingDate: match.meetingDate,
          location: match.location,
          status: match.status,
          verificationHash: match.verificationHash,
          isCorrection: Boolean(match.isCorrection),
          isPublic: isPub,
          scannedPdfUrl: isPub ? match.scannedPdfUrl || '' : '',
          signatures: (match.signatures || []).map((s) => ({
            name: s.name,
            roleLabel: s.roleLabel,
            signedAt: s.signedAt,
            hash: s.hash,
            status: s.status || 'firmado',
            observation: s.observation || '',
          })),
          signatureProgress: {
            completedCount: completion.completedCount,
            requiredCount: completion.requiredCount,
            isFullySigned: completion.isFullySigned,
            slots: completion.slots.map((slot) => ({
              key: slot.key,
              roleLabel: slot.roleLabel,
              signatureTitle: slot.signatureTitle,
              assignedHolderName: slot.assignedHolderName,
              status: slot.status,
              signedByName: slot.signedByName,
              signedAt: slot.signedAt,
              hash: slot.hash,
              observation: slot.observation || '',
            })),
          },
        },
      });
    } catch (error) {
      console.error('Public acta verification failed:', error);
      res.status(500).json({ verified: false, error: 'No fue posible verificar el acta.' });
    }
  });

  app.get(
    '/api/private/state',
    async (_req, _res, next) => {
      try {
        await syncElectionsAndTransitionsIfNeeded();
      } catch (err) {
        console.error('Transition pre-sync skipped:', err);
      }
      next();
    },
    requireAuth,
    async (req: AuthedRequest, res) => {
      try {
        const payload = await buildPrivatePayload(req.authUser!);
        res.json(payload);
      } catch (error) {
        console.error('Private state fetch failed:', error);
        res.status(500).json({ error: 'Error al cargar datos internos del portal.' });
      }
    }
  );

  app.get('/api/public/certificates/verify', async (req, res) => {
    try {
      await ensureMinimalStructure();
      const rawCode = String(req.query.code || '').trim().toUpperCase();
      if (!rawCode || rawCode.length < 4) {
        res.status(400).json({ status: 'not_found', error: 'Ingresa un código de certificado válido (ej. CMJ-CERT-2026-XXXXXX).' });
        return;
      }
      const [match] = await db
        .select()
        .from(certificates)
        .where(eq(certificates.verificationCode, rawCode))
        .limit(1);

      if (!match) {
        res.json({ status: 'not_found' });
        return;
      }

      res.json({
        status: match.revoked ? 'revoked' : 'valid',
        certificate: {
          verificationCode: match.verificationCode,
          recipientName: match.recipientName,
          recipientRole: match.recipientRole,
          commissionName: match.commissionName,
          periodLabel: match.periodLabel,
          certType: match.certType,
          title: match.title,
          summary: match.summary,
          metrics: match.metrics,
          issuedByName: match.issuedByName,
          issuedAt: match.issuedAt ? new Date(match.issuedAt).toISOString() : '',
          revoked: Boolean(match.revoked),
          revokeReason: match.revokeReason || '',
          revokedAt: match.revokedAt || '',
        },
      });
    } catch (error) {
      console.error('Public certificate verification failed:', error);
      res.status(500).json({ status: 'not_found', error: 'No fue posible verificar el certificado.' });
    }
  });

  app.post('/api/public/survey-response', async (req, res) => {
    try {
      const { surveyId, selectedOption, answers, respondentName, respondentEmail, comment } = req.body || {};
      if (!surveyId || !respondentName) {
        res.status(400).json({ error: 'Completa tu nombre y responde la encuesta.' });
        return;
      }

      const [survey] = await db
        .select()
        .from(callsSurveys)
        .where(eq(callsSurveys.id, String(surveyId)))
        .limit(1);
      if (!survey || survey.status !== 'abierta') {
        res.status(400).json({ error: 'Esta convocatoria o encuesta ya está cerrada.' });
        return;
      }
      if (survey.audienceType && survey.audienceType !== 'publico') {
        res.status(403).json({ error: 'Esta consulta es de uso interno para consejeros.' });
        return;
      }

      const cleanAnswers: Record<string, string | string[] | number> = {};
      if (answers && typeof answers === 'object') {
        for (const [k, v] of Object.entries(answers as Record<string, unknown>)) {
          if (Array.isArray(v)) cleanAnswers[k] = v.map((x) => String(x).trim()).filter(Boolean);
          else if (typeof v === 'number') cleanAnswers[k] = v;
          else if (typeof v === 'string') cleanAnswers[k] = v.trim().slice(0, 600);
        }
      }
      const firstVal = Object.values(cleanAnswers)[0];
      const resolvedOption =
        typeof selectedOption === 'string' && selectedOption.trim()
          ? selectedOption.trim().slice(0, 160)
          : Array.isArray(firstVal)
            ? firstVal.join(', ').slice(0, 160)
            : firstVal !== undefined
              ? String(firstVal).slice(0, 160)
              : '';

      if (!resolvedOption) {
        res.status(400).json({ error: 'Selecciona una opción o completa la encuesta.' });
        return;
      }

      const id = newId('resp');
      await db.insert(surveyResponses).values({
        id,
        surveyId: survey.id,
        selectedOption: resolvedOption,
        answers: cleanAnswers,
        respondentUid: '',
        respondentName: survey.anonymous ? 'Ciudadano anónimo' : String(respondentName).trim().slice(0, 120),
        respondentEmail: survey.anonymous ? '' : String(respondentEmail || '').trim().slice(0, 180),
        comment: String(comment || '').trim().slice(0, 600),
      });

      await db
        .update(callsSurveys)
        .set({
          responseCount: sql`${callsSurveys.responseCount} + 1`,
          updatedAt: new Date(),
        })
        .where(eq(callsSurveys.id, survey.id));

      res.json({ id, ok: true });
    } catch (error) {
      console.error('Survey response failed:', error);
      res.status(500).json({ error: 'No se pudo registrar tu respuesta.' });
    }
  });

  app.post('/api/public/contact-message', async (req, res) => {
    try {
      const ip = getClientIpAddress(req);
      const rate = await checkAndIncrementHourlyRateLimit(`pub_contact:${ip}`, 15);
      if (!rate.allowed) {
        res.status(429).json({
          error: `Has enviado demasiados mensajes en esta hora. Intenta en ${rate.retryAfterMinutes || 15} minutos.`,
        });
        return;
      }

      const body = req.body || {};
      const { senderName, senderEmail, subject, message, category, targetType, targetUid } = body;
      if (!senderName || !senderEmail || !subject || !message) {
        res.status(400).json({ error: 'Todos los campos obligatorios deben estar completos.' });
        return;
      }

      const cleanTargetType =
        targetType === 'councilor' || targetType === 'any' ? targetType : 'board';
      const cleanTargetUid =
        cleanTargetType === 'councilor' ? String(targetUid || '').trim().slice(0, 80) : '';

      const id = newId('msg');
      await db.insert(contactMessages).values({
        id,
        senderName: String(senderName).trim().slice(0, 120),
        senderEmail: String(senderEmail).trim().slice(0, 180),
        subject: String(subject).trim().slice(0, 180),
        message: String(message).trim().slice(0, 2000),
        category: String(category || 'Consulta').trim().slice(0, 64),
        targetType: cleanTargetType,
        targetUid: cleanTargetUid,
        radicado: '',
        citizenUid: '',
        status: 'nuevo',
      });

      const activeUsers = await db.select().from(users).where(eq(users.active, true));
      const boardUids = activeUsers.filter((u) => isLeadershipTier(u.accessTier)).map((u) => u.uid);
      const notifySet = new Set(boardUids);
      if (cleanTargetUid && activeUsers.some((u) => u.uid === cleanTargetUid)) {
        notifySet.add(cleanTargetUid);
      }
      for (const nUid of notifySet) {
        await createPortalNotification({
          userUid: nUid,
          type: 'general',
          title: 'Nuevo mensaje en Buzón Público (sin cuenta)',
          message: `${String(senderName).trim().slice(0, 80)}: ${String(subject).trim().slice(0, 120)}`,
          linkModule: 'buzon',
          relatedId: id,
        });
      }

      res.json({ id, ok: true });
    } catch (error) {
      console.error('Contact message failed:', error);
      res.status(500).json({ error: 'No se pudo enviar el mensaje ciudadano.' });
    }
  });
}
