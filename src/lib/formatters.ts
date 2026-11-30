import { BOGOTA_TZ, formatBogotaDate, formatBogotaDateTime } from './roleTerms';

export { BOGOTA_TZ, formatBogotaDate, formatBogotaDateTime };

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  const kb = bytes / 1024;
  if (kb < 1024) return `${kb.toFixed(1)} KB`;
  return `${(kb / 1024).toFixed(2)} MB`;
}

export function formatDurationSec(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds || 0));
  const mm = Math.floor(s / 60);
  const ss = s % 60;
  return `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

export function formatMessageTime(iso?: string): string {
  if (!iso) return '';
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return new Intl.DateTimeFormat('es-CO', {
      timeZone: BOGOTA_TZ,
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(d);
  } catch {
    return '';
  }
}

export const formatTimeBogota = formatMessageTime;

const bogotaDayKeyFmt = new Intl.DateTimeFormat('en-CA', {
  timeZone: BOGOTA_TZ,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function getBogotaDayKey(isoOrDate: string | Date): string {
  const date = typeof isoOrDate === 'string' ? new Date(isoOrDate) : isoOrDate;
  if (Number.isNaN(date.getTime())) return '';
  return bogotaDayKeyFmt.format(date);
}

export function formatRelativeTime(iso?: string): string {
  if (!iso) return '';
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return '';
  const date = new Date(ms);
  const now = new Date();
  const dateKey = getBogotaDayKey(date);
  const todayKey = getBogotaDayKey(now);
  if (dateKey && dateKey === todayKey) {
    return formatMessageTime(iso);
  }
  const yesterdayKey = getBogotaDayKey(new Date(now.getTime() - 86_400_000));
  if (dateKey && dateKey === yesterdayKey) return 'Ayer';
  return new Intl.DateTimeFormat('es-CO', {
    timeZone: BOGOTA_TZ,
    day: '2-digit',
    month: 'short',
  }).format(date);
}

export function formatDayLabel(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const dateKey = getBogotaDayKey(date);
  const todayKey = getBogotaDayKey(now);
  if (dateKey && dateKey === todayKey) return 'Hoy';
  const yesterdayKey = getBogotaDayKey(new Date(now.getTime() - 86_400_000));
  if (dateKey && dateKey === yesterdayKey) return 'Ayer';
  const dateYear = dateKey.slice(0, 4);
  const nowYear = todayKey.slice(0, 4);
  return new Intl.DateTimeFormat('es-CO', {
    timeZone: BOGOTA_TZ,
    day: 'numeric',
    month: 'long',
    year: dateYear === nowYear ? undefined : 'numeric',
  }).format(date);
}

export function formatLastSeen(iso?: string, fallback = 'Desconectado'): string {
  if (!iso) return fallback;
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return fallback;
  const diffMin = Math.floor((Date.now() - ms) / 60000);
  if (diffMin < 1) return 'Hace un momento';
  if (diffMin < 60) return `Hace ${diffMin} min`;
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 24) return `Hace ${diffH} h`;
  return new Intl.DateTimeFormat('es-CO', {
    timeZone: BOGOTA_TZ,
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ms));
}
