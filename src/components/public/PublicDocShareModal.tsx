import React, { useEffect, useState } from 'react';
import { CalendarClock, Download, FileText, ShieldCheck, X } from 'lucide-react';
import { resolveApiUrl } from '../../lib/apiClient';
import { formatBytes } from '../../lib/mediaProcessor';

interface PublicDocShareResponse {
  ok: boolean;
  allowDownload: boolean;
  expiresAt?: string;
  document: {
    id: string;
    title: string;
    description?: string;
    category: string;
    version: number;
    fileName: string;
    mimeType?: string;
    fileSize?: number;
    fileUrl: string;
  };
}

export function PublicDocShareModal() {
  const [token, setToken] = useState<string | null>(() => {
    if (typeof window === 'undefined') return null;
    return new URLSearchParams(window.location.search).get('docShare');
  });
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [payload, setPayload] = useState<PublicDocShareResponse | null>(null);

  useEffect(() => {
    if (!token) return;
    let active = true;
    setLoading(true);
    setErrorMsg('');
    fetch(resolveApiUrl(`/api/public/doc-share/${encodeURIComponent(token)}`))
      .then(async (res) => {
        const body = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(body?.error || 'No fue posible consultar este documento compartido.');
        }
        return body as PublicDocShareResponse;
      })
      .then((data) => {
        if (active) setPayload(data);
      })
      .catch((err) => {
        if (active) setErrorMsg(err instanceof Error ? err.message : 'Enlace inválido o expirado.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  if (!token) return null;

  const handleClose = () => {
    setToken(null);
    setPayload(null);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.delete('docShare');
      window.history.replaceState({}, '', url.pathname + url.search + url.hash);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Documento compartido CMJ Flandes"
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-xl space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <FileText className="h-5 w-5" />
            </div>
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                Archivo Institucional Compartido
              </p>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">
                Consejo Municipal de Juventudes de Flandes
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label="Cerrar"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {loading && (
          <p className="py-6 text-center text-xs text-slate-500">
            Validando enlace y cargando información del documento...
          </p>
        )}

        {!loading && errorMsg && (
          <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 p-4 text-xs text-rose-700 dark:text-rose-300">
            {errorMsg}
          </div>
        )}

        {!loading && payload && (
          <div className="space-y-4">
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950 p-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold text-slate-500">
                <span>{payload.document.category}</span>
                <span className="font-mono-num">Versión {payload.document.version}</span>
              </div>
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                {payload.document.title}
              </h4>
              {payload.document.description && (
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {payload.document.description}
                </p>
              )}
              <div className="pt-2 border-t border-slate-200/70 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                <span className="truncate">{payload.document.fileName}</span>
                {payload.document.fileSize ? (
                  <span className="font-mono-num">{formatBytes(payload.document.fileSize)}</span>
                ) : null}
              </div>
            </div>

            {payload.expiresAt && (
              <p className="text-[11px] text-slate-500 inline-flex items-center gap-1.5">
                <CalendarClock className="h-3.5 w-3.5 text-amber-600" />
                Enlace temporal vigente hasta{' '}
                <span className="font-mono-num">
                  {new Date(payload.expiresAt).toLocaleString('es-CO')}
                </span>
              </p>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <span className="text-[11px] text-emerald-700 dark:text-emerald-400 inline-flex items-center gap-1 font-medium">
                <ShieldCheck className="h-3.5 w-3.5" /> Acceso verificado CMJ
              </span>

              <div className="flex items-center gap-2">
                {payload.allowDownload && (
                  <a
                    href={resolveApiUrl(payload.document.fileUrl)}
                    download={payload.document.fileName}
                    className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white px-4 py-2 text-xs font-semibold"
                  >
                    <Download className="h-3.5 w-3.5" /> Descargar archivo
                  </a>
                )}
                <button
                  type="button"
                  onClick={handleClose}
                  className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold cursor-pointer"
                >
                  Cerrar
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
