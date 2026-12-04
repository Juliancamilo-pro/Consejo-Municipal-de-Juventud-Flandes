import { getPermissionMeta } from '../lib/permissions';
import type { PermissionKey } from '../types/cmj';
import { usePermissions as usePermissionContext } from '../components/private/PermissionGate';

export function usePermissions() {
  const ctx = usePermissionContext();

  const requestPermission = (permission: PermissionKey, commissionId?: string) => {
    const meta = getPermissionMeta(permission);
    ctx.openRequestPermission({
      permissionKey: permission,
      targetModule: meta.module,
      commissionId,
    });
  };

  return {
    ...ctx,
    requestPermission,
    getPermissionMeta,
  };
}
