import React, { useMemo, useState } from 'react';
import {
  Camera,
  FilePlus2,
  FileSpreadsheet,
  Lock,
  Plus,
  Save,
  Sparkles,
  Trash2,
  Upload,
} from 'lucide-react';
import { ApiRequestError, apiRequest } from '../../lib/apiClient';
import { ATTENDANCE_STATUS_META } from '../../lib/attendanceUtils';
import {
  buildCleanExportFileName,
  exportStyledWorkbook,
  type UnifiedExportColumn,
  type UnifiedExportOptions,
} from '../../lib/export';
import type {
  AffiliationType,
  AttendanceRecord,
  CallOrSurvey,
  Commission,
  CommissionTask,
  Commitment,
  CouncilSession,
  CouncilVote,
  CouncilorPrivate,
  IdeaItem,
  PortalActa,
  PublicCouncilor,
  RoleLabel,
  RoleTerm,
  SpreadsheetDoc,
  WorkPlanItem,
} from '../../types/cmj';
import { ExportMenu } from '../export/ExportMenu';
import { ExportSignatureBlock } from '../ExportSignatureBlock';
import { useToast } from '../ToastProvider';
import { EmptyState } from '../ui/AnimatedPrimitives';
import { ConfirmDialog, DataToolbar, PaginationBar } from '../ui/DataTableUI';
import { PermissionDeniedBanner, usePermissions } from './PermissionGate';
import { SpreadsheetGridEditor } from './spreadsheets/SpreadsheetGridEditor';
import { SpreadsheetImportModal } from './spreadsheets/SpreadsheetImportModal';
import { CMJ_SPREADSHEET_TEMPLATES } from './spreadsheets/spreadsheetsTemplates';
import { buildLiveSourceData, type LiveSourceKey } from './spreadsheets/liveSourceBuilders';

type ModuleTab =
  | 'guardadas'
  | 'asistencia'
  | 'votaciones'
  | 'compromisos'
  | 'directorio'
  | 'plan_trabajo'
  | 'encuestas_ideas'
  | 'plantillas';

