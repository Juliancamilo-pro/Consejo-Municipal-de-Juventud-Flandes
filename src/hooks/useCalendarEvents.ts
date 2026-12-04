import { useCallback, useMemo } from 'react';
import { apiRequest, triggerPortalRefresh } from '../lib/apiClient';
import type {
  AgendaEventItem,
  AgendaEventType,
  AgendaRsvpEntry,
  AgendaRsvpStatus,
  CallOrSurvey,
  Commission,
  Commitment,
  CouncilSession,
  CouncilVote,
} from '../types/cmj';

export interface UnifiedCalendarEvent {
  id: string;
  source: 'agenda' | 'sesion' | 'compromiso' | 'votacion' | 'convocatoria';
  title: string;
  description: string;
  dateIso: string;
  startTime: string;
  endTime: string;
  location: string;
  eventType: AgendaEventType;
  commissionId: string;
  colorHex: string;
  linkedSessionId?: string;
  linkedActaId?: string;
  rawAgendaEvent?: AgendaEventItem;
  rawSession?: CouncilSession;
}

function escapeIcsText(val: string): string {
  return String(val || '')
    .replace(/\\/g, '\\\\')
    .replace(/\r?\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

function toIcsStamp(dateIso: string, hhmm = '09:00'): string {
  const cleanDate = dateIso.replace(/-/g, '').slice(0, 8);
  const parts = /^(\d{1,2}):(\d{2})$/.exec((hhmm || '').trim());
  const hh = parts ? parts[1].padStart(2, '0') : '09';
  const mm = parts ? parts[2] : '00';
  return `${cleanDate}T${hh}${mm}00`;
}

export function downloadCalendarIcs(events: UnifiedCalendarEvent[], fileName = 'agenda-cmj-flandes.ics') {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//CMJ Flandes//Agenda Institucional//ES',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ];

  for (const ev of events) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(ev.dateIso)) continue;
    const dtStart = toIcsStamp(ev.dateIso, ev.startTime || '09:00');
    const dtEnd = toIcsStamp(ev.dateIso, ev.endTime || '11:00');
    lines.push(
      'BEGIN:VEVENT',
      `UID:${ev.id}@cmjflandes.gov.co`,
      `DTSTAMP:${toIcsStamp(new Date().toISOString().slice(0, 10), '00:00')}Z`,
      `DTSTART;TZID=America/Bogota:${dtStart}`,
      `DTEND;TZID=America/Bogota:${dtEnd}`,
      `SUMMARY:${escapeIcsText(ev.title)}`,
      `DESCRIPTION:${escapeIcsText(ev.description)}`,
      `LOCATION:${escapeIcsText(ev.location || 'Flandes, Tolima')}`,
      'END:VEVENT'
    );
  }
  lines.push('END:VCALENDAR');

  const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function useCalendarEvents(params: {
  agendaEvents?: AgendaEventItem[];
  agendaRsvps?: AgendaRsvpEntry[];
  sessions?: CouncilSession[];
  commitments?: Commitment[];
  votes?: CouncilVote[];
  callsSurveys?: CallOrSurvey[];
  commissions?: Commission[];
}) {
  const {
    agendaEvents = [],
    agendaRsvps = [],
    sessions = [],
    commitments = [],
    votes = [],
    callsSurveys = [],
    commissions = [],
  } = params;

  const commColorMap = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of commissions) {
      if (c.accentColor) m.set(c.id, c.accentColor);
    }
    return m;
  }, [commissions]);

  const events = useMemo<UnifiedCalendarEvent[]>(() => {
    const list: UnifiedCalendarEvent[] = [];

    for (const ev of agendaEvents) {
      list.push({
        id: ev.id,
        source: 'agenda',
        title: ev.title,
        description: ev.description,
        dateIso: ev.dateIso,
        startTime: ev.startTime || '09:00',
        endTime: ev.endTime || '11:00',
        location: ev.location || '',
        eventType: ev.eventType,
        commissionId: ev.commissionId || '',
        colorHex: ev.colorHex || commColorMap.get(ev.commissionId) || '#047857',
        linkedSessionId: ev.linkedSessionId || undefined,
        linkedActaId: ev.linkedActaId || undefined,
        rawAgendaEvent: ev,
      });
    }

    for (const s of sessions) {
      const timeMatch = /(\d{1,2}:\d{2})\s*[-–a]*\s*(\d{1,2}:\d{2})?/.exec(s.timeRange || '');
      list.push({
        id: `ses-${s.id}`,
        source: 'sesion',
        title: s.title,
        description: `${s.sessionType} · Estado: ${s.status}${s.agenda ? `\n${s.agenda}` : ''}`,
        dateIso: s.dateIso.slice(0, 10),
        startTime: timeMatch?.[1] || '14:00',
        endTime: timeMatch?.[2] || '16:00',
        location: s.location || '',
        eventType: s.commissionId ? 'comision' : 'plenaria',
        commissionId: s.commissionId || '',
        colorHex: s.commissionId ? commColorMap.get(s.commissionId) || '#0284c7' : '#047857',
        linkedSessionId: s.id,
        rawSession: s,
      });
    }

    for (const c of commitments) {
      if (!c.dueDate) continue;
      list.push({
        id: `comp-${c.id}`,
        source: 'compromiso',
        title: `Compromiso: ${c.title}`,
        description: `Responsable: ${c.responsibleName} · Avance: ${c.progress}%`,
        dateIso: c.dueDate.slice(0, 10),
        startTime: '17:00',
        endTime: '18:00',
        location: 'Seguimiento CMJ',
        eventType: 'cierre',
        commissionId: c.commissionId || '',
        colorHex: '#d97706',
      });
    }

    for (const v of votes) {
      const targetDate = (v.closesAt || v.deadline || '').slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) continue;
      list.push({
        id: `vote-${v.id}`,
        source: 'votacion',
        title: `Cierre votación: ${v.title}`,
        description: `Modo: ${v.voteMode} · Estado: ${v.status}`,
        dateIso: targetDate,
        startTime: '18:00',
        endTime: '19:00',
        location: 'Plenaria CMJ',
        eventType: 'cierre',
        commissionId: v.commissionId || '',
        colorHex: '#7c3aed',
      });
    }

    for (const cs of callsSurveys) {
      if (!/^\d{4}-\d{2}-\d{2}/.test(cs.deadline || '')) continue;
      list.push({
        id: `call-${cs.id}`,
        source: 'convocatoria',
        title: `Cierre ${cs.kind}: ${cs.title}`,
        description: cs.description,
        dateIso: cs.deadline.slice(0, 10),
        startTime: '23:00',
        endTime: '23:59',
        location: 'Portal Público CMJ',
        eventType: 'cierre',
        commissionId: '',
        colorHex: '#e11d48',
      });
    }

    return list.sort((a, b) =>
      a.dateIso === b.dateIso ? a.startTime.localeCompare(b.startTime) : a.dateIso.localeCompare(b.dateIso)
    );
  }, [agendaEvents, sessions, commitments, votes, callsSurveys, commColorMap]);

  const rsvpByEventId = useMemo(() => {
    const map = new Map<string, AgendaRsvpEntry[]>();
    for (const r of agendaRsvps) {
      const arr = map.get(r.eventId) || [];
      arr.push(r);
      map.set(r.eventId, arr);
    }
    return map;
  }, [agendaRsvps]);

  const submitRsvp = useCallback(async (eventId: string, status: AgendaRsvpStatus, note = '') => {
    const res = await apiRequest<{ ok: boolean; rsvp: AgendaRsvpEntry }>(
      `/api/agenda-events/${encodeURIComponent(eventId)}/rsvp`,
      { method: 'POST', body: { status, note } }
    );
    triggerPortalRefresh();
    return res;
  }, []);

  const findConflicts = useCallback(
    (dateIso: string, startTime: string, endTime: string, excludeId?: string) => {
      const toMin = (t: string) => {
        const m = /^(\d{1,2}):(\d{2})$/.exec(t.trim());
        return m ? Number(m[1]) * 60 + Number(m[2]) : null;
      };
      const s1 = toMin(startTime);
      const e1 = toMin(endTime) ?? (s1 !== null ? s1 + 60 : null);
      if (s1 === null || e1 === null) return [];
      return events.filter((ev) => {
        if (excludeId && ev.id === excludeId) return false;
        if (ev.dateIso !== dateIso) return false;
        const s2 = toMin(ev.startTime);
        const e2 = toMin(ev.endTime) ?? (s2 !== null ? s2 + 60 : null);
        if (s2 === null || e2 === null) return false;
        return s1 < e2 && s2 < e1;
      });
    },
    [events]
  );

  return {
    events,
    rsvpByEventId,
    submitRsvp,
    findConflicts,
    downloadIcs: downloadCalendarIcs,
  };
}
