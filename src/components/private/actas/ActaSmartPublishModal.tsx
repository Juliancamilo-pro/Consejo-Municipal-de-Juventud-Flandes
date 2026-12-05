import React, { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, FileText, Globe, Sparkles } from 'lucide-react';
import {
  adaptActaToOfficialFormat,
  type ActaFormatAnalysis,
} from '../../../lib/actasLogic';
import type { ActaOriginalFormatBackup, PortalActa } from '../../../types/cmj';
import { ResponsiveModal } from '../../ui/DataTableUI';

export function ActaSmartPublishModal({
  acta,
  analysis,
  busy,
  onClose,
  onPublishAsIs,
  onPublishAdapted,
}: {
  acta: PortalActa | null;
  analysis: ActaFormatAnalysis | null;
  busy: boolean;
  onClose: () => void;
  onPublishAsIs: (acta: PortalActa) => Promise<void>;
  onPublishAdapted: (
    acta: PortalActa,
    adapted: {
      agenda: string;
      development: string;
      propositions: string;
      commitmentsSummary: string;
      closingNotes: string;
      backup: ActaOriginalFormatBackup;
    }
  ) => Promise<void>;
}) {
  const [step, setStep] = useState<'prompt' | 'compare'>('prompt');
  const [agenda, setAgenda] = useState('');
  const [development, setDevelopment] = useState('');
  const [propositions, setPropositions] = useState('');
  const [commitmentsSummary, setCommitmentsSummary] = useState('');
  const [closingNotes, setClosingNotes] = useState('');
  const [backup, setBackup] = useState<ActaOriginalFormatBackup | null>(null);

  useEffect(() => {
    setStep('prompt');
    if (acta) {
      const result = adaptActaToOfficialFormat(acta);
      setAgenda(result.agenda);
      setDevelopment(result.development);
      setPropositions(result.propositions);
      setCommitmentsSummary(result.commitmentsSummary);
      setClosingNotes(result.closingNotes);
      setBackup(result.backup);
    }
  }, [acta]);

  if (!acta || !analysis) return null;

  const isLockedText = acta.status === 'firmada' || acta.status === 'archivada';

  const handleConfirmAdapted = async () => {
    if (!backup) return;
    await onPublishAdapted(acta, {
      agenda,
      development,
      propositions,
      commitmentsSummary,
      closingNotes,
      backup,
    });
  };

  return (
    <ResponsiveModal
      open={Boolean(acta)}
      onClose={onClose}
      title={
        step === 'prompt'
          ? 'Publicación inteligente de acta'
          : `Comparar Original vs. Formato Oficial (${acta.consecutive})`
      }
      subtitle={`${acta.consecutive} · Fecha conservada intacta: ${acta.meetingDate || 'Sin fecha'}`}
      maxWidthClass={step === 'compare' ? 'sm:max-w-5xl' : 'sm:max-w-xl'}
    >
      {step === 'prompt' ? (
        <div className="space-y-4">
          <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 p-4 space-y-2">
            <p className="text-sm font-bold text-amber-950 dark:text-amber-100 flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
              Esta acta tiene un formato distinto al del sistema. ¿Quieres que la adapte
              automáticamente al formato oficial?
            </p>
            <p className="text-xs text-amber-900/90 dark:text-amber-200/90">
              Detectamos diferencias respecto a las 7 secciones oficiales del CMJ Flandes. No
              perderás ningún párrafo ni se alterará la fecha del acta.
            </p>
            {analysis.issues.length > 0 && (
              <ul className="list-disc pl-5 text-xs text-amber-900 dark:text-amber-200 space-y-0.5 pt-1">
                {analysis.issues.map((issue) => (
                  <li key={issue}>{issue}</li>
                ))}
              </ul>
            )}
          </div>

          <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={onClose}
              className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => void onPublishAsIs(acta)}
              className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-4 py-2 text-xs font-bold text-slate-800 dark:text-slate-100 hover:border-emerald-600 cursor-pointer disabled:opacity-50"
            >
              <FileText className="h-3.5 w-3.5" />
              {busy ? 'Publicando...' : 'No, publicar tal como está'}
            </button>
            <button
              type="button"
              disabled={busy || isLockedText}
              title={
                isLockedText
                  ? 'Las actas firmadas o archivadas conservan su texto inmutable; publícala tal como está.'
                  : 'Reorganizar sin pérdida de información y previsualizar antes de publicar'
              }
              onClick={() => setStep('compare')}
              className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-4 py-2 text-xs font-bold text-white cursor-pointer disabled:opacity-50"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Sí, adaptar al formato del sistema
            </button>
          </div>
          {isLockedText && (
            <p className="text-[11px] text-slate-500">
              Nota: esta acta ya está firmada o archivada, por lo que su texto no debe alterarse y se
              recomienda publicarla tal como está (con etiqueta de Formato original).
            </p>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/20 px-3.5 py-2.5 text-xs text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
            <span>
              Revisa o ajusta la versión adaptada a la derecha antes de publicar. Conservaremos una
              copia de respaldo del formato original en el historial del acta.
            </span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 max-h-[58vh] overflow-y-auto pr-1">
            {/* Columna Original */}
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5 space-y-3 text-xs">
              <p className="font-extrabold uppercase tracking-wider text-[11px] text-slate-600 dark:text-slate-300">
                Contenido Original
              </p>
              <div>
                <p className="font-bold text-slate-700 dark:text-slate-200">Orden del día</p>
                <pre className="mt-1 whitespace-pre-wrap font-sans text-slate-600 dark:text-slate-400">
                  {backup?.agenda || 'Sin texto'}
                </pre>
              </div>
              <div>
                <p className="font-bold text-slate-700 dark:text-slate-200">Desarrollo</p>
                <pre className="mt-1 whitespace-pre-wrap font-sans text-slate-600 dark:text-slate-400">
                  {backup?.development || 'Sin texto'}
                </pre>
              </div>
              <div>
                <p className="font-bold text-slate-700 dark:text-slate-200">Proposiciones</p>
                <pre className="mt-1 whitespace-pre-wrap font-sans text-slate-600 dark:text-slate-400">
                  {backup?.propositions || 'Sin texto'}
                </pre>
              </div>
              <div>
                <p className="font-bold text-slate-700 dark:text-slate-200">Compromisos</p>
                <pre className="mt-1 whitespace-pre-wrap font-sans text-slate-600 dark:text-slate-400">
                  {backup?.commitmentsSummary || 'Sin texto'}
                </pre>
              </div>
              <div>
                <p className="font-bold text-slate-700 dark:text-slate-200">Cierre</p>
                <pre className="mt-1 whitespace-pre-wrap font-sans text-slate-600 dark:text-slate-400">
                  {backup?.closingNotes || 'Sin texto'}
                </pre>
              </div>
            </div>

            {/* Columna Adaptada Editable */}
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-white dark:bg-slate-900 p-3.5 space-y-3 text-xs">
              <p className="font-extrabold uppercase tracking-wider text-[11px] text-emerald-700 dark:text-emerald-400">
                Versión Adaptada (Formato Oficial · Editable)
              </p>
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                  Sección 3 · Orden del día
                </label>
                <textarea
                  rows={3}
                  value={agenda}
                  onChange={(e) => setAgenda(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-2.5 text-xs"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                  Sección 4 · Desarrollo
                </label>
                <textarea
                  rows={6}
                  value={development}
                  onChange={(e) => setDevelopment(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-2.5 text-xs"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                  Sección 5 · Proposiciones y Decisiones
                </label>
                <textarea
                  rows={3}
                  value={propositions}
                  onChange={(e) => setPropositions(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-2.5 text-xs"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                  Sección 6 · Compromisos
                </label>
                <textarea
                  rows={3}
                  value={commitmentsSummary}
                  onChange={(e) => setCommitmentsSummary(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-2.5 text-xs"
                />
              </div>
              <div>
                <label className="block font-bold text-slate-700 dark:text-slate-200 mb-1">
                  Sección 7 · Cierre y Constancias
                </label>
                <textarea
                  rows={2}
                  value={closingNotes}
                  onChange={(e) => setClosingNotes(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-2.5 text-xs"
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              disabled={busy}
              onClick={() => setStep('prompt')}
              className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold cursor-pointer"
            >
              Volver
            </button>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void onPublishAsIs(acta)}
                className="min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-600 px-4 py-2 text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                Publicar original sin cambios
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleConfirmAdapted()}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-4 py-2 text-xs font-bold text-white cursor-pointer disabled:opacity-50"
              >
                <Globe className="h-3.5 w-3.5" />
                {busy ? 'Adaptando y publicando...' : 'Confirmar adaptación y publicar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </ResponsiveModal>
  );
}
