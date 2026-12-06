import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Bold,
  Clock,
  FileText,
  List,
  MessageSquarePlus,
  Mic,
  MicOff,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { serializeInterventionsToText } from '../../../lib/actasLogic';
import type {
  ActaAgendaItem,
  ActaIntervention,
  ActaStructuredData,
  PublicCouncilor,
} from '../../../types/cmj';

const INTERVENTION_TYPE_META: Record<
  ActaIntervention['type'],
  { label: string; dotCls: string; textCls: string }
> = {
  intervencion: {
    label: 'Intervención',
    dotCls: 'bg-emerald-600',
    textCls: 'text-emerald-700 dark:text-emerald-400',
  },
  mocion: {
    label: 'Moción',
    dotCls: 'bg-sky-600',
    textCls: 'text-sky-700 dark:text-sky-400',
  },
  replica: {
    label: 'Réplica',
    dotCls: 'bg-amber-600',
    textCls: 'text-amber-700 dark:text-amber-400',
  },
  decision: {
    label: 'Decisión',
    dotCls: 'bg-indigo-600',
    textCls: 'text-indigo-700 dark:text-indigo-400',
  },
  receso: {
    label: 'Receso',
    dotCls: 'bg-slate-500',
    textCls: 'text-slate-600 dark:text-slate-300',
  },
};

