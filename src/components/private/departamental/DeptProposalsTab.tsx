import React from 'react';
import {
  CheckCircle2,
  Download,
  Edit3,
  FileText,
  Globe,
  Lock,
  MessageSquareShare,
  Send,
  Trash2,
} from 'lucide-react';
import type { Commission, DeptProposal } from '../../../types/cmj';
import { EmptyState } from '../../ui/AnimatedPrimitives';
import { PROPOSAL_STATUS_LABELS, PUB_STATUS_META, type DeptKind } from './deptShared';

export function DeptProposalsTab({
  uid,
  isLeadership,
  canCreateProposal,
  canApprovePublish,
  canShareChat,
  proposals,
  commissions,
  onCreate,
  onEdit,
  onDelete,
  onRequestPublish,
  onQuickApprove,
  onShareChat,
}: {
  uid: string;
  isLeadership: boolean;
  canCreateProposal: boolean;
  canApprovePublish: boolean;
  canShareChat: boolean;
  proposals: DeptProposal[];
  commissions: Commission[];
  onCreate: () => void;
  onEdit: (p: DeptProposal) => void;
  onDelete: (kind: DeptKind, id: string, title: string) => void;
  onRequestPublish: (kind: DeptKind, id: string) => void;
  onQuickApprove: (kind: DeptKind, id: string) => void;
  onShareChat: (p: DeptProposal) => void;
}) {
  if (proposals.length === 0) {
    return (
      <div className="cmj-card p-6">
        <EmptyState
          icon={FileText}
          title="No hay propuestas departamentales registradas"
          description="Registra planes, programas o iniciativas de juventud dirigidas a la administración municipal o departamental."
          actionLabel={canCreateProposal ? 'Crear primera propuesta' : undefined}
          onAction={canCreateProposal ? onCreate : undefined}
        />
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {proposals.map((p) => {
        const pubMeta = PUB_STATUS_META[p.publicationStatus];
        const commName = commissions.find((c) => c.id === p.commissionId)?.name;
        const canModify = canCreateProposal && (p.authorUid === uid || isLeadership || canApprovePublish);
        return (
          <article key={p.id} className="cmj-card p-5 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="font-bold uppercase tracking-wider text-purple-700 dark:text-purple-400">
                {p.thematicAxis} · {PROPOSAL_STATUS_LABELS[p.status]}
              </span>
              <span className={`inline-flex items-center gap-1 font-semibold ${pubMeta.cls}`}>
                {p.publicationStatus === 'publicado' ? (
                  <Globe className="h-3 w-3" />
                ) : (
                  <Lock className="h-3 w-3" />
                )}
                {pubMeta.label}
              </span>
            </div>

            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">{p.title}</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Destino: <strong className="text-slate-700 dark:text-slate-300">{p.targetEntity}</strong>
                {commName ? ` · ${commName}` : ''}
              </p>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-wrap">
              {p.summary}
            </p>

            {p.justification && (
              <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 p-3 text-[11px] text-slate-600 dark:text-slate-300">
                <strong className="text-slate-800 dark:text-slate-100">
                  Impacto / Estrategia juvenil:
                </strong>{' '}
                {p.justification}
              </div>
            )}

            {p.publicationStatus === 'rechazado' && p.rejectionReason && (
              <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 px-3 py-2 text-[11px] text-rose-800 dark:text-rose-200">
                <strong>Observación Presidencia:</strong> {p.rejectionReason}
              </div>
            )}

            <div className="mt-auto pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 text-[11px] text-slate-500 min-w-0">
                <span className="truncate">Por {p.authorName}</span>
                {p.attachmentUrl && (
                  <a
                    href={p.attachmentUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400 hover:underline shrink-0"
                  >
                    <Download className="h-3 w-3" /> {p.attachmentName || 'Adjunto'}
                  </a>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {canModify &&
                  (p.publicationStatus === 'privado' || p.publicationStatus === 'rechazado') && (
                    <button
                      type="button"
                      onClick={() => onRequestPublish('proposals', p.id)}
                      className="min-h-[34px] inline-flex items-center gap-1 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/30 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 cursor-pointer"
                    >
                      <Send className="h-3 w-3" /> Solicitar publicación
                    </button>
                  )}
                {canApprovePublish && p.publicationStatus === 'pendiente_presidencia' && (
                  <button
                    type="button"
                    onClick={() => onQuickApprove('proposals', p.id)}
                    className="min-h-[34px] inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer"
                  >
                    <CheckCircle2 className="h-3 w-3" /> Publicar
                  </button>
                )}
                {canShareChat && (
                  <button
                    type="button"
                    onClick={() => onShareChat(p)}
                    aria-label={`Compartir ${p.title} en Chat`}
                    className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-emerald-500 cursor-pointer"
                  >
                    <MessageSquareShare className="h-3.5 w-3.5" />
                  </button>
                )}
                {canModify && (
                  <>
                    <button
                      type="button"
                      onClick={() => onEdit(p)}
                      aria-label={`Editar ${p.title}`}
                      className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete('proposals', p.id, p.title)}
                      aria-label={`Eliminar ${p.title}`}
                      className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </>
                )}
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}
