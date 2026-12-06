import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { CMJ_LOGO_SRC } from '../../components/BrandLogo';
import {
  mapSignaturesToInstitutionalSlots,
  type InstitutionalSignatureSlot,
} from '../actasLogic';
import {
  buildCleanExportFileName,
  resolveExportSignatories,
  type ExportSignatureContext,
} from '../exportSignatures';
import { formatBogotaDateTime } from '../formatters';
import { triggerBlobDownload } from './docxBase';
import { renderQrPngDataUrl } from './qrCanvas';
import type { UnifiedExportColumn, UnifiedRichSection } from './types';

interface RasterizedLogo {
  dataUrl: string;
  width: number;
  height: number;
}

let cachedPdfLogo: RasterizedLogo | null | undefined;

async function fetchRasterizedLogoPng(): Promise<RasterizedLogo | null> {
  if (cachedPdfLogo !== undefined) return cachedPdfLogo;
  if (typeof document === 'undefined') {
    cachedPdfLogo = null;
    return null;
  }
  try {
    const result = await new Promise<RasterizedLogo | null>((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      const timer = window.setTimeout(() => resolve(null), 2500);
      img.onload = () => {
        window.clearTimeout(timer);
        try {
          const natW = img.naturalWidth || 320;
          const natH = img.naturalHeight || 96;
          const targetW = Math.min(520, Math.max(160, natW));
          const targetH = Math.max(48, Math.round((targetW * natH) / natW));
          const canvas = document.createElement('canvas');
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext('2d');
          if (!ctx) return resolve(null);
          ctx.clearRect(0, 0, targetW, targetH);
          ctx.drawImage(img, 0, 0, targetW, targetH);
          resolve({
            dataUrl: canvas.toDataURL('image/png'),
            width: natW,
            height: natH,
          });
        } catch {
          resolve(null);
        }
      };
      img.onerror = () => {
        window.clearTimeout(timer);
        resolve(null);
      };
      img.src = CMJ_LOGO_SRC;
    });
    cachedPdfLogo = result;
    return result;
  } catch {
    cachedPdfLogo = null;
    return null;
  }
}

function drawInstitutionalBanner(
  doc: jsPDF,
  logo: RasterizedLogo | null,
  params: {
    moduleName: string;
    reportTitle: string;
    subtitle?: string;
    generatedBy?: string;
    filtersSummary?: string;
    organizationTitle?: string;
    headerSubtitle?: string;
  }
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const centerX = pageWidth / 2;
  const margin = 14;

  // Tricolor top stripe
  const stripeW = pageWidth - margin * 2;
  doc.setFillColor(252, 209, 22);
  doc.rect(margin, 10, stripeW * 0.5, 1.5, 'F');
  doc.setFillColor(0, 56, 147);
  doc.rect(margin + stripeW * 0.5, 10, stripeW * 0.25, 1.5, 'F');
  doc.setFillColor(206, 17, 38);
  doc.rect(margin + stripeW * 0.75, 10, stripeW * 0.25, 1.5, 'F');

  // Centered institutional logo preserving aspect ratio
  let cursorY = 14;
  if (logo) {
    try {
      const ratio = logo.width / Math.max(1, logo.height);
      const maxH = 16;
      const maxW = 54;
      let drawW = maxH * ratio;
      let drawH = maxH;
      if (drawW > maxW) {
        drawW = maxW;
        drawH = maxW / ratio;
      }
      doc.addImage(logo.dataUrl, 'PNG', centerX - drawW / 2, cursorY, drawW, drawH);
      cursorY += drawH + 3.5;
    } catch {
      doc.setFillColor(4, 120, 87);
      doc.roundedRect(centerX - 7, cursorY, 14, 14, 2, 2, 'F');
      cursorY += 17;
    }
  } else {
    doc.setFillColor(4, 120, 87);
    doc.roundedRect(centerX - 7, cursorY, 14, 14, 2, 2, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text('CMJ', centerX, cursorY + 8.5, { align: 'center' });
    cursorY += 17;
  }

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(6, 95, 70);
  doc.text(
    params.organizationTitle || 'CONSEJO MUNICIPAL DE JUVENTUDES DE FLANDES · TOLIMA',
    centerX,
    cursorY,
    { align: 'center' }
  );
  cursorY += 4.5;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.setTextColor(71, 85, 105);
  doc.text(
    params.headerSubtitle ||
      `Ley Estatutaria 1622 de 2013 y Ley 1885 de 2018 · Módulo: ${params.moduleName}`,
    centerX,
    cursorY,
    { align: 'center' }
  );
  cursorY += 4;

  doc.setFontSize(7.5);
  const nowStr = formatBogotaDateTime(new Date().toISOString());
  doc.text(
    `Generado: ${nowStr}${params.generatedBy ? ` · Por: ${params.generatedBy}` : ''}`,
    centerX,
    cursorY,
    { align: 'center' }
  );
  cursorY += 3;

  // Divider
  doc.setDrawColor(4, 120, 87);
  doc.setLineWidth(0.5);
  doc.line(margin, cursorY, pageWidth - margin, cursorY);

  // Centered title block
  let y = cursorY + 6.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13.5);
  doc.setTextColor(15, 23, 42);
  const titleLines = doc.splitTextToSize(params.reportTitle, pageWidth - margin * 2);
  doc.text(titleLines, centerX, y, { align: 'center' });
  y += titleLines.length * 5.6;

  if (params.subtitle) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(51, 65, 85);
    const subLines = doc.splitTextToSize(params.subtitle, pageWidth - margin * 2);
    doc.text(subLines, centerX, y, { align: 'center' });
    y += subLines.length * 4.2 + 1;
  }

  if (params.filtersSummary) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    const filterLines = doc.splitTextToSize(
      `Filtros aplicados: ${params.filtersSummary}`,
      pageWidth - margin * 2
    );
    doc.text(filterLines, centerX, y, { align: 'center' });
    y += filterLines.length * 3.8 + 1.5;
  }

  return y + 2;
}

