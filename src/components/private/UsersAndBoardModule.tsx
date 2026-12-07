import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  KeyRound,
  Plus,
  RotateCcw,
  Shield,
  Trash2,
  UserCheck,
  Users,
  X,
} from 'lucide-react';
import { ApiRequestError, apiRequest, triggerPortalRefresh } from '../../lib/apiClient';
import { deleteStorageFile } from '../../lib/storageUtils';
import type {
  AffiliationType,
  Commission,
  CouncilorPrivate,
  GrantedPermission,
  PublicCouncilor,
  RegistrationPolicyAdmin,
  RoleLabel,
  RoleTerm,
} from '../../types/cmj';
import { MediaUploader, type UploadedFileInfo } from '../MediaUploader';
import { AvatarBadge } from '../public/AvatarBadge';
import { useToast } from '../ToastProvider';
import { ConfirmDialog, ResponsiveModal } from '../ui/DataTableUI';
import { recordAudit } from './auditHelper';
import { CitizenAdminModule } from './CitizenAdminModule';
import { PermissionDeniedBanner, usePermissions } from './PermissionGate';
import { RoleTermsPanel } from './RoleTermsPanel';
import { BoardValidationBanner } from './users/BoardValidationBanner';
import { SuspendCouncilorModal } from './users/SuspendCouncilorModal';
import { UserBulkImportModal } from './users/UserBulkImportModal';
import { UserDetailDrawer } from './users/UserDetailDrawer';
import { type DirectorySortField, UserDirectoryTab } from './users/UserDirectoryTab';
import { getRoleBadgeClasses, MESA_UNIQUE_ROLES } from './users/usersShared';

