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
  onPreview,
}: {
  attachment: ChatAttachment;
  isOwn?: boolean;
  onPreview?: (att: ChatAttachment) => void;
}) {
  const [downloading, setDownloading] = useState(false);

  if (attachment.kind === 'voice') {
    return (
      <VoicePlayer
        url={attachment.url}
        durationSec={attachment.durationSec}
        isOwn={isOwn}
      />
    );
  }

  if (attachment.kind === 'audio') {
    return (
      <VoicePlayer
        url={attachment.url}
        durationSec={attachment.durationSec}
        title={attachment.fileName}
        isOwn={isOwn}
      />
    );
  }

  if (attachment.kind === 'video') {
    return (
      <button
        type="button"
        onClick={() => onPreview?.(attachment)}
        className={`group flex items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors cursor-pointer max-w-[280px] ${
          isOwn
            ? 'bg-white/15 hover:bg-white/20 text-white'
            : 'bg-[var(--cmj-surface-muted)] hover:bg-slate-200/70 dark:hover:bg-slate-800 text-[var(--cmj-text)] border border-[var(--cmj-border)]'
        }`}
      >
        <div
          className={`h-10 w-10 rounded-xl flex items-center justify-center shrink-0 ${
            isOwn ? 'bg-white text-emerald-800' : 'bg-emerald-700 text-white'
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
      className={`flex items-center gap-2.5 rounded-xl px-3 py-2 max-w-[300px] ${
        isOwn
          ? 'bg-white/15 text-white'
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
              isOwn ? 'hover:bg-white/20' : 'hover:bg-slate-200 dark:hover:bg-slate-700'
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
            isOwn ? 'hover:bg-white/20' : 'hover:bg-slate-200 dark:hover:bg-slate-700'
          }`}
        >
          {downloading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Download className="h-4 w-4" />
          )}
        </button>
      </div>
    </div>
  );
}
