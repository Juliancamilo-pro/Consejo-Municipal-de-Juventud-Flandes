import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  ChevronDown,
  Globe,
  KeyRound,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { useAppUpdate } from '../../../lib/updateManager';
import type { PrivateModule, RoleLabel } from '../../../types/cmj';
import { BrandLogo } from '../../BrandLogo';
import type { NavGroupDef } from './PrivateNavConfig';

interface PrivateSidebarProps {
  visibleGroups: NavGroupDef[];
  activeModule: PrivateModule;
  collapsedGroups: Record<string, boolean>;
  pendingApprovalsForMe: number;
  liveChatUnread: number;
  surveysPendingCount?: number;
  unverifiedUsersCount?: number;
  roleLabel: RoleLabel;
  mobileOpen: boolean;
  onSelectModule: (mod: PrivateModule) => void;
  onToggleGroup: (groupId: string) => void;
  onCloseMobile: () => void;
  onOpenSearch?: () => void;
  onGoPublic: () => void;
  onOpenPasswordChange: () => void;
  onSignOut: () => void;
}

const SIDEBAR_COLLAPSED_KEY = 'cmj_sidebar_collapsed_v1';

function GroupedNavList({
  visibleGroups,
  activeModule,
  collapsedGroups,
  railCollapsed = false,
  pendingApprovalsForMe,
  liveChatUnread,
  surveysPendingCount = 0,
  unverifiedUsersCount = 0,
  layoutPrefix,
  onSelectModule,
  onToggleGroup,
  onPick,
}: {
  visibleGroups: NavGroupDef[];
  activeModule: PrivateModule;
  collapsedGroups: Record<string, boolean>;
  railCollapsed?: boolean;
  pendingApprovalsForMe: number;
  liveChatUnread: number;
  surveysPendingCount?: number;
  unverifiedUsersCount?: number;
  layoutPrefix: string;
  onSelectModule: (mod: PrivateModule) => void;
  onToggleGroup: (groupId: string) => void;
  onPick?: () => void;
}) {
  return (
    <div className={railCollapsed ? 'space-y-3' : 'space-y-4'}>
      {visibleGroups.map((group) => {
        const isGroupCollapsed = !railCollapsed && Boolean(collapsedGroups[group.id]);
        return (
          <div key={group.id} className="space-y-1">
            {!railCollapsed ? (
              <button
                type="button"
                onClick={() => onToggleGroup(group.id)}
                aria-expanded={!isGroupCollapsed}
                className="w-full flex items-center justify-between px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 cursor-pointer"
              >
                <span>{group.label}</span>
                <ChevronDown
                  className={`h-3 w-3 transition-transform ${isGroupCollapsed ? '-rotate-90' : ''}`}
                />
              </button>
            ) : (
              <div className="mx-2 border-t border-slate-100 dark:border-slate-800/80 first:hidden" />
            )}

            {!isGroupCollapsed && (
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const active = activeModule === item.id;
                  const badgeCount =
                    item.id === 'permisos'
                      ? pendingApprovalsForMe
                      : item.id === 'usuarios'
                        ? unverifiedUsersCount
                        : item.id === 'encuestas'
                          ? surveysPendingCount
                          : item.id === 'chat'
                            ? liveChatUnread
                            : 0;
                  const badgeColor =
                    item.id === 'permisos' || item.id === 'usuarios'
                      ? 'bg-amber-500 text-white'
                      : item.id === 'encuestas'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-[var(--cmj-accent)] text-[var(--cmj-accent-contrast)]';

                  return (
                    <button
                      key={item.id}
                      type="button"
                      title={railCollapsed ? item.label : undefined}
                      aria-label={item.label}
                      onClick={() => {
                        onSelectModule(item.id);
                        onPick?.();
                      }}
                      className={`relative w-full min-h-[42px] flex items-center ${
                        railCollapsed ? 'justify-center px-2' : 'gap-2.5 px-3'
                      } rounded-xl py-2 text-xs font-semibold transition-colors cursor-pointer text-left ${
                        active
                          ? 'text-[var(--cmj-accent-contrast)]'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100/90 dark:hover:bg-slate-800/70'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId={layoutPrefix}
                          transition={{ type: 'spring', stiffness: 400, damping: 32 }}
                          className="absolute inset-0 rounded-xl bg-[var(--cmj-accent)] shadow-sm"
                        />
                      )}
                      {railCollapsed ? (
                        <span className="relative z-10 flex items-center justify-center">
                          {item.icon}
                          {badgeCount > 0 && (
                            <span
                              className={`absolute -top-2 -right-2.5 h-4 min-w-[16px] rounded-full px-1 text-[9px] font-bold font-mono-num flex items-center justify-center ${
                                active ? 'bg-white text-slate-900' : badgeColor
                              }`}
                            >
                              {badgeCount > 99 ? '99+' : badgeCount}
                            </span>
                          )}
                        </span>
                      ) : (
                        <span className="relative z-10 flex items-center justify-between gap-2 w-full min-w-0">
                          <span className="flex items-center gap-2.5 min-w-0 leading-snug">
                            <span className="shrink-0">{item.icon}</span>
                            <span className="truncate">{item.label}</span>
                          </span>
                          {badgeCount > 0 && (
                            <span
                              className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold font-mono-num ${
                                active ? 'bg-white text-slate-900' : badgeColor
                              }`}
                            >
                              {badgeCount > 99 ? '99+' : badgeCount}
                            </span>
                          )}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function PrivateSidebar({
  visibleGroups,
  activeModule,
  collapsedGroups,
  pendingApprovalsForMe,
  liveChatUnread,
  surveysPendingCount = 0,
  unverifiedUsersCount = 0,
  roleLabel,
  mobileOpen,
  onSelectModule,
  onToggleGroup,
  onCloseMobile,
  onOpenSearch,
  onGoPublic,
  onOpenPasswordChange,
  onSignOut,
}: PrivateSidebarProps) {
  const { version: currentVersion, openChangelog } = useAppUpdate();
  const [railCollapsed, setRailCollapsed] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(SIDEBAR_COLLAPSED_KEY);
      if (saved === '1') setRailCollapsed(true);
    } catch {
      // ignore storage access issues
    }
  }, []);

  const toggleRail = () => {
    setRailCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(SIDEBAR_COLLAPSED_KEY, next ? '1' : '0');
      } catch {
        // ignore
      }
      return next;
    });
  };

  return (
    <>
      <aside
        className={`hidden lg:flex shrink-0 flex-col border-r border-slate-200/90 dark:border-slate-800/90 bg-white/95 dark:bg-slate-950/95 backdrop-blur-md no-print sticky top-0 h-screen transition-[width] duration-200 ${
          railCollapsed ? 'w-[76px] p-2.5' : 'w-[260px] p-4'
        }`}
      >
        <div
          className={`flex items-center ${
            railCollapsed ? 'justify-center pb-3' : 'justify-between gap-2 px-1.5 pb-4'
          } border-b border-slate-100 dark:border-slate-800`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <BrandLogo variant="portal" size="sm" />
            {!railCollapsed && (
              <div className="min-w-0">
                <p className="font-display text-sm font-extrabold text-slate-900 dark:text-white leading-tight truncate">
                  CMJ Flandes
                </p>
                <p
                  className={`text-[11px] font-semibold mt-0.5 leading-snug truncate ${
                    roleLabel === 'Consejero Departamental'
                      ? 'text-amber-700 dark:text-amber-400'
                      : 'text-[var(--cmj-accent)]'
                  }`}
                >
                  {roleLabel}
                </p>
              </div>
            )}
          </div>
          {!railCollapsed && (
            <button
              type="button"
              onClick={toggleRail}
              title="Colapsar barra lateral"
              aria-label="Colapsar barra lateral"
              className="h-8 w-8 rounded-xl flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0 transition-colors"
            >
              <PanelLeftClose className="h-4 w-4" />
            </button>
          )}
        </div>

        {railCollapsed && (
          <button
            type="button"
            onClick={toggleRail}
            title="Expandir barra lateral"
            aria-label="Expandir barra lateral"
            className="mt-2 mx-auto h-9 w-full rounded-xl flex items-center justify-center text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition-colors"
          >
            <PanelLeftOpen className="h-4 w-4" />
          </button>
        )}

        {onOpenSearch && (
          <button
            type="button"
            onClick={onOpenSearch}
            title="Búsqueda rápida (Ctrl+K)"
            aria-label="Búsqueda rápida"
            className={`mt-3 min-h-[40px] flex items-center ${
              railCollapsed ? 'justify-center px-2' : 'justify-between gap-2 px-3'
            } rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-900/90 py-2 text-xs font-medium text-slate-500 dark:text-slate-400 hover:border-[var(--cmj-accent)] hover:text-slate-800 dark:hover:text-slate-200 transition-colors cursor-pointer`}
          >
            <span className="inline-flex items-center gap-2 min-w-0">
              <Search className="h-3.5 w-3.5 shrink-0" />
              {!railCollapsed && <span className="truncate">Buscar en el CMJ...</span>}
            </span>
            {!railCollapsed && (
              <kbd className="rounded bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 px-1.5 py-0.5 text-[10px] font-mono-num shrink-0">
                Ctrl+K
              </kbd>
            )}
          </button>
        )}

        <nav
          aria-label="Menú principal del portal privado"
          className="flex-1 overflow-y-auto py-3 pr-0.5"
        >
          <GroupedNavList
            visibleGroups={visibleGroups}
            activeModule={activeModule}
            collapsedGroups={collapsedGroups}
            railCollapsed={railCollapsed}
            pendingApprovalsForMe={pendingApprovalsForMe}
            liveChatUnread={liveChatUnread}
            surveysPendingCount={surveysPendingCount}
            unverifiedUsersCount={unverifiedUsersCount}
            layoutPrefix="private-nav-active"
            onSelectModule={onSelectModule}
            onToggleGroup={onToggleGroup}
          />
        </nav>

        <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-1">
          <button
            type="button"
            onClick={onGoPublic}
            title={railCollapsed ? 'Ver portal público' : undefined}
            className={`w-full min-h-[38px] flex items-center ${
              railCollapsed ? 'justify-center px-2' : 'gap-2.5 px-3'
            } rounded-xl py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer`}
          >
            <Globe className="h-4 w-4 text-[var(--cmj-accent)] shrink-0" />
            {!railCollapsed && <span>Ver portal público</span>}
          </button>
          <button
            type="button"
            onClick={onSignOut}
            title={railCollapsed ? 'Cerrar sesión' : undefined}
            className={`w-full min-h-[38px] flex items-center ${
              railCollapsed ? 'justify-center px-2' : 'gap-2.5 px-3'
            } rounded-xl py-2 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer`}
          >
            <LogOut className="h-4 w-4 shrink-0" />
            {!railCollapsed && <span>Cerrar sesión</span>}
          </button>
          {!railCollapsed && (
            <button
              type="button"
              onClick={openChangelog}
              className="w-full flex items-center justify-between rounded-lg px-3 py-1.5 text-[11px] text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <span className="font-mono-num font-semibold">v{currentVersion}</span>
              <span className="inline-flex items-center gap-1 font-semibold text-[var(--cmj-accent)]">
                <Sparkles className="h-3 w-3" />
                Novedades
              </span>
            </button>
          )}
        </div>
      </aside>

      {mobileOpen && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm lg:hidden flex"
          onClick={onCloseMobile}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-72 max-w-[85vw] bg-white dark:bg-slate-950 h-[100dvh] p-4 pb-safe-bottom flex flex-col shadow-2xl border-r border-slate-200 dark:border-slate-800"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-200 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <BrandLogo variant="portal" size="sm" />
                <span className="font-display font-extrabold text-sm text-slate-900 dark:text-white">
                  Portal Privado CMJ
                </span>
              </div>
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Cerrar menú"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto py-3">
              <GroupedNavList
                visibleGroups={visibleGroups}
                activeModule={activeModule}
                collapsedGroups={collapsedGroups}
                pendingApprovalsForMe={pendingApprovalsForMe}
                liveChatUnread={liveChatUnread}
                surveysPendingCount={surveysPendingCount}
                unverifiedUsersCount={unverifiedUsersCount}
                layoutPrefix="mobile-nav-active"
                onSelectModule={onSelectModule}
                onToggleGroup={onToggleGroup}
                onPick={onCloseMobile}
              />
            </div>

            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-1">
              <button
                type="button"
                onClick={() => {
                  onCloseMobile();
                  onOpenPasswordChange();
                }}
                className="w-full min-h-[44px] flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <KeyRound className="h-4 w-4 text-slate-500" /> Cambiar contraseña
              </button>
              <button
                type="button"
                onClick={() => {
                  onCloseMobile();
                  onGoPublic();
                }}
                className="w-full min-h-[44px] flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-[var(--cmj-accent)] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Globe className="h-4 w-4" /> Portal público
              </button>
              <button
                type="button"
                onClick={() => {
                  onCloseMobile();
                  openChangelog();
                }}
                className="w-full min-h-[40px] flex items-center justify-between rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <span className="inline-flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-[var(--cmj-accent)]" />
                  Novedades
                </span>
                <span className="font-mono-num text-[11px] text-slate-500">v{currentVersion}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  onCloseMobile();
                  onSignOut();
                }}
                className="w-full min-h-[44px] flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
              >
                <LogOut className="h-4 w-4" /> Cerrar sesión
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
