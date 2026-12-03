export * from './types';
export * from './audit';
export * from './qrCanvas';
export * from './docxBase';
export * from './pdfExport';
export * from './zipExport';
export {
  exportStyledWorkbook,
  exportStyledWorkbookBlob,
  exportCsvWithBom,
  parseCouncilorImportFile,
  type ExcelColumnDef,
  type ExcelColumnType,
  type ExcelSheetSpec,
  type ExportWorkbookOptions,
  type ImportedCouncilorRow,
  type ImportCouncilorParseResult,
} from '../excelExport';
export {
  buildCleanExportFileName,
  sanitizeExportPart,
  resolveExportSignatories,
  buildDocxSignatureBlock,
  appendExcelSignatureFooter,
  type ExportSignatureContext,
  type ExportSignatureScope,
  type ResolvedSignatory,
} from '../exportSignatures';

import { exportCsvWithBom, exportStyledWorkbook } from '../excelExport';
import { buildCleanExportFileName } from '../exportSignatures';
import { logClientExportAudit } from './audit';
import { exportTabularDocx } from './docxBase';
import { exportRichDocumentPdf, exportStyledPdf } from './pdfExport';
import type { UnifiedExportFormat, UnifiedExportOptions } from './types';

export async function runUnifiedExport(
  format: UnifiedExportFormat,
  opts: UnifiedExportOptions
): Promise<void> {
  const columns = opts.columns || [];
  const rows = opts.rows || [];

  if (format === 'print') {
    if (opts.richSections && opts.richSections.length > 0) {
      await exportRichDocumentPdf({
        fileType: opts.fileType,
        fileDetail: opts.fileDetail,
        reportTitle: opts.reportTitle,
        subtitle: opts.subtitle,
        moduleName: opts.moduleName,
        generatedBy: opts.generatedBy,
        filtersSummary: opts.filtersSummary,
        watermark: opts.watermark,
        includeQr: opts.includeQr,
        qrValue: opts.qrValue,
        qrLabel: opts.qrLabel,
        sections: opts.richSections,
        signatures: opts.signatures,
        onProgress: opts.onProgress,
      });
    } else if (typeof window !== 'undefined') {
      window.print();
    }
    await logClientExportAudit({
      module: opts.moduleName,
      format: 'Impresión',
      targetTitle: opts.reportTitle,
      recordCount: rows.length,
    });
    return;
  }

  if (format === 'csv') {
    const fileName = buildCleanExportFileName(opts.fileType, 'csv', opts.fileDetail);
    exportCsvWithBom({
      fileName,
      headers: columns.map((c) => ({ key: c.key, label: c.header })),
      rows,
    });
    opts.onProgress?.(100);
    await logClientExportAudit({
      module: opts.moduleName,
      format: 'CSV',
      targetTitle: opts.reportTitle,
      recordCount: rows.length,
    });
    return;
  }

  if (format === 'xlsx') {
    const fileName = buildCleanExportFileName(opts.fileType, 'xlsx', opts.fileDetail);
    const sheets = [
      ...(columns.length > 0
        ? [
            {
              name: opts.fileType.slice(0, 28) || 'Datos',
              title: opts.reportTitle,
              subtitle: opts.subtitle,
              columns,
              rows,
              totalsRow: opts.totalsRow,
              kpis: opts.kpis,
              signatures: opts.signatures,
            },
          ]
        : []),
      ...(opts.extraSheets || []),
    ];
    await exportStyledWorkbook({
      fileName,
      reportTitle: opts.reportTitle,
      moduleName: opts.moduleName,
      generatedBy: opts.generatedBy,
      filtersSummary: opts.filtersSummary,
      watermark: opts.watermark,
      includeSummarySheet: opts.includeSummarySheet,
      signatures: opts.signatures,
      sheets,
      onProgress: opts.onProgress,
    });
    await logClientExportAudit({
      module: opts.moduleName,
      format: 'Excel (.xlsx)',
      targetTitle: opts.reportTitle,
      recordCount: rows.length,
    });
    return;
  }

  if (format === 'pdf') {
    if (opts.richSections && opts.richSections.length > 0) {
      await exportRichDocumentPdf({
        fileType: opts.fileType,
        fileDetail: opts.fileDetail,
        reportTitle: opts.reportTitle,
        subtitle: opts.subtitle,
        moduleName: opts.moduleName,
        generatedBy: opts.generatedBy,
        filtersSummary: opts.filtersSummary,
        watermark: opts.watermark,
        includeQr: opts.includeQr,
        qrValue: opts.qrValue,
        qrLabel: opts.qrLabel,
        sections: opts.richSections,
        signatures: opts.signatures,
        onProgress: opts.onProgress,
      });
    } else {
      await exportStyledPdf({
        fileType: opts.fileType,
        fileDetail: opts.fileDetail,
        reportTitle: opts.reportTitle,
        subtitle: opts.subtitle,
        moduleName: opts.moduleName,
        generatedBy: opts.generatedBy,
        filtersSummary: opts.filtersSummary,
        watermark: opts.watermark,
        includeQr: opts.includeQr,
        qrValue: opts.qrValue,
        qrLabel: opts.qrLabel,
        columns,
        rows,
        totalsRow: opts.totalsRow,
        kpis: opts.kpis,
        signatures: opts.signatures,
        onProgress: opts.onProgress,
      });
    }
    await logClientExportAudit({
      module: opts.moduleName,
      format: 'PDF (.pdf)',
      targetTitle: opts.reportTitle,
      recordCount: rows.length,
    });
    return;
  }

  if (format === 'docx') {
    await exportTabularDocx({
      fileType: opts.fileType,
      fileDetail: opts.fileDetail,
      reportTitle: opts.reportTitle,
      subtitle: opts.subtitle,
      moduleName: opts.moduleName,
      generatedBy: opts.generatedBy,
      filtersSummary: opts.filtersSummary,
      watermark: opts.watermark,
      includeQr: opts.includeQr,
      qrValue: opts.qrValue,
      columns,
      rows,
      signatures: opts.signatures,
      onProgress: opts.onProgress,
    });
    await logClientExportAudit({
      module: opts.moduleName,
      format: 'Word (.docx)',
      targetTitle: opts.reportTitle,
      recordCount: rows.length,
    });
  }
}
