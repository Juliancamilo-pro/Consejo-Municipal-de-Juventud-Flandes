import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  History,
  Info,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { useAudit } from '../../hooks/useAudit';
import { formatBogotaDateTime } from '../../lib/roleTerms';
import type { AuditDiffSnapshot, AuditLog, AuditSeverity, PublicCouncilor, RoleTerm } from '../../types/cmj';
import { ExportMenu } from '../export/ExportMenu';
import { DataToolbar, PaginationBar } from '../ui/DataTableUI';
import { usePermissions } from './PermissionGate';

function formatAuditDate(value: unknown): string {
  if (!value) return '';
  return formatBogotaDateTime(String(value));
}

const SEVERITY_META: Record<
  AuditSeverity,
  { label: string; badgeClass: string; Icon: React.ComponentType<{ className?: string }> }
> = {
  info: {
    label: 'Informativa',
    badgeClass: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
    Icon: Info,
  },
  warning: {
    label: 'Advertencia',
    badgeClass: 'bg-amber-50 text-amber-800 border border-amber-200 dark:bg-amber-950/50 dark:text-amber-200 dark:border-amber-800',
    Icon: AlertTriangle,
  },
  critical: {
    label: 'Crítica',
    badgeClass: 'bg-rose-50 text-rose-800 border border-rose-200 dark:bg-rose-950/50 dark:text-rose-200 dark:border-rose-800',
    Icon: ShieldAlert,
  },
};

function hasDiffContent(diff?: AuditDiffSnapshot | null): boolean {
  if (!diff) return false;
  const hasBefore = Boolean(diff.before && Object.keys(diff.before).length > 0);
  const hasAfter = Boolean(diff.after && Object.keys(diff.after).length > 0);
  const hasFields = Boolean(diff.changedFields && diff.changedFields.length > 0);
  return hasBefore || hasAfter || hasFields;
}

