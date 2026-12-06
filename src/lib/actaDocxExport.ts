import {
  AlignmentType,
  Document,
  Packer,
  Paragraph,
  ShadingType,
  Table,
  TableCell,
  TableRow,
  TextRun,
  WidthType,
} from 'docx';
import {
  ATTENDANCE_STATUS_META,
  computeSessionQuorum,
  getEffectiveAttendanceMap,
} from './attendanceUtils';
import {
  buildActaVerificationUrl,
  getAgendaStatusLabel,
  resolveAgendaItemsForDisplay,
} from './actasLogic';
import type {
  AttendanceRecord,
  Commission,
  CouncilSession,
  CouncilVote,
  PortalActa,
  PublicCouncilor,
  RoleTerm,
} from '../types/cmj';
import {
  buildCleanExportFileName,
  buildDocxSignatureBlock,
  CMJ_DOCX_LETTER_PAGE,
} from './exportSignatures';
import {
  buildDocxQrBlock,
  buildInstitutionalFooter,
  buildInstitutionalHeader,
  DOCX_CELL_BORDERS,
  docxBodyParagraphs,
  docxMetaRow,
  docxSectionHeader,
  triggerBlobDownload,
} from './export/docxBase';
import { buildRichDocumentPdfBlob, exportRichDocumentPdf } from './export/pdfExport';
import type { UnifiedRichSection } from './export/types';
import { formatBogotaDateTime } from './formatters';

export interface ActaExportInput {
  acta: PortalActa;
  linkedSession?: CouncilSession | null;
  commissionName?: string;
  attendanceList: Array<{ councilor: PublicCouncilor; status: string }>;
  votes: CouncilVote[];
  roleTerms?: RoleTerm[];
  publicCouncilors?: PublicCouncilor[];
  commissions?: Commission[];
  watermark?: string;
  includeQr?: boolean;
}

