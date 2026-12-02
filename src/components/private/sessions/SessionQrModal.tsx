import React from 'react';
import { CheckCircle2, Clock, QrCode, RefreshCw } from 'lucide-react';
import type { CouncilSession } from '../../../types/cmj';
import { ResponsiveModal } from '../../ui/DataTableUI';
import { DeterministicQrSvg } from './sessionShared';

export function SessionQrModal({
  open,
  onClose,
  session,
  qrRemainingText,
  qrExpired,
  canManageAttendance,
  rotatingQr,
  onRotateQr,
  onQuickSelfCheckIn,
  checkingIn,
  myStatus,
}: {
  open: boolean;
  onClose: () => void;
  session: CouncilSession | null;
  qrRemainingText: string;
  qrExpired: boolean;
  canManageAttendance: boolean;
  rotatingQr: boolean;
  onRotateQr: () => void;
  onQuickSelfCheckIn: () => void;
  checkingIn: boolean;
  myStatus?: string;
}) {
  if (!session) return null;
  const lateAfterMinutes = session.lateAfterMinutes || 15;
  const alreadyCheckedIn = myStatus === 'presente' || myStatus === 'tarde';

  return (
    <ResponsiveModal
      open={open}
      onClose={onClose}
      title="Proyección de Código QR y Check-in"
      subtitle={`${session.title} · ${session.dateIso}${session.timeRange ? ` (${session.timeRange})` : ''}`}
      maxWidthClass="sm:max-w-lg"
    >
      <div className="space-y-5 text-center">
        <div className="rounded-3xl border border-emerald-200 dark:border-emerald-900/60 bg-gradient-to-b from-emerald-50/80 to-white dark:from-emerald-950/30 dark:to-slate-950 p-6 flex flex-col items-center gap-4">
          <DeterministicQrSvg code={session.checkInCode || session.id} sizeClass="h-52 w-52 shadow-md" />
          <div>
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center justify-center gap-1.5">
              <QrCode className="h-3.5 w-3.5 text-emerald-700" /> Código único de sesión
            </p>
            <p className="mt-1 font-mono-num text-3xl sm:text-4xl font-black tracking-widest text-emerald-700 dark:text-emerald-400">
              {session.checkInCode || 'SIN CÓDIGO'}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 text-xs">
            <span
              className={`inline-flex items-center gap-1.5 font-mono-num font-bold ${
                qrExpired ? 'text-rose-600' : 'text-emerald-700 dark:text-emerald-400'
              }`}
            >
              <Clock className="h-3.5 w-3.5" />
              {qrExpired ? 'Código expirado' : `Expira en ${qrRemainingText}`}
            </span>
            <span className="text-slate-500">
              Tolerancia llegada a tiempo: <strong>{lateAfterMinutes} min</strong>
            </span>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5">
          {session.status !== 'finalizada' && !alreadyCheckedIn && (
            <button
              type="button"
              disabled={checkingIn || qrExpired}
              onClick={onQuickSelfCheckIn}
              className="min-h-[44px] flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
            >
              <CheckCircle2 className="h-4 w-4" />
              {checkingIn ? 'Registrando...' : 'Registrar mi asistencia en 1 toque'}
            </button>
          )}
          {alreadyCheckedIn && (
            <div className="min-h-[44px] flex-1 inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 dark:bg-emerald-950/30 px-4 py-2 text-xs font-bold text-emerald-700 dark:text-emerald-300">
              <CheckCircle2 className="h-4 w-4" /> Ya registraste asistencia ({myStatus})
            </div>
          )}
          {canManageAttendance && session.status !== 'finalizada' && (
            <button
              type="button"
              disabled={rotatingQr}
              onClick={onRotateQr}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2.5 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${rotatingQr ? 'animate-spin' : ''}`} />
              Rotar código
            </button>
          )}
        </div>
      </div>
    </ResponsiveModal>
  );
}
