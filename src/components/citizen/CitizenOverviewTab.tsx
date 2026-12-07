import React from 'react';
import {
  ArrowUpRight,
  BarChart3,
  Bell,
  CalendarDays,
  CheckCircle2,
  Clock,
  Inbox,
  MessageSquarePlus,
  ShieldCheck,
} from 'lucide-react';
import { formatRelativeTime } from '../../lib/formatters';
import type { CitizenAccount, CitizenCase, CitizenNotification, PublicSection } from '../../types/cmj';
import { CITIZEN_CASE_STATUS_META } from './citizenMediaHook';

export function CitizenOverviewTab({
  citizen,
  cases,
  notifications,
  onOpenCase,
  onNewMessage,
  onOpenNotifications,
  onJumpToPublicSection,
}: {
  citizen: CitizenAccount;
  cases: CitizenCase[];
  notifications: CitizenNotification[];
  onOpenCase: (caseId: string) => void;
  onNewMessage: () => void;
  onOpenNotifications: () => void;
  onJumpToPublicSection?: (sec: PublicSection) => void;
}) {
  const activeCases = cases.filter((c) => c.status === 'recibido' || c.status === 'en_tramite');
  const respondedCases = cases.filter((c) => c.status === 'respondido' || c.status === 'cerrado');
  const unreadReplies = cases.reduce((acc, c) => acc + (c.unreadForCitizen || 0), 0);
  const unreadNotifs = notifications.filter((n) => !n.read).length;
  const latestCase = cases[0] || null;

  return (
    <div className="flex-1 overflow-y-auto p-5 sm:p-7 space-y-6">
      {/* Bienvenida e incidencia */}
      <div className="rounded-3xl border border-teal-200/80 dark:border-teal-900/60 bg-gradient-to-br from-teal-50/80 via-white to-emerald-50/40 dark:from-teal-950/30 dark:via-slate-900 dark:to-emerald-950/20 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <p className="text-[11px] font-bold uppercase tracking-wider text-teal-700 dark:text-teal-400">
            Resumen Ciudadano · CMJ Flandes
          </p>
          <h4 className="text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white text-balance">
            Hola, {citizen.fullName.split(' ')[0]}
          </h4>
          <p className="text-xs text-slate-600 dark:text-slate-300 max-w-xl leading-relaxed">
            Desde este espacio privado puedes radicar propuestas juveniles, consultar respuestas oficiales de tus consejeros y hacer seguimiento en tiempo real a cada radicado.
          </p>
        </div>
        <button
          type="button"
          onClick={onNewMessage}
          className="min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 hover:bg-teal-800 px-4 py-2.5 text-xs font-bold text-white cursor-pointer shrink-0 whitespace-nowrap shadow-xs"
        >
          <MessageSquarePlus className="h-4 w-4" />
          Nuevo mensaje al CMJ
        </button>
      </div>

      {/* Indicadores */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-950/60 p-4 shadow-2xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Radicados totales
            </span>
            <span className="h-8 w-8 rounded-xl bg-teal-50 dark:bg-teal-950/60 text-teal-600 dark:text-teal-400 flex items-center justify-center shrink-0">
              <Inbox className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2 font-mono-num text-2xl font-extrabold text-slate-900 dark:text-white">
            {cases.length}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-950/60 p-4 shadow-2xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              En trámite
            </span>
            <span className="h-8 w-8 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0">
              <Clock className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2 font-mono-num text-2xl font-extrabold text-slate-900 dark:text-white">
            {activeCases.length}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-950/60 p-4 shadow-2xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Respondidos / cerrados
            </span>
            <span className="h-8 w-8 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
              <CheckCircle2 className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2 font-mono-num text-2xl font-extrabold text-slate-900 dark:text-white">
            {respondedCases.length}
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenNotifications}
          className="text-left rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-950/60 p-4 hover:border-sky-400 dark:hover:border-sky-600 transition-colors cursor-pointer shadow-2xs"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Sin leer
            </span>
            <span className="h-8 w-8 rounded-xl bg-sky-50 dark:bg-sky-950/60 text-sky-600 dark:text-sky-400 flex items-center justify-center shrink-0">
              <Bell className="h-4 w-4" />
            </span>
          </div>
          <p className="mt-2 font-mono-num text-2xl font-extrabold text-slate-900 dark:text-white">
            {unreadReplies + unreadNotifs}
          </p>
        </button>
      </div>

      {/* Último caso y alertas */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/50 p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h5 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Último caso radicado
            </h5>
            {latestCase && (
              <span
                className={`text-[11px] font-bold uppercase tracking-wider ${
                  CITIZEN_CASE_STATUS_META[latestCase.status].textCls
                }`}
              >
                {CITIZEN_CASE_STATUS_META[latestCase.status].label}
              </span>
            )}
          </div>

          {!latestCase ? (
            <div className="py-6 text-center space-y-2">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Aún no has enviado mensajes o propuestas desde esta cuenta.
              </p>
              <button
                type="button"
                onClick={onNewMessage}
                className="inline-flex items-center gap-1.5 rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-bold text-white cursor-pointer"
              >
                Enviar primer mensaje
              </button>
            </div>
          ) : (
            <div className="space-y-3">
              <div>
                <p className="font-mono-num text-xs font-bold text-teal-700 dark:text-teal-400">
                  {latestCase.radicado} · {latestCase.category}
                </p>
                <p className="mt-0.5 text-sm font-extrabold text-slate-900 dark:text-white">
                  {latestCase.subject}
                </p>
                <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                  {latestCase.message}
                </p>
              </div>
              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-slate-500 dark:text-slate-400">
                  Atiende: <strong className="text-slate-800 dark:text-slate-200">{latestCase.assignedName}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => onOpenCase(latestCase.id)}
                  className="inline-flex items-center gap-1 font-bold text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                >
                  Abrir conversación
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="lg:col-span-5 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/50 p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h5 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Notificaciones recientes
            </h5>
            <button
              type="button"
              onClick={onOpenNotifications}
              className="text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
            >
              Ver todas
            </button>
          </div>
          {notifications.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
              Cuando un consejero responda o actualice un caso, verás los avisos aquí.
            </div>
          ) : (
            <div className="space-y-2">
              {notifications.slice(0, 3).map((n) => (
                <div
                  key={n.id}
                  className="rounded-2xl border border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900/60 p-3 space-y-0.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {n.title}
                    </p>
                    <span className="font-mono-num text-[10px] text-slate-400 shrink-0">
                      {formatRelativeTime(n.createdAt)}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2">
                    {n.message}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Accesos rápidos de transparencia y participación */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3.5">
        {onJumpToPublicSection && (
          <>
            <button
              type="button"
              onClick={() => onJumpToPublicSection('transparencia')}
              className="text-left rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/50 dark:bg-emerald-950/20 hover:border-emerald-500 p-4 transition-colors cursor-pointer space-y-1.5"
            >
              <div className="flex items-center justify-between text-emerald-700 dark:text-emerald-400">
                <BarChart3 className="h-4 w-4" />
                <ArrowUpRight className="h-3.5 w-3.5" />
              </div>
              <p className="text-xs font-extrabold text-slate-900 dark:text-white">
                Resultados de Votaciones Públicas
              </p>
              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                Consulta mociones oficiales, mayorías aprobadas y actas de transparencia.
              </p>
            </button>

            <button
              type="button"
              onClick={() => onJumpToPublicSection('convocatorias')}
              className="text-left rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/50 hover:border-teal-500 p-4 transition-colors cursor-pointer space-y-1.5"
            >
              <div className="flex items-center justify-between text-teal-700 dark:text-teal-400">
                <CalendarDays className="h-4 w-4" />
                <ArrowUpRight className="h-3.5 w-3.5" />
              </div>
              <p className="text-xs font-extrabold text-slate-900 dark:text-white">
                Agenda y Convocatorias
              </p>
              <p className="text-[11px] text-slate-600 dark:text-slate-300">
                Participa en encuestas abiertas y próximas jornadas juveniles de Flandes.
              </p>
            </button>
          </>
        )}

        <button
          type="button"
          onClick={onNewMessage}
          className="text-left rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/50 hover:border-teal-500 p-4 transition-colors cursor-pointer space-y-1.5"
        >
          <div className="flex items-center justify-between text-teal-700 dark:text-teal-400">
            <MessageSquarePlus className="h-4 w-4" />
            <ArrowUpRight className="h-3.5 w-3.5" />
          </div>
          <p className="text-xs font-extrabold text-slate-900 dark:text-white">
            Canal PQRS y Propuestas
          </p>
          <p className="text-[11px] text-slate-600 dark:text-slate-300">
            Envía una petición, queja, sugerencia o iniciativa juvenil con radicado oficial.
          </p>
        </button>
      </div>

      {/* Nota legal de privacidad */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 px-4 py-3 flex items-start gap-2.5 text-[11px] text-slate-600 dark:text-slate-300">
        <ShieldCheck className="h-4 w-4 text-teal-700 dark:text-teal-400 shrink-0 mt-0.5" />
        <span>
          Tus datos y conversaciones son privados conforme a la <strong>Ley 1581 de 2012</strong>. Solo tú, la Mesa Directiva y el consejero asignado pueden consultar tus radicados.
        </span>
      </div>
    </div>
  );
}
