import type { AffiliationType, RoleLabel } from '../../../types/cmj';

export const MESA_UNIQUE_ROLES: RoleLabel[] = ['Presidente', 'Vicepresidente', 'Secretario'];

export function formatAffiliation(type?: AffiliationType, name?: string): string {
  if (!type && !name) return '—';
  const label =
    type === 'partido'
      ? 'Partido político'
      : type === 'fundacion'
      ? 'Fundación / Org.'
      : type === 'independiente'
      ? 'Independiente'
      : 'Filiación';
  return name ? `${label} · ${name}` : label;
}

export function getRoleBadgeClasses(role: RoleLabel): string {
  if (role === 'Presidente') {
    return 'bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300';
  }
  if (role === 'Vicepresidente') {
    return 'bg-sky-50 dark:bg-sky-950/60 text-sky-700 dark:text-sky-300';
  }
  if (role === 'Secretario') {
    return 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300';
  }
  if (role === 'Consejero Departamental') {
    return 'bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300';
  }
  if (role === 'Administrador técnico') {
    return 'bg-violet-50 dark:bg-violet-950/60 text-violet-700 dark:text-violet-300';
  }
  return 'bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-cyan-300';
}
