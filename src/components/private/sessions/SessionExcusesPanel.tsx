import React, { useMemo, useState } from 'react';
import { Check, ExternalLink, FileWarning, Paperclip, X } from 'lucide-react';
import type { CouncilSession, PublicCouncilor, SessionExcuse } from '../../../types/cmj';
import { AvatarBadge } from '../../public/AvatarBadge';

export function SessionExcusesPanel({
  session,
  currentUserUid,
  activeCouncilors,
  canManageAttendance,
  onOpenSubmitExcuse,
  onDecideExcuse,
}: {
  session: CouncilSession;
  currentUserUid: string;
  activeCouncilors: PublicCouncilor[];
  canManageAttendance: boolean;
  onOpenSubmitExcuse: (targetUid: string) => void;
  onDecideExcuse: (targetUid: string, decision: 'aprobada' | 'rechazada', reviewNote: string) => Promise<void>;
}) {
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({});
  const [decidingUid, setDecidingUid] = useState<string | null>(null);

  const excuseEntries = useMemo(() => {
    const raw = session.excuses || {};
    return Object.entries(raw)
      .map(([cUid, exc]) => {
        const councilor = activeCouncilors.find((c) => c.uid === cUid);
        const status: SessionExcuse['status'] =
          exc.status || (session.attendance?.[cUid] === 'excusa' ? 'aprobada' : 'pendiente');
        return {
          uid: cUid,
          councilorName: councilor?.fullName || cUid,
          councilorRole: councilor?.roleLabel || 'Consejero(a)',
          photoUrl: councilor?.photoUrl,
          photoThumbUrl: councilor?.photoThumbUrl,
          excuse: { ...exc, status },
        };
      })
      .sort((a, b) => (b.excuse.submittedAt || '').localeCompare(a.excuse.submittedAt || ''));
  }, [session, activeCouncilors]);

  const pendingExcuses = excuseEntries.filter((e) => e.excuse.status === 'pendiente');
  const resolvedExcuses = excuseEntries.filter((e) => e.excuse.status !== 'pendiente');
  const myExcuse = excuseEntries.find((e) => e.uid === currentUserUid);

  const handleDecision = async (targetUid: string, decision: 'aprobada' | 'rechazada') => {
    setDecidingUid(targetUid);
    try {
      await onDecideExcuse(targetUid, decision, reviewNotes[targetUid] || '');
    } finally {
      setDecidingUid(null);
    }
  };

  if (excuseEntries.length === 0 && session.status === 'finalizada') {
    return null;
  }

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/60 p-4 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-800 dark:text-slate-100 flex items-center gap-1.5">
            <FileWarning className="h-4 w-4 text-blue-600" />
            Flujo Formal de Excusas ({pendingExcuses.length} pendientes · {resolvedExcuses.length} resueltas)
          </h4>
          <p className="text-[11px] text-slate-500">
            Las excusas quedan en revisión hasta que Secretaría o Mesa Directiva las apruebe o rechace.
          </p>
        </div>
        {session.status !== 'finalizada' && (
          <button
            type="button"
            onClick={() => onOpenSubmitExcuse(currentUserUid)}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 cursor-pointer"
          >
            <Paperclip className="h-3.5 w-3.5" />
            {myExcuse ? 'Actualizar mi excusa' : 'Radicar mi excusa'}
          </button>
        )}
      </div>

      {myExcuse && (
        <div className="rounded-xl border border-blue-200 dark:border-blue-900/50 bg-blue-50/60 dark:bg-blue-950/20 p-3 text-xs space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-slate-900 dark:text-white">Mi excusa radicada</span>
            <span
              className={`font-bold uppercase text-[11px] ${
                myExcuse.excuse.status === 'aprobada'
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : myExcuse.excuse.status === 'rechazada'
                    ? 'text-rose-600 dark:text-rose-400'
                    : 'text-amber-700 dark:text-amber-400'
              }`}
            >
              {myExcuse.excuse.status === 'aprobada'
                ? 'Aprobada'
                : myExcuse.excuse.status === 'rechazada'
                  ? 'Rechazada'
                  : 'Pendiente de revisión'}
            </span>
          </div>
          <p className="text-slate-700 dark:text-slate-300">{myExcuse.excuse.reason}</p>
          {myExcuse.excuse.reviewNote && (
            <p className="text-[11px] text-slate-600 dark:text-slate-400">
              Nota de revisión ({myExcuse.excuse.reviewedByName || 'Secretaría'}): {myExcuse.excuse.reviewNote}
            </p>
          )}
        </div>
      )}

      {pendingExcuses.length > 0 && (
        <div className="space-y-2.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400">
            Bandeja pendiente por decidir ({pendingExcuses.length})
          </p>
          {pendingExcuses.map((item) => (
            <div
              key={item.uid}
              className="rounded-xl border border-amber-200 dark:border-amber-900/50 bg-amber-50/40 dark:bg-amber-950/15 p-3.5 space-y-2.5"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  <AvatarBadge
                    name={item.councilorName}
                    photoUrl={item.photoUrl}
                    thumbUrl={item.photoThumbUrl}
                    size="xs"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {item.councilorName}
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {item.councilorRole} · {new Date(item.excuse.submittedAt).toLocaleString('es-CO')}
                    </p>
                  </div>
                </div>
                {item.excuse.attachmentUrl && (
                  <a
                    href={item.excuse.attachmentUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-blue-700 dark:text-cyan-400 hover:underline"
                  >
                    {item.excuse.attachmentName || 'Ver soporte'} <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
              <p className="text-xs text-slate-700 dark:text-slate-200">{item.excuse.reason}</p>
              {canManageAttendance && (
                <div className="flex flex-col sm:flex-row gap-2 pt-1">
                  <input
                    type="text"
                    value={reviewNotes[item.uid] || ''}
                    onChange={(e) =>
                      setReviewNotes((prev) => ({ ...prev, [item.uid]: e.target.value }))
                    }
                    placeholder="Observación de aprobación o rechazo (opcional)..."
                    className="flex-1 min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
                  />
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={decidingUid === item.uid}
                      onClick={() => handleDecision(item.uid, 'aprobada')}
                      className="min-h-[40px] inline-flex items-center gap-1 rounded-xl bg-emerald-700 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-emerald-800 cursor-pointer disabled:opacity-60"
                    >
                      <Check className="h-3.5 w-3.5" /> Aprobar
                    </button>
                    <button
                      type="button"
                      disabled={decidingUid === item.uid}
                      onClick={() => handleDecision(item.uid, 'rechazada')}
                      className="min-h-[40px] inline-flex items-center gap-1 rounded-xl bg-rose-600 px-3.5 py-1.5 text-xs font-bold text-white hover:bg-rose-700 cursor-pointer disabled:opacity-60"
                    >
                      <X className="h-3.5 w-3.5" /> Rechazar
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {resolvedExcuses.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Excusas resueltas ({resolvedExcuses.length})
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {resolvedExcuses.map((item) => (
              <div
                key={item.uid}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/50 p-3 text-xs space-y-1"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-900 dark:text-white truncate">
                    {item.councilorName}
                  </span>
                  <span
                    className={`text-[11px] font-bold uppercase ${
                      item.excuse.status === 'aprobada' ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600'
                    }`}
                  >
                    {item.excuse.status}
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2">
                  {item.excuse.reason}
                </p>
                {item.excuse.reviewNote && (
                  <p className="text-[11px] text-slate-500">Nota: {item.excuse.reviewNote}</p>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
