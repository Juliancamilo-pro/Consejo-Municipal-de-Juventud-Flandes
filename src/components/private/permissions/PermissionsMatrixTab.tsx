import React, { useEffect, useState } from 'react';
import { History, Lock, RotateCcw, Save, Sliders } from 'lucide-react';
import { ApiRequestError, apiRequest, triggerPortalRefresh } from '../../../lib/apiClient';
import {
  BASE_ROLE_PERMISSIONS,
  PERMISSIONS_CATALOG,
  getBasePermissionsForRole,
} from '../../../lib/permissions';
import { formatBogotaDateTime } from '../../../lib/roleTerms';
import type { PermissionKey, RoleChangeHistoryEntry, RoleLabel } from '../../../types/cmj';
import { useToast } from '../../ToastProvider';
import { ALL_ROLES } from './permissionsShared';

export function PermissionsMatrixTab({
  roleLabel,
  canManageMatrix,
  rolePermissionOverrides,
  roleChangeHistory,
}: {
  roleLabel: RoleLabel;
  canManageMatrix: boolean;
  rolePermissionOverrides: Record<string, PermissionKey[]>;
  roleChangeHistory: RoleChangeHistoryEntry[];
}) {
  const { showToast } = useToast();
  const [selectedMatrixRole, setSelectedMatrixRole] = useState<RoleLabel>('Consejero');
  const [matrixDraft, setMatrixDraft] = useState<PermissionKey[]>(() =>
    getBasePermissionsForRole('Consejero', rolePermissionOverrides)
  );
  const [matrixSearch, setMatrixSearch] = useState('');
  const [savingMatrix, setSavingMatrix] = useState(false);

  useEffect(() => {
    setMatrixDraft(getBasePermissionsForRole(selectedMatrixRole, rolePermissionOverrides));
  }, [selectedMatrixRole, rolePermissionOverrides]);

  const isRoleLocked =
    !canManageMatrix || (selectedMatrixRole === 'Presidente' && roleLabel !== 'Presidente');
  const currentEffectiveBase = getBasePermissionsForRole(selectedMatrixRole, rolePermissionOverrides);
  const hasMatrixChanges =
    matrixDraft.length !== currentEffectiveBase.length ||
    matrixDraft.some((k) => !currentEffectiveBase.includes(k));

  const groupedCatalog = PERMISSIONS_CATALOG.reduce<Record<string, typeof PERMISSIONS_CATALOG>>(
    (acc, item) => {
      const q = matrixSearch.trim().toLowerCase();
      if (
        q &&
        !item.label.toLowerCase().includes(q) &&
        !item.moduleLabel.toLowerCase().includes(q) &&
        !item.key.toLowerCase().includes(q)
      ) {
        return acc;
      }
      if (!acc[item.moduleLabel]) acc[item.moduleLabel] = [];
      acc[item.moduleLabel].push(item);
      return acc;
    },
    {}
  );

  const isKeyLockedForRole = (key: PermissionKey): boolean => {
    if (selectedMatrixRole === 'Administrador técnico' && key === 'votaciones.votar') return true;
    if (
      selectedMatrixRole === 'Presidente' &&
      (key === 'usuarios.asignar_presidencia' || key === 'permisos.revocar')
    ) {
      return true;
    }
    return false;
  };

  const toggleMatrixPermission = (key: PermissionKey) => {
    if (isRoleLocked || isKeyLockedForRole(key)) return;
    setMatrixDraft((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  };

  const handleSaveMatrix = async () => {
    setSavingMatrix(true);
    try {
      await apiRequest('/api/roles/matrix', {
        method: 'PUT',
        body: {
          roleLabel: selectedMatrixRole,
          permissions: matrixDraft,
        },
      });
      showToast(`Matriz de permisos actualizada para el rol ${selectedMatrixRole}.`, 'success');
      triggerPortalRefresh();
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'No se pudo guardar la matriz del rol.',
        'error'
      );
    } finally {
      setSavingMatrix(false);
    }
  };

  const sortedHistory = [...roleChangeHistory].sort(
    (a, b) => Date.parse(b.createdAt || '') - Date.parse(a.createdAt || '')
  );

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Sliders className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
              Matriz editable Rol × Permiso
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Define los permisos base por cargo en tiempo real. El rol Administrador técnico nunca puede votar en mociones ni elecciones.
            </p>
          </div>
          {canManageMatrix && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={isRoleLocked || savingMatrix}
                onClick={() =>
                  setMatrixDraft([...(BASE_ROLE_PERMISSIONS[selectedMatrixRole] || [])])
                }
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Restablecer estándar
              </button>
              <button
                type="button"
                disabled={isRoleLocked || savingMatrix || !hasMatrixChanges}
                onClick={handleSaveMatrix}
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 px-4 py-1.5 text-xs font-bold text-white cursor-pointer whitespace-nowrap"
              >
                <Save className="h-3.5 w-3.5" />
                {savingMatrix ? 'Guardando...' : `Guardar matriz (${matrixDraft.length})`}
              </button>
            </div>
          )}
        </div>

        <div className="flex flex-wrap gap-2">
          {ALL_ROLES.map((r) => {
            const isCustom = Boolean(rolePermissionOverrides[r]);
            const active = selectedMatrixRole === r;
            return (
              <button
                key={r}
                type="button"
                onClick={() => setSelectedMatrixRole(r)}
                className={`min-h-[38px] inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                  active
                    ? 'bg-emerald-700 text-white'
                    : 'border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <span>{r}</span>
                {isCustom && (
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] ${
                      active
                        ? 'bg-white/20 text-white'
                        : 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                    }`}
                  >
                    Personalizado
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <input
            type="search"
            value={matrixSearch}
            onChange={(e) => setMatrixSearch(e.target.value)}
            placeholder="Filtrar permisos por módulo, nombre o clave..."
            className="w-full sm:max-w-sm min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs"
          />
          {isRoleLocked && (
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300">
              <Lock className="h-3.5 w-3.5" />
              {selectedMatrixRole === 'Presidente' && canManageMatrix
                ? 'Solo Presidencia puede modificar los permisos de Presidente.'
                : 'Vista de solo lectura según tu cargo.'}
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {Object.entries(groupedCatalog).map(([moduleLabel, items]) => (
            <div
              key={moduleLabel}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/50 p-4 space-y-2.5"
            >
              <h4 className="text-xs font-extrabold uppercase tracking-wider text-slate-600 dark:text-slate-300">
                {moduleLabel}
              </h4>
              <div className="space-y-2">
                {items.map((item) => {
                  const checked = matrixDraft.includes(item.key);
                  const lockedItem = isRoleLocked || isKeyLockedForRole(item.key);
                  return (
                    <label
                      key={item.key}
                      className={`flex items-start gap-2.5 rounded-xl border p-2.5 text-xs transition-colors ${
                        checked
                          ? 'border-emerald-200 dark:border-emerald-900/60 bg-white dark:bg-slate-900'
                          : 'border-slate-200/70 dark:border-slate-800 bg-white/60 dark:bg-slate-900/40'
                      } ${lockedItem ? 'opacity-70 cursor-not-allowed' : 'cursor-pointer'}`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={lockedItem}
                        onChange={() => toggleMatrixPermission(item.key)}
                        className="mt-0.5 h-4 w-4 rounded border-slate-300 text-emerald-700 accent-emerald-700 shrink-0"
                      />
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <span className="font-bold text-slate-900 dark:text-white">
                            {item.label}
                          </span>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                              item.riskLevel === 'alto'
                                ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300'
                                : item.riskLevel === 'medio'
                                  ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                                  : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                          >
                            {item.riskLevel}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {item.description}
                        </p>
                        {isKeyLockedForRole(item.key) && (
                          <p className="text-[10px] font-bold text-amber-700 dark:text-amber-300">
                            Regla institucional protegida
                          </p>
                        )}
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4">
        <div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <History className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
            Historial de cambios de rol ({sortedHistory.length})
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Trazabilidad oficial de designaciones, relevos y actualizaciones de cargo en el CMJ.
          </p>
        </div>

        {sortedHistory.length === 0 ? (
          <p className="text-xs text-slate-500 py-6 text-center">
            Aún no se han registrado cambios de rol en el historial.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2.5 px-2 font-semibold">Fecha</th>
                  <th className="py-2.5 px-2 font-semibold">Consejero / Usuario</th>
                  <th className="py-2.5 px-2 font-semibold">Rol anterior → Nuevo rol</th>
                  <th className="py-2.5 px-2 font-semibold">Autorizado por</th>
                  <th className="py-2.5 px-2 font-semibold">Motivo</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {sortedHistory.map((h) => (
                  <tr key={h.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                    <td className="py-2.5 px-2 font-mono-num text-[11px] text-slate-500 whitespace-nowrap">
                      {formatBogotaDateTime(h.createdAt)}
                    </td>
                    <td className="py-2.5 px-2 font-bold text-slate-900 dark:text-white">
                      {h.targetName}
                    </td>
                    <td className="py-2.5 px-2">
                      <span className="text-slate-500">{h.previousRole}</span>
                      <span className="mx-1.5 text-emerald-600 font-bold">→</span>
                      <span className="font-bold text-emerald-700 dark:text-emerald-400">
                        {h.newRole}
                      </span>
                    </td>
                    <td className="py-2.5 px-2 text-slate-700 dark:text-slate-200">{h.actorName}</td>
                    <td className="py-2.5 px-2 text-slate-500 dark:text-slate-400">
                      {h.reason || 'Actualización administrativa'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
