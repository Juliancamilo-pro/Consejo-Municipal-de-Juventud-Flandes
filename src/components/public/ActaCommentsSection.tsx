import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CornerDownRight,
  Edit3,
  Flag,
  Lock,
  MessageSquare,
  Send,
  Trash2,
  UserCheck,
  UserPlus,
} from 'lucide-react';
import { ApiRequestError } from '../../lib/apiClient';
import { publicActorRequest } from '../../lib/publicActorApi';
import type { ActaPublicComment } from '../../types/cmj';
import { useToast } from '../ToastProvider';
import { AvatarBadge } from './AvatarBadge';

function formatRelativeEs(iso: string): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return iso;
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'hace unos segundos';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `hace ${mins} min`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `hace ${hrs} h`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `hace ${days} ${days === 1 ? 'día' : 'días'}`;
  return new Date(ts).toLocaleDateString('es-CO', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function ActaCommentsSection({
  actaId,
  allowComments,
  canInteract,
  onCountChange,
  onOpenCitizenAuth,
  onOpenAuth,
}: {
  actaId: string;
  allowComments: boolean;
  canInteract: boolean;
  onCountChange?: (delta: number) => void;
  onOpenCitizenAuth?: (mode: 'login' | 'register') => void;
  onOpenAuth?: () => void;
}) {
  const { showToast } = useToast();
  const [comments, setComments] = useState<ActaPublicComment[]>([]);
  const [replies, setReplies] = useState<ActaPublicComment[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasMore, setHasMore] = useState(false);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);

  const [newBody, setNewBody] = useState('');
  const [posting, setPosting] = useState(false);

  const [replyToId, setReplyToId] = useState<string | null>(null);
  const [replyBody, setReplyBody] = useState('');
  const [postingReply, setPostingReply] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editBody, setEditBody] = useState('');

  const [reportingId, setReportingId] = useState<string | null>(null);
  const [reportReason, setReportReason] = useState('');

  const loadComments = useCallback(
    async (cursor?: string | null) => {
      if (cursor) setLoadingMore(true);
      else setLoading(true);
      try {
        const qs = cursor ? `?limit=20&cursor=${encodeURIComponent(cursor)}` : '?limit=20';
        const res = await publicActorRequest<{
          ok: boolean;
          comments: ActaPublicComment[];
          replies: ActaPublicComment[];
          nextCursor: string | null;
          hasMore: boolean;
        }>(`/api/public/actas/${encodeURIComponent(actaId)}/comments${qs}`);
        if (cursor) {
          setComments((prev) => [...prev, ...(res.comments || [])]);
        } else {
          setComments(res.comments || []);
          setReplies(res.replies || []);
        }
        setNextCursor(res.nextCursor || null);
        setHasMore(Boolean(res.hasMore));
      } catch {
        // silencioso si no cargó
      } finally {
        setLoading(false);
        setLoadingMore(false);
      }
    },
    [actaId, canInteract]
  );

  useEffect(() => {
    void loadComments(null);
  }, [loadComments]);

  const repliesByParent = useMemo(() => {
    const map = new Map<string, ActaPublicComment[]>();
    for (const r of replies) {
      const arr = map.get(r.parentId) || [];
      arr.push(r);
      map.set(r.parentId, arr);
    }
    return map;
  }, [replies]);

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBody.trim() || posting) return;
    setPosting(true);
    try {
      const res = await publicActorRequest<{ ok: boolean; comment: ActaPublicComment }>(
        `/api/public/actas/${encodeURIComponent(actaId)}/comments`,
        {
          method: 'POST',
          body: { body: newBody.trim() },
        }
      );
      setComments((prev) => [res.comment, ...prev]);
      setNewBody('');
      onCountChange?.(1);
      showToast('Comentario publicado', 'success');
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'No se pudo publicar tu comentario.',
        'error'
      );
    } finally {
      setPosting(false);
    }
  };

  const handlePublishReply = async (parentId: string) => {
    if (!replyBody.trim() || postingReply) return;
    setPostingReply(true);
    try {
      const res = await publicActorRequest<{ ok: boolean; comment: ActaPublicComment }>(
        `/api/public/actas/${encodeURIComponent(actaId)}/comments`,
        {
          method: 'POST',
          body: { body: replyBody.trim(), parentId },
        }
      );
      setReplies((prev) => [...prev, res.comment]);
      setReplyToId(null);
      setReplyBody('');
      onCountChange?.(1);
      showToast('Respuesta publicada', 'success');
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'No se pudo publicar tu respuesta.',
        'error'
      );
    } finally {
      setPostingReply(false);
    }
  };

  const handleSaveEdit = async (commentId: string, isReply: boolean) => {
    if (!editBody.trim()) return;
    try {
      const res = await publicActorRequest<{ ok: boolean; body: string; editedAt: string }>(
        `/api/public/actas/${encodeURIComponent(actaId)}/comments/${encodeURIComponent(commentId)}`,
        { method: 'PATCH', body: { body: editBody.trim() } }
      );
      const updater = (list: ActaPublicComment[]) =>
        list.map((c) =>
          c.id === commentId ? { ...c, body: res.body, editedAt: res.editedAt } : c
        );
      if (isReply) setReplies(updater);
      else setComments(updater);
      setEditingId(null);
      setEditBody('');
      showToast('Comentario actualizado', 'success');
    } catch (err) {
      showToast(err instanceof ApiRequestError ? err.message : 'No se pudo editar.', 'error');
    }
  };

  const handleDelete = async (commentId: string, isReply: boolean) => {
    try {
      await publicActorRequest(
        `/api/public/actas/${encodeURIComponent(actaId)}/comments/${encodeURIComponent(commentId)}`,
        { method: 'DELETE' }
      );
      if (isReply) {
        setReplies((prev) => prev.filter((c) => c.id !== commentId));
      } else {
        setComments((prev) => prev.filter((c) => c.id !== commentId));
      }
      onCountChange?.(-1);
      showToast('Comentario eliminado', 'info');
    } catch (err) {
      showToast(err instanceof ApiRequestError ? err.message : 'No se pudo eliminar.', 'error');
    }
  };

  const handleReport = async (commentId: string) => {
    if (reportReason.trim().length < 5) {
      showToast('Escribe el motivo del reporte (mínimo 5 caracteres).', 'info');
      return;
    }
    try {
      await publicActorRequest(
        `/api/public/actas/${encodeURIComponent(actaId)}/comments/${encodeURIComponent(commentId)}/report`,
        { method: 'POST', body: { reason: reportReason.trim() } }
      );
      setComments((prev) =>
        prev.map((c) => (c.id === commentId ? { ...c, viewerHasReported: true } : c))
      );
      setReplies((prev) =>
        prev.map((c) => (c.id === commentId ? { ...c, viewerHasReported: true } : c))
      );
      setReportingId(null);
      setReportReason('');
      showToast('Reporte enviado a la Mesa Directiva para revisión.', 'success');
    } catch (err) {
      showToast(err instanceof ApiRequestError ? err.message : 'No se pudo enviar reporte.', 'error');
    }
  };

  const renderCommentCard = (c: ActaPublicComment, isReply = false) => {
    const isEditing = editingId === c.id;
    const isReporting = reportingId === c.id;
    const childReplies = isReply ? [] : repliesByParent.get(c.id) || [];

    return (
      <div
        key={c.id}
        className={`${
          isReply
            ? 'ml-6 sm:ml-9 pl-3.5 border-l border-slate-200 dark:border-slate-700'
            : 'border-b border-slate-100 dark:border-slate-800 pb-3.5'
        } space-y-2`}
      >
        <div className="flex items-start gap-2.5">
          <AvatarBadge name={c.authorName} photoUrl={c.authorPhotoUrl} size="sm" />
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="font-bold text-slate-900 dark:text-white">{c.authorName}</span>
              <span className="text-slate-300 dark:text-slate-700">·</span>
              <span
                className={`text-[11px] font-semibold ${
                  c.authorType === 'councilor'
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-blue-700 dark:text-cyan-400'
                }`}
              >
                {c.authorRoleBadge}
              </span>
              <span className="text-slate-300 dark:text-slate-700">·</span>
              <span className="text-[11px] text-slate-500 dark:text-slate-400">
                {formatRelativeEs(c.createdAt)}
                {c.editedAt ? ' (editado)' : ''}
              </span>
            </div>

            {isEditing ? (
              <div className="space-y-2 pt-1">
                <textarea
                  rows={2}
                  maxLength={1000}
                  value={editBody}
                  onChange={(e) => setEditBody(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => void handleSaveEdit(c.id, isReply)}
                    className="rounded-lg bg-emerald-700 px-3 py-1 text-[11px] font-semibold text-white cursor-pointer"
                  >
                    Guardar
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingId(null);
                      setEditBody('');
                    }}
                    className="text-[11px] font-semibold text-slate-500 cursor-pointer"
                  >
                    Cancelar
                  </button>
                </div>
              </div>
            ) : (
              <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-wrap">
                {c.body}
              </p>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              {!isReply && canInteract && allowComments && (
                <button
                  type="button"
                  onClick={() => {
                    setReplyToId(replyToId === c.id ? null : c.id);
                    setReplyBody('');
                  }}
                  className="inline-flex items-center gap-1 hover:text-emerald-700 dark:hover:text-emerald-400 cursor-pointer"
                >
                  <CornerDownRight className="h-3 w-3" /> Responder
                </button>
              )}
              {c.canEdit && (
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(c.id);
                    setEditBody(c.body);
                  }}
                  className="inline-flex items-center gap-1 hover:text-blue-600 cursor-pointer"
                >
                  <Edit3 className="h-3 w-3" /> Editar
                </button>
              )}
              {c.canDelete && (
                <button
                  type="button"
                  onClick={() => void handleDelete(c.id, isReply)}
                  className="inline-flex items-center gap-1 hover:text-rose-600 cursor-pointer"
                >
                  <Trash2 className="h-3 w-3" /> Eliminar
                </button>
              )}
              {canInteract && !c.canEdit && !c.viewerHasReported && (
                <button
                  type="button"
                  onClick={() => {
                    setReportingId(reportingId === c.id ? null : c.id);
                    setReportReason('');
                  }}
                  className="inline-flex items-center gap-1 hover:text-amber-600 cursor-pointer"
                >
                  <Flag className="h-3 w-3" /> Reportar
                </button>
              )}
              {c.viewerHasReported && (
                <span className="text-amber-600 dark:text-amber-400">Reportado</span>
              )}
            </div>

            {isReporting && (
              <div className="mt-2 flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  maxLength={280}
                  value={reportReason}
                  onChange={(e) => setReportReason(e.target.value)}
                  placeholder="Motivo del reporte (ej. lenguaje ofensivo o spam)..."
                  className="flex-1 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/50 dark:bg-amber-950/30 px-3 py-1.5 text-xs"
                />
                <button
                  type="button"
                  onClick={() => void handleReport(c.id)}
                  className="rounded-xl bg-amber-600 px-3 py-1.5 text-[11px] font-bold text-white cursor-pointer"
                >
                  Enviar reporte
                </button>
              </div>
            )}

            {replyToId === c.id && (
              <div className="mt-2 space-y-1.5">
                <div className="flex gap-2">
                  <input
                    type="text"
                    maxLength={1000}
                    value={replyBody}
                    onChange={(e) => setReplyBody(e.target.value)}
                    placeholder={`Responder a ${c.authorName}...`}
                    className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
                  />
                  <button
                    type="button"
                    disabled={postingReply || replyBody.trim().length < 2}
                    onClick={() => void handlePublishReply(c.id)}
                    className="min-h-[36px] inline-flex items-center gap-1 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
                  >
                    <Send className="h-3.5 w-3.5" /> Enviar
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

        {childReplies.length > 0 && (
          <div className="space-y-2.5 pt-1">
            {childReplies.map((r) => renderCommentCard(r, true))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div id="acta-comments-section" className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5">
          <MessageSquare className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          Comentarios Ciudadanos y del Consejo
        </h4>
      </div>

      {!allowComments ? (
        <p className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 px-3.5 py-2.5 text-xs text-slate-500">
          Los comentarios públicos están deshabilitados para esta acta por disposición de la Mesa Directiva.
        </p>
      ) : canInteract ? (
        <form onSubmit={handlePublish} className="space-y-2">
          <textarea
            rows={2}
            maxLength={1000}
            value={newBody}
            onChange={(e) => setNewBody(e.target.value)}
            placeholder="Escribe una pregunta, observación o aporte constructivo sobre esta acta..."
            className="w-full rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-600"
          />
          <div className="flex items-center justify-between gap-2">
            <span className="font-mono-num text-[11px] text-slate-400">
              {newBody.length}/1000 caracteres
            </span>
            <button
              type="submit"
              disabled={posting || newBody.trim().length < 2}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-4 py-2 text-xs font-bold text-white disabled:opacity-50 cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" />
              {posting ? 'Publicando...' : 'Publicar comentario'}
            </button>
          </div>
        </form>
      ) : (
        <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/60 dark:bg-emerald-950/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">
            Inicia sesión con tu cuenta de Ciudadano o Consejero para comentar y apoyar.
          </p>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {onOpenCitizenAuth && (
              <>
                <button
                  type="button"
                  onClick={() => onOpenCitizenAuth('login')}
                  className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-3 py-1.5 text-xs font-bold text-white cursor-pointer"
                >
                  <UserCheck className="h-3.5 w-3.5" /> Ciudadano
                </button>
                <button
                  type="button"
                  onClick={() => onOpenCitizenAuth('register')}
                  className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-emerald-800 dark:text-emerald-300 cursor-pointer"
                >
                  <UserPlus className="h-3.5 w-3.5" /> Registrarme
                </button>
              </>
            )}
            {onOpenAuth && (
              <button
                type="button"
                onClick={onOpenAuth}
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                <Lock className="h-3.5 w-3.5" /> Consejero
              </button>
            )}
          </div>
        </div>
      )}

      {loading ? (
        <p className="text-xs text-slate-400">Cargando comentarios...</p>
      ) : comments.length === 0 ? (
        <p className="text-xs text-slate-500">
          Sé la primera persona en dejar un comentario sobre esta acta pública.
        </p>
      ) : (
        <div className="space-y-3.5">
          {comments.map((c) => renderCommentCard(c, false))}
          {hasMore && nextCursor && (
            <button
              type="button"
              disabled={loadingMore}
              onClick={() => void loadComments(nextCursor)}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
            >
              {loadingMore ? 'Cargando...' : 'Cargar más comentarios'}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
