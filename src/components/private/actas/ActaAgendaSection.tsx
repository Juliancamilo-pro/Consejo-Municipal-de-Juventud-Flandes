import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  CheckCircle2,
  Clock,
  FileText,
  GripVertical,
  ListOrdered,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  parseLegacyAgendaToItems,
  serializeAgendaItemsToText,
} from '../../../lib/actasLogic';
import type {
  ActaAgendaItem,
  ActaStructuredData,
  CouncilVote,
  PublicCouncilor,
} from '../../../types/cmj';

const STANDARD_CMJ_AGENDA: Array<Omit<ActaAgendaItem, 'id' | 'order'>> = [
  { topic: 'Llamado a lista y verificación de quórum', responsible: 'Secretaría General', durationMinutes: 10, status: 'aprobado' },
  { topic: 'Lectura y aprobación del orden del día', responsible: 'Presidencia', durationMinutes: 10, status: 'pendiente' },
  { topic: 'Lectura y aprobación del acta de sesión anterior', responsible: 'Secretaría General', durationMinutes: 15, status: 'pendiente' },
  { topic: 'Informes de comisiones permanentes y gestión territorial', responsible: 'Coordinadores de Comisión', durationMinutes: 30, status: 'pendiente' },
  { topic: 'Proposiciones, votaciones y varios', responsible: 'Plenaria CMJ', durationMinutes: 30, status: 'pendiente' },
  { topic: 'Cierre y programación de próxima sesión', responsible: 'Mesa Directiva', durationMinutes: 10, status: 'pendiente' },
];

const ITEM_STATUS_LABELS: Record<ActaAgendaItem['status'], { label: string; cls: string }> = {
  pendiente: {
    label: 'Pendiente',
    cls: 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300',
  },
  en_discusion: {
    label: 'En discusión',
    cls: 'border-sky-300 dark:border-sky-800 text-sky-800 dark:text-sky-300 bg-sky-50/70 dark:bg-sky-950/30',
  },
  aprobado: {
    label: 'Aprobado',
    cls: 'border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-300 bg-emerald-50/70 dark:bg-emerald-950/30',
  },
  aplazado: {
    label: 'Aplazado',
    cls: 'border-amber-300 dark:border-amber-800 text-amber-800 dark:text-amber-300 bg-amber-50/70 dark:bg-amber-950/30',
  },
};

