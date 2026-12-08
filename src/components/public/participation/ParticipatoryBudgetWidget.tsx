import React, { useMemo, useState } from 'react';
import { BarChart3, CheckCircle2, RotateCcw, Send, Sparkles, WifiOff } from 'lucide-react';
import { ApiRequestError } from '../../../lib/apiClient';
import { enqueueOfflineCivicAction } from '../../../lib/offlineLiteStore';
import { publicActorRequest } from '../../../lib/publicActorApi';
import {
  BUDGET_CATEGORIES,
  FLANDES_MACRO_ZONES,
  FLANDES_SECTORS,
  validateBudgetDistribution,
} from '../../../lib/youthKnowledgeBase';
import type {
  ParticipatoryBudgetDistribution,
  ParticipatoryBudgetSummary,
} from '../../../types/cmj';
import { useToast } from '../../ToastProvider';

const INITIAL_DISTRIBUTION: ParticipatoryBudgetDistribution = {
  educacion: 25,
  empleo: 20,
  deporte: 15,
  cultura: 15,
  saludMental: 15,
  ambiente: 10,
};

export function ParticipatoryBudgetWidget({
  summary,
  onSubmitted,
}: {
  summary: ParticipatoryBudgetSummary;
  onSubmitted?: (nextSummary: ParticipatoryBudgetSummary) => void;
}) {
  const { showToast } = useToast();
  const [distribution, setDistribution] =
    useState<ParticipatoryBudgetDistribution>(INITIAL_DISTRIBUTION);
  const [sectorName, setSectorName] = useState(
    FLANDES_SECTORS.find((s) => s.id === 'centro')?.name || FLANDES_SECTORS[0].name
  );
  const [submitting, setSubmitting] = useState(false);
  const [localSummary, setLocalSummary] = useState<ParticipatoryBudgetSummary>(summary);

  const effectiveSummary = summary.totalVotes >= localSummary.totalVotes ? summary : localSummary;

  const totalPoints = useMemo(
    () =>
      distribution.educacion +
      distribution.empleo +
      distribution.deporte +
      distribution.cultura +
      distribution.saludMental +
      distribution.ambiente,
    [distribution]
  );

  const remaining = 100 - totalPoints;
  const validation = useMemo(() => validateBudgetDistribution(distribution), [distribution]);

  const handleSliderChange = (
    key: keyof ParticipatoryBudgetDistribution,
    rawVal: number
  ) => {
    const clean = Math.max(0, Math.min(100, Math.round(rawVal)));
    setDistribution((prev) => ({ ...prev, [key]: clean }));
  };

  const handleEqualize = () => {
    setDistribution({
      educacion: 17,
      empleo: 17,
      deporte: 17,
      cultura: 17,
      saludMental: 16,
      ambiente: 16,
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validation.ok) {
      showToast(validation.error, 'error');
      return;
    }

    const payload = { ...validation.value, neighborhood: sectorName };
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      enqueueOfflineCivicAction({
        kind: 'budget_vote',
        endpoint: '/api/public/participatory-budget/vote',
        payload,
        label: `Prioridad juvenil (${sectorName})`,
      });
      showToast(
        'Sin conexión: tu voto de presupuesto quedó guardado en cola y se enviará al reconectarte.',
        'info'
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await publicActorRequest<{ summary?: ParticipatoryBudgetSummary }>(
        '/api/public/participatory-budget/vote',
        { method: 'POST', body: payload }
      );
      if (res.summary) {
        setLocalSummary(res.summary);
        onSubmitted?.(res.summary);
      }
      showToast('Priorización registrada en el Presupuesto Participativo Juvenil.', 'success');
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 0) {
        enqueueOfflineCivicAction({
          kind: 'budget_vote',
          endpoint: '/api/public/participatory-budget/vote',
          payload,
          label: `Prioridad juvenil (${sectorName})`,
        });
        showToast(
          'Conexión inestable: tu voto quedó en cola offline para enviarse automáticamente.',
          'info'
        );
      } else {
        showToast(
          err instanceof Error ? err.message : 'No se pudo registrar tu distribución.',
          'error'
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 p-5 sm:p-7 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            <Sparkles className="h-4 w-4" />
            <span>Presupuesto Participativo Juvenil · Simulador Real</span>
          </div>
          <h3 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
            ¿En qué debería invertir primero la juventud de Flandes?
          </h3>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Reparte exactamente <strong className="text-slate-900 dark:text-white">100 puntos</strong>{' '}
            entre las líneas juveniles. El promedio comunitario orienta las propuestas del CMJ ante la Alcaldía.
          </p>
        </div>

        <div className="shrink-0 rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-4 py-3 text-right">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Asignación actual
          </p>
          <p
            className={`font-mono-num text-2xl font-extrabold ${
              totalPoints === 100
                ? 'text-emerald-700 dark:text-emerald-400'
                : totalPoints > 100
                ? 'text-rose-600 dark:text-rose-400'
                : 'text-amber-600 dark:text-amber-400'
            }`}
          >
            {totalPoints} / 100 pts
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {remaining === 0
              ? 'Listo para enviar'
              : remaining > 0
              ? `Te faltan ${remaining} pts`
              : `Sobran ${Math.abs(remaining)} pts`}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <form onSubmit={handleSubmit} className="lg:col-span-7 space-y-4">
          <div className="space-y-3.5">
            {BUDGET_CATEGORIES.map((cat) => {
              const value = distribution[cat.id];
              return (
                <div
                  key={cat.id}
                  className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                        <span
                          className="inline-block h-2.5 w-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: cat.color }}
                          aria-hidden="true"
                        />
                        <span className="truncate">{cat.label}</span>
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-1">
                        {cat.description}
                      </p>
                    </div>
                    <span className="font-mono-num shrink-0 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-sm font-bold text-slate-900 dark:text-white">
                      {value}%
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => handleSliderChange(cat.id, value - 5)}
                      aria-label={`Restar 5 puntos a ${cat.shortLabel}`}
                      className="min-h-[36px] min-w-[36px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      -5
                    </button>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={value}
                      onChange={(e) => handleSliderChange(cat.id, Number(e.target.value))}
                      aria-label={`Puntos para ${cat.label}`}
                      className="w-full accent-emerald-700 dark:accent-emerald-400 cursor-pointer h-2"
                    />
                    <button
                      type="button"
                      onClick={() => handleSliderChange(cat.id, value + 5)}
                      aria-label={`Sumar 5 puntos a ${cat.shortLabel}`}
                      className="min-h-[36px] min-w-[36px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      +5
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 pt-1">
            <div className="flex-1 space-y-1.5">
              <label
                htmlFor="budget-sector"
                className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
              >
                Barrio o vereda desde donde participas
              </label>
              <select
                id="budget-sector"
                value={sectorName}
                onChange={(e) => setSectorName(e.target.value)}
                className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm text-slate-900 dark:text-white"
              >
                {FLANDES_MACRO_ZONES.map((group) => (
                  <optgroup key={group.id} label={group.title}>
                    {FLANDES_SECTORS.filter((s) => s.macroZone === group.id).map((s) => (
                      <option key={s.id} value={s.name}>
                        {s.name}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={handleEqualize}
                className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                Equilibrar
              </button>
              <button
                type="submit"
                disabled={submitting || !validation.ok}
                className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 px-5 text-sm font-bold text-white transition-colors cursor-pointer"
              >
                <Send className="h-4 w-4" />
                {submitting ? 'Enviando...' : 'Enviar priorización'}
              </button>
            </div>
          </div>
        </form>

        <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/50 p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <BarChart3 className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
              <h4 className="font-display text-sm font-extrabold text-slate-900 dark:text-white">
                Resultados en vivo de la juventud
              </h4>
            </div>
            <span className="font-mono-num text-xs font-bold text-emerald-700 dark:text-emerald-400">
              {effectiveSummary.totalVotes}{' '}
              {effectiveSummary.totalVotes === 1 ? 'voto' : 'votos'}
            </span>
          </div>

          <div className="space-y-3">
            {BUDGET_CATEGORIES.map((cat) => {
              const avg = effectiveSummary.averages[cat.id] || 0;
              return (
                <div key={cat.id} className="space-y-1">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="text-slate-700 dark:text-slate-200">{cat.shortLabel}</span>
                    <span className="font-mono-num text-slate-900 dark:text-white">{avg}%</span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                    <div
                      className="h-full rounded-full transition-all duration-500"
                      style={{ width: `${Math.min(100, avg)}%`, backgroundColor: cat.color }}
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="rounded-xl border border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 p-3 text-xs text-emerald-900 dark:text-emerald-200 flex items-start gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-700 dark:text-emerald-400" />
            <span>
              Este consolidado alimenta la agenda del CMJ ante mesas de concertación con la Alcaldía y el Concejo de Flandes.
            </span>
          </div>

          {typeof navigator !== 'undefined' && navigator.onLine === false && (
            <div className="rounded-xl border border-amber-200 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-3 text-xs text-amber-900 dark:text-amber-200 flex items-center gap-2">
              <WifiOff className="h-4 w-4 shrink-0" />
              <span>Sin conexión: tus envíos quedarán en cola local hasta recuperar internet.</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
