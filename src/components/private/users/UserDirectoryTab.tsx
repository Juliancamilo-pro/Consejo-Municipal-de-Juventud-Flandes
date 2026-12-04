import React, { useState } from 'react';
import {
  BadgeCheck,
  Camera,
  Check,
  Edit3,
  Eye,
  FileSpreadsheet,
  ShieldOff,
  Trash2,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import { ApiRequestError, apiRequest, triggerPortalRefresh } from '../../../lib/apiClient';
import { isGrantActive } from '../../../lib/permissions';
import type {
  AffiliationType,
  Commission,
  CouncilorPrivate,
  GrantedPermission,
  PublicCouncilor,
  RoleLabel,
  RoleTerm,
} from '../../../types/cmj';
import { ExportMenu } from '../../export/ExportMenu';
import { AvatarBadge } from '../../public/AvatarBadge';
import { useToast } from '../../ToastProvider';
import {
  DataToolbar,
  PaginationBar,
  SortableHeader,
} from '../../ui/DataTableUI';
import { VerifiedBadge } from '../../VerifiedBadge';
import { recordAudit } from '../auditHelper';
import { usePermissions } from '../PermissionGate';
import { formatAffiliation, getRoleBadgeClasses, MESA_UNIQUE_ROLES } from './usersShared';

export type DirectorySortField = 'fullName' | 'roleLabel' | 'commissionName' | 'active';

export function UserDirectoryTab({
  uid,
  actorName,
  actorRoleLabel,
  commissions,
  publicCouncilors,
  grantedPermissions,
  roleTerms,
  rows,
  pagedRows,
  search,
  onSearchChange,
  statusFilter,
  onStatusFilterChange,
  commissionFilter,
  onCommissionFilterChange,
  sortField,
  sortDir,
  onToggleSort,
  page,
  totalPages,
  pageSize,
  onPageChange,
  onPageSizeChange,
  unverifiedCount,
  canEditUsers,
  canSuspendUsers,
  canDeleteUsers,
  canSelectPresidente,
  canImportBulk,
  canExportUsers,
  onOpenBulkImport,
  onOpenDetail,
  onOpenPhoto,
  onRequestSuspend,
  onReactivate,
  onRequestDelete,
}: {
  uid: string;
  actorName: string;
  actorRoleLabel: RoleLabel;
  commissions: Commission[];
  publicCouncilors: PublicCouncilor[];
  grantedPermissions: GrantedPermission[];
  roleTerms: RoleTerm[];
  rows: Array<{ pub: PublicCouncilor; priv?: CouncilorPrivate }>;
  pagedRows: Array<{ pub: PublicCouncilor; priv?: CouncilorPrivate }>;
  search: string;
  onSearchChange: (val: string) => void;
  statusFilter: 'all' | 'active' | 'inactive' | 'unverified';
  onStatusFilterChange: (val: 'all' | 'active' | 'inactive' | 'unverified') => void;
  commissionFilter: string;
  onCommissionFilterChange: (val: string) => void;
  sortField: DirectorySortField;
  sortDir: 'asc' | 'desc';
  onToggleSort: (field: DirectorySortField) => void;
  page: number;
  totalPages: number;
  pageSize: number;
  onPageChange: (p: number) => void;
  onPageSizeChange: (ps: number) => void;
  unverifiedCount: number;
  canEditUsers: boolean;
  canSuspendUsers: boolean;
  canDeleteUsers: boolean;
  canSelectPresidente: boolean;
  canImportBulk: boolean;
  canExportUsers: boolean;
  onOpenBulkImport: () => void;
  onOpenDetail: (pub: PublicCouncilor, priv?: CouncilorPrivate) => void;
  onOpenPhoto: (pub: PublicCouncilor) => void;
  onRequestSuspend: (pub: PublicCouncilor) => void;
  onReactivate: (pub: PublicCouncilor) => void;
  onRequestDelete: (pub: PublicCouncilor) => void;
}) {
  const { showToast } = useToast();
  const { can } = usePermissions();

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editRole, setEditRole] = useState<RoleLabel>('Consejero');
  const [editComm, setEditComm] = useState('');
  const [editPhone, setEditPhone] = useState('');
  const [editAffType, setEditAffType] = useState<AffiliationType>('');
  const [editAffName, setEditAffName] = useState('');
  const [editReplaceExisting, setEditReplaceExisting] = useState(false);
  const [editConflictHolder, setEditConflictHolder] = useState<string | null>(null);
  const [savingEdit, setSavingEdit] = useState(false);

  const safePage = Math.min(page, Math.max(1, totalPages));

  const findOccupiedHolder = (role: RoleLabel, currentUid: string): string | null => {
    if (!MESA_UNIQUE_ROLES.includes(role)) return null;
    const match = publicCouncilors.find(
      (c) =>
        c.active &&
        c.roleLabel === role &&
        c.uid !== currentUid &&
        c.uid !== 'uid_presidente_bootstrap'
    );
    return match ? match.fullName : null;
  };

  const startEdit = (pub: PublicCouncilor, priv?: CouncilorPrivate) => {
    setEditingId(pub.id);
    setEditName(pub.fullName);
    setEditEmail(priv?.email || pub.email || '');
    setEditRole(pub.roleLabel);
    setEditComm(pub.commissionId || '');
    setEditPhone(priv?.phone || pub.phone || '');
    setEditAffType(pub.affiliationType || '');
    setEditAffName(pub.affiliationName || '');
    setEditReplaceExisting(false);
    setEditConflictHolder(null);
  };

  const handleSaveEdit = async (pub: PublicCouncilor) => {
    if (!editName.trim()) {
      showToast('El nombre no puede quedar vacío', 'error');
      return;
    }
    setSavingEdit(true);
    try {
      await apiRequest(`/api/councilors/${encodeURIComponent(pub.uid)}`, {
        method: 'PATCH',
        body: {
          fullName: editName.trim(),
          email: editEmail.trim().toLowerCase(),
          roleLabel: editRole,
          commissionId: editComm,
          phone: editPhone.trim(),
          affiliationType: editAffType,
          affiliationName: editAffName.trim(),
          replaceExistingRole: editReplaceExisting,
        },
      });
      await recordAudit({
        uid,
        actorName,
        actorRoleLabel,
        action: 'Actualizó cargo o datos de consejero',
        module: 'Usuarios y Mesa',
        targetTitle: `${editName.trim()} → ${editRole}`,
      });
      setEditingId(null);
      setEditConflictHolder(null);
      setEditReplaceExisting(false);
      triggerPortalRefresh();
      showToast('Datos actualizados', 'success');
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 409) {
        const holder = findOccupiedHolder(editRole, pub.uid) || 'titular actual';
        setEditConflictHolder(holder);
        showToast(err.message, 'info');
      } else {
        const msg =
          err instanceof ApiRequestError ? err.message : 'No se pudieron guardar los cambios';
        showToast(msg, 'error');
      }
    } finally {
      setSavingEdit(false);
    }
  };

  const handleToggleVerified = async (pub: PublicCouncilor) => {
    if (pub.uid === uid) {
      showToast('No puedes verificar tu propio perfil.', 'error');
      return;
    }
    const nextVerified = !pub.verificado;
    try {
      await apiRequest(`/api/councilors/${encodeURIComponent(pub.uid)}`, {
        method: 'PATCH',
        body: { verificado: nextVerified },
      });
      triggerPortalRefresh();
      showToast(
        nextVerified
          ? `${pub.fullName} verificado con insignia oficial`
          : `Se retiró la verificación de ${pub.fullName}`,
        nextVerified ? 'success' : 'info'
      );
    } catch (err) {
      const msg =
        err instanceof ApiRequestError ? err.message : 'No se pudo actualizar la verificación';
      showToast(msg, 'error');
    }
  };

  const buildDirectoryExportOptions = () => {
    const activeCount = rows.filter((r) => r.pub.active).length;
    return {
      fileType: 'Directorio-Consejeros',
      reportTitle: 'Directorio Oficial de Consejeros y Mesa Directiva',
      moduleName: 'Usuarios y Mesa Directiva',
      generatedBy: actorName,
      filtersSummary: `Estado: ${statusFilter} · Comisión: ${
        commissionFilter === 'all'
          ? 'Todas'
          : commissions.find((c) => c.id === commissionFilter)?.name || commissionFilter
      }`,
      signatures: {
        scope: 'cmj' as const,
        roleTerms,
        publicCouncilors,
        commissions,
      },
      kpis: [
        { label: 'Total listado', value: rows.length },
        { label: 'Activos', value: activeCount },
        { label: 'Inactivos', value: rows.length - activeCount },
      ],
      columns: [
        { key: 'nombre', header: 'Nombre Completo', type: 'text' as const, minWidth: 24, maxWidth: 38 },
        { key: 'cargo', header: 'Cargo / Mesa', type: 'text' as const, minWidth: 16, maxWidth: 22 },
        { key: 'correo', header: 'Correo Electrónico', type: 'text' as const, minWidth: 24, maxWidth: 36 },
        { key: 'telefono', header: 'Teléfono / WhatsApp', type: 'text' as const, minWidth: 16, maxWidth: 22 },
        { key: 'comision', header: 'Comisión', type: 'text' as const, minWidth: 22, maxWidth: 34 },
        { key: 'filiacion', header: 'Filiación / Partido / Org.', type: 'text' as const, minWidth: 22, maxWidth: 36, wrap: true },
        { key: 'estado', header: 'Estado', type: 'text' as const, minWidth: 12, maxWidth: 16, align: 'center' as const },
      ],
      rows: rows.map(({ pub, priv }) => ({
        nombre: pub.fullName,
        cargo: pub.roleLabel,
        correo: priv?.email || pub.email || 'Activación pendiente',
        telefono: priv?.phone || pub.phone || '—',
        comision: pub.commissionName || 'Sin comisión',
        filiacion: formatAffiliation(pub.affiliationType, pub.affiliationName),
        estado: pub.active ? 'Activo' : 'Inactivo',
      })),
    };
  };

  return (
    <div className="cmj-card p-6 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <h3 className="text-base font-bold text-slate-900 dark:text-white">
          Directorio Registrado ({rows.length})
        </h3>
        <div className="flex flex-wrap items-center gap-2">
          {canImportBulk && can('planillas.importar') && (
            <button
              type="button"
              onClick={onOpenBulkImport}
              className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
              Importar Excel/CSV
            </button>
          )}
          {canExportUsers && (
            <ExportMenu
              compact
              disabled={rows.length === 0}
              formats={['xlsx', 'pdf', 'csv']}
              getOptions={buildDirectoryExportOptions}
            />
          )}
        </div>
      </div>

      <DataToolbar
        search={search}
        onSearchChange={onSearchChange}
        searchPlaceholder="Buscar por nombre, correo, cargo, teléfono o partido..."
      >
        <select
          aria-label="Filtrar por estado"
          value={statusFilter}
          onChange={(e) =>
            onStatusFilterChange(
              e.target.value as 'all' | 'active' | 'inactive' | 'unverified'
            )
          }
          className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
        >
          <option value="all">Todos los estados</option>
          <option value="active">Solo activos</option>
          <option value="unverified">Sin verificar ({unverifiedCount})</option>
          <option value="inactive">Solo inactivos</option>
        </select>
        <select
          aria-label="Filtrar por comisión"
          value={commissionFilter}
          onChange={(e) => onCommissionFilterChange(e.target.value)}
          className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
        >
          <option value="all">Todas las comisiones</option>
          <option value="none">Sin comisión asignada</option>
          {commissions.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </DataToolbar>

      {/* Vista móvil */}
      <div className="md:hidden space-y-3">
        {pagedRows.length === 0 ? (
          <p className="py-8 text-center text-xs text-slate-500">
            No hay consejeros que coincidan con la búsqueda.
          </p>
        ) : (
          pagedRows.map(({ pub, priv }) => {
            const isEditing = editingId === pub.id;
            const liveOccupiedHolder = isEditing ? findOccupiedHolder(editRole, pub.uid) : null;
            return (
              <div
                key={pub.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3"
              >
                {isEditing ? (
                  <div className="space-y-2.5">
                    <input
                      type="text"
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      placeholder="Nombre completo"
                      className="w-full min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                    />
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <input
                        type="email"
                        value={editEmail}
                        onChange={(e) => setEditEmail(e.target.value)}
                        placeholder="Correo electrónico"
                        className="min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                      />
                      <input
                        type="text"
                        value={editPhone}
                        onChange={(e) => setEditPhone(e.target.value)}
                        placeholder="Teléfono / WhatsApp"
                        className="min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={editRole}
                        disabled={
                          pub.uid === uid || (pub.roleLabel === 'Presidente' && !canSelectPresidente)
                        }
                        onChange={(e) => {
                          setEditRole(e.target.value as RoleLabel);
                          setEditConflictHolder(null);
                        }}
                        className="min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs disabled:opacity-60"
                      >
                        <option value="Consejero">Consejero</option>
                        <option value="Consejero Departamental">Consejero Departamental</option>
                        {(canSelectPresidente || pub.roleLabel === 'Presidente') && (
                          <option value="Presidente">Presidente</option>
                        )}
                        <option value="Vicepresidente">Vicepresidente</option>
                        <option value="Secretario">Secretario</option>
                        <option value="Administrador técnico">Administrador técnico</option>
                      </select>
                      <select
                        value={editComm}
                        onChange={(e) => setEditComm(e.target.value)}
                        className="min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
                      >
                        <option value="">Sin comisión</option>
                        {commissions.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    {(liveOccupiedHolder || editConflictHolder) && (
                      <label className="flex items-start gap-2 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 p-2.5 text-xs text-amber-800 dark:text-amber-200 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={editReplaceExisting}
                          onChange={(e) => setEditReplaceExisting(e.target.checked)}
                          className="mt-0.5 h-4 w-4 accent-amber-700"
                        />
                        <span>
                          Relevar al titular actual de {editRole} ({liveOccupiedHolder || editConflictHolder})
                        </span>
                      </label>
                    )}
                    <div className="grid grid-cols-2 gap-2">
                      <select
                        value={editAffType}
                        onChange={(e) => setEditAffType(e.target.value as AffiliationType)}
                        className="min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-2 text-xs"
                      >
                        <option value="">Sin especificar</option>
                        <option value="partido">Partido político</option>
                        <option value="fundacion">Fundación / Org.</option>
                        <option value="independiente">Independiente</option>
                      </select>
                      <input
                        type="text"
                        value={editAffName}
                        onChange={(e) => setEditAffName(e.target.value)}
                        placeholder="Partido / Organización"
                        className="min-h-[40px] rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
                      />
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold cursor-pointer"
                      >
                        Cancelar
                      </button>
                      <button
                        type="button"
                        disabled={savingEdit}
                        onClick={() => handleSaveEdit(pub)}
                        className="min-h-[40px] inline-flex items-center gap-1 rounded-xl bg-emerald-700 px-3.5 py-1.5 text-xs font-semibold text-white cursor-pointer"
                      >
                        <Check className="h-3.5 w-3.5" /> Guardar
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <AvatarBadge
                          name={pub.fullName}
                          photoUrl={pub.photoUrl}
                          thumbUrl={pub.photoThumbUrl}
                          mediumUrl={pub.photoMediumUrl}
                          accentColor={commissions.find((c) => c.id === pub.commissionId)?.accentColor}
                          statusIndicator={pub.active ? 'active' : 'inactive'}
                          size="md"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                              {pub.fullName}
                            </p>
                            {pub.verificado && <VerifiedBadge size="xs" />}
                          </div>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {pub.roleLabel} · {pub.active ? 'Activo' : 'Inactivo'}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenDetail(pub, priv)}
                        aria-label={`Ver detalle de ${pub.fullName}`}
                        className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                      >
                        <Eye className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1">
                      <p className="truncate">{priv?.email || pub.email || 'Activación pendiente'}</p>
                      {(priv?.phone || pub.phone) && (
                        <p className="font-mono-num text-slate-500">{priv?.phone || pub.phone}</p>
                      )}
                      <p className="text-slate-500">
                        {pub.commissionName || 'Sin comisión'} ·{' '}
                        {formatAffiliation(pub.affiliationType, pub.affiliationName)}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
                      {canEditUsers && (
                        <>
                          <button
                            type="button"
                            onClick={() => onOpenPhoto(pub)}
                            className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-semibold cursor-pointer"
                          >
                            <Camera className="h-3.5 w-3.5" /> Foto
                          </button>
                          <button
                            type="button"
                            onClick={() => startEdit(pub, priv)}
                            className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-semibold cursor-pointer"
                          >
                            <Edit3 className="h-3.5 w-3.5" /> Editar
                          </button>
                          {pub.uid !== uid && (
                            <button
                              type="button"
                              onClick={() => handleToggleVerified(pub)}
                              className={`min-h-[38px] inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-xs font-semibold cursor-pointer ${
                                pub.verificado
                                  ? 'border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300'
                                  : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200'
                              }`}
                            >
                              {pub.verificado ? (
                                <>
                                  <ShieldOff className="h-3.5 w-3.5" /> Quitar
                                </>
                              ) : (
                                <>
                                  <BadgeCheck className="h-3.5 w-3.5 text-emerald-600" /> Verificar
                                </>
                              )}
                            </button>
                          )}
                        </>
                      )}
                      {pub.uid !== uid && (
                        <>
                          {canSuspendUsers && (
                            <button
                              type="button"
                              onClick={() =>
                                pub.active ? onRequestSuspend(pub) : onReactivate(pub)
                              }
                              className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-semibold cursor-pointer"
                            >
                              {pub.active ? (
                                <UserX className="h-3.5 w-3.5 text-amber-600" />
                              ) : (
                                <UserCheck className="h-3.5 w-3.5 text-emerald-600" />
                              )}
                              {pub.active ? 'Desactivar' : 'Activar'}
                            </button>
                          )}
                          {canDeleteUsers && (
                            <button
                              type="button"
                              onClick={() => onRequestDelete(pub)}
                              aria-label={`Eliminar a ${pub.fullName}`}
                              className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center rounded-xl border border-rose-200 dark:border-rose-900/50 text-rose-600 cursor-pointer ml-auto"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </>
                      )}
                    </div>
                  </>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Vista escritorio */}
      <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-left text-xs border-collapse">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
              <th className="py-3 px-2">
                <SortableHeader
                  label="Consejero"
                  active={sortField === 'fullName'}
                  direction={sortDir}
                  onClick={() => onToggleSort('fullName')}
                />
              </th>
              <th className="py-3 px-2 font-semibold">Correo / Teléfono</th>
              <th className="py-3 px-2">
                <SortableHeader
                  label="Cargo"
                  active={sortField === 'roleLabel'}
                  direction={sortDir}
                  onClick={() => onToggleSort('roleLabel')}
                />
              </th>
              <th className="py-3 px-2">
                <SortableHeader
                  label="Comisión"
                  active={sortField === 'commissionName'}
                  direction={sortDir}
                  onClick={() => onToggleSort('commissionName')}
                />
              </th>
              <th className="py-3 px-2 font-semibold">Filiación</th>
              <th className="py-3 px-2">
                <SortableHeader
                  label="Estado"
                  active={sortField === 'active'}
                  direction={sortDir}
                  onClick={() => onToggleSort('active')}
                />
              </th>
              <th className="py-3 px-2 font-semibold text-right">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
            {pagedRows.map(({ pub, priv }) => {
              const isEditing = editingId === pub.id;
              const liveOccupiedHolder = isEditing ? findOccupiedHolder(editRole, pub.uid) : null;
              return (
                <tr key={pub.id} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30">
                  <td className="py-3 px-2 font-semibold text-slate-900 dark:text-white">
                    {isEditing ? (
                      <input
                        type="text"
                        value={editName}
                        onChange={(e) => setEditName(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1 text-xs"
                      />
                    ) : (
                      <div className="flex items-center gap-2.5 min-w-0">
                        <AvatarBadge
                          name={pub.fullName}
                          photoUrl={pub.photoUrl}
                          thumbUrl={pub.photoThumbUrl}
                          mediumUrl={pub.photoMediumUrl}
                          accentColor={commissions.find((c) => c.id === pub.commissionId)?.accentColor}
                          statusIndicator={pub.active ? 'active' : 'inactive'}
                          size="sm"
                        />
                        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                          <span className="truncate max-w-[170px]">{pub.fullName}</span>
                          {pub.verificado ? (
                            <VerifiedBadge size="xs" />
                          ) : (
                            canEditUsers &&
                            pub.uid !== uid && (
                              <button
                                type="button"
                                onClick={() => handleToggleVerified(pub)}
                                title="Verificar perfil en 1 clic"
                                className="inline-flex items-center gap-1 rounded-md bg-amber-50 dark:bg-amber-950/60 border border-amber-200 dark:border-amber-900 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:text-amber-300 hover:bg-amber-100 cursor-pointer"
                              >
                                <BadgeCheck className="h-3 w-3" /> Verificar
                              </button>
                            )
                          )}
                        </div>
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-2 text-slate-600 dark:text-slate-300">
                    {isEditing ? (
                      <div className="space-y-1 min-w-[170px]">
                        <input
                          type="email"
                          value={editEmail}
                          onChange={(e) => setEditEmail(e.target.value)}
                          placeholder="Correo electrónico"
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs"
                        />
                        <input
                          type="text"
                          value={editPhone}
                          onChange={(e) => setEditPhone(e.target.value)}
                          placeholder="Teléfono / WhatsApp"
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs"
                        />
                      </div>
                    ) : (
                      <>
                        <div>{priv?.email || pub.email || 'Activación pendiente'}</div>
                        {(priv?.phone || pub.phone) && (
                          <div className="text-[11px] font-mono-num text-slate-500">
                            {priv?.phone || pub.phone}
                          </div>
                        )}
                      </>
                    )}
                  </td>
                  <td className="py-3 px-2">
                    {isEditing ? (
                      <div className="space-y-1">
                        <select
                          value={editRole}
                          disabled={
                            pub.uid === uid || (pub.roleLabel === 'Presidente' && !canSelectPresidente)
                          }
                          onChange={(e) => {
                            setEditRole(e.target.value as RoleLabel);
                            setEditConflictHolder(null);
                          }}
                          className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs disabled:opacity-60"
                        >
                          <option value="Consejero">Consejero</option>
                          <option value="Consejero Departamental">Consejero Departamental</option>
                          {(canSelectPresidente || pub.roleLabel === 'Presidente') && (
                            <option value="Presidente">Presidente</option>
                          )}
                          <option value="Vicepresidente">Vicepresidente</option>
                          <option value="Secretario">Secretario</option>
                          <option value="Administrador técnico">Administrador técnico</option>
                        </select>
                        {(liveOccupiedHolder || editConflictHolder) && (
                          <label className="flex items-start gap-1.5 text-[11px] text-amber-700 dark:text-amber-300 cursor-pointer">
                            <input
                              type="checkbox"
                              checked={editReplaceExisting}
                              onChange={(e) => setEditReplaceExisting(e.target.checked)}
                              className="mt-0.5 h-3.5 w-3.5 accent-amber-700"
                            />
                            <span>
                              Relevar a {liveOccupiedHolder || editConflictHolder}
                            </span>
                          </label>
                        )}
                      </div>
                    ) : (
                      <div className="flex flex-col items-start gap-1">
                        <span
                          className={`inline-block rounded-md px-2 py-0.5 font-semibold whitespace-nowrap ${getRoleBadgeClasses(
                            pub.roleLabel
                          )}`}
                        >
                          {pub.roleLabel}
                        </span>
                        {commissions
                          .filter((c) => c.coordinatorUid === pub.uid)
                          .map((c) => (
                            <span
                              key={c.id}
                              className="text-[11px] font-semibold text-teal-700 dark:text-teal-300"
                            >
                              Coord. Com. {c.number}
                            </span>
                          ))}
                        {(() => {
                          const userGrants = grantedPermissions.filter(
                            (g) => g.userUid === pub.uid && isGrantActive(g)
                          );
                          if (userGrants.length === 0) return null;
                          return (
                            <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                              {userGrants.length} permiso(s) especial(es)
                            </span>
                          );
                        })()}
                      </div>
                    )}
                  </td>
                  <td className="py-3 px-2 text-slate-600 dark:text-slate-300">
                    {isEditing ? (
                      <select
                        value={editComm}
                        onChange={(e) => setEditComm(e.target.value)}
                        className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs max-w-[180px]"
                      >
                        <option value="">Sin comisión asignada</option>
                        {commissions.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    ) : (
                      pub.commissionName || 'Sin comisión'
                    )}
                  </td>
                  <td className="py-3 px-2 text-slate-600 dark:text-slate-300">
                    {isEditing ? (
                      <div className="space-y-1 min-w-[150px]">
                        <select
                          value={editAffType}
                          onChange={(e) => setEditAffType(e.target.value as AffiliationType)}
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs"
                        >
                          <option value="">Sin especificar</option>
                          <option value="partido">Partido político</option>
                          <option value="fundacion">Fundación / Org.</option>
                          <option value="independiente">Independiente</option>
                        </select>
                        <input
                          type="text"
                          value={editAffName}
                          onChange={(e) => setEditAffName(e.target.value)}
                          placeholder="Nombre partido/org."
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs"
                        />
                      </div>
                    ) : (
                      formatAffiliation(pub.affiliationType, pub.affiliationName)
                    )}
                  </td>
                  <td className="py-3 px-2">
                    <span
                      className={`text-xs font-semibold ${
                        pub.active
                          ? 'text-emerald-700 dark:text-emerald-300'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {pub.active ? 'Activo' : 'Inactivo'}
                    </span>
                  </td>
                  <td className="py-3 px-2 text-right">
                    <div className="inline-flex items-center gap-1">
                      {isEditing ? (
                        <>
                          <button
                            type="button"
                            disabled={savingEdit}
                            onClick={() => handleSaveEdit(pub)}
                            title="Guardar cambios"
                            aria-label="Guardar cambios"
                            className="rounded-lg bg-emerald-700 p-1.5 text-white hover:bg-emerald-800 cursor-pointer"
                          >
                            <Check className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingId(null)}
                            title="Cancelar"
                            aria-label="Cancelar edición"
                            className="rounded-lg bg-slate-200 dark:bg-slate-800 p-1.5 text-slate-700 dark:text-slate-200 cursor-pointer"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => onOpenDetail(pub, priv)}
                            title="Ver detalle completo y periodos"
                            aria-label={`Ver detalle de ${pub.fullName}`}
                            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-emerald-700 cursor-pointer"
                          >
                            <Eye className="h-3.5 w-3.5" />
                          </button>
                          {canEditUsers && (
                            <>
                              <button
                                type="button"
                                onClick={() => onOpenPhoto(pub)}
                                title="Subir o ajustar foto de perfil"
                                aria-label={`Foto de ${pub.fullName}`}
                                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-emerald-600 cursor-pointer"
                              >
                                <Camera className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => startEdit(pub, priv)}
                                title="Editar consejero"
                                aria-label={`Editar a ${pub.fullName}`}
                                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-blue-600 cursor-pointer"
                              >
                                <Edit3 className="h-3.5 w-3.5" />
                              </button>
                              {pub.uid !== uid && (
                                <button
                                  type="button"
                                  onClick={() => handleToggleVerified(pub)}
                                  title={
                                    pub.verificado ? 'Quitar verificación' : 'Verificar consejero'
                                  }
                                  aria-label={
                                    pub.verificado
                                      ? `Quitar verificación a ${pub.fullName}`
                                      : `Verificar a ${pub.fullName}`
                                  }
                                  className={`rounded-lg p-1.5 cursor-pointer ${
                                    pub.verificado
                                      ? 'text-emerald-600 bg-emerald-50/70 dark:bg-emerald-950/40'
                                      : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-emerald-600'
                                  }`}
                                >
                                  {pub.verificado ? (
                                    <ShieldOff className="h-3.5 w-3.5" />
                                  ) : (
                                    <BadgeCheck className="h-3.5 w-3.5" />
                                  )}
                                </button>
                              )}
                            </>
                          )}
                          {pub.uid !== uid && (
                            <>
                              {canSuspendUsers && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    pub.active ? onRequestSuspend(pub) : onReactivate(pub)
                                  }
                                  title={pub.active ? 'Suspender acceso' : 'Reactivar acceso'}
                                  aria-label={pub.active ? 'Suspender acceso' : 'Reactivar acceso'}
                                  className={`rounded-lg p-1.5 cursor-pointer ${
                                    pub.active
                                      ? 'text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/40'
                                      : 'text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40'
                                  }`}
                                >
                                  {pub.active ? (
                                    <UserX className="h-3.5 w-3.5" />
                                  ) : (
                                    <UserCheck className="h-3.5 w-3.5" />
                                  )}
                                </button>
                              )}
                              {canDeleteUsers && (
                                <button
                                  type="button"
                                  onClick={() => onRequestDelete(pub)}
                                  title="Eliminar consejero"
                                  aria-label={`Eliminar a ${pub.fullName}`}
                                  className="rounded-lg p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              )}
                            </>
                          )}
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
            {pagedRows.length === 0 && (
              <tr>
                <td colSpan={7} className="py-8 text-center text-slate-500">
                  No hay consejeros que coincidan con la búsqueda.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <PaginationBar
        totalItems={rows.length}
        page={safePage}
        pageSize={pageSize}
        onPageChange={onPageChange}
        onPageSizeChange={onPageSizeChange}
      />
    </div>
  );
}
