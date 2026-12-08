import React, { useMemo, useState } from 'react';
import { ArrowRight, Share2, Sparkles, X } from 'lucide-react';
import type {
  NewsEvent,
  PortalActa,
  PublicSection,
  YouthOpportunity,
} from '../../../types/cmj';
import { buildWhatsAppShareUrl } from './OpportunitiesAndVolunteerSection';

interface StoryItem {
  id: string;
  tag: string;
  title: string;
  summary: string;
  dateLabel: string;
  targetSection: PublicSection;
  ringColor: string;
}

export function YouthStoriesStrip({
  newsEvents,
  opportunities,
  actas,
  onNavigate,
}: {
  newsEvents: NewsEvent[];
  opportunities: YouthOpportunity[];
  actas: PortalActa[];
  onNavigate: (sec: PublicSection) => void;
}) {
  const [activeStory, setActiveStory] = useState<StoryItem | null>(null);

  const stories = useMemo<StoryItem[]>(() => {
    const list: StoryItem[] = [];
    for (const opp of opportunities.filter((o) => o.active).slice(0, 3)) {
      list.push({
        id: `opp_${opp.id}`,
        tag: opp.category.toUpperCase(),
        title: opp.title,
        summary: `${opp.organization} · ${opp.description}`,
        dateLabel: opp.deadlineIso || 'Vigente',
        targetSection: 'oportunidades',
        ringColor: 'from-amber-500 to-emerald-600',
      });
    }
    for (const news of newsEvents.filter((n) => n.status === 'publicado').slice(0, 3)) {
      list.push({
        id: `news_${news.id}`,
        tag: news.type === 'evento' ? 'Evento' : 'Noticia',
        title: news.title,
        summary: news.summary,
        dateLabel: news.eventDate || 'Flandes',
        targetSection: 'noticias',
        ringColor: 'from-sky-500 to-emerald-600',
      });
    }
    for (const acta of actas.filter((a) => a.publicVisibility === 'publicado').slice(0, 2)) {
      list.push({
        id: `acta_${acta.id}`,
        tag: `Acta ${acta.consecutive}`,
        title: acta.title,
        summary: acta.commitmentsSummary || acta.propositions || acta.agenda,
        dateLabel: acta.meetingDate,
        targetSection: 'documentos',
        ringColor: 'from-emerald-600 to-teal-500',
      });
    }
    return list.slice(0, 6);
  }, [newsEvents, opportunities, actas]);

  if (stories.length === 0) {
    return null;
  }

  return (
    <section className="py-6 sm:py-8 border-t border-b border-slate-200/70 dark:border-slate-800/70 bg-white/70 dark:bg-slate-900/40">
      <div className="mx-auto max-w-[1360px] px-4 sm:px-6 lg:px-8 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              <Sparkles className="h-3.5 w-3.5" />
              Actualidad del Portal
            </p>
            <h2 className="font-display text-base sm:text-lg font-extrabold text-slate-900 dark:text-white">
              Publicaciones recientes del CMJ
            </h2>
          </div>

          <div className="flex items-center gap-3 overflow-x-auto pb-1">
            {stories.map((st) => (
              <button
                key={st.id}
                type="button"
                onClick={() => setActiveStory(st)}
                className="group flex flex-col items-center gap-2 w-28 shrink-0 text-center cursor-pointer"
              >
                <div
                  className={`h-14 w-14 rounded-full p-0.5 bg-gradient-to-tr ${st.ringColor} group-hover:scale-105 transition-transform`}
                >
                  <div className="h-full w-full rounded-full bg-white dark:bg-slate-900 flex items-center justify-center px-1 text-[10px] font-extrabold text-slate-800 dark:text-slate-100 leading-tight">
                    {st.tag.slice(0, 10)}
                  </div>
                </div>
                <span className="text-[11px] font-semibold text-slate-700 dark:text-slate-300 line-clamp-2 leading-tight">
                  {st.title}
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>

      {activeStory && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={activeStory.title}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 shadow-2xl">
            <div className="h-1 w-full rounded-full bg-emerald-600" />
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                  {activeStory.tag} · {activeStory.dateLabel}
                </p>
                <h3 className="font-display text-lg font-extrabold text-slate-900 dark:text-white mt-0.5">
                  {activeStory.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveStory(null)}
                aria-label="Cerrar historia"
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              {activeStory.summary}
            </p>
            <div className="flex items-center justify-between gap-2 pt-2">
              <a
                href={buildWhatsAppShareUrl(`Mira esto en el Portal CMJ Flandes: ${activeStory.title}`)}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 text-xs font-semibold"
              >
                <Share2 className="h-3.5 w-3.5 text-emerald-600" />
                Compartir
              </a>
              <button
                type="button"
                onClick={() => {
                  const target = activeStory.targetSection;
                  setActiveStory(null);
                  onNavigate(target);
                }}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-4 text-xs font-bold text-white cursor-pointer"
              >
                Ver sección completa
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