export async function downloadActaDocx({
  acta,
  linkedSession,
  commissionName,
  attendanceList,
  votes,
  roleTerms = [],
  publicCouncilors = [],
  commissions = [],
  watermark,
  includeQr = true,
}: ActaExportInput): Promise<void> {
  const effectiveWatermark =
    watermark ?? (acta.status === 'borrador' ? 'BORRADOR' : undefined);
  const header = await buildInstitutionalHeader(
    'Ley Estatutaria 1622 de 2013 y Ley 1885 de 2018 · Documento Oficial de Actas',
    { watermark: effectiveWatermark }
  );
  const footer = buildInstitutionalFooter(
    acta.verificationHash ? `Integridad: ${acta.verificationHash}` : undefined
  );

  const children: Array<Paragraph | Table> = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 120, after: 60 },
      children: [
        new TextRun({
          text: `${acta.consecutive} — ${acta.title}`,
          bold: true,
          size: 28,
          color: '0F172A',
          font: 'Calibri',
        }),
      ],
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { after: 180 },
      children: [
        new TextRun({
          text: `Estado: ${acta.status.toUpperCase()}${
            acta.isCorrection ? ' (ACTA DE CORRECCIÓN / ADENDA)' : ''
          }`,
          bold: true,
          size: 20,
          color: '047857',
          font: 'Calibri',
        }),
      ],
    }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        docxMetaRow('Consecutivo y Vigencia', `${acta.consecutive} · Año ${acta.year}`),
        docxMetaRow(
          'Fecha y Horario',
          `${acta.meetingDate || 'Por definir'}${acta.timeRange ? ` (${acta.timeRange})` : ''}`
        ),
        docxMetaRow('Lugar / Recinto', acta.location || 'Recinto CMJ Flandes, Tolima'),
        docxMetaRow('Ámbito / Comisión', commissionName || 'Plenaria General CMJ'),
        docxMetaRow(
          'Quórum Verificado',
          `${acta.quorumCount} asistentes de ${acta.quorumRequired} requeridos (${
            acta.quorumCount >= acta.quorumRequired ? 'Quórum válido' : 'Sin quórum'
          })`
        ),
        ...(linkedSession
          ? [docxMetaRow('Sesión Vinculada', `${linkedSession.title} (${linkedSession.dateIso})`)]
          : []),
        ...(acta.structuredData?.publishedFormatMode === 'original'
          ? [docxMetaRow('Formato del documento', 'Formato original preservado')]
          : []),
        docxMetaRow('Elaboró / Secretaría', acta.authorName),
      ],
    }),
  ];

  if (attendanceList.length > 0) {
    children.push(docxSectionHeader('Verificación Nominal de Asistencia'));
    const headerRow = new TableRow({
      children: ['Consejero(a)', 'Cargo', 'Estado'].map(
        (h) =>
          new TableCell({
            shading: { fill: '047857', type: ShadingType.CLEAR },
            margins: { top: 80, bottom: 80, left: 100, right: 100 },
            borders: DOCX_CELL_BORDERS,
            children: [
              new Paragraph({
                children: [
                  new TextRun({ text: h, bold: true, size: 19, color: 'FFFFFF', font: 'Calibri' }),
                ],
              }),
            ],
          })
      ),
    });

    const rows = attendanceList.map(
      (item) =>
        new TableRow({
          cantSplit: true,
          children: [
            item.councilor.fullName,
            item.councilor.roleLabel,
            item.status.replace('_', ' ').toUpperCase(),
          ].map(
            (val) =>
              new TableCell({
                margins: { top: 70, bottom: 70, left: 100, right: 100 },
                borders: DOCX_CELL_BORDERS,
                children: [
                  new Paragraph({
                    children: [
                      new TextRun({ text: val, size: 19, color: '0F172A', font: 'Calibri' }),
                    ],
                  }),
                ],
              })
          ),
        })
    );

    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [headerRow, ...rows],
      })
    );
  }

  children.push(docxSectionHeader('1. Orden del Día'));
  const resolvedAgenda = resolveAgendaItemsForDisplay(
    acta.structuredData?.agendaItems,
    acta.agenda
  );
  if (acta.structuredData?.agendaApproved || acta.structuredData?.agendaVoteNote) {
    children.push(
      new Paragraph({
        spacing: { after: 100 },
        children: [
          new TextRun({
            text: 'Aprobación del orden del día: ',
            bold: true,
            size: 19,
            color: '065F46',
            font: 'Calibri',
          }),
          new TextRun({
            text:
              acta.structuredData?.agendaVoteNote ||
              'Aprobado formalmente por la plenaria.',
            size: 19,
            color: '0F172A',
            font: 'Calibri',
          }),
        ],
      })
    );
  }
  if (resolvedAgenda.length > 0) {
    const agendaTotalMinutes = resolvedAgenda.reduce(
      (acc, it) => acc + Math.max(0, Number(it.durationMinutes || 0)),
      0
    );
    const hasDurations = resolvedAgenda.some((it) => (it.durationMinutes || 0) > 0);
    const agendaHeaderRow = new TableRow({
      children: ['N.°', 'Punto', 'Responsable', 'Duración', 'Estado'].map(
        (h) =>
          new TableCell({
            shading: { fill: '047857', type: ShadingType.CLEAR },
            margins: { top: 80, bottom: 80, left: 100, right: 100 },
            borders: DOCX_CELL_BORDERS,
            children: [
              new Paragraph({
                children: [
                  new TextRun({ text: h, bold: true, size: 19, color: 'FFFFFF', font: 'Calibri' }),
                ],
              }),
            ],
          })
      ),
    });
    const agendaDataRows = resolvedAgenda.map(
      (item, idx) =>
        new TableRow({
          cantSplit: true,
          children: [
            String(idx + 1),
            item.topic,
            item.responsible || 'Por definir',
            item.durationMinutes > 0 ? `${item.durationMinutes} min` : '—',
            getAgendaStatusLabel(item.status),
          ].map(
            (val) =>
              new TableCell({
                margins: { top: 70, bottom: 70, left: 100, right: 100 },
                borders: DOCX_CELL_BORDERS,
                children: [
                  new Paragraph({
                    children: [
                      new TextRun({ text: val, size: 19, color: '0F172A', font: 'Calibri' }),
                    ],
                  }),
                ],
              })
          ),
        })
    );
    const agendaTotalRow = new TableRow({
      cantSplit: true,
      children: [
        '',
        `Duración total (${resolvedAgenda.length} ${
          resolvedAgenda.length === 1 ? 'punto' : 'puntos'
        })`,
        '',
        hasDurations ? `${agendaTotalMinutes} min` : 'Por definir',
        '',
      ].map(
        (val) =>
          new TableCell({
            shading: { fill: 'F1F5F9', type: ShadingType.CLEAR },
            margins: { top: 75, bottom: 75, left: 100, right: 100 },
            borders: DOCX_CELL_BORDERS,
            children: [
              new Paragraph({
                children: [
                  new TextRun({ text: val, bold: true, size: 19, color: '0F172A', font: 'Calibri' }),
                ],
              }),
            ],
          })
      ),
    });
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [agendaHeaderRow, ...agendaDataRows, agendaTotalRow],
      })
    );
  } else {
    children.push(...docxBodyParagraphs(acta.agenda));
  }

  children.push(docxSectionHeader('2. Desarrollo de la Sesión'));
  children.push(...docxBodyParagraphs(acta.development));

  children.push(docxSectionHeader('3. Proposiciones y Decisiones'));
  children.push(...docxBodyParagraphs(acta.propositions));

  const linkedVotes = votes.filter((v) => (acta.linkedVoteIds || []).includes(v.id));
  if (linkedVotes.length > 0) {
    children.push(docxSectionHeader('4. Votaciones Vinculadas'));
    for (const v of linkedVotes) {
      children.push(
        new Paragraph({
          spacing: { after: 80 },
          children: [
            new TextRun({
              text: `• ${v.title} (${v.voteMode || 'nominal'}, mayoría ${v.majorityType || 'simple'}): `,
              bold: true,
              size: 20,
              font: 'Calibri',
            }),
            new TextRun({
              text: v.resultSummary || `${v.voterUids.length} votos registrados`,
              size: 20,
              font: 'Calibri',
            }),
          ],
        })
      );
    }
  }

  children.push(
    docxSectionHeader(
      linkedVotes.length > 0 ? '5. Compromisos y Responsables' : '4. Compromisos y Responsables'
    )
  );
  children.push(...docxBodyParagraphs(acta.commitmentsSummary));

  if (acta.closingNotes?.trim()) {
    children.push(
      docxSectionHeader(
        linkedVotes.length > 0 ? '6. Constancias y Cierre' : '5. Constancias y Cierre'
      )
    );
    children.push(...docxBodyParagraphs(acta.closingNotes));
  }

  children.push(docxSectionHeader('Firmas Digitales y Verificación Documental'));
  if (acta.signatures.length > 0) {
    const sigRows = acta.signatures.map((sig) =>
      docxMetaRow(
        `${sig.roleLabel} — ${sig.name}`,
        `Firmado el ${formatBogotaDateTime(sig.signedAt)} · Sello: ${sig.hash}`
      )
    );
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: sigRows,
      })
    );
  } else {
    children.push(
      new Paragraph({
        spacing: { after: 120 },
        children: [
          new TextRun({
            text: 'Documento pendiente de firma digital por Presidencia y Secretaría.',
            italics: true,
            size: 20,
            color: '64748B',
            font: 'Calibri',
          }),
        ],
      })
    );
  }

  if (includeQr && acta.verificationHash) {
    const verifyUrl = buildActaVerificationUrl(acta.verificationHash);
    const qrTbl = buildDocxQrBlock(
      verifyUrl || `CMJ-ACTA:${acta.consecutive}|HASH:${acta.verificationHash}`,
      `Verificación pública (${acta.verificationHash})`
    );
    if (qrTbl) {
      children.push(new Paragraph({ spacing: { before: 120 }, children: [] }));
      children.push(qrTbl);
    }
  }

  const resolvedCouncilors =
    publicCouncilors.length > 0
      ? publicCouncilors
      : attendanceList.map((a) => a.councilor);

  children.push(
    ...buildDocxSignatureBlock({
      scope: acta.commissionId ? 'commission' : 'cmj',
      commissionId: acta.commissionId,
      roleTerms,
      publicCouncilors: resolvedCouncilors,
      commissions,
      signatures: acta.signatures || [],
      requiredSignatoryRoles: acta.requiredSignatoryRoles,
      title: 'Firmas Institucionales Autógrafas',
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
  const safeName = buildCleanExportFileName('Acta', 'docx', acta.consecutive);
  triggerBlobDownload(blob, safeName);
}

export async function buildActaPdfBlob({
  acta,
  linkedSession,
  commissionName,
  attendanceList,
  votes,
  roleTerms = [],
  publicCouncilors = [],
  commissions = [],
  watermark,
  includeQr = true,
}: ActaExportInput): Promise<Blob> {
  const effectiveWatermark =
    watermark ?? (acta.status === 'borrador' ? 'BORRADOR' : undefined);
  const linkedVotes = votes.filter((v) => (acta.linkedVoteIds || []).includes(v.id));

  const sections: UnifiedRichSection[] = [
    {
      title: 'Datos Generales del Acta',
      metaPairs: [
        { label: 'Consecutivo y Vigencia', value: `${acta.consecutive} · Año ${acta.year}` },
        {
          label: 'Fecha y Horario',
          value: `${acta.meetingDate || 'Por definir'}${acta.timeRange ? ` (${acta.timeRange})` : ''}`,
        },
        { label: 'Lugar / Recinto', value: acta.location || 'Recinto CMJ Flandes, Tolima' },
        { label: 'Ámbito / Comisión', value: commissionName || 'Plenaria General CMJ' },
        {
          label: 'Quórum Verificado',
          value: `${acta.quorumCount} asistentes de ${acta.quorumRequired} requeridos (${
            acta.quorumCount >= acta.quorumRequired ? 'Quórum válido' : 'Sin quórum'
          })`,
        },
        ...(linkedSession
          ? [{ label: 'Sesión Vinculada', value: `${linkedSession.title} (${linkedSession.dateIso})` }]
          : []),
        ...(acta.structuredData?.publishedFormatMode === 'original'
          ? [{ label: 'Formato del documento', value: 'Formato original preservado' }]
          : []),
        { label: 'Elaboró / Secretaría', value: acta.authorName },
      ],
    },
  ];

  if (attendanceList.length > 0) {
    sections.push({
      title: 'Verificación Nominal de Asistencia',
      table: {
        headers: ['Consejero(a)', 'Cargo', 'Estado'],
        rows: attendanceList.map((i) => [
          i.councilor.fullName,
          i.councilor.roleLabel,
          i.status.replace('_', ' ').toUpperCase(),
        ]),
      },
    });
  }

  const resolvedAgendaForPdf = resolveAgendaItemsForDisplay(
    acta.structuredData?.agendaItems,
    acta.agenda
  );
  const pdfAgendaApprovalNote =
    acta.structuredData?.agendaApproved || acta.structuredData?.agendaVoteNote
      ? [
          `Aprobación del orden del día: ${
            acta.structuredData?.agendaVoteNote || 'Aprobado formalmente por la plenaria.'
          }`,
        ]
      : undefined;
  const pdfAgendaTotalMinutes = resolvedAgendaForPdf.reduce(
    (acc, it) => acc + Math.max(0, Number(it.durationMinutes || 0)),
    0
  );
  const pdfAgendaHasDurations = resolvedAgendaForPdf.some((it) => (it.durationMinutes || 0) > 0);

  sections.push(
    resolvedAgendaForPdf.length > 0
      ? {
          title: '1. Orden del Día',
          paragraphs: pdfAgendaApprovalNote,
          table: {
            headers: ['N.°', 'Punto', 'Responsable', 'Duración', 'Estado'],
            rows: [
              ...resolvedAgendaForPdf.map((item, idx) => [
                String(idx + 1),
                item.topic,
                item.responsible || 'Por definir',
                item.durationMinutes > 0 ? `${item.durationMinutes} min` : '—',
                getAgendaStatusLabel(item.status),
              ]),
              [
                '',
                `Duración total (${resolvedAgendaForPdf.length} ${
                  resolvedAgendaForPdf.length === 1 ? 'punto' : 'puntos'
                })`,
                '',
                pdfAgendaHasDurations ? `${pdfAgendaTotalMinutes} min` : 'Por definir',
                '',
              ],
            ],
          },
        }
      : {
          title: '1. Orden del Día',
          paragraphs: (acta.agenda || 'Sin registrar.').split('\n'),
        },
    {
      title: '2. Desarrollo de la Sesión',
      paragraphs: (acta.development || 'Sin registrar.').split('\n'),
    },
    {
      title: '3. Proposiciones y Decisiones',
      paragraphs: (acta.propositions || 'Sin registrar.').split('\n'),
    }
  );

  if (linkedVotes.length > 0) {
    sections.push({
      title: '4. Votaciones Vinculadas',
      paragraphs: linkedVotes.map(
        (v) =>
          `• ${v.title} (${v.voteMode || 'nominal'}, mayoría ${v.majorityType || 'simple'}): ${
            v.resultSummary || `${v.voterUids.length} votos registrados`
          }`
      ),
    });
  }

  sections.push({
    title: linkedVotes.length > 0 ? '5. Compromisos y Responsables' : '4. Compromisos y Responsables',
    paragraphs: (acta.commitmentsSummary || 'Sin registrar.').split('\n'),
  });

  if (acta.closingNotes?.trim()) {
    sections.push({
      title: linkedVotes.length > 0 ? '6. Constancias y Cierre' : '5. Constancias y Cierre',
      paragraphs: acta.closingNotes.split('\n'),
    });
  }

  if (acta.signatures.length > 0) {
    sections.push({
      title: 'Firmas Digitales Registradas',
      metaPairs: acta.signatures.map((sig) => ({
        label: `${sig.roleLabel} — ${sig.name}`,
        value: `Firmado el ${formatBogotaDateTime(sig.signedAt)} · Sello: ${sig.hash}`,
      })),
    });
  }

  const resolvedCouncilors =
    publicCouncilors.length > 0 ? publicCouncilors : attendanceList.map((a) => a.councilor);

  const verifyUrl = acta.verificationHash ? buildActaVerificationUrl(acta.verificationHash) : '';

  return buildRichDocumentPdfBlob({
    reportTitle: `${acta.consecutive} — ${acta.title}`,
    subtitle: `Estado: ${acta.status.toUpperCase()}${
      acta.isCorrection ? ' · ACTA DE CORRECCIÓN' : ''
    }`,
    moduleName: 'Actas Oficiales',
    generatedBy: acta.authorName,
    watermark: effectiveWatermark,
    includeQr: Boolean(includeQr && acta.verificationHash),
    qrValue: verifyUrl || (acta.verificationHash ? `CMJ-ACTA:${acta.consecutive}|HASH:${acta.verificationHash}` : ''),
    qrLabel: `Verificar autenticidad en línea · SHA-256: ${acta.verificationHash || ''}`,
    sections,
    signatures: {
      scope: acta.commissionId ? 'commission' : 'cmj',
      commissionId: acta.commissionId,
      roleTerms,
      publicCouncilors: resolvedCouncilors,
      commissions,
      signatures: acta.signatures || [],
      requiredSignatoryRoles: acta.requiredSignatoryRoles,
      title: 'Firmas Institucionales Autógrafas',
    },
  });
}

export async function downloadActaPdf(input: ActaExportInput): Promise<void> {
  const blob = await buildActaPdfBlob(input);
  const fileName = buildCleanExportFileName('Acta', 'pdf', input.acta.consecutive);
  triggerBlobDownload(blob, fileName);
}

export async function downloadSessionAttendanceDocx({
  session,
  councilors,
  commissionName,
  attendanceRecords,
  roleTerms = [],
  commissions = [],
}: {
  session: CouncilSession;
  councilors: PublicCouncilor[];
  commissionName?: string;
  attendanceRecords?: AttendanceRecord[];
  roleTerms?: RoleTerm[];
  commissions?: Commission[];
}): Promise<void> {
  const header = await buildInstitutionalHeader('Planilla Oficial de Asistencia y Quórum');
  const footer = buildInstitutionalFooter();
  const active = councilors
    .filter((c) => c.active)
    .slice()
    .sort((a, b) => (a.displayOrder ?? 50) - (b.displayOrder ?? 50));
  const attMap = getEffectiveAttendanceMap(session, attendanceRecords);
  const quorum = computeSessionQuorum(session, active, attendanceRecords);

  const tableHeader = new TableRow({
    tableHeader: true,
    cantSplit: true,
    children: ['Consejero(a)', 'Cargo', 'Estado', 'Observación / Firma'].map(
      (h) =>
        new TableCell({
          shading: { fill: '047857', type: ShadingType.CLEAR },
          margins: { top: 80, bottom: 80, left: 100, right: 100 },
          borders: DOCX_CELL_BORDERS,
          children: [
            new Paragraph({
              children: [
                new TextRun({ text: h, bold: true, size: 19, color: 'FFFFFF', font: 'Calibri' }),
              ],
            }),
          ],
        })
    ),
  });

  const rows = active.map((c) => {
    const st = attMap[c.uid];
    const stLabel = st ? ATTENDANCE_STATUS_META[st].label.toUpperCase() : 'SIN MARCAR';
    const exc = session.excuses?.[c.uid];
    const obs = exc ? `Excusa (${exc.status || 'pendiente'}): ${exc.reason}` : '';
    return new TableRow({
      cantSplit: true,
      children: [c.fullName, c.roleLabel, stLabel, obs || '__________________'].map(
        (val) =>
          new TableCell({
            margins: { top: 75, bottom: 75, left: 100, right: 100 },
            borders: DOCX_CELL_BORDERS,
            children: [
              new Paragraph({
                children: [
                  new TextRun({ text: val, size: 19, color: '0F172A', font: 'Calibri' }),
                ],
              }),
            ],
          })
      ),
    });
  });

  const children: Array<Paragraph | Table> = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 120, after: 140 },
      children: [
        new TextRun({
          text: `LISTA DE ASISTENCIA — ${session.title.toUpperCase()}`,
          bold: true,
          size: 26,
          color: '0F172A',
          font: 'Calibri',
        }),
      ],
    }),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [
        docxMetaRow(
          'Tipo de Sesión',
          `${session.sessionType} · Estado: ${session.status.replace('_', ' ')}`
        ),
        docxMetaRow(
          'Fecha y Horario',
          `${session.dateIso}${session.timeRange ? ` (${session.timeRange})` : ''}`
        ),
        docxMetaRow('Lugar', session.location),
        docxMetaRow('Comisión / Ámbito', commissionName || 'Plenaria General CMJ'),
        docxMetaRow(
          'Quórum Registrado',
          `${quorum.presentForQuorum} de ${quorum.quorumRequired} requeridos (${
            quorum.hasQuorum ? 'ALCANZADO' : 'PENDIENTE'
          })`
        ),
      ],
    }),
    docxSectionHeader('Registro Nominal de Consejeros'),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [tableHeader, ...rows],
    }),
    ...(() => {
      const sessionAgenda = resolveAgendaItemsForDisplay(undefined, session.agenda);
      if (sessionAgenda.length === 0) return [];
      const totalMins = sessionAgenda.reduce(
        (acc, it) => acc + Math.max(0, Number(it.durationMinutes || 0)),
        0
      );
      const hasDurs = sessionAgenda.some((it) => (it.durationMinutes || 0) > 0);
      return [
        docxSectionHeader('Orden del Día'),
        new Table({
          width: { size: 100, type: WidthType.PERCENTAGE },
          rows: [
            new TableRow({
              children: ['N.°', 'Punto', 'Responsable', 'Duración', 'Estado'].map(
                (h) =>
                  new TableCell({
                    shading: { fill: '047857', type: ShadingType.CLEAR },
                    margins: { top: 80, bottom: 80, left: 100, right: 100 },
                    borders: DOCX_CELL_BORDERS,
                    children: [
                      new Paragraph({
                        children: [
                          new TextRun({ text: h, bold: true, size: 19, color: 'FFFFFF', font: 'Calibri' }),
                        ],
                      }),
                    ],
                  })
              ),
            }),
            ...sessionAgenda.map(
              (item, idx) =>
                new TableRow({
                  cantSplit: true,
                  children: [
                    String(idx + 1),
                    item.topic,
                    item.responsible || 'Por definir',
                    item.durationMinutes > 0 ? `${item.durationMinutes} min` : '—',
                    getAgendaStatusLabel(item.status),
                  ].map(
                    (val) =>
                      new TableCell({
                        margins: { top: 70, bottom: 70, left: 100, right: 100 },
                        borders: DOCX_CELL_BORDERS,
                        children: [
                          new Paragraph({
                            children: [
                              new TextRun({ text: val, size: 19, color: '0F172A', font: 'Calibri' }),
                            ],
                          }),
                        ],
                      })
                  ),
                })
            ),
            new TableRow({
              cantSplit: true,
              children: [
                '',
                `Duración total (${sessionAgenda.length} ${
                  sessionAgenda.length === 1 ? 'punto' : 'puntos'
                })`,
                '',
                hasDurs ? `${totalMins} min` : 'Por definir',
                '',
              ].map(
                (val) =>
                  new TableCell({
                    shading: { fill: 'F1F5F9', type: ShadingType.CLEAR },
                    margins: { top: 75, bottom: 75, left: 100, right: 100 },
                    borders: DOCX_CELL_BORDERS,
                    children: [
                      new Paragraph({
                        children: [
                          new TextRun({ text: val, bold: true, size: 19, color: '0F172A', font: 'Calibri' }),
                        ],
                      }),
                    ],
                  })
              ),
            }),
          ],
        }),
      ];
    })(),
    ...buildDocxSignatureBlock({
      scope: session.commissionId ? 'commission' : 'cmj',
      commissionId: session.commissionId,
      roleTerms,
      publicCouncilors: councilors,
      commissions,
      title: 'Firmas Institucionales',
    }),
  ];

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
  const safeName = buildCleanExportFileName(
    'Asistencia',
    'docx',
    `${session.dateIso}_${session.title.slice(0, 22)}`
  );
  triggerBlobDownload(blob, safeName);
}

