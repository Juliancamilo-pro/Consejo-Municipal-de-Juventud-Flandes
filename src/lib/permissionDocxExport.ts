import {
  AlignmentType,
  Document,
  Packer,
  Paragraph,
  Table,
  TextRun,
  WidthType,
} from 'docx';
import type {
  Commission,
  PermissionApprovalStep,
  PermissionRequest,
  PublicCouncilor,
  RoleTerm,
} from '../types/cmj';
import {
  buildCleanExportFileName,
  buildDocxSignatureBlock,
  CMJ_DOCX_LETTER_PAGE,
} from './exportSignatures';
import {
  buildInstitutionalFooter,
  buildInstitutionalHeader,
  docxMetaRow,
  docxSectionHeader,
  triggerBlobDownload,
} from './export/docxBase';
import { exportRichDocumentPdf } from './export/pdfExport';
import { formatBogotaDateTime } from './formatters';

export interface PermissionDocxInput {
  request: PermissionRequest;
  applicantPosition?: string;
  applicantCommission?: string;
  steps?: PermissionApprovalStep[];
  effectiveStatusLabel?: string;
  roleTerms?: RoleTerm[];
  publicCouncilors?: PublicCouncilor[];
  commissions?: Commission[];
}

function formatDocDate(value: unknown): string {
  if (!value) return formatBogotaDateTime(new Date().toISOString());
  return formatBogotaDateTime(String(value)) || String(value);
}

