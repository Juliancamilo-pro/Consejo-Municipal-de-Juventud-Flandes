import React, { useEffect, useState } from 'react';
import { AlertTriangle, Trash2 } from 'lucide-react';
import type { PortalActa } from '../../../types/cmj';
import { ResponsiveModal } from '../../ui/DataTableUI';

export function ActaDeleteModal({
  acta,
  deleting,
  onClose,
  onConfirm,
}: {
  acta: PortalActa | null;
  deleting: boolean;
  onClose: () => void;
  onConfirm: (payload: {
    confirmText: string;
    reason: string;
    confirmSigned: boolean;
  }) => Promise<void>;
}) {
  const [confirmText, setConfirmText] = useState('');
  const [reason, setReason] = useState('');
  const [confirmSigned, setConfirmSigned] = useState(false);

  useEffect(() => {
    setConfirmText('');
    setReason('');
    setConfirmSigned(false);
  }, [acta?.id]);

  if (!acta) return null;

  const isSignedOrArchived = acta.status === 'firmada' || acta.status === 'archivada';
  const normalizedConfirm = confirmText.trim().toUpperCase();
  const textMatches =
    normalizedConfirm === 'BORRAR' ||
    normalizedConfirm === acta.consecutive.trim().toUpperCase();
  const canSubmit = textMatches && (!isSignedOrArchived || confirmSigned) && !deleting;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    await onConfirm({
      confirmText: confirmText.trim(),
      reason: reason.trim(),
      confirmSigned,
    });
  };

  return (
    <ResponsiveModal
      open={Boolean(acta)}
      onClose={onClose}
      title="Borrar acta"
      subtitle={`${acta.consecutive} · ${acta.title}`}
      maxWidthClass="sm:max-w-lg"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/80 dark:bg-rose-950/30 p-3.5 text-xs text-rose-900 dark:text-rose-200 space-y-1.5">
          <p className="font-bold flex items-center gap-1.5">
            <AlertTriangle className="h-4 w-4 text-rose-600 dark:text-rose-400 shrink-0" />
            Advertencia institucional · Esta acción no se puede deshacer en Transparencia
          </p>
          <p className="leading-relaxed">
            El acta pasará de inmediato a la <strong>Papelera recuperable durante 30 días</strong>,
            se ocultará automáticamente del portal público y quedará registrada en el log de auditoría.
            Pasados 30 días podrá eliminarse definitivamente.
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-3 text-xs space-y-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-mono-num font-extrabold text-emerald-700 dark:text-emerald-400">
              {acta.consecutive}
            </span>
            <span className="text-[11px] font-bold uppercase text-slate-600 dark:text-slate-300">
              Estado actual: {acta.status}
            </span>
          </div>
          <p className="font-semibold text-slate-900 dark:text-white">{acta.title}</p>
        </div>

        {isSignedOrArchived && (
          <label className="flex items-start gap-2.5 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 p-3 text-xs text-amber-900 dark:text-amber-200 cursor-pointer">
            <input
              type="checkbox"
              checked={confirmSigned}
              onChange={(e) => setConfirmSigned(e.target.checked)}
              className="mt-0.5"
            />
            <span>
              <strong>Acta con firmas oficiales ({acta.signatures.length}):</strong> confirmo que
              cuento con autorización de Mesa Directiva o Presidencia para enviar esta acta a la
              papelera institucional.
            </span>
          </label>
        )}

        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
            Motivo del borrado (recomendado para auditoría)
          </label>
          <input
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Ej: Acta duplicada o reemplazada por versión corregida..."
            className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1">
            Escribe <span className="font-mono-num text-rose-700 dark:text-rose-400">BORRAR</span> o
            el consecutivo <span className="font-mono-num">{acta.consecutive}</span> para confirmar
          </label>
          <input
            type="text"
            required
            autoFocus
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
            placeholder={`BORRAR o ${acta.consecutive}`}
            className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs font-mono-num"
          />
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            disabled={deleting}
            onClick={onClose}
            className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={!canSubmit}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-rose-700 hover:bg-rose-800 px-4 py-2 text-xs font-bold text-white disabled:opacity-50 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" />
            {deleting ? 'Enviando a papelera...' : 'Mover a papelera (30 días)'}
          </button>
        </div>
      </form>
    </ResponsiveModal>
  );
}
