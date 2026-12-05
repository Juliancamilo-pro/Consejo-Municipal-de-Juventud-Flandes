import React, { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, RotateCcw, Trash2 } from 'lucide-react';
import { ApiRequestError, apiRequest } from '../../../lib/apiClient';
import { formatBogotaDateTime } from '../../../lib/formatters';
import type { PortalActa } from '../../../types/cmj';
import { useToast } from '../../ToastProvider';
import { ResponsiveModal } from '../../ui/DataTableUI';

type TrashedActaItem = PortalActa & { daysRemaining: number };

export function ActaTrashModal({
  open,
  onClose,
  onRestoredOrPurged,
}: {
  open: boolean;
  onClose: () => void;
  onRestoredOrPurged?: () => void;
}) {
  const { showToast } = useToast();
  const [items, setItems] = useState<TrashedActaItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [permanentTargetId, setPermanentTargetId] = useState<string | null>(null);
  const [permanentConfirmText, setPermanentConfirmText] = useState('');

  const loadTrash = useCallback(async () => {
    setLoading(true);
    try {
      const resp = await apiRequest<{ trashedActas: TrashedActaItem[] }>('/api/actas/trash', {
        skipRefresh: true,
      });
      setItems(resp.trashedActas || []);
    } catch (error) {
      showToast(
        error instanceof ApiRequestError ? error.message : 'No fue posible cargar la papelera.',
        'error'
      );
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    if (open) {
      setPermanentTargetId(null);
      setPermanentConfirmText('');
      void loadTrash();
    }
  }, [open, loadTrash]);

  const handleRestore = async (acta: TrashedActaItem) => {
    setBusyId(acta.id);
    try {
      await apiRequest(`/api/actas/${acta.id}/restore`, { method: 'POST', body: {} });
      setItems((prev) => prev.filter((x) => x.id !== acta.id));
      onRestoredOrPurged?.();
      showToast(`${acta.consecutive} restaurada al listado activo`, 'success');
    } catch (error) {
      showToast(
        error instanceof ApiRequestError ? error.message : 'No fue posible restaurar el acta.',
        'error'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handlePermanentDelete = async (acta: TrashedActaItem) => {
    if (permanentConfirmText.trim().toUpperCase() !== 'BORRAR') return;
    setBusyId(acta.id);
    try {
      await apiRequest(`/api/actas/${acta.id}`, {
        method: 'DELETE',
        body: {
          permanent: true,
          confirmText: 'BORRAR',
          confirmSigned: true,
          reason: acta.deleteReason || 'Eliminación definitiva desde papelera',
        },
      });
      setItems((prev) => prev.filter((x) => x.id !== acta.id));
      setPermanentTargetId(null);
      setPermanentConfirmText('');
      onRestoredOrPurged?.();
      showToast(`${acta.consecutive} eliminada definitivamente`, 'info');
    } catch (error) {
      showToast(
        error instanceof ApiRequestError
          ? error.message
          : 'No fue posible eliminar definitivamente el acta.',
        'error'
      );
    } finally {
      setBusyId(null);
    }
  };

  return (
    <ResponsiveModal
      open={open}
      onClose={onClose}
      title="Papelera de Actas (Recuperable 30 días)"
      subtitle="Las actas borradas permanecen recuperables 30 días antes de su purga definitiva."
      maxWidthClass="sm:max-w-3xl"
    >
      <div className="space-y-4">
        {loading ? (
          <div className="space-y-2.5 py-2">
            {[1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="h-20 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-900 animate-pulse"
              />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-xs text-slate-500 space-y-2">
            <Trash2 className="h-7 w-7 mx-auto text-slate-400" />
            <p className="font-semibold text-slate-700 dark:text-slate-200">
              La papelera de actas está vacía
            </p>
            <p>
              Cuando envíes un acta a la papelera aparecerá aquí con su consecutivo, motivo y plazo
              de recuperación.
            </p>
          </div>
        ) : (
          <div className="max-h-[58vh] overflow-y-auto divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
            {items.map((a) => {
              const isConfirmingPerm = permanentTargetId === a.id;
              return (
                <div key={a.id} className="p-3.5 bg-white dark:bg-slate-900 space-y-2.5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="font-mono-num font-extrabold text-emerald-700 dark:text-emerald-400">
                          {a.consecutive}
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className="font-mono-num text-[11px] font-bold text-amber-700 dark:text-amber-400">
                          {a.daysRemaining} día(s) restante(s)
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className="text-[11px] text-slate-500">
                          Por {a.deletedByName || 'Usuario'} ({formatBogotaDateTime(a.deletedAt || '')})
                        </span>
                      </div>
                      <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                        {a.title}
                      </p>
                      {a.deleteReason && (
                        <p className="text-[11px] text-slate-600 dark:text-slate-400">
                          Motivo: {a.deleteReason}
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={busyId === a.id}
                        onClick={() => void handleRestore(a)}
                        className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-3.5 py-1.5 text-xs font-bold text-white disabled:opacity-50 cursor-pointer"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        Restaurar
                      </button>
                      <button
                        type="button"
                        disabled={busyId === a.id}
                        onClick={() => {
                          setPermanentTargetId(isConfirmingPerm ? null : a.id);
                          setPermanentConfirmText('');
                        }}
                        className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/30 px-3 py-1.5 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-100 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Eliminar definitivo
                      </button>
                    </div>
                  </div>

                  {isConfirmingPerm && (
                    <div className="rounded-xl border border-rose-200 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/30 p-3 flex flex-col sm:flex-row sm:items-center gap-2">
                      <p className="text-[11px] font-semibold text-rose-800 dark:text-rose-200 flex items-center gap-1.5 flex-1">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                        Escribe BORRAR para destruir definitivamente {a.consecutive} (irreversible):
                      </p>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={permanentConfirmText}
                          onChange={(e) => setPermanentConfirmText(e.target.value)}
                          placeholder="BORRAR"
                          className="w-28 min-h-[34px] rounded-lg border border-rose-300 dark:border-rose-700 bg-white dark:bg-slate-950 px-2.5 py-1 text-xs font-mono-num"
                        />
                        <button
                          type="button"
                          disabled={
                            busyId === a.id ||
                            permanentConfirmText.trim().toUpperCase() !== 'BORRAR'
                          }
                          onClick={() => void handlePermanentDelete(a)}
                          className="min-h-[34px] rounded-lg bg-rose-700 hover:bg-rose-800 px-3 py-1 text-xs font-bold text-white disabled:opacity-50 cursor-pointer"
                        >
                          Confirmar
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div className="flex justify-end pt-1">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-1.5 text-xs font-semibold cursor-pointer"
          >
            Cerrar
          </button>
        </div>
      </div>
    </ResponsiveModal>
  );
}
