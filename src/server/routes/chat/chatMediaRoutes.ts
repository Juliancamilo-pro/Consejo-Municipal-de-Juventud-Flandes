import express from 'express';
import { and, eq, inArray, sql } from 'drizzle-orm';
import { db } from '../../../db/index.ts';
import {
  chatMediaAccess,
  chatMembers,
  chatMessages,
  mediaFiles,
} from '../../../db/schema.ts';
import {
  type AuthedRequest,
  newId,
  requireAuth,
  requirePermission,
} from '../../helpers.ts';
import { verifyViewOnceToken } from '../../security.ts';
import {
  ALLOWED_CHAT_MIMES,
  DANGEROUS_EXTS,
  classifyAttachmentKind,
  inspectMediaMagic,
  resolveMimeByExt,
} from '../../services/chatMediaValidation.ts';
import { getMemberOrNull } from './chatHelpers.ts';

export function registerChatMediaRoutes(app: express.Express) {
  app.post(
    '/api/chat/media/upload',
    requireAuth,
    requirePermission('chat.usar'),
    express.raw({ type: 'application/octet-stream', limit: '52mb' }),
    async (req: AuthedRequest, res) => {
      try {
        const me = req.authUser!;
        let roomId = String(req.headers['x-chat-room-id'] || '').trim();
        let rawName = String(req.headers['x-file-name'] || '');
        try {
          rawName = decodeURIComponent(rawName);
        } catch {
          // keep raw
        }
        let rawMime = String(req.headers['x-mime-type'] || '');
        let requestedKind = String(req.headers['x-attachment-kind'] || '');
        let durationSec = Number(req.headers['x-duration-sec']);
        let width = Number(req.headers['x-width']);
        let height = Number(req.headers['x-height']);
        let buffer: Buffer | null = null;

        if (Buffer.isBuffer(req.body)) {
          buffer = req.body;
        } else if (req.body && typeof req.body === 'object' && typeof req.body.base64Data === 'string') {
          roomId = String(req.body.roomId || roomId).trim();
          rawName = String(req.body.fileName || rawName);
          rawMime = String(req.body.mimeType || rawMime);
          requestedKind = String(req.body.kind || requestedKind);
          durationSec = Number(req.body.durationSec);
          width = Number(req.body.width);
          height = Number(req.body.height);
          buffer = Buffer.from(req.body.base64Data, 'base64');
        }

        if (!roomId || !buffer || buffer.length === 0) {
          res.status(400).json({ error: 'Solicitud de carga inválida o archivo vacío.' });
          return;
        }

        const member = await getMemberOrNull(roomId, me.uid);
        if (!member) {
          res.status(403).json({ error: 'No perteneces a esta conversación para adjuntar archivos.' });
          return;
        }

        const safeFileName = (rawName || 'archivo').replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 180) || 'archivo';
        const dotIdx = safeFileName.lastIndexOf('.');
        const ext = dotIdx >= 0 ? safeFileName.slice(dotIdx).toLowerCase() : '';
        if (DANGEROUS_EXTS.has(ext)) {
          res.status(400).json({ error: `Extensión bloqueada por seguridad institucional (${ext}).` });
          return;
        }

        const resolvedMime = resolveMimeByExt(rawMime, safeFileName);
        if (!ALLOWED_CHAT_MIMES.has(resolvedMime)) {
          res.status(400).json({
            error: `Tipo de archivo no admitido en el chat (${resolvedMime || 'desconocido'}).`,
          });
          return;
        }

        const maxBytes = resolvedMime.startsWith('image/')
          ? 10 * 1024 * 1024
          : resolvedMime.startsWith('audio/')
          ? 15 * 1024 * 1024
          : resolvedMime.startsWith('video/')
          ? 50 * 1024 * 1024
          : 20 * 1024 * 1024;

        if (buffer.length > maxBytes) {
          res.status(400).json({
            error: `El archivo supera el límite máximo permitido (${Math.round(maxBytes / (1024 * 1024))} MB).`,
          });
          return;
        }

        const magicCheck = inspectMediaMagic(buffer, resolvedMime);
        if (!magicCheck.ok) {
          res.status(400).json({ error: magicCheck.reason || 'Archivo rechazado por validación.' });
          return;
        }

        const id = newId('cmedia');
        const kind = classifyAttachmentKind(resolvedMime, safeFileName, requestedKind);

        await db.insert(mediaFiles).values({
          id,
          fileName: safeFileName,
          mimeType: resolvedMime,
          fileSize: buffer.length,
          contentBase64: buffer.toString('base64'),
          uploadedByUid: me.uid,
        });

        await db.insert(chatMediaAccess).values({
          mediaId: id,
          roomId,
          uploadedByUid: me.uid,
        });

        res.json({
          id,
          mediaId: id,
          url: `/api/chat/media/${id}`,
          fileName: safeFileName,
          mimeType: resolvedMime,
          fileSize: buffer.length,
          kind,
          durationSec: Number.isFinite(durationSec) && durationSec > 0 ? Math.round(durationSec) : undefined,
          width: Number.isFinite(width) && width > 0 ? Math.round(width) : undefined,
          height: Number.isFinite(height) && height > 0 ? Math.round(height) : undefined,
        });
      } catch (error) {
        console.error('POST /api/chat/media/upload error:', error);
        res.status(500).json({ error: 'No fue posible subir el archivo al chat.' });
      }
    }
  );

  app.get('/api/chat/media/:id', requireAuth, requirePermission('chat.usar'), async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const mediaId = String(req.params.id || '').trim();
      const [access] = await db
        .select()
        .from(chatMediaAccess)
        .where(eq(chatMediaAccess.mediaId, mediaId))
        .limit(1);

      if (!access) {
        res.status(404).send('Archivo no encontrado');
        return;
      }

      const directMem = await getMemberOrNull(access.roomId, me.uid);
      let authorized = Boolean(directMem);

      if (!authorized) {
        const myRooms = await db
          .select({ roomId: chatMembers.roomId })
          .from(chatMembers)
          .where(eq(chatMembers.uid, me.uid));
        if (myRooms.length > 0) {
          const myRoomIds = myRooms.map((r) => r.roomId);
          const candidateMsgs = await db
            .select({ attachments: chatMessages.attachments })
            .from(chatMessages)
            .where(and(inArray(chatMessages.roomId, myRoomIds), eq(chatMessages.deletedAt, '')));
          authorized = candidateMsgs.some((m) =>
            (m.attachments || []).some((att) => att.mediaId === mediaId)
          );
        }
      }

      if (!authorized) {
        res.status(403).send('No tienes permiso para acceder a este archivo del chat.');
        return;
      }

      const voCandidateMsgs = await db
        .select({
          id: chatMessages.id,
          senderUid: chatMessages.senderUid,
          attachments: chatMessages.attachments,
        })
        .from(chatMessages)
        .where(
          and(
            eq(chatMessages.viewOnce, true),
            eq(chatMessages.deletedAt, ''),
            sql`jsonb_array_length(${chatMessages.attachments}) > 0`
          )
        );
      const matchingVoMsg = voCandidateMsgs.find((m) =>
        (m.attachments || []).some((att) => att.mediaId === mediaId)
      );
      if (matchingVoMsg) {
        if (matchingVoMsg.senderUid !== me.uid) {
          const voToken = String(req.query.voToken || '').trim();
          const verifiedVo = verifyViewOnceToken(voToken);
          if (
            !verifiedVo ||
            verifiedVo.uid !== me.uid ||
            verifiedVo.messageId !== matchingVoMsg.id ||
            !verifiedVo.mediaIds.includes(mediaId)
          ) {
            res.status(403).send('Contenido protegido en modo Ver una vez.');
            return;
          }
        }
      }

      const [file] = await db
        .select()
        .from(mediaFiles)
        .where(eq(mediaFiles.id, mediaId))
        .limit(1);
      if (!file) {
        res.status(404).send('Archivo no encontrado');
        return;
      }

      const buffer = Buffer.from(file.contentBase64, 'base64');
      const mime = (file.mimeType || 'application/octet-stream').toLowerCase();
      const total = buffer.length;

      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
      res.setHeader('Cache-Control', matchingVoMsg ? 'no-store, private' : 'private, max-age=3600');
      res.setHeader('Accept-Ranges', 'bytes');

      const inlineSafe =
        mime.startsWith('image/') ||
        mime.startsWith('video/') ||
        mime.startsWith('audio/') ||
        mime === 'application/pdf';

      if (!inlineSafe) {
        res.setHeader('Content-Security-Policy', 'sandbox');
        const cleanName = (file.fileName || 'archivo').replace(/["\r\n]/g, '');
        res.setHeader('Content-Disposition', `attachment; filename="${cleanName}"`);
      }

      const rangeHeader = req.headers.range;
      if (rangeHeader && (mime.startsWith('video/') || mime.startsWith('audio/'))) {
        const m = rangeHeader.match(/bytes=(\d+)-(\d*)/);
        if (m) {
          const start = Math.min(Number(m[1]), total - 1);
          const end = m[2] ? Math.min(Number(m[2]), total - 1) : total - 1;
          const chunk = buffer.subarray(start, end + 1);
          res.status(206);
          res.setHeader('Content-Range', `bytes ${start}-${end}/${total}`);
          res.setHeader('Content-Length', String(chunk.length));
          res.setHeader('Content-Type', mime);
          res.send(chunk);
          return;
        }
      }

      res.setHeader('Content-Type', mime);
      res.setHeader('Content-Length', String(total));
      res.send(buffer);
    } catch (error) {
      console.error('GET /api/chat/media/:id error:', error);
      res.status(500).send('Error al leer archivo del chat');
    }
  });
}
