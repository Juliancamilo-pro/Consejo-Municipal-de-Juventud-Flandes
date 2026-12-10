import React from 'react';
import {
  FileArchive,
  FileSpreadsheet,
  FileText,
  Film,
  Loader2,
  Music2,
  Paperclip,
  Presentation,
  RotateCcw,
  X,
} from 'lucide-react';
import { formatBytes } from '../../../lib/formatters';
import type { ChatAttachment } from '../../../types/cmj';
import { AudioPlayer } from '../../AudioPlayer';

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

function renderKindIcon(kind: ChatAttachment['kind']) {
  switch (kind) {
    case 'audio':
    case 'voice':
      return <Music2 className="h-4 w-4" />;
    case 'video':
      return <Film className="h-4 w-4" />;
    case 'pdf':
    case 'word':
    case 'text':
      return <FileText className="h-4 w-4" />;
    case 'excel':
      return <FileSpreadsheet className="h-4 w-4" />;
    case 'powerpoint':
      return <Presentation className="h-4 w-4" />;
    case 'zip':
      return <FileArchive className="h-4 w-4" />;
    default:
      return <Paperclip className="h-4 w-4" />;
  }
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
    <div className="flex items-stretch gap-2 overflow-x-auto pb-1.5">
      {items.map((item) => {
        const isAudioCard = item.kind === 'audio' && Boolean(item.previewUrl);

        return (
          <div
            key={item.localId}
            title={item.errorMsg || item.fileName}
            className={`relative flex flex-col gap-1.5 rounded-2xl border p-2 pr-8 shrink-0 ${
              isAudioCard ? 'min-w-[240px] max-w-[300px]' : 'max-w-[240px]'
            } ${
              item.status === 'error'
                ? 'border-rose-400 bg-rose-50/70 dark:bg-rose-950/30'
                : 'border-[var(--cmj-border)] bg-[var(--cmj-surface-muted)]'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              {item.kind === 'image' && item.previewUrl ? (
                <img
                  src={item.previewUrl}
                  alt={item.fileName}
                  className="h-10 w-10 rounded-lg object-cover shrink-0"
                />
              ) : item.kind === 'video' && item.previewUrl ? (
                <video
                  src={item.previewUrl}
                  muted
                  playsInline
                  className="h-10 w-10 rounded-lg object-cover bg-black shrink-0"
                />
              ) : (
                <div className="h-10 w-10 rounded-lg bg-[var(--cmj-accent)]/12 text-[var(--cmj-accent)] flex items-center justify-center shrink-0">
                  {item.status === 'processing' ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    renderKindIcon(item.kind)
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
                      className="h-full bg-[var(--cmj-accent)] transition-all"
                      style={{ width: `${item.progress}%` }}
                    />
                  </div>
                )}
              </div>
            </div>

            {isAudioCard && item.previewUrl && (
              <AudioPlayer
                src={item.previewUrl}
                mimeType={item.file?.type}
                variant="surface"
                className="!p-2 !rounded-xl"
              />
            )}

            <button
              type="button"
              onClick={() => onRemove(item.localId)}
              aria-label="Quitar archivo"
              className="absolute top-1.5 right-1.5 h-6 w-6 rounded-full bg-slate-900/75 text-white flex items-center justify-center hover:bg-rose-600 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
