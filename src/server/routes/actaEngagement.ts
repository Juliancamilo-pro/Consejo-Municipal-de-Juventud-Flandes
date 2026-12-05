import type express from 'express';
import { and, desc, eq, lt, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  actaCommentReports,
  actaComments,
  actaHearts,
  actaViews,
  actas,
  authRateLimits,
  users,
} from '../../db/schema.ts';
import {
  type AuthedRequest,
  createPortalNotification,
  logServerAudit,
  newId,
  requireAuth,
  sendPermissionDenied,
  userHasPermission,
} from '../helpers.ts';
import { getClientIpAddress } from '../services/captchaAndRateLimit.ts';
import { sha256Hex } from '../security.ts';
import {
  type ActorAuthedRequest,
  buildAnonymousViewKey,
  containsProfanityOrSpam,
  getActorAvatarMap,
  getBogotaDayKey,
  isBotUserAgent,
  isPublicActaPublished,
  requireCitizenOrCouncilor,
  resolveAuthenticatedActor,
  sanitizeCommentBody,
} from '../middleware/actorAuth.ts';
import type {
  ActaCommentActorType,
  ActaCommentReportItem,
  ActaEngagementStatsResponse,
  ActaEngagementSummary,
  ActaPublicComment,
  ActaPublicCommentStatus,
} from '../../types/cmj.ts';

async function checkPublicRateLimit(
  req: express.Request,
  scope: string,
  maxPerMinute: number
): Promise<boolean> {
  const ip = getClientIpAddress(req);
  const id = `${scope}:${sha256Hex(ip).slice(0, 28)}`;
  const now = Date.now();
  const [row] = await db.select().from(authRateLimits).where(eq(authRateLimits.id, id)).limit(1);
  if (!row) {
    await db
      .insert(authRateLimits)
      .values({ id, attempts: 1, firstAttemptAt: new Date(now).toISOString(), lockedUntil: '' })
      .onConflictDoNothing();
    return true;
  }
  const firstMs = row.firstAttemptAt ? Date.parse(row.firstAttemptAt) : 0;
  if (!firstMs || Number.isNaN(firstMs) || now - firstMs >= 60_000) {
    await db
      .update(authRateLimits)
      .set({ attempts: 1, firstAttemptAt: new Date(now).toISOString(), updatedAt: new Date() })
      .where(eq(authRateLimits.id, id));
    return true;
  }
  if (row.attempts >= maxPerMinute) return false;
  await db
    .update(authRateLimits)
    .set({ attempts: row.attempts + 1, updatedAt: new Date() })
    .where(eq(authRateLimits.id, id));
  return true;
}

async function loadPublicActa(actaId: string) {
  const [row] = await db.select().from(actas).where(eq(actas.id, actaId)).limit(1);
  if (!row || !isPublicActaPublished(row)) return null;
  return row;
}

async function getSummaryForActa(
  actaId: string,
  allowComments: boolean,
  viewerVoterKey?: string | null,
  canInteract = false,
  viewerActorType?: ActaCommentActorType
): Promise<ActaEngagementSummary> {
  const [viewRows, heartRows, commentRows, myHeartRows] = await Promise.all([
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(actaViews)
      .where(eq(actaViews.actaId, actaId)),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(actaHearts)
      .where(eq(actaHearts.actaId, actaId)),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(actaComments)
      .where(and(eq(actaComments.actaId, actaId), eq(actaComments.status, 'visible'))),
    viewerVoterKey
      ? db
          .select({ id: actaHearts.id })
          .from(actaHearts)
          .where(and(eq(actaHearts.actaId, actaId), eq(actaHearts.voterKey, viewerVoterKey)))
          .limit(1)
      : Promise.resolve([]),
  ]);

  return {
    actaId,
    views: Number(viewRows[0]?.count || 0),
    hearts: Number(heartRows[0]?.count || 0),
    commentsCount: Number(commentRows[0]?.count || 0),
    viewerHasHearted: myHeartRows.length > 0,
    canInteract,
    viewerActorType,
    allowComments,
  };
}