function applyFootersAndWatermarks(
  doc: jsPDF,
  watermark?: string,
  footerLabel = 'Consejo Municipal de Juventudes de Flandes, Tolima · Documento Oficial'
) {
  const totalPages = doc.getNumberOfPages();
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;

  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);

    if (watermark && watermark.trim()) {
      doc.saveGraphicsState();
      try {
        const GStateCtor = (doc as unknown as { GState?: new (opts: { opacity: number }) => unknown })
          .GState;
        if (GStateCtor) {
          doc.setGState(new GStateCtor({ opacity: 0.11 }));
        }
      } catch {
        // Fallback color lightness
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(44);
      doc.setTextColor(185, 28, 28);
      doc.text(watermark.trim().toUpperCase(), pageWidth / 2, pageHeight / 2 + 12, {
        align: 'center',
        angle: 34,
      });
      doc.restoreGraphicsState();
    }

    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.25);
    doc.line(margin, pageHeight - 13, pageWidth - margin, pageHeight - 13);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(footerLabel, margin, pageHeight - 8.5);
    doc.text(`Página ${p} de ${totalPages}`, pageWidth - margin, pageHeight - 8.5, {
      align: 'right',
    });
  }
}

function appendQrAndSignatures(
  doc: jsPDF,
  startY: number,
  options: {
    includeQr?: boolean;
    qrValue?: string;
    qrLabel?: string;
    signatures?: ExportSignatureContext | false;
  }
): number {
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;
  let y = startY;

  const sigCtx = typeof options.signatures === 'object' ? options.signatures : null;
  const hasActaSignatures = Boolean(sigCtx && Array.isArray(sigCtx.signatures));
  const completion =
    sigCtx && hasActaSignatures
      ? mapSignaturesToInstitutionalSlots({
          scope: sigCtx.scope,
          commissionId: sigCtx.commissionId,
          requiredSignatoryRoles: sigCtx.requiredSignatoryRoles,
          signatures: sigCtx.signatures,
          roleTerms: sigCtx.roleTerms,
          publicCouncilors: sigCtx.publicCouncilors,
          commissions: sigCtx.commissions,
        })
      : null;

  const signatories: InstitutionalSignatureSlot[] =
    options.signatures === false
      ? []
      : completion
        ? completion.slots
        : resolveExportSignatories(options.signatures || { scope: 'cmj' }).map((s) => ({
            key: s.key,
            roleLabel: s.signatureLabel,
            signatureTitle: s.signatureLabel,
            assignedHolderName: s.fullName,
            holderAssigned: Boolean(s.fullName),
            status: 'pendiente',
            signedByName: '',
            signedByRole: '',
            signedAt: '',
            hash: '',
            observation: undefined,
          }));

  const neededHeight =
    (options.includeQr && options.qrValue ? 30 : 0) + (signatories.length > 0 ? 48 : 0);

  if (neededHeight > 0 && y + neededHeight > pageHeight - 18) {
    doc.addPage();
    y = 20;
  }

  if (options.includeQr && options.qrValue) {
    const qrUrl = renderQrPngDataUrl(options.qrValue, 160);
    doc.setDrawColor(203, 213, 225);
    doc.setFillColor(248, 250, 252);
    doc.roundedRect(margin, y, pageWidth - margin * 2, 23, 2, 2, 'FD');
    if (qrUrl) {
      doc.addImage(qrUrl, 'PNG', margin + 3, y + 2.5, 18, 18);
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(6, 95, 70);
    doc.text(
      (options.qrLabel || 'CÓDIGO DE VERIFICACIÓN INSTITUCIONAL').toUpperCase(),
      margin + 24,
      y + 7.5
    );
    doc.setFont('courier', 'normal');
    doc.setFontSize(7.2);
    doc.setTextColor(51, 65, 85);
    const qrLines = doc.splitTextToSize(options.qrValue, pageWidth - margin * 2 - 28);
    doc.text(qrLines, margin + 24, y + 12.5);
    y += 27;
  }

  if (signatories.length > 0) {
    y += 4;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(6, 95, 70);
    const heading = (
      typeof options.signatures === 'object' && options.signatures?.title
        ? options.signatures.title
        : 'FIRMAS INSTITUCIONALES'
    ).toUpperCase();
    doc.text(
      completion
        ? `${heading} (${completion.completedCount} DE ${completion.requiredCount} FIRMAS COMPLETADAS)`
        : heading,
      margin,
      y
    );
    y += 5;

    const count = signatories.length;
    const availW = pageWidth - margin * 2;
    const gap = 6;
    const slotW = (availW - gap * (count - 1)) / count;
    const boxH = 34;

    signatories.forEach((slot, idx) => {
      const x = margin + idx * (slotW + gap);
      const centerX = x + slotW / 2;
      const lineY = y + 20;

      if (slot.status === 'firmado') {
        doc.setFillColor(240, 253, 244);
        doc.setDrawColor(167, 243, 208);
        doc.roundedRect(x, y, slotW, boxH, 2, 2, 'FD');

        // Distintivo superior "FIRMADO DIGITALMENTE"
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.5);
        doc.setTextColor(4, 120, 87);
        doc.text('FIRMADO DIGITALMENTE', centerX, y + 4.5, { align: 'center' });

        // Trazo vectorial manuscrito sutil sobre la línea
        doc.setDrawColor(6, 95, 70);
        doc.setLineWidth(0.35);
        const sx = x + slotW * 0.2;
        const sw = slotW * 0.6;
        doc.lines(
          [
            [sw * 0.25, -4],
            [sw * 0.25, 3.5],
            [sw * 0.25, -3],
            [sw * 0.25, 2],
          ],
          sx,
          y + 11.5
        );

        // Nombre cursivo como firma sobre la línea
        doc.setFont('times', 'bolditalic');
        doc.setFontSize(10);
        doc.setTextColor(15, 23, 42);
        const signedLines = doc.splitTextToSize(slot.signedByName, slotW - 6);
        doc.text(signedLines[0] || slot.signedByName, centerX, y + 17.5, {
          align: 'center',
        });

        doc.setDrawColor(4, 120, 87);
        doc.setLineWidth(0.45);
        doc.line(x + 4, lineY, x + slotW - 4, lineY);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(15, 23, 42);
        const titleLine = doc.splitTextToSize(slot.signatureTitle, slotW - 6)[0] || slot.signatureTitle;
        doc.text(titleLine, centerX, lineY + 4, { align: 'center' });

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.6);
        doc.setTextColor(51, 65, 85);
        const metaText = `${slot.hash ? `Sello: ${slot.hash.slice(0, 8)}` : ''} · ${
          slot.signedAt ? formatBogotaDateTime(slot.signedAt) : ''
        }`;
        const metaLine = doc.splitTextToSize(metaText, slotW - 6)[0] || metaText;
        doc.text(metaLine, centerX, lineY + 8, { align: 'center' });
      } else if (slot.status === 'rechazado') {
        doc.setFillColor(254, 242, 242);
        doc.setDrawColor(254, 202, 202);
        doc.roundedRect(x, y, slotW, boxH, 2, 2, 'FD');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.8);
        doc.setTextColor(185, 28, 28);
        doc.text('RECHAZADO / OBSERVADO', centerX, y + 7, { align: 'center' });

        doc.setDrawColor(185, 28, 28);
        doc.setLineWidth(0.35);
        doc.line(x + 4, lineY, x + slotW - 4, lineY);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(15, 23, 42);
        const titleLine = doc.splitTextToSize(slot.signatureTitle, slotW - 6)[0] || slot.signatureTitle;
        doc.text(titleLine, centerX, lineY + 4, { align: 'center' });

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(6.8);
        doc.setTextColor(127, 29, 29);
        const rejName = slot.signedByName || slot.assignedHolderName || '';
        const rejLine = doc.splitTextToSize(rejName, slotW - 6)[0] || rejName;
        doc.text(rejLine, centerX, lineY + 8, { align: 'center' });
      } else {
        doc.setFillColor(248, 250, 252);
        doc.setDrawColor(203, 213, 225);
        doc.roundedRect(x, y, slotW, boxH, 2, 2, 'FD');

        doc.setFont('helvetica', 'italic');
        doc.setFontSize(7);
        doc.setTextColor(100, 116, 139);
        doc.text('Pendiente de firma', centerX, y + 12, { align: 'center' });

        doc.setDrawColor(100, 116, 139);
        doc.setLineWidth(0.3);
        doc.line(x + 4, lineY, x + slotW - 4, lineY);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.5);
        doc.setTextColor(15, 23, 42);
        const titleLine = doc.splitTextToSize(slot.signatureTitle, slotW - 6)[0] || slot.signatureTitle;
        doc.text(titleLine, centerX, lineY + 4, { align: 'center' });

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(7);
        doc.setTextColor(71, 85, 105);
        const holderText = slot.assignedHolderName || 'Cargo por asignar en Mesa';
        const holderLine = doc.splitTextToSize(holderText, slotW - 6)[0] || holderText;
        doc.text(holderLine, centerX, lineY + 8, { align: 'center' });
      }
    });

    y += boxH + 4;
  }

  return y;
}

