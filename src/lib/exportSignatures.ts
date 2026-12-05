import {
  AlignmentType,
  BorderStyle,
  Paragraph,
  Table,
  TableCell,
  TableRow,
  TextRun,
  VerticalAlign,
  WidthType,
} from 'docx';
import type ExcelJS from 'exceljs';
import type { ActaSignature, Commission, PublicCouncilor, RoleTerm } from '../types/cmj';
import { mapSignaturesToInstitutionalSlots } from './actasLogic';
import { formatBogotaDateTime } from './formatters';

export type ExportSignatureScope = 'cmj' | 'commission';

export interface ExportSignatureContext {
  scope?: ExportSignatureScope;
  commissionId?: string;
  roleTerms?: RoleTerm[];
  publicCouncilors?: PublicCouncilor[];
  commissions?: Commission[];
  title?: string;
  signatures?: ActaSignature[];
  requiredSignatoryRoles?: string[];
}

export interface ResolvedSignatory {
  key: 'presidente' | 'vicepresidente' | 'secretario' | 'coordinador' | 'representante_legal';
  signatureLabel: string;
  fullName: string;
  subLabel?: string;
}

/**
 * Tamaño Carta (Letter: 8.5 in x 11 in) con márgenes de 2.5 cm (~1418 twips) para docx.
 */
export const CMJ_DOCX_LETTER_PAGE = {
  size: {
    width: 12240,
    height: 15840,
  },
  margin: {
    top: 1418,
    bottom: 1418,
    left: 1418,
    right: 1418,
    header: 709,
    footer: 709,
  },
};

export function sanitizeExportPart(raw: string, fallback = 'Documento'): string {
  const cleaned = String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
  return cleaned || fallback;
}

export function buildCleanExportFileName(
  tipo: string,
  ext: 'docx' | 'xlsx' | 'csv' | 'pdf' | 'zip',
  detail?: string
): string {
  const dateTag = new Date().toISOString().slice(0, 10);
  const typePart = sanitizeExportPart(tipo, 'Reporte');
  const detailPart = detail ? `_${sanitizeExportPart(detail, '').slice(0, 28)}` : '';
  return `CMJ-Flandes_${typePart}${detailPart}_${dateTag}.${ext}`;
}

const KNOWN_FEMALE_FIRST_NAMES = new Set([
  'adriana', 'alejandra', 'amparo', 'ana', 'andrea', 'angela', 'angie', 'antonia',
  'aracelly', 'beatriz', 'betsy', 'camila', 'carolina', 'carmen', 'catalina', 'catherin',
  'clara', 'claudia', 'clemencia', 'consuelo', 'daniela', 'danna', 'darly', 'dayana',
  'diana', 'doris', 'elena', 'erika', 'esperanza', 'estefania', 'evelyn', 'fernanda',
  'gabriela', 'gina', 'giselle', 'gloria', 'heidy', 'ingrid', 'irene', 'isabela',
  'isabella', 'jazmin', 'jenny', 'jessica', 'johana', 'johanna', 'juana', 'juliana',
  'karen', 'karol', 'katerin', 'katherine', 'katherin', 'keila', 'kelly', 'kerly',
  'lady', 'laura', 'leidy', 'lina', 'lizeth', 'lorena', 'lucia', 'luisa', 'manuela',
  'maria', 'mariana', 'marisol', 'marta', 'martha', 'michelle', 'milena', 'monica',
  'nadia', 'natalia', 'nelsy', 'nicol', 'nicolle', 'nury', 'olga', 'paola', 'patricia',
  'paula', 'pilar', 'rocio', 'rosa', 'ruby', 'salome', 'sandra', 'sara', 'sharick',
  'silvia', 'sofia', 'tatiana', 'valentina', 'valeria', 'vanesa', 'vanessa', 'victoria',
  'viviana', 'wendy', 'ximena', 'yaritza', 'yesenia', 'yesica', 'yuliana', 'yulieth',
  'yuri', 'zulma',
]);

const KNOWN_MALE_A_NAMES = new Set([
  'joshua', 'luca', 'nicola', 'mustafa', 'borja', 'noah',
]);

