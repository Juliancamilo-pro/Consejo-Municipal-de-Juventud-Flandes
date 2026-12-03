import { apiRequest, getAuthTokenInMemory } from '../apiClient';

let lastAuditKey = '';
let lastAuditTs = 0;

export async function logClientExportAudit(params: {
  module: string;
  format: string;
  targetTitle: string;
  recordCount?: number;
}): Promise<void> {
  try {
    if (!getAuthTokenInMemory()) return;
    const key = `${params.module}|${params.format}|${params.targetTitle}`;
    const now = Date.now();
    if (key === lastAuditKey && now - lastAuditTs < 2500) return;
    lastAuditKey = key;
    lastAuditTs = now;

    const countNote =
      typeof params.recordCount === 'number' && params.recordCount > 0
        ? ` (${params.recordCount} registros)`
        : '';

    await apiRequest('/api/audit', {
      method: 'POST',
      skipRefresh: true,
      body: {
        action: `Exportó en ${params.format.toUpperCase()}${countNote}`,
        module: params.module.slice(0, 75),
        targetTitle: params.targetTitle.slice(0, 175),
      },
    });
  } catch {
    // Non-blocking audit logging
  }
}
