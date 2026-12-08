import React, { useMemo, useState } from 'react';
import {
  Activity,
  CalendarCheck,
  CheckCircle2,
  FileCheck2,
  Lightbulb,
  Target,
  Vote,
} from 'lucide-react';
import type { PublicTimelineMilestone, PublicTransparencyMetrics } from '../../../types/cmj';

const KIND_LABELS: Record<PublicTimelineMilestone['kind'], string> = {
  acta: 'Acta oficial',
  sesion: 'Sesión plenaria',
  votacion: 'Votación',
  meta: 'Meta cumplida',
};

export function TransparencyDashboardSection({
  metrics,
}: {
  metrics: PublicTransparencyMetrics;
}) {
  const [kindFilter, setKindFilter] = useState<'todos' | PublicTimelineMilestone['kind']>('todos');

  const filteredTimeline = useMemo(() => {
    return (metrics.timeline || []).filter(
      (item) => kindFilter === 'todos' || item.kind === kindFilter
    );
  }, [metrics.timeline, kindFilter]);

  return (
    <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 p-5 sm:p-7 space-y-6">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            <Activity className="h-4 w-4" />
            <span>Tablero de Gestión y Rendición de Cuentas en Vivo</span>
          </p>
          <h3 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
            Cumplimiento real del CMJ Flandes en cifras
          </h3>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Indicadores calculados directamente desde las actas firmadas, sesiones, compromisos y plan de trabajo institucional.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/50 p-4 space-y-1">
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
            <Target className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
            Metas del plan
          </p>
          <p className="font-mono-num text-2xl font-extrabold text-slate-900 dark:text-white">
            {metrics.workPlansCompleted} / {metrics.workPlansTotal}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Compromisos cumplidos: {metrics.commitmentsCompleted} de {metrics.commitmentsTotal}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/50 p-4 space-y-1">
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
            <CalendarCheck className="h-3.5 w-3.5 text-sky-700 dark:text-sky-400" />
            Asistencia plenaria
          </p>
          <p className="font-mono-num text-2xl font-extrabold text-slate-900 dark:text-white">
            {metrics.attendanceAverageRate}%
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            En {metrics.sessionsHeld} sesiones registradas
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/50 p-4 space-y-1">
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
            <FileCheck2 className="h-3.5 w-3.5 text-indigo-700 dark:text-indigo-400" />
            Actas públicas
          </p>
          <p className="font-mono-num text-2xl font-extrabold text-slate-900 dark:text-white">
            {metrics.publicActasCount}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Con integridad SHA-256 verificable
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/50 p-4 space-y-1">
          <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
            <Lightbulb className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
            Ideas en marcha
          </p>
          <p className="font-mono-num text-2xl font-extrabold text-slate-900 dark:text-white">
            {metrics.executedIdeasCount}
          </p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Aprobadas o ejecutadas desde la comunidad
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-6 space-y-3.5">
          <h4 className="font-display text-sm font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">
            Avance por eje estratégico del Plan de Trabajo
          </h4>
          {metrics.axes.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Aún no hay ejes estratégicos registrados en el plan de trabajo actual.
            </p>
          ) : (
            <div className="space-y-3">
              {metrics.axes.map((ax) => (
                <div
                  key={ax.axis}
                  className="rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 p-3.5 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2 text-xs font-bold">
                    <span className="text-slate-800 dark:text-slate-100">{ax.axis}</span>
                    <span className="font-mono-num text-emerald-700 dark:text-emerald-400">
                      {ax.avgProgress}% ({ax.completed}/{ax.total} metas)
                    </span>
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                    <div
                      className="h-full rounded-full bg-emerald-600 dark:bg-emerald-500 transition-all duration-500"
                      style={{ width: `${Math.min(100, ax.avgProgress)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-6 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="font-display text-sm font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-300">
              Línea de tiempo de hitos CMJ
            </h4>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  ['todos', 'Todos'],
                  ['acta', 'Actas'],
                  ['sesion', 'Sesiones'],
                  ['votacion', 'Votos'],
                  ['meta', 'Metas'],
                ] as const
              ).map(([k, label]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setKindFilter(k)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                    kindFilter === k
                      ? 'bg-emerald-700 text-white'
                      : 'border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2.5 max-h-[340px] overflow-y-auto pr-1">
            {filteredTimeline.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                No hay hitos públicos en esta categoría.
              </p>
            ) : (
              filteredTimeline.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 px-3.5 py-2.5 flex items-start gap-3"
                >
                  <div className="mt-0.5 shrink-0 text-emerald-700 dark:text-emerald-400">
                    {item.kind === 'votacion' ? (
                      <Vote className="h-4 w-4" />
                    ) : item.kind === 'meta' ? (
                      <CheckCircle2 className="h-4 w-4" />
                    ) : (
                      <FileCheck2 className="h-4 w-4" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="font-bold text-emerald-700 dark:text-emerald-400">
                        {KIND_LABELS[item.kind]}
                      </span>
                      <span className="font-mono-num text-slate-500 dark:text-slate-400">
                        {item.dateIso}
                      </span>
                    </div>
                    <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {item.title}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                      {item.subtitle}
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
