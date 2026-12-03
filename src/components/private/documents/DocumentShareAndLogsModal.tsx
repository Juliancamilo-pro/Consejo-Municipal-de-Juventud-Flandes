import React, { useEffect, useMemo, useState } from 'react';
import { Copy, History, Link2, ShieldOff } from 'lucide-react';
import { ApiRequestError, apiRequest, resolveApiUrl } from '../../../lib/apiClient';
import type {
  DocumentAccessLogEntry,
  DocumentShareLink,
  PortalDocument,
} from '../../../types/cmj';
import { useToast } from '../../ToastProvider';
import { ResponsiveModal } from '../../ui/DataTableUI';

export function DocumentShareAndLogsModal({
  doc,
  shares,
  initialTab = 'share',
  canShare,
  onClose,
}: {
  doc: PortalDocument | null;
  shares: DocumentShareLink[];
  initialTab?: 'share' | 'logs';
  canShare: boolean;
  onClose: () => void;
}) {
  const { showToast } = useToast();
  const [tab, setTab] = useState<'share' | 'logs'>(initialTab);
  const [expiresInDays, setExpiresInDays] = useState(7);
  const [maxViews, setMaxViews] = useState(0);
  const [allowDownload, setAllowDownload] = useState(true);
  const [creating, setCreating] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  const [logs, setLogs] = useState<DocumentAccessLogEntry[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab, doc?.id]);

  useEffect(() => {
    if (!doc || tab !== 'logs') return;
    let active = true;
    setLoadingLogs(true);
    apiRequest<{ logs: DocumentAccessLogEntry[] }>(
      `/api/documents/${encodeURIComponent(doc.id)}/logs`,
      { skipRefresh: true }
    )
      .then((res) => {
        if (active) setLogs(res.logs || []);
      })
      .catch(() => {
        if (active) setLogs([]);
      })
      .finally(() => {
        if (active) setLoadingLogs(false);
      });
    return () => {
      active = false;
    };
  }, [doc, tab]);

  const docShares = useMemo(
    () => (doc ? shares.filter((s) => s.documentId === doc.id) : []),
    [shares, doc]
  );

  const handleCreateShare = async () => {
    if (!doc) return;
    setCreating(true);
    try {
      const res = await apiRequest<{ ok: boolean; share: DocumentShareLink }>(
        `/api/documents/${encodeURIComponent(doc.id)}/share`,
        {
          method: 'POST',
          body: { expiresInDays, maxViews, allowDownload },
        }
      );
      const url = `${window.location.origin}/?docShare=${encodeURIComponent(res.share.token)}`;
      await navigator.clipboard?.writeText(url).catch(() => undefined);
      showToast('Enlace temporal creado y copiado al portapapeles', 'success');
    } catch (err) {
      const msg =
        err instanceof ApiRequestError ? err.message : 'No se pudo generar el enlace temporal';
      showToast(msg, 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleRevoke = async (shareId: string) => {
    setRevokingId(shareId);
    try {
      await apiRequest(`/api/document-shares/${encodeURIComponent(shareId)}`, {
        method: 'DELETE',
      });
      showToast('Enlace revocado', 'info');
    } catch (err) {
      const msg = err instanceof ApiRequestError ? err.message : 'No se pudo revocar el enlace';
      showToast(msg, 'error');
    } finally {
      setRevokingId(null);
    }
  };

  const copyShareUrl = async (token: string, kind: 'viewer' | 'file') => {
    const url =
      kind === 'viewer'
        ? `${window.location.origin}/?docShare=${encodeURIComponent(token)}`
        : resolveApiUrl(`/api/public/doc-share/${encodeURIComponent(token)}/file`);
    try {
      await navigator.clipboard.writeText(url);
      showToast(
        kind === 'viewer' ? 'Enlace de vista copiado' : 'Enlace de descarga directa copiado',
        'success'
      );
    } catch {
      showToast('No fue posible copiar automáticamente', 'info');
    }
  };

  return (
    <ResponsiveModal
      open={Boolean(doc)}
      title={doc?.title || 'Compartir y trazabilidad'}
      subtitle={doc ? `${doc.fileName} · ${doc.viewCount || 0} vistas · ${doc.downloadCount || 0} descargas` : undefined}
      maxWidthClass="sm:max-w-xl"
      onClose={onClose}
    >
      {doc && (
        <div className="space-y-4 text-xs">
          <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 gap-1">
            <button
              type="button"
              onClick={() => setTab('share')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold cursor-pointer ${
                tab === 'share'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <Link2 className="h-3.5 w-3.5" /> Enlaces Temporales ({docShares.filter((s) => !s.revokedAt).length})
            </button>
            <button
              type="button"
              onClick={() => setTab('logs')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-semibold cursor-pointer ${
                tab === 'logs'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              <History className="h-3.5 w-3.5" /> Trazabilidad de Accesos
            </button>
          </div>

          {tab === 'share' && (
            <div className="space-y-4">
              {canShare && (
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                  <p className="font-bold text-slate-900 dark:text-white">
                    Generar enlace externo temporal
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">Vigencia (días)</label>
                      <input
                        type="number"
                        min={1}
                        max={90}
                        value={expiresInDays}
                        onChange={(e) => setExpiresInDays(Number(e.target.value) || 7)}
                        className="w-full min-h-[36px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 font-mono-num"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-slate-500 mb-1">
                        Máx. vistas (0 = ilimitado)
                      </label>
                      <input
                        type="number"
                        min={0}
                        max={500}
                        value={maxViews}
                        onChange={(e) => setMaxViews(Math.max(0, Number(e.target.value) || 0))}
                        className="w-full min-h-[36px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 font-mono-num"
                      />
                    </div>
                    <div className="flex items-end">
                      <label className="flex items-center gap-2 min-h-[36px] cursor-pointer">
                        <input
                          type="checkbox"
                          checked={allowDownload}
                          onChange={(e) => setAllowDownload(e.target.checked)}
                          className="rounded border-slate-300 text-emerald-700"
                        />
                        <span>Permitir descarga</span>
                      </label>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={creating}
                    onClick={handleCreateShare}
                    className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-3.5 py-1.5 font-semibold text-white cursor-pointer disabled:opacity-60"
                  >
                    <Link2 className="h-3.5 w-3.5" />
                    {creating ? 'Generando...' : 'Crear y copiar enlace temporal'}
                  </button>
                </div>
              )}

              <div className="space-y-2">
                {docShares.length === 0 ? (
                  <p className="text-slate-500 text-center py-4">
                    Este documento no tiene enlaces temporales creados.
                  </p>
                ) : (
                  docShares.map((s) => {
                    const expired = Boolean(s.expiresAt && Date.parse(s.expiresAt) < Date.now());
                    const exhausted = s.maxViews > 0 && s.viewCount >= s.maxViews;
                    const active = !s.revokedAt && !expired && !exhausted;
                    return (
                      <div
                        key={s.id}
                        className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div className="min-w-0 space-y-0.5">
                          <p className="font-semibold text-slate-900 dark:text-white">
                            {s.revokedAt
                              ? 'Revocado'
                              : expired
                              ? 'Expirado'
                              : exhausted
                              ? 'Límite alcanzado'
                              : 'Activo'}{' '}
                            ·{' '}
                            <span className="font-mono-num">
                              {s.viewCount}
                              {s.maxViews > 0 ? `/${s.maxViews}` : ''} vistas
                            </span>
                          </p>
                          <p className="text-[11px] text-slate-500 font-mono-num">
                            Expira: {new Date(s.expiresAt).toLocaleDateString('es-CO')} · Por {s.createdByName}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                          {active && (
                            <>
                              <button
                                type="button"
                                onClick={() => void copyShareUrl(s.token, 'viewer')}
                                className="min-h-[32px] inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 font-semibold cursor-pointer"
                              >
                                <Copy className="h-3 w-3" /> Enlace
                              </button>
                              {s.allowDownload && (
                                <button
                                  type="button"
                                  onClick={() => void copyShareUrl(s.token, 'file')}
                                  className="min-h-[32px] inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 font-semibold cursor-pointer"
                                >
                                  <Copy className="h-3 w-3" /> Descarga
                                </button>
                              )}
                              {canShare && (
                                <button
                                  type="button"
                                  disabled={revokingId === s.id}
                                  onClick={() => void handleRevoke(s.id)}
                                  className="min-h-[32px] inline-flex items-center gap-1 rounded-lg border border-rose-200 dark:border-rose-900 text-rose-600 px-2.5 py-1 font-semibold cursor-pointer"
                                >
                                  <ShieldOff className="h-3 w-3" /> Revocar
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}

          {tab === 'logs' && (
            <div className="space-y-2 max-h-72 overflow-y-auto">
              {loadingLogs ? (
                <p className="text-slate-500 text-center py-6">Cargando trazabilidad...</p>
              ) : logs.length === 0 ? (
                <p className="text-slate-500 text-center py-6">
                  Sin accesos ni descargas registradas todavía.
                </p>
              ) : (
                logs.map((l) => (
                  <div
                    key={l.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 dark:text-white truncate">
                        {l.actorName || 'Usuario CMJ'}
                      </p>
                      <p className="text-[11px] text-slate-500 capitalize">
                        {l.action.replace(/_/g, ' ')}
                      </p>
                    </div>
                    <span className="font-mono-num text-[11px] text-slate-500 shrink-0">
                      {l.createdAt
                        ? new Date(String(l.createdAt)).toLocaleString('es-CO', {
                            dateStyle: 'short',
                            timeStyle: 'short',
                          })
                        : '—'}
                    </span>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}
    </ResponsiveModal>
  );
}
