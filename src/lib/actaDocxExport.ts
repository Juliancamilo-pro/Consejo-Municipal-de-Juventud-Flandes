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
import {
  ATTENDANCE_STATUS_META,
  computeSessionQuorum,
  getEffectiveAttendanceMap,
} from './attendanceUtils';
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

async function fetchLogoBytes(): Promise<{ bytes: Uint8Array; type: 'jpg' | 'png' } | null> {
  try {
    const res = await fetch(CMJ_LOGO_SRC);
    if (!res.ok) return null;
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    const buf = await res.arrayBuffer();
    if (!buf.byteLength) return null;
    const type: 'jpg' | 'png' = contentType.includes('png') ? 'png' : 'jpg';
    return { bytes: new Uint8Array(buf), type };
  } catch {
    return null;
  }
}

function triggerDocxDownload(blob: Blob, filename: string) {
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

function metaRow(label: string, value: string): TableRow {
  return new TableRow({
    cantSplit: true,
    children: [
      new TableCell({
        width: { size: 30, type: WidthType.PERCENTAGE },
        shading: { fill: 'F1F5F9', type: ShadingType.CLEAR },
        verticalAlign: VerticalAlign.CENTER,
        margins: { top: 90, bottom: 90, left: 130, right: 130 },
        borders: CELL_BORDERS,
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
        width: { size: 70, type: WidthType.PERCENTAGE },
        verticalAlign: VerticalAlign.CENTER,
        margins: { top: 90, bottom: 90, left: 130, right: 130 },
        borders: CELL_BORDERS,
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

function sectionHeader(title: string): Paragraph {
  return new Paragraph({
    spacing: { before: 240, after: 100 },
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

function bodyParagraphs(text: string): Paragraph[] {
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
            text: line,
            size: 21,
            color: '0F172A',
            font: 'Calibri',
          }),
        ],
      })
  );
}

async function buildInstitutionalHeader(subtitle: string): Promise<Header> {
  const logo = await fetchLogoBytes();
  const headerCells: TableCell[] = [];

  if (logo) {
    headerCells.push(
      new TableCell({
        width: { size: 14, type: WidthType.PERCENTAGE },
        verticalAlign: VerticalAlign.CENTER,
        borders: {
          top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
          bottom: { style: BorderStyle.SINGLE, size: 8, color: '047857' },
          left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
          right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
        },
        margins: { bottom: 80, right: 120 },
        children: [
          new Paragraph({
            alignment: AlignmentType.LEFT,
            children: [
              new ImageRun({
                data: logo.bytes,
                type: logo.type,
                transformation: { width: 52, height: 52 },
              }),
            ],
          }),
        ],
      })
    );
  }

  headerCells.push(
    new TableCell({
      width: { size: logo ? 86 : 100, type: WidthType.PERCENTAGE },
      verticalAlign: VerticalAlign.CENTER,
      borders: {
        top: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
        bottom: { style: BorderStyle.SINGLE, size: 8, color: '047857' },
        left: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
        right: { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' },
      },
      margins: { bottom: 80 },
      children: [
        new Paragraph({
          children: [
            new TextRun({
              text: 'CONSEJO MUNICIPAL DE JUVENTUDES DE FLANDES, TOLIMA',
              bold: true,
              size: 23,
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
      ],
    })
  );

  return new Header({
    children: [
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: [new TableRow({ children: headerCells })],
      }),
    ],
  });
}

function buildInstitutionalFooter(hashText?: string): Footer {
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
            text: hashText
              ? `Portal Oficial CMJ Flandes · Integridad: ${hashText} · Página `
              : 'Portal Oficial CMJ Flandes, Tolima · Documento Institucional · Página ',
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

export async function downloadActaDocx({
  acta,
  linkedSession,
  commissionName,
  attendanceList,
  votes,
  roleTerms = [],
  publicCouncilors = [],
  commissions = [],
}: {
  acta: PortalActa;
  linkedSession?: CouncilSession | null;
  commissionName?: string;
  attendanceList: Array<{ councilor: PublicCouncilor; status: string }>;
  votes: CouncilVote[];
  roleTerms?: RoleTerm[];
  publicCouncilors?: PublicCouncilor[];
  commissions?: Commission[];
}): Promise<void> {
  const header = await buildInstitutionalHeader(
    'Ley Estatutaria 1622 de 2013 y Ley 1885 de 2018 · Documento Oficial de Actas'
  );
  const footer = buildInstitutionalFooter(acta.verificationHash);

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
          text: `Estado: ${acta.status.toUpperCase()}${acta.isCorrection ? ' (ACTA DE CORRECCIÓN / ADENDA)' : ''}`,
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
        metaRow('Consecutivo y Vigencia', `${acta.consecutive} · Año ${acta.year}`),
        metaRow('Fecha y Horario', `${acta.meetingDate || 'Por definir'}${acta.timeRange ? ` (${acta.timeRange})` : ''}`),
        metaRow('Lugar / Recinto', acta.location || 'Recinto CMJ Flandes, Tolima'),
        metaRow('Ámbito / Comisión', commissionName || 'Plenaria General CMJ'),
        metaRow(
          'Quórum Verificado',
          `${acta.quorumCount} asistentes de ${acta.quorumRequired} requeridos (${
            acta.quorumCount >= acta.quorumRequired ? 'Quórum válido' : 'Sin quórum'
          })`
        ),
        ...(linkedSession
          ? [metaRow('Sesión Vinculada', `${linkedSession.title} (${linkedSession.dateIso})`)]
          : []),
        metaRow('Elaboró / Secretaría', acta.authorName),
      ],
    }),
  ];

  if (attendanceList.length > 0) {
    children.push(sectionHeader('Verificación Nominal de Asistencia'));
    const headerRow = new TableRow({
      children: ['Consejero(a)', 'Cargo', 'Estado'].map(
        (h) =>
          new TableCell({
            shading: { fill: '047857', type: ShadingType.CLEAR },
            margins: { top: 80, bottom: 80, left: 100, right: 100 },
            borders: CELL_BORDERS,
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
                borders: CELL_BORDERS,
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

  children.push(sectionHeader('1. Orden del Día'));
  children.push(...bodyParagraphs(acta.agenda));

  children.push(sectionHeader('2. Desarrollo de la Sesión'));
  children.push(...bodyParagraphs(acta.development));

  children.push(sectionHeader('3. Proposiciones y Decisiones'));
  children.push(...bodyParagraphs(acta.propositions));

  const linkedVotes = votes.filter((v) => (acta.linkedVoteIds || []).includes(v.id));
  if (linkedVotes.length > 0) {
    children.push(sectionHeader('4. Votaciones Vinculadas'));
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

  children.push(sectionHeader(linkedVotes.length > 0 ? '5. Compromisos y Responsables' : '4. Compromisos y Responsables'));
  children.push(...bodyParagraphs(acta.commitmentsSummary));

  if (acta.closingNotes?.trim()) {
    children.push(sectionHeader(linkedVotes.length > 0 ? '6. Constancias y Cierre' : '5. Constancias y Cierre'));
    children.push(...bodyParagraphs(acta.closingNotes));
  }

  children.push(sectionHeader('Firmas Digitales y Verificación Documental'));
  if (acta.signatures.length > 0) {
    const sigRows = acta.signatures.map((sig) =>
      metaRow(
        `${sig.roleLabel} — ${sig.name}`,
        `Firmado el ${new Date(sig.signedAt).toLocaleString('es-CO')} · Sello: ${sig.hash}`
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

  if (acta.verificationHash) {
    children.push(
      new Paragraph({
        spacing: { before: 120 },
        children: [
          new TextRun({
            text: `Código de verificación pública: ${acta.verificationHash}`,
            bold: true,
            size: 19,
            color: '065F46',
            font: 'Calibri',
          }),
        ],
      })
    );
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
      title: 'Firmas Institucionales Autógrafas',
    })
  );

  const doc = new Document({
    sections: [
      {
        properties: {
          page: CMJ_DOCX_LETTER_PAGE,
        },
        headers: { default: header },
        footers: { default: footer },
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const safeName = buildCleanExportFileName('Acta', 'docx', acta.consecutive);
  triggerDocxDownload(blob, safeName);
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
          borders: CELL_BORDERS,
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
            borders: CELL_BORDERS,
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
        metaRow('Tipo de Sesión', `${session.sessionType} · Estado: ${session.status.replace('_', ' ')}`),
        metaRow('Fecha y Horario', `${session.dateIso}${session.timeRange ? ` (${session.timeRange})` : ''}`),
        metaRow('Lugar', session.location),
        metaRow('Comisión / Ámbito', commissionName || 'Plenaria General CMJ'),
        metaRow(
          'Quórum Registrado',
          `${quorum.presentForQuorum} de ${quorum.quorumRequired} requeridos (${quorum.hasQuorum ? 'ALCANZADO' : 'PENDIENTE'})`
        ),
      ],
    }),
    sectionHeader('Registro Nominal de Consejeros'),
    new Table({
      width: { size: 100, type: WidthType.PERCENTAGE },
      rows: [tableHeader, ...rows],
    }),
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
        properties: {
          page: CMJ_DOCX_LETTER_PAGE,
        },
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
  triggerDocxDownload(blob, safeName);
}

export async function downloadLetterDocx({
  title,
  category,
  headerText,
  bodyText,
  commissionId,
  roleTerms = [],
  publicCouncilors = [],
  commissions = [],
}: {
  title: string;
  category?: string;
  headerText?: string;
  bodyText: string;
  commissionId?: string;
  roleTerms?: RoleTerm[];
  publicCouncilors?: PublicCouncilor[];
  commissions?: Commission[];
}): Promise<void> {
  const header = await buildInstitutionalHeader(
    headerText || `Ley Estatutaria 1622 de 2013 y Ley 1885 de 2018 · ${category || 'Oficio Oficial'}`
  );
  const footer = buildInstitutionalFooter();

  const children: Array<Paragraph | Table> = [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 120, after: 180 },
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
    ...bodyParagraphs(bodyText),
    ...buildDocxSignatureBlock({
      scope: commissionId ? 'commission' : 'cmj',
      commissionId,
      roleTerms,
      publicCouncilors,
      commissions,
      title: 'Firmas Institucionales',
    }),
  ];

  const doc = new Document({
    sections: [
      {
        properties: {
          page: CMJ_DOCX_LETTER_PAGE,
        },
        headers: { default: header },
        footers: { default: footer },
        children,
      },
    ],
  });

  const blob = await Packer.toBlob(doc);
  const safeName = buildCleanExportFileName('Oficio', 'docx', title.slice(0, 24));
  triggerDocxDownload(blob, safeName);
}
