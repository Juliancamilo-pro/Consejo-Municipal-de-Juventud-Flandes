import React from 'react';
import { motion } from 'motion/react';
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
      className="lg:hidden fixed bottom-0 inset-x-0 z-40 min-h-16 h-auto pt-1 pb-safe-bottom border-t border-slate-200/80 dark:border-slate-800/80 cmj-glass px-2 grid grid-cols-5 items-center no-print"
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
                ? 'text-[var(--cmj-accent)] font-bold'
                : 'text-slate-500 dark:text-slate-400 font-medium'
            }`}
          >
            {active && (
              <motion.span
                layoutId="cmj-private-mobile-pill"
                transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                className="absolute inset-x-1.5 inset-y-1 rounded-xl bg-emerald-500/10 dark:bg-emerald-400/15"
              />
            )}
            <span className="relative z-10">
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
            <span className="relative z-10 text-[10px] leading-tight truncate max-w-full">
              {item.shortLabel}
            </span>
          </button>
        );
      })}
      <button
        type="button"
        onClick={onOpenMenu}
        className="min-h-[44px] flex flex-col items-center justify-center gap-0.5 rounded-xl px-1 text-slate-600 dark:text-slate-300 font-medium cursor-pointer hover:bg-slate-100/70 dark:hover:bg-slate-800/50 transition-colors"
      >
        <Menu className="h-4 w-4" />
        <span className="text-[10px] leading-tight">Más</span>
      </button>
    </nav>
  );
}
