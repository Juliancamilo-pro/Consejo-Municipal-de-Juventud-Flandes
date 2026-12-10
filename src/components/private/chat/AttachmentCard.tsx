import React, { useState } from 'react';
import {
  Download,
  Eye,
  FileArchive,
  FileCode2,
  FileSpreadsheet,
  FileText,
  Film,
  Loader2,
  Play,
  Presentation,
  Trash2,
} from 'lucide-react';
import { formatBytes } from '../../../lib/mediaProcessor';
import type { ChatAttachment } from '../../../types/cmj';
import { downloadAuthorizedMedia } from './chatMediaCache';
import { VoicePlayer } from './VoiceRecorder';

function getDocBadge(kind: ChatAttachment['kind']): {
  label: string;
  bgClass: string;
  icon: React.ReactNode;
} {
  switch (kind) {
    case 'pdf':
      return {
        label: 'PDF',
        bgClass: 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300',
        icon: <FileText className="h-5 w-5" />,
      };
    case 'word':
      return {
        label: 'Word',
        bgClass: 'bg-blue-100 text-blue-700 dark:bg-blue-950/60 dark:text-blue-300',
        icon: <FileText className="h-5 w-5" />,
      };
    case 'excel':
      return {
        label: 'Excel',
        bgClass: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
        icon: <FileSpreadsheet className="h-5 w-5" />,
      };
    case 'powerpoint':
      return {
        label: 'Presentación',
        bgClass: 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300',
        icon: <Presentation className="h-5 w-5" />,
      };
    case 'zip':
      return {
        label: 'Comprimido',
        bgClass: 'bg-purple-100 text-purple-700 dark:bg-purple-950/60 dark:text-purple-300',
        icon: <FileArchive className="h-5 w-5" />,
      };
    case 'text':
      return {
        label: 'Texto',
        bgClass: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
        icon: <FileCode2 className="h-5 w-5" />,
      };
    default:
      return {
        label: 'Archivo',
        bgClass: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
        icon: <FileText className="h-5 w-5" />,
      };
  }
}

