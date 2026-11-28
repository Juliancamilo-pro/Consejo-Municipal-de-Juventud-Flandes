import React, { useEffect, useState } from 'react';
import { Download, Loader2, Trash2, User, X, ZoomIn, ZoomOut } from 'lucide-react';
import { formatBytes } from '../../../lib/mediaProcessor';
import type { ChatAttachment } from '../../../types/cmj';
import { downloadAuthorizedMedia, useAuthorizedMediaUrl } from './chatMediaCache';

export function MediaViewer({
  attachment,
  senderName,
  senderRoleLabel,
  canDelete = false,
  onDelete,
  onViewProfile,
  onClose,
}: {
  attachment: ChatAttachment | null;
  senderName?: string;
  senderRoleLabel?: string;
  canDelete?: boolean;
  onDelete?: () => void;
  onViewProfile?: () => void;
  onClose: () => void;
}) {
  const { src, loading, error } = useAuthorizedMediaUrl(attachment?.url);
  const [zoomed, setZoomed] = useState(false);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    setZoomed(false);
  }, [attachment?.id]);

  useEffect(() => {
    if (!attachment) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [attachment, onClose]);

  if (!attachment) return null;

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
      role="dialog"
      aria-modal="true"
      aria-label={`Visor de ${attachment.fileName}`}
      onClick={onClose}
      className="fixed inset-0 z-50 bg-slate-950/90 backdrop-blur-sm flex flex-col"
    >
      {/* Top Bar */}
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex items-center justify-between gap-3 px-4 py-3 border-b border-white/10 text-white shrink-0"
      >
        <div className="min-w-0">
          <p className="text-sm font-bold truncate">{attachment.fileName}</p>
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
              onClick={() => setZoomed((z) => !z)}
              aria-label={zoomed ? 'Ajustar a pantalla' : 'Acercar imagen'}
              className="min-h-[40px] min-w-[40px] rounded-xl bg-white/10 hover:bg-white/20 flex items-center justify-center cursor-pointer"
            >
              {zoomed ? <ZoomOut className="h-4 w-4" /> : <ZoomIn className="h-4 w-4" />}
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
        className="flex-1 flex items-center justify-center p-4 overflow-auto"
      >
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
            onClick={() => setZoomed((z) => !z)}
            className={`rounded-xl shadow-2xl transition-transform duration-200 cursor-zoom-in ${
              zoomed ? 'max-w-none max-h-none scale-125 cursor-zoom-out' : 'max-w-full max-h-[82vh] object-contain'
            }`}
          />
        ) : attachment.kind === 'video' ? (
          <video
            src={src}
            controls
            autoPlay
            playsInline
            className="max-w-full max-h-[82vh] rounded-xl shadow-2xl bg-black"
          />
        ) : attachment.kind === 'pdf' ? (
          <iframe
            src={src}
            title={attachment.fileName}
            className="w-full max-w-4xl h-[82vh] rounded-xl bg-white shadow-2xl"
          />
        ) : null}
      </div>
    </div>
  );
}
