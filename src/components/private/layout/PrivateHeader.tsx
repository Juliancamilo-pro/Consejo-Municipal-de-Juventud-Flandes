import React from 'react';
import { Bell, KeyRound, Menu, Moon, Search, Sun, X } from 'lucide-react';
import type { PrivateModule, RoleLabel } from '../../../types/cmj';
import { BrandLogo } from '../../BrandLogo';
import { PWAInstallButton } from '../../PWAInstallButton';
import { HeaderUpdateIndicator } from '../../PWAUpdatePrompt';
import { SoundControlButton } from '../../SoundControlButton';
import { VerifiedBadge } from '../../VerifiedBadge';
import { AvatarBadge } from '../../public/AvatarBadge';

export interface HeaderNotification {
  id: string;
  dbId?: string;
  read?: boolean;
  title: string;
  detail: string;
  module?: PrivateModule;
  relatedId?: string;
  action?: () => void;
}

interface PrivateHeaderProps {
  activeModuleLabel: string;
  fullName: string;
  roleLabel: RoleLabel;
  commissionAccentColor?: string;
  inSession: boolean;
  photoUrl?: string;
  photoThumbUrl?: string;
  photoMediumUrl?: string;
  verificado?: boolean;
  darkMode: boolean;
  notifications: HeaderNotification[];
  hasUnreadDbNotifications: boolean;
  notificationsOpen: boolean;
  onOpenMobileSidebar: () => void;
  onOpenSearch: () => void;
  onToggleNotifications: () => void;
  onCloseNotifications: () => void;
  onMarkAllNotificationsRead: () => void;
  onNotificationClick: (n: HeaderNotification) => void;
  onToggleDarkMode: () => void;
  onOpenPasswordChange: () => void;
  onOpenProfile: () => void;
}