export function UsersAndBoardModule({
  uid,
  actorName,
  actorRoleLabel,
  commissions,
  publicCouncilors,
  privateCouncilors,
  grantedPermissions = [],
  roleTerms = [],
}: {
  uid: string;
  actorName: string;
  actorRoleLabel: RoleLabel;
  commissions: Commission[];
  publicCouncilors: PublicCouncilor[];
  privateCouncilors: CouncilorPrivate[];
  grantedPermissions?: GrantedPermission[];
  roleTerms?: RoleTerm[];
}) {
  const { showToast } = useToast();
  const { can } = usePermissions();
  const isLeadershipBoard = ['Presidente', 'Vicepresidente', 'Secretario'].includes(actorRoleLabel);
  const [subTab, setSubTab] = useState<'directorio' | 'relevos' | 'ciudadanos'>('directorio');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'inactive' | 'unverified'>('all');
  const [commissionFilter, setCommissionFilter] = useState('all');
  const [sortField, setSortField] = useState<DirectorySortField>('fullName');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(8);

  // Nuevo consejero
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [roleLabel, setRoleLabel] = useState<RoleLabel>('Consejero');
  const [commissionId, setCommissionId] = useState('');
  const [affiliationType, setAffiliationType] = useState<AffiliationType>('');
  const [affiliationName, setAffiliationName] = useState('');
  const [replaceExistingRole, setReplaceExistingRole] = useState(false);
  const [creating, setCreating] = useState(false);

  // Modales y cajón
  const [detailTarget, setDetailTarget] = useState<{
    pub: PublicCouncilor;
    priv?: CouncilorPrivate;
  } | null>(null);
  const [bulkImportOpen, setBulkImportOpen] = useState(false);
  const [suspendTarget, setSuspendTarget] = useState<PublicCouncilor | null>(null);
  const [suspending, setSuspending] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<PublicCouncilor | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [photoTarget, setPhotoTarget] = useState<PublicCouncilor | null>(null);

  // Política de auto-registro y credenciales
  const [regPolicy, setRegPolicy] = useState<RegistrationPolicyAdmin>({
    requireInviteCode: false,
    inviteExpiresAt: '',
    inviteMaxUses: 0,
    inviteUsedCount: 0,
    hasExpired: false,
    maxUsesReached: false,
    remainingUses: null,
  });
  const [newInviteCode, setNewInviteCode] = useState('');
  const [newInitialPwd, setNewInitialPwd] = useState('');
  const [savingSec, setSavingSec] = useState(false);
  const [purgeDialogOpen, setPurgeDialogOpen] = useState(false);
  const [purging, setPurging] = useState(false);

  // Solicitudes de coordinación
  const [coordCommSelections, setCoordCommSelections] = useState<Record<string, string>>({});
  const [coordReasons, setCoordReasons] = useState<Record<string, string>>({});
  const [decidingCoordUid, setDecidingCoordUid] = useState<string | null>(null);

  const canCreateUsers = can('usuarios.crear');
  const canEditUsers = can('usuarios.editar');
  const canSuspendUsers = can('usuarios.desactivar');
  const canDeleteUsers = can('usuarios.eliminar');
  const canAssignPres = can('usuarios.asignar_presidencia');
  const canRotateSecurity = can('usuarios.credenciales_rotar');
  const canPurgeSamples = can('usuarios.purgar_ejemplos');
  const canExportUsers = can('planillas.exportar') || can('usuarios.ver');

  const hasActivePresAccount = useMemo(
    () =>
      privateCouncilors.some((p) => p.roleLabel === 'Presidente' && p.active) ||
      publicCouncilors.some(
        (p) => p.roleLabel === 'Presidente' && p.active && p.uid !== 'uid_presidente_bootstrap'
      ),
    [privateCouncilors, publicCouncilors]
  );
  const canSelectPresidente = canAssignPres || !hasActivePresAccount;

  const activeHolderForCreate = useMemo(() => {
    if (!MESA_UNIQUE_ROLES.includes(roleLabel)) return null;
    return (
      publicCouncilors.find(
        (c) => c.active && c.roleLabel === roleLabel && c.uid !== 'uid_presidente_bootstrap'
      ) || null
    );
  }, [publicCouncilors, roleLabel]);

  useEffect(() => {
    if (!canRotateSecurity) return;
    let cancelled = false;
    apiRequest<RegistrationPolicyAdmin>('/api/security/register-policy', { method: 'GET' })
      .then((policy) => {
        if (!cancelled && policy) setRegPolicy(policy);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [canRotateSecurity]);

  const unverifiedCount = useMemo(
    () => publicCouncilors.filter((p) => p.active && !p.verificado && p.uid !== uid).length,
    [publicCouncilors, uid]
  );

  const toggleSort = (field: DirectorySortField) => {
    if (sortField === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir('asc');
    }
    setPage(1);
  };

  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const mapped = publicCouncilors
      .map((pub) => ({
        pub,
        priv: privateCouncilors.find((p) => p.uid === pub.uid),
      }))
      .filter(({ pub, priv }) => {
        if (statusFilter === 'active' && !pub.active) return false;
        if (statusFilter === 'inactive' && pub.active) return false;
        if (statusFilter === 'unverified' && (pub.verificado || !pub.active)) return false;
        if (commissionFilter === 'none' && pub.commissionId) return false;
        if (
          commissionFilter !== 'all' &&
          commissionFilter !== 'none' &&
          pub.commissionId !== commissionFilter
        ) {
          return false;
        }
        if (!q) return true;
        const resolvedEmail = (priv?.email || pub.email || '').toLowerCase();
        const resolvedPhone = (priv?.phone || pub.phone || '').toLowerCase();
        return (
          pub.fullName.toLowerCase().includes(q) ||
          pub.roleLabel.toLowerCase().includes(q) ||
          (pub.commissionName || 'Sin comisión').toLowerCase().includes(q) ||
          (pub.affiliationName || '').toLowerCase().includes(q) ||
          (pub.affiliationType || '').toLowerCase().includes(q) ||
          resolvedEmail.includes(q) ||
          resolvedPhone.includes(q)
        );
      });

    mapped.sort((a, b) => {
      let cmp = 0;
      if (sortField === 'fullName') cmp = a.pub.fullName.localeCompare(b.pub.fullName, 'es');
      else if (sortField === 'roleLabel') cmp = a.pub.roleLabel.localeCompare(b.pub.roleLabel, 'es');
      else if (sortField === 'commissionName') {
        cmp = (a.pub.commissionName || 'Sin comisión').localeCompare(
          b.pub.commissionName || 'Sin comisión',
          'es'
        );
      } else if (sortField === 'active') cmp = Number(b.pub.active) - Number(a.pub.active);
      return sortDir === 'asc' ? cmp : -cmp;
    });
    return mapped;
  }, [publicCouncilors, privateCouncilors, search, statusFilter, commissionFilter, sortField, sortDir]);

  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedRows = useMemo(
    () => rows.slice((safePage - 1) * pageSize, safePage * pageSize),
    [rows, safePage, pageSize]
  );

  const handleCreateCouncilor = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    if (!fullName.trim() || !cleanEmail) {
      showToast('Completa nombre y correo electrónico', 'error');
      return;
    }
    setCreating(true);
    try {
      await apiRequest<{ uid: string; ok: boolean }>('/api/councilors', {
        method: 'POST',
        body: {
          fullName: fullName.trim(),
          email: cleanEmail,
          phone: phone.trim(),
          roleLabel,
          commissionId,
          affiliationType,
          affiliationName: affiliationName.trim(),
          replaceExistingRole,
        },
      });
      await recordAudit({
        uid,
        actorName,
        actorRoleLabel,
        action: 'Registró consejero en el directorio',
        module: 'Usuarios y Mesa',
        targetTitle: `${fullName.trim()} (${roleLabel})`,
      });
      triggerPortalRefresh();
      showToast('Consejero registrado correctamente', 'success');
      setFullName('');
      setEmail('');
      setPhone('');
      setAffiliationType('');
      setAffiliationName('');
      setReplaceExistingRole(false);
    } catch (err) {
      const msg = err instanceof ApiRequestError ? err.message : 'Error al guardar consejero';
      showToast(msg, err instanceof ApiRequestError && err.status === 409 ? 'info' : 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleConfirmSuspend = async (reason: string) => {
    if (!suspendTarget) return;
    setSuspending(true);
    try {
      await apiRequest(`/api/councilors/${encodeURIComponent(suspendTarget.uid)}`, {
        method: 'PATCH',
        body: { active: false, suspensionReason: reason },
      });
      await recordAudit({
        uid,
        actorName,
        actorRoleLabel,
        action: 'Suspendió consejero',
        module: 'Usuarios y Mesa',
        targetTitle: `${suspendTarget.fullName} · ${reason}`,
      });
      setSuspendTarget(null);
      triggerPortalRefresh();
      showToast('Acceso suspendido correctamente', 'info');
    } catch (err) {
      showToast(err instanceof ApiRequestError ? err.message : 'No se pudo suspender', 'error');
    } finally {
      setSuspending(false);
    }
  };

  const handleReactivate = async (pub: PublicCouncilor) => {
    try {
      await apiRequest(`/api/councilors/${encodeURIComponent(pub.uid)}`, {
        method: 'PATCH',
        body: { active: true },
      });
      await recordAudit({
        uid,
        actorName,
        actorRoleLabel,
        action: 'Reactivó consejero',
        module: 'Usuarios y Mesa',
        targetTitle: pub.fullName,
      });
      triggerPortalRefresh();
      showToast('Consejero reactivado', 'success');
    } catch (err) {
      showToast(err instanceof ApiRequestError ? err.message : 'No se pudo reactivar', 'error');
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/councilors/${encodeURIComponent(deleteTarget.uid)}`, {
        method: 'DELETE',
      });
      await recordAudit({
        uid,
        actorName,
        actorRoleLabel,
        action: 'Eliminó consejero del directorio',
        module: 'Usuarios y Mesa',
        targetTitle: deleteTarget.fullName,
      });
      setDeleteTarget(null);
      triggerPortalRefresh();
      showToast('Consejero eliminado del directorio', 'info');
    } catch (err) {
      showToast(err instanceof ApiRequestError ? err.message : 'No se pudo eliminar', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleUploadCouncilorPhoto = async (target: PublicCouncilor, files: UploadedFileInfo[]) => {
    const first = files[0];
    if (!first) return;
    try {
      if (target.storagePath) {
        await deleteStorageFile(target.storagePath, target.photoUrl);
      }
      await apiRequest(`/api/councilors/${encodeURIComponent(target.uid)}`, {
        method: 'PATCH',
        body: {
          photoUrl: first.url,
          photoThumbUrl: first.thumbUrl || first.thumbnailUrl || first.url,
          photoMediumUrl: first.mediumUrl || first.url,
          storagePath: first.storagePath || '',
        },
      });
      setPhotoTarget(null);
      triggerPortalRefresh();
      showToast(`Foto de ${target.fullName} actualizada`, 'success');
    } catch (err) {
      showToast(err instanceof ApiRequestError ? err.message : 'No se pudo guardar la foto', 'error');
    }
  };

  const handleRemoveCouncilorPhoto = async (target: PublicCouncilor) => {
    try {
      if (target.storagePath) {
        await deleteStorageFile(target.storagePath, target.photoUrl);
      }
      await apiRequest(`/api/councilors/${encodeURIComponent(target.uid)}`, {
        method: 'PATCH',
        body: { photoUrl: '', photoThumbUrl: '', photoMediumUrl: '', storagePath: '' },
      });
      setPhotoTarget(null);
      triggerPortalRefresh();
      showToast(`Foto de ${target.fullName} eliminada`, 'info');
    } catch (err) {
      showToast(err instanceof ApiRequestError ? err.message : 'No se pudo quitar la foto', 'error');
    }
  };

  const handleUpdateSecurityConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newInviteCode.trim() && newInviteCode.trim().length < 4) {
      showToast('El código de invitación debe tener al menos 4 caracteres.', 'error');
      return;
    }
    if (newInitialPwd.trim() && newInitialPwd.trim().length < 6) {
      showToast('La contraseña inicial debe tener al menos 6 caracteres.', 'error');
      return;
    }
    setSavingSec(true);
    try {
      const res = await apiRequest<{ ok: boolean; policy?: RegistrationPolicyAdmin }>(
        '/api/security/register-policy',
        {
          method: 'PATCH',
          body: {
            requireInviteCode: regPolicy.requireInviteCode,
            inviteExpiresAt: regPolicy.inviteExpiresAt || '',
            inviteMaxUses: Number(regPolicy.inviteMaxUses || 0),
            ...(newInviteCode.trim() ? { inviteCode: newInviteCode.trim() } : {}),
            ...(newInitialPwd.trim() ? { initialPassword: newInitialPwd.trim() } : {}),
          },
        }
      );
      if (res.policy) setRegPolicy(res.policy);
      setNewInviteCode('');
      setNewInitialPwd('');
      showToast('Política de registro y seguridad actualizada', 'success');
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'Error al actualizar política de seguridad',
        'error'
      );
    } finally {
      setSavingSec(false);
    }
  };

  const handleResetInviteUses = async () => {
    setSavingSec(true);
    try {
      const res = await apiRequest<{ ok: boolean; policy?: RegistrationPolicyAdmin }>(
        '/api/security/register-policy',
        { method: 'PATCH', body: { resetUsedCount: true } }
      );
      if (res.policy) setRegPolicy(res.policy);
      showToast('Contador de usos reiniciado a 0', 'success');
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'No se pudo reiniciar el contador',
        'error'
      );
    } finally {
      setSavingSec(false);
    }
  };

  const handlePurgeSamples = async () => {
    setPurging(true);
    try {
      await apiRequest('/api/portal/purge-samples', { method: 'POST' });
      setPurgeDialogOpen(false);
      triggerPortalRefresh();
      showToast('Limpieza completada correctamente', 'success');
    } catch {
      showToast('Error durante la limpieza', 'error');
    } finally {
      setPurging(false);
    }
  };

  const scheduledTermsCount = useMemo(
    () => roleTerms.filter((t) => t.status === 'programado').length,
    [roleTerms]
  );
  const unscheduledHandoversCount = useMemo(
    () => roleTerms.filter((t) => t.status === 'programado' && !t.startDate).length,
    [roleTerms]
  );

  const pendingCoordRequests = useMemo(
    () =>
      publicCouncilors
        .map((pub) => {
          const priv = privateCouncilors.find((p) => p.uid === pub.uid);
          const pending = Boolean(pub.coordDeclaradaPendiente || priv?.coordDeclaradaPendiente);
          const declaredCommissionId =
            pub.coordDeclaradaComisionId ||
            priv?.coordDeclaradaComisionId ||
            pub.commissionId ||
            '';
          return { pub, priv, pending, declaredCommissionId };
        })
        .filter((item) => item.pending),
    [publicCouncilors, privateCouncilors]
  );

  const handleDecideCoordRequest = async (
    targetUid: string,
    decision: 'aprobar' | 'rechazar',
    fallbackCommissionId: string
  ) => {
    const commissionIdToUse = coordCommSelections[targetUid] ?? fallbackCommissionId;
    const reason = (coordReasons[targetUid] || '').trim();
    if (decision === 'aprobar' && !commissionIdToUse) {
      showToast('Selecciona la comisión a coordinar antes de aprobar.', 'error');
      return;
    }
    setDecidingCoordUid(targetUid);
    try {
      await apiRequest(`/api/coordinator-requests/${encodeURIComponent(targetUid)}/decide`, {
        method: 'POST',
        body: { decision, commissionId: commissionIdToUse, reason },
      });
      showToast(
        decision === 'aprobar'
          ? 'Coordinación de comisión aprobada y asignada.'
          : 'Solicitud de coordinación rechazada.',
        decision === 'aprobar' ? 'success' : 'info'
      );
      triggerPortalRefresh();
    } catch (err) {
      showToast(
        err instanceof ApiRequestError
          ? err.message
          : 'No se pudo procesar la solicitud de coordinación.',
        'error'
      );
    } finally {
      setDecidingCoordUid(null);
    }
  };

  const existingEmails = useMemo(
    () =>
      publicCouncilors
        .map((p) => privateCouncilors.find((pr) => pr.uid === p.uid)?.email || p.email || '')
        .filter(Boolean),
    [publicCouncilors, privateCouncilors]
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1 shadow-xs">
          <button
            type="button"
            onClick={() => setSubTab('directorio')}
            className={`min-h-[38px] rounded-xl px-4 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
              subTab === 'directorio'
                ? 'bg-emerald-700 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            Directorio y Mesa ({publicCouncilors.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('relevos')}
            className={`min-h-[38px] inline-flex items-center gap-2 rounded-xl px-4 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
              subTab === 'relevos'
                ? 'bg-emerald-700 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <span>Periodos y Relevos</span>
            {scheduledTermsCount > 0 && (
              <span className="font-mono-num text-[11px]">· {scheduledTermsCount}</span>
            )}
          </button>
          {isLeadershipBoard && (
            <button
              type="button"
              onClick={() => setSubTab('ciudadanos')}
              className={`min-h-[38px] inline-flex items-center gap-2 rounded-xl px-4 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                subTab === 'ciudadanos'
                  ? 'bg-emerald-700 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <span>Cuentas ciudadanas</span>
            </button>
          )}
        </div>
      </div>

      {subTab === 'ciudadanos' && isLeadershipBoard ? (
        <CitizenAdminModule />
      ) : subTab === 'relevos' ? (
        <RoleTermsPanel
          uid={uid}
          commissions={commissions}
          publicCouncilors={publicCouncilors}
          roleTerms={roleTerms}
        />
      ) : (
        <>
          <BoardValidationBanner
            publicCouncilors={publicCouncilors}
            unscheduledHandoversCount={unscheduledHandoversCount}
            onOpenRelevos={() => setSubTab('relevos')}
          />

          {/* Formulario registro */}
          <div className="cmj-card p-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div>
                <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
                  Usuarios, Cargos y Mesa Directiva
                </h2>
                <p className="mt-1 text-xs sm:text-sm text-slate-500 dark:text-slate-400">
                  Registra consejeros autorizados, asigna cargo, comisión y filiación política u organizativa.
                </p>
              </div>
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400 font-mono-num">
                <Users className="h-4 w-4" /> {publicCouncilors.filter((c) => c.active).length} activos
              </span>
            </div>

            {canCreateUsers ? (
              <form
                onSubmit={handleCreateCouncilor}
                className="mt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end"
              >
                <div>
                  <label htmlFor="user-create-name" className="cmj-label">Nombre completo *</label>
                  <input
                    id="user-create-name"
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Nombre y apellidos"
                    className="cmj-input"
                  />
                </div>
                <div>
                  <label htmlFor="user-create-email" className="cmj-label">Correo electrónico *</label>
                  <input
                    id="user-create-email"
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="correo@ejemplo.com"
                    className="cmj-input"
                  />
                </div>
                <div>
                  <label htmlFor="user-create-phone" className="cmj-label">WhatsApp / Teléfono</label>
                  <input
                    id="user-create-phone"
                    type="text"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="300 000 0000"
                    className="cmj-input"
                  />
                </div>
                <div>
                  <label htmlFor="user-create-role" className="cmj-label">Cargo institucional</label>
                  <select
                    id="user-create-role"
                    value={roleLabel}
                    onChange={(e) => {
                      setRoleLabel(e.target.value as RoleLabel);
                      setReplaceExistingRole(false);
                    }}
                    className="cmj-input"
                  >
                    <option value="Consejero">Consejero</option>
                    <option value="Consejero Departamental">Consejero Departamental</option>
                    {canSelectPresidente && <option value="Presidente">Presidente</option>}
                    <option value="Vicepresidente">Vicepresidente</option>
                    <option value="Secretario">Secretario</option>
                    <option value="Administrador técnico">Administrador técnico</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="user-create-comm" className="cmj-label">Comisión asignada</label>
                  <select
                    id="user-create-comm"
                    value={commissionId}
                    onChange={(e) => setCommissionId(e.target.value)}
                    className="cmj-input"
                  >
                    <option value="">Sin comisión asignada</option>
                    {commissions.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="user-create-aff-type" className="cmj-label">Tipo de filiación</label>
                  <select
                    id="user-create-aff-type"
                    value={affiliationType}
                    onChange={(e) => setAffiliationType(e.target.value as AffiliationType)}
                    className="cmj-input"
                  >
                    <option value="">Filiación (opcional)</option>
                    <option value="partido">Partido político</option>
                    <option value="fundacion">Fundación / Organización</option>
                    <option value="independiente">Independiente</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="user-create-aff-name" className="cmj-label">Organización / Lista</label>
                  <input
                    id="user-create-aff-name"
                    type="text"
                    value={affiliationName}
                    onChange={(e) => setAffiliationName(e.target.value)}
                    placeholder="Nombre de partido, fundación o lista"
                    className="cmj-input"
                  />
                </div>
                <button
                  type="submit"
                  disabled={creating}
                  className="cmj-btn-primary w-full"
                >
                  <Plus className="h-4 w-4" />
                  {creating ? 'Guardando...' : 'Agregar consejero'}
                </button>
                {activeHolderForCreate && (
                  <label className="sm:col-span-2 lg:col-span-4 flex items-center gap-2 rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 px-3.5 py-2.5 text-xs text-amber-800 dark:text-amber-200 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={replaceExistingRole}
                      onChange={(e) => setReplaceExistingRole(e.target.checked)}
                      className="h-4 w-4 accent-amber-700"
                    />
                    <span>
                      Ya existe un titular activo para <strong>{roleLabel}</strong> ({activeHolderForCreate.fullName}). Marca esta casilla para relevarlo automáticamente al guardar.
                    </span>
                  </label>
                )}
              </form>
            ) : (
              <div className="mt-4">
                <PermissionDeniedBanner permission="usuarios.crear" />
              </div>
            )}
          </div>

          {/* Bandeja de solicitudes de coordinación */}
          {isLeadershipBoard && pendingCoordRequests.length > 0 && (
            <div className="cmj-card p-6 border-amber-300/80 dark:border-amber-800/70 bg-amber-50/40 dark:bg-amber-950/15 space-y-4">
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <UserCheck className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                  Solicitudes de coordinación de comisión ({pendingCoordRequests.length})
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                  Consejeros que declararon ser coordinadores al registrarse y esperan aprobación de Mesa Directiva.
                </p>
              </div>
              <div className="space-y-3">
                {pendingCoordRequests.map(({ pub, declaredCommissionId }) => {
                  const selectedComm = coordCommSelections[pub.uid] ?? declaredCommissionId;
                  const reasonVal = coordReasons[pub.uid] ?? '';
                  const busy = decidingCoordUid === pub.uid;
                  return (
                    <div
                      key={pub.uid}
                      className="rounded-2xl border border-amber-200 dark:border-amber-900/60 bg-white dark:bg-slate-900 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
                    >
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-bold text-slate-900 dark:text-white">
                            {pub.fullName}
                          </p>
                          <span
                            className={`rounded-md px-2 py-0.5 text-[11px] font-semibold ${getRoleBadgeClasses(
                              pub.roleLabel
                            )}`}
                          >
                            {pub.roleLabel}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {pub.email || 'Correo en validación'} ·{' '}
                          {commissions.find((c) => c.id === declaredCommissionId)?.name ||
                            'Comisión por confirmar'}
                        </p>
                      </div>
                      <div className="flex flex-col sm:flex-row sm:items-center gap-2 shrink-0">
                        <select
                          aria-label={`Comisión a asignar a ${pub.fullName}`}
                          value={selectedComm}
                          disabled={busy}
                          onChange={(e) =>
                            setCoordCommSelections((prev) => ({
                              ...prev,
                              [pub.uid]: e.target.value,
                            }))
                          }
                          className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs"
                        >
                          <option value="">Selecciona comisión...</option>
                          {commissions.map((c) => (
                            <option key={c.id} value={c.id}>
                              Comisión {c.number}: {c.name}
                            </option>
                          ))}
                        </select>
                        <input
                          type="text"
                          value={reasonVal}
                          disabled={busy}
                          onChange={(e) =>
                            setCoordReasons((prev) => ({
                              ...prev,
                              [pub.uid]: e.target.value,
                            }))
                          }
                          placeholder="Observación (opcional)"
                          className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs"
                        />
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              handleDecideCoordRequest(pub.uid, 'aprobar', declaredCommissionId)
                            }
                            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 px-3.5 py-2 text-xs font-bold text-white cursor-pointer"
                          >
                            <Check className="h-3.5 w-3.5" /> Aprobar
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() =>
                              handleDecideCoordRequest(pub.uid, 'rechazar', declaredCommissionId)
                            }
                            className="min-h-[40px] inline-flex items-center gap-1 rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 px-3 py-2 text-xs font-bold text-rose-700 dark:text-rose-300 cursor-pointer"
                          >
                            <X className="h-3.5 w-3.5" /> Rechazar
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <UserDirectoryTab
            uid={uid}
            actorName={actorName}
            actorRoleLabel={actorRoleLabel}
            commissions={commissions}
            publicCouncilors={publicCouncilors}
            grantedPermissions={grantedPermissions}
            roleTerms={roleTerms}
            rows={rows}
            pagedRows={pagedRows}
            search={search}
            onSearchChange={(val) => {
              setSearch(val);
              setPage(1);
            }}
            statusFilter={statusFilter}
            onStatusFilterChange={(val) => {
              setStatusFilter(val);
              setPage(1);
            }}
            commissionFilter={commissionFilter}
            onCommissionFilterChange={(val) => {
              setCommissionFilter(val);
              setPage(1);
            }}
            sortField={sortField}
            sortDir={sortDir}
            onToggleSort={toggleSort}
            page={safePage}
            totalPages={totalPages}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
            unverifiedCount={unverifiedCount}
            canEditUsers={canEditUsers}
            canSuspendUsers={canSuspendUsers}
            canDeleteUsers={canDeleteUsers}
            canSelectPresidente={canSelectPresidente}
            canImportBulk={canCreateUsers}
            canExportUsers={canExportUsers}
            onOpenBulkImport={() => setBulkImportOpen(true)}
            onOpenDetail={(pub, priv) => setDetailTarget({ pub, priv })}
            onOpenPhoto={setPhotoTarget}
            onRequestSuspend={setSuspendTarget}
            onReactivate={handleReactivate}
            onRequestDelete={setDeleteTarget}
          />

          {/* Seguridad y limpieza */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {canRotateSecurity ? (
              <form onSubmit={handleUpdateSecurityConfig} className="cmj-card p-6 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="h-9 w-9 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-cyan-400 flex items-center justify-center shrink-0">
                      <KeyRound className="h-4 w-4" />
                    </div>
                    <div>
                      <h3 className="text-base font-bold text-slate-900 dark:text-white">
                        Política de Auto-registro y Credenciales
                      </h3>
                      <p className="text-xs text-slate-500">
                        Controla código de invitación, vigencia y cupos.
                      </p>
                    </div>
                  </div>
                  <span className="text-[11px] font-semibold font-mono-num text-slate-600 dark:text-slate-300">
                    Usos: {regPolicy.inviteUsedCount}
                    {regPolicy.inviteMaxUses > 0 ? ` / ${regPolicy.inviteMaxUses}` : ' (ilimitado)'}
                  </span>
                </div>

                <label className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3 cursor-pointer">
                  <div>
                    <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                      Exigir código de invitación en auto-registro
                    </p>
                    <p className="text-[11px] text-slate-500">
                      {regPolicy.requireInviteCode
                        ? 'Activo: nadie podrá auto-registrarse sin el código institucional.'
                        : 'Opcional: ingresa como "Sin verificar".'}
                    </p>
                  </div>
                  <input
                    type="checkbox"
                    checked={regPolicy.requireInviteCode}
                    onChange={(e) =>
                      setRegPolicy((prev) => ({ ...prev, requireInviteCode: e.target.checked }))
                    }
                    className="h-4 w-4 accent-emerald-700"
                  />
                </label>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                      Fecha límite del código (opcional)
                    </label>
                    <input
                      type="date"
                      value={regPolicy.inviteExpiresAt ? regPolicy.inviteExpiresAt.slice(0, 10) : ''}
                      onChange={(e) =>
                        setRegPolicy((prev) => ({ ...prev, inviteExpiresAt: e.target.value }))
                      }
                      className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                      Máximo de usos (0 = ilimitado)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={5000}
                      value={regPolicy.inviteMaxUses}
                      onChange={(e) =>
                        setRegPolicy((prev) => ({
                          ...prev,
                          inviteMaxUses: Math.max(0, Number(e.target.value || 0)),
                        }))
                      }
                      className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono-num"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="sec-invite-code" className="cmj-label">
                      Nuevo código de invitación (opcional)
                    </label>
                    <input
                      id="sec-invite-code"
                      type="text"
                      minLength={4}
                      value={newInviteCode}
                      onChange={(e) => setNewInviteCode(e.target.value)}
                      placeholder="Mínimo 4 caracteres"
                      className="cmj-input"
                    />
                  </div>
                  <div>
                    <label htmlFor="sec-initial-pwd" className="cmj-label">
                      Nueva clave inicial (opcional)
                    </label>
                    <input
                      id="sec-initial-pwd"
                      type="text"
                      minLength={6}
                      value={newInitialPwd}
                      onChange={(e) => setNewInitialPwd(e.target.value)}
                      placeholder="Mínimo 6 caracteres"
                      className="cmj-input"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="submit"
                    disabled={savingSec}
                    className="min-h-[40px] inline-flex items-center gap-2 rounded-xl bg-slate-900 dark:bg-white px-4 py-2 text-xs font-semibold text-white dark:text-slate-900 hover:opacity-90 disabled:opacity-60 cursor-pointer whitespace-nowrap"
                  >
                    <Shield className="h-4 w-4" />
                    {savingSec ? 'Guardando...' : 'Guardar política y credenciales'}
                  </button>
                  {regPolicy.inviteUsedCount > 0 && (
                    <button
                      type="button"
                      disabled={savingSec}
                      onClick={handleResetInviteUses}
                      className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-semibold cursor-pointer"
                    >
                      <RotateCcw className="h-3.5 w-3.5" /> Reiniciar contador ({regPolicy.inviteUsedCount})
                    </button>
                  )}
                </div>
              </form>
            ) : (
              <PermissionDeniedBanner permission="usuarios.credenciales_rotar" />
            )}

            {canPurgeSamples && (
              <div className="rounded-3xl border border-amber-200 dark:border-amber-900/50 bg-amber-50/50 dark:bg-slate-900 p-6 space-y-3">
                <div className="flex items-center gap-2.5">
                  <div className="h-9 w-9 rounded-xl bg-amber-100 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 flex items-center justify-center">
                    <AlertTriangle className="h-4 w-4" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-slate-900 dark:text-white">
                      Limpiar datos de ejemplo previos
                    </h3>
                    <p className="text-xs text-slate-600 dark:text-slate-400">
                      Elimina registros ficticios de prueba conservando cuentas y comisiones reales.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setPurgeDialogOpen(true)}
                  className="min-h-[40px] inline-flex items-center gap-2 rounded-xl border border-amber-300 dark:border-amber-800 bg-white dark:bg-slate-800 px-4 py-2 text-xs font-semibold text-amber-800 dark:text-amber-300 hover:bg-amber-100 cursor-pointer whitespace-nowrap"
                >
                  <Trash2 className="h-4 w-4" /> Limpiar datos de ejemplo
                </button>
              </div>
            )}
          </div>

          {/* Modales */}
          <ResponsiveModal
            open={Boolean(photoTarget)}
            title={photoTarget ? `Foto de perfil · ${photoTarget.fullName}` : 'Foto de perfil'}
            subtitle={photoTarget?.roleLabel}
            maxWidthClass="sm:max-w-lg"
            onClose={() => setPhotoTarget(null)}
          >
            {photoTarget && (
              <div className="space-y-4">
                <div className="flex items-center gap-3">
                  <AvatarBadge
                    name={photoTarget.fullName}
                    photoUrl={photoTarget.photoUrl}
                    thumbUrl={photoTarget.photoThumbUrl}
                    mediumUrl={photoTarget.photoMediumUrl}
                    accentColor={commissions.find((c) => c.id === photoTarget.commissionId)?.accentColor}
                    size="md"
                  />
                  <div className="text-xs text-slate-600 dark:text-slate-300">
                    <p className="font-semibold text-slate-900 dark:text-white">{photoTarget.fullName}</p>
                    <p>{photoTarget.commissionName || 'Sin comisión asignada'}</p>
                  </div>
                </div>
                <MediaUploader
                  storageFolder={`profiles/${photoTarget.uid}`}
                  imagePreset="profile"
                  label="Subir foto institucional (ajuste facial 96/256/512 px)"
                  onUploaded={(files) => handleUploadCouncilorPhoto(photoTarget, files)}
                />
                {photoTarget.photoUrl && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => handleRemoveCouncilorPhoto(photoTarget)}
                      className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 px-3.5 py-2 text-xs font-semibold text-rose-600 cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5" /> Eliminar foto actual
                    </button>
                  </div>
                )}
              </div>
            )}
          </ResponsiveModal>

          <UserDetailDrawer
            councilor={detailTarget?.pub || null}
            privateInfo={detailTarget?.priv}
            commissions={commissions}
            roleTerms={roleTerms}
            grantedPermissions={grantedPermissions}
            onClose={() => setDetailTarget(null)}
          />

          <UserBulkImportModal
            open={bulkImportOpen}
            onClose={() => setBulkImportOpen(false)}
            commissions={commissions}
            existingEmails={existingEmails}
          />

          <SuspendCouncilorModal
            target={suspendTarget}
            loading={suspending}
            onConfirm={handleConfirmSuspend}
            onCancel={() => setSuspendTarget(null)}
          />

          <ConfirmDialog
            open={Boolean(deleteTarget)}
            title="Eliminar consejero del directorio"
            description={
              deleteTarget
                ? `¿Seguro deseas eliminar a ${deleteTarget.fullName} (${deleteTarget.roleLabel})? Se revocará su acceso al portal privado.`
                : ''
            }
            confirmLabel="Sí, eliminar"
            loading={deleting}
            onConfirm={handleConfirmDelete}
            onCancel={() => setDeleteTarget(null)}
          />

          <ConfirmDialog
            open={purgeDialogOpen}
            title="Purgar registros de ejemplo"
            description="Se eliminarán los registros ficticios heredados de prueba. Tus consejeros reales y las 5 comisiones permanecerán intactos."
            confirmLabel="Ejecutar limpieza ahora"
            loading={purging}
            onConfirm={handlePurgeSamples}
            onCancel={() => setPurgeDialogOpen(false)}
          />
        </>
      )}
    </div>
  );
}
