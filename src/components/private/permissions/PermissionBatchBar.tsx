import React, { useState } from 'react';
import { CheckCircle2, X, XCircle } from 'lucide-react';
import { ResponsiveModal } from '../../ui/DataTableUI';

export function PermissionBatchBar({
  selectedCount,
  busy,
  onClear,
  onBatchDecide,
}: {
  selectedCount: number;
  busy: boolean;
  onClear: () => void;
  onBatchDecide: (decision: 'aprobar' | 'rechazar', comment: string) => Promise<void>;
}) {
  const [modalDecision, setModalDecision] = useState<'aprobar' | 'rechazar' | null>(null);
  const [comment, setComment] = useState('');

  if (selectedCount === 0) return null;

  return (
    <>
      <div className="sticky bottom-4 z-20 rounded-2xl border border-emerald-300 dark:border-emerald-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md p-3.5 shadow-xl flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs font-bold text-slate-900 dark:text-white">
          <span className="font-mono-num rounded-lg bg-emerald-700 text-white px-2 py-0.5 text-[11px]">
            {selectedCount}
          </span>
          <span>solicitud(es) seleccionada(s) en tu turno</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setModalDecision('aprobar');
              setComment('');
            }}
            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-3.5 py-1.5 text-xs font-bold text-white cursor-pointer disabled:opacity-60"
          >
            <CheckCircle2 className="h-3.5 w-3.5" /> Aprobar seleccionadas
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setModalDecision('rechazar');
              setComment('');
            }}
            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 px-3.5 py-1.5 text-xs font-bold text-rose-700 dark:text-rose-300 cursor-pointer disabled:opacity-60"
          >
            <XCircle className="h-3.5 w-3.5" /> Rechazar seleccionadas
          </button>
          <button
            type="button"
            onClick={onClear}
            aria-label="Limpiar selección"
            className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" /> Limpiar
          </button>
        </div>
      </div>

      <ResponsiveModal
        open={modalDecision !== null}
        onClose={() => !busy && setModalDecision(null)}
        title={
          modalDecision === 'aprobar'
            ? `Aprobar ${selectedCount} solicitud(es) en lote`
            : `Rechazar ${selectedCount} solicitud(es) en lote`
        }
        maxWidthClass="max-w-lg"
      >
        {modalDecision && (
          <div className="space-y-4">
            <p className="text-xs text-slate-600 dark:text-slate-300">
              {modalDecision === 'aprobar'
                ? 'Se avanzará cada solicitud al siguiente paso de firma (o se activará si eres el último paso).'
                : 'Se rechazarán todas las solicitudes seleccionadas notificándole el motivo a cada solicitante.'}
            </p>
            <textarea
              rows={3}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder={
                modalDecision === 'rechazar'
                  ? 'Motivo obligatorio del rechazo (mínimo 10 caracteres)...'
                  : 'Observación institucional opcional para el historial...'
              }
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 text-xs"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setModalDecision(null)}
                className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={busy || (modalDecision === 'rechazar' && comment.trim().length < 10)}
                onClick={async () => {
                  await onBatchDecide(modalDecision, comment);
                  setModalDecision(null);
                }}
                className={`min-h-[40px] rounded-xl px-4 py-2 text-xs font-bold text-white cursor-pointer disabled:opacity-60 ${
                  modalDecision === 'aprobar' ? 'bg-emerald-700' : 'bg-rose-600'
                }`}
              >
                {busy
                  ? 'Procesando lote...'
                  : modalDecision === 'aprobar'
                    ? 'Confirmar aprobación en lote'
                    : 'Confirmar rechazo en lote'}
              </button>
            </div>
          </div>
        )}
      </ResponsiveModal>
    </>
  );
}
