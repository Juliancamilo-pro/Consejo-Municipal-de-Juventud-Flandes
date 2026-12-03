import React from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  CheckSquare,
  Edit3,
  MessageSquare,
  MessageSquareShare,
  Trash2,
  User,
} from 'lucide-react';
import type { Commission, WorkPlanItem, WorkPlanPriority } from '../../../types/cmj';

const COLUMNS: Array<{
  id: WorkPlanItem['status'];
  title: string;
  accentCls: string;
}> = [
  { id: 'planeado', title: 'Planeado', accentCls: 'text-slate-700 dark:text-slate-300' },
  { id: 'ejecucion', title: 'En ejecución', accentCls: 'text-amber-700 dark:text-amber-400' },
  { id: 'completado', title: 'Completado', accentCls: 'text-emerald-700 dark:text-emerald-400' },
];

const PRIORITY_TEXT: Record<WorkPlanPriority, { label: string; cls: string }> = {
  alta: { label: 'Prioridad alta', cls: 'text-rose-600 dark:text-rose-400' },
  media: { label: 'Prioridad media', cls: 'text-amber-700 dark:text-amber-400' },
  baja: { label: 'Prioridad baja', cls: 'text-slate-500' },
};

export function WorkPlanKanban({
  items,
  commissions,
  canEdit,
  canDelete,
  canShareChat,
  onOpenItem,
  onQuickMove,
  onShareChat,
  onDelete,
}: {
  items: WorkPlanItem[];
  commissions: Commission[];
  canEdit: (wp: WorkPlanItem) => boolean;
  canDelete: boolean;
  canShareChat: boolean;
  onOpenItem: (wp: WorkPlanItem) => void;
  onQuickMove: (wp: WorkPlanItem, nextStatus: WorkPlanItem['status']) => void;
  onShareChat: (wp: WorkPlanItem) => void;
  onDelete: (wp: WorkPlanItem) => void;
}) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
      {COLUMNS.map((col, colIdx) => {
        const colItems = items.filter((w) => w.status === col.id);
        return (
          <div
            key={col.id}
            className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60 p-3.5 flex flex-col gap-3 min-h-[260px]"
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
              <h3 className={`text-xs font-bold uppercase tracking-wider ${col.accentCls}`}>
                {col.title}
              </h3>
              <span className="font-mono-num text-xs font-bold text-slate-500">
                {colItems.length}
              </span>
            </div>

            {colItems.length === 0 ? (
              <p className="text-xs text-slate-400 text-center py-8">Sin metas en esta columna</p>
            ) : (
              <div className="space-y-3">
                {colItems.map((wp) => {
                  const commName =
                    commissions.find((c) => c.id === wp.commissionId)?.name || 'Plenaria';
                  const pMeta = PRIORITY_TEXT[wp.priority || 'media'];
                  const subs = wp.subtasks || [];
                  const subsDone = subs.filter((s) => s.done).length;
                  const editable = canEdit(wp);

                  return (
                    <article
                      key={wp.id}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-2.5"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className={`font-bold ${pMeta.cls}`}>{pMeta.label}</span>
                        <span className="font-mono-num text-slate-500">{wp.quarter}</span>
                      </div>

                      <button
                        type="button"
                        onClick={() => onOpenItem(wp)}
                        className="text-left w-full group cursor-pointer"
                      >
                        <h4 className="text-xs font-bold text-slate-900 dark:text-white group-hover:text-emerald-700 dark:group-hover:text-emerald-400">
                          {wp.title}
                        </h4>
                        <p className="text-[11px] text-slate-500 mt-0.5 truncate">
                          {wp.axis} · {commName}
                        </p>
                      </button>

                      {/* Barra de progreso */}
                      <div className="space-y-1">
                        <div className="flex justify-between text-[11px] font-mono-num text-slate-500">
                          <span>Avance</span>
                          <span className="font-bold text-slate-800 dark:text-slate-200">
                            {wp.progress}%
                          </span>
                        </div>
                        <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            className="h-full bg-emerald-600 rounded-full"
                            style={{ width: `${wp.progress}%` }}
                          />
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                        {wp.assigneeName && (
                          <span className="inline-flex items-center gap-1 truncate max-w-[140px]">
                            <User className="h-3 w-3 shrink-0" /> {wp.assigneeName}
                          </span>
                        )}
                        {wp.dueDate && (
                          <span className="inline-flex items-center gap-1 font-mono-num">
                            <Calendar className="h-3 w-3" /> {wp.dueDate}
                          </span>
                        )}
                        {subs.length > 0 && (
                          <span className="inline-flex items-center gap-1 font-mono-num">
                            <CheckSquare className="h-3 w-3" /> {subsDone}/{subs.length}
                          </span>
                        )}
                        {(wp.comments || []).length > 0 && (
                          <span className="inline-flex items-center gap-1 font-mono-num">
                            <MessageSquare className="h-3 w-3" /> {(wp.comments || []).length}
                          </span>
                        )}
                      </div>

                      <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-1">
                        <div className="flex items-center gap-1">
                          {editable && colIdx > 0 && (
                            <button
                              type="button"
                              onClick={() => onQuickMove(wp, COLUMNS[colIdx - 1].id)}
                              title={`Mover a ${COLUMNS[colIdx - 1].title}`}
                              aria-label={`Mover ${wp.title} a ${COLUMNS[colIdx - 1].title}`}
                              className="min-h-[28px] min-w-[28px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <ArrowLeft className="h-3 w-3" />
                            </button>
                          )}
                          {editable && colIdx < COLUMNS.length - 1 && (
                            <button
                              type="button"
                              onClick={() => onQuickMove(wp, COLUMNS[colIdx + 1].id)}
                              title={`Mover a ${COLUMNS[colIdx + 1].title}`}
                              aria-label={`Mover ${wp.title} a ${COLUMNS[colIdx + 1].title}`}
                              className="min-h-[28px] min-w-[28px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <ArrowRight className="h-3 w-3" />
                            </button>
                          )}
                        </div>

                        <div className="flex items-center gap-1">
                          {canShareChat && (
                            <button
                              type="button"
                              onClick={() => onShareChat(wp)}
                              aria-label={`Compartir ${wp.title} en Chat`}
                              className="min-h-[28px] min-w-[28px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-emerald-500 cursor-pointer"
                            >
                              <MessageSquareShare className="h-3 w-3" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => onOpenItem(wp)}
                            aria-label={`Abrir ${wp.title}`}
                            className="min-h-[28px] min-w-[28px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-blue-500 cursor-pointer"
                          >
                            <Edit3 className="h-3 w-3" />
                          </button>
                          {canDelete && (
                            <button
                              type="button"
                              onClick={() => onDelete(wp)}
                              aria-label={`Eliminar ${wp.title}`}
                              className="min-h-[28px] min-w-[28px] inline-flex items-center justify-center rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