export function PrivateHeader({
  activeModuleLabel,
  fullName,
  roleLabel,
  commissionAccentColor,
  inSession,
  photoUrl,
  photoThumbUrl,
  photoMediumUrl,
  verificado,
  darkMode,
  notifications,
  hasUnreadDbNotifications,
  notificationsOpen,
  onOpenMobileSidebar,
  onOpenSearch,
  onToggleNotifications,
  onCloseNotifications,
  onMarkAllNotificationsRead,
  onNotificationClick,
  onToggleDarkMode,
  onOpenPasswordChange,
  onOpenProfile,
}: PrivateHeaderProps) {
  return (
    <header className="sticky top-0 z-30 h-16 border-b border-slate-200/80 dark:border-slate-800/80 cmj-glass px-3 sm:px-6 flex items-center justify-between gap-3 sm:gap-4 no-print">
      {/* Zona 1: Menú móvil + Ruta contextual y título del módulo */}
      <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
        <button
          type="button"
          onClick={onOpenMobileSidebar}
          aria-label="Abrir menú lateral"
          className="lg:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
        >
          <Menu className="h-5 w-5" />
        </button>
        <div className="flex items-center lg:hidden shrink-0">
          <BrandLogo variant="portal" size="sm" />
        </div>
        <div className="min-w-0">
          <nav
            aria-label="Ruta de navegación"
            className="hidden sm:flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 dark:text-slate-400 leading-none mb-1 whitespace-nowrap"
          >
            <span>Portal CMJ Flandes</span>
            <span aria-hidden="true">/</span>
            <span className="text-[var(--cmj-accent)]">{activeModuleLabel}</span>
          </nav>
          <h1 className="font-display text-sm sm:text-lg font-extrabold tracking-tight text-slate-900 dark:text-white leading-tight truncate">
            {activeModuleLabel}
          </h1>
        </div>
      </div>

      {/* Zona 2: Acciones rápidas y perfil */}
      <div className="flex items-center justify-end gap-1 sm:gap-2 relative shrink-0">
        <button
          type="button"
          onClick={onOpenSearch}
          title="Búsqueda global (Ctrl+K)"
          aria-label="Búsqueda global"
          className="min-h-[44px] min-w-[44px] sm:min-w-0 inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 px-3 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:border-[var(--cmj-accent)] cursor-pointer whitespace-nowrap transition-colors"
        >
          <Search className="h-4 w-4 sm:h-3.5 sm:w-3.5 shrink-0" />
          <span className="hidden md:inline">Buscar</span>
          <kbd className="hidden xl:inline rounded bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-1.5 py-0.5 text-[10px] font-mono-num">
            Ctrl+K
          </kbd>
        </button>

        <HeaderUpdateIndicator />
        <PWAInstallButton compact />
        <SoundControlButton compact />

        <div className="relative">
          <button
            type="button"
            onClick={onToggleNotifications}
            aria-label="Abrir notificaciones"
            aria-expanded={notificationsOpen}
            className="relative min-h-[44px] min-w-[44px] sm:min-h-[40px] sm:min-w-[40px] flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition-colors"
          >
            <Bell className="h-4 w-4" />
            {notifications.length > 0 && (
              <span className="absolute top-1 right-1 h-4 min-w-[16px] rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white flex items-center justify-center font-mono-num">
                {notifications.length}
              </span>
            )}
          </button>

          {notificationsOpen && (
            <div className="absolute right-0 mt-2 w-[min(21rem,calc(100vw-1.5rem))] rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl p-3.5 space-y-2.5 z-50">
              <div className="flex items-center justify-between gap-2 px-1 pb-2 border-b border-slate-100 dark:border-slate-800">
                <span className="text-xs font-extrabold text-slate-900 dark:text-white font-mono-num">
                  Notificaciones ({notifications.length})
                </span>
                <div className="flex items-center gap-1.5">
                  {hasUnreadDbNotifications && (
                    <button
                      type="button"
                      onClick={onMarkAllNotificationsRead}
                      className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer whitespace-nowrap"
                    >
                      Marcar todo leído
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={onCloseNotifications}
                    aria-label="Cerrar notificaciones"
                    className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer p-1"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
              {notifications.length === 0 ? (
                <p className="text-xs text-slate-500 dark:text-slate-400 py-4 text-center">
                  Todo al día. No tienes alertas pendientes.
                </p>
              ) : (
                <div className="max-h-72 overflow-y-auto space-y-1.5">
                  {notifications.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => onNotificationClick(n)}
                      className="w-full text-left rounded-xl border border-slate-100 dark:border-slate-800 p-2.5 hover:bg-slate-50 dark:hover:bg-slate-800/70 cursor-pointer space-y-0.5"
                    >
                      <p className="text-xs font-bold text-slate-900 dark:text-white">
                        {n.title}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        {n.detail}
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onToggleDarkMode}
          aria-label="Cambiar modo visual"
          className="min-h-[44px] min-w-[44px] sm:min-h-[40px] sm:min-w-[40px] flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
        >
          {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        </button>

        <button
          type="button"
          onClick={onOpenPasswordChange}
          title="Cambiar contraseña"
          aria-label="Cambiar contraseña"
          className="hidden sm:flex min-h-[40px] min-w-[40px] items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
        >
          <KeyRound className="h-4 w-4" />
        </button>

        <button
          type="button"
          onClick={onOpenProfile}
          aria-label="Abrir mi perfil"
          className="min-h-[44px] sm:min-h-[40px] flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 px-2 py-1 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
        >
          <AvatarBadge
            name={fullName}
            photoUrl={photoUrl}
            thumbUrl={photoThumbUrl}
            mediumUrl={photoMediumUrl}
            accentColor={commissionAccentColor}
            statusIndicator={inSession ? 'in_session' : 'active'}
            size="sm"
          />
          <div className="hidden sm:block text-left">
            <p className="text-xs font-bold leading-none flex items-center gap-1 text-slate-900 dark:text-white">
              <span className="truncate max-w-[130px]">{fullName}</span>
              {verificado && <VerifiedBadge size="xs" />}
            </p>
            <p
              className={`text-[10px] font-semibold mt-0.5 ${
                roleLabel === 'Administrador técnico'
                  ? 'text-violet-700 dark:text-violet-400'
                  : roleLabel === 'Consejero Departamental'
                  ? 'text-purple-700 dark:text-purple-400'
                  : roleLabel === 'Vicepresidente'
                  ? 'text-sky-700 dark:text-sky-400'
                  : roleLabel === 'Secretario'
                  ? 'text-indigo-700 dark:text-indigo-400'
                  : 'text-emerald-700 dark:text-emerald-400'
              }`}
            >
              {roleLabel}
            </p>
          </div>
        </button>
      </div>
    </header>
  );
}
