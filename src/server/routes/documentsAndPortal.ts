import type express from 'express';
import { and, desc, eq, sql } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  auditLogs,
  callsSurveys,
  chatMembers,
  chatMessageReceipts,
  chatMessages,
  chatRooms,
  contactMessages,
  customThemes,
  documents,
  internalAnnouncements,
  portalSettings,
  publicCouncilors,
  surveyResponses,
  themeSchedules,
  users,
} from '../../db/schema.ts';
import { isBuiltinThemeId } from '../../lib/festiveThemes.ts';
import { isLeadershipTier } from '../security.ts';
import {
  type AuthedRequest,
  createPortalNotification,
  ensureMinimalStructure,
  isSafeUrl,
  logServerAudit,
  newId,
  requireAuth,
  requirePermission,
  sendPermissionDenied,
  userHasPermission,
} from '../helpers.ts';
import type {
  AnnouncementAudienceType,
  AnnouncementPriority,
  PortalAttachment,
  RoleLabel,
  SurveyAudienceType,
  SurveyQuestion,
} from '../../types/cmj.ts';

const VALID_PATTERN_IDS = new Set([
  'none',
  'tolima_folk',
  'waves',
  'stars',
  'confetti',
  'petals',
  'tricolor',
  'candles',
  'leaves',
  'ballot',
  'ribbon_black',
]);

const VALID_AMBIENT_EFFECTS = new Set([
  'none',
  'confetti',
  'papel_picado',
  'petals',
  'leaves',
  'bubbles',
  'butterflies',
  'snow',
  'sparkles',
  'candles',
]);

function isValidHexColor(val: unknown): val is string {
  return typeof val === 'string' && /^#[0-9a-fA-F]{6}$/.test(val.trim());
}

function isIsoDateOnly(val: unknown): val is string {
  return typeof val === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(val.trim());
}

