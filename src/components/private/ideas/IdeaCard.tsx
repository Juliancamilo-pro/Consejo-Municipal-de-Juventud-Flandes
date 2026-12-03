import React from 'react';
import {
  ArrowRightCircle,
  Edit3,
  Eye,
  MessageSquare,
  Paperclip,
  Share2,
  ThumbsUp,
  Trash2,
} from 'lucide-react';
import type { Commission, IdeaItem, IdeaStatus, PublicCouncilor } from '../../../types/cmj';
import { AvatarBadge } from '../../public/AvatarBadge';

export const IDEA_STATUS_META: Record<
  IdeaStatus,
  { label: string; textCls: string }
> = {
  nueva: { label: 'Nueva', textCls: 'text-sky-700 dark:text-sky-400' },
  en_revision: { label: 'En revisión', textCls: 'text-amber-700 dark:text-amber-400' },
  aprobada: { label: 'Aprobada', textCls: 'text-emerald-700 dark:text-emerald-400' },
  en_ejecucion: { label: 'En ejecución', textCls: 'text-indigo-700 dark:text-indigo-400' },
  completada: { label: 'Completada', textCls: 'text-teal-700 dark:text-teal-400' },
  descartada: { label: 'Descartada', textCls: 'text-rose-700 dark:text-rose-400' },
};

const LINKED_ENTITY_LABELS: Record<string, string> = {
  work_plan: 'Convertida a Plan de Trabajo',
  vote: 'Convertida a Votación',
  agenda_proposal: 'Propuesta en Orden del Día',
};

export function IdeaCard({
  idea,
  uid,
  commissions,
  publicCouncilors,
  canVote,
  canModerate,
  canShareChat,
  onToggleUpvote,
  onOpenDetail,
  onEdit,
  onConvert,
  onShareChat,
  onDelete,
}: {
  idea: IdeaItem;
  uid: string;
  commissions: Commission[];
  publicCouncilors: PublicCouncilor[];
  canVote: boolean;
  canModerate: boolean;
  canShareChat: boolean;
  onToggleUpvote: (idea: IdeaItem) => void;
  onOpenDetail: (idea: IdeaItem) => void;
  onEdit: (idea: IdeaItem) => void;
  onConvert: (idea: IdeaItem) => void;
  onShareChat: (idea: IdeaItem) => void;
  onDelete: (idea: IdeaItem) => void;
}) {
  const upvoted = idea.upvoterUids.includes(uid);
  const canEditOrDelete = canModerate || idea.authorUid === uid;
  const commName = commissions.find((c) => c.id === idea.commissionId)?.name || 'General';
  const author = publicCouncilors.find((c) => c.uid === idea.authorUid);
  const statusInfo = IDEA_STATUS_META[idea.status] || IDEA_STATUS_META.nueva;
  const commentCount = idea.comments?.length || 0;
  const attachmentCount = idea.attachments?.length || 0;
  const linkedLabel = idea.linkedEntityType ? LINKED_ENTITY_LABELS[idea.linkedEntityType] : '';

  return (
    <article className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-4 hover:border-slate-300 dark:hover:border-slate-700 transition-colors">
      <div className="space-y-2.5">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              <span>{idea.category || 'Participación'}</span>
              <span className="mx-1.5">·</span>
              <span>{commName}</span>
              <span className="mx-1.5">·</span>
              <span className={`font-bold ${statusInfo.textCls}`}>{statusInfo.label}</span>
              {idea.publicVisible && (
                <>
                  <span className="mx-1.5">·</span>
                  <span className="text-emerald-700 dark:text-emerald-400">Visible en portal</span>
                </>
              )}
            </p>
            <button
              type="button"
              onClick={() => onOpenDetail(idea)}
              className="text-left text-base font-bold text-slate-900 dark:text-white hover:text-emerald-700 dark:hover:text-emerald-400 cursor-pointer leading-snug"
            >
              {idea.title}
            </button>
          </div>

          <button
            type="button"
            disabled={!canVote}
            onClick={() => onToggleUpvote(idea)}
            aria-label={`Apoyar ${idea.title}`}
            className={`min-h-[38px] inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer shrink-0 disabled:opacity-50 font-mono-num transition-colors ${
              upvoted
                ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                : 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:border-emerald-500'
            }`}
          >
            <ThumbsUp className="h-3.5 w-3.5" /> {idea.upvoterUids.length}
          </button>
        </div>

        <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300 line-clamp-3">
          {idea.description}
        </p>

        {idea.status === 'descartada' && idea.rejectionReason && (
          <p className="text-[11px] text-rose-700 dark:text-rose-300 bg-rose-50/70 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/50 rounded-xl px-3 py-2">
            Motivo de descarte: {idea.rejectionReason}
          </p>
        )}

        {linkedLabel && (
          <p className="text-[11px] font-medium text-indigo-700 dark:text-indigo-300">
            {linkedLabel}
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100 dark:border-slate-800 text-[11px] text-slate-500 dark:text-slate-400">
        <span className="inline-flex items-center gap-2 min-w-0">
          <AvatarBadge
            name={author?.fullName || idea.authorName}
            photoUrl={author?.photoUrl}
            thumbUrl={author?.photoThumbUrl}
            size="xs"
          />
          <span className="truncate font-medium text-slate-700 dark:text-slate-200">
            {idea.authorName}
          </span>
          <span className="inline-flex items-center gap-1 font-mono-num shrink-0">
            <MessageSquare className="h-3 w-3" /> {commentCount}
          </span>
          {attachmentCount > 0 && (
            <span className="inline-flex items-center gap-1 font-mono-num shrink-0">
              <Paperclip className="h-3 w-3" /> {attachmentCount}
            </span>
          )}
        </span>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => onOpenDetail(idea)}
            title="Ver detalle, comentarios y moderación"
            className="min-h-[34px] inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-emerald-500 cursor-pointer"
          >
            <Eye className="h-3.5 w-3.5" /> Detalle
          </button>

          {canModerate && idea.status !== 'descartada' && !idea.linkedEntityId && (
            <button
              type="button"
              onClick={() => onConvert(idea)}
              title="Convertir en meta, votación o punto de agenda"
              className="min-h-[34px] inline-flex items-center gap-1 rounded-lg border border-indigo-200 dark:border-indigo-900 bg-indigo-50/70 dark:bg-indigo-950/30 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 cursor-pointer"
            >
              <ArrowRightCircle className="h-3.5 w-3.5" /> Convertir
            </button>
          )}

          {canShareChat && (
            <button
              type="button"
              onClick={() => onShareChat(idea)}
              title="Compartir en Chat Interno"
              aria-label={`Compartir ${idea.title} en chat`}
              className="min-h-[34px] rounded-lg p-1.5 text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer"
            >
              <Share2 className="h-3.5 w-3.5" />
            </button>
          )}

          {canEditOrDelete && (
            <>
              <button
                type="button"
                onClick={() => onEdit(idea)}
                title="Editar iniciativa"
                aria-label={`Editar ${idea.title}`}
                className="min-h-[34px] rounded-lg p-1.5 text-slate-500 hover:text-blue-600 hover:bg-blue-50 dark:hover:bg-blue-950/40 cursor-pointer"
              >
                <Edit3 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onDelete(idea)}
                title="Eliminar iniciativa"
                aria-label={`Eliminar ${idea.title}`}
                className="min-h-[34px] rounded-lg p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </>
          )}
        </div>
      </div>
    </article>
  );
}
