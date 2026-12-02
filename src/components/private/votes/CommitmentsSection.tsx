import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ClipboardCheck,
  Columns3,
  Edit3,
  FileSpreadsheet,
  List,
  Trash2,
  X,
} from 'lucide-react';
import { apiRequest, triggerPortalRefresh } from '../../../lib/apiClient';
import { exportStyledWorkbook } from '../../../lib/excelExport';
import { buildCleanExportFileName } from '../../../lib/exportSignatures';
import { getBogotaDateString } from '../../../lib/roleTerms';
import type { Commission, Commitment, CommitmentOrigin, PublicCouncilor, RoleTerm } from '../../../types/cmj';
import { useToast } from '../../ToastProvider';
import { EmptyState } from '../../ui/AnimatedPrimitives';
import { ConfirmDialog, DataToolbar, PaginationBar } from '../../ui/DataTableUI';
import { PermissionDeniedBanner, usePermissions } from '../PermissionGate';

const ORIGIN_LABELS: Record<CommitmentOrigin, string> = {
  plenaria: 'Plenaria',
  comision: 'Comisión',
  mesa_directiva: 'Mesa Directiva',
};

export function CommitmentsSection({
  uid,
  actorName,
  isLeader: _isLeader,
  commissions,
  activeCouncilors,
  publicCouncilors,
  commitments,
  roleTerms = [],
}: {
  uid: string;
  actorName: string;
  isLeader: boolean;
  commissions: Commission[];
  activeCouncilors: PublicCouncilor[];
  publicCouncilors: PublicCouncilor[];
  commitments: Commitment[];
  roleTerms?: RoleTerm[];
}) {
  const { showToast } = useToast();
  const { can } = usePermissions();
  const canCreateComp = can('compromisos.crear');
  const canEditAllComp = can('compromisos.editar_todos');
  const canDeleteComp = can('compromisos.eliminar');

  const todayIso = useMemo(() => getBogotaDateString(new Date()), []);

  // Nuevo compromiso
  const [compTitle, setCompTitle] = useState('');
  const [compOrigin, setCompOrigin] = useState<CommitmentOrigin>('plenaria');
  const [compRespUid, setCompRespUid] = useState(uid);
  const [compCommId, setCompCommId] = useState('');
  const [compDue, setCompDue] = useState('');
  const [compNotes, setCompNotes] = useState('');

  // Vista y filtros
  const [viewMode, setViewMode] = useState<'lista' | 'kanban'>('lista');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<
    'todos' | Commitment['status'] | 'vencidos'
  >('todos');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(8);

  // Editar compromiso
  const [editingCompId, setEditingCompId] = useState<string | null>(null);
  const [editCompTitle, setEditCompTitle] = useState('');
  const [editCompOrigin, setEditCompOrigin] = useState<CommitmentOrigin>('plenaria');
  const [editCompRespUid, setEditCompRespUid] = useState('');
  const [editCompCommId, setEditCompCommId] = useState('');
  const [editCompDue, setEditCompDue] = useState('');
  const [editCompNotes, setEditCompNotes] = useState('');

  // Confirmar eliminación y exportación
  const [deleteTarget, setDeleteTarget] = useState<Commitment | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [exporting, setExporting] = useState(false);

  const isOverdue = (c: Commitment) =>
    Boolean(c.dueDate && c.dueDate < todayIso && c.status !== 'cumplido');

  const overdueCount = useMemo(
    () => commitments.filter((c) => isOverdue(c)).length,
    [commitments, todayIso]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return commitments.filter((c) => {
      if (statusFilter === 'vencidos') {
        if (!isOverdue(c)) return false;
      } else if (statusFilter !== 'todos' && c.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        c.title.toLowerCase().includes(q) ||
        c.responsibleName.toLowerCase().includes(q) ||
        (c.notes || '').toLowerCase().includes(q)
      );
    });
  }, [commitments, search, statusFilter, todayIso]);

  const paginated = useMemo(() => {
    const start = (page - 1) * pageSize;
    return filtered.slice(start, start + pageSize);
  }, [filtered, page, pageSize]);

  const handleCreateCommitment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!compTitle.trim()) return;
    const resp = publicCouncilors.find((c) => c.uid === compRespUid);
    try {
      await apiRequest('/api/commitments', {
        method: 'POST',
        body: {
          title: compTitle.trim(),
          description: '',
          origin: compOrigin,
          notes: compNotes.trim(),
          responsibleUid: compRespUid || uid,
          responsibleName: resp?.fullName || actorName,
          commissionId: compCommId,
          dueDate: compDue,
        },
      });
      setCompTitle('');
      setCompDue('');
      setCompNotes('');
      triggerPortalRefresh();
      showToast('Compromiso asignado', 'success');
    } catch {
      showToast('No se pudo crear el compromiso', 'error');
    }
  };

  const handleUpdateCommitment = async (
    c: Commitment,
    status: Commitment['status'],
    progress: number
  ) => {
    try {
      await apiRequest(`/api/commitments/${encodeURIComponent(c.id)}`, {
        method: 'PATCH',
        body: { status, progress },
      });
      triggerPortalRefresh();
    } catch {
      showToast('Sin permisos para actualizar compromiso', 'error');
    }
  };

  const startEditComp = (c: Commitment) => {
    setEditingCompId(c.id);
    setEditCompTitle(c.title);
    setEditCompOrigin(c.origin || 'plenaria');
    setEditCompRespUid(c.responsibleUid);
    setEditCompCommId(c.commissionId || '');
    setEditCompDue(c.dueDate || '');
    setEditCompNotes(c.notes || '');
  };

  const handleSaveCompEdit = async (c: Commitment) => {
    if (!editCompTitle.trim()) return;
    const resp = publicCouncilors.find((u) => u.uid === editCompRespUid);
    try {
      await apiRequest(`/api/commitments/${encodeURIComponent(c.id)}`, {
        method: 'PATCH',
        body: {
          title: editCompTitle.trim(),
          origin: editCompOrigin,
          notes: editCompNotes.trim(),
          responsibleUid: editCompRespUid || c.responsibleUid,
          responsibleName: resp?.fullName || c.responsibleName,
          commissionId: editCompCommId,
          dueDate: editCompDue,
        },
      });
      setEditingCompId(null);
      triggerPortalRefresh();
      showToast('Compromiso actualizado', 'success');
    } catch {
      showToast('No se pudo actualizar el compromiso', 'error');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/commitments/${encodeURIComponent(deleteTarget.id)}`, {
        method: 'DELETE',
      });
      triggerPortalRefresh();
      showToast('Compromiso eliminado', 'info');
      setDeleteTarget(null);
    } catch {
      showToast('No se pudo eliminar el compromiso', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleExportCommitmentsExcel = async () => {
    setExporting(true);
    try {
      await exportStyledWorkbook({
        fileName: buildCleanExportFileName('Compromisos', 'xlsx'),
        reportTitle: 'Seguimiento de Compromisos Institucionales',
        moduleName: 'Votaciones y Compromisos',
        generatedBy: actorName,
        signatures: {
          scope: 'cmj',
          roleTerms,
          publicCouncilors,
          commissions,
        },
        sheets: [
          {
            name: 'Compromisos',
            title: 'Matriz de Seguimiento de Compromisos CMJ',
            kpis: [
              { label: 'Total compromisos', value: filtered.length },
              { label: 'Cumplidos', value: filtered.filter((c) => c.status === 'cumplido').length },
              { label: 'Vencidos', value: filtered.filter((c) => isOverdue(c)).length },
            ],
            columns: [
              { key: 'titulo', header: 'Compromiso / Acuerdo', type: 'text', minWidth: 34, wrap: true },
              { key: 'origen', header: 'Origen', type: 'text', minWidth: 16 },
              { key: 'responsable', header: 'Responsable', type: 'text', minWidth: 22 },
              { key: 'comision', header: 'Comisión', type: 'text', minWidth: 22 },
              { key: 'estado', header: 'Estado', type: 'text', minWidth: 14 },
              { key: 'avance', header: 'Avance', type: 'percent', minWidth: 12 },
              { key: 'limite', header: 'Fecha límite', type: 'date', minWidth: 14 },
              { key: 'observaciones', header: 'Observaciones', type: 'text', minWidth: 26, wrap: true },
            ],
            rows: filtered.map((c) => ({
              titulo: c.title,
              origen: ORIGIN_LABELS[c.origin || 'plenaria'],
              responsable: c.responsibleName,
              comision:
                commissions.find((cm) => cm.id === c.commissionId)?.name || 'Plenaria General',
              estado: isOverdue(c) ? 'VENCIDO' : c.status.replace('_', ' ').toUpperCase(),
              avance: (c.progress ?? 0) / 100,
              limite: c.dueDate || '',
              observaciones: c.notes || '',
            })),
          },
        ],
      });
      showToast('Compromisos exportados a Excel', 'success');
    } catch {
      showToast('No se pudo generar el archivo Excel de compromisos', 'error');
    } finally {
      setExporting(false);
    }
  };

  const kanbanColumns: Array<{
    key: 'pendiente' | 'en_progreso' | 'cumplido' | 'vencidos';
    title: string;
    accent: string;
    items: Commitment[];
  }> = [
    {
      key: 'pendiente',
      title: 'Pendientes',
      accent: 'border-t-slate-400',
      items: filtered.filter((c) => c.status === 'pendiente' && !isOverdue(c)),
    },
    {
      key: 'en_progreso',
      title: 'En progreso',
      accent: 'border-t-blue-500',
      items: filtered.filter((c) => c.status === 'en_progreso' && !isOverdue(c)),
    },
    {
      key: 'vencidos',
      title: 'Vencidos (alerta)',
      accent: 'border-t-rose-500',
      items: filtered.filter((c) => isOverdue(c)),
    },
    {
      key: 'cumplido',
      title: 'Cumplidos',
      accent: 'border-t-emerald-600',
      items: filtered.filter((c) => c.status === 'cumplido'),
    },
  ];

  return (
    <div className="cmj-card p-6 space-y-4 no-print">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <ClipboardCheck className="h-5 w-5 text-emerald-700 dark:text-emerald-400" />
            Seguimiento de Compromisos
          </h2>
          <p className="text-xs text-slate-500">
            Compromisos derivados de Plenaria, Comisiones o Mesa Directiva con alerta automática de vencimiento.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-1">
            <button
              type="button"
              onClick={() => setViewMode('lista')}
              className={`min-h-[32px] inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                viewMode === 'lista'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500'
              }`}
            >
              <List className="h-3.5 w-3.5" /> Lista
            </button>
            <button
              type="button"
              onClick={() => setViewMode('kanban')}
              className={`min-h-[32px] inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                viewMode === 'kanban'
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-500'
              }`}
            >
              <Columns3 className="h-3.5 w-3.5" /> Kanban
            </button>
          </div>

          <button
            type="button"
            disabled={exporting}
            onClick={handleExportCommitmentsExcel}
            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-3.5 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="h-3.5 w-3.5" />
            {exporting ? 'Generando...' : 'Exportar Excel'}
          </button>
        </div>
      </div>

      {overdueCount > 0 && (
        <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-rose-800 dark:text-rose-200">
          <span className="inline-flex items-center gap-2 font-semibold">
            <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
            Hay {overdueCount} compromiso(s) con fecha límite vencida sin cerrar.
          </span>
          <button
            type="button"
            onClick={() => {
              setStatusFilter(statusFilter === 'vencidos' ? 'todos' : 'vencidos');
              setPage(1);
            }}
            className="font-bold underline cursor-pointer"
          >
            {statusFilter === 'vencidos' ? 'Ver todos' : 'Filtrar vencidos'}
          </button>
        </div>
      )}

      {canCreateComp ? (
        <form onSubmit={handleCreateCommitment} className="space-y-2.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 p-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <input
              type="text"
              required
              value={compTitle}
              onChange={(e) => setCompTitle(e.target.value)}
              placeholder="Nuevo compromiso o tarea..."
              className="sm:col-span-4 min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
            />
            <select
              aria-label="Origen del compromiso"
              value={compOrigin}
              onChange={(e) => setCompOrigin(e.target.value as CommitmentOrigin)}
              className="sm:col-span-2 min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs"
            >
              <option value="plenaria">Plenaria</option>
              <option value="comision">Comisión</option>
              <option value="mesa_directiva">Mesa Directiva</option>
            </select>
            <select
              aria-label="Responsable del compromiso"
              value={compRespUid}
              onChange={(e) => setCompRespUid(e.target.value)}
              className="sm:col-span-2 min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs"
            >
              {activeCouncilors.map((c) => (
                <option key={c.uid} value={c.uid}>
                  {c.fullName}
                </option>
              ))}
            </select>
            <select
              aria-label="Comisión del compromiso"
              value={compCommId}
              onChange={(e) => setCompCommId(e.target.value)}
              className="sm:col-span-2 min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-2 text-xs"
            >
              <option value="">General</option>
              {commissions.map((cm) => (
                <option key={cm.id} value={cm.id}>
                  {cm.name}
                </option>
              ))}
            </select>
            <div className="sm:col-span-2 flex gap-1.5">
              <input
                type="date"
                aria-label="Fecha límite"
                value={compDue}
                onChange={(e) => setCompDue(e.target.value)}
                className="flex-1 min-w-0 min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-2 text-xs"
              />
              <button
                type="submit"
                aria-label="Agregar compromiso"
                className="min-h-[40px] rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer"
              >
                +
              </button>
            </div>
          </div>
          <input
            type="text"
            value={compNotes}
            onChange={(e) => setCompNotes(e.target.value)}
            placeholder="Observaciones o entregable esperado (opcional)..."
            className="w-full min-h-[36px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
          />
        </form>
      ) : (
        <PermissionDeniedBanner
          permission="compromisos.crear"
          compact
          customText="Puedes actualizar el avance de tus compromisos asignados o solicitar permiso para crear nuevos."
        />
      )}

      <DataToolbar
        search={search}
        onSearchChange={(v) => {
          setSearch(v);
          setPage(1);
        }}
        searchPlaceholder="Buscar compromiso, responsable o nota..."
      >
        <select
          aria-label="Filtrar estado de compromiso"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as typeof statusFilter);
            setPage(1);
          }}
          className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-1.5 text-xs"
        >
          <option value="todos">Todos los estados</option>
          <option value="pendiente">Pendientes</option>
          <option value="en_progreso">En progreso</option>
          <option value="cumplido">Cumplidos</option>
          <option value="vencidos">Vencidos ({overdueCount})</option>
        </select>
      </DataToolbar>

      {filtered.length === 0 ? (
        <EmptyState
          icon={ClipboardCheck}
          title="Sin compromisos registrados"
          description="Asigna compromisos desde aquí o ajusta los filtros de búsqueda."
        />
      ) : viewMode === 'kanban' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3.5">
          {kanbanColumns.map((col) => (
            <div
              key={col.key}
              className={`rounded-2xl border border-slate-200 dark:border-slate-800 border-t-4 ${col.accent} bg-slate-50/70 dark:bg-slate-950/60 p-3 space-y-2.5`}
            >
              <div className="flex items-center justify-between gap-2 text-xs font-extrabold text-slate-800 dark:text-slate-100">
                <span>{col.title}</span>
                <span className="font-mono-num text-[11px] text-slate-500">{col.items.length}</span>
              </div>
              {col.items.length === 0 ? (
                <p className="text-[11px] text-slate-400 py-4 text-center">Sin tarjetas</p>
              ) : (
                <div className="space-y-2">
                  {col.items.map((c) => {
                    const canEdit =
                      canEditAllComp || (c.responsibleUid === uid && c.status !== 'cumplido');
                    return (
                      <div
                        key={c.id}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-2 shadow-2xs"
                      >
                        <div className="flex items-center justify-between gap-1.5 text-[10px] font-bold">
                          <span className="text-emerald-700 dark:text-emerald-400 uppercase">
                            {ORIGIN_LABELS[c.origin || 'plenaria']}
                          </span>
                          {c.dueDate && (
                            <span className="font-mono-num text-slate-500">{c.dueDate}</span>
                          )}
                        </div>
                        <p className="text-xs font-bold text-slate-900 dark:text-white leading-snug">
                          {c.title}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate">{c.responsibleName}</p>
                        {c.notes && (
                          <p className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2">
                            {c.notes}
                          </p>
                        )}
                        <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-slate-100 dark:border-slate-800">
                          <select
                            aria-label={`Estado de ${c.title}`}
                            disabled={!canEdit}
                            value={c.status}
                            onChange={(e) => {
                              const st = e.target.value as Commitment['status'];
                              handleUpdateCommitment(
                                c,
                                st,
                                st === 'cumplido' ? 100 : st === 'en_progreso' ? 50 : 0
                              );
                            }}
                            className="min-h-[30px] flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1 text-[11px]"
                          >
                            <option value="pendiente">Pendiente</option>
                            <option value="en_progreso">En progreso</option>
                            <option value="cumplido">Cumplido</option>
                          </select>
                          <span className="font-mono-num text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                            {c.progress}%
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ))}
        </div>
      ) : (
        <>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {paginated.map((c) => {
              const canEdit =
                canEditAllComp || (c.responsibleUid === uid && c.status !== 'cumplido');
              const isEditingComp = editingCompId === c.id;
              const overdue = isOverdue(c);

              return (
                <div key={c.id} className="py-3 space-y-2">
                  {isEditingComp && canEditAllComp ? (
                    <div className="space-y-2">
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                        <input
                          type="text"
                          value={editCompTitle}
                          onChange={(e) => setEditCompTitle(e.target.value)}
                          className="sm:col-span-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                        />
                        <select
                          value={editCompOrigin}
                          onChange={(e) => setEditCompOrigin(e.target.value as CommitmentOrigin)}
                          className="sm:col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-xs"
                        >
                          <option value="plenaria">Plenaria</option>
                          <option value="comision">Comisión</option>
                          <option value="mesa_directiva">Mesa Directiva</option>
                        </select>
                        <select
                          value={editCompRespUid}
                          onChange={(e) => setEditCompRespUid(e.target.value)}
                          className="sm:col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-xs"
                        >
                          {activeCouncilors.map((u) => (
                            <option key={u.uid} value={u.uid}>
                              {u.fullName}
                            </option>
                          ))}
                        </select>
                        <select
                          value={editCompCommId}
                          onChange={(e) => setEditCompCommId(e.target.value)}
                          className="sm:col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-xs"
                        >
                          <option value="">General</option>
                          {commissions.map((cm) => (
                            <option key={cm.id} value={cm.id}>
                              {cm.name}
                            </option>
                          ))}
                        </select>
                        <input
                          type="date"
                          value={editCompDue}
                          onChange={(e) => setEditCompDue(e.target.value)}
                          className="sm:col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-xs"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={editCompNotes}
                          onChange={(e) => setEditCompNotes(e.target.value)}
                          placeholder="Observaciones..."
                          className="flex-1 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                        />
                        <button
                          type="button"
                          aria-label="Guardar compromiso"
                          onClick={() => handleSaveCompEdit(c)}
                          className="rounded-lg bg-emerald-700 p-1.5 text-white cursor-pointer"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label="Cancelar edición"
                          onClick={() => setEditingCompId(null)}
                          className="rounded-lg bg-slate-200 dark:bg-slate-800 p-1.5 cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                            {ORIGIN_LABELS[c.origin || 'plenaria']}
                          </span>
                          {overdue && (
                            <span className="cmj-badge cmj-badge-danger">Vencido</span>
                          )}
                        </div>
                        <p className="text-sm font-semibold text-slate-900 dark:text-white">
                          {c.title}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Responsable: {c.responsibleName}
                          {c.dueDate ? ` · Límite ${c.dueDate}` : ''}
                        </p>
                        {c.notes && (
                          <p className="text-[11px] text-slate-600 dark:text-slate-300">{c.notes}</p>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <select
                          aria-label={`Estado de ${c.title}`}
                          disabled={!canEdit}
                          value={c.status}
                          onChange={(e) => {
                            const st = e.target.value as Commitment['status'];
                            handleUpdateCommitment(
                              c,
                              st,
                              st === 'cumplido' ? 100 : st === 'en_progreso' ? 50 : 0
                            );
                          }}
                          className="min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1 text-xs"
                        >
                          <option value="pendiente">Pendiente</option>
                          <option value="en_progreso">En progreso</option>
                          <option value="cumplido">Cumplido</option>
                        </select>
                        <span className="font-mono-num text-xs font-bold text-emerald-700 dark:text-emerald-400 w-10 text-right">
                          {c.progress}%
                        </span>
                        {canEditAllComp && (
                          <button
                            type="button"
                            onClick={() => startEditComp(c)}
                            title="Editar compromiso"
                            aria-label="Editar compromiso"
                            className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-emerald-700 cursor-pointer"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {canDeleteComp && (
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(c)}
                            aria-label="Eliminar compromiso"
                            className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <PaginationBar
            totalItems={filtered.length}
            page={page}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
          />
        </>
      )}

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Eliminar compromiso"
        description={`¿Confirmas eliminar el compromiso "${deleteTarget?.title || ''}"?`}
        confirmLabel="Sí, eliminar"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
