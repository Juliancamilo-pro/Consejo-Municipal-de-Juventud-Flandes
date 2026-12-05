import crypto from 'node:crypto';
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
  documentAccessLogs,
  documents,
  documentShares,
  internalAnnouncements,
  mediaFiles,
  portalSettings,
  publicCouncilors,
  spreadsheets,
  surveyResponses,
  themeSchedules,
  users,
} from '../../db/schema.ts';
import { isBuiltinThemeId } from '../../lib/festiveThemes.ts';
import { isLeadershipTier } from '../security.ts';
import {
  type AuthedRequest,
  computeAuditEntryHash,
  createPortalNotification,
  ensureMinimalStructure,
  isSafeUrl,
  logServerAudit,
  newId,
  requireAuth,
  requirePermission,
  resolveAuthUser,
  sendPermissionDenied,
  userHasPermission,
} from '../helpers.ts';
import type {
  AnnouncementAudienceType,
  AnnouncementPriority,
  AuditDiffSnapshot,
  AuditSeverity,
  DocumentAccessScope,
  DocumentLinkedEntityType,
  DocumentStatus,
  PortalAttachment,
  RoleLabel,
  SpreadsheetColumn,
  SpreadsheetVersionEntry,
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
  const VALID_DOC_SCOPES = new Set<DocumentAccessScope>([
    'publico',
    'todos_consejeros',
    'comision',
    'directiva',
    'privado',
  ]);
  const VALID_DOC_STATUSES = new Set<DocumentStatus>(['activo', 'archivado', 'papelera']);
  const VALID_LINKED_TYPES = new Set<DocumentLinkedEntityType>([
    '',
    'session',
    'acta',
    'vote',
    'commitment',
    'work_plan',
    'idea',
    'letter',
    'commission',
  ]);

  function sanitizeDocTags(raw: unknown): string[] {
    if (!Array.isArray(raw)) return [];
    const out: string[] = [];
    const seen = new Set<string>();
    for (const t of raw.slice(0, 15)) {
      const clean = String(t || '').trim().slice(0, 40);
      if (clean && !seen.has(clean.toLowerCase())) {
        seen.add(clean.toLowerCase());
        out.push(clean);
      }
    }
    return out;
  }

  function buildDocSearchText(parts: Array<string | undefined>): string {
    return parts
      .filter(Boolean)
      .join(' ')
      .toLowerCase()
      .slice(0, 2000);
  }

  function canAccessDocumentRow(
    doc: typeof documents.$inferSelect,
    me: NonNullable<AuthedRequest['authUser']>
  ): boolean {
    if (isLeadershipTier(me.accessTier)) return true;
    if (doc.uploadedByUid === me.uid) return true;
    const scope = (doc.accessScope || (doc.visibility === 'publico' ? 'publico' : 'todos_consejeros')) as DocumentAccessScope;
    if (scope === 'publico' || scope === 'todos_consejeros') return true;
    if (scope === 'directiva') return isLeadershipTier(me.accessTier);
    if (scope === 'comision') {
      const allowed = Array.isArray(doc.allowedCommissionIds) ? doc.allowedCommissionIds : [];
      if (doc.commissionId && (doc.commissionId === me.commissionId || me.coordinatorCommissionIds.includes(doc.commissionId))) {
        return true;
      }
      return allowed.some((cid) => cid === me.commissionId || me.coordinatorCommissionIds.includes(cid));
    }
    return false;
  }

  app.post('/api/documents', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const {
        title,
        description,
        folder,
        category,
        tags,
        version,
        fileUrl,
        storagePath,
        fileName,
        mimeType,
        fileSize,
        visibility,
        accessScope,
        allowedCommissionIds,
        linkedEntityType,
        linkedEntityId,
        retentionDays,
        checksum,
        commissionId,
      } = req.body || {};
      const cleanCommId = typeof commissionId === 'string' ? commissionId.trim().slice(0, 80) : '';

      if (!userHasPermission(me, 'documentos.subir', cleanCommId || undefined)) {
        sendPermissionDenied(res, 'documentos.subir', cleanCommId || undefined);
        return;
      }

      if (!title || !fileUrl || !isSafeUrl(fileUrl) || !fileName) {
        res.status(400).json({ error: 'Datos de documento inválidos.' });
        return;
      }

      const canApprove = userHasPermission(me, 'documentos.aprobar');
      const requestedPublic = visibility === 'publico' || accessScope === 'publico';
      const finalPublic = Boolean(me.active) && requestedPublic;
      const resolvedScope: DocumentAccessScope = finalPublic
        ? 'publico'
        : VALID_DOC_SCOPES.has(accessScope) && accessScope !== 'publico'
        ? accessScope
        : 'todos_consejeros';
      const cleanTags = sanitizeDocTags(tags);
      const cleanAllowedComms = Array.isArray(allowedCommissionIds)
        ? allowedCommissionIds.map((c: unknown) => String(c || '').trim().slice(0, 80)).filter(Boolean).slice(0, 10)
        : cleanCommId
        ? [cleanCommId]
        : [];
      const cleanLinkedType: DocumentLinkedEntityType = VALID_LINKED_TYPES.has(linkedEntityType)
        ? linkedEntityType
        : '';
      const cleanLinkedId =
        typeof linkedEntityId === 'string' ? linkedEntityId.trim().slice(0, 80) : '';
      const cleanDesc = typeof description === 'string' ? description.trim().slice(0, 1200) : '';
      const cleanTitle = String(title).trim().slice(0, 180);
      const cleanFolder = String(folder || 'General').trim().slice(0, 80);
      const cleanCat = String(category || 'Acta').trim().slice(0, 60);
      const cleanFileName = String(fileName).slice(0, 200);

      const id = newId('doc');
      await db.insert(documents).values({
        id,
        title: cleanTitle,
        description: cleanDesc,
        folder: cleanFolder,
        category: cleanCat,
        tags: cleanTags,
        version: String(version || 'v1.0').trim().slice(0, 24),
        versionHistory: [],
        fileUrl: String(fileUrl),
        storagePath: String(storagePath || '').slice(0, 512),
        fileName: cleanFileName,
        mimeType: String(mimeType || 'application/octet-stream').slice(0, 120),
        fileSize: Number(fileSize || 0),
        visibility: finalPublic ? 'publico' : 'privado',
        status: 'activo',
        deletedAt: '',
        deletedByUid: '',
        retentionDays: Number.isFinite(Number(retentionDays))
          ? Math.max(7, Math.min(365, Math.round(Number(retentionDays))))
          : 30,
        accessScope: resolvedScope,
        allowedCommissionIds: cleanAllowedComms,
        linkedEntityType: cleanLinkedType,
        linkedEntityId: cleanLinkedId,
        checksum: typeof checksum === 'string' ? checksum.trim().slice(0, 128) : '',
        searchText: buildDocSearchText([cleanTitle, cleanDesc, cleanFolder, cleanCat, cleanFileName, ...cleanTags]),
        downloadCount: 0,
        viewCount: 0,
        commissionId: cleanCommId,
        uploadedByUid: me.uid,
        uploadedByName: me.fullName,
        approvedByPresidente: canApprove && me.roleLabel === 'Presidente',
      });
      await logServerAudit(
        me,
        finalPublic ? 'Subió y publicó documento en Transparencia' : 'Subió documento',
        'Documentos',
        cleanTitle
      );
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
      const nextHistory = [previousEntry, ...(doc.versionHistory || [])].slice(0, 25);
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

  app.post('/api/documents/:id/restore-version', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const id = String(req.params.id);
      const versionIndex = Number(req.body?.versionIndex);
      const [doc] = await db.select().from(documents).where(eq(documents.id, id)).limit(1);
      if (!doc) {
        res.status(404).json({ error: 'Documento no encontrado.' });
        return;
      }
      if (!userHasPermission(me, 'documentos.editar') && doc.uploadedByUid !== me.uid) {
        sendPermissionDenied(res, 'documentos.editar', doc.commissionId || undefined);
        return;
      }
      const hist = Array.isArray(doc.versionHistory) ? doc.versionHistory : [];
      if (!Number.isInteger(versionIndex) || versionIndex < 0 || versionIndex >= hist.length) {
        res.status(400).json({ error: 'Versión histórica inválida.' });
        return;
      }
      const target = hist[versionIndex];
      const archivedCurrent = {
        version: doc.version,
        fileUrl: doc.fileUrl,
        storagePath: doc.storagePath,
        fileName: doc.fileName,
        mimeType: doc.mimeType,
        fileSize: doc.fileSize,
        uploadedByUid: doc.uploadedByUid,
        uploadedByName: doc.uploadedByName,
        uploadedAt: doc.updatedAt?.toISOString() || new Date().toISOString(),
        notes: `Archivada al restaurar ${target.version}`,
      };
      const nextHistory = [
        archivedCurrent,
        ...hist.filter((_, idx) => idx !== versionIndex),
      ].slice(0, 25);

      await db
        .update(documents)
        .set({
          version: `${target.version} (rest.)`.slice(0, 24),
          versionHistory: nextHistory,
          fileUrl: target.fileUrl,
          storagePath: target.storagePath || '',
          fileName: target.fileName,
          mimeType: target.mimeType,
          fileSize: Number(target.fileSize || 0),
          updatedAt: new Date(),
        })
        .where(eq(documents.id, id));

      await db.insert(documentAccessLogs).values({
        id: newId('dlog'),
        documentId: id,
        actorUid: me.uid,
        actorName: me.fullName,
        action: 'restauracion',
      });
      await logServerAudit(me, `Restauró versión ${target.version}`, 'Documentos', doc.title);
      res.json({ ok: true });
    } catch (error) {
      console.error('Document restore version failed:', error);
      res.status(500).json({ error: 'No fue posible restaurar la versión.' });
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
      const requestsVisibilityChange =
        (typeof body.visibility === 'string' && body.visibility !== doc.visibility) ||
        (typeof body.accessScope === 'string' && body.accessScope !== doc.accessScope);

      if (requestsApproval && !userHasPermission(me, 'documentos.aprobar')) {
        sendPermissionDenied(
          res,
          'documentos.aprobar',
          doc.commissionId || undefined,
          'Solo Presidencia puede otorgar o retirar el sello de aprobación institucional.'
        );
        return;
      }

      const canToggleVisibility = Boolean(me.active);
      const canEditMetadata =
        userHasPermission(me, 'documentos.editar') || doc.uploadedByUid === me.uid;
      if (!canEditMetadata && !requestsApproval && !(requestsVisibilityChange && canToggleVisibility)) {
        sendPermissionDenied(res, 'documentos.editar', doc.commissionId || undefined);
        return;
      }

      const patch: Record<string, unknown> = { updatedAt: new Date() };
      if (typeof body.approvedByPresidente === 'boolean') {
        patch.approvedByPresidente = body.approvedByPresidente;
      }
      if (body.visibility === 'publico' || body.visibility === 'privado') {
        patch.visibility = body.visibility;
        if (body.visibility === 'publico' && !body.accessScope) {
          patch.accessScope = 'publico';
        }
        if (body.visibility === 'privado' && doc.accessScope === 'publico' && !body.accessScope) {
          patch.accessScope = 'todos_consejeros';
        }
      }
      if (VALID_DOC_SCOPES.has(body.accessScope)) {
        patch.accessScope = body.accessScope;
        if (body.accessScope === 'publico') {
          patch.visibility = 'publico';
        } else if (doc.visibility === 'publico' && !body.visibility) {
          patch.visibility = 'privado';
        }
      }
      if (Array.isArray(body.allowedCommissionIds)) {
        patch.allowedCommissionIds = body.allowedCommissionIds
          .map((c: unknown) => String(c || '').trim().slice(0, 80))
          .filter(Boolean)
          .slice(0, 10);
      }
      if (VALID_DOC_STATUSES.has(body.status)) {
        patch.status = body.status;
        if (body.status === 'papelera') {
          patch.deletedAt = new Date().toISOString();
          patch.deletedByUid = me.uid;
        } else {
          patch.deletedAt = '';
          patch.deletedByUid = '';
        }
      }
      if (typeof body.title === 'string' && body.title.trim()) {
        patch.title = body.title.trim().slice(0, 180);
      }
      if (typeof body.description === 'string') {
        patch.description = body.description.trim().slice(0, 1200);
      }
      if (typeof body.folder === 'string' && body.folder.trim()) {
        patch.folder = body.folder.trim().slice(0, 80);
      }
      if (typeof body.category === 'string' && body.category.trim()) {
        patch.category = body.category.trim().slice(0, 60);
      }
      if (Array.isArray(body.tags)) {
        patch.tags = sanitizeDocTags(body.tags);
      }
      if (typeof body.version === 'string' && body.version.trim()) {
        patch.version = body.version.trim().slice(0, 24);
      }
      if (typeof body.commissionId === 'string') {
        patch.commissionId = body.commissionId.trim().slice(0, 80);
      }
      if (VALID_LINKED_TYPES.has(body.linkedEntityType)) {
        patch.linkedEntityType = body.linkedEntityType;
      }
      if (typeof body.linkedEntityId === 'string') {
        patch.linkedEntityId = body.linkedEntityId.trim().slice(0, 80);
      }
      patch.searchText = buildDocSearchText([
        String(patch.title || doc.title),
        String(patch.description ?? doc.description),
        String(patch.folder || doc.folder),
        String(patch.category || doc.category),
        doc.fileName,
        ...(Array.isArray(patch.tags) ? (patch.tags as string[]) : doc.tags || []),
      ]);

      await db.update(documents).set(patch).where(eq(documents.id, id));
      if (requestsApproval || requestsVisibilityChange || body.status) {
        const nextVis = patch.visibility as string | undefined;
        await logServerAudit(
          me,
          body.status === 'papelera'
            ? 'Envió documento a papelera'
            : body.status === 'activo' && doc.status === 'papelera'
            ? 'Restauró documento de papelera'
            : requestsVisibilityChange && nextVis === 'publico'
            ? 'Publicó documento en Transparencia'
            : requestsVisibilityChange && nextVis === 'privado'
            ? 'Retiró documento de Transparencia'
            : `Actualizó documento (${String(body.status || nextVis || doc.visibility)})`,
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

  app.delete('/api/documents/:id', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const id = String(req.params.id);
      const permanent = req.query.permanent === '1' || req.query.permanent === 'true';
      const [doc] = await db.select().from(documents).where(eq(documents.id, id)).limit(1);
      if (!doc) {
        res.json({ ok: true });
        return;
      }

      const canDelete =
        userHasPermission(me, 'documentos.eliminar') ||
        (!permanent && doc.uploadedByUid === me.uid);
      if (!canDelete) {
        sendPermissionDenied(res, 'documentos.eliminar', doc.commissionId || undefined);
        return;
      }

      if (!permanent && doc.status !== 'papelera') {
        await db
          .update(documents)
          .set({
            status: 'papelera',
            deletedAt: new Date().toISOString(),
            deletedByUid: me.uid,
            visibility: 'privado',
            updatedAt: new Date(),
          })
          .where(eq(documents.id, id));
        await logServerAudit(me, 'Movió documento a papelera', 'Documentos', doc.title);
        res.json({ ok: true, trashed: true });
        return;
      }

      if (!userHasPermission(me, 'documentos.eliminar')) {
        sendPermissionDenied(res, 'documentos.eliminar', doc.commissionId || undefined);
        return;
      }

      await db.delete(documentShares).where(eq(documentShares.documentId, id));
      await db.delete(documentAccessLogs).where(eq(documentAccessLogs.documentId, id));
      await db.delete(documents).where(eq(documents.id, id));

      // Limpiar binario huérfano solo si no está referenciado por otros documentos
      const mediaIdsToCheck = [
        doc.storagePath,
        ...(Array.isArray(doc.versionHistory) ? doc.versionHistory.map((v) => v.storagePath || '') : []),
      ]
        .filter((sp) => sp && sp.startsWith('db-media/'))
        .map((sp) => sp.replace(/^db-media\//, ''));

      for (const mId of mediaIdsToCheck) {
        const [stillUsed] = await db
          .select({ id: documents.id })
          .from(documents)
          .where(eq(documents.storagePath, `db-media/${mId}`))
          .limit(1);
        if (!stillUsed) {
          await db.delete(mediaFiles).where(eq(mediaFiles.id, mId)).catch(() => undefined);
        }
      }

      await logServerAudit(me, 'Eliminó documento definitivamente', 'Documentos', doc.title);
      res.json({ ok: true, deletedPermanently: true });
    } catch (error) {
      console.error('Document delete failed:', error);
      res.status(500).json({ error: 'No fue posible eliminar el documento.' });
    }
  });

  // ── Enlaces temporales y auditoría de acceso documental ────────────
  app.post('/api/documents/:id/share', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const docId = String(req.params.id);
      const [doc] = await db.select().from(documents).where(eq(documents.id, docId)).limit(1);
      if (!doc || doc.status === 'papelera') {
        res.status(404).json({ error: 'Documento no disponible para compartir.' });
        return;
      }
      if (!canAccessDocumentRow(doc, me)) {
        res.status(403).json({ error: 'No tienes acceso a este documento.' });
        return;
      }
      if (
        !userHasPermission(me, 'documentos.editar') &&
        !userHasPermission(me, 'documentos.aprobar') &&
        doc.uploadedByUid !== me.uid
      ) {
        sendPermissionDenied(res, 'documentos.editar');
        return;
      }

      const days = Math.max(1, Math.min(90, Number(req.body?.expiresInDays || 7)));
      const maxViews = Math.max(0, Math.min(500, Number(req.body?.maxViews || 0)));
      const allowDownload = req.body?.allowDownload !== false;
      const token = crypto.randomBytes(18).toString('base64url');
      const id = newId('dshr');
      const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();

      const [share] = await db
        .insert(documentShares)
        .values({
          id,
          documentId: docId,
          token,
          expiresAt,
          allowDownload,
          maxViews,
          viewCount: 0,
          createdByUid: me.uid,
          createdByName: me.fullName,
          revokedAt: '',
        })
        .returning();

      await logServerAudit(me, 'Creó enlace temporal de documento', 'Documentos', doc.title);
      res.json({ ok: true, share });
    } catch (error) {
      console.error('Document share create failed:', error);
      res.status(500).json({ error: 'No fue posible crear el enlace compartido.' });
    }
  });

  app.delete('/api/document-shares/:shareId', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const shareId = String(req.params.shareId);
      const [share] = await db
        .select()
        .from(documentShares)
        .where(eq(documentShares.id, shareId))
        .limit(1);
      if (!share) {
        res.json({ ok: true });
        return;
      }
      if (share.createdByUid !== me.uid && !isLeadershipTier(me.accessTier) && !userHasPermission(me, 'documentos.editar')) {
        sendPermissionDenied(res, 'documentos.editar');
        return;
      }
      await db
        .update(documentShares)
        .set({ revokedAt: new Date().toISOString() })
        .where(eq(documentShares.id, shareId));
      await logServerAudit(me, 'Revocó enlace compartido de documento', 'Documentos', share.documentId);
      res.json({ ok: true });
    } catch (error) {
      console.error('Document share revoke failed:', error);
      res.status(500).json({ error: 'No fue posible revocar el enlace.' });
    }
  });

  app.get('/api/public/doc-share/:token', async (req, res) => {
    try {
      const token = String(req.params.token || '').trim();
      const [share] = await db
        .select()
        .from(documentShares)
        .where(eq(documentShares.token, token))
        .limit(1);
      if (!share || share.revokedAt) {
        res.status(404).json({ error: 'Enlace inválido o revocado.' });
        return;
      }
      if (share.expiresAt && Date.parse(share.expiresAt) < Date.now()) {
        res.status(410).json({ error: 'Este enlace temporal ha expirado.' });
        return;
      }
      if (share.maxViews > 0 && share.viewCount >= share.maxViews) {
        res.status(410).json({ error: 'Este enlace alcanzó el límite máximo de vistas.' });
        return;
      }
      const [doc] = await db
        .select()
        .from(documents)
        .where(eq(documents.id, share.documentId))
        .limit(1);
      if (!doc || doc.status === 'papelera') {
        res.status(404).json({ error: 'El documento ya no se encuentra disponible.' });
        return;
      }

      await db
        .update(documentShares)
        .set({ viewCount: sql`${documentShares.viewCount} + 1` })
        .where(eq(documentShares.id, share.id));
      await db
        .update(documents)
        .set({ viewCount: sql`${documents.viewCount} + 1` })
        .where(eq(documents.id, doc.id));
      await db.insert(documentAccessLogs).values({
        id: newId('dlog'),
        documentId: doc.id,
        actorUid: '',
        actorName: 'Acceso por enlace externo',
        action: 'enlace_publico',
        shareToken: token.slice(0, 12),
      });

      res.json({
        ok: true,
        allowDownload: share.allowDownload,
        expiresAt: share.expiresAt,
        document: {
          id: doc.id,
          title: doc.title,
          description: doc.description,
          category: doc.category,
          version: doc.version,
          fileName: doc.fileName,
          mimeType: doc.mimeType,
          fileSize: doc.fileSize,
          fileUrl: `/api/public/doc-share/${encodeURIComponent(token)}/file`,
        },
      });
    } catch (error) {
      console.error('Public share lookup failed:', error);
      res.status(500).json({ error: 'No fue posible consultar el enlace.' });
    }
  });

  app.get('/api/public/doc-share/:token/file', async (req, res) => {
    try {
      const token = String(req.params.token || '').trim();
      const [share] = await db
        .select()
        .from(documentShares)
        .where(eq(documentShares.token, token))
        .limit(1);
      if (!share || share.revokedAt || !share.allowDownload) {
        res.status(403).send('Descarga no autorizada.');
        return;
      }
      if (share.expiresAt && Date.parse(share.expiresAt) < Date.now()) {
        res.status(410).send('Enlace expirado.');
        return;
      }
      const [doc] = await db
        .select()
        .from(documents)
        .where(eq(documents.id, share.documentId))
        .limit(1);
      if (!doc || doc.status === 'papelera') {
        res.status(404).send('Documento no encontrado.');
        return;
      }
      const mediaId = (doc.storagePath || doc.fileUrl || '').replace(/^.*\/api\/media\//, '').replace(/^db-media\//, '');
      const [file] = await db.select().from(mediaFiles).where(eq(mediaFiles.id, mediaId)).limit(1);
      if (!file) {
        res.status(404).send('Archivo binario no disponible.');
        return;
      }
      await db
        .update(documents)
        .set({ downloadCount: sql`${documents.downloadCount} + 1` })
        .where(eq(documents.id, doc.id));
      const buf = Buffer.from(file.contentBase64, 'base64');
      res.setHeader('Content-Type', file.mimeType || 'application/octet-stream');
      res.setHeader('Content-Length', String(buf.length));
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${(file.fileName || doc.fileName || 'documento').replace(/["\r\n]/g, '')}"`
      );
      res.send(buf);
    } catch (error) {
      console.error('Public share file failed:', error);
      res.status(500).send('Error al descargar el archivo.');
    }
  });

  app.post('/api/documents/:id/access-log', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const id = String(req.params.id);
      const action = req.body?.action === 'descarga' ? 'descarga' : 'vista';
      await db.insert(documentAccessLogs).values({
        id: newId('dlog'),
        documentId: id,
        actorUid: me.uid,
        actorName: me.fullName,
        action,
      });
      if (action === 'descarga') {
        await db
          .update(documents)
          .set({ downloadCount: sql`${documents.downloadCount} + 1` })
          .where(eq(documents.id, id));
      } else {
        await db
          .update(documents)
          .set({ viewCount: sql`${documents.viewCount} + 1` })
          .where(eq(documents.id, id));
      }
      res.json({ ok: true });
    } catch (error) {
      console.error('Document access log failed:', error);
      res.status(500).json({ error: 'No fue posible registrar acceso.' });
    }
  });

  app.get('/api/documents/:id/logs', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const id = String(req.params.id);
      const [doc] = await db.select().from(documents).where(eq(documents.id, id)).limit(1);
      if (!doc || !canAccessDocumentRow(doc, me)) {
        res.status(403).json({ error: 'No autorizado.' });
        return;
      }
      const logs = await db
        .select()
        .from(documentAccessLogs)
        .where(eq(documentAccessLogs.documentId, id))
        .orderBy(desc(documentAccessLogs.createdAt))
        .limit(80);
      res.json({ logs });
    } catch (error) {
      console.error('Document logs fetch failed:', error);
      res.status(500).json({ error: 'No fue posible consultar la trazabilidad.' });
    }
  });

  // ── Planillas y Matrices Persistentes ──────────────────────────────
  function sanitizeSpreadsheetColumns(raw: unknown): SpreadsheetColumn[] {
    if (!Array.isArray(raw)) return [];
    const validTypes = new Set(['text', 'number', 'currency', 'percent', 'date', 'select', 'formula']);
    return raw
      .filter((c) => c && typeof c === 'object')
      .map((c, idx) => {
        const col = c as SpreadsheetColumn;
        const type = validTypes.has(col.type) ? col.type : 'text';
        const key = String(col.key || `col_${idx + 1}`).replace(/[^a-zA-Z0-9_]/g, '_').slice(0, 48) || `col_${idx + 1}`;
        return {
          key,
          label: String(col.label || `Columna ${idx + 1}`).trim().slice(0, 80),
          type,
          width: typeof col.width === 'number' ? Math.max(80, Math.min(480, col.width)) : undefined,
          options:
            type === 'select' && Array.isArray(col.options)
              ? col.options.map((o) => String(o).trim()).filter(Boolean).slice(0, 20)
              : undefined,
          formula:
            type === 'formula' && typeof col.formula === 'string'
              ? col.formula.slice(0, 200)
              : undefined,
        };
      })
      .slice(0, 40);
  }

  function sanitizeSpreadsheetRows(raw: unknown): Array<Record<string, string | number>> {
    if (!Array.isArray(raw)) return [];
    return raw
      .filter((r) => r && typeof r === 'object')
      .slice(0, 1000)
      .map((r) => {
        const clean: Record<string, string | number> = {};
        for (const [k, v] of Object.entries(r as Record<string, unknown>)) {
          const cleanKey = String(k).slice(0, 48);
          if (typeof v === 'number' && Number.isFinite(v)) {
            clean[cleanKey] = v;
          } else {
            clean[cleanKey] = String(v ?? '').slice(0, 1000);
          }
        }
        return clean;
      });
  }

  app.post('/api/spreadsheets', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      if (!userHasPermission(me, 'planillas.ver') && !userHasPermission(me, 'planillas.importar')) {
        sendPermissionDenied(res, 'planillas.ver');
        return;
      }
      const body = req.body || {};
      const title = typeof body.title === 'string' ? body.title.trim().slice(0, 180) : '';
      if (!title) {
        res.status(400).json({ error: 'Asigna un título a la planilla.' });
        return;
      }
      const cols = sanitizeSpreadsheetColumns(body.columnsJson);
      const rows = sanitizeSpreadsheetRows(body.rowsJson);
      const id = newId('sheet');

      const [inserted] = await db
        .insert(spreadsheets)
        .values({
          id,
          title,
          description: typeof body.description === 'string' ? body.description.trim().slice(0, 600) : '',
          category: typeof body.category === 'string' ? body.category.trim().slice(0, 64) : 'General',
          sourceType: typeof body.sourceType === 'string' ? body.sourceType.trim().slice(0, 40) : 'manual',
          commissionId: typeof body.commissionId === 'string' ? body.commissionId.trim().slice(0, 80) : '',
          columnsJson: cols,
          rowsJson: rows,
          locked: false,
          lockedByUid: '',
          lockedByName: '',
          lockedAt: '',
          version: 1,
          versionHistory: [],
          createdByUid: me.uid,
          createdByName: me.fullName,
          updatedByUid: me.uid,
        })
        .returning();

      await logServerAudit(me, 'Creó planilla institucional', 'Planillas', title);
      res.json({ ok: true, id, spreadsheet: inserted });
    } catch (error) {
      console.error('Spreadsheet create failed:', error);
      res.status(500).json({ error: 'No fue posible crear la planilla.' });
    }
  });

  app.patch('/api/spreadsheets/:id', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const id = String(req.params.id);
      const [sheet] = await db.select().from(spreadsheets).where(eq(spreadsheets.id, id)).limit(1);
      if (!sheet) {
        res.status(404).json({ error: 'Planilla no encontrada.' });
        return;
      }
      if (
        !userHasPermission(me, 'planillas.importar') &&
        !userHasPermission(me, 'planillas.ver')
      ) {
        sendPermissionDenied(res, 'planillas.ver');
        return;
      }
      if (sheet.locked && sheet.lockedByUid && sheet.lockedByUid !== me.uid && !isLeadershipTier(me.accessTier)) {
        res.status(423).json({
          error: `Planilla bloqueada en edición por ${sheet.lockedByName || 'otro consejero'}.`,
        });
        return;
      }

      const body = req.body || {};
      const patch: Record<string, unknown> = {
        updatedByUid: me.uid,
        updatedAt: new Date(),
      };
      if (typeof body.title === 'string' && body.title.trim()) {
        patch.title = body.title.trim().slice(0, 180);
      }
      if (typeof body.description === 'string') {
        patch.description = body.description.trim().slice(0, 600);
      }
      if (typeof body.category === 'string' && body.category.trim()) {
        patch.category = body.category.trim().slice(0, 64);
      }
      if (typeof body.commissionId === 'string') {
        patch.commissionId = body.commissionId.trim().slice(0, 80);
      }
      const nextCols = body.columnsJson ? sanitizeSpreadsheetColumns(body.columnsJson) : sheet.columnsJson;
      const nextRows = body.rowsJson ? sanitizeSpreadsheetRows(body.rowsJson) : sheet.rowsJson;
      if (body.columnsJson) patch.columnsJson = nextCols;
      if (body.rowsJson) patch.rowsJson = nextRows;

      if (body.saveVersion) {
        const snap: SpreadsheetVersionEntry = {
          version: sheet.version || 1,
          savedAt: sheet.updatedAt?.toISOString() || new Date().toISOString(),
          savedByUid: me.uid,
          savedByName: me.fullName,
          note: typeof body.versionNote === 'string' ? body.versionNote.trim().slice(0, 200) : undefined,
          columns: sheet.columnsJson || [],
          rows: sheet.rowsJson || [],
        };
        patch.version = (sheet.version || 1) + 1;
        patch.versionHistory = [snap, ...(sheet.versionHistory || [])].slice(0, 15);
      }

      const [updated] = await db
        .update(spreadsheets)
        .set(patch)
        .where(eq(spreadsheets.id, id))
        .returning();

      res.json({ ok: true, spreadsheet: updated });
    } catch (error) {
      console.error('Spreadsheet update failed:', error);
      res.status(500).json({ error: 'No fue posible guardar la planilla.' });
    }
  });

  app.post('/api/spreadsheets/:id/lock', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const id = String(req.params.id);
      const [sheet] = await db.select().from(spreadsheets).where(eq(spreadsheets.id, id)).limit(1);
      if (!sheet) {
        res.status(404).json({ error: 'Planilla no encontrada.' });
        return;
      }
      if (sheet.locked && sheet.lockedByUid && sheet.lockedByUid !== me.uid && !isLeadershipTier(me.accessTier)) {
        res.status(423).json({ error: `Bloqueada por ${sheet.lockedByName}.` });
        return;
      }
      const [updated] = await db
        .update(spreadsheets)
        .set({
          locked: true,
          lockedByUid: me.uid,
          lockedByName: me.fullName,
          lockedAt: new Date().toISOString(),
        })
        .where(eq(spreadsheets.id, id))
        .returning();
      res.json({ ok: true, spreadsheet: updated });
    } catch (error) {
      console.error('Spreadsheet lock failed:', error);
      res.status(500).json({ error: 'No fue posible bloquear la planilla.' });
    }
  });

  app.post('/api/spreadsheets/:id/unlock', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const id = String(req.params.id);
      const [sheet] = await db.select().from(spreadsheets).where(eq(spreadsheets.id, id)).limit(1);
      if (!sheet) {
        res.status(404).json({ error: 'Planilla no encontrada.' });
        return;
      }
      if (sheet.locked && sheet.lockedByUid && sheet.lockedByUid !== me.uid && !isLeadershipTier(me.accessTier)) {
        res.status(403).json({ error: 'Solo quien bloqueó la planilla o Mesa Directiva puede liberarla.' });
        return;
      }
      const [updated] = await db
        .update(spreadsheets)
        .set({ locked: false, lockedByUid: '', lockedByName: '', lockedAt: '' })
        .where(eq(spreadsheets.id, id))
        .returning();
      res.json({ ok: true, spreadsheet: updated });
    } catch (error) {
      console.error('Spreadsheet unlock failed:', error);
      res.status(500).json({ error: 'No fue posible desbloquear la planilla.' });
    }
  });

  app.post('/api/spreadsheets/:id/restore', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const id = String(req.params.id);
      const versionIndex = Number(req.body?.versionIndex);
      const [sheet] = await db.select().from(spreadsheets).where(eq(spreadsheets.id, id)).limit(1);
      if (!sheet) {
        res.status(404).json({ error: 'Planilla no encontrada.' });
        return;
      }
      const hist = Array.isArray(sheet.versionHistory) ? sheet.versionHistory : [];
      if (!Number.isInteger(versionIndex) || versionIndex < 0 || versionIndex >= hist.length) {
        res.status(400).json({ error: 'Versión inválida.' });
        return;
      }
      const target = hist[versionIndex];
      const currentSnap: SpreadsheetVersionEntry = {
        version: sheet.version || 1,
        savedAt: sheet.updatedAt?.toISOString() || new Date().toISOString(),
        savedByUid: me.uid,
        savedByName: me.fullName,
        note: `Respaldo previo a restaurar v${target.version}`,
        columns: sheet.columnsJson || [],
        rows: sheet.rowsJson || [],
      };
      const [updated] = await db
        .update(spreadsheets)
        .set({
          columnsJson: target.columns,
          rowsJson: target.rows,
          version: (sheet.version || 1) + 1,
          versionHistory: [currentSnap, ...hist].slice(0, 15),
          updatedByUid: me.uid,
          updatedAt: new Date(),
        })
        .where(eq(spreadsheets.id, id))
        .returning();
      await logServerAudit(me, `Restauró planilla v${target.version}`, 'Planillas', sheet.title);
      res.json({ ok: true, spreadsheet: updated });
    } catch (error) {
      console.error('Spreadsheet restore failed:', error);
      res.status(500).json({ error: 'No fue posible restaurar la versión.' });
    }
  });

  app.delete('/api/spreadsheets/:id', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const id = String(req.params.id);
      const [sheet] = await db.select().from(spreadsheets).where(eq(spreadsheets.id, id)).limit(1);
      if (!sheet) {
        res.json({ ok: true });
        return;
      }
      if (sheet.createdByUid !== me.uid && !isLeadershipTier(me.accessTier) && !userHasPermission(me, 'planillas.importar')) {
        sendPermissionDenied(res, 'planillas.importar');
        return;
      }
      await db.delete(spreadsheets).where(eq(spreadsheets.id, id));
      await logServerAudit(me, 'Eliminó planilla institucional', 'Planillas', sheet.title);
      res.json({ ok: true });
    } catch (error) {
      console.error('Spreadsheet delete failed:', error);
      res.status(500).json({ error: 'No fue posible eliminar la planilla.' });
    }
  });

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
      const { action, module, targetTitle, severity, diffJson } = req.body || {};
      const cleanAction = String(action || '').slice(0, 180);
      const cleanModule = String(module || '').slice(0, 80);
      const cleanTarget = String(targetTitle || '').slice(0, 180);
      const safeSeverity: AuditSeverity =
        severity === 'warning' || severity === 'critical' ? severity : 'info';
      const safeDiff: AuditDiffSnapshot | null =
        diffJson && typeof diffJson === 'object' ? (diffJson as AuditDiffSnapshot) : null;

      await logServerAudit(req.authUser!, cleanAction, cleanModule, cleanTarget, {
        severity: safeSeverity,
        diff: safeDiff || undefined,
      });
      res.json({ ok: true });
    } catch (error) {
      console.error('Audit log insert failed:', error);
      res.status(500).json({ error: 'No fue posible registrar auditoría.' });
    }
  });

  app.get(
    '/api/audit/verify',
    requireAuth,
    requirePermission('auditoria.ver'),
    async (_req: AuthedRequest, res) => {
      try {
        const rows = await db.select().from(auditLogs).orderBy(auditLogs.createdAt);
        let chainedCount = 0;
        let legacyCount = 0;
        const brokenIds: string[] = [];
        let lastChainedHash: string | null = null;

        for (const row of rows) {
          if (!row.entryHash) {
            legacyCount += 1;
            continue;
          }
          chainedCount += 1;
          const expectedPrev = lastChainedHash || row.prevHash || 'GENESIS';
          if (lastChainedHash && row.prevHash !== expectedPrev) {
            brokenIds.push(row.id);
          } else {
            const recomputed = computeAuditEntryHash({
              prevHash: row.prevHash || 'GENESIS',
              id: row.id,
              actorUid: row.actorUid,
              actorName: row.actorName,
              actorRoleLabel: row.actorRoleLabel,
              action: row.action,
              module: row.module,
              targetTitle: row.targetTitle,
              severity: (row.severity as AuditSeverity) || 'info',
              diffJson: (row.diffJson as AuditDiffSnapshot | null) || null,
            });
            if (recomputed !== row.entryHash) {
              brokenIds.push(row.id);
            }
          }
          lastChainedHash = row.entryHash;
        }

        res.json({
          ok: true,
          totalLogs: rows.length,
          chainedCount,
          legacyCount,
          validChain: brokenIds.length === 0,
          brokenIds,
          latestHash: lastChainedHash || null,
          checkedAt: new Date().toISOString(),
        });
      } catch (error) {
        console.error('Audit verify failed:', error);
        res.status(500).json({ error: 'No fue posible verificar la cadena de auditoría.' });
      }
    }
  );
}
