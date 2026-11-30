import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Camera,
  MapPin,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Volume2,
} from 'lucide-react';
import { clearCitizenAuthTokenInMemory, citizenApiRequest } from '../../lib/citizenApiClient';
import { useAppUpdate } from '../../lib/updateManager';
import type { CitizenAccount } from '../../types/cmj';
import { usePortalTheme } from '../theme/ThemeProvider';
import { useToast } from '../ToastProvider';
import { PasswordInput } from '../ui/PasswordInput';
import { useCitizenAuthorizedMedia } from './citizenMediaHook';

export function CitizenProfileTab({
  citizen,
  onCitizenUpdated,
  onAccountDeleted,
}: {
  citizen: CitizenAccount;
  onCitizenUpdated: (c: CitizenAccount) => void;
  onAccountDeleted: () => void;
}) {
  const { showToast } = useToast();
  const {
    festiveEffectsEnabled,
    setFestiveEffectsEnabled,
    festiveSoundEnabled,
    setFestiveSoundEnabled,
    reducedMotion,
    saveDataMode,
  } = usePortalTheme();
  const { version: currentVersion, lastUpdatedAt: lastCheckedAt, status: updateStatus, checkForUpdates, openChangelog } =
    useAppUpdate();
  const avatarSrc = useCitizenAuthorizedMedia(citizen.photoUrl);

  const [editName, setEditName] = useState(citizen.fullName);
  const [editOccupation, setEditOccupation] = useState(citizen.occupation);
  const [editNeighborhood, setEditNeighborhood] = useState(citizen.neighborhoodOrSchool);
  const [editPhone, setEditPhone] = useState(citizen.phone);
  const [notifyOnReply, setNotifyOnReply] = useState(citizen.notifyOnReply !== false);
  const [notifyOnStatus, setNotifyOnStatus] = useState(citizen.notifyOnStatus !== false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deletingAcc, setDeletingAcc] = useState(false);

  useEffect(() => {
    setEditName(citizen.fullName);
    setEditOccupation(citizen.occupation);
    setEditNeighborhood(citizen.neighborhoodOrSchool);
    setEditPhone(citizen.phone);
    setNotifyOnReply(citizen.notifyOnReply !== false);
    setNotifyOnStatus(citizen.notifyOnStatus !== false);
  }, [citizen]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const res = await citizenApiRequest<{ citizen: CitizenAccount }>('/api/citizen/profile', {
        method: 'PATCH',
        body: {
          fullName: editName.trim(),
          occupation: editOccupation.trim(),
          neighborhoodOrSchool: editNeighborhood.trim(),
          phone: editPhone.trim(),
          notifyOnReply,
          notifyOnStatus,
          currentPassword: currentPassword || undefined,
          newPassword: newPassword || undefined,
        },
      });
      onCitizenUpdated(res.citizen);
      setCurrentPassword('');
      setNewPassword('');
      showToast('Perfil ciudadano actualizado', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo actualizar', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleProfilePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      showToast('La foto debe pesar máximo 2 MB', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const res = await citizenApiRequest<{ citizen: CitizenAccount }>('/api/citizen/profile', {
          method: 'PATCH',
          body: {
            photoBase64: String(reader.result || ''),
            photoMimeType: file.type,
          },
        });
        onCitizenUpdated(res.citizen);
        showToast('Foto de perfil actualizada', 'success');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Error subiendo foto', 'error');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleRemovePhoto = async () => {
    try {
      const res = await citizenApiRequest<{ citizen: CitizenAccount }>('/api/citizen/profile', {
        method: 'PATCH',
        body: { removePhoto: true },
      });
      onCitizenUpdated(res.citizen);
      showToast('Foto eliminada', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo eliminar la foto', 'error');
    }
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeletingAcc(true);
    try {
      await citizenApiRequest('/api/citizen/account', {
        method: 'DELETE',
        body: { password: deletePassword },
      });
      clearCitizenAuthTokenInMemory();
      showToast('Tu cuenta y datos personales fueron eliminados.', 'info');
      onAccountDeleted();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo eliminar la cuenta', 'error');
    } finally {
      setDeletingAcc(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-5 sm:p-7 max-w-3xl mx-auto w-full space-y-6">
      <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-5 sm:p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4 min-w-0">
          {avatarSrc ? (
            <img
              src={avatarSrc}
              alt={citizen.fullName}
              className="h-16 w-16 rounded-2xl object-cover border border-teal-300 shrink-0"
            />
          ) : (
            <div className="h-16 w-16 rounded-2xl bg-teal-700 text-white text-lg font-extrabold flex items-center justify-center shrink-0">
              {citizen.fullName.slice(0, 2).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <p className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-teal-700 dark:text-teal-400">
              <ShieldCheck className="h-3.5 w-3.5" />
              Perfil Ciudadano Privado (no público)
            </p>
            <h4 className="mt-0.5 text-base font-extrabold text-slate-900 dark:text-white truncate">
              {citizen.fullName}
            </h4>
            <p className="text-xs text-slate-500 dark:text-slate-400 flex items-center gap-1.5 truncate">
              <MapPin className="h-3.5 w-3.5 text-teal-700 shrink-0" />
              <span className="truncate">
                {citizen.neighborhoodOrSchool} · {citizen.email}
              </span>
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <label className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-bold cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800">
            <Camera className="h-3.5 w-3.5" />
            Cambiar foto
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleProfilePhotoChange}
              className="sr-only"
            />
          </label>
          {citizen.photoUrl && (
            <button
              type="button"
              onClick={handleRemovePhoto}
              className="min-h-[38px] rounded-xl px-2.5 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
            >
              Quitar
            </button>
          )}
        </div>
      </div>

      <form
        onSubmit={handleSaveProfile}
        className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5"
      >
        <h5 className="text-sm font-extrabold text-slate-900 dark:text-white">
          Editar mis datos (Habeas Data — Ley 1581 de 2012)
        </h5>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold mb-1">Nombre completo</label>
            <input
              type="text"
              required
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Cargo u ocupación</label>
            <input
              type="text"
              required
              value={editOccupation}
              onChange={(e) => setEditOccupation(e.target.value)}
              className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">
              Barrio / vereda o institución
            </label>
            <input
              type="text"
              required
              value={editNeighborhood}
              onChange={(e) => setEditNeighborhood(e.target.value)}
              className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Teléfono</label>
            <input
              type="tel"
              value={editPhone}
              onChange={(e) => setEditPhone(e.target.value)}
              className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
        </div>

        {/* Preferencias de notificaciones */}
        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
          <p className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
            <Bell className="h-3.5 w-3.5 text-teal-600" />
            Preferencias de avisos y correo
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <label className="flex items-center gap-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2.5 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={notifyOnReply}
                onChange={(e) => setNotifyOnReply(e.target.checked)}
                className="h-4 w-4 accent-teal-700"
              />
              <span>Notificarme cuando un consejero responda</span>
            </label>
            <label className="flex items-center gap-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2.5 text-xs cursor-pointer">
              <input
                type="checkbox"
                checked={notifyOnStatus}
                onChange={(e) => setNotifyOnStatus(e.target.checked)}
                className="h-4 w-4 accent-teal-700"
              />
              <span>Notificarme cambios de estado del caso</span>
            </label>
          </div>
        </div>

        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold mb-1">
              Contraseña actual (solo si deseas cambiarla)
            </label>
            <PasswordInput
              value={currentPassword}
              onChange={setCurrentPassword}
              placeholder="Contraseña actual"
              ariaLabel="Contraseña actual"
              autoComplete="current-password"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold mb-1">Nueva contraseña</label>
            <PasswordInput
              showStrength
              value={newPassword}
              onChange={setNewPassword}
              placeholder="Dejar vacío para conservar la actual"
              ariaLabel="Nueva contraseña"
              autoComplete="new-password"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={savingProfile}
          className="min-h-[42px] rounded-xl bg-[var(--cmj-accent)] hover:bg-[var(--cmj-accent-strong)] px-5 py-2 text-xs font-bold text-[var(--cmj-accent-contrast)] disabled:opacity-60 cursor-pointer"
        >
          {savingProfile ? 'Guardando...' : 'Guardar cambios de perfil'}
        </button>
      </form>

      <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h5 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Sparkles className="h-4 w-4 text-[var(--cmj-accent)]" />
              Preferencias visuales y actualizaciones
            </h5>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Versión instalada: <span className="font-mono-num font-semibold">v{currentVersion}</span>
              {lastCheckedAt ? ` · Revisado ${new Date(lastCheckedAt).toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' })}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={openChangelog}
            className="text-xs font-bold text-[var(--cmj-accent)] hover:underline cursor-pointer"
          >
            Ver novedades
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <label className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2.5 text-xs cursor-pointer">
            <span>
              <span className="font-semibold text-slate-800 dark:text-slate-200 block">
                Efectos y animaciones festivas
              </span>
              {(reducedMotion || saveDataMode) && (
                <span className="text-[11px] text-amber-600 dark:text-amber-400">
                  Desactivado por ahorro de datos o movimiento reducido.
                </span>
              )}
            </span>
            <input
              type="checkbox"
              checked={festiveEffectsEnabled}
              onChange={(e) => setFestiveEffectsEnabled(e.target.checked)}
              className="h-4 w-4 accent-[var(--cmj-accent)] shrink-0"
            />
          </label>

          <label className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2.5 text-xs cursor-pointer">
            <span className="inline-flex items-center gap-2 font-semibold text-slate-800 dark:text-slate-200">
              <Volume2 className="h-3.5 w-3.5 text-slate-500" />
              Tono festivo ambiental opcional
            </span>
            <input
              type="checkbox"
              checked={festiveSoundEnabled}
              onChange={(e) => setFestiveSoundEnabled(e.target.checked)}
              className="h-4 w-4 accent-[var(--cmj-accent)] shrink-0"
            />
          </label>
        </div>

        <button
          type="button"
          disabled={updateStatus === 'checking'}
          onClick={() => void checkForUpdates(true)}
          className="min-h-[40px] inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-4 py-2 text-xs font-bold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-60 cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${updateStatus === 'checking' ? 'animate-spin' : ''}`} />
          {updateStatus === 'checking' ? 'Buscando actualizaciones...' : 'Buscar actualizaciones'}
        </button>
      </div>

      <div className="rounded-3xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/60 dark:bg-rose-950/20 p-5 space-y-3">
        <div className="flex items-start gap-3">
          <AlertTriangle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
          <div className="flex-1">
            <h5 className="text-sm font-extrabold text-rose-900 dark:text-rose-200">
              Eliminar mi cuenta ciudadana
            </h5>
            <p className="text-xs text-rose-800 dark:text-rose-300 mt-1">
              En ejercicio de tu derecho de supresión (Ley 1581 de 2012), puedes eliminar tu cuenta y anonimizar tus datos personales de forma irreversible.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setDeleteOpen((v) => !v)}
            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 px-3.5 py-1.5 text-xs font-bold text-white cursor-pointer shrink-0"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Eliminar mi cuenta
          </button>
        </div>

        {deleteOpen && (
          <form onSubmit={handleDeleteAccount} className="pt-2 flex flex-wrap items-center gap-2">
            <input
              type="password"
              required
              value={deletePassword}
              onChange={(e) => setDeletePassword(e.target.value)}
              placeholder="Confirma tu contraseña actual"
              className="flex-1 min-w-[200px] min-h-[40px] rounded-xl border border-rose-300 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
            />
            <button
              type="submit"
              disabled={deletingAcc}
              className="min-h-[40px] rounded-xl bg-rose-700 px-4 py-1.5 text-xs font-bold text-white cursor-pointer"
            >
              {deletingAcc ? 'Eliminando...' : 'Confirmar eliminación'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
