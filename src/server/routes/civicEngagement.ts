import crypto from 'node:crypto';
import type express from 'express';
import { GoogleGenAI } from '@google/genai';
import { desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  actas,
  attendanceRecords,
  commissions,
  commitments,
  ideasInbox,
  participatoryBudgetVotes,
  sessions,
  territoryReports,
  users,
  volunteerRecords,
  votes,
  workPlans,
  youthCollectives,
  youthOpportunities,
} from '../../db/schema.ts';
import {
  buildVolunteerVerificationCode,
  FLANDES_SECTORS,
  summarizeBudgetVotes,
  validateBudgetDistribution,
} from '../../lib/youthKnowledgeBase.ts';
import type {
  ParticipatoryBudgetSummary,
  PublicTimelineMilestone,
  PublicTransparencyMetrics,
  PublicWorkPlanAxisMetric,
  TerritoryReport,
  VolunteerRecord,
  YouthCollective,
  YouthOpportunity,
} from '../../types/cmj.ts';
import {
  type AuthedRequest,
  createPortalNotification,
  ensureMinimalStructure,
  isSafeUrl,
  logServerAudit,
  newId,
  requireAuth,
  sendPermissionDenied,
  userHasPermission,
} from '../helpers.ts';
import { isLeadershipTier } from '../security.ts';
import {
  checkAndIncrementHourlyRateLimit,
  getClientIpAddress,
} from '../services/captchaAndRateLimit.ts';
import { resolveHeartContext } from './councilorPublicProfiles.ts';

