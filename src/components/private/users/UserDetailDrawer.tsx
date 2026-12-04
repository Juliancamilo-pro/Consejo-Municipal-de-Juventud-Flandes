import React, { useEffect } from 'react';
import { CalendarClock, Mail, Phone, Shield, ShieldAlert, X } from 'lucide-react';
import { formatBogotaDate } from '../../../lib/roleTerms';
import { isGrantActive } from '../../../lib/permissions';
import type {
  Commission,
  CouncilorPrivate,
  GrantedPermission,
  PublicCouncilor,
  RoleTerm,
} from '../../../types/cmj';
import { AvatarBadge } from '../../public/AvatarBadge';
import { VerifiedBadge } from '../../VerifiedBadge';
import { formatAffiliation, getRoleBadgeClasses } from './usersShared';

export function UserDetailDrawer({
  councilor,
  privateInfo,
  commissions,
  roleTerms,
  grantedPermissions,
  onClose,
}: {
  councilor: PublicCouncilor | null;
  privateInfo?: CouncilorPrivate;
  commissions: Commission[];
  roleTerms: RoleTerm[];
  grantedPermissions: GrantedPermission[];
  onClose: () => void;
}) {
  useEffect(() => {
    if (!councilor) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [councilor, onClose]);

  if (!councilor) return null;

  const userTerms = roleTerms.filter((t) => t.councilorUid === councilor.uid);
  const activeGrants = grantedPermissions.filter(
    (g) => g.userUid === councilor.uid && isGrantActive(g)
  );
  const suspensionReason =
    councilor.suspensionReason || privateInfo?.suspensionReason || '';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="user-drawer-title"
      className="fixed inset-0 z-50 flex justify-end bg-slate-950/60 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="w-full max-w-md h-full overflow-y-auto bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 shadow-2xl p-6 space-y-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <AvatarBadge
              name={councilor.fullName}
              photoUrl={councilor.photoUrl}
              thumbUrl={councilor.photoThumbUrl}
              mediumUrl={councilor.photoMediumUrl}
              accentColor={
                commissions.find((c) => c.id === councilor.commissionId)?.accentColor
              }
              statusIndicator={councilor.active ? 'active' : 'inactive'}
              size="md"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h3
                  id="user-drawer-title"
                  className="text-base font-bold text-slate-900 dark:text-white truncate"
                >
                  {councilor.fullName}
                </h3>
                {councilor.verificado && <VerifiedBadge size="xs" />}
              </div>
              <span
                className={`mt-1 inline-block rounded-md px-2 py-0.5 text-[11px] font-semibold ${getRoleBadgeClasses(
                  councilor.roleLabel
                )}`}
              >
                {councilor.roleLabel}
              </span>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar detalle de consejero"
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Estado y motivo de suspensión */}
        {!councilor.active && (
          <div className="rounded-2xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/70 dark:bg-rose-950/30 p-3.5 text-xs text-rose-800 dark:text-rose-200 space-y-1">
            <p className="font-bold flex items-center gap-1.5">
              <ShieldAlert className="h-4 w-4" /> Cuenta inactiva o suspendida
            </p>
            <p>
              Motivo: {suspensionReason || 'Sin motivo registrado.'}
            </p>
          </div>
        )}

        {/* Información de contacto y filiación */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-2.5 text-xs">
          <div className="flex items-center gap-2 text-slate-700 dark:text-slate-200">
            <Mail className="h-3.5 w-3.5 text-slate-400 shrink-0" />
            <span className="truncate">
              {privateInfo?.email || councilor.email || 'Activación pendiente'}
            </span>
          </div>
          {(privateInfo?.phone || councilor.phone) && (
            <div className="flex items-center gap-2 text-slate-700 dark:text-slate-200 font-mono-num">
              <Phone className="h-3.5 w-3.5 text-slate-400 shrink-0" />
              <span>{privateInfo?.phone || councilor.phone}</span>
            </div>
          )}
          <div className="pt-1 border-t border-slate-100 dark:border-slate-800 space-y-1 text-slate-600 dark:text-slate-300">
            <p>
              <strong>Comisión:</strong> {councilor.commissionName || 'Sin comisión'}
            </p>
            <p>
              <strong>Filiación:</strong>{' '}
              {formatAffiliation(councilor.affiliationType, councilor.affiliationName)}
            </p>
            {councilor.neighborhood && (
              <p>
                <strong>Barrio / Sector:</strong> {councilor.neighborhood}
              </p>
            )}
          </div>
        </div>

        {/* Periodos de cargo (roleTerms) */}
        <div className="space-y-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
            <CalendarClock className="h-3.5 w-3.5 text-[var(--cmj-accent)]" />
            Periodos y Cargos Institucionales ({userTerms.length})
          </h4>
          {userTerms.length === 0 ? (
            <p className="text-xs text-slate-500">Sin periodos especiales registrados.</p>
          ) : (
            <div className="space-y-2">
              {userTerms.map((term) => (
                <div
                  key={term.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3 text-xs space-y-0.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-slate-900 dark:text-white">
                      {term.roleLabel}
                    </span>
                    <span className="text-[11px] font-semibold uppercase text-emerald-700 dark:text-emerald-400">
                      {term.status}
                    </span>
                  </div>
                  <p className="text-[11px] font-mono-num text-slate-500">
                    Inicio: {term.startDate ? formatBogotaDate(term.startDate) : 'Por definir'}
                    {term.endDate ? ` · Fin: ${formatBogotaDate(term.endDate)}` : ''}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Permisos especiales activos */}
        <div className="space-y-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 flex items-center gap-1.5">
            <Shield className="h-3.5 w-3.5 text-[var(--cmj-accent)]" />
            Permisos Especiales Vigentes ({activeGrants.length})
          </h4>
          {activeGrants.length === 0 ? (
            <p className="text-xs text-slate-500">Solo permisos base de su cargo.</p>
          ) : (
            <div className="space-y-1.5">
              {activeGrants.map((g) => (
                <div
                  key={g.id}
                  className="rounded-xl border border-emerald-200/70 dark:border-emerald-900/50 bg-emerald-50/40 dark:bg-emerald-950/20 px-3 py-2 text-xs"
                >
                  <p className="font-semibold text-slate-900 dark:text-white">
                    {g.permissionLabel}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {g.targetModule} ·{' '}
                    {g.durationType === 'permanente'
                      ? 'Permanente'
                      : `Hasta ${g.expiresAt?.slice(0, 10) || '—'}`}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
