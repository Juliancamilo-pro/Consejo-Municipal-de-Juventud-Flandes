import React from 'react';
import {
  Check,
  CheckCircle2,
  Circle,
  ClipboardCheck,
  Clock,
  Edit3,
  Plus,
  Target,
  Trash2,
  X,
} from 'lucide-react';
import type {
  Commission,
  CommissionTask,
  Commitment,
  PrivateModule,
  TaskStatus,
  WorkPlanItem,
} from '../../../types/cmj';
import { DataToolbar, PaginationBar } from '../../ui/DataTableUI';
import { PermissionDeniedBanner } from '../PermissionGate';

export function CommissionTasksPanel({
  uid,
  commission,
  myCommissionId,
  canManageTasks,
  taskTitle,
  taskAssigned,
  taskDue,
  addingTask,
  taskSearch,
  taskStatusFilter,
  filteredTasksCount,
  pagedTasks,
  taskPage,
  taskPageSize,
  editingTaskId,
  editTaskTitle,
  editTaskAssigned,
  editTaskDue,
  commCommitments,
  commWorkPlans,
  onSetTaskTitle,
  onSetTaskAssigned,
  onSetTaskDue,
  onSetTaskSearch,
  onSetTaskStatusFilter,
  onSetTaskPage,
  onSetTaskPageSize,
  onSetEditTaskTitle,
  onSetEditTaskAssigned,
  onSetEditTaskDue,
  onCancelEditTask,
  onAddTask,
  onCycleTaskStatus,
  onStartEditTask,
  onSaveEditTask,
  onRequestDeleteTask,
  onNavigateModule,
}: {
  uid: string;
  commission: Commission;
  myCommissionId: string;
  canManageTasks: boolean;
  taskTitle: string;
  taskAssigned: string;
  taskDue: string;
  addingTask: boolean;
  taskSearch: string;
  taskStatusFilter: 'all' | TaskStatus;
  filteredTasksCount: number;
  pagedTasks: CommissionTask[];
  taskPage: number;
  taskPageSize: number;
  editingTaskId: string | null;
  editTaskTitle: string;
  editTaskAssigned: string;
  editTaskDue: string;
  commCommitments: Commitment[];
  commWorkPlans: WorkPlanItem[];
  onSetTaskTitle: (v: string) => void;
  onSetTaskAssigned: (v: string) => void;
  onSetTaskDue: (v: string) => void;
  onSetTaskSearch: (v: string) => void;
  onSetTaskStatusFilter: (v: 'all' | TaskStatus) => void;
  onSetTaskPage: (p: number) => void;
  onSetTaskPageSize: (s: number) => void;
  onSetEditTaskTitle: (v: string) => void;
  onSetEditTaskAssigned: (v: string) => void;
  onSetEditTaskDue: (v: string) => void;
  onCancelEditTask: () => void;
  onAddTask: (e: React.FormEvent) => void;
  onCycleTaskStatus: (t: CommissionTask) => void;
  onStartEditTask: (t: CommissionTask) => void;
  onSaveEditTask: (t: CommissionTask) => void;
  onRequestDeleteTask: (t: CommissionTask) => void;
  onNavigateModule?: (mod: PrivateModule) => void;
}) {
  return (
    <div className="lg:col-span-8 space-y-6">
      <div className="cmj-card p-6 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            Tareas de {commission.name} ({filteredTasksCount})
          </h3>
        </div>

        {canManageTasks || myCommissionId === commission.id ? (
          <form onSubmit={onAddTask} className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
            <input
              type="text"
              required
              value={taskTitle}
              onChange={(e) => onSetTaskTitle(e.target.value)}
              placeholder="Nueva tarea o entregable..."
              aria-label="Nueva tarea"
              className="sm:col-span-5 min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
            />
            <input
              type="text"
              value={taskAssigned}
              onChange={(e) => onSetTaskAssigned(e.target.value)}
              placeholder="Responsable"
              aria-label="Responsable"
              className="sm:col-span-3 min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
            />
            <input
              type="date"
              value={taskDue}
              onChange={(e) => onSetTaskDue(e.target.value)}
              aria-label="Fecha límite"
              className="sm:col-span-2 min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs"
            />
            <button
              type="submit"
              disabled={addingTask}
              className="sm:col-span-2 min-h-[40px] inline-flex items-center justify-center gap-1 rounded-xl bg-emerald-700 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer whitespace-nowrap"
            >
              <Plus className="h-3.5 w-3.5" /> Crear
            </button>
          </form>
        ) : (
          <PermissionDeniedBanner
            permission="comision.tareas_gestionar"
            commissionId={commission.id}
            compact
            customText="No perteneces ni coordinas esta comisión para crear tareas."
          />
        )}

        <DataToolbar
          search={taskSearch}
          onSearchChange={(val) => {
            onSetTaskSearch(val);
            onSetTaskPage(1);
          }}
          searchPlaceholder="Filtrar tareas o responsables..."
        >
          <select
            aria-label="Filtrar tareas por estado"
            value={taskStatusFilter}
            onChange={(e) => {
              onSetTaskStatusFilter(e.target.value as 'all' | TaskStatus);
              onSetTaskPage(1);
            }}
            className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
          >
            <option value="all">Todos los estados</option>
            <option value="pendiente">Pendientes</option>
            <option value="en_curso">En curso</option>
            <option value="hecha">Hechas</option>
          </select>
        </DataToolbar>

        {pagedTasks.length === 0 ? (
          <p className="text-xs text-slate-500 py-6 text-center">
            No hay tareas registradas con este filtro.
          </p>
        ) : (
          <div className="space-y-2">
            {pagedTasks.map((task) => {
              const isEditingTask = editingTaskId === task.id;
              const canEditTask = canManageTasks || task.createdByUid === uid;
              return (
                <div
                  key={task.id}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 p-3 space-y-2"
                >
                  {isEditingTask ? (
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                      <input
                        type="text"
                        value={editTaskTitle}
                        onChange={(e) => onSetEditTaskTitle(e.target.value)}
                        className="sm:col-span-5 min-h-[38px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                      />
                      <input
                        type="text"
                        value={editTaskAssigned}
                        onChange={(e) => onSetEditTaskAssigned(e.target.value)}
                        placeholder="Responsable"
                        className="sm:col-span-3 min-h-[38px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                      />
                      <input
                        type="date"
                        value={editTaskDue}
                        onChange={(e) => onSetEditTaskDue(e.target.value)}
                        className="sm:col-span-2 min-h-[38px] rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1.5 text-xs"
                      />
                      <div className="sm:col-span-2 flex justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => onSaveEditTask(task)}
                          aria-label="Guardar tarea"
                          className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg bg-emerald-700 p-1.5 text-white cursor-pointer"
                        >
                          <Check className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={onCancelEditTask}
                          aria-label="Cancelar edición"
                          className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg bg-slate-200 dark:bg-slate-800 p-1.5 cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => onCycleTaskStatus(task)}
                        title="Clic para cambiar estado: pendiente → en curso → hecha"
                        className="flex items-center gap-3 min-w-0 text-left flex-1 cursor-pointer"
                      >
                        {task.status === 'hecha' ? (
                          <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
                        ) : task.status === 'en_curso' ? (
                          <Clock className="h-5 w-5 text-amber-500 shrink-0" />
                        ) : (
                          <Circle className="h-5 w-5 text-slate-300 dark:text-slate-600 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <p
                            className={`text-sm font-semibold truncate ${
                              task.status === 'hecha'
                                ? 'line-through text-slate-400'
                                : 'text-slate-900 dark:text-white'
                            }`}
                          >
                            {task.title}
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {task.assignedName || 'Sin asignar'}{' '}
                            {task.dueDate ? `· Límite ${task.dueDate}` : ''}
                          </p>
                        </div>
                      </button>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <span
                          className={`rounded-md px-2 py-0.5 text-[11px] font-semibold whitespace-nowrap ${
                            task.status === 'hecha'
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                              : task.status === 'en_curso'
                              ? 'bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300'
                              : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {task.status === 'hecha'
                            ? 'Hecha'
                            : task.status === 'en_curso'
                            ? 'En curso'
                            : 'Pendiente'}
                        </span>
                        {canEditTask && (
                          <>
                            <button
                              type="button"
                              onClick={() => onStartEditTask(task)}
                              title="Editar tarea"
                              aria-label={`Editar ${task.title}`}
                              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-blue-600 cursor-pointer"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onRequestDeleteTask(task)}
                              title="Eliminar tarea"
                              aria-label={`Eliminar ${task.title}`}
                              className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <PaginationBar
          totalItems={filteredTasksCount}
          page={taskPage}
          pageSize={taskPageSize}
          onPageChange={onSetTaskPage}
          onPageSizeChange={onSetTaskPageSize}
        />
      </div>

      {/* Compromisos y Plan de Trabajo vinculados a esta comisión */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="cmj-card p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <ClipboardCheck className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
              Compromisos ({commCommitments.length})
            </h4>
            {onNavigateModule && (
              <button
                type="button"
                onClick={() => onNavigateModule('votaciones')}
                className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
              >
                Gestionar
              </button>
            )}
          </div>
          {commCommitments.length === 0 ? (
            <p className="text-xs text-slate-500">Sin compromisos vinculados a esta comisión.</p>
          ) : (
            <ul className="space-y-2 text-xs">
              {commCommitments.slice(0, 5).map((cm) => (
                <li
                  key={cm.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-2.5 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900 dark:text-white truncate">{cm.title}</p>
                    <p className="text-[11px] text-slate-500 truncate">
                      {cm.responsibleName} {cm.dueDate ? `· ${cm.dueDate}` : ''}
                    </p>
                  </div>
                  <span className="font-mono-num text-[11px] font-bold text-emerald-700 dark:text-emerald-400 shrink-0">
                    {cm.progress}%
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="cmj-card p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h4 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Target className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
              Metas Plan de Trabajo ({commWorkPlans.length})
            </h4>
            {onNavigateModule && (
              <button
                type="button"
                onClick={() => onNavigateModule('plan_trabajo')}
                className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
              >
                Ver plan
              </button>
            )}
          </div>
          {commWorkPlans.length === 0 ? (
            <p className="text-xs text-slate-500">Sin metas asignadas en Plan de Trabajo.</p>
          ) : (
            <ul className="space-y-2 text-xs">
              {commWorkPlans.slice(0, 5).map((wp) => (
                <li
                  key={wp.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-2.5 space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="font-semibold text-slate-900 dark:text-white truncate">{wp.title}</p>
                    <span className="font-mono-num text-[11px] font-bold text-emerald-700 dark:text-emerald-400 shrink-0">
                      {wp.progress || 0}%
                    </span>
                  </div>
                  <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-emerald-600"
                      style={{ width: `${wp.progress || 0}%` }}
                    />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
