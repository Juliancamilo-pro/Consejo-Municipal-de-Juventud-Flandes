import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Eye,
  EyeOff,
  Heart,
  MessageSquare,
  RefreshCw,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import { ApiRequestError, apiRequest } from '../../../lib/apiClient';
import type {
  ActaCommentActorType,
  ActaCommentReportItem,
  ActaEngagementStatsResponse,
  ActaPublicCommentStatus,
} from '../../../types/cmj';
import { useToast } from '../../ToastProvider';
import { SkeletonBlock } from '../../ui/AnimatedPrimitives';

interface ModerationCommentRow {
  id: string;
  actaId: string;
  actaConsecutive: string;
  actaTitle: string;
  parentId: string;
  authorType: ActaCommentActorType;
  authorUid: string;
  authorName: string;
  authorRoleBadge: string;
  body: string;
  status: ActaPublicCommentStatus;
  reportsCount: number;
  createdAt: string;
}

export function ActaModerationAndStatsPanel({
  selectedActaId,
  selectedActaConsecutive,
  canModerate,
}: {
  selectedActaId?: string;
  selectedActaConsecutive?: string;
  canModerate: boolean;
}) {
  const { showToast } = useToast();
  const [stats, setStats] = useState<ActaEngagementStatsResponse | null>(null);
  const [loadingStats, setLoadingStats] = useState(false);

  const [reports, setReports] = useState<ActaCommentReportItem[]>([]);
  const [comments, setComments] = useState<ModerationCommentRow[]>([]);
  const [loadingMod, setLoadingMod] = useState(false);
  const [modTab, setModTab] = useState<'pendientes' | 'todos_reportes' | 'comentarios'>('pendientes');
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadStats = useCallback(async () => {
    if (!selectedActaId) return;
    setLoadingStats(true);
    try {
      const res = await apiRequest<{ ok: boolean; stats: ActaEngagementStatsResponse }>(
        `/api/actas/${encodeURIComponent(selectedActaId)}/engagement-stats`,
        { skipRefresh: true }
      );
      setStats(res.stats);
    } catch {
      setStats(null);
    } finally {
      setLoadingStats(false);
    }
  }, [selectedActaId]);

  const loadModeration = useCallback(async () => {
    if (!canModerate) return;
    setLoadingMod(true);
    try {
      const res = await apiRequest<{
        ok: boolean;
        reports: ActaCommentReportItem[];
        comments: ModerationCommentRow[];
      }>('/api/actas/moderation/comments', { skipRefresh: true });
      setReports(res.reports || []);
      setComments(res.comments || []);
    } catch {
      // ignore
    } finally {
      setLoadingMod(false);
    }
  }, [canModerate]);

  useEffect(() => {
    void loadStats();
  }, [loadStats]);

  useEffect(() => {
    void loadModeration();
  }, [loadModeration]);

  const handleModerate = async (
    commentId: string,
    action: 'ocultar' | 'restaurar' | 'eliminar' | 'descartar_reportes'
  ) => {
    setBusyId(commentId);
    try {
      await apiRequest(`/api/actas/moderation/comments/${encodeURIComponent(commentId)}`, {
        method: 'PATCH',
        body: { action },
      });
      showToast(
        action === 'ocultar'
          ? 'Comentario ocultado del portal público.'
          : action === 'restaurar'
            ? 'Comentario restaurado como visible.'
            : action === 'eliminar'
              ? 'Comentario eliminado.'
              : 'Reportes descartados.',
        'success'
      );
      await Promise.all([loadModeration(), loadStats()]);
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'No fue posible aplicar la moderación.',
        'error'
      );
    } finally {
      setBusyId(null);
    }
  };

  const pendingReports = reports.filter((r) => r.status === 'pendiente');
  const maxDayCount = Math.max(1, ...(stats?.dailyViews14d || []).map((d) => d.count));

  return (
    <div className="space-y-6">
      {/* Estadísticas privadas de interacción del acta */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
            <BarChart3 className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
            Métricas Ciudadanas · {selectedActaConsecutive || 'Acta seleccionada'}
          </p>
          <button
            type="button"
            onClick={() => void loadStats()}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
          >
            <RefreshCw className={`h-3 w-3 ${loadingStats ? 'animate-spin' : ''}`} />
            Actualizar
          </button>
        </div>

        {loadingStats && !stats ? (
          <SkeletonBlock className="h-32 w-full" />
        ) : stats ? (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
                <p className="text-[11px] text-slate-500 flex items-center gap-1">
                  <Eye className="h-3 w-3" /> Vistas totales
                </p>
                <p className="font-mono-num text-xl font-extrabold text-slate-900 dark:text-white mt-0.5">
                  {stats.viewsTotal}
                </p>
                <p className="text-[10px] text-slate-400 font-mono-num">
                  {stats.viewsCitizenOrAnon} públicas · {stats.viewsCouncilor} CMJ
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
                <p className="text-[11px] text-slate-500 flex items-center gap-1">
                  <Heart className="h-3 w-3 text-rose-500" /> Apoyos (corazones)
                </p>
                <p className="font-mono-num text-xl font-extrabold text-rose-600 dark:text-rose-400 mt-0.5">
                  {stats.heartsTotal}
                </p>
                <p className="text-[10px] text-slate-400">Solo cuentas verificadas</p>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
                <p className="text-[11px] text-slate-500 flex items-center gap-1">
                  <MessageSquare className="h-3 w-3 text-emerald-600" /> Comentarios visibles
                </p>
                <p className="font-mono-num text-xl font-extrabold text-emerald-700 dark:text-emerald-400 mt-0.5">
                  {stats.commentsVisible}
                </p>
                <p className="text-[10px] text-slate-400 font-mono-num">
                  {stats.commentsHidden} ocultos por moderación
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3">
                <p className="text-[11px] text-slate-500 flex items-center gap-1">
                  <AlertTriangle className="h-3 w-3 text-amber-600" /> Reportes pendientes
                </p>
                <p className="font-mono-num text-xl font-extrabold text-amber-600 dark:text-amber-400 mt-0.5">
                  {stats.pendingReports}
                </p>
                <p className="text-[10px] text-slate-400">Bandeja Mesa Directiva</p>
              </div>
            </div>

            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-2">
              <p className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                Lecturas únicas diarias (últimos 14 días)
              </p>
              <div className="flex items-end gap-1.5 h-20 pt-2">
                {stats.dailyViews14d.map((d) => {
                  const pct = Math.round((d.count / maxDayCount) * 100);
                  return (
                    <div
                      key={d.dayKey}
                      title={`${d.dayKey}: ${d.count} vista(s)`}
                      className="flex-1 flex flex-col items-center gap-1 min-w-0"
                    >
                      <div className="w-full h-14 flex items-end">
                        <div
                          style={{ height: `${Math.max(8, pct)}%` }}
                          className={`w-full rounded-t-md transition-all ${
                            d.count > 0
                              ? 'bg-emerald-600 dark:bg-emerald-500'
                              : 'bg-slate-200 dark:bg-slate-800'
                          }`}
                        />
                      </div>
                      <span className="font-mono-num text-[9px] text-slate-400 truncate max-w-full">
                        {d.dayKey.slice(5)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          </>
        ) : (
          <p className="text-xs text-slate-500">
            Selecciona un acta para visualizar sus métricas de lectura e interacción ciudadana.
          </p>
        )}
      </div>

      {/* Bandeja de Moderación de Comentarios Públicos */}
      {canModerate ? (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/60 p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                <ShieldAlert className="h-4 w-4 text-amber-600" />
                Moderación de Comentarios Públicos ({pendingReports.length} reporte(s) pendientes)
              </p>
              <p className="text-[11px] text-slate-500">
                Revisa comentarios reportados por ciudadanos o consejeros y oculta o restaura mensajes.
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ['pendientes', `Pendientes (${pendingReports.length})`],
                  ['todos_reportes', `Reportes (${reports.length})`],
                  ['comentarios', `Comentarios (${comments.length})`],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setModTab(id)}
                  className={`rounded-xl px-3 py-1.5 text-[11px] font-bold cursor-pointer ${
                    modTab === id
                      ? 'bg-emerald-700 text-white'
                      : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {loadingMod ? (
            <SkeletonBlock className="h-28 w-full" />
          ) : modTab === 'comentarios' ? (
            comments.length === 0 ? (
              <p className="text-xs text-slate-500">Aún no hay comentarios públicos en actas.</p>
            ) : (
              <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                {comments.map((c) => (
                  <div
                    key={c.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900/60 p-3 text-xs space-y-1.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-slate-900 dark:text-white">
                        {c.authorName}{' '}
                        <span className="font-normal text-slate-500">({c.authorRoleBadge})</span>
                      </span>
                      <span className="font-mono-num text-[11px] text-slate-500">
                        {c.actaConsecutive} · {c.status.toUpperCase()}
                        {c.reportsCount > 0 ? ` · ${c.reportsCount} reporte(s)` : ''}
                      </span>
                    </div>
                    <p className="text-slate-700 dark:text-slate-200">{c.body}</p>
                    <div className="flex flex-wrap gap-2 pt-1">
                      {c.status !== 'oculto' ? (
                        <button
                          type="button"
                          disabled={busyId === c.id}
                          onClick={() => void handleModerate(c.id, 'ocultar')}
                          className="inline-flex items-center gap-1 rounded-lg border border-amber-300 dark:border-amber-800 px-2.5 py-1 text-[11px] font-semibold text-amber-800 dark:text-amber-300 cursor-pointer"
                        >
                          <EyeOff className="h-3 w-3" /> Ocultar
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busyId === c.id}
                          onClick={() => void handleModerate(c.id, 'restaurar')}
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 dark:border-emerald-800 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 cursor-pointer"
                        >
                          <CheckCircle2 className="h-3 w-3" /> Restaurar
                        </button>
                      )}
                      {c.status !== 'eliminado' && (
                        <button
                          type="button"
                          disabled={busyId === c.id}
                          onClick={() => void handleModerate(c.id, 'eliminar')}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-300 dark:border-rose-800 px-2.5 py-1 text-[11px] font-semibold text-rose-700 dark:text-rose-300 cursor-pointer"
                        >
                          <Trash2 className="h-3 w-3" /> Eliminar
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )
          ) : (
            (() => {
              const list = modTab === 'pendientes' ? pendingReports : reports;
              if (list.length === 0) {
                return (
                  <p className="text-xs text-slate-500">
                    No hay reportes {modTab === 'pendientes' ? 'pendientes por revisar' : 'registrados'}.
                  </p>
                );
              }
              return (
                <div className="space-y-2.5 max-h-96 overflow-y-auto pr-1">
                  {list.map((r) => (
                    <div
                      key={r.id}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-3 text-xs space-y-1.5"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-slate-900 dark:text-white">
                          {r.actaConsecutive || r.actaId} · Autor: {r.commentAuthorName}
                        </span>
                        <span className="font-mono-num text-[11px] text-amber-700 dark:text-amber-400">
                          {r.status.toUpperCase()} · {r.commentStatus}
                        </span>
                      </div>
                      <p className="rounded-lg bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-2 text-slate-700 dark:text-slate-200">
                        “{r.commentBody}”
                      </p>
                      <p className="text-[11px] text-slate-500">
                        Reportado por <strong>{r.reporterName}</strong> · Motivo: {r.reason}
                      </p>
                      {r.status === 'pendiente' && (
                        <div className="flex flex-wrap gap-2 pt-1">
                          <button
                            type="button"
                            disabled={busyId === r.commentId}
                            onClick={() => void handleModerate(r.commentId, 'ocultar')}
                            className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-2.5 py-1 text-[11px] font-bold text-white cursor-pointer"
                          >
                            <EyeOff className="h-3 w-3" /> Ocultar comentario
                          </button>
                          <button
                            type="button"
                            disabled={busyId === r.commentId}
                            onClick={() => void handleModerate(r.commentId, 'descartar_reportes')}
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-[11px] font-semibold cursor-pointer"
                          >
                            Descartar reporte
                          </button>
                          <button
                            type="button"
                            disabled={busyId === r.commentId}
                            onClick={() => void handleModerate(r.commentId, 'eliminar')}
                            className="inline-flex items-center gap-1 rounded-lg border border-rose-300 dark:border-rose-800 px-2.5 py-1 text-[11px] font-semibold text-rose-700 dark:text-rose-300 cursor-pointer"
                          >
                            <Trash2 className="h-3 w-3" /> Eliminar
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              );
            })()
          )}
        </div>
      ) : (
        <p className="text-xs text-slate-500">
          La moderación de comentarios ciudadanos corresponde a Presidencia, Vicepresidencia, Secretaría o delegados con permiso <span className="font-mono-num">actas.moderar_comentarios</span>.
        </p>
      )}
    </div>
  );
}
