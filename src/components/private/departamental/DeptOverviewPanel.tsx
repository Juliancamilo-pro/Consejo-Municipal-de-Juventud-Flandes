import React, { useEffect, useState } from 'react';
import {
  CalendarClock,
  FileText,
  Layers,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { apiRequest } from '../../../lib/apiClient';
import type { DeptTab } from './deptShared';

interface DeptSummaryResponse {
  totals: {
    proposals: number;
    oversight: number;
    reports: number;
    pendingApprovals: number;
    published: number;
    highRiskAlerts: number;
  };
  oversightByRisk: {
    alto: number;
    medio: number;
    bajo: number;
  };
  proposalByStatus: {
    borrador: number;
    radicada: number;
    en_concertacion: number;
    aprobada: number;
    archivada: number;
  };
  commissionBreakdown: Array<{
    commissionId: string;
    commissionName: string;
    proposalsCount: number;
    oversightCount: number;
    reportsCount: number;
    workPlansCount: number;
  }>;
  upcomingSessions: Array<{
    id: string;
    title: string;
    dateIso: string;
    status: string;
  }>;
  recentAgendaProposalsCount: number;
}

export function DeptOverviewPanel({
  refreshSignature,
  canApprovePublish,
  onSelectTab,
}: {
  refreshSignature: string;
  canApprovePublish: boolean;
  onSelectTab: (tab: DeptTab) => void;
}) {
  const [summary, setSummary] = useState<DeptSummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    apiRequest<DeptSummaryResponse>('/api/departamental/summary', { skipRefresh: true })
      .then((res) => {
        if (!cancelled) setSummary(res);
      })
      .catch(() => {
        if (!cancelled) setSummary(null);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [refreshSignature]);

  if (loading && !summary) {
    return (
      <div className="cmj-card p-6 text-xs text-slate-500 text-center">
        Calculando tablero departamental...
      </div>
    );
  }

  if (!summary) return null;

  const { totals, oversightByRisk, proposalByStatus, commissionBreakdown, upcomingSessions } = summary;
  const totalRisk = Math.max(1, oversightByRisk.alto + oversightByRisk.medio + oversightByRisk.bajo);

  return (
    <div className="space-y-4">
      {/* Tarjetas resumen */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <button
          type="button"
          onClick={() => onSelectTab('propuestas')}
          className="cmj-card p-4 text-left hover:border-emerald-500 transition-colors cursor-pointer"
        >
          <p className="text-[11px] font-semibold text-slate-500 flex items-center gap-1.5">
            <FileText className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
            Propuestas departamentales
          </p>
          <p className="text-2xl font-extrabold font-mono-num text-slate-900 dark:text-white mt-1">
            {totals.proposals}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5 font-mono-num">
            {proposalByStatus.aprobada} aprobadas · {proposalByStatus.en_concertacion} en concertación
          </p>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('veeduria')}
          className="cmj-card p-4 text-left hover:border-rose-500 transition-colors cursor-pointer"
        >
          <p className="text-[11px] font-semibold text-slate-500 flex items-center gap-1.5">
            <ShieldAlert className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400" />
            Veedurías y alertas
          </p>
          <p className="text-2xl font-extrabold font-mono-num text-slate-900 dark:text-white mt-1">
            {totals.oversight}
          </p>
          <p className="text-[11px] text-rose-600 dark:text-rose-400 mt-0.5 font-mono-num font-semibold">
            {totals.highRiskAlerts} riesgo alto
          </p>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab('informes')}
          className="cmj-card p-4 text-left hover:border-emerald-500 transition-colors cursor-pointer"
        >
          <p className="text-[11px] font-semibold text-slate-500 flex items-center gap-1.5">
            <Layers className="h-3.5 w-3.5 text-purple-600 dark:text-purple-400" />
            Informes e interlocución
          </p>
          <p className="text-2xl font-extrabold font-mono-num text-slate-900 dark:text-white mt-1">
            {totals.reports}
          </p>
          <p className="text-[11px] text-emerald-700 dark:text-emerald-400 mt-0.5 font-mono-num">
            {totals.published} publicados en Transparencia
          </p>
        </button>

        <button
          type="button"
          onClick={() => onSelectTab(canApprovePublish ? 'aprobaciones' : 'propuestas')}
          className="cmj-card p-4 text-left hover:border-amber-500 transition-colors cursor-pointer"
        >
          <p className="text-[11px] font-semibold text-slate-500 flex items-center gap-1.5">
            <ShieldCheck className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
            Pendientes Presidencia
          </p>
          <p className="text-2xl font-extrabold font-mono-num text-amber-600 dark:text-amber-400 mt-1">
            {totals.pendingApprovals}
          </p>
          <p className="text-[11px] text-slate-500 mt-0.5 font-mono-num">
            {summary.recentAgendaProposalsCount} puntos de agenda pendientes
          </p>
        </button>
      </div>

      {/* Analítica y articulación */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Embudo de propuestas y riesgo de veedurías */}
        <div className="lg:col-span-5 cmj-card p-5 space-y-4">
          <div className="space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Embudo de propuestas
            </h3>
            <div className="grid grid-cols-5 gap-1.5 text-center">
              {(
                [
                  ['Borrador', proposalByStatus.borrador],
                  ['Radicada', proposalByStatus.radicada],
                  ['Concert.', proposalByStatus.en_concertacion],
                  ['Aprobada', proposalByStatus.aprobada],
                  ['Archivada', proposalByStatus.archivada],
                ] as const
              ).map(([label, val]) => (
                <div
                  key={label}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 p-2 bg-slate-50/70 dark:bg-slate-950/60"
                >
                  <p className="text-base font-extrabold font-mono-num text-slate-900 dark:text-white">
                    {val}
                  </p>
                  <p className="text-[10px] text-slate-500 truncate">{label}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
              Distribución de riesgo en veeduría
            </h3>
            <div className="h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden flex">
              <div
                className="bg-rose-600 h-full"
                style={{ width: `${(oversightByRisk.alto / totalRisk) * 100}%` }}
                title={`Alto: ${oversightByRisk.alto}`}
              />
              <div
                className="bg-amber-500 h-full"
                style={{ width: `${(oversightByRisk.medio / totalRisk) * 100}%` }}
                title={`Medio: ${oversightByRisk.medio}`}
              />
              <div
                className="bg-emerald-600 h-full"
                style={{ width: `${(oversightByRisk.bajo / totalRisk) * 100}%` }}
                title={`Bajo: ${oversightByRisk.bajo}`}
              />
            </div>
            <div className="flex flex-wrap gap-3 text-[11px] font-mono-num text-slate-600 dark:text-slate-300">
              <span className="text-rose-600 dark:text-rose-400 font-semibold">
                Alto: {oversightByRisk.alto}
              </span>
              <span className="text-amber-700 dark:text-amber-400 font-semibold">
                Medio: {oversightByRisk.medio}
              </span>
              <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                Bajo: {oversightByRisk.bajo}
              </span>
            </div>
          </div>

          {upcomingSessions.length > 0 && (
            <div className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1">
                <CalendarClock className="h-3.5 w-3.5" /> Próximas sesiones para concertación
              </p>
              <div className="space-y-1">
                {upcomingSessions.map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between gap-2 text-xs text-slate-700 dark:text-slate-300"
                  >
                    <span className="truncate">{s.title}</span>
                    <span className="font-mono-num text-[11px] text-slate-500 shrink-0">
                      {s.dateIso}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Articulación por comisión */}
        <div className="lg:col-span-7 cmj-card p-5 space-y-3">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Articulación departamental por comisión y plan de trabajo
          </h3>
          {commissionBreakdown.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">Sin comisiones configuradas.</p>
          ) : (
            <div className="cmj-table-wrap">
              <table className="cmj-table text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
                    <th className="py-2 text-left font-semibold">Comisión</th>
                    <th className="py-2 text-right font-semibold">Propuestas</th>
                    <th className="py-2 text-right font-semibold">Veedurías</th>
                    <th className="py-2 text-right font-semibold">Informes</th>
                    <th className="py-2 text-right font-semibold">Metas Plan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {commissionBreakdown.map((row) => (
                    <tr key={row.commissionId}>
                      <td className="py-2 pr-2 font-medium text-slate-800 dark:text-slate-200">
                        {row.commissionName}
                      </td>
                      <td className="py-2 text-right font-mono-num">{row.proposalsCount}</td>
                      <td className="py-2 text-right font-mono-num">{row.oversightCount}</td>
                      <td className="py-2 text-right font-mono-num">{row.reportsCount}</td>
                      <td className="py-2 text-right font-mono-num font-bold text-emerald-700 dark:text-emerald-400">
                        {row.workPlansCount}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
