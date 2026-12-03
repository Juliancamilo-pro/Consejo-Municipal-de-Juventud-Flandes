import { resolveApiUrl } from '../../../lib/apiClient';
import { exportFilesAsZip } from '../../../lib/export/zipExport';
import type {
  DocumentAccessScope,
  DocumentLinkedEntityType,
  PortalDocument,
} from '../../../types/cmj';
import type { PreviewMediaPayload } from '../../MediaPreviewModal';

export const BASE_DOCUMENT_FOLDERS = [
  'General',
  'Actas',
  'Acuerdos',
  'Oficios',
  'Informes',
  'Planes',
  'Normativa',
  'Comisiones',
];

export const DOCUMENT_CATEGORIES = [
  'Acta',
  'Acuerdo',
  'Oficio',
  'Informe',
  'Plan',
  'Normativa',
  'Certificación',
  'Anexo',
];

export const ACCESS_SCOPE_META: Record<
  DocumentAccessScope,
  { label: string; desc: string }
> = {
  publico: {
    label: 'Público (Portal Ciudadano)',
    desc: 'Visible para toda la ciudadanía en Transparencia (requiere aprobación)',
  },
  todos_consejeros: {
    label: 'Todos los consejeros',
    desc: 'Acceso interno para todos los integrantes del CMJ',
  },
  comision: {
    label: 'Comisión(es) específica(s)',
    desc: 'Solo Mesa Directiva y miembros de las comisiones elegidas',
  },
  directiva: {
    label: 'Solo Mesa Directiva',
    desc: 'Acceso restringido a Presidencia, Vicepresidencia y Secretaría',
  },
  privado: {
    label: 'Privado (Solo autor y Directiva)',
    desc: 'Solo tú y la Mesa Directiva pueden consultarlo',
  },
};

export const LINKED_ENTITY_LABELS: Record<Exclude<DocumentLinkedEntityType, ''>, string> = {
  session: 'Sesión',
  acta: 'Acta oficial',
  vote: 'Votación / Acuerdo',
  commitment: 'Compromiso',
  work_plan: 'Plan de trabajo',
  idea: 'Iniciativa / Idea',
  letter: 'Oficio emitido',
  commission: 'Comisión',
};

export function inferPreviewMediaType(
  mimeType: string,
  fileName: string
): PreviewMediaPayload['mediaType'] {
  const m = (mimeType || '').toLowerCase();
  const n = (fileName || '').toLowerCase();
  if (m.includes('pdf') || n.endsWith('.pdf')) return 'pdf';
  if (m.startsWith('image/')) return 'image';
  if (m.startsWith('video/')) return 'video';
  if (m.startsWith('audio/')) return 'audio';
  return 'document';
}

export function formatDocDate(val: unknown): string {
  if (!val) return '—';
  const d = new Date(typeof val === 'string' || typeof val === 'number' ? val : String(val));
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('es-CO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export async function downloadDocumentsBatchZip(
  docs: PortalDocument[],
  zipBaseName: string,
  onProgress?: (pct: number) => void
): Promise<{ included: number; failed: number }> {
  const entries: Array<{ name: string; content: Uint8Array }> = [];
  let failed = 0;

  for (let i = 0; i < docs.length; i++) {
    const doc = docs[i];
    try {
      const targetUrl = doc.fileUrl.startsWith('/')
        ? resolveApiUrl(doc.fileUrl)
        : doc.fileUrl;
      const res = await fetch(targetUrl, { credentials: 'include' });
      if (!res.ok) {
        failed += 1;
        continue;
      }
      const buf = new Uint8Array(await res.arrayBuffer());
      const safeFolder = (doc.folder || 'General').replace(/[\\/:*?"<>|]/g, '_');
      const safeFile = (doc.fileName || `${doc.title}.bin`).replace(/[\\/:*?"<>|]/g, '_');
      entries.push({
        name: `${safeFolder}/${safeFile}`,
        content: buf,
      });
    } catch {
      failed += 1;
    }
    onProgress?.(Math.round(((i + 1) / Math.max(1, docs.length)) * 60));
  }

  if (entries.length === 0) {
    throw new Error('No se pudieron descargar los archivos seleccionados.');
  }

  await exportFilesAsZip(zipBaseName, entries, (pct) =>
    onProgress?.(60 + Math.round(pct * 0.4))
  );
  return { included: entries.length, failed };
}
