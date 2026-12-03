import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  ChevronDown,
  Columns3,
  Download,
  FileSpreadsheet,
  FileText,
  FileType2,
  Loader2,
  Printer,
  QrCode,
  Stamp,
  Table2,
} from 'lucide-react';
import {
  logClientExportAudit,
  runUnifiedExport,
  type UnifiedExportFormat,
  type UnifiedExportOptions,
} from '../../lib/export';
import type { PermissionKey } from '../../types/cmj';
import { usePermissions } from '../private/PermissionGate';
import { useToast } from '../ToastProvider';

export interface ExportMenuProps {
  /** Static options or lazy builder called at export time */
  options?: UnifiedExportOptions;
  getOptions?: () => UnifiedExportOptions;
  /** Which formats to show (defaults to ['xlsx', 'pdf', 'csv', 'print']) */
  formats?: UnifiedExportFormat[];
  /** Optional custom overrides for rich formats (e.g. specialized Acta/Certificate DOCX or PDF) */
  customHandlers?: Partial<
    Record<
      UnifiedExportFormat,
      (opts: { watermark?: string; includeQr: boolean }) => Promise<void> | void
    >
  >;
  /** Optional RBAC check (skip when omitted, e.g. on public portal) */
  permission?: PermissionKey | PermissionKey[];
  commissionId?: string;
  label?: string;
  compact?: boolean;
  allowColumnPicker?: boolean;
  allowWatermarkToggle?: boolean;
  allowQrToggle?: boolean;
  defaultWatermarkDraft?: boolean;
  defaultIncludeQr?: boolean;
  disabled?: boolean;
  align?: 'left' | 'right';
  className?: string;
}

const FORMAT_META: Record<
  UnifiedExportFormat,
  { label: string; desc: string; icon: React.ReactNode }
> = {
  xlsx: {
    label: 'Excel (.xlsx)',
    desc: 'Libro estilizado con firmas',
    icon: <FileSpreadsheet className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />,
  },
  pdf: {
    label: 'PDF oficial (.pdf)',
    desc: 'Documento institucional descargable',
    icon: <FileText className="h-4 w-4 text-rose-600 dark:text-rose-400" />,
  },
  docx: {
    label: 'Word (.docx)',
    desc: 'Documento editable CMJ',
    icon: <FileType2 className="h-4 w-4 text-blue-600 dark:text-blue-400" />,
  },
  csv: {
    label: 'CSV UTF-8 (.csv)',
    desc: 'Compatible con BOM español',
    icon: <Table2 className="h-4 w-4 text-slate-600 dark:text-slate-300" />,
  },
  print: {
    label: 'Imprimir vista',
    desc: 'Impresión directa limpia',
    icon: <Printer className="h-4 w-4 text-amber-600 dark:text-amber-400" />,
  },
};

