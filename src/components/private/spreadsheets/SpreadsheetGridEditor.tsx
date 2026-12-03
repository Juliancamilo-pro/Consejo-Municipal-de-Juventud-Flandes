import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  ArrowLeft,
  History,
  Lock,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Unlock,
} from 'lucide-react';
import { ApiRequestError, apiRequest } from '../../../lib/apiClient';
import {
  buildCleanExportFileName,
  exportStyledWorkbookBlob,
  type UnifiedExportColumn,
  type UnifiedExportOptions,
} from '../../../lib/export';
import type {
  Commission,
  PublicCouncilor,
  RoleLabel,
  RoleTerm,
  SpreadsheetColumn,
  SpreadsheetColumnType,
  SpreadsheetDoc,
} from '../../../types/cmj';
import { ExportMenu } from '../../export/ExportMenu';
import { useToast } from '../../ToastProvider';
import { ResponsiveModal } from '../../ui/DataTableUI';
import { recordAudit } from '../auditHelper';
import {
  formatCellForDisplay,
  getColumnLetter,
  getComputedCellDisplay,
} from './spreadsheetFormulas';

export function SpreadsheetGridEditor({
  sheet,
  uid,
  actorName,
  actorRoleLabel,
  isLeadership,
  canUploadDocs,
  commissions,
  publicCouncilors,
  roleTerms,
  onBack,
}: {
  sheet: SpreadsheetDoc;
  uid: string;
  actorName: string;
  actorRoleLabel: RoleLabel;
  isLeadership: boolean;
  canUploadDocs: boolean;
  commissions: Commission[];
  publicCouncilors: PublicCouncilor[];
  roleTerms: RoleTerm[];
  onBack: () => void;
}) {
  const { showToast } = useToast();
  const [title, setTitle] = useState(sheet.title);
  const [category, setCategory] = useState(sheet.category);
  const [columns, setColumns] = useState<SpreadsheetColumn[]>(sheet.columnsJson || []);
  const [rows, setRows] = useState<Array<Record<string, string | number>>>(sheet.rowsJson || []);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [locking, setLocking] = useState(false);
  const [archivingDoc, setArchivingDoc] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [versionNote, setVersionNote] = useState('');
  const [colEditorOpen, setColEditorOpen] = useState(false);
  const [newColLabel, setNewColLabel] = useState('');
  const [newColType, setNewColType] = useState<SpreadsheetColumnType>('text');
  const [newColFormula, setNewColFormula] = useState('=SUM(B:C)');
  const [newColOptions, setNewColOptions] = useState('Pendiente, En gestión, Cumplido');

  useEffect(() => {
    setTitle(sheet.title);
    setCategory(sheet.category);
    setColumns(sheet.columnsJson || []);
    setRows(sheet.rowsJson || []);
    setDirty(false);
  }, [sheet.id, sheet.version]);

  const lockedByOther = Boolean(sheet.locked && sheet.lockedByUid && sheet.lockedByUid !== uid);
  const readOnly = lockedByOther && !isLeadership;

  const computedRows = useMemo(
    () =>
      rows.map((r, rIdx) => {
        const out: Record<string, string | number> = { ...r };
        columns.forEach((col) => {
          out[col.key] = getComputedCellDisplay(col, r, columns, rows, rIdx);
        });
        return out;
      }),
    [rows, columns]
  );

  const totalsRow = useMemo(() => {
    const out: Record<string, unknown> = {};
    columns.forEach((col, idx) => {
      if (idx === 0) {
        out[col.key] = `TOTAL (${computedRows.length} filas)`;
      } else if (col.type === 'number' || col.type === 'currency' || col.type === 'formula') {
        const sum = computedRows.reduce((acc, r) => {
          const v = Number(r[col.key]);
          return Number.isFinite(v) ? acc + v : acc;
        }, 0);
        out[col.key] = Math.round(sum * 100) / 100;
      } else if (col.type === 'percent' && computedRows.length > 0) {
        const avg =
          computedRows.reduce((acc, r) => {
            const v = Number(r[col.key]);
            return Number.isFinite(v) ? acc + v : acc;
          }, 0) / computedRows.length;
        out[col.key] = Math.round(avg * 100) / 100;
      } else {
        out[col.key] = '';
      }
    });
    return out;
  }, [columns, computedRows]);

  const exportOptions = useMemo<UnifiedExportOptions>(() => {
    const excelCols: UnifiedExportColumn[] = columns.map((c) => ({
      key: c.key,
      header: c.label,
      type:
        c.type === 'currency'
          ? 'currency'
          : c.type === 'percent'
          ? 'percent'
          : c.type === 'number' || c.type === 'formula'
          ? 'number'
          : c.type === 'date'
          ? 'date'
          : 'text',
      minWidth: 14,
      maxWidth: 36,
      wrap: c.type === 'text',
    }));
    const exportRows = computedRows.map((r) => {
      const next: Record<string, unknown> = { ...r };
      columns.forEach((c) => {
        if (c.type === 'percent' && typeof next[c.key] === 'number') {
          next[c.key] = Number(next[c.key]) / 100;
        }
      });
      return next;
    });
    const exportTotals = { ...totalsRow };
    columns.forEach((c) => {
      if (c.type === 'percent' && typeof exportTotals[c.key] === 'number') {
        exportTotals[c.key] = Number(exportTotals[c.key]) / 100;
      }
    });
    return {
      fileType: 'Planilla',
      fileDetail: title.slice(0, 28),
      reportTitle: title,
      subtitle: `${category} · Versión ${sheet.version}`,
      moduleName: 'Planillas',
      generatedBy: `${actorName} (${actorRoleLabel})`,
      columns: excelCols,
      rows: exportRows,
      totalsRow: exportTotals,
      signatures: {
        scope: sheet.commissionId ? 'commission' : 'cmj',
        commissionId: sheet.commissionId || undefined,
        roleTerms,
        publicCouncilors,
        commissions,
      },
    };
  }, [
    columns,
    computedRows,
    totalsRow,
    title,
    category,
    sheet.version,
    sheet.commissionId,
    actorName,
    actorRoleLabel,
    roleTerms,
    publicCouncilors,
    commissions,
  ]);

  const handleSave = async (saveVersion: boolean) => {
    setSaving(true);
    try {
      await apiRequest(`/api/spreadsheets/${encodeURIComponent(sheet.id)}`, {
        method: 'PATCH',
        body: {
          title: title.trim() || sheet.title,
          category,
          columnsJson: columns,
          rowsJson: rows,
          saveVersion,
          versionNote: saveVersion ? versionNote.trim() : undefined,
        },
      });
      setDirty(false);
      if (saveVersion) setVersionNote('');
      await recordAudit({
        uid,
        actorName,
        actorRoleLabel,
        action: saveVersion ? 'Guardó nueva versión de planilla' : 'Actualizó planilla',
        module: 'Planillas',
        targetTitle: title,
      });
      showToast(
        saveVersion ? 'Nueva versión guardada en el historial' : 'Cambios guardados',
        'success'
      );
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'No fue posible guardar la planilla',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleToggleLock = async () => {
    setLocking(true);
    try {
      await apiRequest(
        `/api/spreadsheets/${encodeURIComponent(sheet.id)}/${sheet.locked ? 'unlock' : 'lock'}`,
        { method: 'POST' }
      );
      showToast(
        sheet.locked ? 'Planilla liberada para edición compartida' : 'Planilla bloqueada para edición exclusiva',
        'info'
      );
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'No se pudo cambiar el bloqueo',
        'error'
      );
    } finally {
      setLocking(false);
    }
  };

  const handleRestoreVersion = async (idx: number, ver: number) => {
    try {
      await apiRequest(`/api/spreadsheets/${encodeURIComponent(sheet.id)}/restore`, {
        method: 'POST',
        body: { versionIndex: idx },
      });
      setHistoryOpen(false);
      showToast(`Versión v${ver} restaurada`, 'success');
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'No fue posible restaurar',
        'error'
      );
    }
  };

  const handleSaveCopyToDocuments = async () => {
    setArchivingDoc(true);
    try {
      const excelCols = exportOptions.columns || [];
      const blob = await exportStyledWorkbookBlob({
        reportTitle: title,
        moduleName: 'Planillas',
        generatedBy: `${actorName} (${actorRoleLabel})`,
        signatures: exportOptions.signatures,
        sheets: [
          {
            name: title.slice(0, 28) || 'Datos',
            title,
            columns: excelCols,
            rows: exportOptions.rows || [],
            totalsRow: exportOptions.totalsRow,
          },
        ],
      });
      const safeName = buildCleanExportFileName('Planilla', 'xlsx', title.slice(0, 24));
      const xlsxMime =
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const result = String(reader.result || '');
          const comma = result.indexOf(',');
          resolve(comma >= 0 ? result.slice(comma + 1) : result);
        };
        reader.onerror = () => reject(new Error('No se pudo codificar la planilla.'));
        reader.readAsDataURL(blob);
      });
      const media = await apiRequest<{
        url: string;
        storagePath?: string;
        fileName: string;
        mimeType: string;
        fileSize: number;
      }>('/api/media/upload', {
        method: 'POST',
        body: {
          folder: 'documents',
          fileName: safeName,
          mimeType: xlsxMime,
          fileSize: blob.size,
          base64Data,
        },
        skipRefresh: true,
      });
      await apiRequest('/api/documents', {
        method: 'POST',
        body: {
          title: `${title} (v${sheet.version})`,
          description: `Copia archivada desde Planillas CMJ (${rows.length} registros).`,
          folder: 'Informes',
          category: 'Informe',
          tags: ['planilla', category.toLowerCase()],
          version: `v${sheet.version}.0`,
          fileUrl: media.url,
          storagePath: media.storagePath || '',
          fileName: media.fileName || safeName,
          mimeType: media.mimeType,
          fileSize: media.fileSize,
          visibility: 'privado',
          accessScope: 'todos_consejeros',
          commissionId: sheet.commissionId || '',
        },
      });
      showToast('Copia Excel (.xlsx) guardada en el Archivo Documental', 'success');
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'No fue posible archivar en Documentos',
        'error'
      );
    } finally {
      setArchivingDoc(false);
    }
  };

  const handleAddRow = () => {
    const empty: Record<string, string | number> = {};
    columns.forEach((c) => {
      empty[c.key] = c.type === 'number' || c.type === 'currency' || c.type === 'percent' ? 0 : '';
    });
    setRows((prev) => [...prev, empty]);
    setDirty(true);
  };

  const handleDeleteRow = (idx: number) => {
    setRows((prev) => prev.filter((_, i) => i !== idx));
    setDirty(true);
  };

  const handleAddColumn = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newColLabel.trim()) return;
    const key =
      newColLabel
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '_')
        .replace(/^_|_$/g, '') || `col_${columns.length + 1}`;
    const uniqueKey = columns.some((c) => c.key === key) ? `${key}_${columns.length + 1}` : key;
    const col: SpreadsheetColumn = {
      key: uniqueKey,
      label: newColLabel.trim(),
      type: newColType,
      width: 150,
      ...(newColType === 'formula' ? { formula: newColFormula.trim() || '=0' } : {}),
      ...(newColType === 'select'
        ? {
            options: newColOptions
              .split(',')
              .map((o) => o.trim())
              .filter(Boolean),
          }
        : {}),
    };
    setColumns((prev) => [...prev, col]);
    setNewColLabel('');
    setColEditorOpen(false);
    setDirty(true);
  };

  const handleRemoveColumn = (key: string) => {
    if (columns.length <= 1) return;
    setColumns((prev) => prev.filter((c) => c.key !== key));
    setDirty(true);
  };

  return (
    <div className="space-y-4">
      {/* Barra superior del editor */}
      <div className="cmj-card p-4 sm:p-5 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBack}
              className="min-h-[36px] inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> Volver
            </button>
            <div className="min-w-0 flex-1">
              <input
                type="text"
                disabled={readOnly}
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  setDirty(true);
                }}
                aria-label="Título de la planilla"
                className="w-full text-base sm:text-lg font-bold text-slate-900 dark:text-white bg-transparent border-b border-transparent focus:border-emerald-600 focus:outline-none truncate"
              />
              <p className="text-[11px] text-slate-500 font-mono-num">
                {category} · Versión v{sheet.version} · {rows.length} filas ·{' '}
                {sheet.locked
                  ? `Bloqueada por ${sheet.lockedByName}`
                  : 'Edición abierta'}
                {dirty ? ' · Cambios sin guardar' : ''}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 no-print">
            {(!sheet.locked || sheet.lockedByUid === uid || isLeadership) && (
              <button
                type="button"
                disabled={locking}
                onClick={() => void handleToggleLock()}
                className="min-h-[36px] inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold cursor-pointer"
              >
                {sheet.locked ? <Unlock className="h-3.5 w-3.5" /> : <Lock className="h-3.5 w-3.5" />}
                {sheet.locked ? 'Liberar' : 'Bloquear'}
              </button>
            )}

            <button
              type="button"
              onClick={() => setHistoryOpen(true)}
              className="min-h-[36px] inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold cursor-pointer"
            >
              <History className="h-3.5 w-3.5" /> Versiones ({sheet.versionHistory?.length || 0})
            </button>

            {canUploadDocs && (
              <button
                type="button"
                disabled={archivingDoc}
                onClick={() => void handleSaveCopyToDocuments()}
                className="min-h-[36px] inline-flex items-center gap-1 rounded-xl border border-blue-200 dark:border-blue-900 text-blue-700 dark:text-cyan-300 px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-60"
              >
                <Archive className="h-3.5 w-3.5" />
                {archivingDoc ? 'Archivando...' : 'A Documentos'}
              </button>
            )}

            <ExportMenu
              formats={['xlsx', 'pdf', 'csv', 'docx', 'print']}
              options={exportOptions}
              compact
            />

            {!readOnly && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSave(false)}
                className="min-h-[36px] inline-flex items-center gap-1 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
              >
                <Save className="h-3.5 w-3.5" /> {saving ? 'Guardando...' : 'Guardar'}
              </button>
            )}
          </div>
        </div>

        {/* Barra de fórmulas / acciones de estructura */}
        {!readOnly && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleAddRow}
                className="min-h-[32px] inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 px-2.5 py-1 font-semibold hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" /> Fila
              </button>
              <button
                type="button"
                onClick={() => setColEditorOpen((v) => !v)}
                className="min-h-[32px] inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 px-2.5 py-1 font-semibold hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" /> Columna / Fórmula
              </button>
            </div>

            <div className="flex items-center gap-2">
              <input
                type="text"
                value={versionNote}
                onChange={(e) => setVersionNote(e.target.value)}
                placeholder="Nota para guardar versión (opcional)"
                className="min-h-[32px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1 text-xs w-52"
              />
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSave(true)}
                className="min-h-[32px] rounded-lg border border-emerald-600 text-emerald-700 dark:text-emerald-400 px-2.5 py-1 font-semibold hover:bg-emerald-50 dark:hover:bg-emerald-950/30 cursor-pointer"
              >
                Guardar snapshot v{sheet.version + 1}
              </button>
            </div>
          </div>
        )}

        {colEditorOpen && !readOnly && (
          <form
            onSubmit={handleAddColumn}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 grid grid-cols-1 sm:grid-cols-12 gap-2 text-xs"
          >
            <input
              type="text"
              required
              value={newColLabel}
              onChange={(e) => setNewColLabel(e.target.value)}
              placeholder="Nombre de la nueva columna"
              className="sm:col-span-4 min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5"
            />
            <select
              value={newColType}
              onChange={(e) => setNewColType(e.target.value as SpreadsheetColumnType)}
              className="sm:col-span-3 min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5"
            >
              <option value="text">Texto</option>
              <option value="number">Número</option>
              <option value="currency">Moneda (COP)</option>
              <option value="percent">Porcentaje (%)</option>
              <option value="date">Fecha</option>
              <option value="select">Lista desplegable</option>
              <option value="formula">Fórmula automática (=SUM, =C-D)</option>
            </select>
            {newColType === 'formula' && (
              <input
                type="text"
                value={newColFormula}
                onChange={(e) => setNewColFormula(e.target.value)}
                placeholder="Ej: =C - D o =SUM(B:D)"
                className="sm:col-span-3 min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 font-mono-num"
              />
            )}
            {newColType === 'select' && (
              <input
                type="text"
                value={newColOptions}
                onChange={(e) => setNewColOptions(e.target.value)}
                placeholder="Opciones separadas por coma"
                className="sm:col-span-3 min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5"
              />
            )}
            <button
              type="submit"
              className="sm:col-span-2 min-h-[36px] rounded-lg bg-emerald-700 text-white font-semibold cursor-pointer"
            >
              Agregar
            </button>
          </form>
        )}
      </div>

      {/* Grilla editable */}
      <div className="cmj-card p-3 sm:p-4 overflow-x-auto">
        <table className="w-full text-xs text-left border-collapse border border-slate-200 dark:border-slate-800 min-w-[680px]">
          <thead className="bg-slate-100 dark:bg-slate-800/80">
            <tr>
              <th className="p-2 border border-slate-200 dark:border-slate-700 w-10 text-center font-mono-num text-slate-400">
                #
              </th>
              {columns.map((col, cIdx) => (
                <th
                  key={col.key}
                  className="p-2 border border-slate-200 dark:border-slate-700 font-semibold"
                  style={{ minWidth: col.width || 130 }}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate">
                      <span className="font-mono-num text-[10px] text-emerald-700 dark:text-emerald-400 mr-1">
                        [{getColumnLetter(cIdx)}]
                      </span>
                      {col.label}
                    </span>
                    {!readOnly && columns.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveColumn(col.key)}
                        title="Quitar columna"
                        className="text-slate-400 hover:text-rose-500 cursor-pointer"
                      >
                        ×
                      </button>
                    )}
                  </div>
                  {col.type === 'formula' && col.formula && (
                    <div className="font-mono-num text-[10px] text-slate-500 font-normal">
                      {col.formula}
                    </div>
                  )}
                </th>
              ))}
              {!readOnly && (
                <th className="p-2 border border-slate-200 dark:border-slate-700 w-10 text-center no-print">
                  ·
                </th>
              )}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td
                  colSpan={columns.length + 2}
                  className="py-8 text-center text-slate-500"
                >
                  Esta planilla no tiene filas aún. Pulsa &ldquo;+ Fila&rdquo; para comenzar.
                </td>
              </tr>
            ) : (
              rows.map((row, rIdx) => (
                <tr
                  key={rIdx}
                  className="hover:bg-slate-50/80 dark:hover:bg-slate-800/30"
                >
                  <td className="p-2 border border-slate-200 dark:border-slate-800 text-center font-mono-num text-slate-400">
                    {rIdx + 1}
                  </td>
                  {columns.map((col) => {
                    const computedVal = computedRows[rIdx]?.[col.key] ?? '';
                    const isFormula =
                      col.type === 'formula' ||
                      (typeof row[col.key] === 'string' && String(row[col.key]).startsWith('='));
                    return (
                      <td
                        key={col.key}
                        className="p-1 border border-slate-200 dark:border-slate-800"
                      >
                        {col.type === 'formula' || readOnly ? (
                          <div
                            className={`px-2 py-1.5 font-mono-num ${
                              isFormula ? 'font-semibold text-emerald-700 dark:text-emerald-400' : ''
                            }`}
                          >
                            {formatCellForDisplay(computedVal, col.type)}
                          </div>
                        ) : col.type === 'select' && col.options?.length ? (
                          <select
                            value={String(row[col.key] ?? '')}
                            onChange={(e) => {
                              const val = e.target.value;
                              setRows((prev) =>
                                prev.map((r, i) => (i === rIdx ? { ...r, [col.key]: val } : r))
                              );
                              setDirty(true);
                            }}
                            className="w-full rounded px-2 py-1 bg-transparent border border-transparent focus:border-emerald-600"
                          >
                            <option value="">—</option>
                            {col.options.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ))}
                          </select>
                        ) : (
                          <input
                            type={
                              col.type === 'date'
                                ? 'date'
                                : col.type === 'number' ||
                                  col.type === 'currency' ||
                                  col.type === 'percent'
                                ? 'number'
                                : 'text'
                            }
                            step="any"
                            value={row[col.key] ?? ''}
                            onChange={(e) => {
                              const raw = e.target.value;
                              const parsed: string | number =
                                (col.type === 'number' ||
                                  col.type === 'currency' ||
                                  col.type === 'percent') &&
                                raw !== '' &&
                                !Number.isNaN(Number(raw))
                                  ? Number(raw)
                                  : raw;
                              setRows((prev) =>
                                prev.map((r, i) => (i === rIdx ? { ...r, [col.key]: parsed } : r))
                              );
                              setDirty(true);
                            }}
                            className={`w-full rounded px-2 py-1 bg-transparent border border-transparent focus:border-emerald-600 ${
                              col.type === 'number' ||
                              col.type === 'currency' ||
                              col.type === 'percent'
                                ? 'font-mono-num text-right'
                                : ''
                            }`}
                          />
                        )}
                      </td>
                    );
                  })}
                  {!readOnly && (
                    <td className="p-1 border border-slate-200 dark:border-slate-800 text-center no-print">
                      <button
                        type="button"
                        onClick={() => handleDeleteRow(rIdx)}
                        title="Eliminar fila"
                        className="p-1 text-slate-400 hover:text-rose-500 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
          {rows.length > 0 && (
            <tfoot className="bg-emerald-50/60 dark:bg-emerald-950/20 font-bold">
              <tr>
                <td className="p-2 border border-slate-200 dark:border-slate-700 text-center font-mono-num">
                  Σ
                </td>
                {columns.map((col, idx) => (
                  <td
                    key={col.key}
                    className={`p-2 border border-slate-200 dark:border-slate-700 font-mono-num ${
                      idx > 0 &&
                      (col.type === 'number' ||
                        col.type === 'currency' ||
                        col.type === 'percent' ||
                        col.type === 'formula')
                        ? 'text-right text-emerald-800 dark:text-emerald-300'
                        : ''
                    }`}
                  >
                    {idx === 0
                      ? String(totalsRow[col.key] || '')
                      : totalsRow[col.key] !== ''
                      ? formatCellForDisplay(totalsRow[col.key] as string | number, col.type)
                      : ''}
                  </td>
                ))}
                {!readOnly && <td className="border border-slate-200 dark:border-slate-700 no-print" />}
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {/* Modal historial de versiones de la planilla */}
      <ResponsiveModal
        open={historyOpen}
        title="Historial de Versiones de la Planilla"
        subtitle={`${title} · Versión actual v${sheet.version}`}
        maxWidthClass="sm:max-w-lg"
        onClose={() => setHistoryOpen(false)}
      >
        <div className="space-y-2.5 text-xs">
          {(sheet.versionHistory || []).length === 0 ? (
            <p className="text-slate-500 text-center py-6">
              Aún no hay snapshots anteriores. Usa &ldquo;Guardar snapshot&rdquo; en el editor para versionar cambios importantes.
            </p>
          ) : (
            (sheet.versionHistory || []).map((v, idx) => (
              <div
                key={`${v.version}-${idx}`}
                className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="font-bold font-mono-num">
                    v{v.version} · {v.rows.length} filas
                  </p>
                  <p className="text-slate-500 truncate">
                    {new Date(v.savedAt).toLocaleString('es-CO')} · {v.savedByName}
                  </p>
                  {v.note && <p className="text-slate-600 dark:text-slate-300 mt-0.5">{v.note}</p>}
                </div>
                {!readOnly && (
                  <button
                    type="button"
                    onClick={() => void handleRestoreVersion(idx, v.version)}
                    className="min-h-[34px] inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 font-semibold hover:border-emerald-600 cursor-pointer shrink-0"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> Restaurar
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      </ResponsiveModal>
    </div>
  );
}
