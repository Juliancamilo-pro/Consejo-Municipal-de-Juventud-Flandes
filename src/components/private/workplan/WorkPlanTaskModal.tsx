import React, { useEffect, useMemo, useState } from 'react';
import { CheckSquare, MessageSquare, Plus, Save, Send, Trash2 } from 'lucide-react';
import { ApiRequestError, apiRequest } from '../../../lib/apiClient';
import { formatRelativeTime } from '../../../lib/formatters';
import { useUnsavedChangesGuard } from '../../../lib/unsavedChanges';
import type {
  Commission,
  CouncilSession,
  PublicCouncilor,
  WorkPlanItem,
  WorkPlanPriority,
  WorkPlanSubtask,
} from '../../../types/cmj';
import { useToast } from '../../ToastProvider';
import { ResponsiveModal } from '../../ui/DataTableUI';

export function WorkPlanTaskModal({
  open,
  itemId,
  workPlans,
  commissions,
  publicCouncilors,
  sessions,
  canCreateOrAdmin,
  canEditItem,
  defaultCommissionId = '',
  onClose,
}: {
  open: boolean;
  itemId: string | null;
  workPlans: WorkPlanItem[];
  commissions: Commission[];
  publicCouncilors: PublicCouncilor[];
  sessions: CouncilSession[];
  canCreateOrAdmin: boolean;
  canEditItem: boolean;
  defaultCommissionId?: string;
  onClose: () => void;
}) {
  const { showToast } = useToast();
  const editingItem = useMemo(
    () => (itemId ? workPlans.find((w) => w.id === itemId) || null : null),
    [itemId, workPlans]
  );

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [axis, setAxis] = useState('Eje Estratégico Juvenil');
  const [commissionId, setCommissionId] = useState('');
  const [quarter, setQuarter] = useState('2026-Q4');
  const [status, setStatus] = useState<WorkPlanItem['status']>('planeado');
  const [priority, setPriority] = useState<WorkPlanPriority>('media');
  const [progress, setProgress] = useState(0);
  const [evidenceCount, setEvidenceCount] = useState(0);
  const [assigneeUid, setAssigneeUid] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [linkedSessionId, setLinkedSessionId] = useState('');
  const [subtasks, setSubtasks] = useState<WorkPlanSubtask[]>([]);
  const [newSubtaskTitle, setNewSubtaskTitle] = useState('');
  const [saving, setSaving] = useState(false);

  const [commentBody, setCommentBody] = useState('');
  const [sendingComment, setSendingComment] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editingItem) {
      setTitle(editingItem.title);
      setDescription(editingItem.description || '');
      setAxis(editingItem.axis);
      setCommissionId(editingItem.commissionId || '');
      setQuarter(editingItem.quarter || '2026-Q4');
      setStatus(editingItem.status);
      setPriority(editingItem.priority || 'media');
      setProgress(editingItem.progress);
      setEvidenceCount(editingItem.evidenceCount || 0);
      setAssigneeUid(editingItem.assigneeUid || '');
      setDueDate(editingItem.dueDate || '');
      setLinkedSessionId(editingItem.linkedSessionId || '');
      setSubtasks(editingItem.subtasks || []);
    } else {
      setTitle('');
      setDescription('');
      setAxis('Eje Estratégico Juvenil');
      setCommissionId(defaultCommissionId);
      setQuarter('2026-Q4');
      setStatus('planeado');
      setPriority('media');
      setProgress(0);
      setEvidenceCount(0);
      setAssigneeUid('');
      setDueDate('');
      setLinkedSessionId('');
      setSubtasks([]);
    }
    setNewSubtaskTitle('');
    setCommentBody('');
  }, [open, editingItem?.id, defaultCommissionId]);

  useUnsavedChangesGuard(
    'workplan_task_modal',
    open && Boolean(title.trim()) && !saving
  );

  const eligibleAssignees = useMemo(
    () =>
      publicCouncilors
        .filter((c) => c.active && c.roleLabel !== 'Administrador técnico')
        .sort((a, b) => a.fullName.localeCompare(b.fullName, 'es')),
    [publicCouncilors]
  );

  const handleAddSubtask = () => {
    const clean = newSubtaskTitle.trim();
    if (!clean) return;
    const next: WorkPlanSubtask[] = [
      ...subtasks,
      { id: `sub_${Date.now().toString(36)}`, title: clean, done: false },
    ];
    setSubtasks(next);
    setNewSubtaskTitle('');
    const pct = Math.round((next.filter((s) => s.done).length / next.length) * 100);
    setProgress(pct);
  };

  const toggleSubtask = (subId: string) => {
    const next = subtasks.map((s) => (s.id === subId ? { ...s, done: !s.done } : s));
    setSubtasks(next);
    if (next.length > 0) {
      const pct = Math.round((next.filter((s) => s.done).length / next.length) * 100);
      setProgress(pct);
      setStatus(pct === 100 ? 'completado' : pct > 0 ? 'ejecucion' : 'planeado');
    }
  };

  const removeSubtask = (subId: string) => {
    const next = subtasks.filter((s) => s.id !== subId);
    setSubtasks(next);
    if (next.length > 0) {
      const pct = Math.round((next.filter((s) => s.done).length / next.length) * 100);
      setProgress(pct);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !axis.trim()) {
      showToast('Completa el título y el eje estratégico', 'error');
      return;
    }
    setSaving(true);
    try {
      const payload = {
        title: title.trim(),
        description: description.trim(),
        axis: axis.trim(),
        commissionId,
        quarter: quarter.trim() || '2026-Q4',
        status,
        priority,
        progress: Number(progress),
        evidenceCount: Number(evidenceCount),
        assigneeUid,
        dueDate,
        linkedSessionId,
        subtasks,
      };
      if (editingItem) {
        await apiRequest(`/api/work-plans/${encodeURIComponent(editingItem.id)}`, {
          method: 'PATCH',
          body: payload,
        });
        showToast('Meta actualizada correctamente', 'success');
      } else {
        await apiRequest('/api/work-plans', {
          method: 'POST',
          body: payload,
        });
        showToast('Meta creada en el Plan de Trabajo', 'success');
      }
      onClose();
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'No fue posible guardar la meta',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingItem || commentBody.trim().length < 2) return;
    setSendingComment(true);
    try {
      await apiRequest(`/api/work-plans/${encodeURIComponent(editingItem.id)}/comments`, {
        method: 'POST',
        body: { body: commentBody.trim() },
      });
      setCommentBody('');
      showToast('Nota registrada', 'success');
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'No se pudo guardar la nota',
        'error'
      );
    } finally {
      setSendingComment(false);
    }
  };

  const allowMetaEdit = !editingItem || canCreateOrAdmin;
  const allowProgressEdit = !editingItem ? canCreateOrAdmin : canEditItem;

  return (
    <ResponsiveModal
      open={open}
      onClose={onClose}
      title={editingItem ? 'Detalle y seguimiento de meta' : 'Nueva meta en Plan de Trabajo'}
      subtitle={
        editingItem?.linkedIdeaId
          ? `Originada en Banco de Ideas (${editingItem.linkedIdeaId})`
          : 'Gestión operativa, responsables, subtareas y avances'
      }
      maxWidthClass="sm:max-w-2xl"
    >
      <div className="space-y-5">
        <form onSubmit={handleSave} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2 space-y-1">
              <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Meta u objetivo *
              </label>
              <input
                type="text"
                required
                disabled={!allowMetaEdit}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Nombre de la meta o entregable..."
                className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm disabled:opacity-60"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Prioridad
              </label>
              <select
                disabled={!allowProgressEdit}
                value={priority}
                onChange={(e) => setPriority(e.target.value as WorkPlanPriority)}
                className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs disabled:opacity-60"
              >
                <option value="baja">Baja</option>
                <option value="media">Media</option>
                <option value="alta">Alta</option>
              </select>
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              Descripción y alcance
            </label>
            <textarea
              rows={2}
              disabled={!allowProgressEdit}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Criterios de cumplimiento, beneficiarios y entregables esperados..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs disabled:opacity-60"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Eje temático *
              </label>
              <input
                type="text"
                required
                disabled={!allowMetaEdit}
                value={axis}
                onChange={(e) => setAxis(e.target.value)}
                className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs disabled:opacity-60"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Comisión / Área
              </label>
              <select
                disabled={!allowMetaEdit}
                value={commissionId}
                onChange={(e) => setCommissionId(e.target.value)}
                className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs disabled:opacity-60"
              >
                <option value="">Plenaria / General</option>
                {commissions.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Responsable asignado
              </label>
              <select
                disabled={!allowMetaEdit}
                value={assigneeUid}
                onChange={(e) => setAssigneeUid(e.target.value)}
                className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs disabled:opacity-60"
              >
                <option value="">Sin asignar</option>
                {eligibleAssignees.map((c) => (
                  <option key={c.uid} value={c.uid}>
                    {c.fullName} ({c.roleLabel})
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Estado
              </label>
              <select
                disabled={!allowProgressEdit}
                value={status}
                onChange={(e) => setStatus(e.target.value as WorkPlanItem['status'])}
                className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs disabled:opacity-60"
              >
                <option value="planeado">Planeado</option>
                <option value="ejecucion">En ejecución</option>
                <option value="completado">Completado</option>
              </select>
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Periodo
              </label>
              <input
                type="text"
                disabled={!allowMetaEdit}
                value={quarter}
                onChange={(e) => setQuarter(e.target.value)}
                className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs disabled:opacity-60"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Fecha límite
              </label>
              <input
                type="date"
                disabled={!allowProgressEdit}
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs disabled:opacity-60"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Evidencias
              </label>
              <input
                type="number"
                min={0}
                disabled={!allowProgressEdit}
                value={evidenceCount}
                onChange={(e) => setEvidenceCount(Number(e.target.value))}
                className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs font-mono-num disabled:opacity-60"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300 flex justify-between">
                <span>Avance acumulado</span>
                <span className="font-mono-num text-emerald-700 dark:text-emerald-400">
                  {progress}%
                </span>
              </label>
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                disabled={!allowProgressEdit}
                value={progress}
                onChange={(e) => setProgress(Number(e.target.value))}
                className="w-full accent-emerald-700"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Sesión vinculada (opcional)
              </label>
              <select
                disabled={!allowMetaEdit}
                value={linkedSessionId}
                onChange={(e) => setLinkedSessionId(e.target.value)}
                className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs disabled:opacity-60"
              >
                <option value="">Ninguna sesión</option>
                {sessions.slice(0, 20).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.dateIso} · {s.title}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Lista de chequeo de subtareas */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2.5 bg-slate-50/70 dark:bg-slate-950/60">
            <p className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <CheckSquare className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
              Subtareas y entregables ({subtasks.filter((s) => s.done).length}/{subtasks.length})
            </p>

            {subtasks.length > 0 && (
              <div className="space-y-1.5 max-h-36 overflow-y-auto">
                {subtasks.map((sub) => (
                  <div
                    key={sub.id}
                    className="flex items-center justify-between gap-2 rounded-lg bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 px-2.5 py-1.5 text-xs"
                  >
                    <label className="flex items-center gap-2 min-w-0 cursor-pointer flex-1">
                      <input
                        type="checkbox"
                        disabled={!allowProgressEdit}
                        checked={sub.done}
                        onChange={() => toggleSubtask(sub.id)}
                        className="accent-emerald-700"
                      />
                      <span
                        className={`truncate ${
                          sub.done ? 'line-through text-slate-400' : 'text-slate-700 dark:text-slate-200'
                        }`}
                      >
                        {sub.title}
                      </span>
                    </label>
                    {allowProgressEdit && (
                      <button
                        type="button"
                        onClick={() => removeSubtask(sub.id)}
                        aria-label="Quitar subtarea"
                        className="text-rose-500 p-1 cursor-pointer"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}

            {allowProgressEdit && (
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newSubtaskTitle}
                  onChange={(e) => setNewSubtaskTitle(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddSubtask();
                    }
                  }}
                  placeholder="Agregar subtarea o hito..."
                  className="flex-1 min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
                />
                <button
                  type="button"
                  onClick={handleAddSubtask}
                  className="min-h-[36px] inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1 text-xs font-semibold cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" /> Añadir
                </button>
              </div>
            )}
          </div>

          {allowProgressEdit && (
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-1.5 text-xs font-semibold cursor-pointer"
              >
                Cerrar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-4 py-1.5 text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
              >
                <Save className="h-3.5 w-3.5" />
                {saving ? 'Guardando...' : editingItem ? 'Guardar cambios' : 'Crear meta'}
              </button>
            </div>
          )}
        </form>

        {/* Bitácora de comentarios */}
        {editingItem && (
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
            <h4 className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <MessageSquare className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
              Bitácora de seguimiento ({(editingItem.comments || []).length})
            </h4>

            {(editingItem.comments || []).length > 0 && (
              <div className="space-y-2 max-h-36 overflow-y-auto">
                {(editingItem.comments || []).map((c) => (
                  <div
                    key={c.id}
                    className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60 px-3 py-2 text-xs space-y-0.5"
                  >
                    <div className="flex justify-between text-[11px] text-slate-500">
                      <strong className="text-slate-800 dark:text-slate-200">{c.authorName}</strong>
                      <span>{formatRelativeTime(c.createdAt)}</span>
                    </div>
                    <p className="text-slate-700 dark:text-slate-300">{c.body}</p>
                  </div>
                ))}
              </div>
            )}

            <form onSubmit={handleAddComment} className="flex gap-2">
              <input
                type="text"
                value={commentBody}
                onChange={(e) => setCommentBody(e.target.value)}
                placeholder="Registrar nota de avance o bloqueo..."
                className="flex-1 min-h-[36px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs"
              />
              <button
                type="submit"
                disabled={sendingComment || commentBody.trim().length < 2}
                className="min-h-[36px] inline-flex items-center gap-1 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 px-3 py-1.5 text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" /> Nota
              </button>
            </form>
          </div>
        )}
      </div>
    </ResponsiveModal>
  );
}
