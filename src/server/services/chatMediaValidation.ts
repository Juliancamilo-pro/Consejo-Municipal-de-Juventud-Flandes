import type { ChatAttachmentKind } from '../../types/cmj.ts';

export const DANGEROUS_EXTS = new Set([
  '.exe', '.bat', '.cmd', '.sh', '.bash', '.ps1', '.vbs', '.js', '.mjs', '.cjs',
  '.msi', '.scr', '.com', '.pif', '.dll', '.jar', '.php', '.html', '.htm', '.hta', '.svg',
]);

export const ALLOWED_CHAT_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
  'image/bmp',
  'image/x-ms-bmp',
  'image/heic',
  'image/heif',
  'video/mp4',
  'video/webm',
  'video/quicktime',
  'video/x-m4v',
  'video/x-msvideo',
  'video/avi',
  'video/x-matroska',
  'video/ogg',
  'video/3gpp',
  'audio/webm',
  'audio/weba',
  'audio/ogg',
  'audio/oga',
  'audio/opus',
  'audio/mpeg',
  'audio/mp3',
  'audio/mp4',
  'audio/x-m4a',
  'audio/m4a',
  'audio/aac',
  'audio/x-aac',
  'audio/wav',
  'audio/wave',
  'audio/x-wav',
  'audio/flac',
  'audio/x-flac',
  'audio/aiff',
  'audio/x-aiff',
  'audio/amr',
  'audio/3gpp',
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'text/csv',
  'application/csv',
  'application/vnd.ms-powerpoint',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/zip',
  'application/x-zip-compressed',
  'application/x-rar-compressed',
  'text/plain',
  'text/markdown',
]);

export const ALLOWED_CITIZEN_ATTACHMENT_MIMES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'text/plain',
]);

export function sanitizePlainText(raw: unknown, maxLen = 2000): string {
  return String(raw ?? '')
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/[<>]/g, '')
    .replace(/\r\n/g, '\n')
    .trim()
    .slice(0, maxLen);
}

export function inspectMediaMagic(buf: Buffer, mimeType: string): { ok: boolean; reason?: string } {
  if (buf.length < 2) return { ok: false, reason: 'El archivo está vacío o dañado.' };
  if (buf[0] === 0x4d && buf[1] === 0x5a) {
    return { ok: false, reason: 'No se permiten archivos ejecutables (MZ).' };
  }
  if (buf.length >= 4 && buf[0] === 0x7f && buf[1] === 0x45 && buf[2] === 0x4c && buf[3] === 0x46) {
    return { ok: false, reason: 'No se permiten binarios ejecutables (ELF).' };
  }
  if (buf[0] === 0x23 && buf[1] === 0x21) {
    return { ok: false, reason: 'No se permiten scripts ejecutables (#!).' };
  }
  const headStr = buf.subarray(0, 64).toString('utf8').trim().toLowerCase();
  if (headStr.startsWith('<!doctype html') || headStr.startsWith('<html') || headStr.startsWith('<script')) {
    return { ok: false, reason: 'No se permiten documentos HTML ni scripts embebidos.' };
  }

  const lower = mimeType.toLowerCase();
  if (lower === 'application/pdf') {
    if (buf.subarray(0, 5).toString('ascii') !== '%PDF-') {
      return { ok: false, reason: 'Firma PDF inválida.' };
    }
  } else if (lower === 'image/png') {
    if (!(buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47)) {
      return { ok: false, reason: 'Firma PNG inválida.' };
    }
  } else if (lower === 'image/jpeg' || lower === 'image/jpg') {
    if (!(buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff)) {
      return { ok: false, reason: 'Firma JPEG inválida.' };
    }
  } else if (lower === 'image/webp') {
    if (
      buf.length < 12 ||
      buf.subarray(0, 4).toString('ascii') !== 'RIFF' ||
      buf.subarray(8, 12).toString('ascii') !== 'WEBP'
    ) {
      return { ok: false, reason: 'Firma WebP inválida.' };
    }
  } else if (lower === 'image/gif') {
    if (buf.subarray(0, 4).toString('ascii') !== 'GIF8') {
      return { ok: false, reason: 'Firma GIF inválida.' };
    }
  }
  return { ok: true };
}

