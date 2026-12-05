import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  CalendarClock,
  CheckCircle2,
  Columns3,
  FileText,
  ListChecks,
  Plus,
  Table2,
} from 'lucide-react';
import { ApiRequestError, apiRequest } from '../../../lib/apiClient';
import { computeCommitmentDisplayStatus } from '../../../lib/actasLogic';
import type {
  ActaStructuredData,
  Commitment,
  CommitmentStatus,
  PublicCouncilor,
} from '../../../types/cmj';
import { AvatarBadge } from '../../public/AvatarBadge';
import { useToast } from '../../ToastProvider';

const PRIORITY_LEVELS = ['Alta', 'Media', 'Baja'] as const;
type PriorityLevel = (typeof PRIORITY_LEVELS)[number];

const BOARD_STATUS_META: Record<
  'pendiente' | 'en_progreso' | 'cumplido' | 'vencido',
  { label: string; badgeCls: string }
> = {
  pendiente: {
    label: 'Pendiente',
    badgeCls: 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300',
  },
  en_progreso: {
    label: 'En curso',
    badgeCls: 'bg-sky-100 dark:bg-sky-950/60 text-sky-800 dark:text-sky-300',
  },
  cumplido: {
    label: 'Cumplido',
    badgeCls: 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300',
  },
  vencido: {
    label: 'Vencido',
    badgeCls: 'bg-rose-100 dark:bg-rose-950/60 text-rose-800 dark:text-rose-300',
  },
};