export async function downloadSessionAttendancePdf({
  session,
  councilors,
  commissionName,
  attendanceRecords,
  roleTerms = [],
  commissions = [],
}: {
  session: CouncilSession;
  councilors: PublicCouncilor[];
  commissionName?: string;
  attendanceRecords?: AttendanceRecord[];
  roleTerms?: RoleTerm[];
  commissions?: Commission[];
}): Promise<void> {
  const active = councilors
    .filter((c) => c.active)
    .slice()
    .sort((a, b) => (a.displayOrder ?? 50) - (b.displayOrder ?? 50));
  const attMap = getEffectiveAttendanceMap(session, attendanceRecords);
  const quorum = computeSessionQuorum(session, active, attendanceRecords);

  await exportRichDocumentPdf({
    fileType: 'Asistencia',
    fileDetail: `${session.dateIso}_${session.title.slice(0, 22)}`,
    reportTitle: `LISTA DE ASISTENCIA — ${session.title}`,
    subtitle: `${session.sessionType} · ${session.dateIso}${
      session.timeRange ? ` (${session.timeRange})` : ''
    } · ${session.location}`,
    moduleName: 'Sesiones y Asistencia',
    includeQr: Boolean(session.checkInCode),
    qrValue: session.checkInCode ? `CMJ-SESION:${session.id}|CODE:${session.checkInCode}` : '',
    qrLabel: 'Código de sesión CMJ',
    sections: [
      {
        title: 'Información de la Sesión',
        metaPairs: [
          { label: 'Estado', value: session.status.replace('_', ' ').toUpperCase() },
          { label: 'Comisión / Ámbito', value: commissionName || 'Plenaria General CMJ' },
          {
            label: 'Quórum Registrado',
            value: `${quorum.presentForQuorum} de ${quorum.quorumRequired} requeridos (${
              quorum.hasQuorum ? 'ALCANZADO' : 'PENDIENTE'
            })`,
          },
        ],
      },
      {
        title: 'Registro Nominal de Consejeros',
        table: {
          headers: ['Consejero(a)', 'Cargo', 'Estado', 'Observación / Firma'],
          rows: active.map((c) => {
            const st = attMap[c.uid];
            const stLabel = st ? ATTENDANCE_STATUS_META[st].label.toUpperCase() : 'SIN MARCAR';
            const exc = session.excuses?.[c.uid];
            const obs = exc ? `Excusa (${exc.status || 'pendiente'}): ${exc.reason}` : '__________________';
            return [c.fullName, c.roleLabel, stLabel, obs];
          }),
        },
      },
      ...(() => {
        const sessionAgenda = resolveAgendaItemsForDisplay(undefined, session.agenda);
        if (sessionAgenda.length === 0) return [];
        const totalMins = sessionAgenda.reduce(
          (acc, it) => acc + Math.max(0, Number(it.durationMinutes || 0)),
          0
        );
        const hasDurs = sessionAgenda.some((it) => (it.durationMinutes || 0) > 0);
        return [
          {
            title: 'Orden del Día',
            table: {
              headers: ['N.°', 'Punto', 'Responsable', 'Duración', 'Estado'],
              rows: [
                ...sessionAgenda.map((item, idx) => [
                  String(idx + 1),
                  item.topic,
                  item.responsible || 'Por definir',
                  item.durationMinutes > 0 ? `${item.durationMinutes} min` : '—',
                  getAgendaStatusLabel(item.status),
                ]),
                [
                  '',
                  `Duración total (${sessionAgenda.length} ${
                    sessionAgenda.length === 1 ? 'punto' : 'puntos'
                  })`,
                  '',
                  hasDurs ? `${totalMins} min` : 'Por definir',
                  '',
                ],
              ],
            },
          },
        ];
      })(),
    ],
    signatures: {
      scope: session.commissionId ? 'commission' : 'cmj',
      commissionId: session.commissionId,
      roleTerms,
      publicCouncilors: councilors,
      commissions,
      title: 'Firmas Institucionales',
    },
  });
}

