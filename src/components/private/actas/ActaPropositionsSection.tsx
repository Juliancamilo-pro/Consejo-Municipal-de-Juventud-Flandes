import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  FileText,
  Plus,
  Scale,
  Trash2,
  Users,
  Vote as VoteIcon,
} from 'lucide-react';
import { ApiRequestError, apiRequest } from '../../../lib/apiClient';
import {
  computeMajorityOutcome,
  serializePropositionsToText,
} from '../../../lib/actasLogic';
import type {
  ActaPropositionItem,
  ActaStructuredData,
  CouncilVote,
  MajorityType,
  PublicCouncilor,
} from '../../../types/cmj';
import { useToast } from '../../ToastProvider';

const PROP_STATUS_META: Record<
  ActaPropositionItem['status'],
  { label: string; badgeCls: string }
> = {
  aprobada: {
    label: 'Aprobada',
    badgeCls: 'border-emerald-300 dark:border-emerald-800 bg-emerald-50/80 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300',
  },
  negada: {
    label: 'Negada',
    badgeCls: 'border-rose-300 dark:border-rose-800 bg-rose-50/80 dark:bg-rose-950/40 text-rose-800 dark:text-rose-300',
  },
  aplazada: {
    label: 'Aplazada',
    badgeCls: 'border-amber-300 dark:border-amber-800 bg-amber-50/80 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300',
  },
  retirada: {
    label: 'Retirada',
    badgeCls: 'border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300',
  },
};