export async function downloadPermissionRequestDocx(input: PermissionDocxInput): Promise<void> {
  const {
    request,
    applicantPosition,
    applicantCommission,
    steps = [],
    effectiveStatusLabel,
    roleTerms = [],
    publicCouncilors = [],
    commissions = [],
  } = input;

  const durationText =
    request.durationType === 'permanente'
      ? 'Permanente (sujeto a revocación)'
      : `Temporal hasta ${formatDocDate(request.expiresAt)}`;

  const header = await buildInstitutionalHeader(
    'Formato Institucional de Solicitud de Permiso Especial · Ley 1622 de 2013 / Ley 1885 de 2018'
  );
  const footer = buildInstitutionalFooter('Consejo Municipal de Juventudes de Flandes, Tolima');

  const stepSummaryLines = steps
    .slice()
    .sort((a, b) => a.stepOrder - b.stepOrder)
    .map((s) => {
      const state =
        s.status === 'aprobado'
          ? 'Aprobado'
          : s.status === 'rechazado'
          ? 'Rechazado'
          : s.status === 'omitido'
          ? 'Omitido'
          : 'Pendiente';
      const actor = s.decidedByName || s.expectedApproverName || s.approverRole;
      return `${s.stepOrder}. ${s.approverRole} (${actor}): ${state}${
        s.comment ? ` — "${s.comment}"` : ''
      }`;
    });

  const bodyChildren: Array<Paragraph | Table> = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 120, after: 60 },
      children: [
        new TextRun({
          text: 'SOLICITUD DE PERMISO ESPECIAL',
          bold: true,
          size: 30,
          color: '0F172A',
          font: 'Calibri',
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 220 },
      children: [
        new TextRun({
          text: `Radicado N.° ${request.id}   |   Fecha y hora: ${formatDocDate(request.createdAt)}`,
          size: 19,
          color: '475569',
          font: 'Calibri',
        }),
      ],
    }),

    docxSectionHeader('1. Datos del solicitante'),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        docxMetaRow('Nombre completo', request.requesterName),
        docxMetaRow(
          'Cargo / Posición declarada',
          applicantPosition || request.requesterRoleLabel
        ),
        docxMetaRow('Rol actual en el portal', request.requesterRoleLabel),
        docxMetaRow(
          'Comisión asignada',
          applicantCommission || request.targetCommissionName || 'Sin comisión asignada'
        ),
        docxMetaRow('Correo electrónico', request.requesterEmail),
      ],
    }),

    docxSectionHeader('2. Detalle del permiso solicitado'),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        docxMetaRow('Permiso solicitado', `${request.permissionLabel} (${request.permissionKey})`),
        docxMetaRow('Módulo del portal', request.targetModule),
        docxMetaRow(
          'Alcance / Comisión específica',
          request.targetCommissionName || 'Alcance general del módulo'
        ),
        docxMetaRow('Duración solicitada', durationText),
        docxMetaRow('Estado actual del trámite', effectiveStatusLabel || request.status),
      ],
    }),

    docxSectionHeader('3. Finalidad concreta'),
    new Paragraph({
      spacing: { before: 60, after: 120 },
      children: [
        new TextRun({
          text: request.purpose || 'No especificada.',
          size: 21,
          color: '1E293B',
          font: 'Calibri',
        }),
      ],
    }),

    docxSectionHeader('4. Justificación detallada'),
    new Paragraph({
      spacing: { before: 60, after: 140 },
      alignment: AlignmentType.JUSTIFIED,
      children: [
        new TextRun({
          text: request.reason || 'Sin justificación registrada.',
          size: 21,
          color: '1E293B',
          font: 'Calibri',
        }),
      ],
    }),
  ];

  if (stepSummaryLines.length > 0) {
    bodyChildren.push(docxSectionHeader('5. Trazabilidad de aprobación en plataforma'));
    for (const line of stepSummaryLines) {
      bodyChildren.push(
        new Paragraph({
          spacing: { before: 40, after: 40 },
          children: [
            new TextRun({
              text: `• ${line}`,
              size: 19,
              color: '334155',
              font: 'Calibri',
            }),
          ],
        })
      );
    }
  }

  bodyChildren.push(
    docxSectionHeader(
      stepSummaryLines.length > 0
        ? '6. Concepto del solicitante y decisión'
        : '5. Concepto del solicitante y decisión'
    ),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        docxMetaRow('Solicitante', `${request.requesterName} · ${request.requesterRoleLabel}`),
        docxMetaRow('Resolución administrativa', '[  ] APROBADO     [  ] RECHAZADO'),
        docxMetaRow(
          'Observaciones',
          '____________________________________________________________________'
        ),
      ],
    }),
    ...buildDocxSignatureBlock({
      scope: 'cmj',
      roleTerms,
      publicCouncilors,
      commissions,
      title: 'Firmas Institucionales de Validación',
    })
  );

  const doc = new Document({
    sections: [
      {
        properties: { page: CMJ_DOCX_LETTER_PAGE },
        headers: { default: header },
        footers: { default: footer },
        children: bodyChildren,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  triggerBlobDownload(blob, buildCleanExportFileName('Permiso', 'docx', request.id.slice(-8)));
}

export async function downloadPermissionRequestPdf(input: PermissionDocxInput): Promise<void> {
  const {
    request,
    applicantPosition,
    applicantCommission,
    steps = [],
    effectiveStatusLabel,
    roleTerms = [],
    publicCouncilors = [],
    commissions = [],
  } = input;

  const durationText =
    request.durationType === 'permanente'
      ? 'Permanente (sujeto a revocación)'
      : `Temporal hasta ${formatDocDate(request.expiresAt)}`;

  const stepSummaryLines = steps
    .slice()
    .sort((a, b) => a.stepOrder - b.stepOrder)
    .map((s) => {
      const state =
        s.status === 'aprobado'
          ? 'Aprobado'
          : s.status === 'rechazado'
          ? 'Rechazado'
          : s.status === 'omitido'
          ? 'Omitido'
          : 'Pendiente';
      const actor = s.decidedByName || s.expectedApproverName || s.approverRole;
      return `${s.stepOrder}. ${s.approverRole} (${actor}): ${state}${
        s.comment ? ` — "${s.comment}"` : ''
      }`;
    });

  await exportRichDocumentPdf({
    fileType: 'Permiso',
    fileDetail: request.id.slice(-8),
    reportTitle: 'SOLICITUD DE PERMISO ESPECIAL',
    subtitle: `Radicado N.° ${request.id} · Fecha y hora: ${formatDocDate(request.createdAt)}`,
    moduleName: 'Permisos y Solicitudes',
    includeQr: true,
    qrValue: `CMJ-PERMISO:${request.id}|${request.permissionKey}|${request.status}`,
    sections: [
      {
        title: '1. Datos del solicitante',
        metaPairs: [
          { label: 'Nombre completo', value: request.requesterName },
          { label: 'Cargo / Posición', value: applicantPosition || request.requesterRoleLabel },
          { label: 'Rol en el portal', value: request.requesterRoleLabel },
          {
            label: 'Comisión asignada',
            value: applicantCommission || request.targetCommissionName || 'Sin comisión',
          },
          { label: 'Correo electrónico', value: request.requesterEmail },
        ],
      },
      {
        title: '2. Detalle del permiso solicitado',
        metaPairs: [
          { label: 'Permiso solicitado', value: `${request.permissionLabel} (${request.permissionKey})` },
          { label: 'Módulo del portal', value: request.targetModule },
          {
            label: 'Alcance / Comisión',
            value: request.targetCommissionName || 'Alcance general del módulo',
          },
          { label: 'Duración', value: durationText },
          { label: 'Estado actual', value: effectiveStatusLabel || request.status },
        ],
      },
      {
        title: '3. Finalidad y Justificación',
        paragraphs: [
          `Finalidad: ${request.purpose || 'No especificada.'}`,
          `Justificación: ${request.reason || 'Sin justificación registrada.'}`,
        ],
      },
      ...(stepSummaryLines.length > 0
        ? [
            {
              title: '4. Trazabilidad de aprobación',
              paragraphs: stepSummaryLines.map((l) => `• ${l}`),
            },
          ]
        : []),
    ],
    signatures: {
      scope: 'cmj',
      roleTerms,
      publicCouncilors,
      commissions,
      title: 'Firmas Institucionales de Validación',
    },
  });
}