export function ActaCommitmentsSection({
  actaId,
  locked,
  commitments,
  activeCouncilors,
  editCommissionId,
  editCommitmentsSummary,
  onCommitmentsSummaryChange,
  structuredData,
  onUpdateStructuredData,
}: {
  actaId: string;
  locked: boolean;
  commitments: Commitment[];
  activeCouncilors: PublicCouncilor[];
  editCommissionId: string;
  editCommitmentsSummary: string;
  onCommitmentsSummaryChange: (v: string) => void;
  structuredData: ActaStructuredData;
  onUpdateStructuredData: (updater: (prev: ActaStructuredData) => ActaStructuredData) => void;
}) {
  const { showToast } = useToast();
  const [viewMode, setViewMode] = useState<'table' | 'kanban' | 'text'>('table');
  const [showNewForm, setShowNewForm] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newRespUid, setNewRespUid] = useState(activeCouncilors[0]?.uid || '');
  const [newDueDate, setNewDueDate] = useState('');
  const [newPriority, setNewPriority] = useState<PriorityLevel>('Media');
  const [newNotes, setNewNotes] = useState('');
  const [savingNew, setSavingNew] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notifyingId, setNotifyingId] = useState<string | null>(null);

  const todayIso = new Date().toISOString().slice(0, 10);
  const soonIso = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);

  const scopedCommitments = useMemo(() => {
    const linkedIds = structuredData.linkedCommitmentIds || [];
    const base = commitments.filter((c) => {
      if (linkedIds.includes(c.id)) return true;
      if (!editCommissionId) return true;
      return !c.commissionId || c.commissionId === editCommissionId;
    });
    return base;
  }, [commitments, structuredData.linkedCommitmentIds, editCommissionId]);

  const enrichedRows = useMemo(() => {
    return scopedCommitments.map((c) => {
      const displayStatus = computeCommitmentDisplayStatus(c, todayIso);
      const councilor = activeCouncilors.find((x) => x.uid === c.responsibleUid);
      const priorityMatch = String(c.notes || '').match(/\[Prioridad:\s*(Alta|Media|Baja)\]/i);
      const priority = (priorityMatch?.[1] as PriorityLevel) || 'Media';
      const isDueSoon =
        displayStatus !== 'cumplido' &&
        displayStatus !== 'vencido' &&
        Boolean(c.dueDate) &&
        (c.dueDate || '') <= soonIso;
      return { commitment: c, displayStatus, councilor, priority, isDueSoon };
    });
  }, [scopedCommitments, activeCouncilors, todayIso, soonIso]);

  const completionMetrics = useMemo(() => {
    const total = enrichedRows.length;
    const completed = enrichedRows.filter((r) => r.displayStatus === 'cumplido').length;
    const overdue = enrichedRows.filter((r) => r.displayStatus === 'vencido').length;
    const dueSoon = enrichedRows.filter((r) => r.isDueSoon).length;
    const pct = total > 0 ? Math.round((completed / total) * 100) : 0;
    return { total, completed, overdue, dueSoon, pct };
  }, [enrichedRows]);

  const syncSummaryText = (rows: Commitment[]) => {
    if (rows.length === 0) return;
    const block = rows
      .slice(0, 15)
      .map(
        (c, idx) =>
          `${idx + 1}. ${c.title} — Responsable: ${c.responsibleName}${
            c.dueDate ? ` (Plazo: ${c.dueDate})` : ''
          } [${BOARD_STATUS_META[computeCommitmentDisplayStatus(c)].label}]`
      )
      .join('\n');
    onCommitmentsSummaryChange(block);
  };

  const handleImportPreviousPending = () => {
    const pending = commitments.filter((c) => c.status !== 'cumplido');
    if (pending.length === 0) {
      showToast('No hay compromisos pendientes de sesiones anteriores', 'info');
      return;
    }
    onUpdateStructuredData((prev) => ({
      ...prev,
      linkedCommitmentIds: Array.from(
        new Set([...(prev.linkedCommitmentIds || []), ...pending.map((p) => p.id)])
      ),
    }));
    syncSummaryText(pending);
    showToast(`${pending.length} compromiso(s) pendiente(s) traídos al acta`, 'success');
  };

  const handleCreateCommitment = async (e: React.FormEvent) => {
    e.preventDefault();
    const resp = activeCouncilors.find((c) => c.uid === newRespUid) || activeCouncilors[0];
    if (!newTitle.trim() || !resp) {
      showToast('Completa el título y selecciona un consejero responsable.', 'error');
      return;
    }
    setSavingNew(true);
    try {
      const notesWithPriority = `[Prioridad: ${newPriority}] ${newNotes.trim()}`.trim();
      const res = await apiRequest<{ id: string }>('/api/commitments', {
        method: 'POST',
        body: {
          title: newTitle.trim(),
          origin: editCommissionId ? 'comision' : 'plenaria',
          responsibleUid: resp.uid,
          responsibleName: resp.fullName,
          commissionId: editCommissionId,
          dueDate: newDueDate,
          notes: notesWithPriority,
        },
      });
      onUpdateStructuredData((prev) => ({
        ...prev,
        linkedCommitmentIds: Array.from(
          new Set([...(prev.linkedCommitmentIds || []), res.id])
        ),
      }));
      const line = `• ${newTitle.trim()} — Responsable: ${resp.fullName}${
        newDueDate ? ` (Plazo: ${newDueDate})` : ''
      } [Prioridad: ${newPriority}]`;
      onCommitmentsSummaryChange(
        editCommitmentsSummary.trim()
          ? `${editCommitmentsSummary.trimEnd()}\n${line}`
          : line
      );
      setNewTitle('');
      setNewDueDate('');
      setNewNotes('');
      setShowNewForm(false);
      showToast('Compromiso registrado y vinculado al acta', 'success');
    } catch (error) {
      showToast(
        error instanceof ApiRequestError ? error.message : 'No fue posible crear el compromiso',
        'error'
      );
    } finally {
      setSavingNew(false);
    }
  };

  const handleStatusChange = async (c: Commitment, nextStatus: CommitmentStatus) => {
    setBusyId(c.id);
    try {
      await apiRequest(`/api/commitments/${c.id}`, {
        method: 'PATCH',
        body: {
          status: nextStatus,
          progress: nextStatus === 'cumplido' ? 100 : nextStatus === 'en_progreso' ? 50 : 0,
        },
      });
      showToast(`Compromiso actualizado a ${BOARD_STATUS_META[nextStatus].label}`, 'success');
    } catch (error) {
      showToast(
        error instanceof ApiRequestError ? error.message : 'Error actualizando compromiso',
        'error'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleNotifyResponsible = async (c: Commitment) => {
    setNotifyingId(c.id);
    try {
      await apiRequest(`/api/actas/${actaId}/notify-commitment`, {
        method: 'POST',
        body: { commitmentId: c.id },
      });
      showToast(`Notificación enviada a ${c.responsibleName}`, 'success');
    } catch (error) {
      showToast(
        error instanceof ApiRequestError ? error.message : 'No fue posible notificar',
        'error'
      );
    } finally {
      setNotifyingId(null);
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-xs font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
            <ListChecks className="h-4 w-4" />
            Sección 6 · Compromisos y Responsables
          </h4>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono-num">
            {completionMetrics.completed} de {completionMetrics.total} cumplidos ({completionMetrics.pct}%)
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 p-0.5 bg-slate-50 dark:bg-slate-950">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`min-h-[30px] inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                viewMode === 'table'
                  ? 'bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-400 shadow-sm'
                  : 'text-slate-500'
              }`}
            >
              <Table2 className="h-3 w-3" /> Tabla
            </button>
            <button
              type="button"
              onClick={() => setViewMode('kanban')}
              className={`min-h-[30px] inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                viewMode === 'kanban'
                  ? 'bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-400 shadow-sm'
                  : 'text-slate-500'
              }`}
            >
              <Columns3 className="h-3 w-3" /> Kanban
            </button>
            <button
              type="button"
              onClick={() => setViewMode('text')}
              className={`min-h-[30px] inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                viewMode === 'text'
                  ? 'bg-white dark:bg-slate-800 text-emerald-700 dark:text-emerald-400 shadow-sm'
                  : 'text-slate-500'
              }`}
            >
              <FileText className="h-3 w-3" /> Resumen acta
            </button>
          </div>

          {!locked && (
            <>
              <button
                type="button"
                onClick={handleImportPreviousPending}
                className="min-h-[34px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-emerald-600 cursor-pointer"
              >
                Traer pendientes anteriores
              </button>
              <button
                type="button"
                onClick={() => setShowNewForm((v) => !v)}
                className="min-h-[34px] inline-flex items-center gap-1 rounded-xl bg-emerald-700 px-3 py-1 text-xs font-bold text-white hover:bg-emerald-800 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" /> Nuevo compromiso
              </button>
            </>
          )}
        </div>
      </div>

      {/* Barra global de cumplimiento + Alertas */}
      <div className="space-y-2">
        <div className="h-2 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
          <div
            className="h-full rounded-full bg-emerald-600 transition-all duration-300"
            style={{ width: `${completionMetrics.pct}%` }}
          />
        </div>
        {(completionMetrics.overdue > 0 || completionMetrics.dueSoon > 0) && (
          <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/25 px-3 py-2 text-xs text-amber-900 dark:text-amber-200 flex flex-wrap items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
            <span>
              {completionMetrics.overdue > 0 && (
                <strong>{completionMetrics.overdue} compromiso(s) vencido(s)</strong>
              )}
              {completionMetrics.overdue > 0 && completionMetrics.dueSoon > 0 ? ' · ' : ''}
              {completionMetrics.dueSoon > 0 && (
                <span>{completionMetrics.dueSoon} próximo(s) a vencer (≤ 3 días)</span>
              )}
            </span>
          </div>
        )}
      </div>

      {showNewForm && !locked && (
        <form
          onSubmit={handleCreateCommitment}
          className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20 p-3.5 space-y-2.5"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
            <input
              type="text"
              required
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              placeholder="Compromiso o tarea concreta..."
              className="sm:col-span-2 min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
            />
            <select
              value={newRespUid}
              onChange={(e) => setNewRespUid(e.target.value)}
              className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
            >
              {activeCouncilors.map((c) => (
                <option key={c.uid} value={c.uid}>
                  {c.fullName}
                </option>
              ))}
            </select>
            <div className="flex items-center gap-1.5">
              <input
                type="date"
                value={newDueDate}
                onChange={(e) => setNewDueDate(e.target.value)}
                aria-label="Fecha límite"
                className="flex-1 min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
              />
              <select
                aria-label="Prioridad"
                value={newPriority}
                onChange={(e) => setNewPriority(e.target.value as PriorityLevel)}
                className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5 text-xs"
              >
                {PRIORITY_LEVELS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <input
            type="text"
            value={newNotes}
            onChange={(e) => setNewNotes(e.target.value)}
            placeholder="Observaciones iniciales o entregable esperado..."
            className="w-full min-h-[36px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowNewForm(false)}
              className="min-h-[34px] rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1 text-xs font-semibold cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={savingNew}
              className="min-h-[34px] rounded-lg bg-emerald-700 px-3.5 py-1 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60 cursor-pointer"
            >
              {savingNew ? 'Guardando...' : 'Guardar compromiso'}
            </button>
          </div>
        </form>
      )}

      {viewMode === 'text' ? (
        <div className="space-y-2">
          <div className="flex justify-end">
            {!locked && scopedCommitments.length > 0 && (
              <button
                type="button"
                onClick={() => syncSummaryText(scopedCommitments)}
                className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
              >
                Regenerar resumen desde compromisos activos
              </button>
            )}
          </div>
          <textarea
            rows={5}
            disabled={locked}
            value={editCommitmentsSummary}
            onChange={(e) => onCommitmentsSummaryChange(e.target.value)}
            placeholder="Resumen de compromisos que aparecerá impreso en el acta..."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-xs leading-relaxed disabled:opacity-60"
          />
        </div>
      ) : viewMode === 'kanban' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
          {(['pendiente', 'en_progreso', 'cumplido', 'vencido'] as const).map((colKey) => {
            const colMeta = BOARD_STATUS_META[colKey];
            const colItems = enrichedRows.filter((r) => r.displayStatus === colKey);
            return (
              <div
                key={colKey}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-2.5 space-y-2"
              >
                <div className="flex items-center justify-between px-1">
                  <span className={`rounded-md px-2 py-0.5 text-[11px] font-bold ${colMeta.badgeCls}`}>
                    {colMeta.label}
                  </span>
                  <span className="font-mono-num text-[11px] font-bold text-slate-500">
                    {colItems.length}
                  </span>
                </div>
                {colItems.length === 0 ? (
                  <p className="text-[11px] text-slate-400 px-1 py-3 text-center">Sin elementos</p>
                ) : (
                  <div className="space-y-2 max-h-64 overflow-y-auto">
                    {colItems.map(({ commitment: c, councilor, priority }) => (
                      <div
                        key={c.id}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 space-y-2 text-xs"
                      >
                        <p className="font-bold text-slate-900 dark:text-white leading-snug">
                          {c.title}
                        </p>
                        <div className="flex items-center gap-2">
                          <AvatarBadge
                            name={c.responsibleName}
                            photoUrl={councilor?.photoUrl}
                            thumbUrl={councilor?.photoThumbUrl}
                            size="xs"
                          />
                          <div className="min-w-0">
                            <p className="font-semibold text-[11px] truncate">{c.responsibleName}</p>
                            <p className="font-mono-num text-[10px] text-slate-500">
                              {c.dueDate || 'Sin plazo'} · {priority}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center justify-between gap-1 pt-1">
                          <select
                            aria-label="Cambiar estado"
                            disabled={busyId === c.id}
                            value={c.status}
                            onChange={(e) =>
                              void handleStatusChange(c, e.target.value as CommitmentStatus)
                            }
                            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-1.5 py-0.5 text-[10px] font-semibold"
                          >
                            <option value="pendiente">Pendiente</option>
                            <option value="en_progreso">En curso</option>
                            <option value="cumplido">Cumplido</option>
                          </select>
                          <button
                            type="button"
                            disabled={notifyingId === c.id}
                            onClick={() => void handleNotifyResponsible(c)}
                            className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                          >
                            <Bell className="h-3 w-3" /> Notificar
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : enrichedRows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-5 text-center text-xs text-slate-500 space-y-2">
          <p>No hay compromisos vinculados todavía.</p>
          {!locked && (
            <button
              type="button"
              onClick={() => setShowNewForm(true)}
              className="min-h-[34px] rounded-xl bg-emerald-700 text-white px-4 py-1.5 text-xs font-bold hover:bg-emerald-800 cursor-pointer"
            >
              Crear primer compromiso
            </button>
          )}
        </div>
      ) : (
        <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800 max-h-80 overflow-y-auto">
          {enrichedRows.map(({ commitment: c, displayStatus, councilor, priority, isDueSoon }) => {
            const stMeta = BOARD_STATUS_META[displayStatus];
            return (
              <div
                key={c.id}
                className="p-3 bg-white dark:bg-slate-950/40 flex flex-col lg:flex-row lg:items-center justify-between gap-3 text-xs"
              >
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  <AvatarBadge
                    name={c.responsibleName}
                    photoUrl={councilor?.photoUrl}
                    thumbUrl={councilor?.photoThumbUrl}
                    size="xs"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-bold text-slate-900 dark:text-white">{c.title}</p>
                      <span className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${stMeta.badgeCls}`}>
                        {stMeta.label}
                      </span>
                      {isDueSoon && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-700 dark:text-amber-400">
                          <CalendarClock className="h-3 w-3" /> Vence pronto
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                      Responsable: <strong>{c.responsibleName}</strong> · Plazo:{' '}
                      <span className="font-mono-num">{c.dueDate || 'Por definir'}</span> · Prioridad:{' '}
                      <strong>{priority}</strong>
                    </p>
                    {c.notes && (
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5 line-clamp-1">
                        {c.notes}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <select
                    aria-label={`Estado de ${c.title}`}
                    disabled={busyId === c.id}
                    value={c.status}
                    onChange={(e) =>
                      void handleStatusChange(c, e.target.value as CommitmentStatus)
                    }
                    className="min-h-[34px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-2.5 py-1 text-xs font-semibold"
                  >
                    <option value="pendiente">Pendiente</option>
                    <option value="en_progreso">En curso</option>
                    <option value="cumplido">Cumplido</option>
                  </select>

                  <button
                    type="button"
                    disabled={notifyingId === c.id}
                    onClick={() => void handleNotifyResponsible(c)}
                    className="min-h-[34px] inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:border-emerald-500 cursor-pointer disabled:opacity-60"
                  >
                    <Bell className="h-3.5 w-3.5" />
                    {notifyingId === c.id ? 'Enviando...' : 'Notificar responsable'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Resumen impreso en el acta siempre visible abajo en modo tabla/kanban */}
      {viewMode !== 'text' && (
        <div className="pt-1">
          <div className="flex items-center justify-between mb-1">
            <label className="text-[11px] font-semibold text-slate-500 flex items-center gap-1">
              <CheckCircle2 className="h-3 w-3 text-emerald-700" /> Texto de constancia de compromisos en el acta:
            </label>
            {!locked && scopedCommitments.length > 0 && (
              <button
                type="button"
                onClick={() => syncSummaryText(scopedCommitments)}
                className="text-[11px] font-bold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
              >
                Sincronizar lista al texto
              </button>
            )}
          </div>
          <textarea
            rows={3}
            disabled={locked}
            value={editCommitmentsSummary}
            onChange={(e) => onCommitmentsSummaryChange(e.target.value)}
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs leading-relaxed disabled:opacity-60"
          />
        </div>
      )}
    </div>
  );
}