export function ActaPropositionsSection({
  locked,
  editPropositions,
  onPropositionsChange,
  editLinkedVoteIds,
  onToggleVoteId,
  votes,
  activeCouncilors,
  editCommissionId,
  editSessionId,
  editQuorumRequired,
  canCreateVote,
  structuredData,
  onUpdateStructuredData,
}: {
  locked: boolean;
  editPropositions: string;
  onPropositionsChange: (text: string) => void;
  editLinkedVoteIds: string[];
  onToggleVoteId: (vid: string) => void;
  votes: CouncilVote[];
  activeCouncilors: PublicCouncilor[];
  editCommissionId: string;
  editSessionId: string;
  editQuorumRequired: number;
  canCreateVote: boolean;
  structuredData: ActaStructuredData;
  onUpdateStructuredData: (updater: (prev: ActaStructuredData) => ActaStructuredData) => void;
}) {
  const { showToast } = useToast();
  const [rawMode, setRawMode] = useState(false);
  const [showNewVoteForm, setShowNewVoteForm] = useState(false);
  const [newVoteTitle, setNewVoteTitle] = useState('');
  const [newVoteMajority, setNewVoteMajority] = useState<MajorityType>('simple');
  const [creatingVote, setCreatingVote] = useState(false);

  const items = structuredData.propositionsList || [];

  const linkedVotes = useMemo(
    () => votes.filter((v) => editLinkedVoteIds.includes(v.id)),
    [votes, editLinkedVoteIds]
  );

  const commitPropositions = (next: ActaPropositionItem[]) => {
    onUpdateStructuredData((prev) => ({
      ...prev,
      propositionsList: next,
    }));
    onPropositionsChange(serializePropositionsToText(next, votes));
  };

  const handleAddProposition = () => {
    if (locked) return;
    const nextNum = `Prop. ${String(items.length + 1).padStart(2, '0')}`;
    const entry: ActaPropositionItem = {
      id: `prop_${Date.now()}`,
      number: nextNum,
      authorName: activeCouncilors[0]?.fullName || 'Plenaria CMJ',
      text: '',
      status: 'aprobada',
      linkedVoteId: '',
    };
    commitPropositions([...items, entry]);
  };

  const handleUpdateProposition = (id: string, patch: Partial<ActaPropositionItem>) => {
    if (locked) return;
    if (patch.linkedVoteId && !editLinkedVoteIds.includes(patch.linkedVoteId)) {
      onToggleVoteId(patch.linkedVoteId);
    }
    commitPropositions(items.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  };

  const handleRemoveProposition = (id: string) => {
    if (locked) return;
    commitPropositions(items.filter((p) => p.id !== id));
  };

  const handleCreateLinkedVote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newVoteTitle.trim()) return;
    setCreatingVote(true);
    try {
      const resp = await apiRequest<{ id: string }>('/api/votes', {
        method: 'POST',
        body: {
          title: newVoteTitle.trim(),
          description: 'Votación vinculada desde el editor oficial de Actas CMJ.',
          kind: 'general',
          voteScope: editCommissionId ? 'comision' : 'plenaria',
          commissionId: editCommissionId,
          sessionId: editSessionId,
          voteMode: 'nominal',
          majorityType: newVoteMajority,
          options: ['Sí', 'No', 'Abstención', 'En blanco'],
          quorumRequired: Math.max(1, editQuorumRequired || 1),
        },
      });
      if (!editLinkedVoteIds.includes(resp.id)) {
        onToggleVoteId(resp.id);
      }
      setShowNewVoteForm(false);
      setNewVoteTitle('');
      showToast('Votación creada y vinculada al acta', 'success');
    } catch (error) {
      showToast(
        error instanceof ApiRequestError ? error.message : 'No fue posible crear la votación',
        'error'
      );
    } finally {
      setCreatingVote(false);
    }
  };

  return (
    <div className="cmj-section-card space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h4 className="cmj-section-title flex items-center gap-1.5">
            <Scale className="h-4 w-4" />
            Sección 5 · Proposiciones, Decisiones y Votaciones Vinculadas
          </h4>
          <p className="cmj-section-subtitle">
            Conecta proposiciones directamente con el módulo de Votaciones y verifica quórum decisorio y mayorías.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {!locked && (
            <>
              <button
                type="button"
                onClick={handleAddProposition}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-emerald-800 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" /> Nueva proposición
              </button>
              {canCreateVote && (
                <button
                  type="button"
                  onClick={() => setShowNewVoteForm((v) => !v)}
                  className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-emerald-600 cursor-pointer"
                >
                  <VoteIcon className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" /> Crear votación
                </button>
              )}
            </>
          )}
          <button
            type="button"
            onClick={() => setRawMode((v) => !v)}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
          >
            <FileText className="h-3.5 w-3.5" /> {rawMode ? 'Tarjetas estructuradas' : 'Texto libre'}
          </button>
        </div>
      </div>

      {/* Confirmación de sesión sin votaciones */}
      <label className="min-h-[44px] flex items-center gap-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 px-3.5 py-2.5 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
        <input
          type="checkbox"
          disabled={locked}
          checked={Boolean(structuredData.noVotesConfirmed)}
          onChange={(e) =>
            onUpdateStructuredData((prev) => ({
              ...prev,
              noVotesConfirmed: e.target.checked,
            }))
          }
        />
        <span>Confirmar que en esta sesión no se realizaron votaciones formales (sesión informativa o de trabajo)</span>
      </label>

      {showNewVoteForm && !locked && (
        <form
          onSubmit={handleCreateLinkedVote}
          className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20 p-5 space-y-4"
        >
          <p className="text-xs font-bold text-slate-900 dark:text-white">
            Crear votación oficial vinculada en el módulo Votos
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="cmj-label">Título de la proposición o acuerdo a votar *</label>
              <input
                type="text"
                required
                value={newVoteTitle}
                onChange={(e) => setNewVoteTitle(e.target.value)}
                placeholder="Ej: Aprobación del Plan de Acción Juvenil"
                className="cmj-input"
              />
            </div>
            <div>
              <label className="cmj-label">Tipo de mayoría</label>
              <select
                value={newVoteMajority}
                onChange={(e) => setNewVoteMajority(e.target.value as MajorityType)}
                className="cmj-input"
              >
                <option value="simple">Mayoría simple</option>
                <option value="absoluta">Mayoría absoluta (mitad + 1)</option>
                <option value="dos_tercios">Mayoría calificada (2/3)</option>
                <option value="unanimidad">Unanimidad</option>
              </select>
            </div>
          </div>
          <div className="flex justify-center gap-3 pt-1">
            <button
              type="button"
              onClick={() => setShowNewVoteForm(false)}
              className="cmj-btn-secondary"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={creatingVote}
              className="cmj-btn-primary"
            >
              {creatingVote ? 'Creando...' : 'Crear y vincular'}
            </button>
          </div>
        </form>
      )}

      {rawMode ? (
        <div>
          <label className="cmj-label">Proposiciones y decisiones en texto libre</label>
          <textarea
            rows={5}
            disabled={locked}
            value={editPropositions}
            onChange={(e) => onPropositionsChange(e.target.value)}
            placeholder="Describe las proposiciones, constancias y acuerdos aprobados..."
            className="cmj-textarea"
          />
        </div>
      ) : (
        <div className="space-y-4">
          {items.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center space-y-2">
              <p className="text-xs text-slate-500">
                {editPropositions.trim()
                  ? 'Texto actual registrado en proposiciones (puedes añadir tarjetas estructuradas o editar en "Texto libre"):'
                  : 'No hay proposiciones estructuradas todavía.'}
              </p>
              {editPropositions.trim() && (
                <p className="text-xs text-slate-600 dark:text-slate-300 whitespace-pre-wrap text-left bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-200 dark:border-slate-800 leading-relaxed">
                  {editPropositions}
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {items.map((prop) => {
                const pMeta = PROP_STATUS_META[prop.status || 'aprobada'];
                return (
                  <div
                    key={prop.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 p-4 space-y-4"
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
                      <div>
                        <label className="cmj-label">Número</label>
                        <input
                          type="text"
                          disabled={locked}
                          value={prop.number}
                          onChange={(e) =>
                            handleUpdateProposition(prop.id, { number: e.target.value })
                          }
                          placeholder="Ej: Prop. 01"
                          className="cmj-input font-mono-num font-bold"
                        />
                      </div>
                      <div>
                        <label className="cmj-label">Autor / Ponente</label>
                        <input
                          type="text"
                          list="cmj-prop-authors"
                          disabled={locked}
                          value={prop.authorName}
                          onChange={(e) =>
                            handleUpdateProposition(prop.id, { authorName: e.target.value })
                          }
                          placeholder="Autor / Ponente"
                          className="cmj-input"
                        />
                      </div>
                      <div>
                        <label className="cmj-label">Decisión</label>
                        <select
                          disabled={locked}
                          value={prop.status}
                          onChange={(e) =>
                            handleUpdateProposition(prop.id, {
                              status: e.target.value as ActaPropositionItem['status'],
                            })
                          }
                          className={`cmj-input font-bold ${pMeta.badgeCls}`}
                        >
                          <option value="aprobada">Aprobada</option>
                          <option value="negada">Negada</option>
                          <option value="aplazada">Aplazada</option>
                          <option value="retirada">Retirada</option>
                        </select>
                      </div>
                      <div>
                        <label className="cmj-label">Votación vinculada</label>
                        <div className="flex items-center gap-2">
                          <select
                            disabled={locked}
                            aria-label="Votación vinculada a la proposición"
                            value={prop.linkedVoteId || ''}
                            onChange={(e) =>
                              handleUpdateProposition(prop.id, { linkedVoteId: e.target.value })
                            }
                            className="cmj-input flex-1"
                          >
                            <option value="">Sin votación vinculada</option>
                            {votes.slice(0, 20).map((v) => (
                              <option key={v.id} value={v.id}>
                                {v.title}
                              </option>
                            ))}
                          </select>
                          {!locked && (
                            <button
                              type="button"
                              onClick={() => handleRemoveProposition(prop.id)}
                              aria-label="Eliminar proposición"
                              className="h-11 w-11 inline-flex items-center justify-center rounded-xl border border-rose-200 dark:border-rose-900 bg-white dark:bg-slate-900 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer shrink-0"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    <div>
                      <label className="cmj-label">Texto de la proposición o decisión</label>
                      <textarea
                        rows={3}
                        disabled={locked}
                        value={prop.text}
                        onChange={(e) =>
                          handleUpdateProposition(prop.id, { text: e.target.value })
                        }
                        placeholder="Texto completo de la proposición o decisión..."
                        className="cmj-textarea"
                      />
                    </div>
                  </div>
                );
              })}
              <datalist id="cmj-prop-authors">
                <option value="Mesa Directiva" />
                <option value="Plenaria CMJ" />
                {activeCouncilors.map((c) => (
                  <option key={c.uid} value={c.fullName} />
                ))}
              </datalist>
            </div>
          )}
        </div>
      )}

      {/* Selector rápido de votaciones del módulo + Resultados detallados */}
      {votes.length > 0 && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 p-4 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
              <VoteIcon className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
              Votaciones del sistema vinculadas al acta ({linkedVotes.length})
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            {votes.slice(0, 16).map((v) => {
              const checked = editLinkedVoteIds.includes(v.id);
              return (
                <label
                  key={v.id}
                  className={`min-h-[40px] inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-semibold cursor-pointer ${
                    checked
                      ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-300'
                  }`}
                >
                  <input
                    type="checkbox"
                    disabled={locked}
                    checked={checked}
                    onChange={() => onToggleVoteId(v.id)}
                  />
                  <span className="break-words">{v.title}</span>
                </label>
              );
            })}
          </div>

          {linkedVotes.length > 0 && (
            <div className="grid grid-cols-1 gap-3 pt-1">
              {linkedVotes.map((v) => {
                const outcome = computeMajorityOutcome({
                  tallies: v.tallies,
                  options: v.options,
                  totalVotesCast: v.voterUids.length,
                  quorumRequired: v.quorumRequired,
                  majorityType: v.majorityType || 'simple',
                  totalMembers: activeCouncilors.length,
                });
                const total = Math.max(1, outcome.totalVotes);
                const yesPct = Math.round((outcome.yesCount / total) * 100);
                const noPct = Math.round((outcome.noCount / total) * 100);
                const absPct = Math.round((outcome.abstentionCount / total) * 100);
                const blankPct = Math.round((outcome.blankCount / total) * 100);

                return (
                  <div
                    key={v.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-2.5 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="font-bold text-slate-900 dark:text-white">{v.title}</p>
                        <p className="text-[11px] text-slate-500 font-mono-num">
                          Quórum decisorio: {outcome.totalVotes} de {outcome.quorumRequired} requeridos · Regla:{' '}
                          {outcome.majorityType}
                        </p>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                          outcome.unanimous || outcome.approved
                            ? 'bg-emerald-50 dark:bg-emerald-950/50 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {(outcome.unanimous || outcome.approved) && (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        )}
                        {v.resultSummary && outcome.otherCount > 0 ? v.resultSummary : outcome.label}
                      </span>
                    </div>

                    {/* Barras visuales Sí / No / Abstención / En blanco */}
                    {outcome.otherCount === 0 ? (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        <div className="space-y-1">
                          <div className="flex justify-between text-[11px] font-semibold">
                            <span className="text-emerald-700 dark:text-emerald-400">Sí</span>
                            <span className="font-mono-num">{outcome.yesCount} ({yesPct}%)</span>
                          </div>
                          <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div className="h-full bg-emerald-600" style={{ width: `${yesPct}%` }} />
                          </div>
                        </div>
                        <div className="space-y-1">
                          <div className="flex justify-between text-[11px] font-semibold">
                            <span className="text-rose-700 dark:text-rose-400">No</span>
                            <span className="font-mono-num">{outcome.noCount} ({noPct}%)</span>
                          </div>
                          <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div className="h-full bg-rose-600" style={{ width: `${noPct}%` }} />
                          </div>
                        </div>
                        <div className="space-y-1">
                          <div className="flex justify-between text-[11px] font-semibold">
                            <span className="text-amber-700 dark:text-amber-400">Abstención</span>
                            <span className="font-mono-num">{outcome.abstentionCount} ({absPct}%)</span>
                          </div>
                          <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div className="h-full bg-amber-500" style={{ width: `${absPct}%` }} />
                          </div>
                        </div>
                        <div className="space-y-1">
                          <div className="flex justify-between text-[11px] font-semibold">
                            <span className="text-slate-600 dark:text-slate-300">En blanco</span>
                            <span className="font-mono-num">{outcome.blankCount} ({blankPct}%)</span>
                          </div>
                          <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                            <div className="h-full bg-slate-500" style={{ width: `${blankPct}%` }} />
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-2">
                        {v.options.map((opt) => (
                          <div
                            key={opt}
                            className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-[11px]"
                          >
                            <span className="font-semibold">{opt}:</span>{' '}
                            <span className="font-mono-num font-bold">{v.tallies?.[opt] || 0}</span>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Desglose nominal cuando la votación no es secreta */}
                    {v.voteMode !== 'secreto' &&
                      v.nominalBallots &&
                      Object.keys(v.nominalBallots).length > 0 && (
                        <div className="pt-1 border-t border-slate-100 dark:border-slate-800">
                          <p className="text-[10px] font-bold uppercase text-slate-500 mb-1 flex items-center gap-1">
                            <Users className="h-3 w-3" /> Desglose nominal (
                            {Object.keys(v.nominalBallots).length})
                          </p>
                          <div className="flex flex-wrap gap-1.5">
                            {Object.entries(v.nominalBallots).map(([voterUid, option]) => {
                              const voterName =
                                activeCouncilors.find((c) => c.uid === voterUid)?.fullName ||
                                voterUid;
                              return (
                                <span
                                  key={voterUid}
                                  className="rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2 py-0.5 text-[10px]"
                                >
                                  {voterName}: <strong>{option}</strong>
                                </span>
                              );
                            })}
                          </div>
                        </div>
                      )}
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
