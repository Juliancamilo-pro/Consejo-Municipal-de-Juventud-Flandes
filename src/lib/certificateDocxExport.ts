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
import { CMJ_LOGO_SRC } from '../components/BrandLogo';
import { formatBogotaDate } from './formatters';
import {
  buildCleanExportFileName,
  buildDocxSignatureBlock,
  CMJ_DOCX_LETTER_PAGE,
} from './exportSignatures';
import type {
  CertificateRecord,
  Commission,
  PublicCouncilor,
  RoleTerm,
} from '../types/cmj';

const CERT_TYPE_LABELS: Record<CertificateRecord['certType'], string> = {
  participacion: 'Participación Activa',
  asistencia: 'Asistencia y Compromiso Plenario',
  mesa_directiva: 'Ejercicio en Mesa Directiva',
  coordinacion: 'Coordinación de Comisión',
  gestion: 'Gestión y Cumplimiento del Plan de Trabajo',
};

async function fetchLogoBytes(): Promise<{ bytes: Uint8Array; type: 'jpg' | 'png' } | null> {
  try {
    const res = await fetch(CMJ_LOGO_SRC);
    if (!res.ok) return null;
    const ct = (res.headers.get('content-type') || '').toLowerCase();
    const buf = await res.arrayBuffer();
    if (!buf.byteLength) return null;
    return { bytes: new Uint8Array(buf), type: ct.includes('png') ? 'png' : 'jpg' };
  } catch {
    return null;
  }
}

function triggerDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}

const CELL_BORDERS = {
  top: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
  bottom: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
  left: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
  right: { style: BorderStyle.SINGLE, size: 4, color: 'CBD5E1' },
};

function infoRow(label: string, value: string): TableRow {
  return new TableRow({
    cantSplit: true,
    children: [
      new TableCell({
        width: { size: 34, type: WidthType.PERCENTAGE },
        shading: { fill: 'F1F5F9', type: ShadingType.CLEAR },
        verticalAlign: VerticalAlign.CENTER,
        margins: { top: 80, bottom: 80, left: 120, right: 120 },
        borders: CELL_BORDERS,
        children: [
          new Paragraph({
            children: [
              new TextRun({ text: label, bold: true, size: 19, color: '0F172A', font: 'Calibri' }),
            ],
          }),
        ],
      }),
      new TableCell({
        width: { size: 66, type: WidthType.PERCENTAGE },
        verticalAlign: VerticalAlign.CENTER,
        margins: { top: 80, bottom: 80, left: 120, right: 120 },
        borders: CELL_BORDERS,
        children: [
          new Paragraph({
            children: [
              new TextRun({ text: value || '—', size: 19, color: '1E293B', font: 'Calibri' }),
            ],
          }),
        ],
      }),
    ],
  });
}

