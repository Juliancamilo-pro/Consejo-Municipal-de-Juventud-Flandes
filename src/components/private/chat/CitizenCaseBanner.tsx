import React, { useState } from 'react';
import { CheckCircle2, Scale, UserCheck } from 'lucide-react';
import type {
  CitizenCase,
  CitizenCaseStatus,
  Commission,
  PublicCouncilor,
} from '../../../types/cmj';
import { ResponsiveModal } from '../../ui/DataTableUI';

export function CitizenCaseBanner({
  citizenCase,
  legalNoticeChat = '',
  councilors = [],
  commissions = [],
  onUpdateCaseStatus,
  onReassignCase,
}: {
  citizenCase: CitizenCase;
  legalNoticeChat?: string;
  councilors?: PublicCouncilor[];
  commissions?: Commission[];
  onUpdateCaseStatus?: (caseId: string, status: CitizenCaseStatus) => Promise<void>;
  onReassignCase?: (
    caseId: string,
    target: { targetUid?: string; targetCommissionId?: string }
  ) => Promise<void>;
}) {
  const [caseStatusBusy, setCaseStatusBusy] = useState(false);
  const [showLegalStrip, setShowLegalStrip] = useState(false);
  const [reassignOpen, setReassignOpen] = useState(false);
  const [reassignMode, setReassignMode] = useState<'councilor' | 'commission'>('councilor');
  const [reassignTargetUid, setReassignTargetUid] = useState('');
  const [reassignCommId, setReassignCommId] = useState('');
  const [reassignBusy, setReassignBusy] = useState(false);

  return (
    <>
      <div className="border-b border-[var(--cmj-border)] bg-teal-50/75 dark:bg-teal-950/25 px-3 sm:px-4 py-2.5 space-y-2 shrink-0">
        <div className="flex flex-wrap items-center justify-between gap-2.5 text-xs">
          <div className="min-w-0 space-y-0.5">
            <p className="font-bold text-[var(--cmj-text)] truncate">
              {citizenCase.subject}
            </p>
            <p className="text-[11px] text-[var(--cmj-text-muted)] truncate">
              {citizenCase.citizenNeighborhood || 'Flandes'}
              {citizenCase.citizenOccupation ? ` · ${citizenCase.citizenOccupation}` : ''}
              {citizenCase.dueDate ? (
                <span className="font-mono-num"> · Plazo legal: {citizenCase.dueDate}</span>
              ) : null}
              {citizenCase.assignedName ? ` · Asignado: ${citizenCase.assignedName}` : ''}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {onUpdateCaseStatus && (
              <select
                disabled={caseStatusBusy}
                value={citizenCase.status}
                aria-label="Estado del caso ciudadano"
                onChange={async (e) => {
                  const next = e.target.value as CitizenCaseStatus;
                  setCaseStatusBusy(true);
                  try {
                    await onUpdateCaseStatus(citizenCase.id, next);
                  } finally {
                    setCaseStatusBusy(false);
                  }
                }}
                className="min-h-[36px] rounded-xl border border-[var(--cmj-border)] bg-[var(--cmj-surface)] px-2.5 py-1 text-[11px] font-bold text-[var(--cmj-text)] cursor-pointer disabled:opacity-60"
              >
                <option value="recibido">Recibido</option>
                <option value="en_tramite">En trámite</option>
                <option value="respondido">Respondido</option>
                <option value="cerrado">Cerrado</option>
              </select>
            )}

            {onReassignCase && (
              <button
                type="button"
                onClick={() => {
                  setReassignTargetUid(councilors[0]?.uid || '');
                  setReassignCommId(commissions[0]?.id || '');
                  setReassignOpen(true);
                }}
                className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl border border-[var(--cmj-border)] bg-[var(--cmj-surface)] px-3 py-1 text-[11px] font-semibold text-[var(--cmj-text)] hover:bg-[var(--cmj-surface-muted)] cursor-pointer whitespace-nowrap transition-colors"
              >
                <UserCheck className="h-3.5 w-3.5 text-teal-700 dark:text-teal-400" />
                Reasignar
              </button>
            )}

            {onUpdateCaseStatus && citizenCase.status !== 'cerrado' && (
              <button
                type="button"
                disabled={caseStatusBusy}
                onClick={async () => {
                  setCaseStatusBusy(true);
                  try {
                    await onUpdateCaseStatus(citizenCase.id, 'cerrado');
                  } finally {
                    setCaseStatusBusy(false);
                  }
                }}
                className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl bg-teal-700 hover:bg-teal-800 px-3 py-1 text-[11px] font-semibold text-white cursor-pointer disabled:opacity-60 whitespace-nowrap transition-colors"
              >
                <CheckCircle2 className="h-3.5 w-3.5" />
                Cerrar caso
              </button>
            )}

            {legalNoticeChat && (
              <button
                type="button"
                onClick={() => setShowLegalStrip((v) => !v)}
                title="Ver aviso legal del canal ciudadano"
                className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl border border-[var(--cmj-border)] bg-[var(--cmj-surface)] px-3 py-1 text-[11px] font-semibold text-[var(--cmj-text-muted)] hover:text-[var(--cmj-text)] cursor-pointer whitespace-nowrap transition-colors"
              >
                <Scale className="h-3.5 w-3.5" />
                Legal
              </button>
            )}
          </div>
        </div>

        {showLegalStrip && legalNoticeChat && (
          <p className="text-[11px] leading-relaxed text-slate-700 dark:text-slate-300 bg-[var(--cmj-surface)] rounded-xl border border-[var(--cmj-border)] p-3">
            {legalNoticeChat}
          </p>
        )}
      </div>

      <ResponsiveModal
        open={reassignOpen && Boolean(onReassignCase)}
        onClose={() => !reassignBusy && setReassignOpen(false)}
        title={`Reasignar caso ${citizenCase.radicado}`}
        subtitle="Asigna el seguimiento a otro consejero o a una comisión del CMJ."
        maxWidthClass="sm:max-w-md"
      >
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[var(--cmj-surface-muted)]">
            <button
              type="button"
              onClick={() => setReassignMode('councilor')}
              className={`py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                reassignMode === 'councilor'
                  ? 'bg-[var(--cmj-surface)] shadow-sm text-[var(--cmj-text)]'
                  : 'text-[var(--cmj-text-muted)]'
              }`}
            >
              A consejero
            </button>
            <button
              type="button"
              onClick={() => setReassignMode('commission')}
              className={`py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                reassignMode === 'commission'
                  ? 'bg-[var(--cmj-surface)] shadow-sm text-[var(--cmj-text)]'
                  : 'text-[var(--cmj-text-muted)]'
              }`}
            >
              A comisión
            </button>
          </div>

          {reassignMode === 'councilor' ? (
            <select
              value={reassignTargetUid}
              onChange={(e) => setReassignTargetUid(e.target.value)}
              aria-label="Seleccionar consejero destino"
              className="w-full rounded-xl border border-[var(--cmj-border)] bg-[var(--cmj-surface-muted)] px-3 py-2.5 text-xs"
            >
              <option value="">Selecciona un consejero activo...</option>
              {councilors
                .filter((c) => c.active)
                .map((c) => (
                  <option key={c.uid} value={c.uid}>
                    {c.fullName} — {c.roleLabel} ({c.commissionName || 'Sin comisión'})
                  </option>
                ))}
            </select>
          ) : (
            <select
              value={reassignCommId}
              onChange={(e) => setReassignCommId(e.target.value)}
              aria-label="Seleccionar comisión destino"
              className="w-full rounded-xl border border-[var(--cmj-border)] bg-[var(--cmj-surface-muted)] px-3 py-2.5 text-xs"
            >
              <option value="">Selecciona una comisión...</option>
              {commissions.map((comm) => (
                <option key={comm.id} value={comm.id}>
                  {comm.name}
                </option>
              ))}
            </select>
          )}

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              disabled={reassignBusy}
              onClick={() => setReassignOpen(false)}
              className="px-4 py-2 rounded-xl border border-[var(--cmj-border)] text-xs font-semibold cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={
                reassignBusy ||
                (reassignMode === 'councilor' ? !reassignTargetUid : !reassignCommId)
              }
              onClick={async () => {
                if (!onReassignCase) return;
                setReassignBusy(true);
                try {
                  await onReassignCase(
                    citizenCase.id,
                    reassignMode === 'councilor'
                      ? { targetUid: reassignTargetUid }
                      : { targetCommissionId: reassignCommId }
                  );
                  setReassignOpen(false);
                } finally {
                  setReassignBusy(false);
                }
              }}
              className="px-4 py-2 rounded-xl bg-teal-700 hover:bg-teal-800 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
            >
              {reassignBusy ? 'Reasignando...' : 'Confirmar reasignación'}
            </button>
          </div>
        </div>
      </ResponsiveModal>
    </>
  );
}
