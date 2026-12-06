import React from 'react';
import { motion } from 'motion/react';
import { ChevronDown, Globe, KeyRound, LogOut, Sparkles, X } from 'lucide-react';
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
  onGoPublic: () => void;
  onOpenPasswordChange: () => void;
  onSignOut: () => void;
}

function GroupedNavList({
  visibleGroups,
  activeModule,
  collapsedGroups,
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
    <div className="space-y-4">
      {visibleGroups.map((group) => {
        const isCollapsed = Boolean(collapsedGroups[group.id]);
        return (
          <div key={group.id} className="space-y-1">
            <button
              type="button"
              onClick={() => onToggleGroup(group.id)}
              aria-expanded={!isCollapsed}
              className="w-full flex items-center justify-between px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 cursor-pointer"
            >
              <span>{group.label}</span>
              <ChevronDown
                className={`h-3 w-3 transition-transform ${isCollapsed ? '-rotate-90' : ''}`}
              />
            </button>
            {!isCollapsed && (
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const active = activeModule === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        onSelectModule(item.id);
                        onPick?.();
                      }}
                      className={`relative w-full min-h-[42px] flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold transition-colors cursor-pointer text-left ${
                        active
                          ? 'text-[var(--cmj-accent-contrast)]'
                          : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800/70'
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId={layoutPrefix}
                          transition={{ type: 'spring', stiffness: 380, damping: 32 }}
                          className="absolute inset-0 rounded-xl bg-[var(--cmj-accent)] shadow-sm"
                        />
                      )}
                      <span className="relative z-10 flex items-center justify-between gap-2 w-full min-w-0">
                        <span className="flex items-center gap-2.5 min-w-0 leading-snug">
                          <span className="shrink-0">{item.icon}</span>
                          <span>{item.label}</span>
                        </span>
                        {item.id === 'permisos' && pendingApprovalsForMe > 0 && (
                          <span
                            className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold font-mono-num ${
                              active
                                ? 'bg-white text-slate-900'
                                : 'bg-amber-500 text-white'
                            }`}
                          >
                            {pendingApprovalsForMe}
                          </span>
                        )}
                        {item.id === 'usuarios' && unverifiedUsersCount > 0 && (
                          <span
                            className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold font-mono-num ${
                              active
                                ? 'bg-white text-slate-900'
                                : 'bg-amber-500 text-white'
                            }`}
                          >
                            {unverifiedUsersCount}
                          </span>
                        )}
                        {item.id === 'encuestas' && surveysPendingCount > 0 && (
                          <span
                            className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold font-mono-num ${
                              active
                                ? 'bg-white text-slate-900'
                                : 'bg-emerald-600 text-white'
                            }`}
                          >
                            {surveysPendingCount > 99 ? '99+' : surveysPendingCount}
                          </span>
                        )}
                        {item.id === 'chat' && liveChatUnread > 0 && (
                          <span
                            className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-bold font-mono-num ${
                              active
                                ? 'bg-white text-slate-900'
                                : 'bg-[var(--cmj-accent)] text-[var(--cmj-accent-contrast)]'
                            }`}
                          >
                            {liveChatUnread > 99 ? '99+' : liveChatUnread}
                          </span>
                        )}
                      </span>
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
  onGoPublic,
  onOpenPasswordChange,
  onSignOut,
}: PrivateSidebarProps) {
  const { version: currentVersion, openChangelog } = useAppUpdate();

  return (
    <>
      <aside className="hidden lg:flex w-[268px] shrink-0 flex-col border-r border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 p-4 no-print sticky top-0 h-screen">
        <div className="flex items-center gap-3 px-2 pb-4 border-b border-slate-100 dark:border-slate-800">
          <BrandLogo variant="portal" size="sm" />
          <div className="min-w-0">
            <p className="text-sm font-extrabold text-slate-900 dark:text-white leading-tight">
              CMJ Flandes
            </p>
            <p
              className={`text-[11px] font-semibold mt-0.5 leading-snug ${
                roleLabel === 'Consejero Departamental'
                  ? 'text-amber-700 dark:text-amber-400'
                  : 'text-[var(--cmj-accent)]'
              }`}
            >
              {roleLabel}
            </p>
          </div>
        </div>

        <nav
          aria-label="Menú principal del portal privado"
          className="flex-1 overflow-y-auto py-3 pr-1"
        >
          <GroupedNavList
            visibleGroups={visibleGroups}
            activeModule={activeModule}
            collapsedGroups={collapsedGroups}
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
            className="w-full min-h-[38px] flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <Globe className="h-4 w-4 text-[var(--cmj-accent)]" />
            Ver portal público
          </button>
          <button
            type="button"
            onClick={onSignOut}
            className="w-full min-h-[38px] flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
          >
            <LogOut className="h-4 w-4" />
            Cerrar sesión
          </button>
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
                <span className="font-extrabold text-sm text-slate-900 dark:text-white">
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
                className="w-full min-h-[40px] flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <KeyRound className="h-4 w-4 text-slate-500" /> Cambiar contraseña
              </button>
              <button
                type="button"
                onClick={() => {
                  onCloseMobile();
                  onGoPublic();
                }}
                className="w-full min-h-[40px] flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-[var(--cmj-accent)] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Globe className="h-4 w-4" /> Portal público
              </button>
              <button
                type="button"
                onClick={() => {
                  onCloseMobile();
                  openChangelog();
                }}
                className="w-full min-h-[38px] flex items-center justify-between rounded-xl px-3 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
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
                className="w-full min-h-[40px] flex items-center gap-2 rounded-xl px-3 py-2 text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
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