function inferIsFeminine(fullName?: string, cargoDeclarado?: string): boolean | null {
  const cargo = String(cargoDeclarado || '').toLowerCase();
  if (
    cargo.includes('presidenta') ||
    cargo.includes('vicepresidenta') ||
    cargo.includes('secretaria') ||
    cargo.includes('coordinadora')
  ) {
    return true;
  }
  if (
    cargo.includes('presidente') ||
    cargo.includes('vicepresidente') ||
    cargo.includes('secretario') ||
    cargo.includes('coordinador')
  ) {
    return false;
  }

  const first = String(fullName || '')
    .trim()
    .split(/\s+/)[0]
    ?.toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');

  if (!first) return null;
  if (KNOWN_FEMALE_FIRST_NAMES.has(first)) return true;
  if (KNOWN_MALE_A_NAMES.has(first)) return false;
  if (first.endsWith('a') && first.length >= 3) return true;
  return false;
}

function findActiveHolder(
  roleLabel: 'Presidente' | 'Vicepresidente' | 'Secretario' | 'Coordinador de Comisión',
  options: ExportSignatureContext
): { fullName: string; cargoDeclarado?: string } {
  const terms = options.roleTerms || [];
  const councilors = options.publicCouncilors || [];
  const commissions = options.commissions || [];

  if (roleLabel === 'Coordinador de Comisión') {
    const comm = options.commissionId
      ? commissions.find((c) => c.id === options.commissionId)
      : undefined;

    if (comm?.coordinatorUid) {
      const cProfile = councilors.find((c) => c.uid === comm.coordinatorUid && c.active);
      if (cProfile) {
        return { fullName: cProfile.fullName, cargoDeclarado: cProfile.cargoDeclarado };
      }
    }

    const matchingTerm = terms.find(
      (t) =>
        t.status === 'vigente' &&
        t.roleLabel === 'Coordinador de Comisión' &&
        (!options.commissionId || t.commissionId === options.commissionId)
    );
    if (matchingTerm?.councilorName) {
      const cProfile = councilors.find((c) => c.uid === matchingTerm.councilorUid);
      return {
        fullName: matchingTerm.councilorName,
        cargoDeclarado: cProfile?.cargoDeclarado,
      };
    }

    if (comm?.coordinatorName && !/por asignar/i.test(comm.coordinatorName)) {
      const cProfile = councilors.find(
        (c) => c.fullName.trim().toLowerCase() === comm.coordinatorName.trim().toLowerCase()
      );
      return {
        fullName: comm.coordinatorName,
        cargoDeclarado: cProfile?.cargoDeclarado,
      };
    }

    return { fullName: '' };
  }

  const activeTerm = terms.find((t) => t.status === 'vigente' && t.roleLabel === roleLabel);
  if (activeTerm?.councilorName) {
    const cProfile = councilors.find((c) => c.uid === activeTerm.councilorUid);
    return {
      fullName: activeTerm.councilorName,
      cargoDeclarado: cProfile?.cargoDeclarado,
    };
  }

  const activeCouncilor = councilors.find((c) => c.active && c.roleLabel === roleLabel);
  if (activeCouncilor?.fullName) {
    return {
      fullName: activeCouncilor.fullName,
      cargoDeclarado: activeCouncilor.cargoDeclarado,
    };
  }

  return { fullName: '' };
}

export function resolveExportSignatories(
  options: ExportSignatureContext = {}
): ResolvedSignatory[] {
  const scope: ExportSignatureScope =
    options.scope || (options.commissionId ? 'commission' : 'cmj');

  if (scope === 'commission') {
    const coord = findActiveHolder('Coordinador de Comisión', options);
    const coordFem = inferIsFeminine(coord.fullName, coord.cargoDeclarado) === true;

    const pres = findActiveHolder('Presidente', options);

    return [
      {
        key: 'coordinador',
        signatureLabel: coordFem ? 'Firma de la Coordinadora' : 'Firma del Coordinador',
        fullName: coord.fullName,
      },
      {
        key: 'representante_legal',
        signatureLabel: 'Firma del Representante Legal',
        fullName: pres.fullName,
      },
    ];
  }

  const pres = findActiveHolder('Presidente', options);
  const vice = findActiveHolder('Vicepresidente', options);
  const sec = findActiveHolder('Secretario', options);

  const presFem = inferIsFeminine(pres.fullName, pres.cargoDeclarado) === true;
  const viceFem = inferIsFeminine(vice.fullName, vice.cargoDeclarado) === true;
  const secFem = inferIsFeminine(sec.fullName, sec.cargoDeclarado) === true;

  return [
    {
      key: 'presidente',
      signatureLabel: presFem ? 'Firma de la Presidenta' : 'Firma del Presidente',
      fullName: pres.fullName,
    },
    {
      key: 'vicepresidente',
      signatureLabel: viceFem ? 'Firma de la Vicepresidenta' : 'Firma del Vicepresidente',
      fullName: vice.fullName,
    },
    {
      key: 'secretario',
      signatureLabel: secFem ? 'Firma de la Secretaria' : 'Firma del Secretario',
      fullName: sec.fullName,
    },
  ];
}

