import React from 'react';
import { Loader2, Paperclip, RotateCcw, X } from 'lucide-react';
import { formatBytes } from '../../../lib/formatters';
import type { ChatAttachment } from '../../../types/cmj';

export interface PendingUploadItem {
  localId: string;
  file?: File;
  fileName: string;
  fileSize: number;
  kind: ChatAttachment['kind'];
  previewUrl?: string;
  progress: number;
  status: 'processing' | 'uploading' | 'ready' | 'error';
  errorMsg?: string;
  attachment?: ChatAttachment;
  abortFn?: () => void;
}

export function ComposerAttachmentQueue({
  items,
  onRemove,
  onRetry,
}: {
  items: PendingUploadItem[];
  onRemove: (localId: string) => void;
  onRetry?: (localId: string) => void;
}) {
  if (items.length === 0) return null;

  return (
    <div className="flex items-center gap-2 overflow-x-auto pb-1">
      {items.map((item) => (
        <div
          key={item.localId}
          title={item.errorMsg || item.fileName}
          className={`relative flex items-center gap-2 rounded-xl border p-2 pr-8 shrink-0 max-w-[240px] ${
            item.status === 'error'
              ? 'border-rose-400 bg-rose-50/70 dark:bg-rose-950/30'
              : 'border-[var(--cmj-border)] bg-[var(--cmj-surface-muted)]'
          }`}
        >
          {item.previewUrl ? (
            <img
              src={item.previewUrl}
              alt={item.fileName}
              className="h-10 w-10 rounded-lg object-cover shrink-0"
            />
          ) : (
            <div className="h-10 w-10 rounded-lg bg-emerald-700/10 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
              {item.status === 'processing' ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Paperclip className="h-4 w-4" />
              )}
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold truncate">{item.fileName}</p>
            {item.status === 'error' ? (
              <div className="flex items-center gap-1.5 mt-0.5">
                <span className="text-[10px] font-semibold text-rose-600 dark:text-rose-400">
                  Error al subir
                </span>
                {item.file && onRetry && (
                  <button
                    type="button"
                    onClick={() => onRetry(item.localId)}
                    className="inline-flex items-center gap-0.5 rounded bg-rose-600 hover:bg-rose-700 text-white px-1.5 py-0.5 text-[10px] font-bold cursor-pointer"
                  >
                    <RotateCcw className="h-2.5 w-2.5" />
                    Reintentar
                  </button>
                )}
              </div>
            ) : (
              <p className="text-[10px] text-[var(--cmj-text-muted)] font-mono-num">
                {item.status === 'ready' ? formatBytes(item.fileSize) : `${item.progress}%`}
              </p>
            )}
            {(item.status === 'uploading' || item.status === 'processing') && (
              <div className="mt-1 h-1 w-full rounded-full bg-slate-300 dark:bg-slate-700 overflow-hidden">
                <div
                  className="h-full bg-emerald-600 transition-all"
                  style={{ width: `${item.progress}%` }}
                />
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => onRemove(item.localId)}
            aria-label="Quitar archivo"
            className="absolute top-1.5 right-1.5 h-6 w-6 rounded-full bg-slate-900/70 text-white flex items-center justify-center hover:bg-rose-600 cursor-pointer"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}
