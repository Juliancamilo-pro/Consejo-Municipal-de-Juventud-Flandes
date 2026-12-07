import React, { useMemo, useState } from 'react';
import {
  Award,
  Columns,
  Edit3,
  List,
  MessageSquareShare,
  Plus,
  Trash2,
} from 'lucide-react';
import { ApiRequestError, apiRequest } from '../../lib/apiClient';
import type {
  CertificateRecord,
  Commission,
  CouncilSession,
  DocumentsFilterPrefill,
  IdeaItem,
  PublicCouncilor,
  RoleTerm,
  WorkPlanItem,
} from '../../types/cmj';
import { ExportMenu } from '../export/ExportMenu';
import { useToast } from '../ToastProvider';
import { EmptyState } from '../ui/AnimatedPrimitives';
import { ConfirmDialog, DataToolbar, PaginationBar } from '../ui/DataTableUI';
import { PermissionDeniedBanner, usePermissions } from './PermissionGate';
import { ShareToChatModal, type ShareToChatTarget } from './shared/ShareToChatModal';
import { CertificatePrintSheet } from './workplan/CertificatePrintSheet';
import { CertificatesSection } from './workplan/CertificatesSection';
import { WorkPlanKanban } from './workplan/WorkPlanKanban';
import { WorkPlanTaskModal } from './workplan/WorkPlanTaskModal';

