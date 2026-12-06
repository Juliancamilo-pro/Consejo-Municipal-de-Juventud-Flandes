import React, { useState } from 'react';
import { Copy, ExternalLink, FileDown, FileText, QrCode, ShieldCheck } from 'lucide-react';
import { buildActaVerificationUrl } from '../../../lib/actasLogic';
import { downloadActaDocx, downloadActaPdf } from '../../../lib/actaDocxExport';
import type {
  Commission,
  CouncilVote,
  PortalActa,
  PublicCouncilor,
  RoleTerm,
} from '../../../types/cmj';
import { BrandLogo } from '../../BrandLogo';
import { AgendaItemReadonly } from '../../actas/OrdenDelDia';
import { ExportSignatureBlock } from '../../ExportSignatureBlock';
import { ExportMenu } from '../../export/ExportMenu';
import { AvatarBadge } from '../../public/AvatarBadge';
import { useToast } from '../../ToastProvider';
import { ActaQrSvg } from './actasShared';

export function ActaDocumentPreview({
  acta,
  editConsecutive,
  editTitle,
  editMeetingDate,
  editTimeRange,
  editLocation,
  editQuorumCount,
  editQuorumRequired,
  editAgenda,
  editDevelopment,
  editPropositions,
  editCommitmentsSummary,
  editClosingNotes,
  editLinkedVoteIds,
  attendanceList,
  votes,
  commissions = [],
  publicCouncilors = [],
  roleTerms = [],
  canExport = true,
}: {
  acta: PortalActa;
  editConsecutive: string;
  editTitle: string;
  editMeetingDate: string;
  editTimeRange: string;
  editLocation: string;
  editQuorumCount: number;
  editQuorumRequired: number;
  editAgenda: string;
  editDevelopment: string;
  editPropositions: string;
  editCommitmentsSummary: string;
  editClosingNotes: string;
  editLinkedVoteIds: string[];
  attendanceList: { councilor: PublicCouncilor; status: string }[];
  votes: CouncilVote[];
  commissions?: Commission[];
  publicCouncilors?: PublicCouncilor[];
  roleTerms?: RoleTerm[];
  canExport?: boolean;
}) {
  const { showToast } = useToast();
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const verifyUrl = acta.verificationHash ? buildActaVerificationUrl(acta.verificationHash) : '';

  const buildActaInput = () => ({
    acta: {
      ...acta,
      consecutive: editConsecutive,
      title: editTitle,
      meetingDate: editMeetingDate,
      timeRange: editTimeRange,
      location: editLocation,
      quorumCount: editQuorumCount,
      quorumRequired: editQuorumRequired,
      agenda: editAgenda,
      development: editDevelopment,
      propositions: editPropositions,
      commitmentsSummary: editCommitmentsSummary,
      closingNotes: editClosingNotes,
      linkedVoteIds: editLinkedVoteIds,
    },
    commissionName: acta.commissionId
      ? commissions.find((c) => c.id === acta.commissionId)?.name
      : undefined,
    attendanceList,
    votes: votes.filter((v) => editLinkedVoteIds.includes(v.id)),
    roleTerms,
    publicCouncilors,
    commissions,
  });

  const resolvedCouncilors =
    publicCouncilors.length > 0
      ? publicCouncilors
      : attendanceList.map((a) => a.councilor);

  const handleQuickPdf = async () => {
    setGeneratingPdf(true);
    try {
      await downloadActaPdf({
        ...buildActaInput(),
        includeQr: Boolean(acta.verificationHash),
      });
    } finally {
      setGeneratingPdf(false);
    }
  };

  return (
    <div className="space-y-4">
      {canExport && (
        <div className="flex flex-wrap items-center justify-end gap-2 no-print">
          {acta.scannedPdfUrl && (
            <a
              href={acta.scannedPdfUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 px-3.5 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300"
            >
              <FileText className="h-3.5 w-3.5" />
              {acta.scannedPdfName || 'PDF Adjunto'} <ExternalLink className="h-3 w-3" />
            </a>
          )}
          <button
            type="button"
            disabled={generatingPdf}
            onClick={() => void handleQuickPdf()}
            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-3.5 py-2 text-xs font-bold text-white cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            <FileDown className="h-3.5 w-3.5" />
            {generatingPdf ? 'Generando PDF...' : 'Generar PDF'}
          </button>
          <ExportMenu
            label="Word / Más"
            formats={['pdf', 'docx', 'print']}
            allowColumnPicker={false}
            defaultWatermarkDraft={acta.status === 'borrador'}
            defaultIncludeQr={Boolean(acta.verificationHash)}
            options={{
              fileType: 'Acta',
              fileDetail: editConsecutive,
              reportTitle: `${editConsecutive} — ${editTitle}`,
              moduleName: 'Actas Oficiales',
            }}
            customHandlers={{
              docx: async ({ watermark, includeQr }) => {
                await downloadActaDocx({ ...buildActaInput(), watermark, includeQr });
              },
              pdf: async ({ watermark, includeQr }) => {
                await downloadActaPdf({ ...buildActaInput(), watermark, includeQr });
              },
            }}
          />
        </div>
      )}

      <div className="rounded-3xl border border-slate-200 bg-white text-slate-900 p-6 sm:p-10 space-y-6 shadow-sm">
        <div className="h-1 w-full rounded-full cmj-tricolor-hairline" aria-hidden="true" />
        <header className="flex flex-col items-center text-center gap-3 border-b-2 border-emerald-700 pb-6 cmj-print-keep">
          <BrandLogo
            variant="acta"
            size="lg"
            className="ring-0 shadow-none px-0 bg-transparent mx-auto"
          />
          <div className="space-y-1">
            <p className="text-xs font-extrabold uppercase tracking-wider text-emerald-800">
              Consejo Municipal de Juventudes de Flandes, Tolima
            </p>
            <p className="text-[11px] text-slate-600">
              Ley Estatutaria 1622 de 2013 y Ley 1885 de 2018 · Documento Institucional
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
            <span className="font-mono-num tabular-nums text-sm font-extrabold text-slate-900">
              {editConsecutive}
            </span>
            <span className="text-slate-300">·</span>
            <span className="text-[11px] uppercase font-bold text-emerald-700">
              Estado: {acta.status}
              {acta.isCorrection ? ' · Adenda' : ''}
              {acta.structuredData?.publishedFormatMode === 'original'
                ? ' · Formato original'
                : ''}
            </span>
          </div>
        </header>

        <div className="text-center space-y-1.5 cmj-print-keep">
          <h3 className="text-xl font-extrabold text-slate-900">{editTitle}</h3>
          <p className="text-xs text-slate-600 tabular-nums">
            Fecha: <strong>{editMeetingDate || 'Por definir'}</strong>{' '}
            {editTimeRange ? `(${editTimeRange})` : ''} · Lugar: <strong>{editLocation}</strong> ·
            Quórum: <strong>{editQuorumCount}/{editQuorumRequired}</strong>
          </p>
        </div>

        {attendanceList.length > 0 && (
          <div className="space-y-2.5 cmj-print-keep">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-emerald-800">
              1. Verificación de Asistencia
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {attendanceList.map(({ councilor, status }) => (
                <div
                  key={councilor.uid}
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2 text-xs"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <AvatarBadge
                      name={councilor.fullName}
                      photoUrl={councilor.photoUrl}
                      thumbUrl={councilor.photoThumbUrl}
                      size="xs"
                    />
                    <div className="min-w-0">
                      <p className="font-bold break-words">{councilor.fullName}</p>
                      <p className="text-[10px] text-slate-500">{councilor.roleLabel}</p>
                    </div>
                  </div>
                  <span className="font-semibold uppercase text-[10px] text-slate-700 shrink-0">
                    {status.replace('_', ' ')}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="space-y-5 text-xs leading-relaxed">
          <div className="cmj-print-keep">
            <h4 className="font-extrabold uppercase tracking-wider text-emerald-800 mb-2">
              2. Orden del Día
            </h4>
            <AgendaItemReadonly
              agendaItems={acta.structuredData?.agendaItems}
              agendaText={editAgenda}
              agendaApproved={acta.structuredData?.agendaApproved}
              agendaVoteNote={acta.structuredData?.agendaVoteNote}
              forceLightPaper
            />
          </div>
          <div>
            <h4 className="font-extrabold uppercase tracking-wider text-emerald-800 mb-1.5">
              3. Desarrollo
            </h4>
            <p className="whitespace-pre-wrap text-slate-800 cmj-print-prose">
              {editDevelopment || 'Sin registrar.'}
            </p>
          </div>
          <div className="cmj-print-keep">
            <h4 className="font-extrabold uppercase tracking-wider text-emerald-800 mb-1.5">
              4. Proposiciones y Decisiones
            </h4>
            <p className="whitespace-pre-wrap text-slate-800 cmj-print-prose">
              {editPropositions || 'Sin registrar.'}
            </p>
          </div>
          <div className="cmj-print-keep">
            <h4 className="font-extrabold uppercase tracking-wider text-emerald-800 mb-1.5">
              5. Compromisos
            </h4>
            <p className="whitespace-pre-wrap text-slate-800 cmj-print-prose">
              {editCommitmentsSummary || 'Sin registrar.'}
            </p>
          </div>
          {editClosingNotes.trim() && (
            <div className="cmj-print-keep">
              <h4 className="font-extrabold uppercase tracking-wider text-emerald-800 mb-1.5">
                6. Cierre y Constancias
              </h4>
              <p className="whitespace-pre-wrap text-slate-800 cmj-print-prose">{editClosingNotes}</p>
            </div>
          )}
        </div>

        {editLinkedVoteIds.length > 0 && (
          <div className="space-y-2 cmj-print-keep">
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-emerald-800">
              Resultados de Votaciones Vinculadas
            </h4>
            <div className="space-y-1.5">
              {votes
                .filter((v) => editLinkedVoteIds.includes(v.id))
                .map((v) => (
                  <div
                    key={v.id}
                    className="rounded-xl border border-slate-200 px-3 py-2 text-xs flex items-center justify-between gap-2"
                  >
                    <span className="font-bold">{v.title}</span>
                    <span className="text-slate-600">{v.resultSummary || 'En curso'}</span>
                  </div>
                ))}
            </div>
          </div>
        )}

        <div className="pt-5 border-t border-slate-200 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 cmj-print-keep">
          <div className="space-y-2 flex-1">
            <p className="text-xs font-extrabold uppercase tracking-wider text-emerald-800 flex items-center gap-1.5">
              <ShieldCheck className="h-4 w-4" /> Firmas Digitales y Verificación
            </p>
            {acta.signatures.length === 0 ? (
              <p className="text-xs text-slate-500">
                Pendiente de firma digital por Presidencia / Secretaría.
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {acta.signatures.map((sig) => (
                  <div
                    key={sig.uid}
                    className="rounded-xl border border-emerald-200 bg-emerald-50/50 px-3 py-2 text-[11px]"
                  >
                    <p className="font-bold text-slate-900">{sig.name}</p>
                    <p className="text-emerald-800 font-semibold">{sig.roleLabel}</p>
                    <p className="font-mono-num text-[10px] text-slate-600 mt-0.5">
                      Sello: {sig.hash} · {new Date(sig.signedAt).toLocaleDateString('es-CO')}
                    </p>
                  </div>
                ))}
              </div>
            )}
            {acta.verificationHash && (
              <div className="space-y-1 pt-1">
                <p className="font-mono-num text-[10px] text-slate-700">
                  Hash de integridad documental: <strong>{acta.verificationHash}</strong>
                </p>
                {verifyUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(verifyUrl);
                      showToast('Enlace público de verificación copiado', 'success');
                    }}
                    className="no-print inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-800 hover:underline cursor-pointer"
                  >
                    <Copy className="h-3 w-3" /> Copiar enlace /verificar/{acta.verificationHash.slice(0, 10)}...
                  </button>
                )}
              </div>
            )}
          </div>

          {acta.verificationHash && (
            <a
              href={verifyUrl || `/verificar/${acta.verificationHash}`}
              target="_blank"
              rel="noopener noreferrer"
              className="flex flex-col items-center gap-1 shrink-0 hover:opacity-90"
              title="Abrir página pública de verificación"
            >
              <ActaQrSvg code={verifyUrl || `${acta.consecutive}:${acta.verificationHash}`} />
              <span className="text-[9px] font-mono-num text-slate-600 flex items-center gap-1">
                <QrCode className="h-3 w-3" /> {acta.verificationHash.slice(0, 10)}
              </span>
            </a>
          )}
        </div>

        <div className="cmj-print-keep">
          <ExportSignatureBlock
            scope={acta.commissionId ? 'commission' : 'cmj'}
            commissionId={acta.commissionId}
            roleTerms={roleTerms}
            publicCouncilors={resolvedCouncilors}
            commissions={commissions}
            signatures={acta.signatures || []}
            requiredSignatoryRoles={acta.requiredSignatoryRoles}
            forceLightPaper={true}
            title="Firmas Institucionales Autógrafas"
          />
        </div>
      </div>
    </div>
  );
}
