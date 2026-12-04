import React, { useState } from 'react';
import { AlertTriangle, CheckCircle2, FileSpreadsheet, Upload } from 'lucide-react';
import { ApiRequestError, apiRequest, triggerPortalRefresh } from '../../../lib/apiClient';
import {
  type ImportCouncilorParseResult,
  parseCouncilorImportFile,
} from '../../../lib/excelExport';
import type { Commission } from '../../../types/cmj';
import { useToast } from '../../ToastProvider';
import { ResponsiveModal } from '../../ui/DataTableUI';

export function UserBulkImportModal({
  open,
  onClose,
  commissions,
  existingEmails,
}: {
  open: boolean;
  onClose: () => void;
  commissions: Commission[];
  existingEmails: string[];
}) {
  const { showToast } = useToast();
  const [parseResult, setParseResult] = useState<ImportCouncilorParseResult | null>(null);
  const [parsing, setParsing] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setParsing(true);
    try {
      const res = await parseCouncilorImportFile(file, commissions, existingEmails);
      setParseResult(res);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'No se pudo leer el archivo Excel/CSV.',
        'error'
      );
      setParseResult(null);
    } finally {
      setParsing(false);
      e.target.value = '';
    }
  };

  const validRows = parseResult?.rows.filter((r) => r.valid) || [];

  const handleImport = async () => {
    if (validRows.length === 0) return;
    setSubmitting(true);
    try {
      const res = await apiRequest<{ imported: number; skippedCount: number }>(
        '/api/councilors/bulk',
        {
          method: 'POST',
          body: {
            items: validRows.map((r) => ({
              fullName: r.fullName,
              email: r.email,
              roleLabel: r.roleLabel,
              commissionId: r.commissionId,
              affiliationType: r.affiliationType,
              affiliationName: r.affiliationName,
              phone: r.phone,
            })),
          },
        }
      );
      triggerPortalRefresh();
      showToast(
        `Se importaron ${res.imported} consejero(s)${
          res.skippedCount > 0 ? ` · ${res.skippedCount} omitido(s)` : ''
        }`,
        'success'
      );
      setParseResult(null);
      onClose();
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'No fue posible importar la planilla',
        'error'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ResponsiveModal
      open={open}
      title="Importación Masiva desde Excel o CSV"
      subtitle="Columnas esperadas: Nombre, Correo, Cargo, Comisión, Filiación, Organización, Teléfono"
      maxWidthClass="sm:max-w-3xl"
      onClose={() => !submitting && onClose()}
    >
      <div className="space-y-4">
        <label className="flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60 p-6 text-center cursor-pointer hover:border-emerald-500 transition-colors">
          <FileSpreadsheet className="h-8 w-8 text-emerald-600" />
          <div className="text-xs">
            <span className="font-bold text-slate-900 dark:text-white">
              {parsing ? 'Analizando archivo...' : 'Selecciona un archivo .xlsx, .xls o .csv'}
            </span>
            <p className="text-slate-500 mt-0.5">Máximo 100 registros por carga.</p>
          </div>
          <input
            type="file"
            accept=".xlsx,.xls,.csv"
            onChange={handleFileChange}
            className="sr-only"
          />
        </label>

        {parseResult && (
          <div className="space-y-3">
            {parseResult.headerErrors.length > 0 && (
              <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 p-3 text-xs text-rose-800 dark:text-rose-200 space-y-1">
                {parseResult.headerErrors.map((err, i) => (
                  <p key={i} className="font-semibold flex items-center gap-1.5">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    {err}
                  </p>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-slate-700 dark:text-slate-200 font-mono-num">
                Total filas: {parseResult.totalRows} · Válidas: {validRows.length} · Con errores:{' '}
                {parseResult.rows.length - validRows.length}
              </span>
            </div>

            {parseResult.rows.length > 0 && (
              <div className="max-h-64 overflow-y-auto rounded-xl border border-slate-200 dark:border-slate-800">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-slate-100 dark:bg-slate-800 text-[11px] text-slate-600 dark:text-slate-300">
                    <tr>
                      <th className="py-2 px-2.5">Fila</th>
                      <th className="py-2 px-2.5">Nombre</th>
                      <th className="py-2 px-2.5">Correo</th>
                      <th className="py-2 px-2.5">Cargo</th>
                      <th className="py-2 px-2.5">Validación</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {parseResult.rows.map((r) => (
                      <tr key={r.rowNumber}>
                        <td className="py-2 px-2.5 font-mono-num">{r.rowNumber}</td>
                        <td className="py-2 px-2.5 font-medium">{r.fullName}</td>
                        <td className="py-2 px-2.5">{r.email || '—'}</td>
                        <td className="py-2 px-2.5">{r.roleLabel}</td>
                        <td className="py-2 px-2.5">
                          {r.errors.length > 0 ? (
                            <span className="text-rose-600 font-semibold">
                              {r.errors.join(' · ')}
                            </span>
                          ) : r.warnings.length > 0 ? (
                            <span className="text-amber-600">{r.warnings.join(' · ')}</span>
                          ) : (
                            <span className="text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1">
                              <CheckCircle2 className="h-3 w-3" /> Listo
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="button"
            disabled={submitting || validRows.length === 0}
            onClick={handleImport}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
          >
            <Upload className="h-3.5 w-3.5" />
            {submitting
              ? 'Importando...'
              : `Importar ${validRows.length} válido(s)`}
          </button>
        </div>
      </div>
    </ResponsiveModal>
  );
}
