import React, { useEffect } from 'react';
import { History, X } from 'lucide-react';
import { formatBogotaDateTime } from '../../../lib/roleTerms';
import type { CouncilVote } from '../../../types/cmj';

export function VoteAuditDrawer({
  vote,
  onClose,
}: {
  vote: CouncilVote | null;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!vote) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [vote, onClose]);

  if (!vote) return null;
  const entries = (vote.auditHistory || []).slice().reverse();

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Bitácora de ${vote.title}`}
      className="fixed inset-0 z-[85] flex items-stretch sm:items-center justify-center bg-slate-950/75 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-lg h-[100dvh] sm:h-auto sm:max-h-[85dvh] overflow-y-auto rounded-none sm:rounded-3xl border-0 sm:border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 pb-safe-bottom shadow-2xl space-y-4"
      >
        <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="h-9 w-9 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <History className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                Bitácora de Votación
              </p>
              <h3 className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                {vote.title}
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar bitácora"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {vote.voteMode === 'secreto' && (
          <p className="rounded-xl border border-amber-200 dark:border-amber-900/50 bg-amber-50/70 dark:bg-amber-950/30 px-3 py-2 text-[11px] text-amber-800 dark:text-amber-300">
            Votación secreta: la bitácora solo audita eventos administrativos y totales sin revelar sufragantes individuales.
          </p>
        )}

        {entries.length === 0 ? (
          <p className="text-xs text-slate-500 py-6 text-center">
            No hay movimientos adicionales registrados en esta votación.
          </p>
        ) : (
          <div className="space-y-2.5">
            {entries.map((entry, idx) => (
              <div
                key={`${entry.at}-${idx}`}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 p-3 text-xs space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-900 dark:text-white">{entry.action}</span>
                  <span className="font-mono-num text-[10px] text-slate-500 shrink-0">
                    {formatBogotaDateTime(entry.at)}
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-300">
                  Por: <strong>{entry.actorName}</strong>
                  {entry.details ? ` · ${entry.details}` : ''}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
