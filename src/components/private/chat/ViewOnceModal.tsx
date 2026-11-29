import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Download,
  EyeOff,
  FileArchive,
  FileSpreadsheet,
  FileText,
  Loader2,
  Lock,
  Music2,
  Presentation,
  X,
} from 'lucide-react';
import { formatBytes } from '../../../lib/mediaProcessor';
import type { ChatAttachment, ChatMessage } from '../../../types/cmj';
import { AvatarBadge } from '../../public/AvatarBadge';
import { fetchEphemeralMediaBlobUrl } from './chatMediaCache';
import { renderMessageBodyWithEmojis } from './cmjEmojis';

export interface ViewOnceModalPayload {
  message: ChatMessage;
  body: string;
  attachments: ChatAttachment[];
  mediaAccessToken?: string;
  openedAt: string;
}

interface LoadedAttachment {
  attachment: ChatAttachment;
  blobUrl?: string;
  textContent?: string;
  error?: string;
}

function appendVoToken(url: string, token?: string): string {
  if (!token) return url;
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}voToken=${encodeURIComponent(token)}`;
}

export function ViewOnceModal({
  data,
  onClose,
}: {
  data: ViewOnceModalPayload | null;
  onClose: () => void;
}) {
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<LoadedAttachment[]>([]);
  const [downloadedIds, setDownloadedIds] = useState<Record<string, boolean>>({});
  const blobUrlsRef = useRef<string[]>([]);

  const revokeAllBlobs = () => {
    for (const u of blobUrlsRef.current) {
      try {
        URL.revokeObjectURL(u);
      } catch {
        // ignore
      }
    }
    blobUrlsRef.current = [];
  };

  useEffect(() => {
    revokeAllBlobs();
    setDownloadedIds({});

    if (!data) {
      setItems([]);
      setLoading(false);
      return;
    }

    if (data.attachments.length === 0) {
      setItems([]);
      setLoading(false);
      return;
    }

    let active = true;
    setLoading(true);

    Promise.all(
      data.attachments.map(async (att): Promise<LoadedAttachment> => {
        try {
          const protectedUrl = appendVoToken(att.url, data.mediaAccessToken);
          const { objectUrl, blob } = await fetchEphemeralMediaBlobUrl(protectedUrl);
          blobUrlsRef.current.push(objectUrl);

          let textContent: string | undefined;
          if (att.kind === 'text' && blob.size <= 512 * 1024) {
            textContent = await blob.text();
          }
          return { attachment: att, blobUrl: objectUrl, textContent };
        } catch (err) {
          return {
            attachment: att,
            error: err instanceof Error ? err.message : 'No se pudo cargar el archivo único.',
          };
        }
      })
    )
      .then((loaded) => {
        if (!active) return;
        setItems(loaded);
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      revokeAllBlobs();
    };
  }, [data]);

  useEffect(() => {
    if (!data) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [data, onClose]);

  if (!data) return null;

  const { message, body } = data;

  const triggerSingleDownload = (item: LoadedAttachment) => {
    if (!item.blobUrl || downloadedIds[item.attachment.id]) return;
    const link = document.createElement('a');
    link.href = item.blobUrl;
    link.download = item.attachment.fileName || 'archivo';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setDownloadedIds((prev) => ({ ...prev, [item.attachment.id]: true }));
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Contenido para ver una vez"
      onContextMenu={(e) => e.preventDefault()}
      className="fixed inset-0 z-[70] bg-slate-950/92 backdrop-blur-md flex flex-col justify-between p-3 sm:p-5 select-none"
    >
      {/* Top Bar */}
      <div className="max-w-3xl w-full mx-auto flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-slate-900/90 px-4 py-3 text-white shadow-xl">
        <div className="flex items-center gap-3 min-w-0">
          <AvatarBadge
            name={message.senderName}
            photoUrl={message.senderPhotoUrl}
            thumbUrl={message.senderThumbUrl}
            accentColor={message.senderAccentColor}
            size="sm"
          />
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <p className="text-sm font-bold truncate">{message.senderName}</p>
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/20 border border-amber-400/40 px-2 py-0.5 text-[10px] font-bold text-amber-300 shrink-0">
                <span className="inline-flex h-3.5 w-3.5 items-center justify-center rounded-full border border-dashed border-amber-300 text-[9px] leading-none">
                  1
                </span>
                Ver una vez
              </span>
            </div>
            <p className="text-[11px] text-slate-300 truncate">{message.senderRoleLabel}</p>
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar vista única"
          className="min-h-[40px] min-w-[40px] rounded-xl bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer shrink-0"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Center Content */}
      <div className="max-w-3xl w-full mx-auto flex-1 my-3 overflow-y-auto flex flex-col justify-center space-y-3">
        <div className="flex items-center gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3.5 py-2 text-xs text-amber-200">
          <Lock className="h-4 w-4 text-amber-400 shrink-0" />
          <span>
            Este contenido es de una sola vista. Cuando cierres esta ventana expirará de forma permanente.
          </span>
        </div>

        {body && (
          <div className="rounded-2xl border border-white/15 bg-slate-900/95 p-5 text-white shadow-2xl">
            <p className="text-base leading-relaxed whitespace-pre-wrap break-words">
              {renderMessageBodyWithEmojis(body, {
                largeEmojiMode: false,
                isOwn: true,
              })}
            </p>
          </div>
        )}

        {loading && (
          <div className="rounded-2xl border border-white/10 bg-slate-900/80 p-10 flex flex-col items-center justify-center gap-3 text-slate-200">
            <Loader2 className="h-8 w-8 animate-spin text-amber-400" />
            <p className="text-xs">Descifrando contenido único...</p>
          </div>
        )}

        {!loading &&
          items.map((item) => {
            const { attachment: att, blobUrl, textContent, error } = item;

            if (error || !blobUrl) {
              return (
                <div
                  key={att.id}
                  className="rounded-2xl border border-rose-500/40 bg-rose-950/50 p-5 text-center text-rose-200 space-y-2"
                >
                  <AlertTriangle className="h-6 w-6 mx-auto text-rose-400" />
                  <p className="text-xs font-semibold">{error || 'Archivo no disponible'}</p>
                </div>
              );
            }

            if (att.kind === 'image') {
              return (
                <div
                  key={att.id}
                  className="rounded-2xl border border-white/10 bg-black/50 p-2 flex flex-col items-center"
                >
                  <img
                    src={blobUrl}
                    alt="Foto de una sola vista"
                    draggable={false}
                    className="max-h-[60vh] w-auto rounded-xl object-contain"
                  />
                </div>
              );
            }

            if (att.kind === 'video') {
              return (
                <div
                  key={att.id}
                  className="rounded-2xl border border-white/10 bg-black p-2"
                >
                  <video
                    src={blobUrl}
                    controls
                    autoPlay
                    controlsList="nodownload"
                    disablePictureInPicture
                    className="max-h-[60vh] w-full rounded-xl"
                  />
                </div>
              );
            }

            if (att.kind === 'voice' || att.kind === 'audio') {
              return (
                <div
                  key={att.id}
                  className="rounded-2xl border border-white/15 bg-slate-900/95 p-5 space-y-3 text-white"
                >
                  <div className="flex items-center gap-3">
                    <div className="h-11 w-11 rounded-2xl bg-amber-500/20 text-amber-300 flex items-center justify-center shrink-0">
                      <Music2 className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-bold truncate">
                        {att.kind === 'voice' ? 'Nota de voz (1 sola vista)' : att.fileName}
                      </p>
                      <p className="text-[11px] text-slate-400 font-mono-num">
                        {formatBytes(att.fileSize)}
                        {att.durationSec ? ` · ${att.durationSec}s` : ''}
                      </p>
                    </div>
                  </div>
                  <audio
                    src={blobUrl}
                    controls
                    autoPlay
                    controlsList="nodownload"
                    className="w-full"
                  />
                </div>
              );
            }

            if (att.kind === 'pdf') {
              return (
                <div
                  key={att.id}
                  className="rounded-2xl border border-white/15 bg-slate-900/95 p-3 space-y-2.5 text-white"
                >
                  <div className="flex items-center justify-between gap-2 px-1">
                    <div className="flex items-center gap-2 min-w-0">
                      <FileText className="h-4 w-4 text-rose-400 shrink-0" />
                      <span className="text-xs font-bold truncate">{att.fileName}</span>
                      <span className="text-[11px] text-slate-400 font-mono-num shrink-0">
                        {formatBytes(att.fileSize)}
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={Boolean(downloadedIds[att.id])}
                      onClick={() => triggerSingleDownload(item)}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 hover:bg-white/20 disabled:opacity-40 px-3 py-1.5 text-[11px] font-semibold cursor-pointer shrink-0"
                    >
                      <Download className="h-3.5 w-3.5" />
                      {downloadedIds[att.id] ? 'Descargado' : 'Guardar (1 vez)'}
                    </button>
                  </div>
                  <iframe
                    src={`${blobUrl}#toolbar=0&navpanes=0`}
                    title={att.fileName}
                    className="w-full h-[58vh] rounded-xl bg-white border border-white/10"
                  />
                </div>
              );
            }

            if (att.kind === 'text' && textContent !== undefined) {
              return (
                <div
                  key={att.id}
                  className="rounded-2xl border border-white/15 bg-slate-900/95 p-4 space-y-2 text-white"
                >
                  <div className="flex items-center justify-between gap-2 border-b border-white/10 pb-2">
                    <span className="text-xs font-bold truncate">{att.fileName}</span>
                    <span className="text-[11px] text-slate-400 font-mono-num">
                      {formatBytes(att.fileSize)}
                    </span>
                  </div>
                  <pre className="text-xs text-slate-200 whitespace-pre-wrap break-words max-h-[55vh] overflow-y-auto font-sans">
                    {textContent}
                  </pre>
                </div>
              );
            }

            const DocIcon =
              att.kind === 'excel'
                ? FileSpreadsheet
                : att.kind === 'powerpoint'
                ? Presentation
                : att.kind === 'zip'
                ? FileArchive
                : FileText;

            return (
              <div
                key={att.id}
                className="rounded-2xl border border-white/15 bg-slate-900/95 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-white"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <div className="h-12 w-12 rounded-2xl bg-blue-500/20 text-blue-300 flex items-center justify-center shrink-0">
                    <DocIcon className="h-6 w-6" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-bold truncate">{att.fileName}</p>
                    <p className="text-xs text-slate-400 font-mono-num">
                      {formatBytes(att.fileSize)} · Documento único
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={Boolean(downloadedIds[att.id])}
                  onClick={() => triggerSingleDownload(item)}
                  className="inline-flex items-center justify-center gap-2 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:bg-slate-700 disabled:text-slate-400 text-white px-4 py-2.5 text-xs font-bold cursor-pointer shrink-0"
                >
                  <Download className="h-4 w-4" />
                  {downloadedIds[att.id] ? 'Descarga realizada' : 'Descargar archivo (1 vez)'}
                </button>
              </div>
            );
          })}
      </div>

      {/* Bottom Action */}
      <div className="max-w-3xl w-full mx-auto flex justify-center pt-1">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-2 rounded-xl bg-white text-slate-900 hover:bg-slate-200 px-5 py-2.5 text-xs font-extrabold cursor-pointer shadow-lg"
        >
          <EyeOff className="h-4 w-4" />
          Cerrar y expirar contenido
        </button>
      </div>
    </div>
  );
}