const NO_CELL_BORDERS = {
  top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  bottom: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
  right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
};

export function buildDocxSignatureBlock(
  options: ExportSignatureContext = {}
): Array<Paragraph | Table> {
  const hasDigitalMap = Array.isArray(options.signatures);
  const completion = hasDigitalMap
    ? mapSignaturesToInstitutionalSlots({
        scope: options.scope,
        commissionId: options.commissionId,
        requiredSignatoryRoles: options.requiredSignatoryRoles,
        signatures: options.signatures,
        roleTerms: options.roleTerms,
        publicCouncilors: options.publicCouncilors,
        commissions: options.commissions,
      })
    : null;

  const signatories: Array<{
    signatureLabel: string;
    fullName: string;
    status: 'firmado' | 'pendiente' | 'rechazado';
    signedAt?: string;
    hash?: string;
    observation?: string;
  }> = completion
    ? completion.slots.map((slot) => ({
        signatureLabel: slot.signatureTitle,
        fullName: slot.signedByName || slot.assignedHolderName || 'Cargo pendiente por asignar',
        status: slot.status,
        signedAt: slot.signedAt,
        hash: slot.hash,
        observation: slot.observation,
      }))
    : resolveExportSignatories(options).map((s) => ({
        signatureLabel: s.signatureLabel,
        fullName: s.fullName,
        status: 'pendiente' as const,
      }));

  const colWidthPct = Math.floor(100 / Math.max(1, signatories.length));

  const cells = signatories.map((sig) => {
    const cellChildren: Paragraph[] = [];

    if (sig.status === 'firmado') {
      cellChildren.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 120, after: 20 },
          children: [
            new TextRun({
              text: sig.fullName,
              italics: true,
              bold: true,
              size: 22,
              color: '065F46',
              font: 'Georgia',
            }),
          ],
        }),
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 60 },
          children: [
            new TextRun({
              text: `✓ Firmado digitalmente · Sello ${sig.hash || ''}`,
              size: 14,
              bold: true,
              color: '047857',
              font: 'Calibri',
            }),
          ],
        })
      );
    } else if (sig.status === 'rechazado') {
      cellChildren.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 180, after: 60 },
          children: [
            new TextRun({
              text: `OBSERVADO / RECHAZADO`,
              size: 15,
              bold: true,
              color: 'B91C1C',
              font: 'Calibri',
            }),
          ],
        })
      );
    } else {
      cellChildren.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { before: 280, after: 40 },
          children: [
            new TextRun({
              text: 'Pendiente de firma digital',
              italics: true,
              size: 15,
              color: '64748B',
              font: 'Calibri',
            }),
          ],
        })
      );
    }

    cellChildren.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 40, after: 40 },
        border: {
          top: {
            style: sig.status === 'pendiente' ? BorderStyle.DASHED : BorderStyle.SINGLE,
            size: 8,
            color: sig.status === 'firmado' ? '047857' : '334155',
          },
        },
        children: [
          new TextRun({
            text: sig.signatureLabel,
            bold: true,
            size: 18,
            color: '0F172A',
            font: 'Calibri',
          }),
        ],
      }),
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { after: 20 },
        children: [
          new TextRun({
            text: sig.fullName || ' ',
            size: 17,
            color: '334155',
            font: 'Calibri',
          }),
        ],
      })
    );

    if (sig.status === 'firmado' && sig.signedAt) {
      cellChildren.push(
        new Paragraph({
          alignment: AlignmentType.CENTER,
          spacing: { after: 20 },
          children: [
            new TextRun({
              text: formatBogotaDateTime(sig.signedAt),
              size: 14,
              color: '64748B',
              font: 'Calibri',
            }),
          ],
        })
      );
    }

    return new TableCell({
      width: { size: colWidthPct, type: WidthType.PERCENTAGE },
      verticalAlign: VerticalAlign.BOTTOM,
      margins: { top: 60, bottom: 80, left: 100, right: 100 },
      borders: NO_CELL_BORDERS,
      children: cellChildren,
    });
  });

  return [
    new Paragraph({
      spacing: { before: 300, after: 80 },
      keepNext: true,
      border: {
        bottom: { style: BorderStyle.SINGLE, size: 6, color: '047857' },
      },
      children: [
        new TextRun({
          text: `${(options.title || 'FIRMAS INSTITUCIONALES').toUpperCase()}${
            completion
              ? ` (${completion.completedCount} DE ${completion.requiredCount} FIRMAS COMPLETADAS)`
              : ''
          }`,
          bold: true,
          size: 21,
          color: '065F46',
          font: 'Calibri',
        }),
      ],
    }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        new TableRow({
          cantSplit: true,
          children: cells,
        }),
      ],
    }),
  ];
}

