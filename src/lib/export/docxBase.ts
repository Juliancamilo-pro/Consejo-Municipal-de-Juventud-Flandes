import {
  AlignmentType,
  BorderStyle,
  Document,
  Footer,
  Header,
  ImageRun,
  Packer,
  PageNumber,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from 'docx';
import { CMJ_LOGO_SRC } from '../../components/BrandLogo';
import {
  buildCleanExportFileName,
  buildDocxSignatureBlock,
  CMJ_DOCX_LETTER_PAGE,
  type ExportSignatureContext,
} from '../exportSignatures';
import { formatBogotaDateTime } from '../formatters';
import { pngDataUrlToUint8Array, renderQrPngDataUrl } from './qrCanvas';
import type { UnifiedExportColumn } from './types';

interface DocxLogoData {
  bytes: Uint8Array;
  type: 'jpg' | 'png';
  width?: number;
  height?: number;
}

const cachedLogoBytesMap = new Map<string, DocxLogoData | null>();

function parsePngDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  if (
    bytes.length >= 24 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const width = view.getUint32(16, false);
    const height = view.getUint32(20, false);
    if (width > 0 && height > 0) return { width, height };
  }
  return null;
}

export async function fetchLogoBytes(logoSrc: string = CMJ_LOGO_SRC): Promise<DocxLogoData | null> {
  if (cachedLogoBytesMap.has(logoSrc)) return cachedLogoBytesMap.get(logoSrc) ?? null;
  try {
    const res = await fetch(logoSrc);
    if (!res.ok) {
      cachedLogoBytesMap.set(logoSrc, null);
      return null;
    }
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    const buf = await res.arrayBuffer();
    if (!buf.byteLength) {
      cachedLogoBytesMap.set(logoSrc, null);
      return null;
    }
    const bytes = new Uint8Array(buf);
    const type: 'jpg' | 'png' =
      contentType.includes('png') || logoSrc.toLowerCase().endsWith('.png') ? 'png' : 'jpg';
    const dims = type === 'png' ? parsePngDimensions(bytes) : null;
    const loaded: DocxLogoData = { bytes, type, width: dims?.width, height: dims?.height };
    cachedLogoBytesMap.set(logoSrc, loaded);
    return loaded;
  } catch {
    cachedLogoBytesMap.set(logoSrc, null);
    return null;
  }
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1800);
}

export const DOCX_CELL_BORDERS = {
  top: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
  bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
  left: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
  right: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
};

export function docxMetaRow(label: string, value: string): TableRow {
  return new TableRow({
    cantSplit: true,
    children: [
      new TableCell({
        width: { size: 32, type: WidthType.PERCENTAGE },
        shading: { fill: 'F1F5F9', type: ShadingType.CLEAR },
        verticalAlign: VerticalAlign.CENTER,
        margins: { top: 85, bottom: 85, left: 130, right: 130 },
        borders: DOCX_CELL_BORDERS,
        children: [
          new Paragraph({
            children: [
              new TextRun({
                text: label,
                bold: true,
                size: 20,
                color: '0F172A',
                font: 'Calibri',
              }),
            ],
          }),
        ],
      }),
      new TableCell({
        width: { size: 68, type: WidthType.PERCENTAGE },
        verticalAlign: VerticalAlign.CENTER,
        margins: { top: 85, bottom: 85, left: 130, right: 130 },
        borders: DOCX_CELL_BORDERS,
        children: [
          new Paragraph({
            children: [
              new TextRun({
                text: value || '—',
                size: 20,
                color: '1E293B',
                font: 'Calibri',
              }),
            ],
          }),
        ],
      }),
    ],
  });
}

export function docxSectionHeader(title: string): Paragraph {
  return new Paragraph({
    spacing: { before: 220, after: 100 },
    keepNext: true,
    border: {
      bottom: { style: BorderStyle.SINGLE, size: 6, color: '047857' },
    },
    children: [
      new TextRun({
        text: title.toUpperCase(),
        bold: true,
        size: 22,
        color: '065F46',
        font: 'Calibri',
      }),
    ],
  });
}

