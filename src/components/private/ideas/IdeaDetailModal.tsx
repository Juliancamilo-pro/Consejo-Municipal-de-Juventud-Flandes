import React, { useEffect, useState } from 'react';
import {
  ArrowRightCircle,
  ExternalLink,
  MessageSquare,
  Paperclip,
  Send,
  Share2,
  ThumbsUp,
  Trash2,
} from 'lucide-react';
import { ApiRequestError, apiRequest } from '../../../lib/apiClient';
import { formatBogotaDateTime } from '../../../lib/formatters';
import type { Commission, IdeaItem, IdeaStatus, PublicCouncilor } from '../../../types/cmj';
import { AvatarBadge } from '../../public/AvatarBadge';
import { useToast } from '../../ToastProvider';
import { ResponsiveModal } from '../../ui/DataTableUI';
import { IDEA_STATUS_META } from './IdeaCard';

export function IdeaDetailModal({
  idea,
  uid,
  commissions,
  publicCouncilors,
  canVote,
  canComment,
  canModerate,
  canShareChat,
  onClose,
  onToggleUpvote,
  onConvert,
  onShareChat,
}: {
  idea: IdeaItem | null;
  uid: string;
  commissions: Commission[];
  publicCouncilors: PublicCouncilor[];
  canVote: boolean;
  canComment: boolean;
  canModerate: boolean;
  canShareChat: boolean;
  onClose: () => void;
  onToggleUpvote: (idea: IdeaItem) => void;
  onConvert: (idea: IdeaItem) => void;
  onShareChat: (idea: IdeaItem) => void;
}) {
  const { showToast } = useToast();
  const [nextStatus, setNextStatus] = useState<IdeaStatus>('nueva');
  const [rejectionReason, setRejectionReason] = useState('');
  const [publicVisible, setPublicVisible] = useState(false);
  const [savingModeration, setSavingModeration] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [postingComment, setPostingComment] = useState(false);

  useEffect(() => {
    if (!idea) return;
    setNextStatus(idea.status);
    setRejectionReason(idea.rejectionReason || '');
    setPublicVisible(Boolean(idea.publicVisible));
    setCommentText('');
  }, [idea]);

  if (!idea) return null;

  const commName = commissions.find((c) => c.id === idea.commissionId)?.name || 'General';
  const upvoted = idea.upvoterUids.includes(uid);
  const author = publicCouncilors.find((c) => c.uid === idea.authorUid);
  const statusInfo = IDEA_STATUS_META[idea.status] || IDEA_STATUS_META.nueva;
  const comments = idea.comments || [];
  const attachments = idea.attachments || [];

  const handleSaveModeration = async () => {
    if (nextStatus === 'descartada' && rejectionReason.trim().length < 5) {
      showToast('Al descartar una idea debes explicar el motivo (mínimo 5 caracteres)', 'error');
      return;
    }
    setSavingModeration(true);
    try {
      await apiRequest(`/api/ideas/${encodeURIComponent(idea.id)}`, {
        method: 'PATCH',
        body: {
          status: nextStatus,
          rejectionReason: nextStatus === 'descartada' ? rejectionReason.trim() : '',
          publicVisible,
        },
      });
      showToast('Moderación de iniciativa actualizada', 'success');
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'No se pudo actualizar el estado',
        'error'
      );
    } finally {
      setSavingModeration(false);
    }
  };

  const handlePostComment = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = commentText.trim();
    if (clean.length < 2) {
      showToast('Escribe un comentario de al menos 2 caracteres', 'error');
      return;
    }
    setPostingComment(true);
    try {
      await apiRequest(`/api/ideas/${encodeURIComponent(idea.id)}/comments`, {
        method: 'POST',
        body: { body: clean },
      });
      setCommentText('');
      showToast('Comentario registrado', 'success');
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'No se pudo publicar el comentario',
        'error'
      );
    } finally {
      setPostingComment(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    try {
      await apiRequest(
        `/api/ideas/${encodeURIComponent(idea.id)}/comments/${encodeURIComponent(commentId)}`,
        { method: 'DELETE' }
      );
      showToast('Comentario eliminado', 'info');
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'No se pudo eliminar el comentario',
        'error'
      );
    }
  };

  return (
    <ResponsiveModal
      open={Boolean(idea)}
      title={idea.title}
      subtitle={`${idea.category || 'Participación'} · ${commName} · ${statusInfo.label}`}
      maxWidthClass="sm:max-w-2xl"
      onClose={onClose}
    >
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex items-center gap-2.5 text-xs">
            <AvatarBadge
              name={author?.fullName || idea.authorName}
              photoUrl={author?.photoUrl}
              thumbUrl={author?.photoThumbUrl}
              size="sm"
            />
            <div>
              <p className="font-bold text-slate-900 dark:text-white">{idea.authorName}</p>
              <p className="text-[11px] text-slate-500">
                Estado actual: <span className={`font-semibold ${statusInfo.textCls}`}>{statusInfo.label}</span>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={!canVote}
              onClick={() => onToggleUpvote(idea)}
              className={`min-h-[38px] inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold cursor-pointer font-mono-num disabled:opacity-50 ${
                upvoted
                  ? 'bg-emerald-700 text-white'
                  : 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
              }`}
            >
              <ThumbsUp className="h-3.5 w-3.5" /> {idea.upvoterUids.length} apoyos
            </button>

            {canShareChat && (
              <button
                type="button"
                onClick={() => onShareChat(idea)}
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-emerald-500 cursor-pointer"
              >
                <Share2 className="h-3.5 w-3.5" /> Compartir
              </button>
            )}

            {canModerate && idea.status !== 'descartada' && !idea.linkedEntityId && (
              <button
                type="button"
                onClick={() => onConvert(idea)}
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-indigo-700 hover:bg-indigo-800 px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
              >
                <ArrowRightCircle className="h-3.5 w-3.5" /> Convertir iniciativa
              </button>
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 text-xs leading-relaxed text-slate-700 dark:text-slate-200 whitespace-pre-line">
          {idea.description}
        </div>

        {attachments.length > 0 && (
          <div className="space-y-2">
            <h4 className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
              <Paperclip className="h-3.5 w-3.5 text-emerald-700" />
              Soportes adjuntos ({attachments.length})
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {attachments.map((att) => (
                <a
                  key={att.id}
                  href={att.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-3 py-2 text-xs text-slate-700 dark:text-slate-200 hover:border-emerald-500"
                >
                  <span className="truncate font-medium">{att.name}</span>
                  <ExternalLink className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                </a>
              ))}
            </div>
          </div>
        )}

        {canModerate && (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3 bg-slate-50/50 dark:bg-slate-950/40">
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300">
              Moderación de Mesa Directiva
            </h4>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Estado del flujo
                </label>
                <select
                  value={nextStatus}
                  onChange={(e) => setNextStatus(e.target.value as IdeaStatus)}
                  className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
                >
                  <option value="nueva">Nueva</option>
                  <option value="en_revision">En revisión</option>
                  <option value="aprobada">Aprobada</option>
                  <option value="en_ejecucion">En ejecución</option>
                  <option value="completada">Completada</option>
                  <option value="descartada">Descartada (requiere motivo)</option>
                </select>
              </div>

              <label className="flex items-center gap-2 pt-4 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={publicVisible}
                  onChange={(e) => setPublicVisible(e.target.checked)}
                  className="accent-emerald-700"
                />
                Mostrar en portal ciudadano (cuando aplique)
              </label>
            </div>

            {nextStatus === 'descartada' && (
              <div className="space-y-1">
                <label className="block text-[11px] font-semibold text-rose-700 dark:text-rose-300">
                  Motivo obligatorio de descarte *
                </label>
                <textarea
                  rows={2}
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                  placeholder="Explica las razones técnicas o normativas por las que se descarta..."
                  className="w-full rounded-xl border border-rose-200 dark:border-rose-900 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                />
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="button"
                disabled={savingModeration}
                onClick={handleSaveModeration}
                className="min-h-[36px] rounded-xl bg-emerald-700 hover:bg-emerald-800 px-4 py-1.5 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
              >
                {savingModeration ? 'Guardando...' : 'Aplicar estado'}
              </button>
            </div>
          </div>
        )}

        <div className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
          <h4 className="text-xs font-bold text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
            <MessageSquare className="h-3.5 w-3.5 text-emerald-700" />
            Aportes y comentarios ({comments.length})
          </h4>

          {comments.length === 0 ? (
            <p className="text-xs text-slate-500">
              Aún no hay comentarios. Aporta mejoras, aliados o viabilidad técnica.
            </p>
          ) : (
            <div className="space-y-2.5 max-h-60 overflow-y-auto pr-1">
              {comments.map((c) => {
                const canDeleteThis = canModerate || c.authorUid === uid;
                return (
                  <div
                    key={c.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/60 p-3 text-xs space-y-1"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-slate-900 dark:text-white">
                        {c.authorName}{' '}
                        <span className="font-normal text-slate-500">· {c.authorRoleLabel}</span>
                      </span>
                      <div className="flex items-center gap-2 shrink-0">
                        <span className="text-[11px] text-slate-400">
                          {formatBogotaDateTime(c.createdAt)}
                        </span>
                        {canDeleteThis && (
                          <button
                            type="button"
                            onClick={() => handleDeleteComment(c.id)}
                            aria-label="Eliminar comentario"
                            className="text-rose-500 hover:text-rose-700 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                    <p className="text-slate-700 dark:text-slate-300 leading-relaxed">{c.body}</p>
                  </div>
                );
              })}
            </div>
          )}

          {canComment && (
            <form onSubmit={handlePostComment} className="flex gap-2 pt-1">
              <input
                type="text"
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder="Escribe una observación o sugerencia constructiva..."
                className="flex-1 min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-xs"
              />
              <button
                type="submit"
                disabled={postingComment || commentText.trim().length < 2}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 px-3.5 py-2 text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                <Send className="h-3.5 w-3.5" /> Comentar
              </button>
            </form>
          )}
        </div>
      </div>
    </ResponsiveModal>
  );
}
