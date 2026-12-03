import type {
  DeptOversightRecord,
  DeptProposal,
  DeptPublicationStatus,
} from '../../../types/cmj';

export type DeptTab = 'resumen' | 'propuestas' | 'veeduria' | 'informes' | 'aprobaciones';
export type DeptKind = 'proposals' | 'oversight' | 'reports';

export const PUB_STATUS_META: Record<DeptPublicationStatus, { label: string; cls: string }> = {
  privado: {
    label: 'Privado interno',
    cls: 'text-slate-600 dark:text-slate-400',
  },
  pendiente_presidencia: {
    label: 'Pendiente Presidencia',
    cls: 'text-amber-700 dark:text-amber-400',
  },
  publicado: {
    label: 'Publicado en Portal',
    cls: 'text-emerald-700 dark:text-emerald-400',
  },
  rechazado: {
    label: 'Devuelto por Presidencia',
    cls: 'text-rose-600 dark:text-rose-400',
  },
};

export const PROPOSAL_STATUS_LABELS: Record<DeptProposal['status'], string> = {
  borrador: 'Borrador',
  radicada: 'Radicada',
  en_concertacion: 'En concertación',
  aprobada: 'Aprobada / Acogida',
  archivada: 'Archivada',
};

export const OVERSIGHT_STATUS_LABELS: Record<DeptOversightRecord['status'], string> = {
  en_seguimiento: 'En seguimiento',
  alerta: 'Alerta temprana',
  subsanada: 'Subsanada',
  cerrada: 'Cerrada',
};

export const RISK_LABELS: Record<DeptOversightRecord['riskLevel'], { label: string; cls: string }> = {
  bajo: { label: 'Riesgo bajo', cls: 'text-emerald-700 dark:text-emerald-400' },
  medio: { label: 'Riesgo medio', cls: 'text-amber-700 dark:text-amber-400' },
  alto: { label: 'Riesgo alto', cls: 'text-rose-600 dark:text-rose-400' },
};
