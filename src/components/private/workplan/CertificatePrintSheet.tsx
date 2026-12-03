import React, { useState } from 'react';
import { FileText, MessageSquareShare, Printer, ShieldAlert } from 'lucide-react';
import { downloadCertificateDocx } from '../../../lib/certificateDocxExport';
import { formatBogotaDate } from '../../../lib/formatters';
import type {
  CertificateRecord,
  Commission,
  PublicCouncilor,
  RoleTerm,
} from '../../../types/cmj';
import { BrandLogo } from '../../BrandLogo';
import { ExportSignatureBlock } from '../../ExportSignatureBlock';
import { useToast } from '../../ToastProvider';
import { ResponsiveModal } from '../../ui/DataTableUI';
import { DeterministicQrSvg } from '../sessions/sessionShared';

export function CertificatePrintSheet({
  cert,
  roleTerms,
  publicCouncilors,
  commissions,
  canShareChat,
  onShareChat,
  onClose,
}: {
  cert: CertificateRecord | null;
  roleTerms: RoleTerm[];
  publicCouncilors: PublicCouncilor[];
  commissions: Commission[];
  canShareChat: boolean;
  onShareChat: (cert: CertificateRecord) => void;
  onClose: () => void;
}) {
  const { showToast } = useToast();
  const [downloadingDocx, setDownloadingDocx] = useState(false);

  if (!cert) return null;

  const verifyUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/?verifyCert=${encodeURIComponent(cert.verificationCode)}`
      : `/?verifyCert=${encodeURIComponent(cert.verificationCode)}`;

  const handleDocx = async () => {
    setDownloadingDocx(true);
    try {
      await downloadCertificateDocx(cert, { roleTerms, publicCouncilors, commissions });
      showToast('Certificado descargado en formato Word (.docx)', 'success');
    } catch {
      showToast('No fue posible generar el documento Word', 'error');
    } finally {
      setDownloadingDocx(false);
    }
  };

  return (
    <ResponsiveModal
      open={Boolean(cert)}
      onClose={onClose}
      title="Certificado Oficial CMJ Flandes"
      subtitle={`Código verificable: ${cert.verificationCode}`}
      maxWidthClass="sm:max-w-3xl"
    >
      <div className="space-y-4">
        <div className="no-print flex flex-wrap items-center justify-end gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
          {canShareChat && (
            <button
              type="button"
              onClick={() => onShareChat(cert)}
              className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold cursor-pointer"
            >
              <MessageSquareShare className="h-3.5 w-3.5" /> Compartir en Chat
            </button>
          )}
          <button
            type="button"
            disabled={downloadingDocx}
            onClick={handleDocx}
            className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 cursor-pointer disabled:opacity-60"
          >
            <FileText className="h-3.5 w-3.5" />
            {downloadingDocx ? 'Generando...' : 'Descargar Word (.docx)'}
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 px-3.5 py-1.5 text-xs font-semibold cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" /> Imprimir / Guardar PDF
          </button>
        </div>

        {/* Lámina imprimible */}
        <div className="rounded-2xl border-2 border-emerald-700/30 dark:border-emerald-800/60 bg-white text-slate-900 p-6 sm:p-8 space-y-6">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 border-b border-slate-200 pb-4">
            <div className="flex items-center gap-3 text-center sm:text-left">
              <BrandLogo className="h-14 w-14" />
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  República de Colombia · Departamento del Tolima
                </p>
                <h3 className="text-base font-extrabold text-emerald-800">
                  Consejo Municipal de Juventudes de Flandes
                </h3>
                <p className="text-[11px] text-slate-500">
                  Ley Estatutaria 1622 de 2013 · Ley 1885 de 2018
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <DeterministicQrSvg code={verifyUrl} sizeClass="h-20 w-20" />
            </div>
          </div>

          {cert.revoked && (
            <div className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs text-rose-800 flex items-start gap-2">
              <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5 text-rose-600" />
              <div>
                <p className="font-bold uppercase">Certificado Anulado / Revocado</p>
                <p>{cert.revokeReason || 'Sin vigencia institucional.'}</p>
              </div>
            </div>
          )}

          <div className="text-center space-y-2 py-2">
            <p className="text-xs font-bold uppercase tracking-widest text-emerald-700">
              {cert.title}
            </p>
            <p className="text-xs text-slate-500">Hace constar que:</p>
            <h4 className="text-2xl font-extrabold text-slate-900 tracking-tight">
              {cert.recipientName}
            </h4>
            <p className="text-xs font-semibold text-slate-600">
              {cert.recipientRole} · {cert.commissionName || 'Plenaria General'} · Período{' '}
              {cert.periodLabel}
            </p>
          </div>

          <p className="text-sm text-slate-700 leading-relaxed text-justify max-w-2xl mx-auto">
            {cert.summary}
          </p>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-center">
              <p className="text-[11px] text-slate-500">Sesiones asistidas</p>
              <p className="text-lg font-extrabold font-mono-num text-slate-900">
                {cert.metrics.sessionsAttended}/{cert.metrics.sessionsTotal}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-center">
              <p className="text-[11px] text-slate-500">Asistencia</p>
              <p className="text-lg font-extrabold font-mono-num text-emerald-700">
                {cert.metrics.attendanceRate}%
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-center">
              <p className="text-[11px] text-slate-500">Metas cumplidas</p>
              <p className="text-lg font-extrabold font-mono-num text-slate-900">
                {cert.metrics.tasksCompleted}
              </p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-center">
              <p className="text-[11px] text-slate-500">Votaciones</p>
              <p className="text-lg font-extrabold font-mono-num text-slate-900">
                {cert.metrics.votesCast}
              </p>
            </div>
          </div>

          <div className="text-[11px] text-slate-500 flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
            <span>
              Código de verificación:{' '}
              <strong className="font-mono-num text-slate-800">{cert.verificationCode}</strong>
            </span>
            <span>
              Expedido por {cert.issuedByName} el{' '}
              {formatBogotaDate(cert.issuedAt) || cert.issuedAt.slice(0, 10)}
            </span>
          </div>

          <ExportSignatureBlock
            scope="cmj"
            roleTerms={roleTerms}
            publicCouncilors={publicCouncilors}
            commissions={commissions}
          />
        </div>
      </div>
    </ResponsiveModal>
  );
}
