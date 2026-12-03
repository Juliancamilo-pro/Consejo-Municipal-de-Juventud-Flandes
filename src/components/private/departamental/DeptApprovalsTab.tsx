import React from 'react';
import { CheckCircle2, Download, ShieldCheck, XCircle } from 'lucide-react';
import { EmptyState } from '../../ui/AnimatedPrimitives';
import type { DeptKind } from './deptShared';

export interface PendingDeptApprovalItem {
  kind: DeptKind;
  kindLabel: string;
  id: string;
  title: string;
  authorName: string;
  detail: string;
  subtitle: string;
  fileUrl?: string;
  fileName?: string;
}

export function DeptApprovalsTab({
  pendingApprovals,
  decidingPubId,
  onApprove,
  onOpenReject,
}: {
  pendingApprovals: PendingDeptApprovalItem[];
  decidingPubId: string | null;
  onApprove: (kind: DeptKind, id: string) => void;
  onOpenReject: (item: PendingDeptApprovalItem) => void;
}) {
  return (
    <div className="cmj-card p-6 space-y-4">
      <div className="flex items-center gap-2">
        <ShieldCheck className="h-5 w-5 text-emerald-700 dark:text-emerald-400" />
        <div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            Bandeja de Publicación Ciudadana (Exclusivo Presidencia)
          </h3>
          <p className="text-xs text-slate-500">
            Revisa las propuestas, veedurías e informes departamentales antes de habilitar su visibilidad en Transparencia.
          </p>
        </div>
      </div>

      {pendingApprovals.length === 0 ? (
        <EmptyState
          icon={CheckCircle2}
          title="Sin publicaciones departamentales pendientes"
          description="Cuando el Consejero Departamental solicite publicar un registro en el portal público, aparecerá aquí para tu autorización."
        />
      ) : (
        <div className="space-y-3">
          {pendingApprovals.map((item) => (
            <div
              key={`${item.kind}-${item.id}`}
              className="rounded-2xl border border-amber-200 dark:border-amber-900/50 bg-amber-50/40 dark:bg-slate-950 p-4 space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <span className="text-[11px] font-bold uppercase text-amber-800 dark:text-amber-300">
                    {item.kindLabel} · Solicitado por {item.authorName}
                  </span>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-white mt-0.5">
                    {item.title}
                  </h4>
                  <p className="text-xs text-slate-500">{item.subtitle}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={decidingPubId === item.id}
                    onClick={() => onApprove(item.kind, item.id)}
                    className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer disabled:opacity-60 whitespace-nowrap"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" /> Aprobar y publicar
                  </button>
                  <button
                    type="button"
                    disabled={decidingPubId === item.id}
                    onClick={() => onOpenReject(item)}
                    className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-rose-200 dark:border-rose-900 px-3.5 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer disabled:opacity-60 whitespace-nowrap"
                  >
                    <XCircle className="h-3.5 w-3.5" /> Devolver
                  </button>
                </div>
              </div>
              <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed whitespace-pre-wrap">
                {item.detail}
              </p>
              {item.fileUrl && (
                <a
                  href={item.fileUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                >
                  <Download className="h-3.5 w-3.5" /> Ver adjunto ({item.fileName || 'Archivo'})
                </a>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