function sanitizePlain(input: unknown, maxLen: number): string {
  return String(input || '')
    .replace(/[\u0000-\u001F\u007F<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

const LEGACY_CIVIC_SEED_IDS = {
  budget: ['pb_seed_1', 'pb_seed_2', 'pb_seed_3'],
  reports: ['rep_seed_1', 'rep_seed_2', 'rep_seed_3'],
  collectives: ['col_seed_1', 'col_seed_2', 'col_seed_3'],
  opportunities: ['opp_seed_1', 'opp_seed_2', 'opp_seed_3'],
};

let civicSeedCleanupPromise: Promise<void> | null = null;

export async function ensureCivicStarterSeeds(): Promise<void> {
  if (civicSeedCleanupPromise) return civicSeedCleanupPromise;

  civicSeedCleanupPromise = (async () => {
    try {
      await Promise.all([
        db
          .delete(participatoryBudgetVotes)
          .where(inArray(participatoryBudgetVotes.id, LEGACY_CIVIC_SEED_IDS.budget)),
        db
          .delete(territoryReports)
          .where(inArray(territoryReports.id, LEGACY_CIVIC_SEED_IDS.reports)),
        db
          .delete(youthCollectives)
          .where(inArray(youthCollectives.id, LEGACY_CIVIC_SEED_IDS.collectives)),
        db
          .delete(youthOpportunities)
          .where(inArray(youthOpportunities.id, LEGACY_CIVIC_SEED_IDS.opportunities)),
      ]);
    } catch (err) {
      civicSeedCleanupPromise = null;
      console.error('Civic legacy seed cleanup error:', err);
    }
  })();

  return civicSeedCleanupPromise;
}

export async function getCivicPublicStateBundle(): Promise<{
  participatoryBudgetSummary: ParticipatoryBudgetSummary;
  territoryReports: TerritoryReport[];
  youthCollectives: YouthCollective[];
  youthOpportunities: YouthOpportunity[];
  volunteerVerifiedCount: number;
  transparencyMetrics: PublicTransparencyMetrics;
}> {
  await ensureCivicStarterSeeds();

  const [
    budgetRows,
    reportRows,
    collectiveRows,
    oppRows,
    volunteerCountRows,
    workPlanRows,
    commitmentRows,
    sessionRows,
    attendanceRows,
    actaRows,
    ideaRows,
    voteRows,
    commRows,
  ] = await Promise.all([
    db.select().from(participatoryBudgetVotes),
    db.select().from(territoryReports).orderBy(desc(territoryReports.supportsCount), desc(territoryReports.createdAt)),
    db.select().from(youthCollectives).where(eq(youthCollectives.status, 'verificado')).orderBy(desc(youthCollectives.createdAt)),
    db.select().from(youthOpportunities).where(eq(youthOpportunities.active, true)).orderBy(desc(youthOpportunities.createdAt)),
    db.select({ c: sql<number>`count(*)::int` }).from(volunteerRecords).where(eq(volunteerRecords.status, 'certificado')),
    db.select().from(workPlans),
    db.select().from(commitments),
    db.select().from(sessions).orderBy(desc(sessions.dateIso)),
    db.select().from(attendanceRecords),
    db.select().from(actas).where(eq(actas.deletedAt, '')).orderBy(desc(actas.meetingDate)),
    db.select().from(ideasInbox),
    db.select().from(votes).orderBy(desc(votes.createdAt)),
    db.select().from(commissions),
  ]);

  const commMap = new Map(commRows.map((c) => [c.id, c.name]));

  // Presupuesto participativo
  const participatoryBudgetSummary = summarizeBudgetVotes(
    budgetRows.map((r) => ({
      deporte: r.deporte,
      cultura: r.cultura,
      empleo: r.empleo,
      ambiente: r.ambiente,
      educacion: r.educacion,
      saludMental: r.saludMental,
    }))
  );

  // Plan de Trabajo agrupado por eje estratégico
  const axisMap = new Map<string, { total: number; completed: number; progressSum: number }>();
  for (const wp of workPlanRows) {
    const axisName = (wp.axis || 'Agenda Juvenil General').trim();
    const cur = axisMap.get(axisName) || { total: 0, completed: 0, progressSum: 0 };
    cur.total += 1;
    if (wp.status === 'completado') cur.completed += 1;
    cur.progressSum += Math.max(0, Math.min(100, Number(wp.progress) || 0));
    axisMap.set(axisName, cur);
  }
  const axes: PublicWorkPlanAxisMetric[] = Array.from(axisMap.entries()).map(([axis, stats]) => ({
    axis,
    total: stats.total,
    completed: stats.completed,
    avgProgress: Math.round(stats.progressSum / Math.max(1, stats.total)),
  }));

  // Asistencia promedio agregada (sin exponer PII)
  let attendedCount = 0;
  for (const rec of attendanceRows) {
    if (rec.status === 'presente' || rec.status === 'tarde') attendedCount += 1;
  }
  const attendanceAverageRate =
    attendanceRows.length > 0 ? Math.round((attendedCount / attendanceRows.length) * 100) : 0;

  const nowIso = new Date().toISOString();
  const publicActas = actaRows.filter(
    (a) =>
      a.publicVisibility === 'publicado' ||
      (a.publicVisibility === 'programado' && Boolean(a.publicPublishAt) && a.publicPublishAt <= nowIso)
  );

  // Línea de tiempo institucional
  const timeline: PublicTimelineMilestone[] = [
    ...publicActas.slice(0, 8).map((a) => ({
      id: `tl_acta_${a.id}`,
      kind: 'acta' as const,
      dateIso: a.meetingDate || String(a.createdAt).slice(0, 10),
      title: `${a.consecutive} · ${a.title}`,
      subtitle: a.commissionId ? commMap.get(a.commissionId) || 'Plenaria CMJ' : 'Plenaria CMJ',
    })),
    ...sessionRows.slice(0, 6).map((s) => ({
      id: `tl_sess_${s.id}`,
      kind: 'sesion' as const,
      dateIso: s.dateIso || '',
      title: s.title,
      subtitle: `Sesión ${s.sessionType} · ${s.location || 'Flandes'}`,
    })),
    ...voteRows
      .filter((v) => v.publicVisibility === 'publicado' && v.status === 'cerrada')
      .slice(0, 6)
      .map((v) => ({
        id: `tl_vote_${v.id}`,
        kind: 'votacion' as const,
        dateIso: (v.closesAt || String(v.createdAt)).slice(0, 10),
        title: v.title,
        subtitle: v.resultSummary || 'Decisión democrática oficial',
      })),
    ...workPlanRows
      .filter((w) => w.status === 'completado')
      .slice(0, 6)
      .map((w) => ({
        id: `tl_wp_${w.id}`,
        kind: 'meta' as const,
        dateIso: (w.dueDate || String(w.updatedAt)).slice(0, 10),
        title: w.title,
        subtitle: `Meta cumplida · ${w.axis}`,
      })),
  ]
    .filter((item) => Boolean(item.dateIso))
    .sort((a, b) => b.dateIso.localeCompare(a.dateIso))
    .slice(0, 14);

  const transparencyMetrics: PublicTransparencyMetrics = {
    workPlansTotal: workPlanRows.length,
    workPlansCompleted: workPlanRows.filter((w) => w.status === 'completado').length,
    commitmentsTotal: commitmentRows.length,
    commitmentsCompleted: commitmentRows.filter((c) => c.status === 'cumplido').length,
    sessionsHeld: sessionRows.length,
    attendanceAverageRate,
    publicActasCount: publicActas.length,
    executedIdeasCount: ideaRows.filter(
      (i) => i.status === 'aprobada' || i.status === 'en_ejecucion' || i.status === 'completada'
    ).length,
    axes,
    timeline,
  };

  return {
    participatoryBudgetSummary,
    territoryReports: reportRows.map((r) => ({
      id: r.id,
      sectorId: r.sectorId,
      sectorName: r.sectorName,
      category: r.category as TerritoryReport['category'],
      title: r.title,
      description: r.description,
      authorName: r.authorName,
      status: r.status as TerritoryReport['status'],
      responseNote: r.responseNote || '',
      supportsCount: r.supportsCount || 1,
      createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : new Date().toISOString(),
      updatedAt: r.updatedAt ? new Date(r.updatedAt).toISOString() : undefined,
    })),
    youthCollectives: collectiveRows.map((c) => ({
      id: c.id,
      name: c.name,
      category: c.category as YouthCollective['category'],
      neighborhood: c.neighborhood,
      description: c.description,
      memberCount: c.memberCount || 5,
      contactChannel: c.contactChannel || '',
      leaderName: c.leaderName,
      status: c.status as YouthCollective['status'],
      createdAt: c.createdAt ? new Date(c.createdAt).toISOString() : new Date().toISOString(),
    })),
    youthOpportunities: oppRows.map((o) => ({
      id: o.id,
      title: o.title,
      organization: o.organization,
      category: o.category as YouthOpportunity['category'],
      ageRange: o.ageRange || '14 a 28 años',
      deadlineIso: o.deadlineIso,
      location: o.location || 'Flandes, Tolima',
      description: o.description,
      requirements: o.requirements || '',
      applyUrl: o.applyUrl || '',
      active: Boolean(o.active),
      createdAt: o.createdAt ? new Date(o.createdAt).toISOString() : new Date().toISOString(),
    })),
    volunteerVerifiedCount: Number(volunteerCountRows[0]?.c || 0),
    transparencyMetrics,
  };
}

export function registerCivicEngagementRoutes(app: express.Express) {
  // 1. Presupuesto Participativo Juvenil (100 puntos exactos)
  app.post('/api/public/participatory-budget/vote', async (req, res) => {
    try {
      await ensureMinimalStructure();
      await ensureCivicStarterSeeds();

      const ip = getClientIpAddress(req);
      const rate = await checkAndIncrementHourlyRateLimit(`pub_budget:${ip}`, 15);
      if (!rate.allowed) {
        res.status(429).json({
          error: `Demasiados registros desde esta red. Intenta en ${rate.retryAfterMinutes || 15} minutos.`,
        });
        return;
      }

      const body = req.body || {};
      const parsed = validateBudgetDistribution({
        deporte: body.deporte,
        cultura: body.cultura,
        empleo: body.empleo,
        ambiente: body.ambiente,
        educacion: body.educacion,
        saludMental: body.saludMental ?? body.salud_mental,
      });

      if (parsed.ok === false) {
        res.status(400).json({ error: parsed.error });
        return;
      }

      const { voterKey } = await resolveHeartContext(req);
      const id = newId('pb');
      await db.insert(participatoryBudgetVotes).values({
        id,
        deporte: parsed.value.deporte,
        cultura: parsed.value.cultura,
        empleo: parsed.value.empleo,
        ambiente: parsed.value.ambiente,
        educacion: parsed.value.educacion,
        saludMental: parsed.value.saludMental,
        neighborhood: sanitizePlain(body.neighborhood, 80),
        ageGroup: sanitizePlain(body.ageGroup, 24),
        voterKey: voterKey || `ip:${ip}`,
      });

      const allRows = await db.select().from(participatoryBudgetVotes);
      const summary = summarizeBudgetVotes(
        allRows.map((r) => ({
          deporte: r.deporte,
          cultura: r.cultura,
          empleo: r.empleo,
          ambiente: r.ambiente,
          educacion: r.educacion,
          saludMental: r.saludMental,
        }))
      );

      res.json({ ok: true, id, summary });
    } catch (error) {
      console.error('Participatory budget vote failed:', error);
      res.status(500).json({ error: 'No se pudo registrar tu prioridad de presupuesto.' });
    }
  });

  // 2. Mapa Territorial de Flandes: crear reporte y apoyar iniciativa
  app.post('/api/public/territory-reports', async (req, res) => {
    try {
      await ensureMinimalStructure();
      await ensureCivicStarterSeeds();

      const ip = getClientIpAddress(req);
      const rate = await checkAndIncrementHourlyRateLimit(`pub_map:${ip}`, 12);
      if (!rate.allowed) {
        res.status(429).json({
          error: `Has enviado varios reportes en esta hora. Intenta en ${rate.retryAfterMinutes || 15} minutos.`,
        });
        return;
      }

      const body = req.body || {};
      const sectorId = sanitizePlain(body.sectorId, 60);
      const sector = FLANDES_SECTORS.find((s) => s.id === sectorId);
      if (!sector) {
        res.status(400).json({ error: 'Selecciona un barrio o vereda válida de Flandes.' });
        return;
      }

      const validCategories = ['iluminacion', 'seguridad', 'deporte', 'ambiente', 'cultura', 'educacion'];
      const category = validCategories.includes(String(body.category))
        ? String(body.category)
        : 'deporte';
      const title = sanitizePlain(body.title, 120);
      const description = sanitizePlain(body.description, 500);
      const authorName = sanitizePlain(body.authorName, 80) || 'Joven de Flandes';

      if (title.length < 4 || description.length < 8) {
        res.status(400).json({ error: 'Describe brevemente la necesidad o iniciativa en tu sector.' });
        return;
      }

      const { voterKey } = await resolveHeartContext(req);
      const key = voterKey || `ip:${ip}`;
      const id = newId('rep');

      const [inserted] = await db
        .insert(territoryReports)
        .values({
          id,
          sectorId: sector.id,
          sectorName: sector.name,
          category,
          title,
          description,
          authorName,
          status: 'recibido',
          responseNote: '',
          supportsCount: 1,
          supporterKeys: [key],
        })
        .returning();

      res.json({
        ok: true,
        report: {
          ...inserted,
          createdAt: inserted.createdAt ? new Date(inserted.createdAt).toISOString() : new Date().toISOString(),
        },
      });
    } catch (error) {
      console.error('Create territory report failed:', error);
      res.status(500).json({ error: 'No fue posible registrar el reporte territorial.' });
    }
  });

  app.post('/api/public/territory-reports/:id/support', async (req, res) => {
    try {
      await ensureMinimalStructure();
      const id = String(req.params.id || '').trim();
      const [existing] = await db
        .select()
        .from(territoryReports)
        .where(eq(territoryReports.id, id))
        .limit(1);
      if (!existing) {
        res.status(404).json({ error: 'Reporte territorial no encontrado.' });
        return;
      }

      const ip = getClientIpAddress(req);
      const { voterKey } = await resolveHeartContext(req);
      const key = voterKey || `ip:${ip}`;
      const curKeys = Array.isArray(existing.supporterKeys) ? existing.supporterKeys : [];

      if (curKeys.includes(key)) {
        res.json({ ok: true, id, supportsCount: existing.supportsCount, alreadySupported: true });
        return;
      }

      const nextKeys = [...curKeys, key];
      const nextCount = (existing.supportsCount || 1) + 1;
      await db
        .update(territoryReports)
        .set({
          supporterKeys: nextKeys,
          supportsCount: nextCount,
          updatedAt: new Date(),
        })
        .where(eq(territoryReports.id, id));

      res.json({ ok: true, id, supportsCount: nextCount, alreadySupported: false });
    } catch (error) {
      console.error('Support territory report failed:', error);
      res.status(500).json({ error: 'No fue posible registrar tu respaldo.' });
    }
  });

  // 3. Colectivos Juveniles (registro ciudadano)
  app.post('/api/public/collectives', async (req, res) => {
    try {
      await ensureMinimalStructure();
      const ip = getClientIpAddress(req);
      const rate = await checkAndIncrementHourlyRateLimit(`pub_col:${ip}`, 10);
      if (!rate.allowed) {
        res.status(429).json({
          error: `Demasiados registros en esta hora. Intenta en ${rate.retryAfterMinutes || 15} minutos.`,
        });
        return;
      }

      const body = req.body || {};
      const validCats = ['deportivo', 'cultural', 'ambiental', 'estudiantil', 'emprendimiento'];
      const name = sanitizePlain(body.name, 100);
      const category = validCats.includes(String(body.category)) ? String(body.category) : 'cultural';
      const neighborhood = sanitizePlain(body.neighborhood, 90);
      const description = sanitizePlain(body.description, 450);
      const leaderName = sanitizePlain(body.leaderName, 90);
      const contactChannel = sanitizePlain(body.contactChannel, 120);
      const memberCount = Math.max(2, Math.min(500, Number(body.memberCount) || 5));

      if (!name || !neighborhood || !description || !leaderName) {
        res.status(400).json({ error: 'Completa nombre, barrio/vereda, descripción y líder del colectivo.' });
        return;
      }

      const id = newId('col');
      await db.insert(youthCollectives).values({
        id,
        name,
        category,
        neighborhood,
        description,
        memberCount,
        contactChannel,
        leaderName,
        status: 'pendiente',
      });

      const activeLeaders = await db.select().from(users).where(eq(users.active, true));
      for (const u of activeLeaders.filter((x) => isLeadershipTier(x.accessTier))) {
        await createPortalNotification({
          userUid: u.uid,
          type: 'general',
          title: 'Nuevo colectivo juvenil por aprobar',
          message: `"${name}" (${neighborhood}) solicitó ingreso al directorio juvenil.`,
          linkModule: 'gestion_juvenil',
          relatedId: id,
        });
      }

      res.json({ ok: true, id, status: 'pendiente' });
    } catch (error) {
      console.error('Create collective failed:', error);
      res.status(500).json({ error: 'No fue posible registrar el colectivo juvenil.' });
    }
  });

  // 4. Banco de Ideas Juveniles Público (crear y apoyar)
  app.post('/api/public/ideas', async (req, res) => {
    try {
      await ensureMinimalStructure();
      const ip = getClientIpAddress(req);
      const rate = await checkAndIncrementHourlyRateLimit(`pub_idea:${ip}`, 12);
      if (!rate.allowed) {
        res.status(429).json({
          error: `Has enviado varias ideas recientemente. Intenta en ${rate.retryAfterMinutes || 15} minutos.`,
        });
        return;
      }

      const body = req.body || {};
      const title = sanitizePlain(body.title, 120);
      const description = sanitizePlain(body.description, 600);
      const category = sanitizePlain(body.category, 60) || 'Participación Juvenil';
      const commissionId = sanitizePlain(body.commissionId, 40);
      const authorName = sanitizePlain(body.authorName, 80) || 'Joven de Flandes';

      if (title.length < 4 || description.length < 10) {
        res.status(400).json({ error: 'Describe el título y la propuesta juvenil con mayor detalle.' });
        return;
      }

      const { voterKey } = await resolveHeartContext(req);
      const id = newId('idea');
      await db.insert(ideasInbox).values({
        id,
        title,
        description,
        category,
        commissionId,
        authorUid: voterKey || `anon:${ip}`,
        authorName,
        status: 'nueva',
        upvoterUids: [voterKey || `anon:${ip}`],
        comments: [],
        attachments: [],
        publicVisible: true,
      });

      res.json({
        ok: true,
        idea: {
          id,
          title,
          description,
          category,
          commissionId,
          authorName,
          status: 'nueva',
          upvotesCount: 1,
          createdAt: new Date().toISOString(),
        },
      });
    } catch (error) {
      console.error('Public idea creation failed:', error);
      res.status(500).json({ error: 'No fue posible registrar tu idea.' });
    }
  });

  app.post('/api/public/ideas/:id/support', async (req, res) => {
    try {
      await ensureMinimalStructure();
      const id = String(req.params.id || '').trim();
      const [idea] = await db.select().from(ideasInbox).where(eq(ideasInbox.id, id)).limit(1);
      if (!idea || !idea.publicVisible) {
        res.status(404).json({ error: 'Idea pública no encontrada.' });
        return;
      }
      const ip = getClientIpAddress(req);
      const { voterKey } = await resolveHeartContext(req);
      const key = voterKey || `anon:${ip}`;
      const list = Array.isArray(idea.upvoterUids) ? idea.upvoterUids : [];
      if (list.includes(key)) {
        res.json({ ok: true, id, upvotesCount: list.length, alreadySupported: true });
        return;
      }
      const next = [...list, key];
      await db
        .update(ideasInbox)
        .set({ upvoterUids: next, updatedAt: new Date() })
        .where(eq(ideasInbox.id, id));
      res.json({ ok: true, id, upvotesCount: next.length, alreadySupported: false });
    } catch (error) {
      console.error('Support public idea failed:', error);
      res.status(500).json({ error: 'No fue posible apoyar la idea.' });
    }
  });

  // 5. Voluntariado y Servicio Social Juvenil (registro público y consulta sin PII por código)
  app.post('/api/public/volunteers', async (req, res) => {
    try {
      await ensureMinimalStructure();
      const ip = getClientIpAddress(req);
      const rate = await checkAndIncrementHourlyRateLimit(`pub_vol:${ip}`, 10);
      if (!rate.allowed) {
        res.status(429).json({
          error: `Demasiadas inscripciones desde esta red. Intenta en ${rate.retryAfterMinutes || 15} minutos.`,
        });
        return;
      }

      const body = req.body || {};
      const youthName = sanitizePlain(body.youthName, 100);
      const neighborhood = sanitizePlain(body.neighborhood, 90);
      const schoolOrEntity = sanitizePlain(body.schoolOrEntity, 100);
      const activityArea = sanitizePlain(body.activityArea, 90) || 'Apoyo comunitario juvenil';
      const notes = sanitizePlain(body.notes, 300);

      if (!youthName || !neighborhood) {
        res.status(400).json({ error: 'Ingresa tu nombre completo y tu barrio o vereda en Flandes.' });
        return;
      }

      const id = newId('vol');
      const verificationCode = buildVolunteerVerificationCode(crypto.randomBytes(3).toString('hex'));

      const [inserted] = await db
        .insert(volunteerRecords)
        .values({
          id,
          verificationCode,
          youthName,
          neighborhood,
          schoolOrEntity,
          activityArea,
          hoursCompleted: 0,
          status: 'pendiente',
          notes,
        })
        .returning();

      res.json({
        ok: true,
        record: {
          id: inserted.id,
          verificationCode: inserted.verificationCode,
          youthName: inserted.youthName,
          neighborhood: inserted.neighborhood,
          schoolOrEntity: inserted.schoolOrEntity,
          activityArea: inserted.activityArea,
          hoursCompleted: inserted.hoursCompleted,
          status: inserted.status,
          createdAt: inserted.createdAt ? new Date(inserted.createdAt).toISOString() : new Date().toISOString(),
        },
      });
    } catch (error) {
      console.error('Volunteer registration failed:', error);
      res.status(500).json({ error: 'No fue posible registrar tu inscripción de voluntariado.' });
    }
  });

  app.get('/api/public/volunteers/verify', async (req, res) => {
    try {
      await ensureMinimalStructure();
      const code = sanitizePlain(req.query.code, 40).toUpperCase();
      if (!code) {
        res.status(400).json({ found: false, error: 'Ingresa tu código (ej. CMJ-VOL-2026-XXXXXX).' });
        return;
      }
      const [match] = await db
        .select()
        .from(volunteerRecords)
        .where(eq(volunteerRecords.verificationCode, code))
        .limit(1);

      if (!match) {
        res.json({ found: false });
        return;
      }

      res.json({
        found: true,
        record: {
          id: match.id,
          verificationCode: match.verificationCode,
          youthName: match.youthName,
          neighborhood: match.neighborhood,
          schoolOrEntity: match.schoolOrEntity,
          activityArea: match.activityArea,
          hoursCompleted: match.hoursCompleted,
          status: match.status,
          certifiedByName: match.certifiedByName,
          certifiedAt: match.certifiedAt,
          createdAt: match.createdAt ? new Date(match.createdAt).toISOString() : '',
        },
      });
    } catch (error) {
      console.error('Volunteer verification failed:', error);
      res.status(500).json({ found: false, error: 'No fue posible consultar el código.' });
    }
  });

  // 6. Asistente Virtual "Flandes Joven" (Gemini gemini-4-hydrogen en backend)
  app.post('/api/public/assistant', async (req, res) => {
    try {
      await ensureMinimalStructure();
      const ip = getClientIpAddress(req);
      const rate = await checkAndIncrementHourlyRateLimit(`pub_ai:${ip}`, 30);
      if (!rate.allowed) {
        res.status(429).json({
          error: 'Has realizado varias consultas seguidas. Intenta de nuevo en unos minutos.',
          offlineFallbackRecommended: true,
        });
        return;
      }

      const question = sanitizePlain(req.body?.question, 500);
      if (!question || question.length < 3) {
        res.status(400).json({ error: 'Escribe una pregunta breve para el asistente.' });
        return;
      }

      const apiKey = String(process.env.GEMINI_API_KEY || '').trim();
      if (!apiKey) {
        res.status(503).json({
          error: 'Asistente IA no configurado en este servidor. Usa el modo offline guardado.',
          offlineFallbackRecommended: true,
        });
        return;
      }

      const [opps, comms] = await Promise.all([
        db.select().from(youthOpportunities).where(eq(youthOpportunities.active, true)).limit(6),
        db.select().from(commissions),
      ]);

      const oppsSummary = opps.map((o) => `- ${o.title} (${o.organization}, cierre ${o.deadlineIso})`).join('\n');
      const commsSummary = comms.map((c) => `- ${c.name}`).join('\n');

      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Pregunta ciudadana sobre el CMJ Flandes: "${question}"

Oportunidades activas actuales:
${oppsSummary || '- Consulta permanente en Cartelera de Oportunidades'}

Comisiones del CMJ Flandes:
${commsSummary}

Responde en español de Colombia en máximo 4 frases claras, cercanas y útiles para un joven de Flandes, Tolima. Nunca inventes presupuestos ni números de teléfono privados. Indica en qué sección del portal puede actuar (¿Qué es el CMJ?, Participación Juvenil, Mapa de Flandes, Oportunidades y Servicio Social, Actas y Transparencia, o Consejeros).`,
        config: {
          systemInstruction:
            'Eres Flandes Joven, el asistente cívico oficial del Consejo Municipal de Juventudes (CMJ) de Flandes, Tolima, Colombia. Explicas con claridad la Ley 1622 de 2013 y Ley 1885 de 2018, cómo participar en el portal y qué trámites existen sin inventar datos.',
        },
      });

      const answer = String(response.text || '').trim();
      if (!answer) {
        res.status(503).json({
          error: 'No se recibió respuesta del modelo.',
          offlineFallbackRecommended: true,
        });
        return;
      }

      res.json({
        answer,
        source: 'gemini',
      });
    } catch (error) {
      console.error('Gemini youth assistant failed:', error);
      res.status(503).json({
        error: 'El asistente en línea no está disponible en este momento.',
        offlineFallbackRecommended: true,
      });
    }
  });

  // =========================================================================
  // RUTAS PRIVADAS PARA CONSEJEROS (Administración de Participación Juvenil)
  // =========================================================================
  const canManageCivic = (req: AuthedRequest, res: express.Response): boolean => {
    const me = req.authUser!;
    const ok =
      isLeadershipTier(me.accessTier) ||
      userHasPermission(me, 'portal.editar') ||
      userHasPermission(me, 'ideas.moderar') ||
      userHasPermission(me, 'encuestas.ver');
    if (!ok) {
      sendPermissionDenied(res, 'portal.editar');
      return false;
    }
    return true;
  };

  app.get('/api/civic/admin-bundle', requireAuth, async (req: AuthedRequest, res) => {
    if (!canManageCivic(req, res)) return;
    try {
      await ensureMinimalStructure();
      await ensureCivicStarterSeeds();
      const [opps, collectives, reports, volunteers] = await Promise.all([
        db.select().from(youthOpportunities).orderBy(desc(youthOpportunities.createdAt)),
        db.select().from(youthCollectives).orderBy(desc(youthCollectives.createdAt)),
        db.select().from(territoryReports).orderBy(desc(territoryReports.createdAt)),
        db.select().from(volunteerRecords).orderBy(desc(volunteerRecords.createdAt)),
      ]);
      res.json({
        opportunities: opps,
        collectives,
        territoryReports: reports,
        volunteers,
      });
    } catch (error) {
      console.error('Civic admin bundle failed:', error);
      res.status(500).json({ error: 'No se pudo cargar la gestión juvenil.' });
    }
  });

  // Oportunidades CRUD
  app.post('/api/civic/opportunities', requireAuth, async (req: AuthedRequest, res) => {
    if (!canManageCivic(req, res)) return;
    try {
      const me = req.authUser!;
      const body = req.body || {};
      const title = sanitizePlain(body.title, 140);
      const organization = sanitizePlain(body.organization, 120);
      const category = ['beca', 'empleo', 'emprendimiento', 'sena', 'convocatoria'].includes(
        String(body.category)
      )
        ? String(body.category)
        : 'convocatoria';
      const ageRange = sanitizePlain(body.ageRange, 50) || '14 a 28 años';
      const deadlineIso = sanitizePlain(body.deadlineIso, 30);
      const location = sanitizePlain(body.location, 100) || 'Flandes, Tolima';
      const description = sanitizePlain(body.description, 800);
      const requirements = sanitizePlain(body.requirements, 400);
      const applyUrl = typeof body.applyUrl === 'string' && isSafeUrl(body.applyUrl) ? body.applyUrl.trim() : '';

      if (!title || !organization || !deadlineIso || !description) {
        res.status(400).json({ error: 'Completa título, entidad, fecha límite y descripción.' });
        return;
      }

      const id = newId('opp');
      const [inserted] = await db
        .insert(youthOpportunities)
        .values({
          id,
          title,
          organization,
          category,
          ageRange,
          deadlineIso,
          location,
          description,
          requirements,
          applyUrl,
          active: body.active !== false,
          createdByUid: me.uid,
        })
        .returning();

      await logServerAudit(me, 'Publicó oportunidad juvenil', 'Participación Juvenil', title);
      res.json({ ok: true, opportunity: inserted });
    } catch (error) {
      console.error('Create opportunity failed:', error);
      res.status(500).json({ error: 'No se pudo crear la oportunidad.' });
    }
  });

  app.patch('/api/civic/opportunities/:id', requireAuth, async (req: AuthedRequest, res) => {
    if (!canManageCivic(req, res)) return;
    try {
      const id = String(req.params.id || '');
      const body = req.body || {};
      const patch: Record<string, unknown> = { updatedAt: new Date() };
      if (typeof body.active === 'boolean') patch.active = body.active;
      if (typeof body.title === 'string' && body.title.trim()) patch.title = sanitizePlain(body.title, 140);
      if (typeof body.deadlineIso === 'string' && body.deadlineIso.trim()) patch.deadlineIso = sanitizePlain(body.deadlineIso, 30);
      const [updated] = await db
        .update(youthOpportunities)
        .set(patch)
        .where(eq(youthOpportunities.id, id))
        .returning();
      if (!updated) {
        res.status(404).json({ error: 'Oportunidad no encontrada.' });
        return;
      }
      res.json({ ok: true, opportunity: updated });
    } catch (error) {
      console.error('Update opportunity failed:', error);
      res.status(500).json({ error: 'No se pudo actualizar la oportunidad.' });
    }
  });

  app.delete('/api/civic/opportunities/:id', requireAuth, async (req: AuthedRequest, res) => {
    if (!canManageCivic(req, res)) return;
    try {
      await db.delete(youthOpportunities).where(eq(youthOpportunities.id, String(req.params.id || '')));
      res.json({ ok: true });
    } catch (error) {
      console.error('Delete opportunity failed:', error);
      res.status(500).json({ error: 'No se pudo eliminar la oportunidad.' });
    }
  });

  // Moderación de Colectivos
  app.patch('/api/civic/collectives/:id', requireAuth, async (req: AuthedRequest, res) => {
    if (!canManageCivic(req, res)) return;
    try {
      const me = req.authUser!;
      const status = ['pendiente', 'verificado', 'rechazado'].includes(String(req.body?.status))
        ? String(req.body.status)
        : 'verificado';
      const [updated] = await db
        .update(youthCollectives)
        .set({ status, updatedAt: new Date() })
        .where(eq(youthCollectives.id, String(req.params.id || '')))
        .returning();
      if (!updated) {
        res.status(404).json({ error: 'Colectivo no encontrado.' });
        return;
      }
      await logServerAudit(me, `Colectivo juvenil marcado como ${status}`, 'Participación Juvenil', updated.name);
      res.json({ ok: true, collective: updated });
    } catch (error) {
      console.error('Update collective failed:', error);
      res.status(500).json({ error: 'No se pudo actualizar el colectivo.' });
    }
  });

  app.delete('/api/civic/collectives/:id', requireAuth, async (req: AuthedRequest, res) => {
    if (!canManageCivic(req, res)) return;
    try {
      await db.delete(youthCollectives).where(eq(youthCollectives.id, String(req.params.id || '')));
      res.json({ ok: true });
    } catch (error) {
      console.error('Delete collective failed:', error);
      res.status(500).json({ error: 'No se pudo eliminar el colectivo.' });
    }
  });

  // Seguimiento de Reportes Territoriales
  app.patch('/api/civic/territory-reports/:id', requireAuth, async (req: AuthedRequest, res) => {
    if (!canManageCivic(req, res)) return;
    try {
      const me = req.authUser!;
      const status = ['recibido', 'en_gestion', 'resuelto'].includes(String(req.body?.status))
        ? String(req.body.status)
        : 'en_gestion';
      const responseNote = sanitizePlain(req.body?.responseNote, 400);
      const [updated] = await db
        .update(territoryReports)
        .set({ status, responseNote, updatedAt: new Date() })
        .where(eq(territoryReports.id, String(req.params.id || '')))
        .returning();
      if (!updated) {
        res.status(404).json({ error: 'Reporte no encontrado.' });
        return;
      }
      await logServerAudit(me, `Actualizó reporte territorial (${status})`, 'Mapa Flandes', updated.title);
      res.json({ ok: true, report: updated });
    } catch (error) {
      console.error('Update territory report failed:', error);
      res.status(500).json({ error: 'No se pudo actualizar el reporte territorial.' });
    }
  });

  // Certificación de Voluntariado y Servicio Social
  app.patch('/api/civic/volunteers/:id', requireAuth, async (req: AuthedRequest, res) => {
    if (!canManageCivic(req, res)) return;
    try {
      const me = req.authUser!;
      const body = req.body || {};
      const status = ['pendiente', 'activo', 'certificado', 'rechazado'].includes(String(body.status))
        ? String(body.status)
        : 'certificado';
      const hoursCompleted = Math.max(0, Math.min(400, Number(body.hoursCompleted) || 0));
      const notes = sanitizePlain(body.notes, 300);

      const patch: Record<string, unknown> = {
        status,
        hoursCompleted,
        notes,
        updatedAt: new Date(),
      };
      if (status === 'certificado') {
        patch.certifiedByName = `${me.fullName} (${me.roleLabel})`;
        patch.certifiedAt = new Date().toISOString();
      }

      const [updated] = await db
        .update(volunteerRecords)
        .set(patch)
        .where(eq(volunteerRecords.id, String(req.params.id || '')))
        .returning();

      if (!updated) {
        res.status(404).json({ error: 'Registro de voluntariado no encontrado.' });
        return;
      }

      await logServerAudit(
        me,
        `Voluntariado ${updated.verificationCode} → ${status} (${hoursCompleted}h)`,
        'Servicio Social',
        updated.youthName
      );
      res.json({ ok: true, record: updated });
    } catch (error) {
      console.error('Update volunteer failed:', error);
      res.status(500).json({ error: 'No se pudo actualizar el registro de servicio social.' });
    }
  });
}