export function ExportMenu({
  options,
  getOptions,
  formats = ['xlsx', 'pdf', 'csv', 'print'],
  customHandlers,
  permission,
  commissionId,
  label = 'Exportar',
  compact = false,
  allowColumnPicker = true,
  allowWatermarkToggle = true,
  allowQrToggle = true,
  defaultWatermarkDraft = false,
  defaultIncludeQr = false,
  disabled = false,
  align = 'right',
  className = '',
}: ExportMenuProps) {
  const { showToast } = useToast();
  const { can } = usePermissions();
  const [open, setOpen] = useState(false);
  const [showCols, setShowCols] = useState(false);
  const [busyFormat, setBusyFormat] = useState<UnifiedExportFormat | null>(null);
  const [progressPct, setProgressPct] = useState<number>(0);
  const [draftWatermark, setDraftWatermark] = useState(defaultWatermarkDraft);
  const [includeQr, setIncludeQr] = useState(defaultIncludeQr);
  const rootRef = useRef<HTMLDivElement>(null);

  const resolvedPreviewOpts = useMemo(
    () => (options ? options : getOptions ? getOptions() : null),
    [options, getOptions, open]
  );

  const availableColumns = resolvedPreviewOpts?.columns || [];
  const [selectedCols, setSelectedCols] = useState<string[] | null>(null);

  useEffect(() => {
    if (!open) return;
    const onDocClick = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const activeColKeys = useMemo(() => {
    if (!availableColumns.length) return new Set<string>();
    if (selectedCols) return new Set(selectedCols);
    return new Set(
      availableColumns.filter((c) => c.defaultVisible !== false).map((c) => c.key)
    );
  }, [availableColumns, selectedCols]);

  const toggleColumn = (key: string) => {
    const current = new Set(activeColKeys);
    if (current.has(key)) {
      if (current.size <= 1) return;
      current.delete(key);
    } else {
      current.add(key);
    }
    setSelectedCols(Array.from(current));
  };

  if (permission) {
    const keys = Array.isArray(permission) ? permission : [permission];
    const allowed = keys.some((k) => can(k, commissionId));
    if (!allowed) return null;
  }

  const handleRun = async (fmt: UnifiedExportFormat) => {
    const baseOpts = getOptions ? getOptions() : options;
    const watermark = draftWatermark ? 'BORRADOR' : baseOpts?.watermark;
    const effectiveQr = includeQr || Boolean(baseOpts?.includeQr);

    setBusyFormat(fmt);
    setProgressPct(12);
    try {
      const customFn = customHandlers?.[fmt];
      if (customFn) {
        await customFn({ watermark, includeQr: effectiveQr });
        if (baseOpts) {
          await logClientExportAudit({
            module: baseOpts.moduleName,
            format: FORMAT_META[fmt].label,
            targetTitle: baseOpts.reportTitle,
            recordCount: baseOpts.rows?.length,
          });
        }
      } else if (baseOpts) {
        const filteredColumns =
          baseOpts.columns && activeColKeys.size > 0
            ? baseOpts.columns.filter((c) => activeColKeys.has(c.key))
            : baseOpts.columns;

        await runUnifiedExport(fmt, {
          ...baseOpts,
          columns: filteredColumns,
          watermark,
          includeQr: effectiveQr,
          onProgress: (pct) => setProgressPct(pct),
        });
      } else if (fmt === 'print' && typeof window !== 'undefined') {
        window.print();
      }
      if (fmt !== 'print') {
        showToast(`Exportación generada en ${FORMAT_META[fmt].label}`, 'success');
      }
      setOpen(false);
    } catch (err) {
      console.error('Export failed:', err);
      showToast('No fue posible generar la exportación solicitada.', 'error');
    } finally {
      setBusyFormat(null);
      setProgressPct(0);
    }
  };

  const canPickCols = allowColumnPicker && availableColumns.length > 2;

  return (
    <div ref={rootRef} className={`relative inline-block no-print ${className}`}>
      <button
        type="button"
        disabled={disabled || busyFormat !== null}
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 font-semibold text-slate-700 dark:text-slate-100 hover:border-emerald-500 hover:text-emerald-700 dark:hover:text-emerald-400 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap ${
          compact ? 'min-h-[36px] px-2.5 py-1.5 text-xs' : 'min-h-[40px] px-3.5 py-2 text-xs'
        }`}
      >
        {busyFormat ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-600" />
        ) : (
          <Download className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
        )}
        <span>{busyFormat ? `Exportando ${progressPct}%` : label}</span>
        <ChevronDown className="h-3.5 w-3.5 opacity-70" />
      </button>

      {open && (
        <div
          role="menu"
          className={`absolute z-[70] mt-1.5 w-72 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl p-2 space-y-2 ${
            align === 'right' ? 'right-0' : 'left-0'
          }`}
        >
          {busyFormat !== null && (
            <div className="px-2 py-1.5 space-y-1">
              <div className="flex items-center justify-between text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                <span>Procesando {FORMAT_META[busyFormat].label}...</span>
                <span className="tabular-nums">{progressPct}%</span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                <div
                  className="h-full bg-emerald-600 transition-all duration-200"
                  style={{ width: `${progressPct}%` }}
                />
              </div>
            </div>
          )}

          <div className="space-y-0.5">
            {formats.map((fmt) => {
              const meta = FORMAT_META[fmt];
              return (
                <button
                  key={fmt}
                  type="button"
                  role="menuitem"
                  disabled={busyFormat !== null}
                  onClick={() => void handleRun(fmt)}
                  className="w-full flex items-center gap-2.5 rounded-xl px-2.5 py-2 text-left hover:bg-slate-50 dark:hover:bg-slate-800/80 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <span className="shrink-0">{meta.icon}</span>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-slate-900 dark:text-white leading-tight">
                      {meta.label}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {meta.desc}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>

          {(allowWatermarkToggle || allowQrToggle || canPickCols) && (
            <div className="border-t border-slate-100 dark:border-slate-800 pt-2 px-1 space-y-1.5">
              {allowWatermarkToggle && (
                <label className="flex items-center justify-between gap-2 px-1.5 py-1 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800/50 text-[11px] text-slate-700 dark:text-slate-300 cursor-pointer">
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <Stamp className="h-3.5 w-3.5 text-amber-600" />
                    Marca de agua &ldquo;Borrador&rdquo;
                  </span>
                  <input
                    type="checkbox"
                    checked={draftWatermark}
                    onChange={(e) => setDraftWatermark(e.target.checked)}
                    className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                  />
                </label>
              )}

              {allowQrToggle && (
                <label className="flex items-center justify-between gap-2 px-1.5 py-1 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800/50 text-[11px] text-slate-700 dark:text-slate-300 cursor-pointer">
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <QrCode className="h-3.5 w-3.5 text-emerald-600" />
                    Incluir QR de verificación
                  </span>
                  <input
                    type="checkbox"
                    checked={includeQr}
                    onChange={(e) => setIncludeQr(e.target.checked)}
                    className="rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                  />
                </label>
              )}

              {canPickCols && (
                <div>
                  <button
                    type="button"
                    onClick={() => setShowCols((s) => !s)}
                    className="w-full flex items-center justify-between gap-2 px-1.5 py-1 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800/50 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Columns3 className="h-3.5 w-3.5" />
                      Columnas ({activeColKeys.size}/{availableColumns.length})
                    </span>
                    <span>{showCols ? 'Ocultar' : 'Elegir'}</span>
                  </button>
                  {showCols && (
                    <div className="mt-1 max-h-36 overflow-y-auto rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-1.5 space-y-0.5">
                      {availableColumns.map((col) => {
                        const checked = activeColKeys.has(col.key);
                        return (
                          <button
                            key={col.key}
                            type="button"
                            onClick={() => toggleColumn(col.key)}
                            className="w-full flex items-center justify-between gap-2 px-2 py-1 rounded-lg text-[11px] text-left hover:bg-white dark:hover:bg-slate-900 cursor-pointer"
                          >
                            <span className="truncate text-slate-700 dark:text-slate-200">
                              {col.header}
                            </span>
                            {checked && <Check className="h-3.5 w-3.5 text-emerald-600 shrink-0" />}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default ExportMenu;
