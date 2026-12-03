import type { ExportSignatureContext } from '../exportSignatures';
import type { ExcelColumnType, ExcelSheetSpec } from '../excelExport';

export type UnifiedExportFormat = 'xlsx' | 'pdf' | 'docx' | 'csv' | 'print';

export interface UnifiedExportColumn {
  key: string;
  header: string;
  type?: ExcelColumnType;
  minWidth?: number;
  maxWidth?: number;
  align?: 'left' | 'center' | 'right';
  wrap?: boolean;
  defaultVisible?: boolean;
}

export interface UnifiedRichSection {
  title: string;
  paragraphs?: string[];
  metaPairs?: Array<{ label: string; value: string }>;
  table?: {
    headers: string[];
    rows: Array<Array<string | number>>;
    aligns?: Array<'left' | 'center' | 'right'>;
  };
}

export interface UnifiedExportOptions {
  /** Base file type slug, e.g. "Asistencia", "Actas", "Comisiones" */
  fileType: string;
  fileDetail?: string;
  reportTitle: string;
  subtitle?: string;
  moduleName: string;
  generatedBy?: string;
  filtersSummary?: string;
  watermark?: string;
  includeQr?: boolean;
  qrValue?: string;
  qrLabel?: string;
  signatures?: ExportSignatureContext | false;
  includeSummarySheet?: boolean;
  /** Tabular exports */
  columns?: UnifiedExportColumn[];
  rows?: Record<string, unknown>[];
  totalsRow?: Record<string, unknown>;
  kpis?: { label: string; value: string | number }[];
  extraSheets?: ExcelSheetSpec[];
  /** Rich document exports (for PDF/DOCX/Print) */
  richSections?: UnifiedRichSection[];
  onProgress?: (pct: number) => void;
}
