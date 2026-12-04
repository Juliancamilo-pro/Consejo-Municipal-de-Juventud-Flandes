import React from 'react';
import { FileText, Plus, ShieldCheck, Users, X } from 'lucide-react';
import type {
  Commission,
  DocumentsFilterPrefill,
  PortalActa,
  PortalDocument,
  PrivateModule,
  PublicCouncilor,
} from '../../../types/cmj';
import type { PreviewMediaPayload } from '../../MediaPreviewModal';

export function CommissionWorkspaceSidebar({
  commission,
  members,
  availableMemberCandidates,
  canManageMembers,
  memberCandidateUid,
  updatingMember,
  commDocs,
  commActas,
  onSetMemberCandidateUid,
  onMemberChange,
  onOpenDocuments,
  onPreviewDoc,
  onNavigateModule,
}: {
  commission: Commission;
  members: PublicCouncilor[];
  availableMemberCandidates: PublicCouncilor[];
  canManageMembers: boolean;
  memberCandidateUid: string;
  updatingMember: boolean;
  commDocs: PortalDocument[];
  commActas: PortalActa[];
  onSetMemberCandidateUid: (uid: string) => void;
  onMemberChange: (action: 'add' | 'remove', uid: string) => void;
  onOpenDocuments?: (prefill: DocumentsFilterPrefill) => void;
  onPreviewDoc: (payload: PreviewMediaPayload) => void;
  onNavigateModule?: (mod: PrivateModule) => void;
}) {
  return (
    <div className="lg:col-span-4 space-y-5">
      <div className="cmj-card p-5 space-y-3">
        <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
          <Users className="h-4 w-4 text-emerald-700" /> Integrantes ({members.length})
        </h3>
        {canManageMembers && (
          <div className="flex gap-1.5">
            <select
              aria-label="Vincular consejero a comisión"
              value={memberCandidateUid}
              onChange={(e) => onSetMemberCandidateUid(e.target.value)}
              className="flex-1 min-w-0 min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1 text-xs"
            >
              <option value="">Agregar consejero activo...</option>
              {availableMemberCandidates.map((c) => (
                <option key={c.uid} value={c.uid}>
                  {c.fullName} ({c.roleLabel})
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={!memberCandidateUid || updatingMember}
              onClick={() => onMemberChange('add', memberCandidateUid)}
              aria-label="Agregar integrante"
              className="min-h-[38px] shrink-0 rounded-xl bg-emerald-700 px-3 py-1 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
        {members.length === 0 ? (
          <p className="text-xs text-slate-500">Sin consejeros asignados aún.</p>
        ) : (
          <ul className="space-y-2 text-xs">
            {members.map((m) => (
              <li key={m.id} className="flex items-center justify-between gap-2">
                <span className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                  {m.fullName}
                </span>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="text-[11px] text-slate-500">{m.roleLabel}</span>
                  {canManageMembers && m.uid !== commission.coordinatorUid && (
                    <button
                      type="button"
                      disabled={updatingMember}
                      onClick={() => onMemberChange('remove', m.uid)}
                      title="Retirar de la comisión"
                      aria-label={`Retirar a ${m.fullName}`}
                      className="rounded p-1 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="cmj-card p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <FileText className="h-4 w-4 text-emerald-600" /> Documentos ({commDocs.length})
          </h3>
          {onOpenDocuments && (
            <button
              type="button"
              onClick={() =>
                onOpenDocuments({
                  folder: 'Comisiones',
                  linkedEntityType: 'commission',
                  linkedEntityId: commission.id,
                })
              }
              className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
            >
              Abrir archivo
            </button>
          )}
        </div>
        {commDocs.length === 0 ? (
          <p className="text-xs text-slate-500">No hay actas o informes asociados.</p>
        ) : (
          <ul className="space-y-2 text-xs">
            {commDocs.map((d) => (
              <li key={d.id}>
                <button
                  type="button"
                  onClick={() =>
                    onPreviewDoc({
                      title: d.title,
                      url: d.fileUrl,
                      fileName: d.fileName,
                      mediaType: d.mimeType.includes('pdf') ? 'pdf' : 'document',
                    })
                  }
                  className="text-left font-medium text-blue-600 dark:text-cyan-400 hover:underline truncate w-full cursor-pointer"
                >
                  {d.title} ({d.version})
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="cmj-card p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-emerald-700 dark:text-emerald-400" /> Actas ({commActas.length})
          </h3>
          {onNavigateModule && (
            <button
              type="button"
              onClick={() => onNavigateModule('actas')}
              className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
            >
              Ir a Actas
            </button>
          )}
        </div>
        {commActas.length === 0 ? (
          <p className="text-xs text-slate-500">Aún no hay actas asociadas a esta comisión.</p>
        ) : (
          <ul className="space-y-2 text-xs">
            {commActas.slice(0, 6).map((a) => (
              <li
                key={a.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 px-3 py-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-num text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                    {a.consecutive}
                  </span>
                  <span className="text-[10px] font-semibold uppercase text-slate-500">
                    {a.status}
                  </span>
                </div>
                <p className="font-semibold text-slate-800 dark:text-slate-100 truncate mt-0.5">
                  {a.title}
                </p>
                <p className="font-mono-num text-[10px] text-slate-500">
                  {a.meetingDate} · Quórum {a.quorumCount}/{a.quorumRequired}
                </p>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
