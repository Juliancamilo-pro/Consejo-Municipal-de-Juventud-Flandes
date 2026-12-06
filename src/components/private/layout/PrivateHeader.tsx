import React from 'react';
import { Bell, KeyRound, Menu, Moon, Search, Sun, X } from 'lucide-react';
import type { PrivateModule, RoleLabel } from '../../../types/cmj';
import { BrandLogo } from '../../BrandLogo';
import { PWAInstallButton } from '../../PWAInstallButton';
import { HeaderUpdateIndicator } from '../../PWAUpdatePrompt';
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
    <header className="sticky top-0 z-30 h-16 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-950/95 backdrop-blur-md px-3 sm:px-6 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 sm:gap-4 no-print">
      {/* Zona 1: Menú móvil + emblema institucional del portal */}
      <div className="flex items-center gap-2.5 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileSidebar}
          aria-label="Abrir menú lateral"
          className="lg:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
        >
          <Menu className="h-5 w-5" />
        </button>
        <div className="flex items-center gap-2 min-w-0 lg:hidden">
          <BrandLogo variant="portal" size="sm" />
        </div>
        <nav
          aria-label="Ruta de navegación"
          className="hidden lg:flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0"
        >
          <BrandLogo variant="portal" size="sm" />
          <span>Portal CMJ</span>
          <span aria-hidden="true">/</span>
          <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
            {activeModuleLabel}
          </span>
        </nav>
      </div>

      {/* Zona 2: Título centrado institucional y módulo activo */}
      <div className="min-w-0 text-center px-1 sm:px-3">
        <p className="hidden md:block text-[11px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 leading-none mb-1">
          Consejo Municipal de Juventudes · Flandes
        </p>
        <h1 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white leading-tight truncate">
          {activeModuleLabel}
        </h1>
      </div>

      {/* Zona 3: Acciones rápidas y perfil */}
      <div className="flex items-center justify-end gap-1 sm:gap-2 relative shrink-0">
        <button
          type="button"
          onClick={onOpenSearch}
          title="Búsqueda global (Ctrl+K)"
          aria-label="Búsqueda global"
          className="min-h-[44px] min-w-[44px] sm:min-w-0 inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:border-emerald-600 cursor-pointer whitespace-nowrap"
        >
          <Search className="h-4 w-4 sm:h-3.5 sm:w-3.5 shrink-0" />
          <span className="hidden md:inline">Buscar...</span>
          <kbd className="hidden xl:inline rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-1.5 py-0.5 text-[10px] font-mono-num">
            Ctrl+K
          </kbd>
        </button>

        <HeaderUpdateIndicator />
        <PWAInstallButton compact />

        <div className="relative">
          <button
            type="button"
            onClick={onToggleNotifications}
            aria-label="Abrir notificaciones"
            aria-expanded={notificationsOpen}
            className="relative min-h-[44px] min-w-[44px] sm:min-h-[40px] sm:min-w-[40px] flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Bell className="h-4 w-4" />
            {notifications.length > 0 && (
              <span className="absolute top-1 right-1 h-4 min-w-[16px] rounded-full bg-rose-600 px-1 text-[10px] font-bold text-white flex items-center justify-center font-mono-num">
                {notifications.length}
              </span>
            )}
          </button>

          {notificationsOpen && (
            <div className="absolute right-0 mt-2 w-[min(20rem,calc(100vw-1.5rem))] rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-xl p-3 space-y-2 z-50">
              <div className="flex items-center justify-between gap-2 px-1 pb-1.5 border-b border-slate-100 dark:border-slate-800">
                <span className="text-xs font-bold text-slate-900 dark:text-white font-mono-num">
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
