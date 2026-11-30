import crypto from 'node:crypto';
import express from 'express';
import { and, desc, eq, inArray } from 'drizzle-orm';
import { db } from '../../../db/index.ts';
import {
  chatMembers,
  citizenAccounts,
  citizenCases,
  citizenTokens,
  commissions,
  mediaFiles,
  notifications,
  publicCouncilors,
} from '../../../db/schema.ts';
import {
  clearCitizenSessionCookie,
  newId,
  resolveAuthUser,
  setCitizenSessionCookie,
} from '../../helpers.ts';
import {
  hashPasswordScrypt,
  isLeadershipTier,
  sha256Hex,
  signCitizenSessionToken,
  verifySecretHash,
} from '../../security.ts';
import {
  sendCitizenPasswordResetEmail,
  sendCitizenVerificationEmail,
  sendCitizenWelcomeEmail,
} from '../../services/mailer.ts';
import {
  checkAndIncrementHourlyRateLimit,
  getClientIpAddress,
} from '../../services/captchaAndRateLimit.ts';
import { ensureCitizenPortalConfig } from '../../services/citizenConfig.ts';
import {
  sanitizePlainText,
  validateSafeAvatarBuffer,
} from '../../services/chatMediaValidation.ts';
import type { CitizenRecipientOption, RoleLabel } from '../../../types/cmj.ts';
import {
  CITIZEN_REG_HOURLY_LIMIT,
  type CitizenAuthedRequest,
  isStrongCitizenPassword,
  issueCitizenVerificationToken,
  requireCitizenAuth,
  resolveCitizenSession,
  serializeCitizenAccount,
} from './citizenHelpers.ts';