export function docxBodyParagraphs(text: string): Paragraph[] {
  const clean = (text || '').trim();
  if (!clean) {
    return [
      new Paragraph({
        spacing: { after: 120 },
        children: [
          new TextRun({
            text: 'Sin observaciones adicionales registradas.',
            italics: true,
            size: 21,
            color: '64748B',
            font: 'Calibri',
          }),
        ],
      }),
    ];
  }
  return clean.split(/\n/).map(
    (line) =>
      new Paragraph({
        spacing: { after: 80, line: 276 },
        children: [
          new TextRun({
            text: line || ' ',
            size: 21,
            color: '1E293B',
            font: 'Calibri',
          }),
        ],
      })
  );
}

export async function buildInstitutionalHeader(
  subtitle: string,
  options?: { watermark?: string; organizationTitle?: string }
): Promise<Header> {
  const logo = await fetchLogoBytes();
  const orgTitle =
    options?.organizationTitle || 'CONSEJO MUNICIPAL DE JUVENTUDES DE FLANDES · TOLIMA';

  const isLandscapeLogo = Boolean(logo?.width && logo?.height && logo.width > logo.height * 1.4);
  const logoTransform = logo
    ? isLandscapeLogo && logo.width && logo.height
      ? {
          width: 132,
          height: Math.max(28, Math.min(54, Math.round((132 * logo.height) / logo.width))),
        }
      : { width: 52, height: 52 }
    : { width: 52, height: 52 };
  const logoColPct = isLandscapeLogo ? 24 : 14;
  const textColPct = 100 - logoColPct;

  const headerTable = new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: {
      top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      insideHorizontal: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      insideVertical: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      bottom: { style: BorderStyle.SINGLE, size: 10, color: '047857' },
    },
    rows: [
      new TableRow({
        children: [
          new TableCell({
            width: { size: logoColPct, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            margins: { top: 40, bottom: 90, left: 0, right: 120 },
            children: logo
              ? [
                  new Paragraph({
                    children: [
                      new ImageRun({
                        data: logo.bytes,
                        type: logo.type,
                        transformation: logoTransform,
                      }),
                    ],
                  }),
                ]
              : [
                  new Paragraph({
                    children: [
                      new TextRun({
                        text: 'CMJ',
                        bold: true,
                        size: 28,
                        color: '047857',
                        font: 'Calibri',
                      }),
                    ],
                  }),
                ],
          }),
          new TableCell({
            width: { size: textColPct, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            margins: { top: 40, bottom: 90, left: 40, right: 0 },
            children: [
              new Paragraph({
                children: [
                  new TextRun({
                    text: orgTitle,
                    bold: true,
                    size: 22,
                    color: '065F46',
                    font: 'Calibri',
                  }),
                ],
              }),
              new Paragraph({
                children: [
                  new TextRun({
                    text: subtitle,
                    size: 18,
                    color: '475569',
                    font: 'Calibri',
                  }),
                ],
              }),
              ...(options?.watermark
                ? [
                    new Paragraph({
                      spacing: { before: 40 },
                      children: [
                        new TextRun({
                          text: `MARCA DE AGUA: ${options.watermark.toUpperCase()}`,
                          bold: true,
                          size: 16,
                          color: 'B91C1C',
                          font: 'Calibri',
                        }),
                      ],
                    }),
                  ]
                : []),
            ],
          }),
        ],
      }),
    ],
  });

  return new Header({ children: [headerTable] });
}