export function registerActaEngagementRoutes(app: express.Express) {
  // 1. Registrar vista única por ventana de 24h (día calendario Bogotá)
  app.post('/api/public/actas/:id/view', async (req, res) => {
    try {
      const actaId = String(req.params.id || '').trim();
      const acta = await loadPublicActa(actaId);
      if (!acta) {
        res.status(404).json({ error: 'Acta pública no encontrada.' });
        return;
      }

      if (isBotUserAgent(String(req.headers['user-agent'] || ''))) {
        res.json({ ok: true, skipped: 'bot' });
        return;
      }

      const { actor } = await resolveAuthenticatedActor(req);
      // No contar vistas del propio autor cuando está autenticado
      if (actor && actor.actorType === 'councilor' && actor.actorUid === acta.authorUid) {
        res.json({ ok: true, skipped: 'author' });
        return;
      }

      const viewerKey = actor ? actor.voterKey : buildAnonymousViewKey(req);
      const actorType = actor ? actor.actorType : 'anonymous';
      const dayKey = getBogotaDayKey();

      await db
        .insert(actaViews)
        .values({
          id: newId('aview'),
          actaId,
          viewerKey,
          actorType,
          dayKey,
        })
        .onConflictDoNothing();

      const summary = await getSummaryForActa(
        actaId,
        acta.allowComments !== false,
        actor?.voterKey,
        Boolean(actor),
        actor?.actorType
      );
      res.json({ ok: true, engagement: summary });
    } catch (error) {
      console.error('POST /api/public/actas/:id/view error:', error);
      res.status(500).json({ error: 'No fue posible registrar la lectura del acta.' });
    }
  });

  // 2. Obtener resumen de interacción de un acta pública
  app.get('/api/public/actas/:id/engagement', async (req, res) => {
    try {
      const actaId = String(req.params.id || '').trim();
      const acta = await loadPublicActa(actaId);
      if (!acta) {
        res.status(404).json({ error: 'Acta pública no encontrada.' });
        return;
      }
      const { actor } = await resolveAuthenticatedActor(req);
      const engagement = await getSummaryForActa(
        actaId,
        acta.allowComments !== false,
        actor?.voterKey,
        Boolean(actor),
        actor?.actorType
      );
      res.json({ ok: true, engagement });
    } catch (error) {
      console.error('GET /api/public/actas/:id/engagement error:', error);
      res.status(500).json({ error: 'No fue posible cargar las interacciones.' });
    }
  });

  // 3. Dar o quitar corazón (ESTRICTA REGLA: solo Ciudadano o Consejero autenticado)
  app.post(
    '/api/public/actas/:id/heart',
    requireCitizenOrCouncilor,
    async (req: ActorAuthedRequest, res) => {
      try {
        const allowed = await checkPublicRateLimit(req, 'acta_heart', 40);
        if (!allowed) {
          res.status(429).json({
            error: 'Has enviado muchos apoyos seguidos. Espera unos segundos e intenta de nuevo.',
          });
          return;
        }

        const actaId = String(req.params.id || '').trim();
        const acta = await loadPublicActa(actaId);
        if (!acta) {
          res.status(404).json({ error: 'Acta pública no encontrada.' });
          return;
        }

        const actor = req.actor!;
        const [existing] = await db
          .select({ id: actaHearts.id })
          .from(actaHearts)
          .where(and(eq(actaHearts.actaId, actaId), eq(actaHearts.voterKey, actor.voterKey)))
          .limit(1);

        let hearted = false;
        if (existing) {
          await db.delete(actaHearts).where(eq(actaHearts.id, existing.id));
          hearted = false;
        } else {
          await db
            .insert(actaHearts)
            .values({
              id: newId('aheart'),
              actaId,
              voterKey: actor.voterKey,
              actorType: actor.actorType,
            })
            .onConflictDoNothing();
          hearted = true;
        }

        const [countRow] = await db
          .select({ count: sql<number>`count(*)::int` })
          .from(actaHearts)
          .where(eq(actaHearts.actaId, actaId));

        res.json({
          ok: true,
          actaId,
          hearted,
          count: Number(countRow?.count || 0),
        });
      } catch (error) {
        console.error('POST /api/public/actas/:id/heart error:', error);
        res.status(500).json({ error: 'No fue posible registrar tu corazón de apoyo.' });
      }
    }
  );

  // 4. Listar comentarios públicos paginados por cursor (sin PII ciudadano)
  app.get('/api/public/actas/:id/comments', async (req, res) => {
    try {
      const actaId = String(req.params.id || '').trim();
      const acta = await loadPublicActa(actaId);
      if (!acta) {
        res.status(404).json({ error: 'Acta pública no encontrada.' });
        return;
      }

      const { actor } = await resolveAuthenticatedActor(req);
      const isModerator =
        actor?.actorType === 'councilor' &&
        Boolean(actor.councilorUser && userHasPermission(actor.councilorUser, 'actas.moderar_comentarios'));

      const limit = Math.max(5, Math.min(50, Number(req.query.limit || 20) || 20));
      const cursor = typeof req.query.cursor === 'string' && req.query.cursor ? req.query.cursor : '';
      const cursorDate = cursor && !Number.isNaN(Date.parse(cursor)) ? new Date(cursor) : null;

      const rootWhere = cursorDate
        ? and(
            eq(actaComments.actaId, actaId),
            eq(actaComments.parentId, ''),
            eq(actaComments.status, 'visible'),
            lt(actaComments.createdAt, cursorDate)
          )
        : and(
            eq(actaComments.actaId, actaId),
            eq(actaComments.parentId, ''),
            eq(actaComments.status, 'visible')
          );

      const roots = await db
        .select()
        .from(actaComments)
        .where(rootWhere)
        .orderBy(desc(actaComments.createdAt))
        .limit(limit + 1);

      const hasMore = roots.length > limit;
      const pageRoots = hasMore ? roots.slice(0, limit) : roots;

      const replies = await db
        .select()
        .from(actaComments)
        .where(
          and(
            eq(actaComments.actaId, actaId),
            eq(actaComments.status, 'visible')
          )
        );
      const replyRows = replies.filter((r) => Boolean(r.parentId));

      const allItems = [...pageRoots, ...replyRows];
      const avatarMap = await getActorAvatarMap(allItems);

      let reportedSet = new Set<string>();
      if (actor) {
        const myReps = await db
          .select({ commentId: actaCommentReports.commentId })
          .from(actaCommentReports)
          .where(
            and(
              eq(actaCommentReports.actaId, actaId),
              eq(actaCommentReports.reporterType, actor.actorType),
              eq(actaCommentReports.reporterUid, actor.actorUid)
            )
          );
        reportedSet = new Set(myReps.map((r) => r.commentId));
      }

      const serialize = (r: typeof actaComments.$inferSelect): ActaPublicComment => {
        const isAuthor =
          Boolean(actor) &&
          actor!.actorType === r.authorType &&
          actor!.actorUid === r.authorUid;
        return {
          id: r.id,
          actaId: r.actaId,
          parentId: r.parentId,
          authorType: r.authorType as ActaCommentActorType,
          authorUid: r.authorUid,
          authorName: r.authorName,
          authorRoleBadge: r.authorRoleBadge,
          authorPhotoUrl: avatarMap.get(`${r.authorType}:${r.authorUid}`),
          body: r.body,
          status: r.status as ActaPublicCommentStatus,
          editedAt: r.editedAt || undefined,
          reportsCount: r.reportsCount,
          viewerHasReported: reportedSet.has(r.id),
          canEdit: isAuthor,
          canDelete: isAuthor || isModerator,
          createdAt: new Date(r.createdAt).toISOString(),
        };
      };

      const nextCursor =
        hasMore && pageRoots.length > 0
          ? new Date(pageRoots[pageRoots.length - 1].createdAt).toISOString()
          : null;

      res.json({
        ok: true,
        allowComments: acta.allowComments !== false,
        comments: pageRoots.map(serialize),
        replies: replyRows
          .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime())
          .map(serialize),
        nextCursor,
        hasMore,
      });
    } catch (error) {
      console.error('GET /api/public/actas/:id/comments error:', error);
      res.status(500).json({ error: 'No fue posible cargar los comentarios.' });
    }
  });

  // 5. Publicar comentario o respuesta de 1 nivel (ESTRICTA REGLA: solo Ciudadano o Consejero autenticado)
  app.post(
    '/api/public/actas/:id/comments',
    requireCitizenOrCouncilor,
    async (req: ActorAuthedRequest, res) => {
      try {
        const allowed = await checkPublicRateLimit(req, 'acta_comment', 5);
        if (!allowed) {
          res.status(429).json({
            error: 'Has publicado varios comentarios seguidos. Espera un minuto antes de continuar.',
          });
          return;
        }

        const actaId = String(req.params.id || '').trim();
        const acta = await loadPublicActa(actaId);
        if (!acta) {
          res.status(404).json({ error: 'Acta pública no encontrada.' });
          return;
        }
        if (acta.allowComments === false) {
          res.status(403).json({ error: 'Los comentarios públicos están deshabilitados para esta acta.' });
          return;
        }

        const actor = req.actor!;
        const cleanBody = sanitizeCommentBody(req.body?.body);
        const validationError = containsProfanityOrSpam(cleanBody);
        if (validationError) {
          res.status(400).json({ error: validationError });
          return;
        }

        let parentId = typeof req.body?.parentId === 'string' ? req.body.parentId.trim() : '';
        let parentComment: typeof actaComments.$inferSelect | undefined;
        if (parentId) {
          const [found] = await db
            .select()
            .from(actaComments)
            .where(and(eq(actaComments.id, parentId), eq(actaComments.actaId, actaId)))
            .limit(1);
          if (!found || found.status !== 'visible') {
            res.status(404).json({ error: 'El comentario al que intentas responder no está disponible.' });
            return;
          }
          // Mantener máximo 1 nivel de anidamiento
          parentId = found.parentId ? found.parentId : found.id;
          parentComment = found;
        }

        const id = newId('acom');
        const [inserted] = await db
          .insert(actaComments)
          .values({
            id,
            actaId,
            parentId,
            authorType: actor.actorType,
            authorUid: actor.actorUid,
            authorName: actor.actorName,
            authorRoleBadge: actor.actorRoleBadge,
            body: cleanBody,
            status: 'visible',
          })
          .returning();

        // Notificar al autor del comentario padre si es consejero, o al autor del acta
        if (
          parentComment &&
          parentComment.authorType === 'councilor' &&
          parentComment.authorUid !== actor.actorUid
        ) {
          await createPortalNotification({
            userUid: parentComment.authorUid,
            type: 'acta_comentario_publico',
            title: `Nueva respuesta en ${acta.consecutive}`,
            message: `${actor.actorName} (${actor.actorRoleBadge}) respondió tu comentario en "${acta.title}".`,
            linkModule: 'actas',
            relatedId: acta.id,
          });
        } else if (acta.authorUid && acta.authorUid !== actor.actorUid) {
          await createPortalNotification({
            userUid: acta.authorUid,
            type: 'acta_comentario_publico',
            title: `Nuevo comentario ciudadano en ${acta.consecutive}`,
            message: `${actor.actorName} (${actor.actorRoleBadge}) comentó en el acta pública "${acta.title}".`,
            linkModule: 'actas',
            relatedId: acta.id,
          });
        }

        const avatarMap = await getActorAvatarMap([
          { authorType: actor.actorType, authorUid: actor.actorUid },
        ]);

        const comment: ActaPublicComment = {
          id: inserted.id,
          actaId: inserted.actaId,
          parentId: inserted.parentId,
          authorType: inserted.authorType as ActaCommentActorType,
          authorUid: inserted.authorUid,
          authorName: inserted.authorName,
          authorRoleBadge: inserted.authorRoleBadge,
          authorPhotoUrl: avatarMap.get(`${actor.actorType}:${actor.actorUid}`),
          body: inserted.body,
          status: inserted.status as ActaPublicCommentStatus,
          reportsCount: inserted.reportsCount,
          viewerHasReported: false,
          canEdit: true,
          canDelete: true,
          createdAt: new Date(inserted.createdAt).toISOString(),
        };

        res.json({ ok: true, comment });
      } catch (error) {
        console.error('POST /api/public/actas/:id/comments error:', error);
        res.status(500).json({ error: 'No fue posible publicar tu comentario.' });
      }
    }
  );

  // 6. Editar propio comentario
  app.patch(
    '/api/public/actas/:id/comments/:commentId',
    requireCitizenOrCouncilor,
    async (req: ActorAuthedRequest, res) => {
      try {
        const actaId = String(req.params.id || '').trim();
        const commentId = String(req.params.commentId || '').trim();
        const actor = req.actor!;

        const [existing] = await db
          .select()
          .from(actaComments)
          .where(and(eq(actaComments.id, commentId), eq(actaComments.actaId, actaId)))
          .limit(1);

        if (!existing || existing.status === 'eliminado') {
          res.status(404).json({ error: 'Comentario no encontrado.' });
          return;
        }
        if (existing.authorType !== actor.actorType || existing.authorUid !== actor.actorUid) {
          res.status(403).json({ error: 'Solo el autor puede editar este comentario.' });
          return;
        }

        const cleanBody = sanitizeCommentBody(req.body?.body);
        const validationError = containsProfanityOrSpam(cleanBody);
        if (validationError) {
          res.status(400).json({ error: validationError });
          return;
        }

        const editedAt = new Date().toISOString();
        await db
          .update(actaComments)
          .set({ body: cleanBody, editedAt, updatedAt: new Date() })
          .where(eq(actaComments.id, commentId));

        res.json({ ok: true, body: cleanBody, editedAt });
      } catch (error) {
        console.error('PATCH /api/public/actas/:id/comments/:commentId error:', error);
        res.status(500).json({ error: 'No fue posible editar el comentario.' });
      }
    }
  );

  // 7. Eliminar comentario (autor o moderador)
  app.delete(
    '/api/public/actas/:id/comments/:commentId',
    requireCitizenOrCouncilor,
    async (req: ActorAuthedRequest, res) => {
      try {
        const actaId = String(req.params.id || '').trim();
        const commentId = String(req.params.commentId || '').trim();
        const actor = req.actor!;

        const [existing] = await db
          .select()
          .from(actaComments)
          .where(and(eq(actaComments.id, commentId), eq(actaComments.actaId, actaId)))
          .limit(1);

        if (!existing || existing.status === 'eliminado') {
          res.status(404).json({ error: 'Comentario no encontrado.' });
          return;
        }

        const isAuthor =
          existing.authorType === actor.actorType && existing.authorUid === actor.actorUid;
        const isModerator =
          actor.actorType === 'councilor' &&
          Boolean(actor.councilorUser && userHasPermission(actor.councilorUser, 'actas.moderar_comentarios'));

        if (!isAuthor && !isModerator) {
          res.status(403).json({ error: 'No tienes permiso para eliminar este comentario.' });
          return;
        }

        await db
          .update(actaComments)
          .set({ status: 'eliminado', updatedAt: new Date() })
          .where(eq(actaComments.id, commentId));

        if (!isAuthor && actor.councilorUser) {
          await logServerAudit(
            actor.councilorUser,
            'Eliminó comentario público en acta',
            'Actas',
            `${existing.authorName} · ${existing.body.slice(0, 60)}`,
            { severity: 'warning' }
          );
        }

        res.json({ ok: true });
      } catch (error) {
        console.error('DELETE /api/public/actas/:id/comments/:commentId error:', error);
        res.status(500).json({ error: 'No fue posible eliminar el comentario.' });
      }
    }
  );

  // 8. Reportar comentario ofensivo o spam (solo autenticados, 1 reporte por usuario)
  app.post(
    '/api/public/actas/:id/comments/:commentId/report',
    requireCitizenOrCouncilor,
    async (req: ActorAuthedRequest, res) => {
      try {
        const actaId = String(req.params.id || '').trim();
        const commentId = String(req.params.commentId || '').trim();
        const actor = req.actor!;
        const reason = sanitizeCommentBody(req.body?.reason).slice(0, 300);

        if (reason.length < 5) {
          res.status(400).json({ error: 'Indica un motivo de al menos 5 caracteres.' });
          return;
        }

        const [comment] = await db
          .select()
          .from(actaComments)
          .where(and(eq(actaComments.id, commentId), eq(actaComments.actaId, actaId)))
          .limit(1);

        if (!comment || comment.status === 'eliminado') {
          res.status(404).json({ error: 'Comentario no encontrado.' });
          return;
        }

        const [existingRep] = await db
          .select({ id: actaCommentReports.id })
          .from(actaCommentReports)
          .where(
            and(
              eq(actaCommentReports.commentId, commentId),
              eq(actaCommentReports.reporterType, actor.actorType),
              eq(actaCommentReports.reporterUid, actor.actorUid)
            )
          )
          .limit(1);

        if (existingRep) {
          res.status(409).json({ error: 'Ya reportaste este comentario anteriormente.' });
          return;
        }

        await db.insert(actaCommentReports).values({
          id: newId('crep'),
          commentId,
          actaId,
          reporterType: actor.actorType,
          reporterUid: actor.actorUid,
          reporterName: actor.actorName,
          reason,
          status: 'pendiente',
        });

        await db
          .update(actaComments)
          .set({ reportsCount: comment.reportsCount + 1, updatedAt: new Date() })
          .where(eq(actaComments.id, commentId));

        // Alertar a Mesa Directiva activa para moderación
        const mesaUsers = await db
          .select({ uid: users.uid, roleLabel: users.roleLabel, active: users.active })
          .from(users)
          .where(eq(users.active, true));

        for (const u of mesaUsers.filter((m) =>
          ['Presidente', 'Vicepresidente', 'Secretario'].includes(m.roleLabel)
        )) {
          await createPortalNotification({
            userUid: u.uid,
            type: 'acta_comentario_reportado',
            title: 'Comentario público reportado en Actas',
            message: `${actor.actorName} reportó un comentario de ${comment.authorName}: "${reason}".`,
            linkModule: 'actas',
            relatedId: actaId,
          });
        }

        res.json({ ok: true });
      } catch (error) {
        console.error('POST /api/public/actas/:id/comments/:commentId/report error:', error);
        res.status(500).json({ error: 'No fue posible enviar el reporte.' });
      }
    }
  );

  // 9. Estadísticas privadas detalladas de interacción por acta (últimos 14 días)
  app.get('/api/actas/:id/engagement-stats', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      if (!userHasPermission(me, 'actas.ver')) {
        sendPermissionDenied(res, 'actas.ver');
        return;
      }
      const actaId = String(req.params.id || '').trim();
      const [acta] = await db.select().from(actas).where(eq(actas.id, actaId)).limit(1);
      if (!acta || acta.deletedAt) {
        res.status(404).json({ error: 'Acta no encontrada.' });
        return;
      }

      const [viewsRows, heartsRows, commentsRows, pendingReportRows] = await Promise.all([
        db.select().from(actaViews).where(eq(actaViews.actaId, actaId)),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(actaHearts)
          .where(eq(actaHearts.actaId, actaId)),
        db.select().from(actaComments).where(eq(actaComments.actaId, actaId)),
        db
          .select({ count: sql<number>`count(*)::int` })
          .from(actaCommentReports)
          .where(and(eq(actaCommentReports.actaId, actaId), eq(actaCommentReports.status, 'pendiente'))),
      ]);

      const dayCounts = new Map<string, number>();
      const today = new Date();
      for (let i = 13; i >= 0; i--) {
        const d = new Date(today.getTime() - i * 86400_000);
        dayCounts.set(getBogotaDayKey(d), 0);
      }
      let viewsCouncilor = 0;
      let viewsCitizenOrAnon = 0;
      for (const v of viewsRows) {
        if (v.actorType === 'councilor') viewsCouncilor += 1;
        else viewsCitizenOrAnon += 1;
        if (dayCounts.has(v.dayKey)) {
          dayCounts.set(v.dayKey, (dayCounts.get(v.dayKey) || 0) + 1);
        }
      }

      const payload: ActaEngagementStatsResponse = {
        actaId,
        viewsTotal: viewsRows.length,
        viewsCitizenOrAnon,
        viewsCouncilor,
        heartsTotal: Number(heartsRows[0]?.count || 0),
        commentsVisible: commentsRows.filter((c) => c.status === 'visible').length,
        commentsHidden: commentsRows.filter((c) => c.status === 'oculto').length,
        pendingReports: Number(pendingReportRows[0]?.count || 0),
        dailyViews14d: Array.from(dayCounts.entries()).map(([dayKey, count]) => ({ dayKey, count })),
      };

      res.json({ ok: true, stats: payload });
    } catch (error) {
      console.error('GET /api/actas/:id/engagement-stats error:', error);
      res.status(500).json({ error: 'No fue posible consultar las métricas del acta.' });
    }
  });

  // 10. Bandeja de moderación de comentarios y reportes en actas públicas
  app.get('/api/actas/moderation/comments', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      if (!userHasPermission(me, 'actas.moderar_comentarios')) {
        sendPermissionDenied(res, 'actas.moderar_comentarios');
        return;
      }

      const [reportRows, commentRows, actaRows] = await Promise.all([
        db.select().from(actaCommentReports).orderBy(desc(actaCommentReports.createdAt)).limit(200),
        db.select().from(actaComments).orderBy(desc(actaComments.createdAt)).limit(250),
        db.select({ id: actas.id, consecutive: actas.consecutive, title: actas.title }).from(actas),
      ]);

      const commentMap = new Map(commentRows.map((c) => [c.id, c]));
      const actaMap = new Map(actaRows.map((a) => [a.id, a]));

      const reports: ActaCommentReportItem[] = reportRows.map((r) => {
        const cm = commentMap.get(r.commentId);
        const ac = actaMap.get(r.actaId);
        return {
          id: r.id,
          commentId: r.commentId,
          actaId: r.actaId,
          actaConsecutive: ac?.consecutive,
          actaTitle: ac?.title,
          commentBody: cm?.body || '[Comentario retirado]',
          commentAuthorName: cm?.authorName || 'Usuario',
          commentAuthorType: (cm?.authorType as ActaCommentActorType) || 'citizen',
          commentStatus: (cm?.status as ActaPublicCommentStatus) || 'eliminado',
          reporterType: r.reporterType as ActaCommentActorType,
          reporterUid: r.reporterUid,
          reporterName: r.reporterName,
          reason: r.reason,
          status: r.status as 'pendiente' | 'resuelto' | 'descartado',
          reviewedByName: r.reviewedByName || undefined,
          reviewedAt: r.reviewedAt || undefined,
          createdAt: new Date(r.createdAt).toISOString(),
        };
      });

      const comments = commentRows.map((c) => {
        const ac = actaMap.get(c.actaId);
        return {
          id: c.id,
          actaId: c.actaId,
          actaConsecutive: ac?.consecutive || '',
          actaTitle: ac?.title || '',
          parentId: c.parentId,
          authorType: c.authorType as ActaCommentActorType,
          authorUid: c.authorUid,
          authorName: c.authorName,
          authorRoleBadge: c.authorRoleBadge,
          body: c.body,
          status: c.status as ActaPublicCommentStatus,
          reportsCount: c.reportsCount,
          createdAt: new Date(c.createdAt).toISOString(),
        };
      });

      res.json({ ok: true, reports, comments });
    } catch (error) {
      console.error('GET /api/actas/moderation/comments error:', error);
      res.status(500).json({ error: 'No fue posible cargar la bandeja de moderación.' });
    }
  });

  // 11. Moderar un comentario (ocultar, restaurar o eliminar) y cerrar reportes vinculados
  app.patch('/api/actas/moderation/comments/:commentId', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      if (!userHasPermission(me, 'actas.moderar_comentarios')) {
        sendPermissionDenied(res, 'actas.moderar_comentarios');
        return;
      }

      const commentId = String(req.params.commentId || '').trim();
      const action = String(req.body?.action || '').trim();
      const [comment] = await db
        .select()
        .from(actaComments)
        .where(eq(actaComments.id, commentId))
        .limit(1);

      if (!comment) {
        res.status(404).json({ error: 'Comentario no encontrado.' });
        return;
      }

      const nowIso = new Date().toISOString();
      if (action === 'ocultar' || action === 'restaurar' || action === 'eliminar') {
        const nextStatus: ActaPublicCommentStatus =
          action === 'ocultar' ? 'oculto' : action === 'restaurar' ? 'visible' : 'eliminado';
        await db
          .update(actaComments)
          .set({ status: nextStatus, updatedAt: new Date() })
          .where(eq(actaComments.id, commentId));

        await db
          .update(actaCommentReports)
          .set({
            status: action === 'restaurar' ? 'descartado' : 'resuelto',
            reviewedByUid: me.uid,
            reviewedByName: me.fullName,
            reviewedAt: nowIso,
          })
          .where(and(eq(actaCommentReports.commentId, commentId), eq(actaCommentReports.status, 'pendiente')));

        await logServerAudit(
          me,
          `Moderación de comentario en acta (${action})`,
          'Actas',
          `${comment.authorName}: ${comment.body.slice(0, 70)}`,
          { severity: action === 'eliminar' ? 'warning' : 'info' }
        );
        res.json({ ok: true, status: nextStatus });
        return;
      }

      if (action === 'descartar_reportes') {
        await db
          .update(actaCommentReports)
          .set({
            status: 'descartado',
            reviewedByUid: me.uid,
            reviewedByName: me.fullName,
            reviewedAt: nowIso,
          })
          .where(and(eq(actaCommentReports.commentId, commentId), eq(actaCommentReports.status, 'pendiente')));
        res.json({ ok: true });
        return;
      }

      res.status(400).json({ error: 'Acción de moderación inválida.' });
    } catch (error) {
      console.error('PATCH /api/actas/moderation/comments/:commentId error:', error);
      res.status(500).json({ error: 'No fue posible aplicar la acción de moderación.' });
    }
  });
}