export function ActaAgendaSection({
  locked,
  editAgenda,
  onAgendaChange,
  structuredData,
  onUpdateStructuredData,
  activeCouncilors,
  votes,
}: {
  locked: boolean;
  editAgenda: string;
  onAgendaChange: (text: string) => void;
  structuredData: ActaStructuredData;
  onUpdateStructuredData: (updater: (prev: ActaStructuredData) => ActaStructuredData) => void;
  activeCouncilors: PublicCouncilor[];
  votes: CouncilVote[];
}) {
  const [rawMode, setRawMode] = useState(false);
  const [dragIdx, setDragIdx] = useState<number | null>(null);

  const items = useMemo<ActaAgendaItem[]>(() => {
    if (structuredData.agendaItems && structuredData.agendaItems.length > 0) {
      return structuredData.agendaItems.slice().sort((a, b) => a.order - b.order);
    }
    return parseLegacyAgendaToItems(editAgenda);
  }, [structuredData.agendaItems, editAgenda]);

  const totalMinutes = useMemo(
    () => items.reduce((acc, it) => acc + Math.max(0, Number(it.durationMinutes || 0)), 0),
    [items]
  );

  const commitItems = (next: ActaAgendaItem[]) => {
    const normalized = next.map((it, idx) => ({ ...it, order: idx + 1 }));
    onUpdateStructuredData((prev) => ({
      ...prev,
      agendaItems: normalized,
    }));
    onAgendaChange(serializeAgendaItemsToText(normalized));
  };

  const handleAddPoint = () => {
    if (locked) return;
    const nextId = `ag_${Date.now()}_${items.length + 1}`;
    commitItems([
      ...items,
      {
        id: nextId,
        order: items.length + 1,
        topic: '',
        responsible: 'Mesa Directiva',
        durationMinutes: 15,
        status: 'pendiente',
      },
    ]);
  };

  const handleLoadTemplate = () => {
    if (locked) return;
    const templated = STANDARD_CMJ_AGENDA.map((t, idx) => ({
      id: `ag_tpl_${Date.now()}_${idx + 1}`,
      order: idx + 1,
      ...t,
    }));
    commitItems(templated);
  };

  const handleMove = (index: number, delta: -1 | 1) => {
    if (locked) return;
    const target = index + delta;
    if (target < 0 || target >= items.length) return;
    const copy = items.slice();
    const [removed] = copy.splice(index, 1);
    copy.splice(target, 0, removed);
    commitItems(copy);
  };

  const handleUpdateField = (
    id: string,
    patch: Partial<ActaAgendaItem>
  ) => {
    if (locked) return;
    commitItems(items.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  };

  const handleRemove = (id: string) => {
    if (locked) return;
    commitItems(items.filter((it) => it.id !== id));
  };

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-xs font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
            <ListOrdered className="h-4 w-4" />
            Sección 3 · Orden del Día
          </h4>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 font-mono-num">
            {items.length} punto(s) · Duración estimada total: {totalMinutes} min
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!locked && (
            <>
              <button
                type="button"
                onClick={handleLoadTemplate}
                className="min-h-[34px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-emerald-600 cursor-pointer"
              >
                Cargar plantilla estándar
              </button>
              <button
                type="button"
                onClick={handleAddPoint}
                className="min-h-[34px] inline-flex items-center gap-1 rounded-xl bg-emerald-700 px-3 py-1 text-xs font-bold text-white hover:bg-emerald-800 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" /> Agregar punto
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setRawMode((v) => !v)}
            className="min-h-[34px] inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
          >
            <FileText className="h-3 w-3" /> {rawMode ? 'Vista estructurada' : 'Texto libre'}
          </button>
        </div>
      </div>

      {/* Control de aprobación del orden del día */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-200 cursor-pointer">
          <input
            type="checkbox"
            disabled={locked}
            checked={Boolean(structuredData.agendaApproved)}
            onChange={(e) =>
              onUpdateStructuredData((prev) => ({
                ...prev,
                agendaApproved: e.target.checked,
              }))
            }
          />
          <span>Orden del día aprobado formalmente por la plenaria</span>
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="text"
            disabled={locked}
            value={structuredData.agendaVoteNote || ''}
            onChange={(e) =>
              onUpdateStructuredData((prev) => ({
                ...prev,
                agendaVoteNote: e.target.value,
              }))
            }
            placeholder="Resultado de aprobación (ej: Aprobado por unanimidad)"
            className="min-h-[34px] min-w-[240px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1 text-xs"
          />
          {votes.length > 0 && (
            <select
              disabled={locked}
              aria-label="Vincular votación de aprobación de agenda"
              value=""
              onChange={(e) => {
                const v = votes.find((x) => x.id === e.target.value);
                if (!v) return;
                onUpdateStructuredData((prev) => ({
                  ...prev,
                  agendaApproved: true,
                  agendaVoteNote: v.resultSummary || `Votación: ${v.title}`,
                }));
              }}
              className="min-h-[34px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs"
            >
              <option value="">Importar resultado de votación...</option>
              {votes.slice(0, 12).map((v) => (
                <option key={v.id} value={v.id}>
                  {v.title}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {rawMode ? (
        <textarea
          rows={6}
          disabled={locked}
          value={editAgenda}
          onChange={(e) => {
            onAgendaChange(e.target.value);
            onUpdateStructuredData((prev) => ({
              ...prev,
              agendaItems: parseLegacyAgendaToItems(e.target.value),
            }));
          }}
          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-xs leading-relaxed disabled:opacity-60"
        />
      ) : items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center text-xs text-slate-500 space-y-2">
          <p>No hay puntos en el orden del día todavía.</p>
          {!locked && (
            <button
              type="button"
              onClick={handleLoadTemplate}
              className="min-h-[36px] rounded-xl bg-emerald-700 text-white px-4 py-1.5 text-xs font-bold hover:bg-emerald-800 cursor-pointer"
            >
              Cargar plantilla estándar CMJ
            </button>
          )}
        </div>
      ) : (
        <div className="relative pl-4 space-y-2.5 before:content-[''] before:absolute before:left-[11px] before:top-4 before:bottom-4 before:w-0.5 before:bg-slate-200 dark:before:bg-slate-800">
          {items.map((item, idx) => {
            const stMeta = ITEM_STATUS_LABELS[item.status || 'pendiente'];
            return (
              <div
                key={item.id}
                draggable={!locked}
                onDragStart={() => setDragIdx(idx)}
                onDragOver={(e) => e.preventDefault()}
                onDrop={() => {
                  if (dragIdx === null || dragIdx === idx || locked) return;
                  const copy = items.slice();
                  const [moved] = copy.splice(dragIdx, 1);
                  copy.splice(idx, 0, moved);
                  setDragIdx(null);
                  commitItems(copy);
                }}
                className="relative flex flex-col lg:flex-row lg:items-center gap-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 p-3"
              >
                <span
                  className={`absolute -left-4 top-4 h-5 w-5 rounded-full flex items-center justify-center text-[10px] font-extrabold border ${
                    item.status === 'aprobado'
                      ? 'bg-emerald-700 text-white border-emerald-700'
                      : item.status === 'en_discusion'
                        ? 'bg-sky-600 text-white border-sky-600'
                        : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-700'
                  }`}
                >
                  {item.status === 'aprobado' ? (
                    <CheckCircle2 className="h-3 w-3" />
                  ) : (
                    idx + 1
                  )}
                </span>

                <div className="flex items-center gap-1.5 flex-1 min-w-0 pl-2 lg:pl-0">
                  {!locked && (
                    <GripVertical
                      className="h-4 w-4 text-slate-400 shrink-0 cursor-grab hidden sm:block"
                      aria-hidden="true"
                    />
                  )}
                  <input
                    type="text"
                    disabled={locked}
                    value={item.topic}
                    onChange={(e) => handleUpdateField(item.id, { topic: e.target.value })}
                    placeholder={`Punto ${idx + 1} del orden del día...`}
                    className="flex-1 min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs font-semibold"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-2 pl-2 lg:pl-0">
                  <input
                    type="text"
                    list="cmj-agenda-responsibles"
                    disabled={locked}
                    value={item.responsible}
                    onChange={(e) => handleUpdateField(item.id, { responsible: e.target.value })}
                    placeholder="Responsable"
                    className="w-36 min-h-[34px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs"
                  />
                  <div className="inline-flex items-center gap-1">
                    <Clock className="h-3 w-3 text-slate-400" />
                    <input
                      type="number"
                      min={1}
                      max={300}
                      disabled={locked}
                      value={item.durationMinutes}
                      onChange={(e) =>
                        handleUpdateField(item.id, {
                          durationMinutes: Math.max(1, Number(e.target.value) || 5),
                        })
                      }
                      aria-label="Duración en minutos"
                      className="w-14 min-h-[34px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs font-mono-num"
                    />
                    <span className="text-[10px] text-slate-500">min</span>
                  </div>
                  <select
                    disabled={locked}
                    value={item.status}
                    onChange={(e) =>
                      handleUpdateField(item.id, {
                        status: e.target.value as ActaAgendaItem['status'],
                      })
                    }
                    className={`min-h-[34px] rounded-lg border px-2 py-1 text-xs font-semibold ${stMeta.cls}`}
                  >
                    <option value="pendiente">Pendiente</option>
                    <option value="en_discusion">En discusión</option>
                    <option value="aprobado">Aprobado</option>
                    <option value="aplazado">Aplazado</option>
                  </select>

                  {!locked && (
                    <div className="flex items-center gap-0.5">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => handleMove(idx, -1)}
                        aria-label="Subir punto"
                        className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === items.length - 1}
                        onClick={() => handleMove(idx, 1)}
                        aria-label="Bajar punto"
                        className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200 dark:hover:bg-slate-800 disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRemove(item.id)}
                        aria-label="Eliminar punto"
                        className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
          <datalist id="cmj-agenda-responsibles">
            <option value="Mesa Directiva" />
            <option value="Presidencia" />
            <option value="Secretaría General" />
            <option value="Plenaria CMJ" />
            {activeCouncilors.map((c) => (
              <option key={c.uid} value={c.fullName} />
            ))}
          </datalist>
        </div>
      )}
    </div>
  );
}