export async function buildTabularPdfBlob(params: {
  reportTitle: string;
  subtitle?: string;
  moduleName: string;
  generatedBy?: string;
  filtersSummary?: string;
  watermark?: string;
  includeQr?: boolean;
  qrValue?: string;
  qrLabel?: string;
  columns: UnifiedExportColumn[];
  rows: Record<string, unknown>[];
  totalsRow?: Record<string, unknown>;
  kpis?: { label: string; value: string | number }[];
  signatures?: ExportSignatureContext | false;
  onProgress?: (pct: number) => void;
}): Promise<Blob> {
  params.onProgress?.(10);
  const logoPng = await fetchRasterizedLogoPng();
  const landscape = params.columns.length >= 6;
  const doc = new jsPDF({
    orientation: landscape ? 'landscape' : 'portrait',
    unit: 'mm',
    format: 'letter',
  });

  let y = drawInstitutionalBanner(doc, logoPng, params);

  if (params.kpis && params.kpis.length > 0) {
    const kpiLine = params.kpis.map((k) => `${k.label}: ${k.value}`).join('   |   ');
    doc.setFillColor(236, 253, 245);
    doc.setDrawColor(167, 243, 208);
    const pageWidth = doc.internal.pageSize.getWidth();
    doc.roundedRect(14, y, pageWidth - 28, 8.5, 1.5, 1.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.setTextColor(6, 95, 70);
    doc.text(kpiLine.slice(0, 140), 17, y + 5.5);
    y += 11.5;
  }

  params.onProgress?.(35);

  const head = [params.columns.map((c) => c.header)];
  const body: string[][] = [];
  for (let i = 0; i < params.rows.length; i++) {
    const row = params.rows[i];
    body.push(
      params.columns.map((c) => {
        const v = row[c.key];
        if (v === undefined || v === null || v === '') return '—';
        if (typeof v === 'number' && c.type === 'currency') {
          return `$${v.toLocaleString('es-CO')}`;
        }
        if (typeof v === 'number' && c.type === 'percent') {
          const pct = v <= 1 && v > 0 ? Math.round(v * 1000) / 10 : v;
          return `${pct}%`;
        }
        return String(v);
      })
    );
    if (i % 300 === 299) {
      params.onProgress?.(Math.min(75, 35 + Math.round(((i + 1) / params.rows.length) * 40)));
      await new Promise((r) => window.setTimeout(r, 0));
    }
  }

  if (params.totalsRow) {
    body.push(
      params.columns.map((c) => {
        const v = params.totalsRow?.[c.key];
        return v === undefined || v === null ? '' : String(v);
      })
    );
  }

  const columnStyles: Record<number, { halign?: 'left' | 'center' | 'right' }> = {};
  params.columns.forEach((c, idx) => {
    const align =
      c.align ||
      (c.type === 'integer' || c.type === 'number' || c.type === 'currency'
        ? 'right'
        : c.type === 'percent' || c.type === 'date'
        ? 'center'
        : 'left');
    columnStyles[idx] = { halign: align };
  });

  autoTable(doc, {
    startY: y,
    head,
    body,
    margin: { left: 14, right: 14, bottom: 18 },
    styles: {
      font: 'helvetica',
      fontSize: params.columns.length > 8 ? 7 : 8,
      cellPadding: 2.2,
      textColor: [30, 41, 59],
      lineColor: [203, 213, 225],
      lineWidth: 0.2,
      overflow: 'linebreak',
    },
    headStyles: {
      fillColor: [4, 120, 87],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      fontSize: params.columns.length > 8 ? 7.2 : 8.2,
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles,
    didParseCell: (hookData) => {
      if (params.totalsRow && hookData.section === 'body' && hookData.row.index === body.length - 1) {
        hookData.cell.styles.fillColor = [236, 253, 245];
        hookData.cell.styles.fontStyle = 'bold';
        hookData.cell.styles.textColor = [6, 95, 70];
      }
    },
  });

  const finalY =
    ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) + 6;
  appendQrAndSignatures(doc, finalY, {
    includeQr: params.includeQr,
    qrValue: params.qrValue || `CMJ-FLANDES | ${params.reportTitle}`,
    qrLabel: params.qrLabel,
    signatures: params.signatures,
  });

  applyFootersAndWatermarks(doc, params.watermark);
  params.onProgress?.(100);
  return doc.output('blob');
}

export async function exportStyledPdf(params: {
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
  qrLabel?: string;
  columns: UnifiedExportColumn[];
  rows: Record<string, unknown>[];
  totalsRow?: Record<string, unknown>;
  kpis?: { label: string; value: string | number }[];
  signatures?: ExportSignatureContext | false;
  onProgress?: (pct: number) => void;
}): Promise<void> {
  const blob = await buildTabularPdfBlob(params);
  const fileName = buildCleanExportFileName(params.fileType, 'pdf', params.fileDetail);
  triggerBlobDownload(blob, fileName);
}

export async function buildRichDocumentPdfBlob(params: {
  reportTitle: string;
  subtitle?: string;
  moduleName: string;
  generatedBy?: string;
  filtersSummary?: string;
  watermark?: string;
  includeQr?: boolean;
  qrValue?: string;
  qrLabel?: string;
  organizationTitle?: string;
  headerSubtitle?: string;
  footerLabel?: string;
  stampText?: string;
  sections: UnifiedRichSection[];
  signatures?: ExportSignatureContext | false;
  onProgress?: (pct: number) => void;
}): Promise<Blob> {
  params.onProgress?.(15);
  const logoPng = await fetchRasterizedLogoPng();
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'letter' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 14;

  let y = drawInstitutionalBanner(doc, logoPng, params);

  for (const section of params.sections) {
    if (y > pageHeight - 30) {
      doc.addPage();
      y = 20;
    }

    if (section.title) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(10);
      doc.setTextColor(6, 95, 70);
      doc.text(section.title.toUpperCase(), margin, y);
      doc.setDrawColor(4, 120, 87);
      doc.setLineWidth(0.35);
      doc.line(margin, y + 1.5, pageWidth - margin, y + 1.5);
      y += 6.5;
    }

    if (section.metaPairs && section.metaPairs.length > 0) {
      autoTable(doc, {
        startY: y,
        body: section.metaPairs.map((p) => [p.label, p.value || '—']),
        margin: { left: margin, right: margin, bottom: 18 },
        theme: 'grid',
        styles: { font: 'helvetica', fontSize: 8.5, cellPadding: 2.2, textColor: [30, 41, 59] },
        columnStyles: {
          0: { cellWidth: 46, fontStyle: 'bold', fillColor: [241, 245, 249] },
          1: { cellWidth: 'auto' },
        },
      });
      y =
        ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) + 5;
    }

    if (section.paragraphs && section.paragraphs.length > 0) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(30, 41, 59);
      for (const pText of section.paragraphs) {
        const lines = doc.splitTextToSize(pText || ' ', pageWidth - margin * 2);
        for (const line of lines) {
          if (y > pageHeight - 20) {
            doc.addPage();
            y = 20;
          }
          doc.text(line, margin, y);
          y += 4.6;
        }
        y += 1.6;
      }
    }

    if (section.table && section.table.headers.length > 0) {
      autoTable(doc, {
        startY: y,
        head: [section.table.headers],
        body: section.table.rows.map((r) => r.map((c) => String(c ?? '—'))),
        margin: { left: margin, right: margin, bottom: 18 },
        styles: { font: 'helvetica', fontSize: 8, cellPadding: 2, textColor: [30, 41, 59] },
        headStyles: { fillColor: [4, 120, 87], textColor: [255, 255, 255], fontStyle: 'bold' },
        alternateRowStyles: { fillColor: [248, 250, 252] },
      });
      y =
        ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) + 5;
    }
  }

  if (params.stampText) {
    if (y > pageHeight - 36) {
      doc.addPage();
      y = 20;
    }
    doc.setDrawColor(4, 120, 87);
    doc.setLineWidth(0.6);
    doc.roundedRect(pageWidth - margin - 56, y, 56, 16, 2, 2, 'S');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(6, 95, 70);
    doc.text(params.stampText.slice(0, 60), pageWidth - margin - 28, y + 9, {
      align: 'center',
      maxWidth: 50,
    });
    y += 18;
  }

  appendQrAndSignatures(doc, y + 2, {
    includeQr: params.includeQr,
    qrValue: params.qrValue,
    qrLabel: params.qrLabel,
    signatures: params.signatures,
  });

  applyFootersAndWatermarks(doc, params.watermark, params.footerLabel);
  params.onProgress?.(100);
  return doc.output('blob');
}

export async function exportRichDocumentPdf(params: {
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
  qrLabel?: string;
  organizationTitle?: string;
  headerSubtitle?: string;
  footerLabel?: string;
  stampText?: string;
  sections: UnifiedRichSection[];
  signatures?: ExportSignatureContext | false;
  onProgress?: (pct: number) => void;
}): Promise<void> {
  const blob = await buildRichDocumentPdfBlob(params);
  const fileName = buildCleanExportFileName(params.fileType, 'pdf', params.fileDetail);
  triggerBlobDownload(blob, fileName);
}