export function registerCitizenAuthRoutes(app: express.Express) {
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
          requireEmailVerification: config.requireEmailVerification,
          legalNoticeRegister: config.legalNoticeRegister,
          legalNoticeMailbox: config.legalNoticeMailbox,
          legalNoticeChat: config.legalNoticeChat,
          dataPolicyText: config.dataPolicyText,
          reviewedByLegal: config.reviewedByLegal,
          legalReviewNote: config.legalReviewNote,
        },
        recipients,
      });
    } catch (error) {
      console.error('GET /api/public/citizen-config error:', error);
      res.status(500).json({ error: 'No fue posible cargar la configuración del canal ciudadano.' });
    }
  });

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

      const [existing] = await db
        .select()
        .from(citizenAccounts)
        .where(eq(citizenAccounts.email, email))
        .limit(1);

      const portalConfig = await ensureCitizenPortalConfig();
      const requiresVerification = Boolean(portalConfig.requireEmailVerification);

      if (existing && !existing.deletedAt) {
        if (requiresVerification && existing.status === 'verificando_correo' && !existing.emailVerified) {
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
        await db
          .update(citizenAccounts)
          .set({ email: `deleted_${existing.uid}_${Date.now()}@anonymized.local` })
          .where(eq(citizenAccounts.uid, existing.uid));
      }

      const initialStatus = requiresVerification ? 'verificando_correo' : 'aprobada';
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
        emailVerified: !requiresVerification,
        status: initialStatus,
        rejectionReason: '',
        suspensionReason: '',
        reviewedByUid: '',
        reviewedByName: '',
        reviewedAt: '',
        deletedAt: '',
      });

      if (requiresVerification) {
        const code = await issueCitizenVerificationToken(uid, email);
        const mailRes = await sendCitizenVerificationEmail({ to: email, fullName, code });

        res.json({
          ok: true,
          requiresVerification: true,
          email,
          previewCode: mailRes.previewCode,
          previewNote: mailRes.previewNote,
        });
        return;
      }

      const [createdAcc] = await db
        .select()
        .from(citizenAccounts)
        .where(eq(citizenAccounts.uid, uid))
        .limit(1);

      const token = signCitizenSessionToken(uid, email);
      setCitizenSessionCookie(req, res, token);

      sendCitizenWelcomeEmail({ to: email, fullName }).catch((err) =>
        console.error('Citizen welcome email error:', err)
      );

      res.json({
        ok: true,
        requiresVerification: false,
        email,
        token,
        citizen: serializeCitizenAccount(
          createdAcc || {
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
            guardianAuthorized: isMinor,
            acceptedTermsAt: nowIso,
            acceptedDataPolicyAt: nowIso,
            emailVerified: true,
            status: 'aprobada',
            rejectionReason: '',
            suspensionReason: '',
            reviewedByUid: '',
            reviewedByName: '',
            reviewedAt: '',
            deletedAt: '',
            createdAt: new Date(),
            updatedAt: new Date(),
          }
        ),
        message: '¡Bienvenido! Tu cuenta ya está activa.',
      });
    } catch (error) {
      console.error('POST /api/citizen/register error:', error);
      res.status(500).json({ error: 'No fue posible completar tu registro ciudadano.' });
    }
  });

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
            status: 'aprobada',
            updatedAt: new Date(),
          })
          .where(eq(citizenAccounts.uid, acc.uid)),
      ]);

      const [updatedAcc] = await db
        .select()
        .from(citizenAccounts)
        .where(eq(citizenAccounts.uid, acc.uid))
        .limit(1);

      const token = signCitizenSessionToken(acc.uid, acc.email);
      setCitizenSessionCookie(req, res, token);

      sendCitizenWelcomeEmail({ to: acc.email, fullName: acc.fullName }).catch((err) =>
        console.error('Citizen welcome email error:', err)
      );

      res.json({
        ok: true,
        status: 'aprobada',
        token,
        citizen: serializeCitizenAccount(updatedAcc || { ...acc, emailVerified: true, status: 'aprobada' }),
        message: '¡Bienvenido! Tu cuenta ya está activa.',
      });
    } catch (error) {
      console.error('POST /api/citizen/verify-email error:', error);
      res.status(500).json({ error: 'No se pudo verificar tu correo electrónico.' });
    }
  });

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

      const portalConfig = await ensureCitizenPortalConfig();

      if (acc.status === 'rechazada') {
        res.status(403).json({
          error: acc.rejectionReason
            ? `Tu cuenta fue rechazada: ${acc.rejectionReason}`
            : 'Tu cuenta ciudadana fue deshabilitada.',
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

      if (portalConfig.requireEmailVerification && (!acc.emailVerified || acc.status === 'verificando_correo')) {
        res.status(403).json({
          error: 'Debes verificar tu correo electrónico antes de ingresar.',
          code: 'CITIZEN_EMAIL_UNVERIFIED',
          email: acc.email,
        });
        return;
      }

      let finalAcc = acc;
      if (acc.status === 'pendiente' || (!portalConfig.requireEmailVerification && acc.status === 'verificando_correo')) {
        await db
          .update(citizenAccounts)
          .set({ status: 'aprobada', emailVerified: true, updatedAt: new Date() })
          .where(eq(citizenAccounts.uid, acc.uid));
        finalAcc = { ...acc, status: 'aprobada', emailVerified: true };
      }

      if (finalAcc.status !== 'aprobada') {
        res.status(403).json({ error: 'Tu cuenta no se encuentra activa.' });
        return;
      }

      const token = signCitizenSessionToken(finalAcc.uid, finalAcc.email);
      setCitizenSessionCookie(req, res, token);

      res.json({
        token,
        citizen: serializeCitizenAccount(finalAcc),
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
      const [acc, portalConfig] = await Promise.all([
        resolveCitizenSession(req),
        ensureCitizenPortalConfig(),
      ]);
      if (!acc) {
        res.json({ citizen: null });
        return;
      }
      if (acc.status === 'suspendida' || acc.status === 'rechazada' || acc.status === 'eliminada') {
        res.json({ citizen: null });
        return;
      }
      if (portalConfig.requireEmailVerification && (!acc.emailVerified || acc.status === 'verificando_correo')) {
        res.json({ citizen: null });
        return;
      }
      res.json({ citizen: serializeCitizenAccount(acc) });
    } catch (error) {
      console.error('GET /api/citizen/me error:', error);
      res.status(500).json({ error: 'Error consultando sesión ciudadana.' });
    }
  });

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

      if (!acc || acc.deletedAt || acc.status === 'suspendida' || acc.status === 'rechazada') {
        res.json({
          ok: true,
          message: 'Si tu correo está registrado y activo, recibirás un código de recuperación.',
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

      const notifyOnReply =
        typeof body.notifyOnReply === 'boolean' ? body.notifyOnReply : acc.notifyOnReply !== false;
      const notifyOnStatus =
        typeof body.notifyOnStatus === 'boolean' ? body.notifyOnStatus : acc.notifyOnStatus !== false;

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
          notifyOnReply,
          notifyOnStatus,
          updatedAt: new Date(),
        })
        .where(eq(citizenAccounts.uid, acc.uid));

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

  app.get('/api/citizen/notifications', requireCitizenAuth, async (req: CitizenAuthedRequest, res) => {
    try {
      const acc = req.citizenAccount!;
      const rows = await db
        .select()
        .from(notifications)
        .where(eq(notifications.userUid, acc.uid))
        .orderBy(desc(notifications.createdAt))
        .limit(50);

      res.json({
        notifications: rows.map((n) => ({
          id: n.id,
          type: n.type,
          title: n.title,
          message: n.message,
          relatedId: n.relatedId,
          read: Boolean(n.read),
          createdAt: new Date(n.createdAt).toISOString(),
        })),
      });
    } catch (error) {
      console.error('GET /api/citizen/notifications error:', error);
      res.status(500).json({ error: 'No fue posible consultar tus notificaciones.' });
    }
  });

  app.post('/api/citizen/notifications/read-all', requireCitizenAuth, async (req: CitizenAuthedRequest, res) => {
    try {
      const acc = req.citizenAccount!;
      await db
        .update(notifications)
        .set({ read: true })
        .where(and(eq(notifications.userUid, acc.uid), eq(notifications.read, false)));
      res.json({ ok: true });
    } catch (error) {
      console.error('POST /api/citizen/notifications/read-all error:', error);
      res.status(500).json({ error: 'No fue posible marcar las notificaciones.' });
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
}
