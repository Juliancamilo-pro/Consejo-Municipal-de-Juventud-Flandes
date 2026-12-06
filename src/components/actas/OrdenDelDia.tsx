import React, { useId, useMemo, useState } from 'react';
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
  getAgendaStatusLabel,
  parseLegacyAgendaToItems,
  resolveAgendaItemsForDisplay,
  serializeAgendaItemsToText,
} from '../../lib/actasLogic';
import type {
  ActaAgendaItem,
  ActaStructuredData,
  CouncilVote,
  PublicCouncilor,
} from '../../types/cmj';

const STANDARD_CMJ_AGENDA: Array<Omit<ActaAgendaItem, 'id' | 'order'>> = [
  {
    topic: 'Llamado a lista y verificación de quórum',
    responsible: 'Secretaría General',
    durationMinutes: 10,
    status: 'aprobado',
  },
  {
    topic: 'Lectura y aprobación del orden del día',
    responsible: 'Presidencia',
    durationMinutes: 10,
    status: 'pendiente',
  },
  {
    topic: 'Lectura y aprobación del acta de sesión anterior',
    responsible: 'Secretaría General',
    durationMinutes: 15,
    status: 'pendiente',
  },
  {
    topic: 'Informes de comisiones permanentes y gestión territorial',
    responsible: 'Coordinadores de Comisión',
    durationMinutes: 30,
    status: 'pendiente',
  },
  {
    topic: 'Proposiciones, votaciones y varios',
    responsible: 'Plenaria CMJ',
    durationMinutes: 30,
    status: 'pendiente',
  },
  {
    topic: 'Cierre y programación de próxima sesión',
    responsible: 'Mesa Directiva',
    durationMinutes: 10,
    status: 'pendiente',
  },
];

function getStatusSelectClass(status?: ActaAgendaItem['status']): string {
  switch (status) {
    case 'aprobado':
      return 'cmj-agenda-status-aprobado';
    case 'en_discusion':
      return 'cmj-agenda-status-en_discusion';
    case 'aplazado':
      return 'cmj-agenda-status-aplazado';
    case 'pendiente':
    default:
      return 'cmj-agenda-status-pendiente';
  }
}

function getStatusBadgeClass(status?: ActaAgendaItem['status'], forceLightPaper?: boolean): string {
  if (forceLightPaper) {
    switch (status) {
      case 'aprobado':
        return 'bg-emerald-50 text-emerald-800 border-emerald-300';
      case 'en_discusion':
        return 'bg-sky-50 text-sky-800 border-sky-300';
      case 'aplazado':
        return 'bg-rose-50 text-rose-800 border-rose-300';
      case 'pendiente':
      default:
        return 'bg-amber-50 text-amber-800 border-amber-300';
    }
  }
  switch (status) {
    case 'aprobado':
      return 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-500/30';
    case 'en_discusion':
      return 'bg-sky-500/15 text-sky-800 dark:text-sky-300 border-sky-500/30';
    case 'aplazado':
      return 'bg-rose-500/15 text-rose-800 dark:text-rose-300 border-rose-500/30';
    case 'pendiente':
    default:
      return 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30';
  }
}

export interface AgendaItemCardProps {
  item: ActaAgendaItem;
  index: number;
  totalItems: number;
  locked?: boolean;
  isDragging?: boolean;
  responsiblesListId: string;
  onUpdate: (patch: Partial<ActaAgendaItem>) => void;
  onMove: (delta: -1 | 1) => void;
  onRemove: () => void;
  onDragStart: () => void;
  onDragEnd: () => void;
  onDropOnCard: () => void;
}

