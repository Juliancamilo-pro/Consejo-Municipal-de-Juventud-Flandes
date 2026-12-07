import React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { ShieldCheck, Sparkles, UserCheck, Users, X } from 'lucide-react';
import { BrandLogo } from '../BrandLogo';

export type AuthAudience = 'consejero' | 'ciudadano';

export function AuthSplitShell({
  open,
  audience,
  onSwitchAudience,
  allowAudienceSwitch = true,
  title,
  subtitle,
  onClose,
  children,
}: {
  open: boolean;
  audience: AuthAudience;
  onSwitchAudience?: (next: AuthAudience) => void;
  allowAudienceSwitch?: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const reduceMotion = useReducedMotion();
  if (!open) return null;

  return (
    <motion.div
      initial={reduceMotion ? false : { opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={reduceMotion ? undefined : { opacity: 0 }}
      className="fixed inset-0 z-50 flex items-stretch sm:items-center justify-center bg-slate-950/75 backdrop-blur-md p-0 sm:p-4 overflow-y-auto"
      onClick={onClose}
    >
      <motion.div
        initial={reduceMotion ? false : { opacity: 0, scale: 0.97, y: 14 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={reduceMotion ? undefined : { opacity: 0, scale: 0.97, y: 10 }}
        transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="w-full sm:max-w-4xl h-[100dvh] sm:h-auto sm:max-h-[92dvh] overflow-hidden rounded-none sm:rounded-3xl border-0 sm:border border-slate-200/80 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl grid grid-cols-1 lg:grid-cols-12 my-0 sm:my-auto"
      >
        {/* Panel lateral visual (escritorio) + selector compacto superior en móvil */}
        <aside className="relative lg:col-span-5 overflow-hidden bg-gradient-to-br from-emerald-950 via-teal-900 to-slate-950 text-white p-5 sm:p-7 flex flex-col justify-between gap-5 shrink-0">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-20 -right-16 h-56 w-56 rounded-full bg-emerald-400/20 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-24 -left-16 h-60 w-60 rounded-full bg-sky-400/20 blur-3xl"
          />

          <div className="relative z-10 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <BrandLogo variant="portal" size="md" className="ring-white/25 shadow-md" />
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                    CMJ Flandes · Tolima
                  </p>
                  <p className="text-sm font-extrabold text-white truncate">
                    Consejo Municipal de Juventudes
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Cerrar ventana de acceso"
                className="lg:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-white/10 text-white hover:bg-white/20 cursor-pointer shrink-0"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="hidden lg:block space-y-2 pt-2">
              <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-300">
                <Sparkles className="h-3.5 w-3.5" />
                Puerta de Oro del Tolima · Participación Juvenil
              </p>
              <h3 className="text-2xl font-extrabold leading-tight text-white">
                {audience === 'consejero'
                  ? 'Gestión legislativa, actas y votaciones en tiempo real.'
                  : 'Tu voz cuenta en las decisiones de la juventud flandense.'}
              </h3>
              <p className="text-xs text-emerald-100/85 leading-relaxed">
                {audience === 'consejero'
                  ? 'Ingresa al espacio de trabajo interno para registrar asistencia, firmar actas, votar y coordinar comisiones.'
                  : 'Radica PQRS, propón ideas para tu barrio o colegio y sigue de cerca la gestión del Consejo.'}
              </p>
            </div>

            {allowAudienceSwitch && onSwitchAudience && (
              <div className="space-y-2 pt-1">
                <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-200/80">
                  Elige tu perfil de acceso
                </p>
                <div className="grid grid-cols-2 lg:grid-cols-1 gap-2.5">
                  <button
                    type="button"
                    onClick={() => onSwitchAudience('consejero')}
                    className={`group rounded-2xl border p-3 text-left transition-all cursor-pointer flex items-center gap-3 ${
                      audience === 'consejero'
                        ? 'border-emerald-300/80 bg-white/15 shadow-lg ring-2 ring-emerald-400/30'
                        : 'border-white/15 bg-white/5 hover:bg-white/10'
                    }`}
                  >
                    <span
                      className={`h-9 w-9 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                        audience === 'consejero'
                          ? 'bg-emerald-400 text-emerald-950'
                          : 'bg-white/10 text-emerald-200'
                      }`}
                    >
                      <UserCheck className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-white truncate">Soy Consejero/a</p>
                      <p className="hidden sm:block text-[11px] text-emerald-100/75 truncate">
                        Sesiones, actas y votaciones
                      </p>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => onSwitchAudience('ciudadano')}
                    className={`group rounded-2xl border p-3 text-left transition-all cursor-pointer flex items-center gap-3 ${
                      audience === 'ciudadano'
                        ? 'border-sky-300/80 bg-white/15 shadow-lg ring-2 ring-sky-400/30'
                        : 'border-white/15 bg-white/5 hover:bg-white/10'
                    }`}
                  >
                    <span
                      className={`h-9 w-9 rounded-xl flex items-center justify-center shrink-0 transition-colors ${
                        audience === 'ciudadano'
                          ? 'bg-sky-400 text-slate-950'
                          : 'bg-white/10 text-sky-200'
                      }`}
                    >
                      <Users className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-xs font-extrabold text-white truncate">Soy Ciudadano/a</p>
                      <p className="hidden sm:block text-[11px] text-emerald-100/75 truncate">
                        Canal directo, ideas y buzón
                      </p>
                    </div>
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="relative z-10 hidden lg:flex items-center gap-2 rounded-2xl border border-white/15 bg-black/20 px-3.5 py-2.5 text-[11px] text-emerald-100/85">
            <ShieldCheck className="h-4 w-4 text-emerald-300 shrink-0" />
            <span>Protección de datos Ley 1581 de 2012 · Conexión cifrada</span>
          </div>
        </aside>

        {/* Panel derecho con formularios e interacciones */}
        <div className="lg:col-span-7 flex flex-col min-h-0 overflow-y-auto p-5 sm:p-7 pb-safe-bottom">
          <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                {audience === 'consejero' ? 'Portal Interno · Consejeros CMJ' : 'Canal Ciudadano · Flandes'}
              </p>
              <h2 className="mt-0.5 text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white tracking-tight">
                {title}
              </h2>
              {subtitle && (
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{subtitle}</p>
              )}
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar ventana"
              className="hidden lg:flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-700 dark:hover:text-white cursor-pointer shrink-0 transition-colors"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="pt-5 flex-1">{children}</div>
        </div>
      </motion.div>
    </motion.div>
  );
}
export default AuthSplitShell;