export function AuditLogModule({
  auditLogs,
  publicCouncilors = [],
  roleTerms = [],
}: {
  auditLogs: AuditLog[];
  publicCouncilors?: PublicCouncilor[];
  roleTerms?: RoleTerm[];
}) {
  const { can } = usePermissions();
  const {
    search,
    setSearch,
    moduleFilter,
    setModuleFilter,
    severityFilter,
    setSeverityFilter,
    actorFilter,
    setActorFilter,
    dateFrom,
    setDateFrom,
    dateTo,
    setDateTo,
    modules,
    actors,
    filteredLogs,
    verifying,
    verifyResult,
    verifyChain,
  } = useAudit(auditLogs);

  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [verifyError, setVerifyError] = useState('');

  const totalPages = Math.max(1, Math.ceil(filteredLogs.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedLogs = filteredLogs.slice((safePage - 1) * pageSize, safePage * pageSize);

  const hasActiveFilters =
    search.trim() !== '' ||
    moduleFilter !== 'todos' ||
    actorFilter !== 'todos' ||
    severityFilter !== 'todas' ||
    dateFrom !== '' ||
    dateTo !== '';

  const resetFilters = () => {
    setSearch('');
    setModuleFilter('todos');
    setActorFilter('todos');
    setSeverityFilter('todas');
    setDateFrom('');
    setDateTo('');
    setPage(1);
  };

  const handleVerify = async () => {
    setVerifyError('');
    try {
      await verifyChain();
    } catch (err) {
      setVerifyError(
        err instanceof Error ? err.message : 'No fue posible verificar la integridad de la bitácora.'
      );
    }
  };

  const toggleExpand = (id: string) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="cmj-card p-6 space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <History className="h-5 w-5 text-emerald-700 dark:text-emerald-400" />
            Historial de Auditoría Inmutable
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Trazabilidad encadenada SHA-256 de acciones críticas realizadas en el portal ({filteredLogs.length} de {auditLogs.length}).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {can('auditoria.ver') && (
            <button
              type="button"
              onClick={handleVerify}
              disabled={verifying}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/80 dark:bg-emerald-950/40 px-3.5 py-2 text-xs font-semibold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 cursor-pointer disabled:opacity-60"
            >
              <ShieldCheck className="h-4 w-4 shrink-0" />
              {verifying ? 'Verificando cadena...' : 'Verificar integridad SHA-256'}
            </button>
          )}
          {can('auditoria.exportar') && (
            <ExportMenu
              compact
              disabled={filteredLogs.length === 0}
              formats={['xlsx', 'pdf', 'csv']}
              getOptions={() => ({
                fileType: 'Auditoria',
                reportTitle: 'Registro Oficial de Auditoría del Portal CMJ',
                moduleName: 'Auditoría',
                filtersSummary: [
                  `Módulo: ${moduleFilter === 'todos' ? 'Todos' : moduleFilter}`,
                  `Responsable: ${actorFilter === 'todos' ? 'Todos' : actorFilter}`,
                  `Severidad: ${severityFilter === 'todas' ? 'Todas' : SEVERITY_META[severityFilter].label}`,
                  dateFrom ? `Desde: ${dateFrom}` : '',
                  dateTo ? `Hasta: ${dateTo}` : '',
                  search.trim() ? `Búsqueda: "${search.trim()}"` : '',
                ]
                  .filter(Boolean)
                  .join(' · '),
                signatures: {
                  scope: 'cmj',
                  roleTerms,
                  publicCouncilors,
                },
                kpis: [
                  { label: 'Eventos listados', value: filteredLogs.length },
                  {
                    label: 'Eventos críticos',
                    value: filteredLogs.filter((l) => l.severity === 'critical').length,
                  },
                ],
                columns: [
                  { key: 'fecha', header: 'Fecha / Hora', type: 'text', minWidth: 18, maxWidth: 24 },
                  { key: 'severidad', header: 'Severidad', type: 'text', minWidth: 12, maxWidth: 16 },
                  { key: 'responsable', header: 'Responsable', type: 'text', minWidth: 20, maxWidth: 28 },
                  { key: 'cargo', header: 'Cargo', type: 'text', minWidth: 14, maxWidth: 18 },
                  { key: 'modulo', header: 'Módulo', type: 'text', minWidth: 18, maxWidth: 26 },
                  { key: 'accion', header: 'Acción', type: 'text', minWidth: 24, maxWidth: 36, wrap: true },
                  { key: 'objetivo', header: 'Elemento Afectado', type: 'text', minWidth: 24, maxWidth: 40, wrap: true },
                  { key: 'huella', header: 'Huella SHA-256', type: 'text', minWidth: 16, maxWidth: 22 },
                ],
                rows: filteredLogs.map((a) => {
                  const sev = (a.severity || 'info') as AuditSeverity;
                  return {
                    fecha: formatAuditDate(a.createdAt) || '—',
                    severidad: SEVERITY_META[sev]?.label || 'Informativa',
                    responsable: a.actorName,
                    cargo: a.actorRoleLabel,
                    modulo: a.module,
                    accion: a.action,
                    objetivo: a.targetTitle,
                    huella: a.entryHash ? a.entryHash.slice(0, 14) : 'Legado',
                  };
                }),
              })}
            />
          )}
        </div>
      </div>

      {verifyError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 px-4 py-3 text-xs text-rose-800 dark:text-rose-200 flex items-center gap-2"
        >
          <ShieldAlert className="h-4 w-4 shrink-0" />
          <span>{verifyError}</span>
        </div>
      )}

      {verifyResult && (
        <div
          className={`rounded-2xl border p-4 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
            verifyResult.validChain
              ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-100'
              : 'border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 text-rose-900 dark:text-rose-100'
          }`}
        >
          <div className="flex items-start gap-2.5">
            {verifyResult.validChain ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-700 dark:text-emerald-400 shrink-0 mt-0.5" />
            ) : (
              <ShieldAlert className="h-4 w-4 text-rose-700 dark:text-rose-400 shrink-0 mt-0.5" />
            )}
            <div className="space-y-0.5">
              <p className="font-bold">
                {verifyResult.validChain
                  ? 'Cadena SHA-256 íntegra y verificada sin alteraciones'
                  : `Alerta de integridad: ${verifyResult.brokenIds.length} registro(s) con inconsistencia de huella`}
              </p>
              <p className="opacity-85">
                {verifyResult.chainedCount} registros encadenados · {verifyResult.legacyCount} legados históricos · Verificado:{' '}
                {formatBogotaDateTime(verifyResult.checkedAt)}
              </p>
              {!verifyResult.validChain && verifyResult.brokenIds.length > 0 && (
                <p className="font-mono-num text-[11px]">
                  IDs afectados: {verifyResult.brokenIds.join(', ')}
                </p>
              )}
            </div>
          </div>
          {verifyResult.latestHash && (
            <span className="font-mono-num text-[11px] rounded-lg bg-white/80 dark:bg-slate-900/80 px-2.5 py-1 border border-current/15 shrink-0">
              Último hash: {verifyResult.latestHash.slice(0, 14)}…
            </span>
          )}
        </div>
      )}

      <div className="space-y-2.5">
        <DataToolbar
          search={search}
          onSearchChange={(val) => {
            setSearch(val);
            setPage(1);
          }}
          searchPlaceholder="Filtrar por consejero, acción, módulo o elemento..."
        >
          <select
            aria-label="Filtrar por módulo"
            value={moduleFilter}
            onChange={(e) => {
              setModuleFilter(e.target.value);
              setPage(1);
            }}
            className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
          >
            <option value="todos">Todos los módulos</option>
            {modules.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrar por responsable"
            value={actorFilter}
            onChange={(e) => {
              setActorFilter(e.target.value);
              setPage(1);
            }}
            className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
          >
            <option value="todos">Todos los usuarios</option>
            {actors.map((actor) => (
              <option key={actor} value={actor}>
                {actor}
              </option>
            ))}
          </select>

          <select
            aria-label="Filtrar por severidad"
            value={severityFilter}
            onChange={(e) => {
              setSeverityFilter(e.target.value as 'todas' | AuditSeverity);
              setPage(1);
            }}
            className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
          >
            <option value="todas">Todas las severidades</option>
            <option value="info">Informativa</option>
            <option value="warning">Advertencia</option>
            <option value="critical">Crítica</option>
          </select>
        </DataToolbar>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <label className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
            <span>Desde:</span>
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setPage(1);
              }}
              className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs"
            />
          </label>
          <label className="inline-flex items-center gap-1.5 text-slate-600 dark:text-slate-300">
            <span>Hasta:</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setPage(1);
              }}
              className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs"
            />
          </label>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={resetFilters}
              className="min-h-[40px] inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Limpiar filtros
            </button>
          )}
        </div>
      </div>

      {pagedLogs.length === 0 ? (
        <p className="text-xs text-slate-500 py-8 text-center">
          Sin eventos registrados para los filtros seleccionados.
        </p>
      ) : (
        <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
          {pagedLogs.map((a) => {
            const sev: AuditSeverity = a.severity || 'info';
            const sevInfo = SEVERITY_META[sev] || SEVERITY_META.info;
            const SevIcon = sevInfo.Icon;
            const hasDiff = hasDiffContent(a.diffJson);
            const isExpanded = Boolean(expandedIds[a.id]);
            const isBroken = Boolean(verifyResult?.brokenIds?.includes(a.id));

            return (
              <div
                key={a.id}
                className={`py-3.5 space-y-2 ${
                  isBroken ? 'bg-rose-50/70 dark:bg-rose-950/20 -mx-2 px-2 rounded-xl' : ''
                }`}
              >
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[10px] font-semibold ${sevInfo.badgeClass}`}
                      >
                        <SevIcon className="h-3 w-3" />
                        {sevInfo.label}
                      </span>
                      <span className="font-bold text-slate-900 dark:text-white">{a.actorName}</span>
                      <span className="text-slate-400">·</span>
                      <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
                        {a.actorRoleLabel}
                      </span>
                      <span className="text-slate-400">·</span>
                      <span className="text-slate-600 dark:text-slate-300 font-medium">{a.module}</span>
                    </div>
                    <p className="text-slate-700 dark:text-slate-200 leading-relaxed">
                      {a.action}: <strong className="text-slate-900 dark:text-white">{a.targetTitle}</strong>
                    </p>
                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-500 font-mono-num">
                      {Boolean(a.createdAt) && <span>{formatAuditDate(a.createdAt)}</span>}
                      {a.entryHash && (
                        <span title={`Hash completo: ${a.entryHash}`}>
                          SHA-256: {a.entryHash.slice(0, 12)}…
                        </span>
                      )}
                    </div>
                  </div>

                  {hasDiff && (
                    <button
                      type="button"
                      onClick={() => toggleExpand(a.id)}
                      className="min-h-[36px] inline-flex items-center gap-1 self-start rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                    >
                      {isExpanded ? (
                        <>
                          Ocultar cambios <ChevronUp className="h-3.5 w-3.5" />
                        </>
                      ) : (
                        <>
                          Ver cambios <ChevronDown className="h-3.5 w-3.5" />
                        </>
                      )}
                    </button>
                  )}
                </div>

                {hasDiff && isExpanded && a.diffJson && (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/70 p-3 space-y-2">
                    {a.diffJson.changedFields && a.diffJson.changedFields.length > 0 && (
                      <p className="text-[11px] text-slate-600 dark:text-slate-300">
                        Campos modificados:{' '}
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {a.diffJson.changedFields.join(' · ')}
                        </span>
                      </p>
                    )}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                      {a.diffJson.before && (
                        <div>
                          <p className="text-[10px] font-bold uppercase tracking-wider text-rose-700 dark:text-rose-400 mb-1">
                            Antes
                          </p>
                          <pre className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-2 text-[11px] text-slate-700 dark:text-slate-300 overflow-x-auto max-h-48">
                            {JSON.stringify(a.diffJson.before, null, 2)}
                          </pre>
                        </div>
                      )}
                      {a.diffJson.after && (
                        <div>
                          <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 mb-1">
                            Después
                          </p>
                          <pre className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-2 text-[11px] text-slate-700 dark:text-slate-300 overflow-x-auto max-h-48">
                            {JSON.stringify(a.diffJson.after, null, 2)}
                          </pre>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <PaginationBar
        totalItems={filteredLogs.length}
        page={safePage}
        pageSize={pageSize}
        onPageChange={setPage}
        onPageSizeChange={setPageSize}
        pageSizeOptions={[15, 30, 50]}
      />
    </div>
  );
}
export default AuditLogModule;
