import type express from 'express';
import { and, eq, inArray } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  actas,
  agendaEvents,
  agendaRsvps,
  commissions,
  publicCouncilors,
  sessions,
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
import type { AgendaEventType, AgendaRsvpStatus } from '../../types/cmj.ts';

const VALID_EVENT_TYPES: AgendaEventType[] = ['plenaria', 'comision', 'actividad', 'cierre'];
const VALID_RSVP_STATUSES: AgendaRsvpStatus[] = ['asistire', 'tal_vez', 'no_puedo'];

function parseMinutes(hhmm: string): number | null {
  const m = /^(\d{1,2}):(\d{2})$/.exec((hhmm || '').trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return h * 60 + min;
}

function timesOverlap(aStart: string, aEnd: string, bStart: string, bEnd: string): boolean {
  const s1 = parseMinutes(aStart);
  const s2 = parseMinutes(bStart);
  if (s1 === null || s2 === null) return false;
  const e1 = parseMinutes(aEnd) ?? s1 + 60;
  const e2 = parseMinutes(bEnd) ?? s2 + 60;
  return s1 < e2 && s2 < e1;
}

export function registerAgendaRoutes(app: express.Express) {
  app.get('/api/agenda-events', requireAuth, async (_req: AuthedRequest, res) => {
    try {
      const [events, rsvps] = await Promise.all([
        db.select().from(agendaEvents),
        db.select().from(agendaRsvps),
      ]);
      const sorted = [...events].sort((a, b) => a.dateIso.localeCompare(b.dateIso));
      res.json({ agendaEvents: sorted, agendaRsvps: rsvps });
    } catch (error) {
      console.error('GET /api/agenda-events error:', error);
      res.status(500).json({ error: 'No fue posible consultar la agenda institucional.' });
    }
  });

  app.post('/api/agenda-events', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const body = req.body || {};
      const commissionId = typeof body.commissionId === 'string' ? body.commissionId.trim().slice(0, 64) : '';

      if (!userHasPermission(me, 'agenda.gestionar', commissionId || undefined)) {
        sendPermissionDenied(res, 'agenda.gestionar', commissionId || undefined);
        return;
      }

      const title = String(body.title || '').trim().slice(0, 180);
      const description = String(body.description || '').trim().slice(0, 1200);
      const eventType: AgendaEventType = VALID_EVENT_TYPES.includes(body.eventType)
        ? body.eventType
        : 'actividad';
      const dateIso = String(body.dateIso || '').trim().slice(0, 10);
      const startTime = String(body.startTime || '09:00').trim().slice(0, 10);
      const endTime = String(body.endTime || '11:00').trim().slice(0, 10);
      const location = String(body.location || '').trim().slice(0, 180);
      const reminderMinutes = Number.isFinite(Number(body.reminderMinutes))
        ? Math.max(0, Math.min(10080, Math.round(Number(body.reminderMinutes))))
        : 60;
      const linkedSessionId =
        typeof body.linkedSessionId === 'string' ? body.linkedSessionId.trim().slice(0, 64) : '';
      const linkedActaId =
        typeof body.linkedActaId === 'string' ? body.linkedActaId.trim().slice(0, 64) : '';

      if (title.length < 3 || !/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) {
        res.status(400).json({ error: 'Ingresa un título válido y una fecha en formato AAAA-MM-DD.' });
        return;
      }

      if (linkedSessionId) {
        const [sess] = await db
          .select({ id: sessions.id })
          .from(sessions)
          .where(eq(sessions.id, linkedSessionId))
          .limit(1);
        if (!sess) {
          res.status(404).json({ error: 'La sesión vinculada no existe.' });
          return;
        }
      }
      if (linkedActaId) {
        const [acta] = await db
          .select({ id: actas.id, deletedAt: actas.deletedAt })
          .from(actas)
          .where(eq(actas.id, linkedActaId))
          .limit(1);
        if (!acta || acta.deletedAt) {
          res.status(404).json({ error: 'El acta vinculada no existe.' });
          return;
        }
      }

      // Detección de conflictos de horario en la misma fecha
      const sameDayEvents = await db
        .select()
        .from(agendaEvents)
        .where(eq(agendaEvents.dateIso, dateIso));
      const conflicts = sameDayEvents
        .filter((ev) => timesOverlap(startTime, endTime, ev.startTime, ev.endTime))
        .map((ev) => ({
          id: ev.id,
          title: ev.title,
          startTime: ev.startTime,
          endTime: ev.endTime,
          location: ev.location,
        }));

      let commColor = '#047857';
      if (commissionId) {
        const [comm] = await db
          .select({ accentColor: commissions.accentColor })
          .from(commissions)
          .where(eq(commissions.id, commissionId))
          .limit(1);
        if (comm?.accentColor) commColor = comm.accentColor;
      }

      const id = newId('agv');
      const [created] = await db
        .insert(agendaEvents)
        .values({
          id,
          title,
          description,
          eventType,
          dateIso,
          startTime,
          endTime,
          location,
          commissionId,
          linkedSessionId,
          linkedActaId,
          reminderMinutes,
          colorHex: typeof body.colorHex === 'string' && /^#[0-9a-fA-F]{6}$/.test(body.colorHex.trim())
            ? body.colorHex.trim()
            : commColor,
          createdByUid: me.uid,
          createdByName: me.fullName,
        })
        .returning();

      // Notificar a integrantes de la comisión o a todos si es plenaria/actividad general
      if (body.notifyInvitees !== false) {
        const targets = commissionId
          ? await db
              .select({ uid: users.uid })
              .from(users)
              .where(and(eq(users.active, true), eq(users.commissionId, commissionId)))
          : await db.select({ uid: users.uid }).from(users).where(eq(users.active, true));

        for (const t of targets.filter((u) => u.uid !== me.uid).slice(0, 40)) {
          await createPortalNotification({
            userUid: t.uid,
            type: 'agenda_evento',
            title: `Nuevo evento en agenda: ${title}`,
            message: `${me.fullName} programó "${title}" para el ${dateIso} (${startTime}${location ? ` · ${location}` : ''}). Confirma asistencia en Agenda.`,
            linkModule: 'agenda',
            relatedId: id,
          });
        }
      }

      await logServerAudit(me, 'Programó evento en agenda institucional', 'Calendario', `${title} (${dateIso})`, {
        severity: 'info',
        diff: { after: { title, dateIso, startTime, commissionId } },
      });

      res.json({ ok: true, id, event: created, conflicts });
    } catch (error) {
      console.error('POST /api/agenda-events error:', error);
      res.status(500).json({ error: 'No fue posible guardar el evento en la agenda.' });
    }
  });

  app.patch('/api/agenda-events/:id', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const id = String(req.params.id);
      const [existing] = await db
        .select()
        .from(agendaEvents)
        .where(eq(agendaEvents.id, id))
        .limit(1);
      if (!existing) {
        res.status(404).json({ error: 'Evento de agenda no encontrado.' });
        return;
      }

      const canManage =
        existing.createdByUid === me.uid ||
        userHasPermission(me, 'agenda.gestionar', existing.commissionId || undefined);
      if (!canManage) {
        sendPermissionDenied(res, 'agenda.gestionar', existing.commissionId || undefined);
        return;
      }

      const body = req.body || {};
      const patch: Record<string, unknown> = { updatedAt: new Date() };
      if (typeof body.title === 'string' && body.title.trim().length >= 3) {
        patch.title = body.title.trim().slice(0, 180);
      }
      if (typeof body.description === 'string') {
        patch.description = body.description.trim().slice(0, 1200);
      }
      if (VALID_EVENT_TYPES.includes(body.eventType)) {
        patch.eventType = body.eventType;
      }
      if (typeof body.dateIso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.dateIso.trim())) {
        patch.dateIso = body.dateIso.trim();
      }
      if (typeof body.startTime === 'string') patch.startTime = body.startTime.trim().slice(0, 10);
      if (typeof body.endTime === 'string') patch.endTime = body.endTime.trim().slice(0, 10);
      if (typeof body.location === 'string') patch.location = body.location.trim().slice(0, 180);
      if (typeof body.commissionId === 'string') {
        patch.commissionId = body.commissionId.trim().slice(0, 64);
      }
      if (typeof body.linkedSessionId === 'string') {
        patch.linkedSessionId = body.linkedSessionId.trim().slice(0, 64);
      }
      if (typeof body.linkedActaId === 'string') {
        patch.linkedActaId = body.linkedActaId.trim().slice(0, 64);
      }
      if (typeof body.reminderMinutes === 'number' && Number.isFinite(body.reminderMinutes)) {
        patch.reminderMinutes = Math.max(0, Math.min(10080, Math.round(body.reminderMinutes)));
      }

      const [updated] = await db
        .update(agendaEvents)
        .set(patch)
        .where(eq(agendaEvents.id, id))
        .returning();

      await logServerAudit(me, 'Actualizó evento de agenda', 'Calendario', updated.title, {
        severity: 'info',
        diff: {
          before: { dateIso: existing.dateIso, startTime: existing.startTime, location: existing.location },
          after: { dateIso: updated.dateIso, startTime: updated.startTime, location: updated.location },
        },
      });

      res.json({ ok: true, event: updated });
    } catch (error) {
      console.error('PATCH /api/agenda-events/:id error:', error);
      res.status(500).json({ error: 'No fue posible actualizar el evento.' });
    }
  });

  app.delete('/api/agenda-events/:id', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const id = String(req.params.id);
      const [existing] = await db
        .select()
        .from(agendaEvents)
        .where(eq(agendaEvents.id, id))
        .limit(1);
      if (!existing) {
        res.json({ ok: true });
        return;
      }

      const canManage =
        existing.createdByUid === me.uid ||
        userHasPermission(me, 'agenda.gestionar', existing.commissionId || undefined);
      if (!canManage) {
        sendPermissionDenied(res, 'agenda.gestionar', existing.commissionId || undefined);
        return;
      }

      await db.delete(agendaRsvps).where(eq(agendaRsvps.eventId, id));
      await db.delete(agendaEvents).where(eq(agendaEvents.id, id));

      await logServerAudit(me, 'Eliminó evento de agenda', 'Calendario', existing.title, {
        severity: 'warning',
      });
      res.json({ ok: true });
    } catch (error) {
      console.error('DELETE /api/agenda-events/:id error:', error);
      res.status(500).json({ error: 'No fue posible eliminar el evento.' });
    }
  });

  app.post('/api/agenda-events/:id/rsvp', requireAuth, async (req: AuthedRequest, res) => {
    try {
      const me = req.authUser!;
      const eventId = String(req.params.id);
      const status = String(req.body?.status || '').trim() as AgendaRsvpStatus;
      if (!VALID_RSVP_STATUSES.includes(status)) {
        res.status(400).json({ error: 'Estado de confirmación inválido.' });
        return;
      }

      const [existing] = await db
        .select({ id: agendaEvents.id })
        .from(agendaEvents)
        .where(eq(agendaEvents.id, eventId))
        .limit(1);
      if (!existing) {
        res.status(404).json({ error: 'Evento de agenda no encontrado.' });
        return;
      }

      const [existingRsvp] = await db
        .select()
        .from(agendaRsvps)
        .where(and(eq(agendaRsvps.eventId, eventId), eq(agendaRsvps.userUid, me.uid)))
        .limit(1);

      const [pub] = await db
        .select({ fullName: publicCouncilors.fullName })
        .from(publicCouncilors)
        .where(eq(publicCouncilors.uid, me.uid))
        .limit(1);

      const note = typeof req.body?.note === 'string' ? req.body.note.trim().slice(0, 200) : '';

      if (existingRsvp) {
        const [updated] = await db
          .update(agendaRsvps)
          .set({ status, note, updatedAt: new Date() })
          .where(eq(agendaRsvps.id, existingRsvp.id))
          .returning();
        res.json({ ok: true, rsvp: updated });
        return;
      }

      const [created] = await db
        .insert(agendaRsvps)
        .values({
          id: newId('rsvp'),
          eventId,
          userUid: me.uid,
          userName: pub?.fullName || me.fullName,
          roleLabel: me.roleLabel,
          status,
          note,
        })
        .returning();
      res.json({ ok: true, rsvp: created });
    } catch (error) {
      console.error('POST /api/agenda-events/:id/rsvp error:', error);
      res.status(500).json({ error: 'No fue posible registrar tu confirmación.' });
    }
  });
}