export function AttachmentCard({
  attachment,
  isOwn = false,
  canDelete = false,
  onPreview,
  onDelete,
}: {
  attachment: ChatAttachment;
  isOwn?: boolean;
  canDelete?: boolean;
  onPreview?: (att: ChatAttachment) => void;
  onDelete?: (att: ChatAttachment) => void;
}) {
  const [downloading, setDownloading] = useState(false);

  if (attachment.kind === 'voice' || attachment.kind === 'audio') {
    return (
      <div className="flex items-center gap-1.5 max-w-full">
        <VoicePlayer
          url={attachment.url}
          durationSec={attachment.durationSec}
          title={attachment.kind === 'audio' ? attachment.fileName : undefined}
          isOwn={isOwn}
        />
        {canDelete && onDelete && (
          <button
            type="button"
            onClick={() => onDelete(attachment)}
            title={attachment.kind === 'voice' ? 'Eliminar nota de voz' : 'Eliminar audio'}
            aria-label={attachment.kind === 'voice' ? 'Eliminar nota de voz' : 'Eliminar audio'}
            className={`min-h-[36px] min-w-[36px] rounded-xl flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
              isOwn
                ? 'bg-[var(--cmj-accent-contrast)]/15 hover:bg-rose-500 text-[var(--cmj-accent-contrast)] hover:text-white'
                : 'border border-[var(--cmj-border)] bg-[var(--cmj-surface-muted)] text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40'
            }`}
          >
            <Trash2 className="h-4 w-4" />
          </button>
        )}
      </div>
    );
  }

  if (attachment.kind === 'video') {
    return (
      <div className="flex items-center gap-1.5 max-w-[320px]">
        <button
          type="button"
          onClick={() => onPreview?.(attachment)}
          className={`group flex-1 min-w-0 flex items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors cursor-pointer ${
            isOwn
              ? 'bg-[var(--cmj-accent-contrast)]/12 hover:bg-[var(--cmj-accent-contrast)]/20 text-[var(--cmj-accent-contrast)] border border-[var(--cmj-accent-contrast)]/20'
              : 'bg-[var(--cmj-surface-muted)] hover:bg-slate-200/70 dark:hover:bg-slate-800 text-[var(--cmj-text)] border border-[var(--cmj-border)]'
          }`}
        >
          <div
            className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 ${
              isOwn
                ? 'bg-[var(--cmj-accent-contrast)] text-[var(--cmj-accent)]'
                : 'bg-[var(--cmj-accent)] text-[var(--cmj-accent-contrast)]'
            }`}
          >
            <Play className="h-4 w-4 ml-0.5" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold truncate">{attachment.fileName}</p>
            <p className="text-[11px] opacity-80 flex items-center gap-1 font-mono-num">
              <Film className="h-3 w-3 shrink-0" />
              <span>Video</span>
              <span aria-hidden="true">·</span>
              <span>{formatBytes(attachment.fileSize)}</span>
            </p>
          </div>
        </button>
        {canDelete && onDelete && (
          <button
            type="button"
            onClick={() => onDelete(attachment)}
            title="Eliminar video"
            aria-label="Eliminar video"
            className={`min-h-[36px] min-w-[36px] rounded-xl flex items-center justify-center shrink-0 cursor-pointer transition-colors ${
              isOwn
                ? 'bg-[var(--cmj-accent-contrast)]/15 hover:bg-rose-500 text-[var(--cmj-accent-contrast)] hover:text-white'
                : 'border border-[var(--cmj-border)] bg-[var(--cmj-surface-muted)] text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40'
            }`}
          >
            <Trash2 className="h-4 w-4" />
          </button>
        )}
      </div>
    );
  }

  const badge = getDocBadge(attachment.kind);

  const handleDownload = async () => {
    setDownloading(true);
    try {
      await downloadAuthorizedMedia(attachment.url, attachment.fileName);
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div
      className={`flex items-center gap-2.5 rounded-xl px-3 py-2 max-w-[320px] ${
        isOwn
          ? 'bg-[var(--cmj-accent-contrast)]/12 text-[var(--cmj-accent-contrast)] border border-[var(--cmj-accent-contrast)]/20'
          : 'bg-[var(--cmj-surface-muted)] text-[var(--cmj-text)] border border-[var(--cmj-border)]'
      }`}
    >
      <div className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 ${badge.bgClass}`}>
        {badge.icon}
      </div>

      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold truncate" title={attachment.fileName}>
          {attachment.fileName}
        </p>
        <p className="text-[11px] opacity-80 font-mono-num">
          {badge.label} · {formatBytes(attachment.fileSize)}
        </p>
      </div>

      <div className="flex items-center gap-1 shrink-0">
        {attachment.kind === 'pdf' && onPreview && (
          <button
            type="button"
            onClick={() => onPreview(attachment)}
            title="Vista previa PDF"
            aria-label="Vista previa PDF"
            className={`h-8 w-8 rounded-lg flex items-center justify-center cursor-pointer ${
              isOwn ? 'hover:bg-[var(--cmj-accent-contrast)]/18' : 'hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            <Eye className="h-4 w-4" />
          </button>
        )}
        <button
          type="button"
          onClick={handleDownload}
          disabled={downloading}
          title="Descargar archivo"
          aria-label="Descargar archivo"
          className={`h-8 w-8 rounded-lg flex items-center justify-center cursor-pointer disabled:opacity-50 ${
            isOwn ? 'hover:bg-[var(--cmj-accent-contrast)]/18' : 'hover:bg-slate-200 dark:hover:bg-slate-700'
          }`}
        >
          {downloading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Download className="h-4 w-4" />
          )}
        </button>
        {canDelete && onDelete && (
          <button
            type="button"
            onClick={() => onDelete(attachment)}
            title="Eliminar archivo"
            aria-label="Eliminar archivo"
            className={`h-8 w-8 rounded-lg flex items-center justify-center cursor-pointer transition-colors ${
              isOwn
                ? 'hover:bg-rose-500 text-[var(--cmj-accent-contrast)] hover:text-white'
                : 'text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40'
            }`}
          >
            <Trash2 className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
}