export function validateSafeAvatarBuffer(
  base64Input: string,
  mimeInput: string
): { ok: boolean; buffer?: Buffer; mime?: string; error?: string } {
  let cleanB64 = base64Input.trim();
  let detectedMime = mimeInput.trim().toLowerCase();
  const dataUrlMatch = cleanB64.match(/^data:([^;]+);base64,(.+)$/i);
  if (dataUrlMatch) {
    detectedMime = dataUrlMatch[1].toLowerCase();
    cleanB64 = dataUrlMatch[2];
  }
  if (!['image/jpeg', 'image/jpg', 'image/png', 'image/webp'].includes(detectedMime)) {
    return { ok: false, error: 'La foto de perfil debe estar en formato JPG, PNG o WebP.' };
  }
  const buffer = Buffer.from(cleanB64, 'base64');
  if (buffer.length === 0 || buffer.length > 2 * 1024 * 1024) {
    return { ok: false, error: 'La foto de perfil no debe superar los 2 MB.' };
  }
  const magic = inspectMediaMagic(buffer, detectedMime);
  if (!magic.ok) {
    return { ok: false, error: magic.reason || 'Imagen inválida.' };
  }
  return { ok: true, buffer, mime: detectedMime === 'image/jpg' ? 'image/jpeg' : detectedMime };
}

export function resolveMimeByExt(rawMime: string, fileName: string): string {
  const clean = (rawMime || '').split(';')[0].trim().toLowerCase();
  if (clean && clean !== 'application/octet-stream') return clean;
  const ext = fileName.split('.').pop()?.toLowerCase() || '';
  const map: Record<string, string> = {
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    webp: 'image/webp',
    gif: 'image/gif',
    avif: 'image/avif',
    bmp: 'image/bmp',
    heic: 'image/heic',
    heif: 'image/heif',
    mp4: 'video/mp4',
    webm: 'video/webm',
    mov: 'video/quicktime',
    m4v: 'video/x-m4v',
    avi: 'video/x-msvideo',
    mkv: 'video/x-matroska',
    ogv: 'video/ogg',
    '3gp': 'video/3gpp',
    mp3: 'audio/mpeg',
    ogg: 'audio/ogg',
    oga: 'audio/oga',
    opus: 'audio/opus',
    wav: 'audio/wav',
    m4a: 'audio/mp4',
    aac: 'audio/aac',
    flac: 'audio/flac',
    weba: 'audio/weba',
    aiff: 'audio/aiff',
    aif: 'audio/aiff',
    amr: 'audio/amr',
    '3ga': 'audio/3gpp',
    pdf: 'application/pdf',
    doc: 'application/msword',
    docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    xls: 'application/vnd.ms-excel',
    xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    csv: 'text/csv',
    ppt: 'application/vnd.ms-powerpoint',
    pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    zip: 'application/zip',
    txt: 'text/plain',
    md: 'text/markdown',
  };
  return map[ext] || clean;
}

export function classifyAttachmentKind(
  mimeType: string,
  fileName: string,
  requestedKind?: string
): ChatAttachmentKind {
  if (requestedKind === 'voice') return 'voice';
  const m = mimeType.toLowerCase();
  const n = fileName.toLowerCase();
  if (m.startsWith('image/')) return 'image';
  if (m.startsWith('audio/')) return 'audio';
  if (m.startsWith('video/')) return 'video';
  if (/\.(mp3|wav|ogg|oga|opus|aac|m4a|flac|weba|aiff|aif|amr|3ga)$/i.test(n)) return 'audio';
  if (/\.(mp4|webm|mov|m4v|avi|mkv|ogv|3gp)$/i.test(n)) return 'video';
  if (m === 'application/pdf' || n.endsWith('.pdf')) return 'pdf';
  if (m.includes('word') || /\.(doc|docx)$/i.test(n)) return 'word';
  if (m.includes('spreadsheet') || m.includes('excel') || m === 'text/csv' || /\.(xls|xlsx|csv)$/i.test(n)) {
    return 'excel';
  }
  if (m.includes('presentation') || m.includes('powerpoint') || /\.(ppt|pptx)$/i.test(n)) return 'powerpoint';
  if (m.includes('zip') || m.includes('rar') || /\.(zip|rar)$/i.test(n)) return 'zip';
  if (m.startsWith('text/') || /\.(txt|md)$/i.test(n)) return 'text';
  return 'file';
}