function toExcelColLetter(colNumber: number): string {
  let n = colNumber;
  let result = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    result = String.fromCharCode(65 + rem) + result;
    n = Math.floor((n - 1) / 26);
  }
  return result || 'A';
}

export function appendExcelSignatureFooter(
  ws: ExcelJS.Worksheet,
  totalCols: number,
  options: ExportSignatureContext = {}
): void {
  const signatories = resolveExportSignatories(options);
  const sigCount = signatories.length;

  // Garantiza suficientes columnas mínimas para distribuir 2 o 3 firmas de forma equilibrada
  const minRequiredCols = sigCount === 3 ? 6 : 4;
  const effectiveCols = Math.max(totalCols, minRequiredCols);
  if (totalCols < minRequiredCols) {
    for (let c = totalCols + 1; c <= minRequiredCols; c += 1) {
      ws.getColumn(c).width = 16;
    }
  }

  // Dos filas en blanco antes del bloque de firmas
  ws.addRow([]);
  ws.addRow([]);

  const titleRow = ws.addRow([
    (options.title || 'FIRMAS INSTITUCIONALES DE VALIDACIÓN').toUpperCase(),
  ]);
  const titleRowNum = titleRow.number;
  ws.mergeCells(titleRowNum, 1, titleRowNum, effectiveCols);
  titleRow.height = 22;
  const titleCell = titleRow.getCell(1);
  titleCell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF065F46' } };
  titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFECFDF5' } };
  titleCell.alignment = { vertical: 'middle', horizontal: 'left', indent: 1 };
  titleCell.border = {
    bottom: { style: 'thin', color: { argb: 'FF047857' } },
  };

  // Espacio físico amplio para firmar antes de la línea
  const signSpaceRow = ws.addRow([]);
  signSpaceRow.height = 42;

  const labelRow = ws.addRow([]);
  labelRow.height = 20;
  const nameRow = ws.addRow([]);
  nameRow.height = 18;

  const labelRowNum = labelRow.number;
  const nameRowNum = nameRow.number;

  // Distribución horizontal de columnas equitativa
  const baseSpan = Math.floor(effectiveCols / sigCount);
  const extra = effectiveCols % sigCount;

  let cursorCol = 1;
  signatories.forEach((sig, idx) => {
    const span = baseSpan + (idx < extra ? 1 : 0);
    const startCol = cursorCol;
    const endCol = cursorCol + span - 1;
    cursorCol = endCol + 1;

    if (endCol > startCol) {
      ws.mergeCells(labelRowNum, startCol, labelRowNum, endCol);
      ws.mergeCells(nameRowNum, startCol, nameRowNum, endCol);
    }

    const lblCell = ws.getCell(labelRowNum, startCol);
    lblCell.value = sig.signatureLabel;
    lblCell.font = { name: 'Calibri', size: 10, bold: true, color: { argb: 'FF0F172A' } };
    lblCell.alignment = { vertical: 'middle', horizontal: 'center' };

    for (let col = startCol; col <= endCol; col += 1) {
      ws.getCell(labelRowNum, col).border = {
        top: { style: 'medium', color: { argb: 'FF334155' } },
      };
    }

    const nmCell = ws.getCell(nameRowNum, startCol);
    nmCell.value = sig.fullName || '';
    nmCell.font = { name: 'Calibri', size: 9.5, color: { argb: 'FF475569' } };
    nmCell.alignment = { vertical: 'middle', horizontal: 'center' };
  });

  ws.pageSetup.printArea = `A1:${toExcelColLetter(effectiveCols)}${nameRowNum}`;
}
