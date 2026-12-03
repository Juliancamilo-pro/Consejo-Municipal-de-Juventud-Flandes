import React from 'react';
import {
  Building2,
  CheckCircle2,
  Download,
  Edit3,
  MessageSquareShare,
  Send,
  Trash2,
} from 'lucide-react';
import type { DeptInterlocutionReport } from '../../../types/cmj';
import { EmptyState } from '../../ui/AnimatedPrimitives';
import { PUB_STATUS_META, type DeptKind } from './deptShared';

export function DeptReportsTab({
  uid,
  isLeadership,
  canManageReports,
  canApprovePublish,
  canShareChat,
  reports,
  onCreate,
  onEdit,
  onDelete,
  onRequestPublish,
  onQuickApprove,
  onShareChat,
}: {
  uid: string;
  isLeadership: boolean;
  canManageReports: boolean;
  canApprovePublish: boolean;
  canShareChat: boolean;
  reports: DeptInterlocutionReport[];
  onCreate: () => void;
  onEdit: (r: DeptInterlocutionReport) => void;
  onDelete: (kind: DeptKind, id: string, title: string) => void;
  onRequestPublish: (kind: DeptKind, id: string) => void;
  onQuickApprove: (kind: DeptKind, id: string) => void;
  onShareChat: (r: DeptInterlocutionReport) => void;
}) {
  if (reports.length === 0) {
    return (
      <div className="cmj-card p-6">
        <EmptyState
          icon={Building2}
          title="No hay informes de interlocución departamental"
          description="Documenta sesiones ante el Consejo Departamental de Juventud del Tolima, compromisos intermunicipales y estrategias de participación."
          actionLabel={canManageReports ? 'Crear informe departamental' : undefined}
          onAction={canManageReports ? onCreate : undefined}
        />
      </div>
    );
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      {reports.map((r) => {
        const pubMeta = PUB_STATUS_META[r.publicationStatus];
        const canModify =
          canManageReports && (r.authorUid === uid || isLeadership || canApprovePublish);
        return (
          <article key={r.id} className="cmj-card p-5 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="font-bold uppercase tracking-wider text-purple-700 dark:text-purple-400">
                {r.reportPeriod} {r.sessionDate ? `· ${r.sessionDate}` : ''}
              </span>
              <span className={`inline-flex items-center gap-1 font-semibold ${pubMeta.cls}`}>
                {pubMeta.label}
              </span>
            </div>

            <div>
              <h3 className="text-base font-bold text-slate-900 dark:text-white">{r.title}</h3>
              <p className="text-xs text-slate-500 mt-0.5">{r.departamentalSpace}</p>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-wrap">
              {r.summary}
            </p>

            {r.agreements && (
              <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 p-3 text-[11px] text-slate-600 dark:text-slate-300">
                <strong className="text-slate-800 dark:text-slate-100">Acuerdos alcanzados:</strong>{' '}
                {r.agreements}
              </div>
            )}

            {r.participationStrategies && (
              <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200/80 dark:border-slate-800 p-3 text-[11px] text-slate-600 dark:text-slate-300">
                <strong className="text-slate-800 dark:text-slate-100">
                  Estrategias de participación:
                </strong>{' '}
                {r.participationStrategies}
              </div>
            )}

            {r.publicationStatus === 'rechazado' && r.rejectionReason && (
              <div className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 px-3 py-2 text-[11px] text-rose-800 dark:text-rose-200">
                <strong>Observación Presidencia:</strong> {r.rejectionReason}
              </div>
            )}

            <div className="mt-auto pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 text-[11px] text-slate-500 min-w-0">
                <span className="truncate">Por {r.authorName}</span>
                {r.attachmentUrl && (
                  <a
                    href={r.attachmentUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-emerald-700 dark:text-emerald-400 hover:underline shrink-0"
                  >
                    <Download className="h-3 w-3" /> {r.attachmentName || 'Informe'}
                  </a>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {canModify &&
                  (r.publicationStatus === 'privado' || r.publicationStatus === 'rechazado') && (
                    <button
                      type="button"
                      onClick={() => onRequestPublish('reports', r.id)}
                      className="min-h-[34px] inline-flex items-center gap-1 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/30 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 cursor-pointer"
                    >
                      <Send className="h-3 w-3" /> Solicitar publicación
                    </button>
                  )}
                {canApprovePublish && r.publicationStatus === 'pendiente_presidencia' && (
                  <button
                    type="button"
                    onClick={() => onQuickApprove('reports', r.id)}
                    className="min-h-[34px] inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer"
                  >
                    <CheckCircle2 className="h-3 w-3" /> Publicar
                  </button>
                )}
                {canShareChat && (
                  <button
                    type="button"
                    onClick={() => onShareChat(r)}
                    aria-label={`Compartir ${r.title} en Chat`}
                    className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-emerald-500 cursor-pointer"
                  >
                    <MessageSquareShare className="h-3.5 w-3.5" />
                  </button>
                )}
                {canModify && (
                  <>
                    <button
                      type="button"
                      onClick={() => onEdit(r)}
                      aria-label={`Editar ${r.title}`}
                      className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete('reports', r.id, r.title)}
                      aria-label={`Eliminar ${r.title}`}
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
