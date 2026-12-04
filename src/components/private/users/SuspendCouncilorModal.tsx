import React, { useEffect, useState } from 'react';
import { ShieldAlert } from 'lucide-react';
import type { PublicCouncilor } from '../../../types/cmj';
import { ResponsiveModal } from '../../ui/DataTableUI';

export function SuspendCouncilorModal({
  target,
  loading,
  onConfirm,
  onCancel,
}: {
  target: PublicCouncilor | null;
  loading: boolean;
  onConfirm: (reason: string) => void;
  onCancel: () => void;
}) {
  const [reason, setReason] = useState('');

  useEffect(() => {
    if (target) setReason('');
  }, [target]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (reason.trim().length < 5) return;
    onConfirm(reason.trim());
  };

  return (
    <ResponsiveModal
      open={Boolean(target)}
      title={target ? `Suspender acceso · ${target.fullName}` : 'Suspender acceso'}
      subtitle={target?.roleLabel}
      maxWidthClass="sm:max-w-md"
      onClose={() => !loading && onCancel()}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 p-3 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2">
          <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
          <span>
            Al desactivar a {target?.fullName}, también se revocarán sus coordinaciones activas y permisos especiales concedidos. Esta acción queda auditada.
          </span>
        </div>

        <div>
          <label className="block text-xs font-bold text-slate-700 dark:text-slate-200 mb-1.5">
            Motivo obligatorio de la suspensión (mínimo 5 caracteres) *
          </label>
          <textarea
            required
            minLength={5}
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Ej. Renuncia voluntaria radicada ante Mesa Directiva, cambio de residencia o cierre de periodo..."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
          />
        </div>

        <div className="flex justify-end gap-2">
          <button
            type="button"
            disabled={loading}
            onClick={onCancel}
            className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={loading || reason.trim().length < 5}
            className="min-h-[40px] rounded-xl bg-amber-700 hover:bg-amber-800 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
          >
            {loading ? 'Suspendiendo...' : 'Confirmar suspensión'}
          </button>
        </div>
      </form>
    </ResponsiveModal>
  );
}
