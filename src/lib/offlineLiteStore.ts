import type {
  ChatPinItem,
  ChatRoom,
  ChatRoomMemberSummary,
  ChatMessage,
  CouncilorPublicProfileResponse,
} from '../types/cmj';

const LITE_MODE_KEY = 'cmj_lite_mode_v1';
const PUBLIC_STATE_CACHE_KEY = 'cmj_public_state_snapshot_v1';
const PROFILE_CACHE_PREFIX = 'cmj_councilor_profile_v1_';
const CHAT_ROOMS_CACHE_PREFIX = 'cmj_chat_rooms_v1_';
const CHAT_MESSAGES_CACHE_PREFIX = 'cmj_chat_room_msgs_v1_';
const LITE_EVENT_NAME = 'cmj-lite-mode-change';

function hasLocalStorage(): boolean {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
}

export function detectSlowConnection(): boolean {
  if (typeof navigator === 'undefined') return false;
  const conn = (navigator as unknown as {
    connection?: { saveData?: boolean; effectiveType?: string };
  }).connection;
  if (!conn) return false;
  if (conn.saveData) return true;
  return conn.effectiveType === '2g' || conn.effectiveType === 'slow-2g';
}

export function getLiteModePreference(): boolean {
  if (!hasLocalStorage()) return false;
  try {
    const raw = window.localStorage.getItem(LITE_MODE_KEY);
    if (raw === '1' || raw === 'true') return true;
    if (raw === '0' || raw === 'false') return false;
    return detectSlowConnection();
  } catch {
    return false;
  }
}

export function applyLiteModeClass(enabled: boolean): void {
  if (typeof document === 'undefined') return;
  document.documentElement.classList.toggle('cmj-lite-mode', enabled);
}

export function setLiteModePreference(enabled: boolean): void {
  applyLiteModeClass(enabled);
  if (hasLocalStorage()) {
    try {
      window.localStorage.setItem(LITE_MODE_KEY, enabled ? '1' : '0');
    } catch {
      // ignore quota errors
    }
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(LITE_EVENT_NAME, { detail: { enabled } }));
  }
}

export function subscribeLiteMode(callback: (enabled: boolean) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = (ev: Event) => {
    const detail = (ev as CustomEvent<{ enabled?: boolean }>).detail;
    if (typeof detail?.enabled === 'boolean') {
      callback(detail.enabled);
    } else {
      callback(getLiteModePreference());
    }
  };
  window.addEventListener(LITE_EVENT_NAME, handler);
  return () => window.removeEventListener(LITE_EVENT_NAME, handler);
}

export interface CachedEnvelope<T> {
  savedAt: string;
  data: T;
}

function safeWriteJson<T>(key: string, data: T): void {
  if (!hasLocalStorage()) return;
  try {
    const payload: CachedEnvelope<T> = {
      savedAt: new Date().toISOString(),
      data,
    };
    window.localStorage.setItem(key, JSON.stringify(payload));
  } catch {
    // Si la cuota está llena, liberar perfiles viejos y reintentar una vez
    try {
      const toRemove: string[] = [];
      for (let i = 0; i < window.localStorage.length; i += 1) {
        const k = window.localStorage.key(i);
        if (k && k.startsWith(PROFILE_CACHE_PREFIX)) toRemove.push(k);
      }
      toRemove.slice(0, 6).forEach((k) => window.localStorage.removeItem(k));
      window.localStorage.setItem(
        key,
        JSON.stringify({ savedAt: new Date().toISOString(), data })
      );
    } catch {
      // ignore
    }
  }
}

