/**
 * Generador determinístico de código QR visual de alta densidad + renderizador PNG en Canvas
 * para incrustar en PDF, DOCX y vistas previas sin dependencias externas pesadas.
 */
export function buildQrMatrix(code: string, size = 21): boolean[][] {
  const grid: boolean[][] = Array.from({ length: size }, () =>
    Array.from({ length: size }, () => false)
  );

  const drawFinder = (top: number, left: number) => {
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 7; c++) {
        const isBorder = r === 0 || r === 6 || c === 0 || c === 6;
        const isInner = r >= 2 && r <= 4 && c >= 2 && c <= 4;
        if (top + r < size && left + c < size) {
          grid[top + r][left + c] = isBorder || isInner;
        }
      }
    }
  };

  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  let hash = 2166136261;
  const input = code || 'CMJ-FLANDES';
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const inTopLeft = r < 8 && c < 8;
      const inTopRight = r < 8 && c >= size - 8;
      const inBottomLeft = r >= size - 8 && c < 8;
      if (inTopLeft || inTopRight || inBottomLeft) continue;
      if (r === 6 || c === 6) {
        grid[r][c] = (r + c) % 2 === 0;
        continue;
      }
      const mix =
        Math.imul((hash ^ (r * 73856093) ^ (c * 19349663)) >>> 0, 2654435761) >>> 0;
      grid[r][c] = (mix & 1) === 1 || (mix % 5 === 0);
    }
  }

  return grid;
}

export function renderQrPngDataUrl(code: string, pxSize = 180): string {
  if (typeof document === 'undefined') return '';
  const matrix = buildQrMatrix(code, 21);
  const canvas = document.createElement('canvas');
  canvas.width = pxSize;
  canvas.height = pxSize;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(0, 0, pxSize, pxSize);

  const margin = Math.max(6, Math.round(pxSize * 0.06));
  const cell = (pxSize - margin * 2) / matrix.length;
  ctx.fillStyle = '#0F172A';

  for (let r = 0; r < matrix.length; r++) {
    for (let c = 0; c < matrix.length; c++) {
      if (matrix[r][c]) {
        ctx.fillRect(
          Math.floor(margin + c * cell),
          Math.floor(margin + r * cell),
          Math.ceil(cell),
          Math.ceil(cell)
        );
      }
    }
  }

  return canvas.toDataURL('image/png');
}

export function pngDataUrlToUint8Array(dataUrl: string): Uint8Array | null {
  if (!dataUrl || !dataUrl.includes(',')) return null;
  try {
    const base64 = dataUrl.split(',')[1];
    const bin = atob(base64);
    const arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return arr;
  } catch {
    return null;
  }
}
