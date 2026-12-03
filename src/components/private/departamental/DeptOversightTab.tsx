import React from 'react';
import {
  CheckCircle2,
  Download,
  Edit3,
  Eye,
  MessageSquareShare,
  Send,
  ShieldAlert,
  Trash2,
} from 'lucide-react';
import type { DeptOversightRecord } from '../../../types/cmj';
import { EmptyState } from '../../ui/AnimatedPrimitives';
import {
  OVERSIGHT_STATUS_LABELS,
  PUB_STATUS_META,
  RISK_LABELS,
  type DeptKind,
} from './deptShared';

export function DeptOversightTab({
  uid,
  isLeadership,
  canManageOversight,
  canApprovePublish,
  canShareChat,
  oversight,
  onCreate,
  onEdit,
  onDelete,
  onRequestPublish,
  onQuickApprove,
  onShareChat,
}: {
  uid: string;
  isLeadership: boolean;
  canManageOversight: boolean;
  canApprovePublish: boolean;
  canShareChat: boolean;
  oversight: DeptOversightRecord[];
  onCreate: () => void;
  onEdit: (o: DeptOversightRecord) => void;
  onDelete: (kind: DeptKind, id: string, title: string) => void;
  onRequestPublish: (kind: DeptKind, id: string) => void;
  onQuickApprove: (kind: DeptKind, id: string) => void;
  onShareChat: (o: DeptOversightRecord) => void;
}) {
  if (oversight.length === 0) {
    return (
      <div className="cmj-card p-6">
        <EmptyState
          icon={Eye}
          title="No hay registros de veeduría juvenil"
          description="Documenta el control social y seguimiento sobre políticas públicas, planes de desarrollo y programas para la juventud."
          actionLabel={canManageOversight ? 'Registrar veeduría' : undefined}
          onAction={canManageOversight ? onCreate : undefined}
        />
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {oversight.map((o) => {
        const pubMeta = PUB_STATUS_META[o.publicationStatus];
        const riskMeta = RISK_LABELS[o.riskLevel];
        const canModify = canManageOversight && (o.authorUid === uid || isLeadership || canApprovePublish);
        return (
          <article key={o.id} className="cmj-card p-5 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className={`inline-flex items-center gap-1 font-bold uppercase ${riskMeta.cls}`}>
                <ShieldAlert className="h-3.5 w-3.5" />
                {riskMeta.label} · {OVERSIGHT_STATUS_LABELS[o.status]}
              </span>
              <span className={`inline-flex items-center gap-1 font-semibold ${pubMeta.cls}`}>
                {pubMeta.label}
              </span>
            </div>

            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">{o.title}</h3>
              <p className="text-xs text-slate-500 mt-0.5">
                Entidad vigilada:{' '}
                <strong className="text-slate-700 dark:text-slate-300">{o.watchedEntity}</strong> ·{' '}
                {o.policyOrPlan}
              </p>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-wrap">
              {o.findings}
            </p>

            {o.recommendations && (
              <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 p-3 text-[11px] text-slate-600 dark:text-slate-300">
                <strong className="text-slate-800 dark:text-slate-100">Recomendaciones:</strong>{' '}
                {o.recommendations}
              </div>
            )}

            {o.publicationStatus === 'rechazado' && o.rejectionReason && (
              <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 px-3 py-2 text-[11px] text-rose-800 dark:text-rose-200">
                <strong>Observación Presidencia:</strong> {o.rejectionReason}
              </div>
            )}

            <div className="mt-auto pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 text-[11px] text-slate-500 min-w-0">
                <span className="truncate">Por {o.authorName}</span>
                {o.evidenceUrl && (
                  <a
                    href={o.evidenceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400 hover:underline shrink-0"
                  >
                    <Download className="h-3 w-3" /> {o.evidenceName || 'Evidencia'}
                  </a>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {canModify &&
                  (o.publicationStatus === 'privado' || o.publicationStatus === 'rechazado') && (
                    <button
                      type="button"
                      onClick={() => onRequestPublish('oversight', o.id)}
                      className="min-h-[34px] inline-flex items-center gap-1 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/30 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 cursor-pointer"
                    >
                      <Send className="h-3 w-3" /> Solicitar publicación
                    </button>
                  )}
                {canApprovePublish && o.publicationStatus === 'pendiente_presidencia' && (
                  <button
                    type="button"
                    onClick={() => onQuickApprove('oversight', o.id)}
                    className="min-h-[34px] inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer"
                  >
                    <CheckCircle2 className="h-3 w-3" /> Publicar
                  </button>
                )}
                {canShareChat && (
                  <button
                    type="button"
                    onClick={() => onShareChat(o)}
                    aria-label={`Compartir ${o.title} en Chat`}
                    className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-emerald-500 cursor-pointer"
                  >
                    <MessageSquareShare className="h-3.5 w-3.5" />
                  </button>
                )}
                {canModify && (
                  <>
                    <button
                      type="button"
                      onClick={() => onEdit(o)}
                      aria-label={`Editar ${o.title}`}
                      className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete('oversight', o.id, o.title)}
                      aria-label={`Eliminar ${o.title}`}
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