export function registerDocumentsAndPortalRoutes(app: express.Express) {
  app.post('/api/documents', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const {
        title,
        folder,
        category,
        version,
        fileUrl,
        storagePath,
        fileName,
        mimeType,
        fileSize,
        visibility,
        commissionId,
      } = req.body || {};
      const cleanCommId = typeof commissionId === 'string' ? commissionId.trim() : '';

      if (!userHasPermission(me, 'documentos.subir', cleanCommId || undefined)) {
        sendPermissionDenied(res, 'documentos.subir', cleanCommId || undefined);
        return;
      }

      if (!title || !fileUrl || !isSafeUrl(fileUrl) || !fileName) {
        res.status(400).json({ error: 'Datos de documento inválidos.' });
        return;
      }

      const canApprove = userHasPermission(me, 'documentos.aprobar');
      const id = newId('doc');
      await db.insert(documents).values({
        id,
        title: String(title).trim().slice(0, 180),
        folder: String(folder || 'General').trim().slice(0, 80),
        category: String(category || 'Acta').trim().slice(0, 60),
        version: String(version || 'v1.0').trim().slice(0, 24),
        versionHistory: [],
        fileUrl: String(fileUrl),
        storagePath: String(storagePath || '').slice(0, 512),
        fileName: String(fileName).slice(0, 200),
        mimeType: String(mimeType || 'application/octet-stream').slice(0, 120),
        fileSize: Number(fileSize || 0),
        visibility: canApprove && visibility === 'publico' ? 'publico' : 'privado',
        commissionId: cleanCommId,
        uploadedByUid: me.uid,
        uploadedByName: me.fullName,
        approvedByPresidente: canApprove && me.roleLabel === 'Presidente',
      });
      await logServerAudit(me, 'Subió documento', 'Documentos', String(title).trim().slice(0, 180));
      res.json({ id, ok: true });
    } catch (error) {
      console.error('Document create failed:', error);
      res.status(500).json({ error: 'No fue posible registrar el documento.' });
    }
  });

  app.post('/api/documents/:id/version', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const id = String(req.params.id);
      const { version, fileUrl, storagePath, fileName, mimeType, fileSize, note } = req.body || {};
      if (!fileUrl || !isSafeUrl(fileUrl) || !fileName) {
        res.status(400).json({ error: 'El archivo de nueva versión es inválido.' });
        return;
      }
      const [doc] = await db.select().from(documents).where(eq(documents.id, id)).limit(1);
      if (!doc) {
        res.status(404).json({ error: 'Documento no encontrado.' });
        return;
      }

      const canEditDoc =
        userHasPermission(me, 'documentos.editar') ||
        (userHasPermission(me, 'documentos.subir', doc.commissionId || undefined) &&
          (doc.uploadedByUid === me.uid ||
            (doc.commissionId && me.coordinatorCommissionIds.includes(doc.commissionId))));

      if (!canEditDoc) {
        sendPermissionDenied(res, 'documentos.editar', doc.commissionId || undefined);
        return;
      }

      const previousEntry = {
        version: doc.version,
        fileUrl: doc.fileUrl,
        storagePath: doc.storagePath,
        fileName: doc.fileName,
        mimeType: doc.mimeType,
        fileSize: doc.fileSize,
        uploadedByUid: doc.uploadedByUid,
        uploadedByName: doc.uploadedByName,
        uploadedAt: doc.updatedAt?.toISOString() || new Date().toISOString(),
        notes: typeof note === 'string' ? note.trim().slice(0, 200) : undefined,
      };
      const nextHistory = [previousEntry, ...(doc.versionHistory || [])].slice(0, 20);
      const nextVerMatch = /^v?(\d+)(?:\.(\d+))?$/i.exec(doc.version.trim());
      const fallbackNextVersion = nextVerMatch
        ? `v${Number(nextVerMatch[1]) + 1}.0`
        : `v${nextHistory.length + 1}.0`;
      const resolvedVersion =
        typeof version === 'string' && version.trim()
          ? version.trim().slice(0, 24)
          : fallbackNextVersion;

      await db
        .update(documents)
        .set({
          version: resolvedVersion,
          versionHistory: nextHistory,
          fileUrl: String(fileUrl),
          storagePath: String(storagePath || '').slice(0, 512),
          fileName: String(fileName).slice(0, 200),
          mimeType: String(mimeType || 'application/octet-stream').slice(0, 120),
          fileSize: Number(fileSize || 0),
          uploadedByUid: me.uid,
          uploadedByName: me.fullName,
          updatedAt: new Date(),
        })
        .where(eq(documents.id, id));

      await logServerAudit(
        me,
        `Subió nueva versión (${resolvedVersion})`,
        'Documentos',
        doc.title
      );
      res.json({ ok: true, version: resolvedVersion });
    } catch (error) {
      console.error('Document new version failed:', error);
      res.status(500).json({ error: 'No fue posible registrar la nueva versión.' });
    }
  });

  app.patch('/api/documents/:id', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const id = String(req.params.id);
      const [doc] = await db.select().from(documents).where(eq(documents.id, id)).limit(1);
      if (!doc) {
        res.status(404).json({ error: 'Documento no encontrado.' });
        return;
      }

      const body = req.body || {};
      const requestsApproval =
        typeof body.approvedByPresidente === 'boolean' &&
        body.approvedByPresidente !== doc.approvedByPresidente;
      const requestsPublicVisibility = body.visibility === 'publico' && doc.visibility !== 'publico';

      if ((requestsApproval || requestsPublicVisibility) && !userHasPermission(me, 'documentos.aprobar')) {
        sendPermissionDenied(
          res,
          'documentos.aprobar',
          doc.commissionId || undefined,
          'Solo Presidencia (o un permiso especial aprobado) puede aprobar o hacer público un documento.'
        );
        return;
      }

      const canEditMetadata =
        userHasPermission(me, 'documentos.editar') || doc.uploadedByUid === me.uid;
      if (!canEditMetadata && !requestsApproval && !requestsPublicVisibility) {
        sendPermissionDenied(res, 'documentos.editar', doc.commissionId || undefined);
        return;
      }

      const patch: Record<string, unknown> = { updatedAt: new Date() };
      if (typeof body.approvedByPresidente === 'boolean') {
        patch.approvedByPresidente = body.approvedByPresidente;
      }
      if (body.visibility === 'publico' || body.visibility === 'privado') {
        patch.visibility = body.visibility;
      }
      if (typeof body.title === 'string' && body.title.trim()) {
        patch.title = body.title.trim().slice(0, 180);
      }
      if (typeof body.folder === 'string' && body.folder.trim()) {
        patch.folder = body.folder.trim().slice(0, 80);
      }
      if (typeof body.category === 'string' && body.category.trim()) {
        patch.category = body.category.trim().slice(0, 60);
      }
      if (typeof body.version === 'string' && body.version.trim()) {
        patch.version = body.version.trim().slice(0, 24);
      }
      if (typeof body.commissionId === 'string') {
        patch.commissionId = body.commissionId.trim();
      }

      await db.update(documents).set(patch).where(eq(documents.id, id));
      if (requestsApproval || requestsPublicVisibility) {
        await logServerAudit(
          me,
          `Aprobó/publicó documento (${body.visibility || doc.visibility})`,
          'Documentos',
          doc.title
        );
      }
      res.json({ ok: true });
    } catch (error) {
      console.error('Document update failed:', error);
      res.status(500).json({ error: 'No fue posible actualizar el documento.' });
    }
  });

  app.delete(
    '/api/documents/:id',
    requireAuth,
    requirePermission('documentos.eliminar'),
    async (req: AuthedRequest, res) => {
      try {
        const id = String(req.params.id);
        await db.delete(documents).where(eq(documents.id, id));
        await logServerAudit(req.authUser!, 'Eliminó documento', 'Documentos', id);
        res.json({ ok: true });
      } catch (error) {
        console.error('Document delete failed:', error);
        res.status(500).json({ error: 'No fue posible eliminar el documento.' });
      }
    }
  );

  function sanitizeSurveyQuestions(raw: unknown): SurveyQuestion[] {
    if (!Array.isArray(raw)) return [];
    const validTypes = new Set(['single_choice', 'multiple_choice', 'text', 'rating']);
    return raw
      .filter((q) => q && typeof q === 'object' && typeof (q as SurveyQuestion).prompt === 'string')
      .map((q) => {
        const obj = q as SurveyQuestion;
        const type = validTypes.has(obj.type) ? obj.type : 'single_choice';
        const opts =
          type === 'single_choice' || type === 'multiple_choice'
            ? (Array.isArray(obj.options) ? obj.options.map((o) => String(o).trim()).filter(Boolean) : []).slice(0, 12)
            : undefined;
        return {
          id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim().slice(0, 64) : newId('q'),
          prompt: obj.prompt.trim().slice(0, 260),
          type,
          required: obj.required !== false,
          options: opts,
        };
      })
      .filter((q) => Boolean(q.prompt))
      .slice(0, 20);
  }

  function sanitizeAnnouncementAttachments(raw: unknown): PortalAttachment[] {
    if (!Array.isArray(raw)) return [];
    const out: PortalAttachment[] = [];
    for (const item of raw.slice(0, 6)) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const url = typeof obj.url === 'string' ? obj.url.trim() : '';
      const name = typeof obj.name === 'string' ? obj.name.trim().slice(0, 180) : '';
      if (!url || !name || !isSafeUrl(url)) continue;
      out.push({
        id: typeof obj.id === 'string' && obj.id.trim() ? obj.id.trim().slice(0, 64) : newId('att'),
        name,
        url: url.slice(0, 600),
        mimeType: typeof obj.mimeType === 'string' ? obj.mimeType.slice(0, 120) : undefined,
        size: Number.isFinite(Number(obj.size)) ? Math.max(0, Number(obj.size)) : undefined,
      });
    }
    return out;
  }

  app.post(
    '/api/calls-surveys',
    requireAuth,
    requirePermission('encuestas.crear'),
    async (req: AuthedRequest, res) => {
      try {
        const body = req.body || {};
        const {
          title,
          kind,
          description,
          deadline,
          options,
          questions,
          anonymous,
          audienceType,
          audienceTargetId,
        } = body;
        if (!title || !description || !deadline) {
          res.status(400).json({ error: 'Completa título, descripción y fecha límite.' });
          return;
        }
        const cleanQuestions = sanitizeSurveyQuestions(questions);
        const firstChoiceQ = cleanQuestions.find(
          (q) => q.type === 'single_choice' || q.type === 'multiple_choice'
        );
        const cleanOptions = Array.isArray(options)
          ? options.map((o: unknown) => String(o).trim()).filter(Boolean).slice(0, 12)
          : firstChoiceQ?.options || [];
        const cleanAudience: SurveyAudienceType = [
          'publico',
          'todos_consejeros',
          'comision',
          'mesa',
        ].includes(audienceType)
          ? audienceType
          : 'publico';
        const cleanTargetId =
          cleanAudience === 'comision' && typeof audienceTargetId === 'string'
            ? audienceTargetId.trim().slice(0, 64)
            : '';

        const id = newId('call');
        await db.insert(callsSurveys).values({
          id,
          title: String(title).trim().slice(0, 180),
          kind: kind === 'encuesta' ? 'encuesta' : 'convocatoria',
          description: String(description).trim().slice(0, 1500),
          deadline: String(deadline).trim().slice(0, 40),
          status: 'abierta',
          options: cleanOptions,
          questions: cleanQuestions,
          anonymous: Boolean(anonymous),
          audienceType: cleanAudience,
          audienceTargetId: cleanTargetId,
          lastRemindedAt: '',
          responseCount: 0,
          createdByUid: req.authUser!.uid,
        });
        await logServerAudit(
          req.authUser!,
          kind === 'encuesta' ? 'Creó encuesta' : 'Creó convocatoria',
          'Participación',
          String(title).trim().slice(0, 180)
        );
        res.json({ id, ok: true });
      } catch (error) {
        console.error('Call/survey create failed:', error);
        res.status(500).json({ error: 'No fue posible crear la convocatoria o encuesta.' });
      }
    }
  );

  app.patch(
    '/api/calls-surveys/:id',
    requireAuth,
    requirePermission('encuestas.crear'),
    async (req: AuthedRequest, res) => {
      try {
        const id = String(req.params.id);
        const body = req.body || {};
        const patch: Record<string, unknown> = { updatedAt: new Date() };
        if (body.status === 'cerrada' || body.status === 'abierta') patch.status = body.status;
        if (typeof body.title === 'string' && body.title.trim()) {
          patch.title = body.title.trim().slice(0, 180);
        }
        if (body.kind === 'convocatoria' || body.kind === 'encuesta') patch.kind = body.kind;
        if (typeof body.description === 'string') {
          patch.description = body.description.trim().slice(0, 1500);
        }
        if (typeof body.deadline === 'string' && body.deadline.trim()) {
          patch.deadline = body.deadline.trim().slice(0, 40);
        }
        if (Array.isArray(body.questions)) {
          const qs = sanitizeSurveyQuestions(body.questions);
          patch.questions = qs;
          if (!Array.isArray(body.options)) {
            const firstChoice = qs.find((q) => q.type === 'single_choice' || q.type === 'multiple_choice');
            if (firstChoice?.options) patch.options = firstChoice.options;
          }
        }
        if (Array.isArray(body.options)) {
          patch.options = body.options
            .map((o: unknown) => String(o).trim())
            .filter(Boolean)
            .slice(0, 12);
        }
        if (typeof body.anonymous === 'boolean') patch.anonymous = body.anonymous;
        if (['publico', 'todos_consejeros', 'comision', 'mesa'].includes(body.audienceType)) {
          patch.audienceType = body.audienceType;
          patch.audienceTargetId =
            body.audienceType === 'comision' && typeof body.audienceTargetId === 'string'
              ? body.audienceTargetId.trim().slice(0, 64)
              : '';
        }
        await db.update(callsSurveys).set(patch).where(eq(callsSurveys.id, id));
        await logServerAudit(
          req.authUser!,
          `Actualizó convocatoria/encuesta (${String(patch.status || 'edición')})`,
          'Participación',
          String(patch.title || id)
        );
        res.json({ ok: true });
      } catch (error) {
        console.error('Call/survey update failed:', error);
        res.status(500).json({ error: 'No fue posible actualizar.' });
      }
    }
  );

  app.delete(
    '/api/calls-surveys/:id',
    requireAuth,
    requirePermission('encuestas.crear'),
    async (req: AuthedRequest, res) => {
      try {
        const id = String(req.params.id);
        await db.delete(callsSurveys).where(eq(callsSurveys.id, id));
        await db.delete(surveyResponses).where(eq(surveyResponses.surveyId, id));
        await logServerAudit(req.authUser!, 'Eliminó convocatoria/encuesta', 'Participación', id);
        res.json({ ok: true });
      } catch (error) {
        console.error('Call/survey delete failed:', error);
        res.status(500).json({ error: 'No fue posible eliminar.' });
      }
    }
  );

  app.post(
    '/api/surveys/:id/respond-internal',
    requireAuth,
    requirePermission('encuestas.ver'),
    async (req: AuthedRequest, res) => {
      try {
        const me = req.authUser!;
        const id = String(req.params.id);
        const [survey] = await db.select().from(callsSurveys).where(eq(callsSurveys.id, id)).limit(1);
        if (!survey) {
          res.status(404).json({ error: 'Encuesta o convocatoria no encontrada.' });
          return;
        }
        if (survey.status !== 'abierta') {
          res.status(400).json({ error: 'Esta encuesta ya está cerrada.' });
          return;
        }
        if (survey.audienceType === 'mesa' && !isLeadershipTier(me.accessTier)) {
          res.status(403).json({ error: 'Esta consulta está dirigida exclusivamente a la Mesa Directiva.' });
          return;
        }
        if (
          survey.audienceType === 'comision' &&
          survey.audienceTargetId &&
          me.commissionId !== survey.audienceTargetId &&
          !me.coordinatorCommissionIds.includes(survey.audienceTargetId) &&
          !isLeadershipTier(me.accessTier)
        ) {
          res.status(403).json({ error: 'Esta consulta pertenece a otra comisión.' });
          return;
        }

        const [already] = await db
          .select({ id: surveyResponses.id })
          .from(surveyResponses)
          .where(and(eq(surveyResponses.surveyId, id), eq(surveyResponses.respondentUid, me.uid)))
          .limit(1);
        if (already) {
          res.status(409).json({ error: 'Ya registraste tu respuesta en esta consulta.' });
          return;
        }

        const body = req.body || {};
        const questions = Array.isArray(survey.questions) ? survey.questions : [];
        const cleanAnswers: Record<string, string | string[] | number> = {};

        if (questions.length > 0 && body.answers && typeof body.answers === 'object') {
          for (const q of questions) {
            const rawVal = (body.answers as Record<string, unknown>)[q.id];
            if (q.type === 'multiple_choice') {
              const arr = Array.isArray(rawVal)
                ? rawVal.map((v) => String(v).trim()).filter(Boolean)
                : [];
              if (q.required && arr.length === 0) {
                res.status(400).json({ error: `Responde la pregunta obligatoria: "${q.prompt}"` });
                return;
              }
              cleanAnswers[q.id] = arr;
            } else if (q.type === 'rating') {
              const num = Number(rawVal);
              if (q.required && (!Number.isFinite(num) || num < 1 || num > 5)) {
                res.status(400).json({ error: `Califica (1 a 5) la pregunta: "${q.prompt}"` });
                return;
              }
              if (Number.isFinite(num) && num >= 1 && num <= 5) {
                cleanAnswers[q.id] = Math.round(num);
              }
            } else {
              const str = typeof rawVal === 'string' ? rawVal.trim().slice(0, 600) : '';
              if (q.required && !str) {
                res.status(400).json({ error: `Responde la pregunta obligatoria: "${q.prompt}"` });
                return;
              }
              cleanAnswers[q.id] = str;
            }
          }
        }

        const firstAns = Object.values(cleanAnswers)[0];
        const summaryOption =
          typeof body.selectedOption === 'string' && body.selectedOption.trim()
            ? body.selectedOption.trim().slice(0, 160)
            : Array.isArray(firstAns)
              ? firstAns.join(', ').slice(0, 160)
              : firstAns !== undefined
                ? String(firstAns).slice(0, 160)
                : '';

        if (!summaryOption && Object.keys(cleanAnswers).length === 0) {
          res.status(400).json({ error: 'Selecciona o diligencia al menos una respuesta.' });
          return;
        }

        const respId = newId('resp');
        await db.insert(surveyResponses).values({
          id: respId,
          surveyId: id,
          selectedOption: summaryOption || 'Respondida',
          answers: cleanAnswers,
          respondentUid: me.uid,
          respondentName: survey.anonymous ? 'Participación anónima' : me.fullName,
          respondentEmail: survey.anonymous ? '' : me.email,
          comment: typeof body.comment === 'string' ? body.comment.trim().slice(0, 600) : '',
        });

        await db
          .update(callsSurveys)
          .set({
            responseCount: sql`${callsSurveys.responseCount} + 1`,
            updatedAt: new Date(),
          })
          .where(eq(callsSurveys.id, id));

        res.json({ ok: true, id: respId });
      } catch (error) {
        console.error('Internal survey response failed:', error);
        res.status(500).json({ error: 'No fue posible guardar tu respuesta.' });
      }
    }
  );

  app.get(
    '/api/surveys/:id/responses',
    requireAuth,
    requirePermission('encuestas.ver_respuestas'),
    async (req: AuthedRequest, res) => {
      try {
        const id = String(req.params.id);
        const [survey] = await db.select().from(callsSurveys).where(eq(callsSurveys.id, id)).limit(1);
        if (!survey) {
          res.status(404).json({ error: 'Encuesta no encontrada.' });
          return;
        }
        const rows = await db
          .select()
          .from(surveyResponses)
          .where(eq(surveyResponses.surveyId, id))
          .orderBy(desc(surveyResponses.createdAt));

        const answeredUidSet = new Set(rows.map((r) => r.respondentUid).filter(Boolean));

        // En encuestas anónimas nunca devolver identidad en el detalle
        const safeResponses = rows.map((r) =>
          survey.anonymous
            ? {
                ...r,
                respondentUid: '',
                respondentName: 'Respuesta anónima',
                respondentEmail: '',
              }
            : r
        );

        let pendingCouncilors: Array<{ uid: string; fullName: string; roleLabel: string }> = [];
        if (survey.audienceType !== 'publico') {
          const allPub = await db.select().from(publicCouncilors).where(eq(publicCouncilors.active, true));
          const targeted = allPub.filter((c) => {
            if (c.roleLabel === 'Administrador técnico') return false;
            if (survey.audienceType === 'mesa') {
              return ['Presidente', 'Vicepresidente', 'Secretario'].includes(c.roleLabel);
            }
            if (survey.audienceType === 'comision' && survey.audienceTargetId) {
              return c.commissionId === survey.audienceTargetId;
            }
            return true;
          });
          pendingCouncilors = targeted
            .filter((c) => !answeredUidSet.has(c.uid))
            .map((c) => ({ uid: c.uid, fullName: c.fullName, roleLabel: c.roleLabel }));
        }

        res.json({
          survey,
          responses: safeResponses,
          pendingCouncilors,
          answeredCount: rows.length,
        });
      } catch (error) {
        console.error('GET /api/surveys/:id/responses error:', error);
        res.status(500).json({ error: 'No fue posible consultar las respuestas.' });
      }
    }
  );

  app.post(
    '/api/surveys/:id/remind',
    requireAuth,
    requirePermission('encuestas.crear'),
    async (req: AuthedRequest, res) => {
      try {
        const me = req.authUser!;
        const id = String(req.params.id);
        const [survey] = await db.select().from(callsSurveys).where(eq(callsSurveys.id, id)).limit(1);
        if (!survey) {
          res.status(404).json({ error: 'Encuesta no encontrada.' });
          return;
        }
        if (survey.status !== 'abierta') {
          res.status(400).json({ error: 'La encuesta está cerrada.' });
          return;
        }
        const [rows, allPub] = await Promise.all([
          db.select({ respondentUid: surveyResponses.respondentUid }).from(surveyResponses).where(eq(surveyResponses.surveyId, id)),
          db.select().from(publicCouncilors).where(eq(publicCouncilors.active, true)),
        ]);
        const answeredSet = new Set(rows.map((r) => r.respondentUid).filter(Boolean));
        const targets = allPub.filter((c) => {
          if (c.roleLabel === 'Administrador técnico' || c.uid === me.uid) return false;
          if (answeredSet.has(c.uid)) return false;
          if (survey.audienceType === 'mesa') {
            return ['Presidente', 'Vicepresidente', 'Secretario'].includes(c.roleLabel);
          }
          if (survey.audienceType === 'comision' && survey.audienceTargetId) {
            return c.commissionId === survey.audienceTargetId;
          }
          return true;
        });

        await Promise.all(
          targets.map((t) =>
            createPortalNotification({
              userUid: t.uid,
              type: 'encuesta_pendiente',
              title: 'Recordatorio de encuesta pendiente',
              message: `${me.fullName} te invita a responder "${survey.title}" (fecha límite ${survey.deadline}).`,
              linkModule: 'encuestas',
              relatedId: id,
            })
          )
        );

        const nowIso = new Date().toISOString();
        await db
          .update(callsSurveys)
          .set({ lastRemindedAt: nowIso, updatedAt: new Date() })
          .where(eq(callsSurveys.id, id));

        await logServerAudit(
          me,
          `Envió recordatorio a ${targets.length} consejeros`,
          'Participación',
          survey.title
        );
        res.json({ ok: true, remindedCount: targets.length, lastRemindedAt: nowIso });
      } catch (error) {
        console.error('POST /api/surveys/:id/remind error:', error);
        res.status(500).json({ error: 'No fue posible enviar los recordatorios.' });
      }
    }
  );

  app.get(
    '/api/survey-responses',
    requireAuth,
    requirePermission('encuestas.ver_respuestas'),
    async (_req, res) => {
      try {
        const [rows, allSurveys] = await Promise.all([
          db.select().from(surveyResponses).orderBy(desc(surveyResponses.createdAt)).limit(300),
          db.select({ id: callsSurveys.id, anonymous: callsSurveys.anonymous }).from(callsSurveys),
        ]);
        const anonMap = new Map(allSurveys.map((s) => [s.id, Boolean(s.anonymous)]));
        res.json({
          responses: rows.map((r) =>
            anonMap.get(r.surveyId)
              ? {
                  ...r,
                  respondentUid: '',
                  respondentName: 'Respuesta anónima',
                  respondentEmail: '',
                }
              : r
          ),
        });
      } catch (error) {
        console.error('Survey responses fetch failed:', error);
        res.status(500).json({ error: 'Error al consultar respuestas.' });
      }
    }
  );

  // ── Avisos y Comunicados Internos con confirmación de lectura (Fase 3) ──
  app.post('/api/announcements', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      if (!isLeadershipTier(me.accessTier) && !userHasPermission(me, 'encuestas.crear')) {
        sendPermissionDenied(res, 'encuestas.crear');
        return;
      }
      const body = req.body || {};
      const title = typeof body.title === 'string' ? body.title.trim().slice(0, 180) : '';
      const messageBody = typeof body.body === 'string' ? body.body.trim().slice(0, 3000) : '';
      if (title.length < 3 || messageBody.length < 5) {
        res.status(400).json({ error: 'Escribe título y contenido del comunicado interno.' });
        return;
      }

      const priority: AnnouncementPriority = ['normal', 'importante', 'urgente'].includes(body.priority)
        ? body.priority
        : 'normal';
      const audienceType: AnnouncementAudienceType = ['todos', 'comision', 'mesa'].includes(body.audienceType)
        ? body.audienceType
        : 'todos';
      const audienceTargetId =
        audienceType === 'comision' && typeof body.audienceTargetId === 'string'
          ? body.audienceTargetId.trim().slice(0, 64)
          : '';
      const attachments = sanitizeAnnouncementAttachments(body.attachments);
      const requestedChatRoomId =
        typeof body.sendToChatRoomId === 'string' ? body.sendToChatRoomId.trim() : '';

      let postedChatRoomId = '';
      if (requestedChatRoomId) {
        const [roomRow] = await db
          .select()
          .from(chatRooms)
          .where(eq(chatRooms.id, requestedChatRoomId))
          .limit(1);
        const [memberRow] = await db
          .select()
          .from(chatMembers)
          .where(and(eq(chatMembers.roomId, requestedChatRoomId), eq(chatMembers.uid, me.uid)))
          .limit(1);
        if (roomRow && !roomRow.deletedAt && roomRow.type !== 'citizen' && memberRow && !memberRow.leftAt) {
          postedChatRoomId = roomRow.id;
        }
      }

      const id = newId('ann');
      const [inserted] = await db
        .insert(internalAnnouncements)
        .values({
          id,
          title,
          body: messageBody,
          priority,
          audienceType,
          audienceTargetId,
          attachments,
          readByUids: [me.uid],
          sentToChatRoomId: postedChatRoomId,
          authorUid: me.uid,
          authorName: me.fullName,
          authorRoleLabel: me.roleLabel,
        })
        .returning();

      const activeUsers = await db.select().from(users).where(eq(users.active, true));
      const recipients = activeUsers.filter((u) => {
        if (u.uid === me.uid || u.roleLabel === 'Administrador técnico') return false;
        if (audienceType === 'mesa') return isLeadershipTier(u.accessTier);
        if (audienceType === 'comision' && audienceTargetId) return u.commissionId === audienceTargetId;
        return true;
      });

      await Promise.all(
        recipients.map((u) =>
          createPortalNotification({
            userUid: u.uid,
            type: 'aviso_interno',
            title: priority === 'urgente' ? `URGENTE: ${title}` : `Aviso interno: ${title}`,
            message: `${me.fullName} publicó un comunicado interno. Confirma su lectura en Encuestas y Mensajes.`,
            linkModule: 'encuestas',
            relatedId: id,
          })
        )
      );

      if (postedChatRoomId) {
        const msgId = newId('cmsg');
        const now = new Date();
        const nowIso = now.toISOString();
        const prefix = priority === 'urgente' ? '[AVISO URGENTE]' : priority === 'importante' ? '[AVISO IMPORTANTE]' : '[AVISO INTERNO]';
        const chatBody = `${prefix} ${title}\n${messageBody.slice(0, 600)}`;
        await db.insert(chatMessages).values({
          id: msgId,
          roomId: postedChatRoomId,
          senderUid: me.uid,
          senderType: 'councilor',
          kind: 'text',
          body: chatBody,
          replyToId: '',
          attachments: [],
          mentions: [],
          viewOnce: false,
          isSystem: false,
          systemMeta: { event: 'announcement_broadcast', actorUid: me.uid, actorName: me.fullName, detail: id },
          sentAt: nowIso,
          createdAt: now,
        });
        const rMembers = await db
          .select({ uid: chatMembers.uid, leftAt: chatMembers.leftAt })
          .from(chatMembers)
          .where(eq(chatMembers.roomId, postedChatRoomId));
        const rReceipts = rMembers
          .filter((rm) => rm.uid !== me.uid && !rm.leftAt)
          .map((rm) => ({
            messageId: msgId,
            recipientUid: rm.uid,
            recipientType: 'councilor',
            sentAt: nowIso,
            deliveredAt: '',
            seenAt: '',
          }));
        if (rReceipts.length > 0) {
          await db.insert(chatMessageReceipts).values(rReceipts).onConflictDoNothing();
        }
        await db
          .update(chatRooms)
          .set({
            lastMessageAt: nowIso,
            lastMessagePreview: `${prefix} ${title}`.slice(0, 120),
            lastMessageSenderName: me.fullName,
          })
          .where(eq(chatRooms.id, postedChatRoomId));
      }

      await logServerAudit(me, `Publicó aviso interno (${priority})`, 'Encuestas y Mensajes', title);
      res.json({ ok: true, id, announcement: inserted });
    } catch (error) {
      console.error('POST /api/announcements error:', error);
      res.status(500).json({ error: 'No fue posible publicar el aviso interno.' });
    }
  });

  app.post('/api/announcements/:id/read', requireAuth, requirePermission('encuestas.ver'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const id = String(req.params.id);
      const [row] = await db
        .select()
        .from(internalAnnouncements)
        .where(eq(internalAnnouncements.id, id))
        .limit(1);
      if (!row) {
        res.status(404).json({ error: 'Aviso no encontrado.' });
        return;
      }
      const prev = Array.isArray(row.readByUids) ? row.readByUids : [];
      if (!prev.includes(me.uid)) {
        const next = [...prev, me.uid];
        await db
          .update(internalAnnouncements)
          .set({ readByUids: next, updatedAt: new Date() })
          .where(eq(internalAnnouncements.id, id));
        res.json({ ok: true, readByUids: next });
        return;
      }
      res.json({ ok: true, readByUids: prev });
    } catch (error) {
      console.error('POST /api/announcements/:id/read error:', error);
      res.status(500).json({ error: 'No fue posible confirmar la lectura.' });
    }
  });

  app.delete('/api/announcements/:id', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const id = String(req.params.id);
      const [row] = await db
        .select()
        .from(internalAnnouncements)
        .where(eq(internalAnnouncements.id, id))
        .limit(1);
      if (!row) {
        res.json({ ok: true });
        return;
      }
      if (
        row.authorUid !== me.uid &&
        !isLeadershipTier(me.accessTier) &&
        !userHasPermission(me, 'encuestas.crear')
      ) {
        sendPermissionDenied(res, 'encuestas.crear');
        return;
      }
      await db.delete(internalAnnouncements).where(eq(internalAnnouncements.id, id));
      await logServerAudit(me, 'Eliminó aviso interno', 'Encuestas y Mensajes', row.title);
      res.json({ ok: true });
    } catch (error) {
      console.error('DELETE /api/announcements/:id error:', error);
      res.status(500).json({ error: 'No fue posible eliminar el aviso.' });
    }
  });

  app.patch(
    '/api/contact-messages/:id',
    requireAuth,
    requirePermission('buzon.responder'),
    async (req: AuthedRequest, res) => {
      try {
        const id = String(req.params.id);
        const status = ['nuevo', 'en_proceso', 'respondido'].includes(req.body?.status)
          ? req.body.status
          : 'nuevo';
        await db.update(contactMessages).set({ status }).where(eq(contactMessages.id, id));
        await logServerAudit(
          req.authUser!,
          `Marcó mensaje ciudadano como ${status}`,
          'Participación',
          id
        );
        res.json({ ok: true });
      } catch (error) {
        console.error('Contact message update failed:', error);
        res.status(500).json({ error: 'No fue posible actualizar el mensaje.' });
      }
    }
  );

  app.delete(
    '/api/contact-messages/:id',
    requireAuth,
    requirePermission('buzon.responder'),
    async (req: AuthedRequest, res) => {
      try {
        const id = String(req.params.id);
        await db.delete(contactMessages).where(eq(contactMessages.id, id));
        await logServerAudit(req.authUser!, 'Eliminó mensaje del buzón abierto', 'Participación', id);
        res.json({ ok: true });
      } catch (error) {
        console.error('Contact message delete failed:', error);
        res.status(500).json({ error: 'No fue posible eliminar el mensaje.' });
      }
    }
  );

  app.put(
    '/api/portal-settings',
    requireAuth,
    requirePermission('portal.editar'),
    async (req: AuthedRequest, res) => {
      try {
        const body = req.body || {};
        const patch: Record<string, unknown> = { updatedAt: new Date() };
        if (typeof body.heroTitle === 'string' && body.heroTitle.trim()) {
          patch.heroTitle = body.heroTitle.trim().slice(0, 160);
        }
        if (typeof body.heroSubtitle === 'string' && body.heroSubtitle.trim()) {
          patch.heroSubtitle = body.heroSubtitle.trim().slice(0, 400);
        }
        if (typeof body.heroImageUrl === 'string' && isSafeUrl(body.heroImageUrl)) {
          patch.heroImageUrl = body.heroImageUrl;
        }
        if (typeof body.heroStoragePath === 'string') {
          patch.heroStoragePath = body.heroStoragePath.slice(0, 512);
        }
        if (typeof body.customEmblemUrl === 'string' && isSafeUrl(body.customEmblemUrl)) {
          patch.customEmblemUrl = body.customEmblemUrl;
        }
        if (typeof body.customEmblemStoragePath === 'string') {
          patch.customEmblemStoragePath = body.customEmblemStoragePath.slice(0, 512);
        }
        if (typeof body.aboutText === 'string') patch.aboutText = body.aboutText.slice(0, 2000);
        if (typeof body.missionText === 'string') patch.missionText = body.missionText.slice(0, 1000);
        if (typeof body.visionText === 'string') patch.visionText = body.visionText.slice(0, 1000);
        if (typeof body.contactEmail === 'string') patch.contactEmail = body.contactEmail.slice(0, 180);
        if (typeof body.contactAddress === 'string') patch.contactAddress = body.contactAddress.slice(0, 240);
        if (typeof body.activeTheme === 'string' && body.activeTheme.trim()) {
          const requestedTheme = body.activeTheme.trim();
          if (isBuiltinThemeId(requestedTheme)) {
            patch.activeTheme = requestedTheme;
          } else {
            const [customRow] = await db
              .select({ id: customThemes.id })
              .from(customThemes)
              .where(eq(customThemes.id, requestedTheme))
              .limit(1);
            if (customRow) {
              patch.activeTheme = requestedTheme;
            }
          }
        }
        if (body.themeMode === 'manual' || body.themeMode === 'auto' || body.themeMode === 'programado') {
          patch.themeMode = body.themeMode;
        }
        if (typeof body.showThemeCountdown === 'boolean') {
          patch.showThemeCountdown = body.showThemeCountdown;
        }

        await ensureMinimalStructure();
        await db.update(portalSettings).set(patch).where(eq(portalSettings.id, 'site_content'));
        await logServerAudit(
          req.authUser!,
          'Actualizó configuración del portal público',
          'Editor del Portal',
          String(patch.activeTheme || patch.themeMode || 'Configuración general')
        );
        res.json({ ok: true });
      } catch (error) {
        console.error('Settings update failed:', error);
        res.status(500).json({ error: 'No fue posible guardar la configuración del portal.' });
      }
    }
  );

  // Programación de temas por fechas
  app.post(
    '/api/theme-schedules',
    requireAuth,
    requirePermission('portal.editar'),
    async (req: AuthedRequest, res) => {
      try {
        const body = req.body || {};
        const rawThemeId = typeof body.themeId === 'string' ? body.themeId.trim() : '';
        const rawCustomId = typeof body.customThemeId === 'string' ? body.customThemeId.trim() : '';
        const chosenId = rawCustomId || rawThemeId;
        if (!chosenId) {
          res.status(400).json({ error: 'Selecciona el tema a programar.' });
          return;
        }
        if (!isBuiltinThemeId(chosenId)) {
          const [customRow] = await db
            .select({ id: customThemes.id })
            .from(customThemes)
            .where(eq(customThemes.id, chosenId))
            .limit(1);
          if (!customRow) {
            res.status(400).json({ error: 'El tema seleccionado no existe.' });
            return;
          }
        }
        if (!isIsoDateOnly(body.startDate) || !isIsoDateOnly(body.endDate)) {
          res.status(400).json({ error: 'Las fechas deben tener formato AAAA-MM-DD.' });
          return;
        }
        if (body.endDate < body.startDate) {
          res.status(400).json({ error: 'La fecha final debe ser igual o posterior a la inicial.' });
          return;
        }
        const priority = Number.isFinite(Number(body.priority))
          ? Math.max(1, Math.min(999, Math.round(Number(body.priority))))
          : 100;
        const id = newId('tsch');
        await db.insert(themeSchedules).values({
          id,
          themeId: rawThemeId || chosenId,
          customThemeId: rawCustomId,
          startDate: body.startDate.trim(),
          endDate: body.endDate.trim(),
          priority,
          enabled: body.enabled !== false,
          bannerOverride: typeof body.bannerOverride === 'string' ? body.bannerOverride.trim().slice(0, 220) : '',
          greetingOverride: typeof body.greetingOverride === 'string' ? body.greetingOverride.trim().slice(0, 180) : '',
          createdByUid: req.authUser!.uid,
        });
        await logServerAudit(
          req.authUser!,
          'Programó tema festivo',
          'Editor del Portal',
          `${chosenId} (${body.startDate} → ${body.endDate})`
        );
        res.json({ id, ok: true });
      } catch (error) {
        console.error('Theme schedule create failed:', error);
        res.status(500).json({ error: 'No fue posible crear la programación del tema.' });
      }
    }
  );

  app.patch(
    '/api/theme-schedules/:id',
    requireAuth,
    requirePermission('portal.editar'),
    async (req: AuthedRequest, res) => {
      try {
        const id = String(req.params.id);
        const [existing] = await db
          .select()
          .from(themeSchedules)
          .where(eq(themeSchedules.id, id))
          .limit(1);
        if (!existing) {
          res.status(404).json({ error: 'Programación no encontrada.' });
          return;
        }
        const body = req.body || {};
        const patch: Record<string, unknown> = { updatedAt: new Date() };
        if (isIsoDateOnly(body.startDate)) patch.startDate = body.startDate.trim();
        if (isIsoDateOnly(body.endDate)) patch.endDate = body.endDate.trim();
        const nextStart = String(patch.startDate || existing.startDate);
        const nextEnd = String(patch.endDate || existing.endDate);
        if (nextEnd < nextStart) {
          res.status(400).json({ error: 'La fecha final debe ser igual o posterior a la inicial.' });
          return;
        }
        if (typeof body.priority === 'number' && Number.isFinite(body.priority)) {
          patch.priority = Math.max(1, Math.min(999, Math.round(body.priority)));
        }
        if (typeof body.enabled === 'boolean') patch.enabled = body.enabled;
        if (typeof body.bannerOverride === 'string') {
          patch.bannerOverride = body.bannerOverride.trim().slice(0, 220);
        }
        if (typeof body.greetingOverride === 'string') {
          patch.greetingOverride = body.greetingOverride.trim().slice(0, 180);
        }
        await db.update(themeSchedules).set(patch).where(eq(themeSchedules.id, id));
        await logServerAudit(req.authUser!, 'Actualizó programación de tema', 'Editor del Portal', id);
        res.json({ ok: true });
      } catch (error) {
        console.error('Theme schedule update failed:', error);
        res.status(500).json({ error: 'No fue posible actualizar la programación.' });
      }
    }
  );

  app.delete(
    '/api/theme-schedules/:id',
    requireAuth,
    requirePermission('portal.editar'),
    async (req: AuthedRequest, res) => {
      try {
        const id = String(req.params.id);
        await db.delete(themeSchedules).where(eq(themeSchedules.id, id));
        await logServerAudit(req.authUser!, 'Eliminó programación de tema', 'Editor del Portal', id);
        res.json({ ok: true });
      } catch (error) {
        console.error('Theme schedule delete failed:', error);
        res.status(500).json({ error: 'No fue posible eliminar la programación.' });
      }
    }
  );

  // Temas personalizados
  app.post(
    '/api/custom-themes',
    requireAuth,
    requirePermission('portal.editar'),
    async (req: AuthedRequest, res) => {
      try {
        const body = req.body || {};
        const name = typeof body.name === 'string' ? body.name.trim().slice(0, 90) : '';
        if (!name) {
          res.status(400).json({ error: 'El nombre del tema personalizado es obligatorio.' });
          return;
        }
        const id = newId('theme_custom');
        await db.insert(customThemes).values({
          id,
          name,
          subtitle: typeof body.subtitle === 'string' ? body.subtitle.trim().slice(0, 160) : '',
          greeting: typeof body.greeting === 'string' ? body.greeting.trim().slice(0, 180) : name,
          ribbonText: typeof body.ribbonText === 'string' ? body.ribbonText.trim().slice(0, 220) : '',
          primaryColor: isValidHexColor(body.primaryColor) ? body.primaryColor.trim() : '#047857',
          secondaryColor: isValidHexColor(body.secondaryColor) ? body.secondaryColor.trim() : '#d97706',
          accentColor: isValidHexColor(body.accentColor) ? body.accentColor.trim() : '#047857',
          bannerImageUrl: typeof body.bannerImageUrl === 'string' && isSafeUrl(body.bannerImageUrl) ? body.bannerImageUrl : '',
          patternId: VALID_PATTERN_IDS.has(body.patternId) ? body.patternId : 'none',
          ambientEffect: VALID_AMBIENT_EFFECTS.has(body.ambientEffect) ? body.ambientEffect : 'none',
          createdByUid: req.authUser!.uid,
        });
        await logServerAudit(req.authUser!, 'Creó tema personalizado', 'Editor del Portal', name);
        res.json({ id, ok: true });
      } catch (error) {
        console.error('Custom theme create failed:', error);
        res.status(500).json({ error: 'No fue posible crear el tema personalizado.' });
      }
    }
  );

  app.patch(
    '/api/custom-themes/:id',
    requireAuth,
    requirePermission('portal.editar'),
    async (req: AuthedRequest, res) => {
      try {
        const id = String(req.params.id);
        const [existing] = await db.select().from(customThemes).where(eq(customThemes.id, id)).limit(1);
        if (!existing) {
          res.status(404).json({ error: 'Tema personalizado no encontrado.' });
          return;
        }
        const body = req.body || {};
        const patch: Record<string, unknown> = { updatedAt: new Date() };
        if (typeof body.name === 'string' && body.name.trim()) patch.name = body.name.trim().slice(0, 90);
        if (typeof body.subtitle === 'string') patch.subtitle = body.subtitle.trim().slice(0, 160);
        if (typeof body.greeting === 'string') patch.greeting = body.greeting.trim().slice(0, 180);
        if (typeof body.ribbonText === 'string') patch.ribbonText = body.ribbonText.trim().slice(0, 220);
        if (isValidHexColor(body.primaryColor)) patch.primaryColor = body.primaryColor.trim();
        if (isValidHexColor(body.secondaryColor)) patch.secondaryColor = body.secondaryColor.trim();
        if (isValidHexColor(body.accentColor)) patch.accentColor = body.accentColor.trim();
        if (typeof body.bannerImageUrl === 'string' && (body.bannerImageUrl === '' || isSafeUrl(body.bannerImageUrl))) {
          patch.bannerImageUrl = body.bannerImageUrl;
        }
        if (VALID_PATTERN_IDS.has(body.patternId)) patch.patternId = body.patternId;
        if (VALID_AMBIENT_EFFECTS.has(body.ambientEffect)) patch.ambientEffect = body.ambientEffect;
        await db.update(customThemes).set(patch).where(eq(customThemes.id, id));
        await logServerAudit(req.authUser!, 'Actualizó tema personalizado', 'Editor del Portal', String(patch.name || existing.name));
        res.json({ ok: true });
      } catch (error) {
        console.error('Custom theme update failed:', error);
        res.status(500).json({ error: 'No fue posible actualizar el tema personalizado.' });
      }
    }
  );

  app.delete(
    '/api/custom-themes/:id',
    requireAuth,
    requirePermission('portal.editar'),
    async (req: AuthedRequest, res) => {
      try {
        const id = String(req.params.id);
        await db.delete(themeSchedules).where(eq(themeSchedules.customThemeId, id));
        await db.delete(customThemes).where(eq(customThemes.id, id));
        const [cur] = await db
          .select({ activeTheme: portalSettings.activeTheme })
          .from(portalSettings)
          .where(eq(portalSettings.id, 'site_content'))
          .limit(1);
        if (cur?.activeTheme === id) {
          await db
            .update(portalSettings)
            .set({ activeTheme: 'default', updatedAt: new Date() })
            .where(eq(portalSettings.id, 'site_content'));
        }
        await logServerAudit(req.authUser!, 'Eliminó tema personalizado', 'Editor del Portal', id);
        res.json({ ok: true });
      } catch (error) {
        console.error('Custom theme delete failed:', error);
        res.status(500).json({ error: 'No fue posible eliminar el tema personalizado.' });
      }
    }
  );

  app.post('/api/audit', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const { action, module, targetTitle } = req.body || {};
      const id = newId('audit');
      await db.insert(auditLogs).values({
        id,
        actorUid: req.authUser!.uid,
        actorName: req.authUser!.fullName,
        actorRoleLabel: req.authUser!.roleLabel,
        action: String(action || '').slice(0, 180),
        module: String(module || '').slice(0, 80),
        targetTitle: String(targetTitle || '').slice(0, 180),
      });
      res.json({ id, ok: true });
    } catch (error) {
      console.error('Audit log insert failed:', error);
      res.status(500).json({ error: 'No fue posible registrar auditoría.' });
    }
  });
}