export function WorkPlanAndCertsModule({
  uid = '',
  actorName,
  commissions,
  workPlans,
  publicCouncilors = [],
  roleTerms = [],
  certificates = [],
  sessions = [],
  ideas: _ideas = [],
  onOpenDocuments,
  onOpenSpreadsheets,
}: {
  uid?: string;
  actorName: string;
  commissions: Commission[];
  workPlans: WorkPlanItem[];
  publicCouncilors?: PublicCouncilor[];
  roleTerms?: RoleTerm[];
  certificates?: CertificateRecord[];
  sessions?: CouncilSession[];
  ideas?: IdeaItem[];
  onOpenDocuments?: (prefill: DocumentsFilterPrefill) => void;
  onOpenSpreadsheets?: () => void;
}) {
  const { showToast } = useToast();
  const { can, coordinatorCommissionIds } = usePermissions();
  const canCreateAny = can('plan_trabajo.crear');
  const canDeleteAny = can('plan_trabajo.eliminar');
  const canShareChat = can('chat.usar');
  const canCreateGoal = canCreateAny || coordinatorCommissionIds.length > 0;

  const [mainTab, setMainTab] = useState<'plan' | 'certificados'>('plan');
  const [viewMode, setViewMode] = useState<'kanban' | 'lista'>('kanban');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'planeado' | 'ejecucion' | 'completado'>('all');
  const [commissionFilter, setCommissionFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(8);

  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [activeItemId, setActiveItemId] = useState<string | null>(null);
  const [printCert, setPrintCert] = useState<CertificateRecord | null>(null);
  const [shareTarget, setShareTarget] = useState<ShareToChatTarget | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<WorkPlanItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return workPlans
      .filter((wp) => statusFilter === 'all' || wp.status === statusFilter)
      .filter((wp) => commissionFilter === 'all' || (wp.commissionId || '') === commissionFilter)
      .filter(
        (wp) =>
          !q ||
          wp.title.toLowerCase().includes(q) ||
          wp.axis.toLowerCase().includes(q) ||
          (wp.quarter || '').toLowerCase().includes(q) ||
          (wp.assigneeName || '').toLowerCase().includes(q)
      );
  }, [workPlans, search, statusFilter, commissionFilter]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedPlans = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const avgProgress = useMemo(() => {
    if (workPlans.length === 0) return 0;
    return Math.round(workPlans.reduce((acc, w) => acc + w.progress, 0) / workPlans.length);
  }, [workPlans]);

  const completedCount = useMemo(
    () => workPlans.filter((w) => w.status === 'completado').length,
    [workPlans]
  );

  const activeCertsCount = useMemo(
    () => certificates.filter((c) => !c.revoked).length,
    [certificates]
  );

  const canEditWp = (wp: WorkPlanItem) =>
    can('plan_trabajo.editar', wp.commissionId || undefined) || (Boolean(uid) && wp.assigneeUid === uid);

  const handleQuickMove = async (wp: WorkPlanItem, nextStatus: WorkPlanItem['status']) => {
    const nextProgress =
      nextStatus === 'completado'
        ? 100
        : nextStatus === 'planeado'
          ? 0
          : Math.max(25, Math.min(90, wp.progress || 50));
    try {
      await apiRequest(`/api/work-plans/${encodeURIComponent(wp.id)}`, {
        method: 'PATCH',
        body: { status: nextStatus, progress: nextProgress },
      });
      showToast('Estado de meta actualizado', 'success');
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'No se pudo mover la meta',
        'error'
      );
    }
  };

  const buildWorkPlanExportOptions = () => {
    const avg = filtered.length
      ? Math.round(filtered.reduce((acc, w) => acc + w.progress, 0) / filtered.length)
      : 0;
    return {
      fileType: 'Plan-Trabajo',
      reportTitle: 'Plan de Trabajo y Cumplimiento de Metas CMJ',
      moduleName: 'Plan de Trabajo',
      generatedBy: actorName,
      filtersSummary: `Estado: ${statusFilter} · Comisión: ${commissionFilter === 'all' ? 'Todas' : commissions.find((c) => c.id === commissionFilter)?.name || commissionFilter}`,
      signatures: {
        scope: (commissionFilter !== 'all' ? 'commission' : 'cmj') as 'commission' | 'cmj',
        commissionId: commissionFilter !== 'all' ? commissionFilter : undefined,
        roleTerms,
        publicCouncilors,
        commissions,
      },
      kpis: [
        { label: 'Metas listadas', value: filtered.length },
        { label: 'Completadas', value: filtered.filter((w) => w.status === 'completado').length },
        { label: 'Avance promedio', value: `${avg}%` },
      ],
      columns: [
        { key: 'meta', header: 'Meta / Objetivo', type: 'text' as const, minWidth: 28, maxWidth: 46, wrap: true },
        { key: 'eje', header: 'Eje Temático', type: 'text' as const, minWidth: 20, maxWidth: 30 },
        { key: 'comision', header: 'Comisión / Área', type: 'text' as const, minWidth: 20, maxWidth: 32 },
        { key: 'responsable', header: 'Responsable', type: 'text' as const, minWidth: 20, maxWidth: 28 },
        { key: 'periodo', header: 'Periodo', type: 'text' as const, minWidth: 12, maxWidth: 14, align: 'center' as const },
        { key: 'estado', header: 'Estado', type: 'text' as const, minWidth: 14, maxWidth: 18, align: 'center' as const },
        { key: 'avance', header: 'Avance %', type: 'percent' as const, minWidth: 12, maxWidth: 14 },
        { key: 'evidencias', header: 'Evidencias', type: 'integer' as const, minWidth: 12, maxWidth: 14 },
      ],
      rows: filtered.map((wp) => ({
        meta: wp.title,
        eje: wp.axis,
        comision:
          commissions.find((c) => c.id === wp.commissionId)?.name || 'Plenaria / General',
        responsable: wp.assigneeName || 'Sin asignar',
        periodo: wp.quarter || '—',
        estado:
          wp.status === 'completado'
            ? 'Completado'
            : wp.status === 'ejecucion'
              ? 'En ejecución'
              : 'Planeado',
        avance: wp.progress / 100,
        evidencias: wp.evidenceCount || 0,
      })),
    };
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/work-plans/${encodeURIComponent(deleteTarget.id)}`, {
        method: 'DELETE',
      });
      setDeleteTarget(null);
      showToast('Meta eliminada del plan de trabajo', 'info');
    } catch (err) {
      showToast(err instanceof ApiRequestError ? err.message : 'No se pudo eliminar', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const activeItemObj = activeItemId ? workPlans.find((w) => w.id === activeItemId) || null : null;

  return (
    <div className="space-y-6">
      <div className="cmj-card p-6 space-y-5 no-print">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="h-10 w-10 rounded-2xl bg-gradient-to-br from-emerald-500/15 to-teal-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <Award className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                Plan de Trabajo y Certificaciones CMJ
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
                Seguimiento en Kanban, responsables con subtareas y emisión de certificados verificables con QR.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onOpenSpreadsheets && (
              <button
                type="button"
                onClick={onOpenSpreadsheets}
                className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-emerald-500 cursor-pointer whitespace-nowrap"
              >
                Matriz en Planillas
              </button>
            )}
            {onOpenDocuments && (
              <button
                type="button"
                onClick={() =>
                  onOpenDocuments({
                    folder: 'Comisiones',
                    linkedEntityType: 'work_plan',
                  })
                }
                className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-emerald-500 cursor-pointer whitespace-nowrap"
              >
                Evidencias en Documentos
              </button>
            )}
            {mainTab === 'plan' && (
              <>
                <ExportMenu
                  compact
                  disabled={filtered.length === 0}
                  formats={['xlsx', 'pdf', 'csv']}
                  getOptions={buildWorkPlanExportOptions}
                />
                {canCreateGoal && (
                  <button
                    type="button"
                    onClick={() => {
                      setActiveItemId(null);
                      setTaskModalOpen(true);
                    }}
                    className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
                  >
                    <Plus className="h-4 w-4" /> Nueva meta
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {/* KPIs rápidos */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5">
            <p className="text-[11px] font-semibold text-slate-500">Total de metas</p>
            <p className="text-xl font-extrabold font-mono-num text-slate-900 dark:text-white mt-0.5">
              {workPlans.length}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5">
            <p className="text-[11px] font-semibold text-slate-500">Avance promedio</p>
            <p className="text-xl font-extrabold font-mono-num text-emerald-700 dark:text-emerald-400 mt-0.5">
              {avgProgress}%
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5">
            <p className="text-[11px] font-semibold text-slate-500">Metas completadas</p>
            <p className="text-xl font-extrabold font-mono-num text-slate-900 dark:text-white mt-0.5">
              {completedCount}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5">
            <p className="text-[11px] font-semibold text-slate-500">Certificados vigentes</p>
            <p className="text-xl font-extrabold font-mono-num text-amber-600 dark:text-amber-400 mt-0.5">
              {activeCertsCount}
            </p>
          </div>
        </div>

        {/* Pestañas principales */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setMainTab('plan')}
              className={`min-h-[38px] rounded-xl px-4 py-1.5 text-xs font-semibold cursor-pointer ${
                mainTab === 'plan'
                  ? 'bg-emerald-700 text-white'
                  : 'border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300'
              }`}
            >
              Plan de Trabajo ({workPlans.length})
            </button>
            <button
              type="button"
              onClick={() => setMainTab('certificados')}
              className={`min-h-[38px] rounded-xl px-4 py-1.5 text-xs font-semibold cursor-pointer ${
                mainTab === 'certificados'
                  ? 'bg-emerald-700 text-white'
                  : 'border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300'
              }`}
            >
              Certificaciones CMJ ({certificates.length})
            </button>
          </div>

          {mainTab === 'plan' && (
            <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-800 p-0.5 bg-slate-50 dark:bg-slate-950">
              <button
                type="button"
                onClick={() => setViewMode('kanban')}
                className={`min-h-[32px] inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                  viewMode === 'kanban'
                    ? 'bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-300 shadow-xs'
                    : 'text-slate-500'
                }`}
              >
                <Columns className="h-3.5 w-3.5" /> Kanban
              </button>
              <button
                type="button"
                onClick={() => setViewMode('lista')}
                className={`min-h-[32px] inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                  viewMode === 'lista'
                    ? 'bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-300 shadow-xs'
                    : 'text-slate-500'
                }`}
              >
                <List className="h-3.5 w-3.5" /> Lista
              </button>
            </div>
          )}
        </div>
      </div>

      {/* PLAN DE TRABAJO */}
      {mainTab === 'plan' && (
        <div className="space-y-4 no-print">
          {!canCreateGoal && (
            <PermissionDeniedBanner
              permission="plan_trabajo.crear"
              compact
              customText="Puedes consultar el tablero y actualizar el avance de tus metas asignadas."
            />
          )}

          <div className="cmj-card p-4">
            <DataToolbar
              search={search}
              onSearchChange={(val) => {
                setSearch(val);
                setPage(1);
              }}
              searchPlaceholder="Buscar meta, eje, periodo o responsable..."
            >
              <select
                aria-label="Filtrar estado"
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value as 'all' | 'planeado' | 'ejecucion' | 'completado');
                  setPage(1);
                }}
                className="cmj-input sm:w-auto text-xs"
              >
                <option value="all">Todos los estados</option>
                <option value="planeado">Planeado</option>
                <option value="ejecucion">En ejecución</option>
                <option value="completado">Completado</option>
              </select>
              <select
                aria-label="Filtrar comisión"
                value={commissionFilter}
                onChange={(e) => {
                  setCommissionFilter(e.target.value);
                  setPage(1);
                }}
                className="cmj-input sm:w-auto text-xs"
              >
                <option value="all">Todas las comisiones</option>
                {commissions.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </DataToolbar>
          </div>

          {filtered.length === 0 ? (
            <div className="cmj-card p-6">
              <EmptyState
                icon={Award}
                title="No hay metas registradas con ese filtro"
                description="Registra metas estratégicas, asigna responsables y controla subtareas desde el tablero."
                actionLabel={canCreateGoal ? 'Crear primera meta' : undefined}
                onAction={
                  canCreateGoal
                    ? () => {
                        setActiveItemId(null);
                        setTaskModalOpen(true);
                      }
                    : undefined
                }
              />
            </div>
          ) : viewMode === 'kanban' ? (
            <WorkPlanKanban
              items={filtered}
              commissions={commissions}
              canEdit={canEditWp}
              canDelete={canDeleteAny}
              canShareChat={canShareChat}
              onOpenItem={(wp) => {
                setActiveItemId(wp.id);
                setTaskModalOpen(true);
              }}
              onQuickMove={handleQuickMove}
              onShareChat={(wp) =>
                setShareTarget({
                  entityType: 'plan_trabajo',
                  entityId: wp.id,
                  title: wp.title,
                  summary: `${wp.axis} (${wp.quarter}) · Avance ${wp.progress}%`,
                  linkModule: 'plan_trabajo',
                })
              }
              onDelete={(wp) => setDeleteTarget(wp)}
            />
          ) : (
            <div className="cmj-card p-5 space-y-4">
              <div className="space-y-3">
                {pagedPlans.map((wp) => {
                  const editable = canEditWp(wp);
                  return (
                    <div
                      key={wp.id}
                      className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                          {wp.axis} · {wp.quarter} ·{' '}
                          {commissions.find((c) => c.id === wp.commissionId)?.name || 'Plenaria'} ·{' '}
                          {wp.evidenceCount || 0} evidencias
                          {wp.assigneeName ? ` · ${wp.assigneeName}` : ''}
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setActiveItemId(wp.id);
                            setTaskModalOpen(true);
                          }}
                          className="text-sm font-bold text-slate-900 dark:text-white hover:text-emerald-700 text-left cursor-pointer"
                        >
                          {wp.title}
                        </button>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="font-mono-num text-xs font-extrabold w-10 text-right">
                          {wp.progress}%
                        </span>
                        {canShareChat && (
                          <button
                            type="button"
                            onClick={() =>
                              setShareTarget({
                                entityType: 'plan_trabajo',
                                entityId: wp.id,
                                title: wp.title,
                                summary: `${wp.axis} · Avance ${wp.progress}%`,
                                linkModule: 'plan_trabajo',
                              })
                            }
                            aria-label={`Compartir ${wp.title}`}
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer"
                          >
                            <MessageSquareShare className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {editable && (
                          <button
                            type="button"
                            onClick={() => {
                              setActiveItemId(wp.id);
                              setTaskModalOpen(true);
                            }}
                            aria-label={`Editar ${wp.title}`}
                            className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {canDeleteAny && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(wp)}
                            aria-label={`Eliminar ${wp.title}`}
                            className="text-rose-500 p-1.5 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
              <PaginationBar
                totalItems={filtered.length}
                page={safePage}
                pageSize={pageSize}
                onPageChange={setPage}
                onPageSizeChange={setPageSize}
              />
            </div>
          )}
        </div>
      )}

      {/* CERTIFICACIONES CMJ */}
      {mainTab === 'certificados' && (
        <div className="no-print">
          <CertificatesSection
            actorName={actorName}
            commissions={commissions}
            publicCouncilors={publicCouncilors}
            roleTerms={roleTerms}
            certificates={certificates}
            canManage={canCreateAny}
            canShareChat={canShareChat}
            onOpenPrint={(cert) => setPrintCert(cert)}
            onShareChat={(cert) =>
              setShareTarget({
                entityType: 'certificado',
                entityId: cert.id,
                title: `${cert.title} · ${cert.recipientName}`,
                summary: `Código de verificación ${cert.verificationCode} · Asistencia ${cert.metrics.attendanceRate}%`,
                linkModule: 'plan_trabajo',
              })
            }
          />
        </div>
      )}

      <WorkPlanTaskModal
        open={taskModalOpen}
        itemId={activeItemId}
        workPlans={workPlans}
        commissions={commissions}
        publicCouncilors={publicCouncilors}
        sessions={sessions}
        canCreateOrAdmin={canCreateGoal}
        canEditItem={activeItemObj ? canEditWp(activeItemObj) : canCreateGoal}
        defaultCommissionId={canCreateAny ? '' : coordinatorCommissionIds[0] || ''}
        onClose={() => setTaskModalOpen(false)}
      />

      <CertificatePrintSheet
        cert={printCert}
        roleTerms={roleTerms}
        publicCouncilors={publicCouncilors}
        commissions={commissions}
        canShareChat={canShareChat}
        onShareChat={(cert) => {
          setPrintCert(null);
          setShareTarget({
            entityType: 'certificado',
            entityId: cert.id,
            title: `${cert.title} · ${cert.recipientName}`,
            summary: `Código ${cert.verificationCode}`,
            linkModule: 'plan_trabajo',
          });
        }}
        onClose={() => setPrintCert(null)}
      />

      <ShareToChatModal target={shareTarget} onClose={() => setShareTarget(null)} />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Eliminar meta del plan"
        description={
          deleteTarget
            ? `¿Seguro deseas eliminar "${deleteTarget.title}" del Plan de Trabajo?`
            : ''
        }
        confirmLabel="Sí, eliminar"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
export default WorkPlanAndCertsModule;
