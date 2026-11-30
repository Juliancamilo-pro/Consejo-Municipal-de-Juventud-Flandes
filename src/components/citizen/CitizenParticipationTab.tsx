import React, { useEffect, useState } from 'react';
import { ArrowUpRight, Calendar, Newspaper, Vote } from 'lucide-react';
import { apiRequest } from '../../lib/apiClient';
import type { CallOrSurvey, NewsEvent, PublicSection } from '../../types/cmj';
import { SkeletonBlock } from '../ui/AnimatedPrimitives';

export function CitizenParticipationTab({
  onJumpToSection,
}: {
  onJumpToSection: (section: PublicSection) => void;
}) {
  const [calls, setCalls] = useState<CallOrSurvey[]>([]);
  const [news, setNews] = useState<NewsEvent[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    (async () => {
      setLoading(true);
      try {
        const data = await apiRequest<{
          callsSurveys?: CallOrSurvey[];
          newsEvents?: NewsEvent[];
        }>('/api/public/state', { skipRefresh: true });
        if (!active) return;
        setCalls((data.callsSurveys || []).filter((c) => c.status === 'abierta'));
        setNews((data.newsEvents || []).filter((n) => n.status === 'publicado').slice(0, 6));
      } catch {
        // silent fallback
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return (
      <div className="flex-1 overflow-y-auto p-5 sm:p-7 space-y-4">
        <SkeletonBlock className="h-24 w-full" />
        <SkeletonBlock className="h-24 w-full" />
        <SkeletonBlock className="h-24 w-full" />
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto p-5 sm:p-7 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-teal-700 dark:text-teal-400">
            Incidencia y Agenda Territorial
          </p>
          <h4 className="mt-0.5 text-base font-extrabold text-slate-900 dark:text-white">
            Convocatorias abiertas y próximos eventos
          </h4>
        </div>
        <button
          type="button"
          onClick={() => onJumpToSection('convocatorias')}
          className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 hover:bg-teal-800 px-3.5 py-2 text-xs font-bold text-white cursor-pointer"
        >
          Ver en portal público
          <ArrowUpRight className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Convocatorias abiertas */}
      <div className="space-y-3">
        <h5 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
          <Vote className="h-3.5 w-3.5 text-emerald-600" />
          Convocatorias y encuestas activas ({calls.length})
        </h5>
        {calls.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 p-6 text-center text-xs text-slate-500">
            No hay consultas ciudadanas abiertas en este momento.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {calls.map((c) => (
              <div
                key={c.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/60 p-4 space-y-2 flex flex-col"
              >
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                    {c.kind === 'encuesta' ? 'Encuesta' : 'Convocatoria'}
                  </span>
                  <span className="font-mono-num text-slate-500 dark:text-slate-400">
                    Cierra: {c.deadline}
                  </span>
                </div>
                <p className="text-sm font-bold text-slate-900 dark:text-white">{c.title}</p>
                <p className="text-xs text-slate-600 dark:text-slate-300 flex-1 line-clamp-3">
                  {c.description}
                </p>
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                  <span className="font-mono-num text-[11px] text-slate-500">
                    {c.responseCount} participaciones
                  </span>
                  <button
                    type="button"
                    onClick={() => onJumpToSection('convocatorias')}
                    className="font-bold text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                  >
                    Participar →
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Actualidad y eventos */}
      <div className="space-y-3">
        <h5 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
          <Newspaper className="h-3.5 w-3.5 text-teal-600" />
          Agenda y noticias recientes ({news.length})
        </h5>
        {news.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 p-6 text-center text-xs text-slate-500">
            No hay eventos ni noticias publicadas todavía.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {news.map((item) => (
              <div
                key={item.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/60 p-4 space-y-1.5"
              >
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                    {item.type === 'evento' ? 'Evento' : 'Noticia'}
                  </span>
                  {item.eventDate && (
                    <span className="font-mono-num inline-flex items-center gap-1 text-slate-500">
                      <Calendar className="h-3 w-3" /> {item.eventDate}
                    </span>
                  )}
                </div>
                <p className="text-sm font-bold text-slate-900 dark:text-white line-clamp-2">
                  {item.title}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                  {item.summary}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
