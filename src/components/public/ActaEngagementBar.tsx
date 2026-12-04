import React, { useEffect, useState } from 'react';
import { Eye, MessageSquare } from 'lucide-react';
import { publicActorRequest } from '../../lib/publicActorApi';
import type { ActaEngagementSummary } from '../../types/cmj';
import { HeartButton } from './HeartSupportButton';

export function ActaEngagementBar({
  actaId,
  actaTitle,
  initialSummary,
  canInteract,
  onSummaryChange,
  onOpenCitizenAuth,
  onOpenAuth,
  onFocusComments,
}: {
  actaId: string;
  actaTitle: string;
  initialSummary?: ActaEngagementSummary;
  canInteract: boolean;
  onSummaryChange?: (summary: ActaEngagementSummary) => void;
  onOpenCitizenAuth?: (mode: 'login' | 'register') => void;
  onOpenAuth?: () => void;
  onFocusComments?: () => void;
}) {
  const [summary, setSummary] = useState<ActaEngagementSummary>(
    initialSummary || {
      actaId,
      views: 0,
      hearts: 0,
      commentsCount: 0,
      viewerHasHearted: false,
      canInteract,
      allowComments: true,
    }
  );

  useEffect(() => {
    if (initialSummary) {
      setSummary((prev) => ({
        ...initialSummary,
        views: Math.max(prev.views, initialSummary.views),
      }));
    }
  }, [initialSummary]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const res = await publicActorRequest<{
          ok: boolean;
          engagement?: ActaEngagementSummary;
        }>(`/api/public/actas/${encodeURIComponent(actaId)}/view`, {
          method: 'POST',
        });
        if (!active) return;
        if (res.engagement) {
          setSummary(res.engagement);
          onSummaryChange?.(res.engagement);
        } else {
          const fresh = await publicActorRequest<{
            ok: boolean;
            engagement: ActaEngagementSummary;
          }>(`/api/public/actas/${encodeURIComponent(actaId)}/engagement`);
          if (active && fresh.engagement) {
            setSummary(fresh.engagement);
            onSummaryChange?.(fresh.engagement);
          }
        }
      } catch {
        // silencioso si red falla
      }
    })();
    return () => {
      active = false;
    };
  }, [actaId, canInteract]);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 px-4 py-3">
      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600 dark:text-slate-300">
        <span className="inline-flex items-center gap-1.5 font-mono-num font-semibold">
          <Eye className="h-3.5 w-3.5 text-slate-500" />
          {summary.views} {summary.views === 1 ? 'vista' : 'vistas'}
        </span>
        <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">
          ·
        </span>
        <button
          type="button"
          onClick={onFocusComments}
          className="inline-flex items-center gap-1.5 font-mono-num font-semibold hover:text-emerald-700 dark:hover:text-emerald-400 cursor-pointer"
        >
          <MessageSquare className="h-3.5 w-3.5 text-slate-500" />
          {summary.commentsCount} {summary.commentsCount === 1 ? 'comentario' : 'comentarios'}
        </button>
      </div>

      <HeartButton
        targetType="acta"
        targetId={actaId}
        targetName={actaTitle}
        count={summary.hearts}
        hearted={summary.viewerHasHearted}
        canInteract={canInteract || summary.canInteract}
        variant="full"
        onOpenCitizenAuth={onOpenCitizenAuth}
        onOpenAuth={onOpenAuth}
        onToggleResult={(res) => {
          const updated: ActaEngagementSummary = {
            ...summary,
            hearts: res.count,
            viewerHasHearted: res.hearted,
          };
          setSummary(updated);
          onSummaryChange?.(updated);
        }}
      />
    </div>
  );
}
