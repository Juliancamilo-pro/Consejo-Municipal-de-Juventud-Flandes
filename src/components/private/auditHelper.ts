import { apiRequest } from '../../lib/apiClient';
import type { AuditDiffSnapshot, AuditSeverity, RoleLabel } from '../../types/cmj';

export async function recordAudit(params: {
  uid: string;
  actorName: string;
  actorRoleLabel: RoleLabel;
  action: string;
  module: string;
  targetTitle: string;
  severity?: AuditSeverity;
  diffJson?: AuditDiffSnapshot;
}): Promise<void> {
  try {
    await apiRequest('/api/audit', {
      method: 'POST',
      body: {
        action: params.action.slice(0, 180),
        module: params.module.slice(0, 80),
        targetTitle: params.targetTitle.slice(0, 180),
        severity: params.severity || 'info',
        diffJson: params.diffJson || undefined,
      },
      skipRefresh: true,
    });
  } catch {
    // Registro no bloqueante
  }
}