export async function downloadCertificateDocx(
  cert: CertificateRecord,
  ctx: {
    roleTerms?: RoleTerm[];
    publicCouncilors?: PublicCouncilor[];
    commissions?: Commission[];
  } = {}
): Promise<void> {
  const logo = await fetchLogoBytes();
  const originUrl =
    typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '';
  const verifyUrl = `${originUrl}/?verifyCert=${encodeURIComponent(cert.verificationCode)}`;

  const headerTitleRun = new TextRun({
    text: 'CONSEJO MUNICIPAL DE JUVENTUDES DE FLANDES, TOLIMA',
    bold: true,
    size: 20,
    color: '065F46',
    font: 'Calibri',
  });

  const children: Array<Paragraph | Table> = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 80, after: 80 },
      children: logo
        ? [
            new ImageRun({
              data: logo.bytes,
              type: logo.type,
              transformation: { width: 64, height: 64 },
            }),
          ]
        : [],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 40 },
      children: [
        new TextRun({
          text: 'REPÚBLICA DE COLOMBIA · DEPARTAMENTO DEL TOLIMA',
          bold: true,
          size: 18,
          color: '475569',
          font: 'Calibri',
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 140 },
      children: [headerTitleRun],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 80, after: 80 },
      border: {
        bottom: { style: BorderStyle.SINGLE, size: 8, color: '047857' },
      },
      children: [
        new TextRun({
          text: cert.title.toUpperCase(),
          bold: true,
          size: 26,
          color: '0F172A',
          font: 'Calibri',
        }),
      ],
    }),
  ];

  if (cert.revoked) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.CENTER,
        spacing: { before: 120, after: 120 },
        shading: { fill: 'FEE2E2', type: ShadingType.CLEAR },
        children: [
          new TextRun({
            text: `CERTIFICADO REVOCADO · ${cert.revokeReason || 'Sin vigencia oficial'}`,
            bold: true,
            size: 20,
            color: 'B91C1C',
            font: 'Calibri',
          }),
        ],
      })
    );
  }

  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 180, after: 60 },
      children: [
        new TextRun({
          text: 'HACE CONSTAR QUE:',
          bold: true,
          size: 20,
          color: '065F46',
          font: 'Calibri',
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 80 },
      children: [
        new TextRun({
          text: cert.recipientName.toUpperCase(),
          bold: true,
          size: 28,
          color: '0F172A',
          font: 'Calibri',
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.BOTH,
      spacing: { before: 80, after: 180, line: 280 },
      children: [
        new TextRun({
          text: cert.summary,
          size: 21,
          color: '1E293B',
          font: 'Calibri',
        }),
      ],
    }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        infoRow('Código de verificación', cert.verificationCode),
        infoRow('Tipo de certificación', CERT_TYPE_LABELS[cert.certType] || cert.certType),
        infoRow('Cargo institucional', cert.recipientRole),
        infoRow('Comisión / Área', cert.commissionName || 'Plenaria General'),
        infoRow('Período certificado', cert.periodLabel),
        infoRow(
          'Asistencia registrada',
          `${cert.metrics.sessionsAttended} de ${cert.metrics.sessionsTotal} sesiones (${cert.metrics.attendanceRate}%)`
        ),
        infoRow('Metas y compromisos cumplidos', String(cert.metrics.tasksCompleted)),
        infoRow('Votaciones plenarias participadas', String(cert.metrics.votesCast)),
        infoRow('Fecha de expedición', formatBogotaDate(cert.issuedAt) || cert.issuedAt.slice(0, 10)),
        infoRow('Expedido por', cert.issuedByName),
      ],
    }),
    new Paragraph({
      spacing: { before: 180, after: 80 },
      children: [
        new TextRun({
          text: `Verificación pública de autenticidad: ${verifyUrl}`,
          size: 17,
          color: '475569',
          font: 'Calibri',
        }),
      ],
    }),
    ...buildDocxSignatureBlock({
      scope: 'cmj',
      roleTerms: ctx.roleTerms,
      publicCouncilors: ctx.publicCouncilors,
      commissions: ctx.commissions,
      title: 'Firmas Institucionales de Respaldo',
    })
  );

  const doc = new Document({
    sections: [
      {
        properties: { page: CMJ_DOCX_LETTER_PAGE },
        headers: {
          default: new Header({
            children: [
              new Paragraph({
                alignment: AlignmentType.RIGHT,
                children: [
                  new TextRun({
                    text: `CMJ Flandes · Certificado ${cert.verificationCode}`,
                    size: 16,
                    color: '64748B',
                    font: 'Calibri',
                  }),
                ],
              }),
            ],
          }),
        },
        footers: {
          default: new Footer({
            children: [
              new Paragraph({
                alignment: AlignmentType.CENTER,
                children: [
                  new TextRun({
                    text: 'Consejo Municipal de Juventudes de Flandes, Tolima · Ley 1622 de 2013 · Página ',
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
                ],
              }),
            ],
          }),
        },
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  triggerDownload(
    blob,
    buildCleanExportFileName('Certificado', 'docx', `${cert.verificationCode}_${cert.recipientName}`)
  );
}