export function SpreadsheetsModule({
  uid,
  actorName,
  actorRoleLabel,
  commissions,
  commissionTasks,
  publicCouncilors,
  privateCouncilors,
  sessions,
  attendanceRecords = [],
  actas: _actas = [],
  votes,
  commitments,
  workPlans = [],
  callsSurveys = [],
  ideas = [],
  spreadsheets = [],
  roleTerms = [],
}: {
  uid: string;
  actorName: string;
  actorRoleLabel: RoleLabel;
  commissions: Commission[];
  commissionTasks: CommissionTask[];
  publicCouncilors: PublicCouncilor[];
  privateCouncilors: CouncilorPrivate[];
  sessions: CouncilSession[];
  attendanceRecords?: AttendanceRecord[];
  actas?: PortalActa[];
  votes: CouncilVote[];
  commitments: Commitment[];
  workPlans?: WorkPlanItem[];
  callsSurveys?: CallOrSurvey[];
  ideas?: IdeaItem[];
  spreadsheets?: SpreadsheetDoc[];
  roleTerms?: RoleTerm[];
}) {
  const { showToast } = useToast();
  const { can } = usePermissions();
  const canExport = can('planillas.exportar') || can('comision.reportes_exportar');
  const canImport = can('planillas.importar');
  const canUploadDocs = can('documentos.subir');
  const canEditDirectory = can('usuarios.editar');
  const canAssignPresidency = can('usuarios.asignar_presidencia');
  const isLeadership =
    actorRoleLabel === 'Presidente' ||
    actorRoleLabel === 'Vicepresidente' ||
    actorRoleLabel === 'Secretario' ||
    actorRoleLabel === 'Administrador técnico';

  const hasActivePresAccount = useMemo(
    () =>
      privateCouncilors.some((p) => p.roleLabel === 'Presidente' && p.active) ||
      publicCouncilors.some(
        (p) => p.roleLabel === 'Presidente' && p.active && p.uid !== 'uid_presidente_bootstrap'
      ),
    [privateCouncilors, publicCouncilors]
  );
  const canSelectPresidente = canAssignPresidency || !hasActivePresAccount;

  const [tab, setTab] = useState<ModuleTab>(spreadsheets.length > 0 ? 'guardadas' : 'asistencia');
  const [editingSheetId, setEditingSheetId] = useState<string | null>(null);
  const [commFilter, setCommFilter] = useState('todas');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [exportingConsolidated, setExportingConsolidated] = useState(false);
  const [creatingSheet, setCreatingSheet] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<SpreadsheetDoc | null>(null);
  const [deleting, setDeleting] = useState(false);

  // Edición inline del directorio tipo hoja de cálculo
  const [draftEdits, setDraftEdits] = useState<
    Record<
      string,
      {
        fullName: string;
        roleLabel: RoleLabel;
        commissionId: string;
        affiliationType: AffiliationType;
        affiliationName: string;
        phone: string;
      }
    >
  >({});
  const [savingRowId, setSavingRowId] = useState<string | null>(null);

  const q = search.trim().toLowerCase();

  const activeCouncilors = useMemo(
    () =>
      publicCouncilors
        .filter((c) => c.active)
        .filter((c) => {
          if (commFilter === 'sin_comision') return !c.commissionId;
          if (commFilter !== 'todas') return c.commissionId === commFilter;
          return true;
        })
        .filter(
          (c) =>
            !q ||
            c.fullName.toLowerCase().includes(q) ||
            c.roleLabel.toLowerCase().includes(q) ||
            (c.commissionName || '').toLowerCase().includes(q) ||
            (c.affiliationName || '').toLowerCase().includes(q)
        )
        .sort((a, b) => (a.displayOrder ?? 50) - (b.displayOrder ?? 50)),
    [publicCouncilors, commFilter, q]
  );

  const filteredSavedSheets = useMemo(
    () =>
      spreadsheets.filter((s) => {
        if (commFilter !== 'todas' && commFilter !== 'sin_comision' && s.commissionId !== commFilter) {
          return false;
        }
        if (!q) return true;
        return (
          s.title.toLowerCase().includes(q) ||
          s.category.toLowerCase().includes(q) ||
          (s.description || '').toLowerCase().includes(q)
        );
      }),
    [spreadsheets, commFilter, q]
  );

  const activeLiveKey: LiveSourceKey | null =
    tab === 'asistencia' ||
    tab === 'votaciones' ||
    tab === 'compromisos' ||
    tab === 'directorio' ||
    tab === 'plan_trabajo' ||
    tab === 'encuestas_ideas'
      ? tab
      : null;

  const liveSourceData = useMemo(() => {
    if (!activeLiveKey) return null;
    return buildLiveSourceData(activeLiveKey, {
      activeCouncilors,
      privateCouncilors,
      sessions,
      attendanceRecords,
      votes,
      commitments,
      commissionTasks,
      commissions,
      workPlans,
      callsSurveys,
      ideas,
      commFilter,
      searchQuery: search,
    });
  }, [
    activeLiveKey,
    activeCouncilors,
    privateCouncilors,
    sessions,
    attendanceRecords,
    votes,
    commitments,
    commissionTasks,
    commissions,
    workPlans,
    callsSurveys,
    ideas,
    commFilter,
    search,
  ]);

  const currentItemsCount =
    tab === 'guardadas'
      ? filteredSavedSheets.length
      : liveSourceData
      ? liveSourceData.rows.length
      : CMJ_SPREADSHEET_TEMPLATES.length;

  const sliceStart = (page - 1) * pageSize;
  const pagedSavedSheets = filteredSavedSheets.slice(sliceStart, sliceStart + pageSize);
  const pagedLiveRows = (liveSourceData?.rows || []).slice(sliceStart, sliceStart + pageSize);
  const pagedCouncilors = activeCouncilors.slice(sliceStart, sliceStart + pageSize);

  const liveExportOptions = useMemo<UnifiedExportOptions | undefined>(() => {
    if (!liveSourceData) return undefined;
    const isCommScope = commFilter !== 'todas' && commFilter !== 'sin_comision';
    return {
      fileType: `Planilla-${liveSourceData.category}`,
      reportTitle: liveSourceData.excelSpec.title || liveSourceData.title,
      subtitle: `Fuente en tiempo real · ${liveSourceData.rows.length} registros`,
      moduleName: 'Planillas y Matrices',
      generatedBy: `${actorName} (${actorRoleLabel})`,
      columns: liveSourceData.excelSpec.columns as UnifiedExportColumn[],
      rows: liveSourceData.excelSpec.rows,
      totalsRow: liveSourceData.excelSpec.totalsRow,
      signatures: {
        scope: isCommScope ? 'commission' : 'cmj',
        commissionId: isCommScope ? commFilter : undefined,
        roleTerms,
        publicCouncilors,
        commissions,
      },
    };
  }, [liveSourceData, commFilter, actorName, actorRoleLabel, roleTerms, publicCouncilors, commissions]);

  const handleExportFullWorkbook = async () => {
    setExportingConsolidated(true);
    const isCommScope = commFilter !== 'todas' && commFilter !== 'sin_comision';
    const baseParams = {
      activeCouncilors,
      privateCouncilors,
      sessions,
      attendanceRecords,
      votes,
      commitments,
      commissionTasks,
      commissions,
      workPlans,
      callsSurveys,
      ideas,
      commFilter,
      searchQuery: search,
    };
    try {
      await exportStyledWorkbook({
        fileName: buildCleanExportFileName('Libro-Consolidado', 'xlsx'),
        reportTitle: 'Libro Consolidado General del CMJ Flandes',
        moduleName: 'Planillas Consolidadas',
        generatedBy: `${actorName} (${actorRoleLabel})`,
        includeSummarySheet: true,
        signatures: {
          scope: isCommScope ? 'commission' : 'cmj',
          commissionId: isCommScope ? commFilter : undefined,
          roleTerms,
          publicCouncilors,
          commissions,
        },
        sheets: [
          buildLiveSourceData('asistencia', baseParams).excelSpec,
          buildLiveSourceData('votaciones', baseParams).excelSpec,
          buildLiveSourceData('compromisos', baseParams).excelSpec,
          buildLiveSourceData('directorio', baseParams).excelSpec,
          buildLiveSourceData('plan_trabajo', baseParams).excelSpec,
          buildLiveSourceData('encuestas_ideas', baseParams).excelSpec,
        ],
      });
      showToast('Libro consolidado de 7 hojas exportado (.xlsx)', 'success');
    } catch {
      showToast('Error al exportar el libro consolidado', 'error');
    } finally {
      setExportingConsolidated(false);
    }
  };

  const handleCreateSheet = async (payload: {
    title: string;
    description?: string;
    category: string;
    sourceType: SpreadsheetDoc['sourceType'];
    columns: SpreadsheetDoc['columnsJson'];
    rows: SpreadsheetDoc['rowsJson'];
  }) => {
    setCreatingSheet(true);
    try {
      const res = await apiRequest<{ ok: boolean; spreadsheet: SpreadsheetDoc }>(
        '/api/spreadsheets',
        {
          method: 'POST',
          body: {
            title: payload.title,
            description: payload.description || '',
            category: payload.category,
            sourceType: payload.sourceType,
            commissionId:
              commFilter !== 'todas' && commFilter !== 'sin_comision' ? commFilter : '',
            columnsJson: payload.columns,
            rowsJson: payload.rows,
          },
        }
      );
      showToast('Planilla creada en la base de datos', 'success');
      if (res.spreadsheet?.id) {
        setEditingSheetId(res.spreadsheet.id);
      }
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'No fue posible crear la planilla',
        'error'
      );
    } finally {
      setCreatingSheet(false);
    }
  };

  const handleConfirmDeleteSheet = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/spreadsheets/${encodeURIComponent(deleteTarget.id)}`, {
        method: 'DELETE',
      });
      setDeleteTarget(null);
      showToast('Planilla eliminada', 'info');
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'No fue posible eliminar la planilla',
        'error'
      );
    } finally {
      setDeleting(false);
    }
  };

  const getDraft = (c: PublicCouncilor) => {
    if (draftEdits[c.id]) return draftEdits[c.id];
    const priv = privateCouncilors.find((p) => p.uid === c.uid);
    return {
      fullName: c.fullName,
      roleLabel: c.roleLabel,
      commissionId: c.commissionId || '',
      affiliationType: (c.affiliationType || '') as AffiliationType,
      affiliationName: c.affiliationName || '',
      phone: priv?.phone || c.phone || '',
    };
  };

  const handleSaveInlineRow = async (c: PublicCouncilor) => {
    const draft = getDraft(c);
    if (!draft.fullName.trim()) {
      showToast('El nombre no puede quedar vacío', 'error');
      return;
    }
    setSavingRowId(c.id);
    try {
      await apiRequest(`/api/councilors/${encodeURIComponent(c.uid)}`, {
        method: 'PATCH',
        body: {
          fullName: draft.fullName.trim(),
          roleLabel: draft.roleLabel,
          commissionId: draft.commissionId,
          affiliationType: draft.affiliationType,
          affiliationName: draft.affiliationName.trim(),
          phone: draft.phone.trim(),
        },
      });
      setDraftEdits((prev) => {
        const next = { ...prev };
        delete next[c.id];
        return next;
      });
      showToast('Fila guardada', 'success');
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'No se pudo guardar la fila',
        'error'
      );
    } finally {
      setSavingRowId(null);
    }
  };

  const activeEditingSheet = editingSheetId
    ? spreadsheets.find((s) => s.id === editingSheetId) || null
    : null;

  if (activeEditingSheet) {
    return (
      <SpreadsheetGridEditor
        sheet={activeEditingSheet}
        uid={uid}
        actorName={actorName}
        actorRoleLabel={actorRoleLabel}
        isLeadership={isLeadership}
        canUploadDocs={canUploadDocs}
        commissions={commissions}
        publicCouncilors={publicCouncilors}
        roleTerms={roleTerms}
        onBack={() => setEditingSheetId(null)}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="cmj-card p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="h-10 w-10 rounded-2xl bg-gradient-to-br from-emerald-500/15 to-teal-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <FileSpreadsheet className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                Planillas, Matrices y Hojas de Cálculo CMJ
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                Matrices en vivo del consejo, planillas editables con fórmulas seguras, snapshots versionados y exportación institucional.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2 no-print">
            <button
              type="button"
              disabled={creatingSheet}
              onClick={() =>
                void handleCreateSheet({
                  title: `Nueva Planilla ${new Date().toLocaleDateString('es-CO')}`,
                  category: 'General',
                  sourceType: 'manual',
                  columns: [
                    { key: 'item', label: 'Concepto / Actividad', type: 'text', width: 220 },
                    { key: 'responsable', label: 'Responsable', type: 'text', width: 170 },
                    { key: 'valor', label: 'Valor / Meta', type: 'number', width: 120 },
                    { key: 'fecha', label: 'Fecha', type: 'date', width: 130 },
                  ],
                  rows: [{ item: '', responsable: '', valor: 0, fecha: new Date().toISOString().slice(0, 10) }],
                })
              }
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer whitespace-nowrap disabled:opacity-60"
            >
              <Plus className="h-3.5 w-3.5" /> Planilla en blanco
            </button>

            {canImport && (
              <button
                type="button"
                onClick={() => setImportModalOpen(true)}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-blue-600 text-blue-700 dark:text-cyan-400 dark:border-cyan-500/60 px-3.5 py-2 text-xs font-semibold hover:bg-blue-50 dark:hover:bg-blue-950/30 cursor-pointer whitespace-nowrap"
              >
                <Upload className="h-3.5 w-3.5" /> Importar Excel/CSV
              </button>
            )}

            {canExport && (
              <>
                {liveExportOptions && (
                  <ExportMenu
                    formats={['xlsx', 'pdf', 'csv', 'docx', 'print']}
                    options={liveExportOptions}
                    label="Exportar vista"
                  />
                )}
                <button
                  type="button"
                  disabled={exportingConsolidated}
                  onClick={() => void handleExportFullWorkbook()}
                  className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 px-3.5 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap disabled:opacity-60"
                >
                  <FileSpreadsheet className="h-3.5 w-3.5" />
                  {exportingConsolidated ? 'Generando...' : 'Libro Consolidado'}
                </button>
              </>
            )}
          </div>
        </div>

        {/* Pestañas */}
        <div className="space-y-3 pt-3 border-t border-slate-100 dark:border-slate-800 no-print">
          <div className="inline-flex flex-wrap rounded-xl bg-slate-100 dark:bg-slate-800 p-1 gap-1">
            {(
              [
                { id: 'guardadas', label: `Planillas Guardadas (${spreadsheets.length})` },
                { id: 'asistencia', label: 'Asistencia' },
                { id: 'votaciones', label: 'Votaciones' },
                { id: 'compromisos', label: 'Compromisos' },
                { id: 'directorio', label: 'Directorio Editable' },
                { id: 'plan_trabajo', label: 'Plan de Trabajo' },
                { id: 'encuestas_ideas', label: 'Encuestas e Ideas' },
                { id: 'plantillas', label: 'Plantillas' },
              ] as { id: ModuleTab; label: string }[]
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setTab(t.id);
                  setPage(1);
                }}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                  tab === t.id
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <DataToolbar
              search={search}
              onSearchChange={(val) => {
                setSearch(val);
                setPage(1);
              }}
              searchPlaceholder="Filtrar filas por nombre, título o comisión..."
            >
              <select
                aria-label="Filtrar por comisión"
                value={commFilter}
                onChange={(e) => {
                  setCommFilter(e.target.value);
                  setPage(1);
                }}
                className="cmj-input sm:w-auto"
              >
                <option value="todas">Todas las comisiones</option>
                <option value="sin_comision">Sin comisión asignada</option>
                {commissions.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </DataToolbar>

            {liveSourceData && liveSourceData.rows.length > 0 && (
              <button
                type="button"
                disabled={creatingSheet}
                onClick={() =>
                  void handleCreateSheet({
                    title: liveSourceData.title,
                    description: `Captura editable generada desde ${liveSourceData.category}`,
                    category: liveSourceData.category,
                    sourceType: liveSourceData.sourceType,
                    columns: liveSourceData.columns,
                    rows: liveSourceData.rows,
                  })
                }
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-emerald-600 text-emerald-700 dark:text-emerald-400 px-3 py-1.5 text-xs font-semibold hover:bg-emerald-50 dark:hover:bg-emerald-950/30 cursor-pointer"
              >
                <Camera className="h-3.5 w-3.5" /> Guardar captura editable
              </button>
            )}
          </div>
        </div>

        {/* Tab: Planillas Guardadas en DB */}
        {tab === 'guardadas' && (
          <>
            {pagedSavedSheets.length === 0 ? (
              <EmptyState
                title="No hay planillas guardadas aún"
                description="Crea una planilla en blanco, usa una de nuestras plantillas institucionales o guarda una captura editable desde cualquier matriz."
                actionLabel="Explorar plantillas"
                onAction={() => setTab('plantillas')}
              />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {pagedSavedSheets.map((s) => (
                  <div
                    key={s.id}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 flex flex-col justify-between bg-slate-50/40 dark:bg-slate-950/40"
                  >
                    <div className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-[11px] text-slate-500 font-mono-num">
                        <span>{s.category}</span>
                        <span>
                          v{s.version} · {s.rowsJson?.length || 0} filas
                        </span>
                      </div>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white line-clamp-2">
                        {s.title}
                      </h3>
                      {s.description && (
                        <p className="text-xs text-slate-500 line-clamp-2">{s.description}</p>
                      )}
                      {s.locked && (
                        <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-400 inline-flex items-center gap-1">
                          <Lock className="h-3 w-3" /> En edición por {s.lockedByName}
                        </p>
                      )}
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => setEditingSheetId(s.id)}
                        className="min-h-[34px] flex-1 inline-flex items-center justify-center gap-1 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white px-3 py-1.5 text-xs font-semibold cursor-pointer"
                      >
                        <FilePlus2 className="h-3.5 w-3.5" /> Abrir editor
                      </button>
                      {(s.createdByUid === uid || isLeadership) && (
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(s)}
                          title="Eliminar planilla"
                          className="min-h-[34px] rounded-xl p-2 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {/* Tab: Galería de Plantillas */}
        {tab === 'plantillas' && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {CMJ_SPREADSHEET_TEMPLATES.map((tpl) => (
              <div
                key={tpl.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                    {tpl.category} · {tpl.columns.length} columnas
                  </span>
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">{tpl.title}</h3>
                  <p className="text-xs text-slate-500">{tpl.description}</p>
                </div>
                <button
                  type="button"
                  disabled={creatingSheet}
                  onClick={() =>
                    void handleCreateSheet({
                      title: tpl.title,
                      description: tpl.description,
                      category: tpl.category,
                      sourceType: tpl.sourceType,
                      columns: tpl.columns,
                      rows: tpl.rows,
                    })
                  }
                  className="min-h-[36px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white px-3.5 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  <Plus className="h-3.5 w-3.5" /> Usar esta plantilla
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Tab: Directorio Editable (preservado íntegro) */}
        {tab === 'directorio' && (
          <>
            {!canEditDirectory && (
              <PermissionDeniedBanner
                permission="usuarios.editar"
                compact
                customText="Vista de solo lectura del directorio."
              />
            )}
            {pagedCouncilors.length === 0 ? (
              <EmptyState
                title="Sin consejeros en el filtro"
                description="No hay consejeros activos que coincidan con tu búsqueda."
              />
            ) : (
              <div className="cmj-table-wrap print:overflow-visible">
                <table className="cmj-table text-xs border border-slate-200 dark:border-slate-800 min-w-[760px] print:min-w-0">
                  <thead className="bg-slate-100 dark:bg-slate-800/80">
                    <tr>
                      <th className="p-2 border border-slate-200 dark:border-slate-700">Nombre</th>
                      <th className="p-2 border border-slate-200 dark:border-slate-700">Correo</th>
                      <th className="p-2 border border-slate-200 dark:border-slate-700">Teléfono</th>
                      <th className="p-2 border border-slate-200 dark:border-slate-700">Cargo</th>
                      <th className="p-2 border border-slate-200 dark:border-slate-700">Comisión</th>
                      <th className="p-2 border border-slate-200 dark:border-slate-700">Filiación</th>
                      {canEditDirectory && (
                        <th className="p-2 border border-slate-200 dark:border-slate-700 text-right no-print">
                          Guardar
                        </th>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {pagedCouncilors.map((c) => {
                      const priv = privateCouncilors.find((p) => p.uid === c.uid);
                      const draft = getDraft(c);
                      const dirty = Boolean(draftEdits[c.id]);
                      return (
                        <tr key={c.id}>
                          <td className="p-1.5 border border-slate-200 dark:border-slate-800">
                            <input
                              type="text"
                              disabled={!canEditDirectory}
                              value={draft.fullName}
                              onChange={(e) =>
                                setDraftEdits((prev) => ({
                                  ...prev,
                                  [c.id]: { ...draft, fullName: e.target.value },
                                }))
                              }
                              className="w-full rounded px-2 py-1 bg-transparent border border-transparent focus:border-emerald-600"
                            />
                          </td>
                          <td className="p-2 border border-slate-200 dark:border-slate-800 text-slate-500">
                            {priv?.email || c.email || 'Pendiente'}
                          </td>
                          <td className="p-1.5 border border-slate-200 dark:border-slate-800">
                            <input
                              type="text"
                              disabled={!canEditDirectory}
                              value={draft.phone}
                              onChange={(e) =>
                                setDraftEdits((prev) => ({
                                  ...prev,
                                  [c.id]: { ...draft, phone: e.target.value },
                                }))
                              }
                              className="w-full rounded px-2 py-1 bg-transparent border border-transparent focus:border-emerald-600"
                            />
                          </td>
                          <td className="p-1.5 border border-slate-200 dark:border-slate-800">
                            <select
                              disabled={
                                !canEditDirectory ||
                                c.uid === uid ||
                                (c.roleLabel === 'Presidente' && !canSelectPresidente)
                              }
                              value={draft.roleLabel}
                              onChange={(e) =>
                                setDraftEdits((prev) => ({
                                  ...prev,
                                  [c.id]: { ...draft, roleLabel: e.target.value as RoleLabel },
                                }))
                              }
                              className="rounded px-2 py-1 bg-transparent disabled:opacity-60"
                            >
                              <option value="Consejero">Consejero</option>
                              <option value="Consejero Departamental">Consejero Departamental</option>
                              {(canSelectPresidente || c.roleLabel === 'Presidente') && (
                                <option value="Presidente">Presidente</option>
                              )}
                              <option value="Vicepresidente">Vicepresidente</option>
                              <option value="Secretario">Secretario</option>
                              <option value="Administrador técnico">Administrador técnico</option>
                            </select>
                          </td>
                          <td className="p-1.5 border border-slate-200 dark:border-slate-800">
                            <select
                              disabled={!canEditDirectory}
                              value={draft.commissionId}
                              onChange={(e) =>
                                setDraftEdits((prev) => ({
                                  ...prev,
                                  [c.id]: { ...draft, commissionId: e.target.value },
                                }))
                              }
                              className="rounded px-2 py-1 bg-transparent max-w-[180px]"
                            >
                              <option value="">Sin comisión asignada</option>
                              {commissions.map((cm) => (
                                <option key={cm.id} value={cm.id}>
                                  {cm.name}
                                </option>
                              ))}
                            </select>
                          </td>
                          <td className="p-1.5 border border-slate-200 dark:border-slate-800">
                            <div className="flex gap-1">
                              <select
                                disabled={!canEditDirectory}
                                value={draft.affiliationType}
                                onChange={(e) =>
                                  setDraftEdits((prev) => ({
                                    ...prev,
                                    [c.id]: {
                                      ...draft,
                                      affiliationType: e.target.value as AffiliationType,
                                    },
                                  }))
                                }
                                className="rounded px-1.5 py-1 bg-transparent"
                              >
                                <option value="">—</option>
                                <option value="partido">Partido</option>
                                <option value="fundacion">Fundación</option>
                                <option value="independiente">Indep.</option>
                              </select>
                              <input
                                type="text"
                                disabled={!canEditDirectory}
                                value={draft.affiliationName}
                                onChange={(e) =>
                                  setDraftEdits((prev) => ({
                                    ...prev,
                                    [c.id]: { ...draft, affiliationName: e.target.value },
                                  }))
                                }
                                placeholder="Nombre partido/org."
                                className="w-32 rounded px-1.5 py-1 bg-transparent border border-transparent focus:border-emerald-600"
                              />
                            </div>
                          </td>
                          {canEditDirectory && (
                            <td className="p-1.5 border border-slate-200 dark:border-slate-800 text-right no-print">
                              <button
                                type="button"
                                disabled={!dirty || savingRowId === c.id}
                                onClick={() => void handleSaveInlineRow(c)}
                                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                                  dirty
                                    ? 'bg-emerald-700 text-white'
                                    : 'bg-slate-100 dark:bg-slate-800 text-slate-400'
                                }`}
                              >
                                <Save className="h-3 w-3" /> Guardar
                              </button>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}

        {/* Tablas en vivo (Asistencia, Votaciones, Compromisos, Plan de Trabajo, Encuestas e Ideas) */}
        {tab !== 'guardadas' && tab !== 'plantillas' && tab !== 'directorio' && liveSourceData && (
          <>
            {pagedLiveRows.length === 0 ? (
              <EmptyState
                title="Sin registros en esta matriz"
                description="Ajusta la búsqueda o el filtro de comisión para ver datos."
              />
            ) : (
              <div className="cmj-table-wrap print:overflow-visible">
                <table className="cmj-table text-xs border border-slate-200 dark:border-slate-800">
                  <thead className="bg-slate-100 dark:bg-slate-800/80">
                    <tr>
                      {liveSourceData.columns.map((col) => (
                        <th
                          key={col.key}
                          className="p-2.5 border border-slate-200 dark:border-slate-700 whitespace-nowrap"
                        >
                          {col.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {pagedLiveRows.map((row, idx) => (
                      <tr key={idx} className="hover:bg-slate-50 dark:hover:bg-slate-800/30">
                        {liveSourceData.columns.map((col) => {
                          const val = row[col.key];
                          const formatted =
                            col.type === 'percent' ? `${val}%` : String(val ?? '—');
                          const attMeta =
                            typeof val === 'string' && val.toLowerCase() in ATTENDANCE_STATUS_META
                              ? ATTENDANCE_STATUS_META[
                                  val.toLowerCase() as keyof typeof ATTENDANCE_STATUS_META
                                ]
                              : null;
                          return (
                            <td
                              key={col.key}
                              className={`p-2.5 border border-slate-200 dark:border-slate-800 ${
                                col.type === 'number' || col.type === 'percent'
                                  ? 'font-mono-num text-right'
                                  : ''
                              } ${attMeta ? `${attMeta.textCls} font-semibold` : ''}`}
                            >
                              {formatted}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}

        <ExportSignatureBlock
          scope={commFilter !== 'todas' && commFilter !== 'sin_comision' ? 'commission' : 'cmj'}
          commissionId={
            commFilter !== 'todas' && commFilter !== 'sin_comision' ? commFilter : undefined
          }
          roleTerms={roleTerms}
          publicCouncilors={publicCouncilors}
          commissions={commissions}
          className="hidden print:block"
        />

        <div className="no-print">
          <PaginationBar
            totalItems={currentItemsCount}
            page={page}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
          />
        </div>
      </div>

      <SpreadsheetImportModal
        open={importModalOpen}
        uid={uid}
        actorName={actorName}
        actorRoleLabel={actorRoleLabel}
        commissions={commissions}
        privateCouncilors={privateCouncilors}
        onCreatedSpreadsheet={(sheet) => {
          setTab('guardadas');
          setEditingSheetId(sheet.id);
        }}
        onClose={() => setImportModalOpen(false)}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Eliminar planilla guardada"
        description={
          deleteTarget
            ? `¿Deseas eliminar "${deleteTarget.title}" y todo su historial de versiones?`
            : ''
        }
        confirmLabel="Sí, eliminar"
        loading={deleting}
        onConfirm={handleConfirmDeleteSheet}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}

export default SpreadsheetsModule;
