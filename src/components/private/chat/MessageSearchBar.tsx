import React from 'react';
import { Loader2, Search, X } from 'lucide-react';
import { formatDayLabel } from '../../../lib/formatters';
import type { ChatMessage } from '../../../types/cmj';

export function MessageSearchBar({
  open,
  query,
  searching,
  results,
  onQueryChange,
  onJumpToMessage,
  onClose,
}: {
  open: boolean;
  query: string;
  searching: boolean;
  results: ChatMessage[];
  onQueryChange: (val: string) => void;
  onJumpToMessage: (msgId: string) => void;
  onClose: () => void;
}) {
  if (!open) return null;

  return (
    <div className="border-b border-[var(--cmj-border)] bg-[var(--cmj-surface)]/95 backdrop-blur-sm px-3 sm:px-4 py-2 space-y-2 shrink-0">
      <div className="flex items-center gap-2 rounded-xl border border-[var(--cmj-border)] bg-[var(--cmj-surface-muted)] px-3 py-1 focus-within:ring-2 focus-within:ring-emerald-600/40 focus-within:border-emerald-600 transition-colors">
        <Search className="h-4 w-4 text-[var(--cmj-text-muted)] shrink-0" />
        <input
          type="search"
          autoFocus
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder="Buscar palabra clave en esta sala..."
          aria-label="Buscar palabra clave en esta sala"
          className="flex-1 min-h-[34px] bg-transparent text-xs focus:outline-none text-[var(--cmj-text)] placeholder:text-[var(--cmj-text-muted)]"
        />
        {searching && <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-600 shrink-0" />}
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar búsqueda"
          className="min-h-[34px] min-w-[34px] -mr-1 rounded-lg flex items-center justify-center text-[var(--cmj-text-muted)] hover:text-[var(--cmj-text)] hover:bg-[var(--cmj-surface)] cursor-pointer transition-colors"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      {results.length > 0 && (
        <div className="max-h-44 overflow-y-auto space-y-1 pt-1">
          {results.map((hit) => (
            <button
              key={hit.id}
              type="button"
              onClick={() => onJumpToMessage(hit.id)}
              className="w-full text-left rounded-xl px-3 py-2 hover:bg-[var(--cmj-surface-muted)] cursor-pointer flex items-center justify-between gap-2 text-xs transition-colors"
            >
              <span className="truncate">
                <strong className="font-bold">{hit.senderName}:</strong> {hit.body}
              </span>
              <span className="text-[10px] text-[var(--cmj-text-muted)] font-mono-num shrink-0">
                {formatDayLabel(hit.createdAt)}
              </span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
