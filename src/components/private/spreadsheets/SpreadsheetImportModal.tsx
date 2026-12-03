import React, { useRef, useState } from 'react';
import { AlertCircle, Check, FileSpreadsheet, Upload } from 'lucide-react';
import { ApiRequestError, apiRequest } from '../../../lib/apiClient';
import {
  parseCouncilorImportFile,
  type ImportedCouncilorRow,
} from '../../../lib/excelExport';
import type {
  Commission,
  CouncilorPrivate,
  RoleLabel,
  SpreadsheetColumn,
  SpreadsheetColumnType,
  SpreadsheetDoc,
} from '../../../types/cmj';
import { useToast } from '../../ToastProvider';
import { ResponsiveModal } from '../../ui/DataTableUI';
import { recordAudit } from '../auditHelper';

export function SpreadsheetImportModal({
  open,
  uid,
  actorName,
  actorRoleLabel,
  commissions,
  privateCouncilors,
  onCreatedSpreadsheet,
  onClose,
}: {
  open: boolean;
  uid: string;
  actorName: string;
  actorRoleLabel: RoleLabel;
  commissions: Commission[];
  privateCouncilors: CouncilorPrivate[];
  onCreatedSpreadsheet: (sheet: SpreadsheetDoc) => void;
  onClose: () => void;
}) {
  const { showToast } = useToast();
  const [mode, setMode] = useState<'custom_sheet' | 'councilors'>('custom_sheet');
  const fileRef = useRef<HTMLInputElement | null>(null);

  // Modo A: Planilla libre
  const [customTitle, setCustomTitle] = useState('');
  const [customCategory, setCustomCategory] = useState('General');
  const [parsedCols, setParsedCols] = useState<SpreadsheetColumn[]>([]);
  const [parsedRows, setParsedRows] = useState<Array<Record<string, string | number>>>([]);
  const [savingCustom, setSavingCustom] = useState(false);

  // Modo B: Consejeros
  const [importPreview, setImportPreview] = useState<ImportedCouncilorRow[]>([]);
  const [importHeaderErrors, setImportHeaderErrors] = useState<string[]>([]);
  const [importingCouncilors, setImportingCouncilors] = useState(false);

  const inferType = (values: unknown[]): SpreadsheetColumnType => {
    const nonEmpty = values.filter((v) => String(v ?? '').trim() !== '');
    if (nonEmpty.length === 0) return 'text';
    const allNum = nonEmpty.every((v) => !Number.isNaN(Number(String(v).replace(/[$,]/g, ''))));
    if (allNum) return 'number';
    return 'text';
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      if (mode === 'councilors') {
        const existingEmails = privateCouncilors.map((p) => p.email);
        const parsed = await parseCouncilorImportFile(file, commissions, existingEmails);
        setImportHeaderErrors(parsed.headerErrors);
        setImportPreview(parsed.rows);
        if (parsed.headerErrors.length > 0) {
          showToast(parsed.headerErrors[0], 'error');
        }
      } else {
        const XLSX = await import('xlsx');
        const buf = await file.arrayBuffer();
        const wb = XLSX.read(buf, { type: 'array' });
        const firstSheet = wb.SheetNames[0];
        if (!firstSheet) {
          showToast('El archivo no contiene hojas legibles.', 'error');
          return;
        }
        const rawMatrix = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[firstSheet], {
          header: 1,
          defval: '',
        });
        const nonEmptyRows = rawMatrix.filter(
          (row) => Array.isArray(row) && row.some((cell) => String(cell ?? '').trim() !== '')
        );
        if (nonEmptyRows.length < 2) {
          showToast('Se necesita al menos una fila de encabezados y una fila de datos.', 'error');
          return;
        }
        const headers = (nonEmptyRows[0] as unknown[]).map((h, idx) =>
          String(h || `Columna ${idx + 1}`).trim()
        );
        const dataRows = nonEmptyRows.slice(1, 501);
        const cols: SpreadsheetColumn[] = headers.map((label, idx) => {
          const key =
            label
              .toLowerCase()
              .replace(/[^a-z0-9]+/g, '_')
              .replace(/^_|_$/g, '') || `col_${idx + 1}`;
          const colVals = dataRows.map((r) => (r as unknown[])[idx]);
          return {
            key: `${key}_${idx}`,
            label,
            type: inferType(colVals),
            width: 150,
          };
        });
        const rows = dataRows.map((r) => {
          const obj: Record<string, string | number> = {};
          cols.forEach((c, idx) => {
            const val = (r as unknown[])[idx];
            obj[c.key] =
              c.type === 'number' && val !== '' && !Number.isNaN(Number(val))
                ? Number(val)
                : String(val ?? '');
          });
          return obj;
        });
        setParsedCols(cols);
        setParsedRows(rows);
        if (!customTitle) setCustomTitle(file.name.replace(/\.[^.]+$/, ''));
        showToast(`${rows.length} filas leídas (${cols.length} columnas)`, 'success');
      }
    } catch {
      showToast('No fue posible procesar el archivo Excel o CSV.', 'error');
    }
    e.target.value = '';
  };

  const handleSaveCustomSheet = async () => {
    if (!customTitle.trim() || parsedCols.length === 0) return;
    setSavingCustom(true);
    try {
      const res = await apiRequest<{ ok: boolean; spreadsheet: SpreadsheetDoc }>(
        '/api/spreadsheets',
        {
          method: 'POST',
          body: {
            title: customTitle.trim(),
            category: customCategory,
            sourceType: 'importada',
            columnsJson: parsedCols,
            rowsJson: parsedRows,
          },
        }
      );
      showToast('Planilla importada y guardada', 'success');
      onCreatedSpreadsheet(res.spreadsheet);
      onClose();
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'No se pudo guardar la planilla importada',
        'error'
      );
    } finally {
      setSavingCustom(false);
    }
  };

  const handleConfirmCouncilors = async () => {
    const valids = importPreview.filter((r) => r.valid);
    if (!valids.length) return;
    setImportingCouncilors(true);
    try {
      const res = await apiRequest<{ imported: number; ok: boolean }>('/api/councilors/bulk', {
        method: 'POST',
        body: { items: valids },
      });
      await recordAudit({
        uid,
        actorName,
        actorRoleLabel,
        action: 'Importó consejeros desde planilla Excel/CSV',
        module: 'Planillas',
        targetTitle: `${res.imported} registros habilitados`,
      });
      setImportPreview([]);
      setImportHeaderErrors([]);
      showToast(`${res.imported} consejero(s) habilitados correctamente`, 'success');
      onClose();
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'Error al importar consejeros',
        'error'
      );
    } finally {
      setImportingCouncilors(false);
    }
  };

  return (
    <ResponsiveModal
      open={open}
      title="Importar Archivo Excel o CSV"
      subtitle="Crea una planilla institucional editable o carga masivamente el directorio de consejeros"
      maxWidthClass="sm:max-w-2xl"
      onClose={onClose}
    >
      <div className="space-y-4 text-xs">
        <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 gap-1">
          <button
            type="button"
            onClick={() => setMode('custom_sheet')}
            className={`rounded-lg px-3 py-1.5 font-semibold cursor-pointer ${
              mode === 'custom_sheet'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            Nueva Planilla Libre
          </button>
          <button
            type="button"
            onClick={() => setMode('councilors')}
            className={`rounded-lg px-3 py-1.5 font-semibold cursor-pointer ${
              mode === 'councilors'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            Importar Consejeros (Directorio)
          </button>
        </div>

        <input
          ref={fileRef}
          type="file"
          accept=".xlsx,.xls,.csv"
          onChange={handleFileChange}
          className="hidden"
        />

        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-5 text-center space-y-2">
          <FileSpreadsheet className="h-7 w-7 mx-auto text-emerald-700 dark:text-emerald-400" />
          <p className="font-semibold text-slate-800 dark:text-slate-200">
            {mode === 'councilors'
              ? 'Columnas requeridas: Nombre y Correo (Opcionales: Cargo, Comisión, Filiación, Organización, Teléfono)'
              : 'Selecciona cualquier archivo .xlsx, .xls o .csv con fila de encabezados'}
          </p>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 text-white px-4 py-1.5 font-semibold cursor-pointer"
          >
            <Upload className="h-3.5 w-3.5" /> Seleccionar archivo
          </button>
        </div>

        {mode === 'custom_sheet' && parsedCols.length > 0 && (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                value={customTitle}
                onChange={(e) => setCustomTitle(e.target.value)}
                placeholder="Nombre de la planilla"
                className="sm:col-span-2 min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3"
              />
              <input
                type="text"
                value={customCategory}
                onChange={(e) => setCustomCategory(e.target.value)}
                placeholder="Categoría"
                className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3"
              />
            </div>
            <div className="max-h-48 overflow-auto border border-slate-200 dark:border-slate-800 rounded-xl">
              <table className="w-full text-[11px] text-left">
                <thead className="bg-slate-100 dark:bg-slate-800">
                  <tr>
                    {parsedCols.map((c) => (
                      <th key={c.key} className="p-2 border-b border-slate-200 dark:border-slate-700">
                        {c.label}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {parsedRows.slice(0, 6).map((r, idx) => (
                    <tr key={idx} className="border-b border-slate-100 dark:border-slate-800">
                      {parsedCols.map((c) => (
                        <td key={c.key} className="p-2 truncate max-w-[160px]">
                          {String(r[c.key] ?? '')}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                disabled={savingCustom || !customTitle.trim()}
                onClick={() => void handleSaveCustomSheet()}
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 text-white px-4 py-1.5 font-semibold cursor-pointer disabled:opacity-50"
              >
                <Check className="h-3.5 w-3.5" />
                {savingCustom ? 'Guardando...' : `Crear planilla (${parsedRows.length} filas)`}
              </button>
            </div>
          </div>
        )}

        {mode === 'councilors' && (importHeaderErrors.length > 0 || importPreview.length > 0) && (
          <div className="space-y-3">
            {importHeaderErrors.length > 0 && (
              <div className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 p-3 space-y-1">
                {importHeaderErrors.map((err, i) => (
                  <p key={i} className="font-semibold text-rose-700 dark:text-rose-300 flex items-center gap-1.5">
                    <AlertCircle className="h-3.5 w-3.5 shrink-0" /> {err}
                  </p>
                ))}
              </div>
            )}

            {importPreview.length > 0 && (
              <>
                <div className="max-h-48 overflow-auto border border-slate-200 dark:border-slate-800 rounded-xl">
                  <table className="w-full text-[11px] text-left">
                    <thead className="bg-slate-100 dark:bg-slate-800">
                      <tr>
                        <th className="p-2">Fila</th>
                        <th className="p-2">Nombre</th>
                        <th className="p-2">Correo</th>
                        <th className="p-2">Validación</th>
                      </tr>
                    </thead>
                    <tbody>
                      {importPreview.map((r) => (
                        <tr key={r.rowNumber} className="border-b border-slate-100 dark:border-slate-800">
                          <td className="p-2 font-mono-num">#{r.rowNumber}</td>
                          <td className="p-2 font-medium">{r.fullName}</td>
                          <td className="p-2">{r.email || '—'}</td>
                          <td className="p-2">
                            {r.valid ? (
                              <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                                Lista{r.warnings.length ? ` (${r.warnings.join('; ')})` : ''}
                              </span>
                            ) : (
                              <span className="text-rose-600 dark:text-rose-400 font-semibold">
                                {r.errors.join(' · ')}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <div className="flex justify-end">
                  <button
                    type="button"
                    disabled={importingCouncilors || importPreview.filter((r) => r.valid).length === 0}
                    onClick={() => void handleConfirmCouncilors()}
                    className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 text-white px-4 py-1.5 font-semibold cursor-pointer disabled:opacity-50"
                  >
                    <Check className="h-3.5 w-3.5" />
                    {importingCouncilors
                      ? 'Importando...'
                      : `Habilitar ${importPreview.filter((r) => r.valid).length} consejeros`}
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </ResponsiveModal>
  );
}
