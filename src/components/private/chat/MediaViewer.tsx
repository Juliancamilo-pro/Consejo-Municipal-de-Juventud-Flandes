import React, { useEffect, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Loader2,
  Trash2,
  User,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { formatBytes } from '../../../lib/mediaProcessor';
import type { ChatAttachment } from '../../../types/cmj';
import { AudioPlayer } from '../../AudioPlayer';
import { downloadAuthorizedMedia, useAuthorizedMediaUrl } from './chatMediaCache';

export interface MediaCarouselItem {
  attachment: ChatAttachment;
  messageId: string;
  senderUid: string;
  senderType?: 'councilor' | 'citizen';
  senderName: string;
  senderRoleLabel: string;
}

export function MediaViewer({
  attachment,
  senderName,
  senderRoleLabel,
  canDelete = false,
  carouselItems,
  currentIndex = 0,
  onSelectIndex,
  onDelete,
  onViewProfile,
  onClose,
}: {
  attachment: ChatAttachment | null;
  senderName?: string;
  senderRoleLabel?: string;
  canDelete?: boolean;
  carouselItems?: MediaCarouselItem[];
  currentIndex?: number;
  onSelectIndex?: (idx: number) => void;
  onDelete?: () => void;
  onViewProfile?: () => void;
  onClose: () => void;
}) {
  const { src, loading, error } = useAuthorizedMediaUrl(attachment?.url);
  const [zoomLevel, setZoomLevel] = useState<1 | 1.5 | 2>(1);
  const [downloading, setDownloading] = useState(false);
  const [videoError, setVideoError] = useState(false);

  const totalItems = carouselItems?.length || 0;
  const hasPrev = totalItems > 1 && currentIndex > 0 && Boolean(onSelectIndex);
  const hasNext = totalItems > 1 && currentIndex < totalItems - 1 && Boolean(onSelectIndex);

  useEffect(() => {
    setZoomLevel(1);
    setVideoError(false);
  }, [attachment?.id]);

  useEffect(() => {
    if (!attachment) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      } else if (e.key === 'ArrowLeft' && hasPrev && onSelectIndex) {
        onSelectIndex(currentIndex - 1);
      } else if (e.key === 'ArrowRight' && hasNext && onSelectIndex) {
        onSelectIndex(currentIndex + 1);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [attachment, onClose, hasPrev, hasNext, currentIndex, onSelectIndex]);

  if (!attachment) return null;

  const handleDownload = async () => {
    setDownloading(true);
    try {
      await downloadAuthorizedMedia(attachment.url, attachment.fileName);
    } finally {
      setDownloading(false);
    }
  };

  const cycleZoom = () => {
    setZoomLevel((z) => (z === 1 ? 1.5 : z === 1.5 ? 2 : 1));
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Visor de ${attachment.fileName}`}
      onClick={onClose}
      className="fixed inset-0 z-50 bg-slate-950/92 backdrop-blur-sm flex flex-col"
    >
      {/* Top Bar */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex items-center justify-between gap-3 px-4 py-3 border-b border-white/10 text-white shrink-0"
      >
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <p className="text-sm font-bold truncate">{attachment.fileName}</p>
            {totalItems > 1 && (
              <span className="text-[11px] font-mono-num text-slate-300 bg-white/10 rounded-md px-1.5 py-0.5 shrink-0">
                {currentIndex + 1} / {totalItems}
              </span>
            )}
          </div>
          <div className="flex items-center gap-1.5 text-xs text-slate-300 font-mono-num truncate">
            {senderName && onViewProfile ? (
              <button
                type="button"
                onClick={onViewProfile}
                className="font-sans inline-flex items-center gap-1 text-emerald-300 hover:text-emerald-200 hover:underline cursor-pointer truncate"
                title={`Ver perfil de ${senderName}`}
              >
                <User className="h-3 w-3 shrink-0" />
                <span>{senderName}</span>
                {senderRoleLabel ? <span>· {senderRoleLabel}</span> : null}
              </button>
            ) : senderName ? (
              <span className="font-sans">
                {senderName}
                {senderRoleLabel ? ` · ${senderRoleLabel}` : ''}
              </span>
            ) : null}
            {senderName ? <span aria-hidden="true">·</span> : null}
            <span>{formatBytes(attachment.fileSize)}</span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {attachment.kind === 'image' && (
            <button
              type="button"
              onClick={cycleZoom}
              aria-label={zoomLevel > 1 ? 'Ajustar a pantalla' : 'Acercar imagen'}
              title={`Zoom (${zoomLevel}x)`}
              className="min-h-[40px] px-2.5 rounded-xl bg-white/10 hover:bg-white/20 flex items-center gap-1 text-xs font-mono-num cursor-pointer"
            >
              {zoomLevel === 2 ? <ZoomOut className="h-4 w-4" /> : <ZoomIn className="h-4 w-4" />}
              <span className="hidden sm:inline">{zoomLevel}x</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleDownload}
            disabled={downloading}
            aria-label="Descargar archivo"
            className="min-h-[40px] px-3 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
          >
            {downloading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
            <span className="hidden sm:inline">Descargar</span>
          </button>
          {canDelete && onDelete && (
            <button
              type="button"
              onClick={onDelete}
              aria-label="Eliminar archivo"
              title="Eliminar del chat"
              className="min-h-[40px] px-3 rounded-xl bg-rose-600/90 hover:bg-rose-600 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Trash2 className="h-4 w-4" />
              <span className="hidden sm:inline">Eliminar</span>
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar visor"
            className="min-h-[40px] min-w-[40px] rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
      </div>

      {/* Main Content */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative flex-1 flex items-center justify-center p-4 overflow-auto"
      >
        {hasPrev && onSelectIndex && (
          <button
            type="button"
            onClick={() => onSelectIndex(currentIndex - 1)}
            aria-label="Anterior"
            className="fixed left-3 sm:left-5 top-1/2 -translate-y-1/2 z-20 h-11 w-11 rounded-full bg-black/55 hover:bg-black/80 text-white border border-white/15 flex items-center justify-center cursor-pointer shadow-lg"
          >
            <ChevronLeft className="h-6 w-6" />
          </button>
        )}

        {hasNext && onSelectIndex && (
          <button
            type="button"
            onClick={() => onSelectIndex(currentIndex + 1)}
            aria-label="Siguiente"
            className="fixed right-3 sm:right-5 top-1/2 -translate-y-1/2 z-20 h-11 w-11 rounded-full bg-black/55 hover:bg-black/80 text-white border border-white/15 flex items-center justify-center cursor-pointer shadow-lg"
          >
            <ChevronRight className="h-6 w-6" />
          </button>
        )}

        {loading ? (
          <div className="flex flex-col items-center gap-2 text-white">
            <Loader2 className="h-8 w-8 animate-spin text-emerald-400" />
            <p className="text-xs text-slate-300">Cargando archivo protegido...</p>
          </div>
        ) : error || !src ? (
          <div className="rounded-2xl bg-slate-900 border border-slate-700 p-6 text-center text-white space-y-3 max-w-sm">
            <p className="text-sm font-semibold">No se pudo previsualizar este archivo.</p>
            <button
              type="button"
              onClick={handleDownload}
              className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-xs font-semibold cursor-pointer"
            >
              Descargar archivo
            </button>
          </div>
        ) : attachment.kind === 'image' ? (
          <img
            src={src}
            alt={attachment.fileName}
            onClick={cycleZoom}
            style={{ transform: zoomLevel > 1 ? `scale(${zoomLevel})` : undefined }}
            className={`rounded-xl shadow-2xl transition-transform duration-200 origin-center ${
              zoomLevel > 1 ? 'cursor-zoom-out' : 'max-w-full max-h-[82vh] object-contain cursor-zoom-in'
            }`}
          />
        ) : attachment.kind === 'video' ? (
          videoError ? (
            <div className="rounded-2xl bg-slate-900 border border-slate-700 p-6 text-center text-white space-y-3 max-w-sm">
              <p className="text-sm font-semibold">
                Este formato de video no se puede reproducir directamente en el navegador.
              </p>
              <button
                type="button"
                onClick={handleDownload}
                className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-xs font-semibold cursor-pointer"
              >
                Descargar video
              </button>
            </div>
          ) : (
            <video
              src={src}
              controls
              autoPlay
              playsInline
              onError={() => setVideoError(true)}
              className="max-w-full max-h-[82vh] rounded-xl shadow-2xl bg-black"
            />
          )
        ) : attachment.kind === 'audio' || attachment.kind === 'voice' ? (
          <div className="w-full max-w-md">
            <AudioPlayer
              src={src}
              title={attachment.fileName}
              mimeType={attachment.mimeType}
              durationSec={attachment.durationSec}
              variant="dark"
            />
          </div>
        ) : attachment.kind === 'pdf' ? (
          <iframe
            src={src}
            title={attachment.fileName}
            className="w-full max-w-4xl h-[82vh] rounded-xl bg-white shadow-2xl"
          />
        ) : (
          <div className="rounded-2xl bg-slate-900 border border-slate-700 p-6 text-center text-white space-y-3 max-w-sm">
            <p className="text-sm font-semibold truncate">{attachment.fileName}</p>
            <button
              type="button"
              onClick={handleDownload}
              className="px-4 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-600 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Download className="h-4 w-4" />
              Descargar archivo
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