export function buildInstitutionalFooter(extraFooterText?: string): Footer {
  return new Footer({
    children: [
      new Paragraph({
        alignment: AlignmentType.CENTER,
        border: {
          top: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
        },
        spacing: { before: 80 },
        children: [
          new TextRun({
            text:
              (extraFooterText
                ? `${extraFooterText}  ·  `
                : 'Portal Oficial CMJ Flandes, Tolima  ·  ') + 'Página ',
            size: 16,
            color: '64748B',
            font: 'Calibri',
          }),
          new TextRun({
            children: [PageNumber.CURRENT],
            size: 16,
            color: '64748B',
            font: 'Calibri',
          }),
          new TextRun({
            text: ' de ',
            size: 16,
            color: '64748B',
            font: 'Calibri',
          }),
          new TextRun({
            children: [PageNumber.TOTAL_PAGES],
            size: 16,
            color: '64748B',
            font: 'Calibri',
          }),
        ],
      }),
    ],
  });
}

export function buildDocxQrBlock(qrValue: string, label = 'Verificación institucional'): Table | null {
  const dataUrl = renderQrPngDataUrl(qrValue, 160);
  const bytes = pngDataUrlToUint8Array(dataUrl);
  if (!bytes) return null;

  return new Table({
    width: { size: 100, type: WidthType.PERCENTAGE },
    borders: DOCX_CELL_BORDERS,
    rows: [
      new TableRow({
        cantSplit: true,
        children: [
          new TableCell({
            width: { size: 18, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            margins: { top: 80, bottom: 80, left: 100, right: 100 },
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new ImageRun({
                    data: bytes,
                    type: 'png',
                    transformation: { width: 64, height: 64 },
                  }),
                ],
              }),
            ],
          }),
          new TableCell({
            width: { size: 82, type: WidthType.PERCENTAGE },
            verticalAlign: VerticalAlign.CENTER,
            margins: { top: 80, bottom: 80, left: 120, right: 120 },
            children: [
              new Paragraph({
                children: [
                  new TextRun({
                    text: label.toUpperCase(),
                    bold: true,
                    size: 18,
                    color: '065F46',
                    font: 'Calibri',
                  }),
                ],
              }),
              new Paragraph({
                spacing: { before: 40 },
                children: [
                  new TextRun({
                    text: qrValue,
                    size: 17,
                    color: '334155',
                    font: 'Consolas',
                  }),
                ],
              }),
            ],
          }),
        ],
      }),
    ],
  });
}