export function AgendaItemCard({
  item,
  index,
  totalItems,
  locked = false,
  isDragging = false,
  responsiblesListId,
  onUpdate,
  onMove,
  onRemove,
  onDragStart,
  onDragEnd,
  onDropOnCard,
}: AgendaItemCardProps) {
  const uid = useId();
  const topicId = `${uid}-topic`;
  const respId = `${uid}-resp`;
  const durId = `${uid}-dur`;
  const statusId = `${uid}-status`;

  const isApproved = item.status === 'aprobado';
  const isInDiscussion = item.status === 'en_discusion';

  return (
    <div
      className="cmj-agenda-timeline-item"
      draggable={!locked}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onDragOver={(e) => {
        if (!locked) e.preventDefault();
      }}
      onDrop={(e) => {
        e.preventDefault();
        if (!locked) onDropOnCard();
      }}
    >
      {/* Nodo lateral de línea de tiempo */}
      <div className="cmj-agenda-timeline-rail" aria-hidden="true">
        <span
          className={`h-7 w-7 rounded-full flex items-center justify-center text-xs font-extrabold border transition-colors ${
            isApproved
              ? 'bg-emerald-600 text-white border-emerald-600'
              : isInDiscussion
                ? 'bg-sky-600 text-white border-sky-600'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-300 dark:border-slate-600'
          }`}
        >
          {isApproved ? <CheckCircle2 className="h-4 w-4" /> : index + 1}
        </span>
        <span className="cmj-agenda-timeline-line" />
      </div>

      {/* Tarjeta de 2 niveles */}
      <article
        className={`cmj-agenda-card ${isApproved ? 'cmj-agenda-card-approved' : ''} ${
          isDragging ? 'cmj-agenda-card-dragging' : ''
        }`}
      >
        {/* Nivel 1: Grip + badge + título autoajustable + acciones */}
        <div className="cmj-agenda-header">
          <div className="cmj-agenda-grip-area">
            {!locked && (
              <span
                className="inline-flex items-center justify-center h-8 w-6 rounded text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-grab active:cursor-grabbing"
                title="Arrastrar para reordenar"
                aria-hidden="true"
              >
                <GripVertical className="h-4 w-4" />
              </span>
            )}
            <span
              className={`inline-flex items-center justify-center h-7 min-w-[1.75rem] px-2 rounded-lg text-xs font-extrabold font-mono-num border ${
                isApproved
                  ? 'bg-emerald-500/12 text-emerald-800 dark:text-emerald-300 border-emerald-500/30'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-slate-200 dark:border-slate-700'
              }`}
            >
              {index + 1}
            </span>
          </div>

          <div
            className="cmj-agenda-title-wrap"
            data-replicated-value={item.topic || ' '}
          >
            <label htmlFor={topicId} className="sr-only">
              Título del punto {index + 1} del orden del día
            </label>
            <textarea
              id={topicId}
              rows={1}
              disabled={locked}
              value={item.topic}
              onChange={(e) => onUpdate({ topic: e.target.value })}
              placeholder={`Escribe el punto ${index + 1} del orden del día...`}
              className="cmj-agenda-title-input"
            />
          </div>

          {!locked && (
            <div className="cmj-agenda-actions-area">
              <button
                type="button"
                disabled={index === 0}
                onClick={() => onMove(-1)}
                aria-label="Subir punto"
                title="Subir punto"
                className="cmj-agenda-action-btn"
              >
                <ArrowUp className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                disabled={index === totalItems - 1}
                onClick={() => onMove(1)}
                aria-label="Bajar punto"
                title="Bajar punto"
                className="cmj-agenda-action-btn"
              >
                <ArrowDown className="h-4 w-4" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={onRemove}
                aria-label="Eliminar punto"
                title="Eliminar punto"
                className="cmj-agenda-action-btn cmj-agenda-action-btn-danger"
              >
                <Trash2 className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>

        {/* Nivel 2: Responsable | Duración | Estado */}
        <div className="cmj-agenda-details-grid">
          <div className="cmj-agenda-field-responsible min-w-0">
            <label htmlFor={respId} className="cmj-label">
              Responsable
            </label>
            <input
              id={respId}
              type="text"
              list={responsiblesListId}
              disabled={locked}
              value={item.responsible}
              onChange={(e) => onUpdate({ responsible: e.target.value })}
              placeholder="Ej: Secretaría General"
              className="cmj-input"
            />
          </div>

          <div className="min-w-0">
            <label
              htmlFor={durId}
              className="cmj-label inline-flex items-center gap-1.5"
            >
              <Clock className="h-3.5 w-3.5 text-slate-400 shrink-0" aria-hidden="true" />
              <span>Duración</span>
            </label>
            <div className="relative">
              <input
                id={durId}
                type="number"
                min={1}
                max={300}
                disabled={locked}
                value={item.durationMinutes}
                onChange={(e) =>
                  onUpdate({
                    durationMinutes: Math.max(1, Number(e.target.value) || 5),
                  })
                }
                className="cmj-input pr-12 font-mono-num tabular-nums"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-500 dark:text-slate-400"
              >
                min
              </span>
            </div>
          </div>

          <div className="min-w-0">
            <label htmlFor={statusId} className="cmj-label">
              Estado
            </label>
            <select
              id={statusId}
              disabled={locked}
              value={item.status}
              onChange={(e) =>
                onUpdate({
                  status: e.target.value as ActaAgendaItem['status'],
                })
              }
              className={`cmj-agenda-status-select ${getStatusSelectClass(item.status)}`}
            >
              <option value="pendiente">Pendiente</option>
              <option value="en_discusion">En discusión</option>
              <option value="aprobado">Aprobado</option>
              <option value="aplazado">Aplazado</option>
            </select>
          </div>
        </div>
      </article>
    </div>
  );
}

export interface OrdenDelDiaEditorProps {
  locked: boolean;
  editAgenda: string;
  onAgendaChange: (text: string) => void;
  structuredData: ActaStructuredData;
  onUpdateStructuredData: (updater: (prev: ActaStructuredData) => ActaStructuredData) => void;
  activeCouncilors: PublicCouncilor[];
  votes: CouncilVote[];
}

export function OrdenDelDiaEditor({
  locked,
  editAgenda,
  onAgendaChange,
  structuredData,
  onUpdateStructuredData,
  activeCouncilors,
  votes,
}: OrdenDelDiaEditorProps) {
  const [rawMode, setRawMode] = useState(false);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const baseId = useId();
  const responsiblesListId = `${baseId}-responsibles`;
  const approvalCheckboxId = `${baseId}-approved`;
  const voteNoteId = `${baseId}-vote-note`;
  const importVoteId = `${baseId}-import-vote`;
  const rawTextareaId = `${baseId}-raw-agenda`;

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

  const handleUpdateField = (id: string, patch: Partial<ActaAgendaItem>) => {
    if (locked) return;
    commitItems(items.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  };

  const handleRemove = (id: string) => {
    if (locked) return;
    commitItems(items.filter((it) => it.id !== id));
  };

  return (
    <section
      className="cmj-section-card cmj-agenda-container space-y-6"
      aria-label="Sección 3 · Orden del Día"
    >
      {/* Encabezado limpio + chips resumen */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2 min-w-0">
          <h4 className="cmj-section-title flex items-center gap-2">
            <ListOrdered className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Sección 3 · Orden del Día</span>
          </h4>
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:text-slate-200 font-mono-num tabular-nums">
              {items.length} {items.length === 1 ? 'punto' : 'puntos'}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:text-slate-200 font-mono-num tabular-nums">
              <Clock className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" aria-hidden="true" />
              Duración total: {totalMinutes} min
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!locked && (
            <button
              type="button"
              onClick={handleLoadTemplate}
              className="cmj-btn-secondary"
            >
              Cargar plantilla estándar
            </button>
          )}
          {!locked && items.length >= 5 && !rawMode && (
            <button
              type="button"
              onClick={handleAddPoint}
              className="cmj-btn-primary"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Agregar punto
            </button>
          )}
          <button
            type="button"
            onClick={() => setRawMode((v) => !v)}
            className="cmj-btn-secondary"
          >
            <FileText className="h-4 w-4" aria-hidden="true" />
            {rawMode ? 'Vista estructurada' : 'Texto libre'}
          </button>
        </div>
      </div>

      {/* Tarjeta resumen superior: aprobación plenaria + constancia en una sola fila en desktop */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-4 sm:p-5 space-y-4">
        <div className="cmj-agenda-summary-row">
          <div className="min-w-0">
            <span className="cmj-label">Aprobación plenaria</span>
            <label
              htmlFor={approvalCheckboxId}
              className={`min-h-[44px] w-full inline-flex items-center gap-2.5 rounded-lg border px-3.5 py-2 text-xs font-bold transition-colors ${
                structuredData.agendaApproved
                  ? 'border-emerald-500/45 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-800 dark:text-slate-200'
              } ${locked ? 'opacity-65 cursor-not-allowed' : 'cursor-pointer'}`}
            >
              <input
                id={approvalCheckboxId}
                type="checkbox"
                disabled={locked}
                checked={Boolean(structuredData.agendaApproved)}
                onChange={(e) =>
                  onUpdateStructuredData((prev) => ({
                    ...prev,
                    agendaApproved: e.target.checked,
                  }))
                }
                className="h-4 w-4 shrink-0 accent-emerald-700 rounded"
              />
              <span>Orden del día aprobado formalmente por la plenaria</span>
            </label>
          </div>

          <div className="min-w-0">
            <label htmlFor={voteNoteId} className="cmj-label">
              Resultado o constancia de aprobación
            </label>
            <input
              id={voteNoteId}
              type="text"
              disabled={locked}
              value={structuredData.agendaVoteNote || ''}
              onChange={(e) =>
                onUpdateStructuredData((prev) => ({
                  ...prev,
                  agendaVoteNote: e.target.value,
                }))
              }
              placeholder="Ej: Aprobado por unanimidad"
              className="cmj-input"
            />
          </div>
        </div>

        {votes.length > 0 && (
          <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800">
            <label htmlFor={importVoteId} className="cmj-label">
              Importar votación existente
            </label>
            <select
              id={importVoteId}
              disabled={locked}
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
              className="cmj-input"
            >
              <option value="">Seleccionar votación...</option>
              {votes.slice(0, 12).map((v) => (
                <option key={v.id} value={v.id}>
                  {v.title}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Cuerpo principal: modo texto libre o tarjetas por punto */}
      {rawMode ? (
        <div>
          <label htmlFor={rawTextareaId} className="cmj-label">
            Orden del día en texto libre
          </label>
          <textarea
            id={rawTextareaId}
            rows={7}
            disabled={locked}
            value={editAgenda}
            onChange={(e) => {
              onAgendaChange(e.target.value);
              onUpdateStructuredData((prev) => ({
                ...prev,
                agendaItems: parseLegacyAgendaToItems(e.target.value),
              }));
            }}
            placeholder="1. Llamado a lista y verificación de quórum..."
            className="cmj-textarea"
          />
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center space-y-4">
          <p className="text-sm text-slate-600 dark:text-slate-300">
            No hay puntos en el orden del día todavía.
          </p>
          {!locked && (
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={handleLoadTemplate}
                className="cmj-btn-primary"
              >
                Cargar plantilla estándar CMJ
              </button>
              <button
                type="button"
                onClick={handleAddPoint}
                className="cmj-btn-secondary"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                Agregar punto
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="cmj-agenda-timeline-list">
            {items.map((item, idx) => (
              <AgendaItemCard
                key={item.id}
                item={item}
                index={idx}
                totalItems={items.length}
                locked={locked}
                isDragging={dragIdx === idx}
                responsiblesListId={responsiblesListId}
                onUpdate={(patch) => handleUpdateField(item.id, patch)}
                onMove={(delta) => handleMove(idx, delta)}
                onRemove={() => handleRemove(item.id)}
                onDragStart={() => setDragIdx(idx)}
                onDragEnd={() => setDragIdx(null)}
                onDropOnCard={() => {
                  if (dragIdx === null || dragIdx === idx || locked) {
                    setDragIdx(null);
                    return;
                  }
                  const copy = items.slice();
                  const [moved] = copy.splice(dragIdx, 1);
                  copy.splice(idx, 0, moved);
                  setDragIdx(null);
                  commitItems(copy);
                }}
              />
            ))}
          </div>

          {!locked && (
            <button
              type="button"
              onClick={handleAddPoint}
              className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-900/30 px-4 py-3 text-sm font-bold text-emerald-800 dark:text-emerald-300 hover:border-emerald-600 hover:bg-emerald-50/60 dark:hover:bg-emerald-950/30 transition-colors cursor-pointer"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Agregar punto
            </button>
          )}

          <datalist id={responsiblesListId}>
            <option value="Mesa Directiva" />
            <option value="Presidencia" />
            <option value="Secretaría General" />
            <option value="Coordinadores de Comisión" />
            <option value="Plenaria CMJ" />
            {activeCouncilors.map((c) => (
              <option key={c.uid} value={c.fullName} />
            ))}
          </datalist>
        </div>
      )}
    </section>
  );
}

export interface AgendaItemReadonlyProps {
  agendaItems?: ActaAgendaItem[];
  agendaText?: string;
  agendaApproved?: boolean;
  agendaVoteNote?: string;
  compact?: boolean;
  forceLightPaper?: boolean;
}

export function AgendaItemReadonly({
  agendaItems,
  agendaText,
  agendaApproved,
  agendaVoteNote,
  compact = false,
  forceLightPaper = false,
}: AgendaItemReadonlyProps) {
  const items = useMemo(
    () => resolveAgendaItemsForDisplay(agendaItems, agendaText),
    [agendaItems, agendaText]
  );

  const totalMinutes = useMemo(
    () => items.reduce((acc, it) => acc + Math.max(0, Number(it.durationMinutes || 0)), 0),
    [items]
  );

  const hasDurations = useMemo(
    () => items.some((it) => (it.durationMinutes || 0) > 0),
    [items]
  );

  if (items.length === 0) {
    return (
      <p
        className={`text-sm italic ${
          forceLightPaper ? 'text-slate-600' : 'text-slate-500 dark:text-slate-400'
        }`}
      >
        Sin orden del día registrado.
      </p>
    );
  }

  return (
    <div className="space-y-3 min-w-0">
      {(agendaApproved || agendaVoteNote) && (
        <div
          className={`rounded-lg border px-3.5 py-2 text-xs font-medium flex flex-wrap items-center gap-2 ${
            forceLightPaper
              ? 'border-emerald-200 bg-emerald-50/70 text-emerald-950'
              : 'border-emerald-500/25 bg-emerald-500/10 text-emerald-900 dark:text-emerald-200'
          }`}
        >
          <span className="font-bold">Aprobación del orden del día:</span>
          <span>
            {agendaVoteNote
              ? agendaVoteNote
              : agendaApproved
                ? 'Aprobado formalmente por la plenaria.'
                : ''}
          </span>
        </div>
      )}

      {/* Tarjetas apiladas en móvil (<640px), ocultas en impresión */}
      <div className="space-y-2.5 sm:hidden print:hidden">
        {items.map((item, idx) => (
          <div
            key={item.id || idx}
            className={`rounded-xl border p-3.5 space-y-2 ${
              forceLightPaper
                ? 'border-slate-300 bg-white text-slate-900'
                : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/60 text-slate-900 dark:text-slate-100'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2 min-w-0">
                <span
                  className={`shrink-0 inline-flex items-center justify-center h-6 min-w-[1.5rem] px-1.5 rounded-md text-xs font-extrabold font-mono-num ${
                    forceLightPaper
                      ? 'bg-slate-100 text-slate-800 border border-slate-300'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {idx + 1}
                </span>
                <p className="text-sm font-bold leading-snug break-words">
                  {item.topic}
                </p>
              </div>
              <span
                className={`shrink-0 inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-bold ${getStatusBadgeClass(
                  item.status,
                  forceLightPaper
                )}`}
              >
                {getAgendaStatusLabel(item.status)}
              </span>
            </div>

            <div
              className={`flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs pt-1 border-t ${
                forceLightPaper
                  ? 'border-slate-200 text-slate-700'
                  : 'border-slate-200/70 dark:border-slate-800 text-slate-600 dark:text-slate-300'
              }`}
            >
              <span>
                <strong className="font-semibold">Responsable:</strong>{' '}
                {item.responsible || 'Por definir'}
              </span>
              <span className="font-mono-num tabular-nums font-semibold">
                {item.durationMinutes > 0 ? `${item.durationMinutes} min` : '—'}
              </span>
            </div>
          </div>
        ))}

        <div
          className={`flex items-center justify-between rounded-lg border px-3.5 py-2 text-xs font-bold ${
            forceLightPaper
              ? 'border-slate-300 bg-slate-50 text-slate-900'
              : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/60 text-slate-800 dark:text-slate-100'
          }`}
        >
          <span>
            {items.length} {items.length === 1 ? 'punto' : 'puntos'}
          </span>
          <span className="font-mono-num tabular-nums">
            Duración total: {hasDurations ? `${totalMinutes} min` : 'Por definir'}
          </span>
        </div>
      </div>

      {/* Tabla formal para tablet, desktop e impresión/PDF */}
      <table
        className={`hidden sm:table print:table cmj-agenda-readonly-table ${
          compact ? 'text-xs' : 'text-[13px]'
        }`}
        data-paper={forceLightPaper ? 'light' : undefined}
      >
        <thead>
          <tr>
            <th className="w-12 text-center">N.°</th>
            <th>Punto</th>
            <th className="w-[24%]">Responsable</th>
            <th className="w-24 text-center">Duración</th>
            <th className="w-32 text-center">Estado</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item, idx) => (
            <tr key={item.id || idx}>
              <td className="text-center font-mono-num tabular-nums font-bold">
                {idx + 1}
              </td>
              <td className="font-semibold whitespace-pre-wrap">{item.topic}</td>
              <td>{item.responsible || 'Por definir'}</td>
              <td className="text-center font-mono-num tabular-nums whitespace-nowrap">
                {item.durationMinutes > 0 ? `${item.durationMinutes} min` : '—'}
              </td>
              <td className="text-center whitespace-nowrap">
                <span
                  className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-bold ${getStatusBadgeClass(
                    item.status,
                    forceLightPaper
                  )}`}
                >
                  {getAgendaStatusLabel(item.status)}
                </span>
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr
            className={
              forceLightPaper
                ? 'bg-slate-50 font-bold text-slate-900'
                : 'bg-slate-50/80 dark:bg-slate-800/50 font-bold'
            }
          >
            <td colSpan={3} className="text-right">
              Duración total ({items.length} {items.length === 1 ? 'punto' : 'puntos'}):
            </td>
            <td className="text-center font-mono-num tabular-nums whitespace-nowrap">
              {hasDurations ? `${totalMinutes} min` : 'Por definir'}
            </td>
            <td aria-hidden="true" />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
