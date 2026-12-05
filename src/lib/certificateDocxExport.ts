import {
  AlignmentType,
  BorderStyle,
  Document,
  ImageRun,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TextRun,
  WidthType,
} from 'docx';
import { CMJ_PORTAL_LOGO_SRC } from '../components/BrandLogo';
import { formatBogotaDate } from './formatters';
import {
  buildCleanExportFileName,
  buildDocxSignatureBlock,
  CMJ_DOCX_LETTER_PAGE,
} from './exportSignatures';
import {
  buildDocxQrBlock,
  buildInstitutionalFooter,
  buildInstitutionalHeader,
  docxMetaRow,
  fetchLogoBytes,
  triggerBlobDownload,
} from './export/docxBase';
import { exportRichDocumentPdf } from './export/pdfExport';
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

export async function downloadCertificateDocx(
  cert: CertificateRecord,
  ctx: {
    roleTerms?: RoleTerm[];
    publicCouncilors?: PublicCouncilor[];
    commissions?: Commission[];
  } = {}
): Promise<void> {
  const logo = await fetchLogoBytes(CMJ_PORTAL_LOGO_SRC);
  const originUrl =
    typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '';
  const verifyUrl = `${originUrl}/?verifyCert=${encodeURIComponent(cert.verificationCode)}`;

  const header = await buildInstitutionalHeader(
    `Certificado Institucional ${cert.verificationCode}`,
    { watermark: cert.revoked ? 'REVOCADO' : undefined }
  );
  const footer = buildInstitutionalFooter('Consejo Municipal de Juventudes de Flandes · Ley 1622 de 2013');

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
      children: [
        new TextRun({
          text: 'CONSEJO MUNICIPAL DE JUVENTUDES DE FLANDES, TOLIMA',
          bold: true,
          size: 20,
          color: '065F46',
          font: 'Calibri',
        }),
      ],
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
        docxMetaRow('Código de verificación', cert.verificationCode),
        docxMetaRow('Tipo de certificación', CERT_TYPE_LABELS[cert.certType] || cert.certType),
        docxMetaRow('Cargo institucional', cert.recipientRole),
        docxMetaRow('Comisión / Área', cert.commissionName || 'Plenaria General'),
        docxMetaRow('Período certificado', cert.periodLabel),
        docxMetaRow(
          'Asistencia registrada',
          `${cert.metrics.sessionsAttended} de ${cert.metrics.sessionsTotal} sesiones (${cert.metrics.attendanceRate}%)`
        ),
        docxMetaRow('Metas y compromisos cumplidos', String(cert.metrics.tasksCompleted)),
        docxMetaRow('Votaciones plenarias participadas', String(cert.metrics.votesCast)),
        docxMetaRow('Fecha de expedición', formatBogotaDate(cert.issuedAt) || cert.issuedAt.slice(0, 10)),
        docxMetaRow('Expedido por', cert.issuedByName),
      ],
    })
  );

  const qrTbl = buildDocxQrBlock(verifyUrl, 'Verificación pública de autenticidad');
  if (qrTbl) {
    children.push(new Paragraph({ spacing: { before: 140 }, children: [] }));
    children.push(qrTbl);
  }

  children.push(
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
        headers: { default: header },
        footers: { default: footer },
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  triggerBlobDownload(
    blob,
    buildCleanExportFileName('Certificado', 'docx', `${cert.verificationCode}_${cert.recipientName}`)
  );
}

export async function downloadCertificatePdf(
  cert: CertificateRecord,
  ctx: {
    roleTerms?: RoleTerm[];
    publicCouncilors?: PublicCouncilor[];
    commissions?: Commission[];
  } = {}
): Promise<void> {
  const originUrl =
    typeof window !== 'undefined' && window.location?.origin ? window.location.origin : '';
  const verifyUrl = `${originUrl}/?verifyCert=${encodeURIComponent(cert.verificationCode)}`;

  await exportRichDocumentPdf({
    fileType: 'Certificado',
    fileDetail: `${cert.verificationCode}_${cert.recipientName}`,
    reportTitle: cert.title,
    subtitle: `REPÚBLICA DE COLOMBIA · DEPARTAMENTO DEL TOLIMA · ${cert.verificationCode}`,
    moduleName: 'Certificaciones CMJ',
    generatedBy: cert.issuedByName,
    watermark: cert.revoked ? 'REVOCADO' : undefined,
    includeQr: true,
    qrValue: verifyUrl,
    qrLabel: 'Verificación pública de autenticidad',
    sections: [
      {
        title: `HACE CONSTAR QUE: ${cert.recipientName.toUpperCase()}`,
        paragraphs: [
          ...(cert.revoked
            ? [`CERTIFICADO REVOCADO: ${cert.revokeReason || 'Sin vigencia oficial'}`]
            : []),
          cert.summary,
        ],
      },
      {
        title: 'Detalle de Certificación y Métricas',
        metaPairs: [
          { label: 'Código de verificación', value: cert.verificationCode },
          { label: 'Tipo de certificación', value: CERT_TYPE_LABELS[cert.certType] || cert.certType },
          { label: 'Cargo institucional', value: cert.recipientRole },
          { label: 'Comisión / Área', value: cert.commissionName || 'Plenaria General' },
          { label: 'Período certificado', value: cert.periodLabel },
          {
            label: 'Asistencia registrada',
            value: `${cert.metrics.sessionsAttended} de ${cert.metrics.sessionsTotal} sesiones (${cert.metrics.attendanceRate}%)`,
          },
          { label: 'Metas y compromisos cumplidos', value: String(cert.metrics.tasksCompleted) },
          { label: 'Votaciones participadas', value: String(cert.metrics.votesCast) },
          {
            label: 'Fecha de expedición',
            value: formatBogotaDate(cert.issuedAt) || cert.issuedAt.slice(0, 10),
          },
          { label: 'Expedido por', value: cert.issuedByName },
        ],
      },
    ],
    signatures: {
      scope: 'cmj',
      roleTerms: ctx.roleTerms,
      publicCouncilors: ctx.publicCouncilors,
      commissions: ctx.commissions,
      title: 'Firmas Institucionales de Respaldo',
    },
  });
}