export async function exportTabularDocxBlob(params: {
  reportTitle: string;
  subtitle?: string;
  moduleName: string;
  generatedBy?: string;
  filtersSummary?: string;
  watermark?: string;
  includeQr?: boolean;
  qrValue?: string;
  columns: UnifiedExportColumn[];
  rows: Record<string, unknown>[];
  signatures?: ExportSignatureContext | false;
  onProgress?: (pct: number) => void;
}): Promise<Blob> {
  const header = await buildInstitutionalHeader(`Módulo: ${params.moduleName}`, {
    watermark: params.watermark,
  });
  const footer = buildInstitutionalFooter();
  const nowStr = formatBogotaDateTime(new Date().toISOString());

  const children: Array<Paragraph | Table> = [
    new Paragraph({
      spacing: { before: 80, after: 60 },
      children: [
        new TextRun({
          text: params.reportTitle,
          bold: true,
          size: 28,
          color: '0F172A',
          font: 'Calibri',
        }),
      ],
    }),
    new Paragraph({
      spacing: { after: 140 },
      children: [
        new TextRun({
          text: `${params.subtitle ? `${params.subtitle} · ` : ''}Generado: ${nowStr}${
            params.generatedBy ? ` · Por: ${params.generatedBy}` : ''
          } · Registros: ${params.rows.length}${
            params.filtersSummary ? ` · Filtros: ${params.filtersSummary}` : ''
          }`,
          size: 18,
          color: '475569',
          font: 'Calibri',
        }),
      ],
    }),
  ];

  const colCount = Math.max(1, params.columns.length);
  const colWidthPct = Math.floor(100 / colCount);

  const tableRows: TableRow[] = [
    new TableRow({
      tableHeader: true,
      cantSplit: true,
      children: params.columns.map(
        (col) =>
          new TableCell({
            width: { size: colWidthPct, type: WidthType.PERCENTAGE },
            shading: { fill: '047857', type: ShadingType.CLEAR },
            verticalAlign: VerticalAlign.CENTER,
            margins: { top: 80, bottom: 80, left: 80, right: 80 },
            borders: DOCX_CELL_BORDERS,
            children: [
              new Paragraph({
                alignment:
                  col.align === 'right'
                    ? AlignmentType.RIGHT
                    : col.align === 'center'
                    ? AlignmentType.CENTER
                    : AlignmentType.LEFT,
                children: [
                  new TextRun({
                    text: col.header,
                    bold: true,
                    size: 18,
                    color: 'FFFFFF',
                    font: 'Calibri',
                  }),
                ],
              }),
            ],
          })
      ),
    }),
  ];

  for (let i = 0; i < params.rows.length; i++) {
    const row = params.rows[i];
    const fill = i % 2 === 1 ? 'F8FAFC' : 'FFFFFF';
    tableRows.push(
      new TableRow({
        cantSplit: true,
        children: params.columns.map((col) => {
          const raw = row[col.key];
          const str = raw === null || raw === undefined || raw === '' ? '—' : String(raw);
          return new TableCell({
            width: { size: colWidthPct, type: WidthType.PERCENTAGE },
            shading: { fill, type: ShadingType.CLEAR },
            verticalAlign: VerticalAlign.CENTER,
            margins: { top: 65, bottom: 65, left: 80, right: 80 },
            borders: DOCX_CELL_BORDERS,
            children: [
              new Paragraph({
                alignment:
                  col.align === 'right'
                    ? AlignmentType.RIGHT
                    : col.align === 'center'
                    ? AlignmentType.CENTER
                    : AlignmentType.LEFT,
                children: [
                  new TextRun({
                    text: str,
                    size: 17,
                    color: '1E293B',
                    font: 'Calibri',
                  }),
                ],
              }),
            ],
          });
        }),
      })
    );
    if (i % 150 === 149) {
      params.onProgress?.(Math.min(85, Math.round(((i + 1) / params.rows.length) * 85)));
      await new Promise((r) => window.setTimeout(r, 0));
    }
  }

  children.push(
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: tableRows,
    })
  );

  if (params.includeQr && params.qrValue) {
    const qrTbl = buildDocxQrBlock(params.qrValue);
    if (qrTbl) {
      children.push(new Paragraph({ spacing: { before: 140 }, children: [] }));
      children.push(qrTbl);
    }
  }

  if (params.signatures !== false) {
    children.push(
      ...buildDocxSignatureBlock(params.signatures || { scope: 'cmj', title: 'Firmas Institucionales' })
    );
  }

  const doc = new Document({
    sections: [
      {
        properties: { page: CMJ_DOCX_LETTER_PAGE },
        headers: { default: header },
        footers: { default: footer },
        children,
      },
    ],
  });

  params.onProgress?.(95);
  const blob = await Packer.toBlob(doc);
  params.onProgress?.(100);
  return blob;
}

export async function exportTabularDocx(params: {
  fileType: string;
  fileDetail?: string;
  reportTitle: string;
  subtitle?: string;
  moduleName: string;
  generatedBy?: string;
  filtersSummary?: string;
  watermark?: string;
  includeQr?: boolean;
  qrValue?: string;
  columns: UnifiedExportColumn[];
  rows: Record<string, unknown>[];
  signatures?: ExportSignatureContext | false;
  onProgress?: (pct: number) => void;
}): Promise<void> {
  const blob = await exportTabularDocxBlob(params);
  const fileName = buildCleanExportFileName(params.fileType, 'docx', params.fileDetail);
  triggerBlobDownload(blob, fileName);
}