export interface LetterExportInput {
  title: string;
  consecutive?: string;
  category?: string;
  headerText?: string;
  footerText?: string;
  stampText?: string;
  bodyText: string;
  commissionId?: string;
  roleTerms?: RoleTerm[];
  publicCouncilors?: PublicCouncilor[];
  commissions?: Commission[];
  watermark?: string;
  includeQr?: boolean;
  qrValue?: string;
}

export async function buildLetterDocxBlob({
  title,
  consecutive,
  category,
  headerText,
  footerText,
  stampText,
  bodyText,
  commissionId,
  roleTerms = [],
  publicCouncilors = [],
  commissions = [],
  watermark,
  includeQr,
  qrValue,
}: LetterExportInput): Promise<Blob> {
  const header = await buildInstitutionalHeader(
    headerText || `Ley Estatutaria 1622 de 2013 y Ley 1885 de 2018 · ${category || 'Oficio Oficial'}`,
    { watermark }
  );
  const footer = buildInstitutionalFooter(footerText);

  const children: Array<Paragraph | Table> = [];
  if (consecutive) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        spacing: { before: 40, after: 60 },
        children: [
          new TextRun({
            text: `Radicado / Consecutivo: ${consecutive}`,
            bold: true,
            size: 19,
            color: '065F46',
            font: 'Calibri',
          }),
        ],
      })
    );
  }

  children.push(
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 100, after: 160 },
      children: [
        new TextRun({
          text: (title || 'OFICIO INSTITUCIONAL CMJ FLANDES').toUpperCase(),
          bold: true,
          size: 24,
          color: '0F172A',
          font: 'Calibri',
        }),
      ],
    }),
    ...docxBodyParagraphs(bodyText)
  );

  if (stampText?.trim()) {
    children.push(
      new Paragraph({
        alignment: AlignmentType.RIGHT,
        spacing: { before: 140, after: 80 },
        children: [
          new TextRun({
            text: `[SELLO INSTITUCIONAL: ${stampText.trim()}]`,
            bold: true,
            size: 18,
            color: '065F46',
            font: 'Calibri',
          }),
        ],
      })
    );
  }

  if (includeQr && (qrValue || consecutive || title)) {
    const qrTbl = buildDocxQrBlock(
      qrValue || `CMJ-OFICIO:${consecutive || 'BORRADOR'}|${title}`,
      'Verificación de oficio CMJ Flandes'
    );
    if (qrTbl) {
      children.push(new Paragraph({ spacing: { before: 100 }, children: [] }));
      children.push(qrTbl);
    }
  }

  children.push(
    ...buildDocxSignatureBlock({
      scope: commissionId ? 'commission' : 'cmj',
      commissionId,
      roleTerms,
      publicCouncilors,
      commissions,
      title: 'Firmas Institucionales',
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

  return Packer.toBlob(doc);
}

export async function downloadLetterDocx(input: LetterExportInput): Promise<void> {
  const blob = await buildLetterDocxBlob(input);
  const safeName = buildCleanExportFileName(
    'Oficio',
    'docx',
    input.consecutive ? `${input.consecutive}_${input.title.slice(0, 18)}` : input.title.slice(0, 24)
  );
  triggerBlobDownload(blob, safeName);
}

export async function buildLetterPdfBlob(input: LetterExportInput): Promise<Blob> {
  return buildRichDocumentPdfBlob({
    reportTitle: input.title || 'OFICIO INSTITUCIONAL CMJ FLANDES',
    subtitle: input.consecutive
      ? `Consecutivo: ${input.consecutive}${input.category ? ` · ${input.category}` : ''}`
      : input.category,
    moduleName: 'Plantillas de Oficios',
    headerSubtitle:
      input.headerText ||
      `Ley Estatutaria 1622 de 2013 y Ley 1885 de 2018 · ${input.category || 'Oficio Oficial'}`,
    footerLabel: input.footerText || 'Consejo Municipal de Juventudes de Flandes, Tolima',
    stampText: input.stampText,
    watermark: input.watermark,
    includeQr: input.includeQr,
    qrValue: input.qrValue || `CMJ-OFICIO:${input.consecutive || 'BORRADOR'}|${input.title}`,
    qrLabel: 'Verificación de correspondencia oficial CMJ',
    sections: [
      {
        title: '',
        paragraphs: (input.bodyText || '').split('\n'),
      },
    ],
    signatures: {
      scope: input.commissionId ? 'commission' : 'cmj',
      commissionId: input.commissionId,
      roleTerms: input.roleTerms,
      publicCouncilors: input.publicCouncilors,
      commissions: input.commissions,
      title: 'Firmas Institucionales',
    },
  });
}

export async function downloadLetterPdf(input: LetterExportInput): Promise<void> {
  const blob = await buildLetterPdfBlob(input);
  const safeName = buildCleanExportFileName(
    'Oficio',
    'pdf',
    input.consecutive ? `${input.consecutive}_${input.title.slice(0, 18)}` : input.title.slice(0, 24)
  );
  triggerBlobDownload(blob, safeName);
}
