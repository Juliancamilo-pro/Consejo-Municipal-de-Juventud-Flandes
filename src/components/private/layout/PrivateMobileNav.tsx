import React from 'react';
import { Menu } from 'lucide-react';
import type { PrivateModule } from '../../../types/cmj';
import type { NavItemDef } from './PrivateNavConfig';

interface PrivateMobileNavProps {
  items: NavItemDef[];
  activeModule: PrivateModule;
  liveChatUnread: number;
  surveysPendingCount?: number;
  onSelectModule: (mod: PrivateModule) => void;
  onOpenMenu: () => void;
}

export function PrivateMobileNav({
  items,
  activeModule,
  liveChatUnread,
  surveysPendingCount = 0,
  onSelectModule,
  onOpenMenu,
}: PrivateMobileNavProps) {
  return (
    <nav
      aria-label="Navegación rápida móvil"
      className="lg:hidden fixed bottom-0 inset-x-0 z-40 min-h-16 h-auto pt-1 pb-safe-bottom border-t border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-950/95 backdrop-blur-md px-2 grid grid-cols-5 items-center no-print"
    >
      {items.map((item) => {
        const active = activeModule === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelectModule(item.id)}
            className={`relative min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 transition-colors cursor-pointer ${
              active
                ? 'text-emerald-700 dark:text-emerald-400 font-bold'
                : 'text-slate-500 dark:text-slate-400 font-medium'
            }`}
          >
            <span className="relative">
              {item.icon}
              {item.id === 'chat' && liveChatUnread > 0 && (
                <span className="absolute -top-1.5 -right-2.5 h-4 min-w-[16px] rounded-full bg-emerald-700 px-1 text-[9px] font-bold text-white flex items-center justify-center font-mono-num">
                  {liveChatUnread > 99 ? '99+' : liveChatUnread}
                </span>
              )}
              {item.id === 'encuestas' && surveysPendingCount > 0 && (
                <span className="absolute -top-1.5 -right-2.5 h-4 min-w-[16px] rounded-full bg-amber-600 px-1 text-[9px] font-bold text-white flex items-center justify-center font-mono-num">
                  {surveysPendingCount > 99 ? '99+' : surveysPendingCount}
                </span>
              )}
            </span>
            <span className="text-[10px] leading-tight truncate max-w-full">
              {item.shortLabel}
            </span>
          </button>
        );
      })}
      <button
        type="button"
        onClick={onOpenMenu}
        className="min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-slate-600 dark:text-slate-300 font-medium cursor-pointer"
      >
        <Menu className="h-4 w-4" />
        <span className="text-[10px] leading-tight">Menú</span>
      </button>
    </nav>
  );
}
