import { isGrantActive } from '../../../lib/permissions';
import type {
  GrantedPermission,
  PermissionKey,
  PermissionRequest,
  RoleLabel,
} from '../../../types/cmj';

export const STATUS_META: Record<
  PermissionRequest['status'],
  { label: string; badgeClass: string }
> = {
  pendiente_presidente: {
    label: 'Paso 1/3 · Presidencia',
    badgeClass: 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300',
  },
  pendiente_vicepresidente: {
    label: 'Paso 2/3 · Vicepresidencia',
    badgeClass: 'bg-sky-100 text-sky-800 dark:bg-sky-950/50 dark:text-sky-300',
  },
  pendiente_secretario: {
    label: 'Paso 3/3 · Secretaría',
    badgeClass: 'bg-indigo-100 text-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-300',
  },
  aprobada: {
    label: 'Aprobada y Activa',
    badgeClass: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300',
  },
  rechazada: {
    label: 'Rechazada',
    badgeClass: 'bg-rose-100 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300',
  },
  cancelada: {
    label: 'Cancelada',
    badgeClass: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  },
};

export const ROLE_APPROVAL_KEY: Record<'Presidente' | 'Vicepresidente' | 'Secretario', PermissionKey> = {
  Presidente: 'permisos.aprobar_presidencia',
  Vicepresidente: 'permisos.aprobar_vicepresidencia',
  Secretario: 'permisos.aprobar_secretaria',
};

export const ALL_ROLES: RoleLabel[] = [
  'Presidente',
  'Vicepresidente',
  'Secretario',
  'Consejero Departamental',
  'Consejero',
  'Administrador técnico',
];

export function formatDateTime(value: unknown): string {
  if (!value) return '—';
  const d = new Date(String(value));
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleString('es-CO', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

export function formatExpiryCountdown(expiresAt?: string): string | null {
  if (!expiresAt) return null;
  const ts = Date.parse(expiresAt);
  if (Number.isNaN(ts)) return null;
  const diffMs = ts - Date.now();
  if (diffMs <= 0) return 'Expirado';
  const hours = Math.floor(diffMs / 3_600_000);
  if (hours < 24) return `Quedan ${Math.max(1, hours)}h`;
  const days = Math.floor(hours / 24);
  return `Quedan ${days} ${days === 1 ? 'día' : 'días'}`;
}

export function isOverdue48h(req: PermissionRequest): boolean {
  if (!req.status.startsWith('pendiente_')) return false;
  const ref = new Date(String(req.updatedAt || req.createdAt || '')).getTime();
  if (Number.isNaN(ref)) return false;
  return Date.now() - ref >= 48 * 60 * 60 * 1000;
}

export type EffectiveRequestBadge = {
  state: 'pendiente' | 'aprobada' | 'rechazada' | 'vencida' | 'revocado' | 'cancelada';
  label: string;
  badgeClass: string;
};

export function getEffectiveRequestBadge(
  req: PermissionRequest,
  grants: GrantedPermission[]
): EffectiveRequestBadge {
  if (req.status.startsWith('pendiente_')) {
    const meta = STATUS_META[req.status];
    return {
      state: 'pendiente',
      label: `Pendiente · ${meta.label}`,
      badgeClass: meta.badgeClass,
    };
  }
  if (req.status === 'rechazada') {
    return {
      state: 'rechazada',
      label: STATUS_META.rechazada.label,
      badgeClass: STATUS_META.rechazada.badgeClass,
    };
  }
  if (req.status === 'cancelada') {
    return {
      state: 'cancelada',
      label: STATUS_META.cancelada.label,
      badgeClass: STATUS_META.cancelada.badgeClass,
    };
  }
  const linkedGrant = grants.find((g) => g.requestId === req.id);
  if (linkedGrant?.revokedAt) {
    return {
      state: 'revocado',
      label: 'Revocada',
      badgeClass: 'bg-rose-100 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300',
    };
  }
  const isExpiredByGrant = linkedGrant ? !isGrantActive(linkedGrant) : false;
  const expTs = req.expiresAt ? Date.parse(req.expiresAt) : NaN;
  const isExpiredByDate =
    req.durationType === 'temporal' && !Number.isNaN(expTs) && expTs <= Date.now();
  if (isExpiredByGrant || isExpiredByDate) {
    return {
      state: 'vencida',
      label: 'Vencida',
      badgeClass: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
    };
  }
  return {
    state: 'aprobada',
    label: 'Aprobada',
    badgeClass: STATUS_META.aprobada.badgeClass,
  };
}