function safeReadJson<T>(key: string): CachedEnvelope<T> | null {
  if (!hasLocalStorage()) return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedEnvelope<T>;
    if (!parsed || typeof parsed !== 'object' || !('data' in parsed)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function savePublicStateSnapshot<T>(snapshot: T): void {
  safeWriteJson(PUBLIC_STATE_CACHE_KEY, snapshot);
}

export function loadPublicStateSnapshot<T>(): CachedEnvelope<T> | null {
  return safeReadJson<T>(PUBLIC_STATE_CACHE_KEY);
}

export function saveCouncilorProfileCache(
  councilorKey: string,
  profile: CouncilorPublicProfileResponse
): void {
  if (!councilorKey) return;
  safeWriteJson(`${PROFILE_CACHE_PREFIX}${councilorKey}`, profile);
}

export function loadCouncilorProfileCache(
  councilorKey: string
): CachedEnvelope<CouncilorPublicProfileResponse> | null {
  if (!councilorKey) return null;
  return safeReadJson<CouncilorPublicProfileResponse>(`${PROFILE_CACHE_PREFIX}${councilorKey}`);
}

export function saveChatRoomsCache(uid: string, rooms: ChatRoom[]): void {
  if (!uid) return;
  safeWriteJson(`${CHAT_ROOMS_CACHE_PREFIX}${uid}`, rooms.slice(0, 60));
}

export function loadChatRoomsCache(uid: string): CachedEnvelope<ChatRoom[]> | null {
  if (!uid) return null;
  return safeReadJson<ChatRoom[]>(`${CHAT_ROOMS_CACHE_PREFIX}${uid}`);
}

export interface CachedChatRoomBundle {
  messages: ChatMessage[];
  members: ChatRoomMemberSummary[];
  pins: ChatPinItem[];
}

export function saveChatRoomMessagesCache(
  uid: string,
  roomId: string,
  bundle: CachedChatRoomBundle
): void {
  if (!uid || !roomId) return;
  // Guardar últimos 60 mensajes con estado real en servidor
  const compactMsgs = bundle.messages
    .filter(
      (m) =>
        m.clientStatus !== 'sending' &&
        m.clientStatus !== 'queued' &&
        m.clientStatus !== 'failed'
    )
    .slice(-60);
  safeWriteJson(`${CHAT_MESSAGES_CACHE_PREFIX}${uid}_${roomId}`, {
    messages: compactMsgs,
    members: bundle.members,
    pins: bundle.pins,
  });
}

export function loadChatRoomMessagesCache(
  uid: string,
  roomId: string
): CachedEnvelope<CachedChatRoomBundle> | null {
  if (!uid || !roomId) return null;
  return safeReadJson<CachedChatRoomBundle>(`${CHAT_MESSAGES_CACHE_PREFIX}${uid}_${roomId}`);
}

export function formatOfflineCacheAge(savedAtIso?: string): string {
  if (!savedAtIso) return 'reciente';
  const ms = Date.parse(savedAtIso);
  if (Number.isNaN(ms)) return 'reciente';
  const diffMin = Math.max(0, Math.round((Date.now() - ms) / 60000));
  if (diffMin < 1) return 'hace un momento';
  if (diffMin < 60) return `hace ${diffMin} min`;
  const diffH = Math.round(diffMin / 60);
  if (diffH < 24) return `hace ${diffH} h`;
  const diffD = Math.round(diffH / 24);
  return `hace ${diffD} día(s)`;
}

export interface CalendarIcsEventInput {
  id: string;
  title: string;
  dateIso: string; // YYYY-MM-DD
  startTime: string; // HH:mm
  endTime?: string; // HH:mm
  location?: string;
  description?: string;
}

function escapeIcsText(raw: string): string {
  return String(raw || '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

function formatIcsDateTime(dateIso: string, timeStr: string): string {
  const cleanDate = dateIso.replace(/-/g, '').slice(0, 8);
  const match = (timeStr || '09:00').trim().match(/(\d{1,2}):(\d{2})/);
  const hh = match ? match[1].padStart(2, '0') : '09';
  const mm = match ? match[2].padStart(2, '0') : '00';
  return `${cleanDate}T${hh}${mm}00`;
}

function addHoursToTime(timeStr: string, hoursToAdd = 2): string {
  const match = (timeStr || '09:00').trim().match(/(\d{1,2}):(\d{2})/);
  const h = match ? Number(match[1]) : 9;
  const m = match ? Number(match[2]) : 0;
  const totalMin = Math.min(23 * 60 + 59, h * 60 + m + hoursToAdd * 60);
  const nh = Math.floor(totalMin / 60);
  const nm = totalMin % 60;
  return `${String(nh).padStart(2, '0')}:${String(nm).padStart(2, '0')}`;
}

export function buildCalendarIcsContent(ev: CalendarIcsEventInput): string {
  const dtStart = formatIcsDateTime(ev.dateIso, ev.startTime);
  const effectiveEnd = ev.endTime && /^\d{1,2}:\d{2}/.test(ev.endTime)
    ? ev.endTime
    : addHoursToTime(ev.startTime, 2);
  const dtEnd = formatIcsDateTime(ev.dateIso, effectiveEnd);
  const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const uid = `${ev.id || 'cmj-event'}@cmjflandes.gov.co`;

  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//CMJ Flandes Tolima//Portal Oficial//ES',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:${uid}`,
    `DTSTAMP:${stamp}`,
    `DTSTART;TZID=America/Bogota:${dtStart}`,
    `DTEND;TZID=America/Bogota:${dtEnd}`,
    `SUMMARY:${escapeIcsText(ev.title)}`,
    ev.location ? `LOCATION:${escapeIcsText(ev.location)}` : '',
    ev.description ? `DESCRIPTION:${escapeIcsText(ev.description)}` : '',
    'END:VEVENT',
    'END:VCALENDAR',
  ]
    .filter(Boolean)
    .join('\r\n');
}

export function downloadIcsFile(ev: CalendarIcsEventInput): void {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const content = buildCalendarIcsContent(ev);
  const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const slug = (ev.title || 'evento-cmj')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40);
  a.href = url;
  a.download = `${slug || 'evento-cmj'}-${ev.dateIso}.ics`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// =========================================================================
// Cola Offline de Participación Ciudadana (v1.8.0)
// =========================================================================
export type OfflineCivicActionKind =
  | 'idea'
  | 'budget_vote'
  | 'territory_report'
  | 'collective'
  | 'volunteer';

export interface OfflineCivicQueueItem {
  id: string;
  kind: OfflineCivicActionKind;
  endpoint: string;
  payload: Record<string, unknown>;
  label: string;
  createdAt: string;
}

const CIVIC_QUEUE_KEY = 'cmj_offline_civic_queue_v1';
const CIVIC_QUEUE_EVENT = 'cmj-civic-queue-change';

export function getOfflineCivicQueue(): OfflineCivicQueueItem[] {
  if (!hasLocalStorage()) return [];
  try {
    const raw = window.localStorage.getItem(CIVIC_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as OfflineCivicQueueItem[]) : [];
  } catch {
    return [];
  }
}

function saveOfflineCivicQueue(items: OfflineCivicQueueItem[]): void {
  if (!hasLocalStorage()) return;
  try {
    window.localStorage.setItem(CIVIC_QUEUE_KEY, JSON.stringify(items.slice(-40)));
  } catch {
    // ignore quota errors
  }
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent(CIVIC_QUEUE_EVENT, { detail: { count: items.length } }));
  }
}

export function enqueueOfflineCivicAction(
  input: Omit<OfflineCivicQueueItem, 'id' | 'createdAt'>
): OfflineCivicQueueItem {
  const item: OfflineCivicQueueItem = {
    ...input,
    id: `cq_${Date.now()}_${Math.random().toString(16).slice(2, 7)}`,
    createdAt: new Date().toISOString(),
  };
  const current = getOfflineCivicQueue();
  saveOfflineCivicQueue([...current, item]);
  return item;
}

export function clearOfflineCivicQueue(): void {
  saveOfflineCivicQueue([]);
}

export function subscribeOfflineCivicQueue(cb: (items: OfflineCivicQueueItem[]) => void): () => void {
  if (typeof window === 'undefined') return () => {};
  const handler = () => cb(getOfflineCivicQueue());
  window.addEventListener(CIVIC_QUEUE_EVENT, handler);
  return () => window.removeEventListener(CIVIC_QUEUE_EVENT, handler);
}

export async function flushOfflineCivicQueue(
  sender: (endpoint: string, payload: Record<string, unknown>) => Promise<void>
): Promise<{ sent: number; remaining: number }> {
  const queue = getOfflineCivicQueue();
  if (!queue.length) return { sent: 0, remaining: 0 };
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { sent: 0, remaining: queue.length };
  }

  const remaining: OfflineCivicQueueItem[] = [];
  let sent = 0;

  for (let i = 0; i < queue.length; i += 1) {
    const item = queue[i];
    try {
      await sender(item.endpoint, item.payload);
      sent += 1;
    } catch {
      remaining.push(item);
    }
  }

  saveOfflineCivicQueue(remaining);
  return { sent, remaining: remaining.length };
}

