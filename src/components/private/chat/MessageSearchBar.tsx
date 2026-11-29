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
    <div className="border-b border-[var(--cmj-border)] bg-[var(--cmj-surface)] px-3 py-2 space-y-2 shrink-0">
      <div className="flex items-center gap-2">
        <Search className="h-4 w-4 text-[var(--cmj-text-muted)] shrink-0" />
        <input
          type="search"
          autoFocus
          value={query}
          onChange={(e) => onQueryChange(e.target.value)}
          placeholder="Buscar palabra clave en esta sala..."
          aria-label="Buscar palabra clave en esta sala"
          className="flex-1 bg-transparent text-xs focus:outline-none text-[var(--cmj-text)]"
        />
        {searching && <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-600" />}
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar búsqueda"
          className="p-1 text-[var(--cmj-text-muted)] hover:text-[var(--cmj-text)] cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      {results.length > 0 && (
        <div className="max-h-40 overflow-y-auto space-y-1 pt-1 border-t border-[var(--cmj-border)]">
          {results.map((hit) => (
            <button
              key={hit.id}
              type="button"
              onClick={() => onJumpToMessage(hit.id)}
              className="w-full text-left rounded-lg px-2.5 py-1.5 hover:bg-[var(--cmj-surface-muted)] cursor-pointer flex items-center justify-between gap-2 text-xs"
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