export function ActaDevelopmentSection({
  locked,
  editDevelopment,
  onDevelopmentChange,
  structuredData,
  onUpdateStructuredData,
  activeCouncilors,
  agendaItems,
  aiNotes,
  onAiNotesChange,
  generatingAi,
  onRunAiMode,
  editAiSections,
  onClearAiBadge,
}: {
  locked: boolean;
  editDevelopment: string;
  onDevelopmentChange: (text: string) => void;
  structuredData: ActaStructuredData;
  onUpdateStructuredData: (updater: (prev: ActaStructuredData) => ActaStructuredData) => void;
  activeCouncilors: PublicCouncilor[];
  agendaItems: ActaAgendaItem[];
  aiNotes: string;
  onAiNotesChange: (v: string) => void;
  generatingAi: string | null;
  onRunAiMode: (mode: 'redactar' | 'resumir' | 'corregir' | 'compromisos') => Promise<void>;
  editAiSections: string[];
  onClearAiBadge: () => void;
}) {
  const [rawMode, setRawMode] = useState(false);
  const [filterType, setFilterType] = useState<'todos' | ActaIntervention['type']>('todos');
  const [filterSpeaker, setFilterSpeaker] = useState('');
  const [dictatingId, setDictatingId] = useState<string | null>(null);
  const [dictationNotice, setDictationNotice] = useState('');
  const recognitionRef = useRef<{ stop: () => void } | null>(null);

  const interventions = structuredData.interventions || [];

  const filteredInterventions = useMemo(() => {
    const sq = filterSpeaker.trim().toLowerCase();
    return interventions.filter((item) => {
      if (filterType !== 'todos' && item.type !== filterType) return false;
      if (sq && !item.speakerName.toLowerCase().includes(sq)) return false;
      return true;
    });
  }, [interventions, filterType, filterSpeaker]);

  const commitInterventions = (next: ActaIntervention[]) => {
    onUpdateStructuredData((prev) => ({
      ...prev,
      interventions: next,
    }));
    if (next.length > 0) {
      onDevelopmentChange(serializeInterventionsToText(next));
    }
  };

  const nowTime = () =>
    new Date().toLocaleTimeString('es-CO', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });

  const handleAddIntervention = (presetType: ActaIntervention['type'] = 'intervencion') => {
    if (locked) return;
    const defaultSpeaker = activeCouncilors[0];
    const entry: ActaIntervention = {
      id: `int_${Date.now()}`,
      timestamp: nowTime(),
      speakerUid: defaultSpeaker?.uid || '',
      speakerName: defaultSpeaker?.fullName || 'Mesa Directiva',
      speakerRole: defaultSpeaker?.roleLabel || '',
      type: presetType,
      agendaLabel: agendaItems[0]?.topic || '',
      content: '',
    };
    commitInterventions([...interventions, entry]);
  };

  const handleUpdateIntervention = (id: string, patch: Partial<ActaIntervention>) => {
    if (locked) return;
    commitInterventions(interventions.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  };

  const handleRemoveIntervention = (id: string) => {
    if (locked) return;
    const next = interventions.filter((it) => it.id !== id);
    onUpdateStructuredData((prev) => ({ ...prev, interventions: next }));
    if (next.length > 0) {
      onDevelopmentChange(serializeInterventionsToText(next));
    }
  };

  const toggleVoiceDictation = (item: ActaIntervention) => {
    if (locked) return;
    if (dictatingId === item.id) {
      recognitionRef.current?.stop();
      setDictatingId(null);
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        continuous: boolean;
        onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        lang: string;
        interimResults: boolean;
        continuous: boolean;
        onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: () => void;
        onend: () => void;
        start: () => void;
        stop: () => void;
      };
    };

    const SpeechCtor = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SpeechCtor) {
      setDictationNotice('Tu navegador no soporta dictado por voz. Escribe o usa el asistente IA.');
      return;
    }
    setDictationNotice('');
    try {
      const rec = new SpeechCtor();
      rec.lang = 'es-CO';
      rec.interimResults = false;
      rec.continuous = true;
      rec.onresult = (event) => {
        const lastIdx = event.results.length - 1;
        const transcript = event.results[lastIdx]?.[0]?.transcript?.trim();
        if (transcript) {
          handleUpdateIntervention(item.id, {
            content: item.content ? `${item.content.trimEnd()} ${transcript}` : transcript,
          });
        }
      };
      rec.onerror = () => {
        setDictatingId(null);
        setDictationNotice('No fue posible iniciar el micrófono para dictado.');
      };
      rec.onend = () => {
        setDictatingId(null);
      };
      recognitionRef.current = rec;
      setDictatingId(item.id);
      rec.start();
    } catch {
      setDictatingId(null);
      setDictationNotice('No fue posible activar el dictado por voz en este equipo.');
    }
  };

  return (
    <div className="cmj-section-card space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h4 className="cmj-section-title">
            Sección 4 · Desarrollo Cronológico de la Sesión
          </h4>
          <p className="cmj-section-subtitle">
            Registra intervenciones con hora exacta, orador, tipo de moción y punto del orden del día.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!locked && (
            <button
              type="button"
              onClick={() => handleAddIntervention('intervencion')}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-800 cursor-pointer"
            >
              <MessageSquarePlus className="h-3.5 w-3.5" /> Agregar intervención
            </button>
          )}
          <button
            type="button"
            onClick={() => setRawMode((v) => !v)}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
          >
            <FileText className="h-3.5 w-3.5" /> {rawMode ? 'Línea temporal' : 'Editor de texto completo'}
          </button>
        </div>
      </div>

      {/* Asistente IA integrado */}
      {editAiSections.length > 0 && (
        <div className="rounded-xl border border-purple-200 dark:border-purple-900/60 bg-purple-50/70 dark:bg-purple-950/20 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-purple-900 dark:text-purple-200">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-purple-700 dark:text-purple-300 shrink-0" />
            <span>
              <strong>Borrador asistido por IA:</strong> revisa nombres, cifras y votos antes de aprobar.
            </span>
          </div>
          {!locked && (
            <button
              type="button"
              onClick={onClearAiBadge}
              className="text-xs font-bold underline cursor-pointer"
            >
              Marcar verificado
            </button>
          )}
        </div>
      )}

      {!locked && (
        <div className="rounded-xl border border-purple-200 dark:border-purple-900/50 bg-purple-50/40 dark:bg-purple-950/20 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Bot className="h-4 w-4 text-purple-700 dark:text-purple-300" />
              Asistente Técnico de Redacción CMJ (IA)
            </span>
            <span className="text-[11px] text-slate-500">Borrador editable bajo control del secretario</span>
          </div>
          <div>
            <label className="cmj-label">Apuntes rápidos de secretaría</label>
            <textarea
              rows={3}
              value={aiNotes}
              onChange={(e) => onAiNotesChange(e.target.value)}
              placeholder="Apuntes rápidos de secretaría para que la IA redacte o resuma la sesión..."
              className="cmj-textarea min-h-[100px] border-purple-200 dark:border-purple-800 bg-white dark:bg-slate-950"
            />
          </div>
          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: 'redactar', label: 'Redactar borrador completo' },
                { id: 'resumir', label: 'Resumir sesión' },
                { id: 'corregir', label: 'Corregir ortografía y estilo' },
                { id: 'compromisos', label: 'Extraer compromisos' },
              ] as const
            ).map((btn) => (
              <button
                key={btn.id}
                type="button"
                disabled={Boolean(generatingAi)}
                onClick={() => onRunAiMode(btn.id)}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-purple-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-purple-800 disabled:opacity-60 cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {generatingAi === btn.id ? 'Procesando...' : btn.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {dictationNotice && (
        <p className="text-xs text-amber-700 dark:text-amber-300">{dictationNotice}</p>
      )}

      {/* Filtros de línea de tiempo */}
      {!rawMode && interventions.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="cmj-label">Filtrar por orador</label>
            <input
              type="text"
              value={filterSpeaker}
              onChange={(e) => setFilterSpeaker(e.target.value)}
              placeholder="Nombre del orador..."
              className="cmj-input"
            />
          </div>
          <div>
            <label className="cmj-label">Filtrar por tipo de registro</label>
            <select
              aria-label="Filtrar por tipo de intervención"
              value={filterType}
              onChange={(e) => setFilterType(e.target.value as typeof filterType)}
              className="cmj-input"
            >
              <option value="todos">Todos los tipos ({interventions.length})</option>
              {Object.entries(INTERVENTION_TYPE_META).map(([k, meta]) => (
                <option key={k} value={k}>
                  {meta.label}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {rawMode ? (
        <div>
          <label className="cmj-label">Desarrollo cronológico completo</label>
          <textarea
            rows={9}
            disabled={locked}
            value={editDevelopment}
            onChange={(e) => onDevelopmentChange(e.target.value)}
            placeholder="Redacta aquí el desarrollo cronológico de la sesión..."
            className="cmj-textarea min-h-[220px]"
          />
        </div>
      ) : (
        <div className="space-y-4">
          {filteredInterventions.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center space-y-3">
              <p className="text-xs text-slate-500">
                {editDevelopment.trim()
                  ? 'Este acta tiene desarrollo en texto narrativo. Puedes editarlo en "Editor de texto completo" o agregar intervenciones cronológicas aquí.'
                  : 'Aún no hay intervenciones registradas en la línea de tiempo.'}
              </p>
              {editDevelopment.trim() && (
                <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap text-left bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-200 dark:border-slate-800 max-h-44 overflow-y-auto leading-relaxed">
                  {editDevelopment}
                </p>
              )}
              {!locked && (
                <button
                  type="button"
                  onClick={() => handleAddIntervention('intervencion')}
                  className="cmj-btn-primary"
                >
                  <MessageSquarePlus className="h-4 w-4" /> Registrar primera intervención
                </button>
              )}
            </div>
          ) : (
            <div className="relative pl-6 space-y-4 before:content-[''] before:absolute before:left-[9px] before:top-4 before:bottom-4 before:w-0.5 before:bg-slate-200 dark:before:bg-slate-800">
              {filteredInterventions.map((item) => {
                const tMeta = INTERVENTION_TYPE_META[item.type] || INTERVENTION_TYPE_META.intervencion;
                const isDictating = dictatingId === item.id;
                return (
                  <div
                    key={item.id}
                    className="relative rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 p-4 space-y-4"
                  >
                    <span
                      className={`absolute -left-6 top-5 h-3 w-3 rounded-full ring-4 ring-white dark:ring-slate-900 ${tMeta.dotCls}`}
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
                      <div>
                        <label className="cmj-label">Hora</label>
                        <div className="relative">
                          <Clock className="h-4 w-4 text-slate-400 pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2" />
                          <input
                            type="time"
                            disabled={locked}
                            value={item.timestamp}
                            onChange={(e) =>
                              handleUpdateIntervention(item.id, { timestamp: e.target.value })
                            }
                            className="cmj-input cmj-input-with-icon font-mono-num"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="cmj-label">Tipo de registro</label>
                        <select
                          disabled={locked}
                          aria-label="Tipo de registro"
                          value={item.type}
                          onChange={(e) =>
                            handleUpdateIntervention(item.id, {
                              type: e.target.value as ActaIntervention['type'],
                            })
                          }
                          className={`cmj-input font-bold ${tMeta.textCls}`}
                        >
                          {Object.entries(INTERVENTION_TYPE_META).map(([k, meta]) => (
                            <option key={k} value={k}>
                              {meta.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="cmj-label">Orador</label>
                        <select
                          disabled={locked}
                          aria-label="Orador"
                          value={item.speakerUid || '__custom__'}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (val === '__custom__') {
                              handleUpdateIntervention(item.id, {
                                speakerUid: '',
                                speakerRole: 'Invitado / Otro',
                              });
                            } else {
                              const c = activeCouncilors.find((x) => x.uid === val);
                              if (c) {
                                handleUpdateIntervention(item.id, {
                                  speakerUid: c.uid,
                                  speakerName: c.fullName,
                                  speakerRole: c.roleLabel,
                                });
                              }
                            }
                          }}
                          className="cmj-input font-semibold"
                        >
                          {activeCouncilors.map((c) => (
                            <option key={c.uid} value={c.uid}>
                              {c.fullName} ({c.roleLabel})
                            </option>
                          ))}
                          <option value="__custom__">Otro orador / Invitado...</option>
                        </select>
                      </div>

                      <div>
                        <label className="cmj-label">Punto del orden del día</label>
                        <div className="flex items-center gap-2">
                          <select
                            disabled={locked}
                            aria-label="Punto del orden del día"
                            value={item.agendaLabel || ''}
                            onChange={(e) =>
                              handleUpdateIntervention(item.id, { agendaLabel: e.target.value })
                            }
                            className="cmj-input flex-1"
                          >
                            <option value="">Punto general</option>
                            {agendaItems.map((ag, idx) => (
                              <option key={ag.id} value={ag.topic}>
                                {idx + 1}. {ag.topic.slice(0, 48)}
                              </option>
                            ))}
                          </select>
                          {!locked && (
                            <button
                              type="button"
                              onClick={() => handleRemoveIntervention(item.id)}
                              aria-label="Eliminar intervención"
                              className="h-11 w-11 inline-flex items-center justify-center rounded-xl border border-rose-200 dark:border-rose-900 bg-white dark:bg-slate-900 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer shrink-0"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    {!item.speakerUid && (
                      <div>
                        <label className="cmj-label">Nombre del orador o invitado</label>
                        <input
                          type="text"
                          disabled={locked}
                          value={item.speakerName}
                          onChange={(e) =>
                            handleUpdateIntervention(item.id, { speakerName: e.target.value })
                          }
                          placeholder="Nombre completo del orador o invitado..."
                          className="cmj-input"
                        />
                      </div>
                    )}

                    {!locked && (
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateIntervention(item.id, {
                              content: `${item.content} **texto destacado**`.trim(),
                            })
                          }
                          className="min-h-[34px] inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs font-semibold cursor-pointer"
                        >
                          <Bold className="h-3.5 w-3.5" /> Negrita
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            handleUpdateIntervention(item.id, {
                              content: item.content
                                ? `${item.content.trimEnd()}\n- Punto clave: `
                                : '- Punto clave: ',
                            })
                          }
                          className="min-h-[34px] inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs font-semibold cursor-pointer"
                        >
                          <List className="h-3.5 w-3.5" /> Lista
                        </button>
                        <select
                          aria-label="Mencionar consejero"
                          value=""
                          onChange={(e) => {
                            if (!e.target.value) return;
                            handleUpdateIntervention(item.id, {
                              content: `${item.content} @${e.target.value}`.trim(),
                            });
                          }}
                          className="min-h-[34px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs"
                        >
                          <option value="">@ Mencionar consejero...</option>
                          {activeCouncilors.map((c) => (
                            <option key={c.uid} value={c.fullName}>
                              @{c.fullName}
                            </option>
                          ))}
                        </select>
                        <button
                          type="button"
                          onClick={() => toggleVoiceDictation(item)}
                          className={`min-h-[34px] inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                            isDictating
                              ? 'border-rose-500 bg-rose-600 text-white'
                              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          {isDictating ? (
                            <>
                              <MicOff className="h-3.5 w-3.5" /> Detener voz
                            </>
                          ) : (
                            <>
                              <Mic className="h-3.5 w-3.5" /> Dictar por voz
                            </>
                          )}
                        </button>
                      </div>
                    )}

                    <div>
                      <label className="cmj-label">Contenido de la intervención</label>
                      <textarea
                        rows={4}
                        disabled={locked}
                        value={item.content}
                        onChange={(e) =>
                          handleUpdateIntervention(item.id, { content: e.target.value })
                        }
                        placeholder="Resumen claro y fiel de la intervención, moción o decisión..."
                        className="cmj-textarea"
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
