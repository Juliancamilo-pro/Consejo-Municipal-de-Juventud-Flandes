import React from 'react';
import { Bell, CheckCheck } from 'lucide-react';
import { formatRelativeTime } from '../../lib/formatters';
import type { CitizenCase, CitizenNotification } from '../../types/cmj';

export function CitizenNotificationsTab({
  notifications,
  cases,
  onMarkAllRead,
  onOpenCaseByRoomOrId,
}: {
  notifications: CitizenNotification[];
  cases: CitizenCase[];
  onMarkAllRead: () => Promise<void> | void;
  onOpenCaseByRoomOrId: (relatedId?: string) => void;
}) {
  const unreadCount = notifications.filter((n) => !n.read).length;

  return (
    <div className="flex-1 overflow-y-auto p-5 sm:p-7 max-w-3xl mx-auto w-full space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-teal-700 dark:text-teal-400">
            Centro de Avisos
          </p>
          <h4 className="mt-0.5 text-base font-extrabold text-slate-900 dark:text-white">
            Notificaciones ciudadanas ({notifications.length})
          </h4>
        </div>
        {unreadCount > 0 && (
          <button
            type="button"
            onClick={onMarkAllRead}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
          >
            <CheckCheck className="h-3.5 w-3.5 text-teal-600" />
            Marcar todas como leídas ({unreadCount})
          </button>
        )}
      </div>

      {notifications.length === 0 ? (
        <div className="rounded-3xl border border-dashed border-slate-200 dark:border-slate-800 p-10 text-center space-y-2">
          <Bell className="h-8 w-8 text-slate-400 mx-auto" />
          <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
            No tienes notificaciones pendientes
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Cuando el CMJ Flandes responda un radicado o cambie su estado, recibirás el aviso aquí.
          </p>
        </div>
      ) : (
        <div className="space-y-2.5">
          {notifications.map((n) => {
            const hasCaseLink = Boolean(
              n.relatedId && cases.some((c) => c.id === n.relatedId || c.roomId === n.relatedId)
            );
            return (
              <div
                key={n.id}
                onClick={hasCaseLink ? () => onOpenCaseByRoomOrId(n.relatedId) : undefined}
                className={`rounded-2xl border p-4 transition-colors space-y-1 ${
                  n.read
                    ? 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/40'
                    : 'border-teal-300 dark:border-teal-800 bg-teal-50/50 dark:bg-teal-950/25'
                } ${hasCaseLink ? 'cursor-pointer hover:border-teal-500' : ''}`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`text-[10px] font-bold uppercase tracking-wider ${
                        n.read
                          ? 'text-slate-500 dark:text-slate-400'
                          : 'text-teal-700 dark:text-teal-400'
                      }`}
                    >
                      {n.read ? 'Leída' : 'Nueva'}
                    </span>
                    <span className="text-slate-300 dark:text-slate-700">·</span>
                    <p className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                      {n.title}
                    </p>
                  </div>
                  <span className="font-mono-num text-[11px] text-slate-400 shrink-0">
                    {formatRelativeTime(n.createdAt)}
                  </span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {n.message}
                </p>
                {hasCaseLink && (
                  <p className="text-[11px] font-bold text-teal-700 dark:text-teal-400 pt-0.5">
                    Ir al radicado →
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
