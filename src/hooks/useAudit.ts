import { useCallback, useMemo, useState } from 'react';
import { apiRequest } from '../lib/apiClient';
import type { AuditLog, AuditSeverity } from '../types/cmj';

export interface AuditVerifyResult {
  ok: boolean;
  totalLogs: number;
  chainedCount: number;
  legacyCount: number;
  validChain: boolean;
  brokenIds: string[];
  latestHash: string | null;
  checkedAt: string;
}

export function useAudit(auditLogs: AuditLog[]) {
  const [search, setSearch] = useState('');
  const [moduleFilter, setModuleFilter] = useState('todos');
  const [severityFilter, setSeverityFilter] = useState<'todas' | AuditSeverity>('todas');
  const [actorFilter, setActorFilter] = useState('todos');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [verifyResult, setVerifyResult] = useState<AuditVerifyResult | null>(null);

  const modules = useMemo(
    () => Array.from(new Set(auditLogs.map((l) => l.module).filter(Boolean))).sort(),
    [auditLogs]
  );

  const actors = useMemo(
    () => Array.from(new Set(auditLogs.map((l) => l.actorName).filter(Boolean))).sort(),
    [auditLogs]
  );

  const filteredLogs = useMemo(() => {
    const q = search.trim().toLowerCase();
    return auditLogs.filter((l) => {
      if (moduleFilter !== 'todos' && l.module !== moduleFilter) return false;
      if (actorFilter !== 'todos' && l.actorName !== actorFilter) return false;
      const sev: AuditSeverity = l.severity || 'info';
      if (severityFilter !== 'todas' && sev !== severityFilter) return false;
      if (dateFrom || dateTo) {
        const day = l.createdAt ? new Date(String(l.createdAt)).toISOString().slice(0, 10) : '';
        if (dateFrom && day && day < dateFrom) return false;
        if (dateTo && day && day > dateTo) return false;
      }
      if (!q) return true;
      return (
        l.action.toLowerCase().includes(q) ||
        l.actorName.toLowerCase().includes(q) ||
        l.module.toLowerCase().includes(q) ||
        l.targetTitle.toLowerCase().includes(q)
      );
    });
  }, [auditLogs, search, moduleFilter, severityFilter, actorFilter, dateFrom, dateTo]);

  const verifyChain = useCallback(async () => {
    setVerifying(true);
    try {
      const res = await apiRequest<AuditVerifyResult>('/api/audit/verify', { skipRefresh: true });
      setVerifyResult(res);
      return res;
    } finally {
      setVerifying(false);
    }
  }, []);

  return {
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
  };
}
