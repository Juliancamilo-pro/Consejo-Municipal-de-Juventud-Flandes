import { zipSync, strToU8 } from 'fflate';
import { triggerBlobDownload } from './docxBase';

export interface ZipFileEntry {
  name: string;
  content: Uint8Array | Blob | string;
}

function sanitizeEntryName(raw: string, used: Set<string>): string {
  const clean = raw
    .replace(/[\\:*?"<>|]/g, '_')
    .replace(/^\/+/, '')
    .trim() || 'archivo';
  if (!used.has(clean)) {
    used.add(clean);
    return clean;
  }
  const dotIdx = clean.lastIndexOf('.');
  const base = dotIdx > 0 ? clean.slice(0, dotIdx) : clean;
  const ext = dotIdx > 0 ? clean.slice(dotIdx) : '';
  let idx = 2;
  while (idx < 999) {
    const candidate = `${base} (${idx})${ext}`;
    if (!used.has(candidate)) {
      used.add(candidate);
      return candidate;
    }
    idx += 1;
  }
  return clean;
}

export async function buildZipBlob(
  entries: ZipFileEntry[],
  onProgress?: (pct: number) => void
): Promise<Blob> {
  const map: Record<string, Uint8Array> = {};
  const used = new Set<string>();

  for (let i = 0; i < entries.length; i++) {
    const entry = entries[i];
    const name = sanitizeEntryName(entry.name, used);
    if (typeof entry.content === 'string') {
      map[name] = strToU8(entry.content);
    } else if (entry.content instanceof Blob) {
      map[name] = new Uint8Array(await entry.content.arrayBuffer());
    } else {
      map[name] = entry.content;
    }
    onProgress?.(Math.round(((i + 1) / Math.max(1, entries.length)) * 75));
    if (i % 5 === 4) {
      await new Promise((r) => window.setTimeout(r, 0));
    }
  }

  const zipped = zipSync(map, { level: 6 });
  onProgress?.(100);
  const copy = new Uint8Array(zipped.byteLength);
  copy.set(zipped);
  return new Blob([copy.buffer], { type: 'application/zip' });
}

export async function exportFilesAsZip(
  fileName: string,
  entries: ZipFileEntry[],
  onProgress?: (pct: number) => void
): Promise<void> {
  const blob = await buildZipBlob(entries, onProgress);
  triggerBlobDownload(blob, fileName.endsWith('.zip') ? fileName : `${fileName}.zip`);
}
