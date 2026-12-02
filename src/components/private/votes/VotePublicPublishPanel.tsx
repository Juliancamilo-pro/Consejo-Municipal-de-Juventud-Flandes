import React, { useState } from 'react';
import { CalendarClock, Eye, EyeOff, Globe, Loader2 } from 'lucide-react';
import { ApiRequestError, apiRequest, triggerPortalRefresh } from '../../../lib/apiClient';
import {
  bogotaLocalInputToUtcIso,
  formatBogotaDateTime,
  utcIsoToBogotaInput,
} from '../../../lib/roleTerms';
import type { CouncilVote, VotePublicVisibility } from '../../../types/cmj';
import { useToast } from '../../ToastProvider';

export function VotePublicPublishPanel({ vote }: { vote: CouncilVote }) {
  const { showToast } = useToast();
  const currentVis: VotePublicVisibility = vote.publicVisibility || 'oculto';
  const [visibility, setVisibility] = useState<VotePublicVisibility>(currentVis);
  const [publishAtLocal, setPublishAtLocal] = useState(() =>
    utcIsoToBogotaInput(vote.publicPublishAt)
  );
  const [saving, setSaving] = useState(false);

  const handleApply = async (nextVis: VotePublicVisibility, customLocal?: string) => {
    const targetLocal = customLocal !== undefined ? customLocal : publishAtLocal;
    if (nextVis === 'programado' && !targetLocal) {
      showToast('Elige la fecha y hora exacta en Colombia para programar la publicación.', 'info');
      return;
    }

    setSaving(true);
    try {
      const publicPublishAt =
        nextVis === 'programado' ? bogotaLocalInputToUtcIso(targetLocal) : '';
      await apiRequest(`/api/votes/${encodeURIComponent(vote.id)}/publication`, {
        method: 'PATCH',
        body: {
          publicVisibility: nextVis,
          publicPublishAt,
        },
      });
      setVisibility(nextVis);
      triggerPortalRefresh();
      showToast(
        nextVis === 'publicado'
          ? 'Resultados publicados en el portal ciudadano'
          : nextVis === 'programado'
          ? `Publicación programada para ${formatBogotaDateTime(publicPublishAt)}`
          : 'Resultados ocultados del portal ciudadano',
        'success'
      );
    } catch (err) {
      showToast(
        err instanceof ApiRequestError
          ? err.message
          : 'No se pudo actualizar la visibilidad pública',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 p-3 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200">
          <Globe className="h-3.5 w-3.5 text-emerald-600" />
          Divulgación pública ciudadana
        </span>
        <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
          {currentVis === 'publicado'
            ? 'Visible al público'
            : currentVis === 'programado' && vote.publicPublishAt
            ? `Programada: ${formatBogotaDateTime(vote.publicPublishAt)}`
            : 'Solo interno'}
        </span>
      </div>

      <div className="grid grid-cols-3 gap-1.5">
        <button
          type="button"
          disabled={saving}
          onClick={() => handleApply('oculto')}
          className={`min-h-[36px] inline-flex items-center justify-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-bold cursor-pointer transition-colors ${
            currentVis === 'oculto'
              ? 'border-slate-700 bg-slate-800 text-white dark:bg-white dark:text-slate-900'
              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
          }`}
        >
          <EyeOff className="h-3 w-3" /> Oculto
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => handleApply('publicado')}
          className={`min-h-[36px] inline-flex items-center justify-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-bold cursor-pointer transition-colors ${
            currentVis === 'publicado'
              ? 'border-emerald-600 bg-emerald-700 text-white'
              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
          }`}
        >
          <Eye className="h-3 w-3" /> Publicar
        </button>
        <button
          type="button"
          disabled={saving}
          onClick={() => setVisibility('programado')}
          className={`min-h-[36px] inline-flex items-center justify-center gap-1 rounded-lg border px-2 py-1 text-[11px] font-bold cursor-pointer transition-colors ${
            currentVis === 'programado' || visibility === 'programado'
              ? 'border-amber-500 bg-amber-500 text-slate-950'
              : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
          }`}
        >
          <CalendarClock className="h-3 w-3" /> Programar
        </button>
      </div>

      {(visibility === 'programado' || currentVis === 'programado') && (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <input
            type="datetime-local"
            aria-label="Fecha y hora de publicación pública"
            value={publishAtLocal}
            onChange={(e) => setPublishAtLocal(e.target.value)}
            className="flex-1 min-w-[180px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs"
          />
          <button
            type="button"
            disabled={saving}
            onClick={() => handleApply('programado')}
            className="min-h-[34px] inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-amber-700 cursor-pointer disabled:opacity-60"
          >
            {saving && <Loader2 className="h-3 w-3 animate-spin" />}
            Guardar fecha
          </button>
        </div>
      )}
    </div>
  );
}
