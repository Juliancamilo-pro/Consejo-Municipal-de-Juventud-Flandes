import React from 'react';
import { AlertTriangle, CheckCircle2, ShieldCheck } from 'lucide-react';
import type { PublicCouncilor, RoleLabel } from '../../../types/cmj';
import { MESA_UNIQUE_ROLES } from './usersShared';

export function BoardValidationBanner({
  publicCouncilors,
  unscheduledHandoversCount,
  onOpenRelevos,
}: {
  publicCouncilors: PublicCouncilor[];
  unscheduledHandoversCount: number;
  onOpenRelevos: () => void;
}) {
  const mesaStatus = MESA_UNIQUE_ROLES.map((role) => {
    const holders = publicCouncilors.filter(
      (c) => c.active && c.roleLabel === role && c.uid !== 'uid_presidente_bootstrap'
    );
    return { role: role as RoleLabel, holder: holders[0] || null, duplicates: holders.length > 1 };
  });

  const missingRoles = mesaStatus.filter((m) => !m.holder).map((m) => m.role);

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-slate-100">
          <ShieldCheck className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
          Estado de la Mesa Directiva CMJ
        </div>
        {unscheduledHandoversCount > 0 && (
          <button
            type="button"
            onClick={onOpenRelevos}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300 hover:underline cursor-pointer"
          >
            <AlertTriangle className="h-3.5 w-3.5" />
            {unscheduledHandoversCount} relevo(s) esperando fecha de entrega
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
        {mesaStatus.map((item) => (
          <div
            key={item.role}
            className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2"
          >
            <div className="min-w-0">
              <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                {item.role}
              </p>
              <p className="font-bold text-slate-900 dark:text-white truncate">
                {item.holder ? item.holder.fullName : 'Vacante'}
              </p>
            </div>
            {item.holder ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertTriangle className="h-4 w-4 text-amber-500 shrink-0" />
            )}
          </div>
        ))}
      </div>

      {missingRoles.length > 0 && (
        <p className="text-[11px] text-amber-700 dark:text-amber-300">
          Cargos pendientes de asignación titular: {missingRoles.join(', ')}.
        </p>
      )}
    </div>
  );
}
