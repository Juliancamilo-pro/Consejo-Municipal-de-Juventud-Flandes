import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Clock,
  RefreshCw,
  ShieldAlert,
  Sparkles,
  X,
} from 'lucide-react';
import { useAppUpdate, type SnoozePreset } from '../lib/updateManager';

export function PWAUpdatePrompt() {
  const reduceMotion = useReducedMotion();
  const {
    version,
    status,
    urgency,
    updateAvailable,
    progressPct,
    serverVersionInfo,
    changelog,
    changelogOpen,
    hasUnsavedWork,
    snoozedUntil,
    snoozedOnClose,
    applyUpdate,
    snoozeUpdate,
    openChangelog,
    dismissChangelog,
  } = useAppUpdate();

  const [snoozeMenuOpen, setSnoozeMenuOpen] = useState(false);
  const [criticalCountdown, setCriticalCountdown] = useState<number>(20);
  const updateButtonRef = useRef<HTMLButtonElement | null>(null);
  const snoozeRef = useRef<HTMLDivElement | null>(null);

  const isSnoozed = snoozedOnClose || snoozedUntil > Date.now();
  const isUpdating = status === 'applying' || status === 'reloading';
  const showPrompt = updateAvailable && (urgency === 'critical' || !isSnoozed);

  useEffect(() => {
    if (!snoozeMenuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (snoozeRef.current && !snoozeRef.current.contains(e.target as Node)) {
        setSnoozeMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [snoozeMenuOpen]);

  // Cuenta regresiva para actualizaciones críticas (Nivel 3)
  useEffect(() => {
    if (!showPrompt || urgency !== 'critical' || isUpdating) {
      setCriticalCountdown(20);
      return;
    }
    const timer = window.setInterval(() => {
      setCriticalCountdown((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          void applyUpdate();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [showPrompt, urgency, isUpdating, applyUpdate]);

  useEffect(() => {
    if (showPrompt) {
      const t = window.setTimeout(() => updateButtonRef.current?.focus(), 40);
      return () => window.clearTimeout(t);
    }
  }, [showPrompt]);

  const handleSnoozeChoice = (preset: SnoozePreset) => {
    setSnoozeMenuOpen(false);
    snoozeUpdate(preset);
  };

  const nextVersionLabel = serverVersionInfo?.version
    ? `v${serverVersionInfo.version}`
    : 'Nueva versión';

  return (
    <>
      {/* Nivel 2: Banner persistente discreto para actualizaciones recomendadas */}
      <AnimatePresence>
        {showPrompt && urgency === 'recommended' && (
          <motion.div
            role="status"
            aria-live="polite"
            initial={reduceMotion ? false : { opacity: 0, y: -16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reduceMotion ? undefined : { opacity: 0, y: -16 }}
            className="fixed top-0 inset-x-0 z-[92] border-b border-[var(--cmj-border)] bg-[var(--cmj-banner-bg)] text-[var(--cmj-banner-text)] shadow-lg no-print"
          >
            <div className="mx-auto max-w-7xl px-3 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 min-w-0">
                <Sparkles className="h-4 w-4 shrink-0" />
                <span className="font-bold truncate">
                  Actualización recomendada ({nextVersionLabel}) lista para instalar.
                </span>
                {hasUnsavedWork && (
                  <span className="hidden md:inline-flex items-center gap-1 rounded-md bg-amber-400/20 px-2 py-0.5 text-[11px] font-semibold">
                    <AlertTriangle className="h-3 w-3" /> Borradores respaldados automáticamente
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={openChangelog}
                  className="rounded-lg px-2.5 py-1.5 text-[11px] font-semibold bg-white/15 hover:bg-white/25 cursor-pointer"
                >
                  Novedades
                </button>
                <button
                  type="button"
                  onClick={() => handleSnoozeChoice('1h')}
                  disabled={isUpdating}
                  className="rounded-lg px-2.5 py-1.5 text-[11px] font-semibold bg-white/10 hover:bg-white/20 cursor-pointer disabled:opacity-50"
                >
                  Más tarde (1h)
                </button>
                <button
                  ref={updateButtonRef}
                  type="button"
                  onClick={() => void applyUpdate()}
                  disabled={isUpdating}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-white text-slate-900 px-3 py-1.5 text-[11px] font-bold hover:bg-slate-100 cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isUpdating ? 'animate-spin' : ''}`} />
                  {isUpdating
                    ? 'Actualizando...'
                    : hasUnsavedWork
                    ? 'Guardar borrador y actualizar'
                    : 'Actualizar ahora'}
                </button>
              </div>
            </div>
            {isUpdating && (
              <div className="h-0.5 w-full bg-white/20 overflow-hidden">
                <div
                  className="h-full bg-white transition-all duration-300"
                  style={{ width: `${Math.max(20, progressPct)}%` }}
                />
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Nivel 1: Tarjeta amigable para actualización normal */}
      <AnimatePresence>
        {showPrompt && urgency === 'normal' && (
          <motion.div
            role="dialog"
            aria-modal="false"
            aria-labelledby="pwa-update-title"
            aria-describedby="pwa-update-desc"
            initial={reduceMotion ? false : { opacity: 0, y: 16, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduceMotion ? undefined : { opacity: 0, y: 12 }}
            transition={{ duration: 0.18, ease: 'easeOut' }}
            className="fixed bottom-20 lg:bottom-6 right-3 left-3 sm:left-auto sm:right-6 sm:w-full sm:max-w-sm z-[95] rounded-2xl border border-[var(--cmj-border)] bg-[var(--cmj-surface)] p-4 shadow-2xl space-y-3 no-print pb-safe-bottom"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-start gap-2.5 min-w-0">
                <div
                  className="h-9 w-9 rounded-xl flex items-center justify-center shrink-0"
                  style={{
                    backgroundColor: 'color-mix(in srgb, var(--cmj-accent) 14%, transparent)',
                    color: 'var(--cmj-accent)',
                  }}
                >
                  <Sparkles className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2
                      id="pwa-update-title"
                      className="text-sm font-extrabold text-[var(--cmj-text)]"
                    >
                      Nueva versión disponible
                    </h2>
                    <span className="font-mono-num text-[10px] font-bold px-1.5 py-0.5 rounded bg-[var(--cmj-surface-muted)] text-[var(--cmj-text-muted)]">
                      {nextVersionLabel}
                    </span>
                  </div>
                  <p
                    id="pwa-update-desc"
                    className="text-xs text-[var(--cmj-text-muted)] mt-0.5 leading-relaxed"
                  >
                    Mejoras y novedades listas para el Portal CMJ Flandes.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleSnoozeChoice('5m')}
                disabled={isUpdating}
                aria-label="Posponer aviso de actualización"
                className="min-h-[36px] min-w-[36px] -mt-1 -mr-1 flex items-center justify-center rounded-xl text-[var(--cmj-text-muted)] hover:bg-[var(--cmj-surface-muted)] cursor-pointer shrink-0 disabled:opacity-50"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {hasUnsavedWork && (
              <div className="rounded-xl border border-amber-200 dark:border-amber-900/70 bg-amber-50 dark:bg-amber-950/40 px-3 py-2 flex items-start gap-2 text-[11px] font-medium text-amber-900 dark:text-amber-200">
                <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <span>
                  Tienes formularios abiertos. Al actualizar, se intentará conservar tus borradores locales automáticamente.
                </span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div ref={snoozeRef} className="relative">
                <button
                  type="button"
                  onClick={() => setSnoozeMenuOpen((v) => !v)}
                  disabled={isUpdating}
                  className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-[var(--cmj-border)] px-3 py-1.5 text-xs font-semibold text-[var(--cmj-text)] hover:bg-[var(--cmj-surface-muted)] cursor-pointer disabled:opacity-50"
                >
                  <Clock className="h-3.5 w-3.5" />
                  Más tarde
                  <ChevronDown className="h-3 w-3" />
                </button>
                {snoozeMenuOpen && (
                  <div className="absolute bottom-full left-0 mb-1.5 w-48 rounded-xl border border-[var(--cmj-border)] bg-[var(--cmj-surface)] shadow-xl p-1 text-xs z-20">
                    <button
                      type="button"
                      onClick={() => handleSnoozeChoice('5m')}
                      className="w-full text-left rounded-lg px-2.5 py-2 hover:bg-[var(--cmj-surface-muted)] cursor-pointer"
                    >
                      En 5 minutos
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSnoozeChoice('1h')}
                      className="w-full text-left rounded-lg px-2.5 py-2 hover:bg-[var(--cmj-surface-muted)] cursor-pointer"
                    >
                      En 1 hora
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSnoozeChoice('tomorrow')}
                      className="w-full text-left rounded-lg px-2.5 py-2 hover:bg-[var(--cmj-surface-muted)] cursor-pointer"
                    >
                      Hasta mañana (8:00 a. m.)
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSnoozeChoice('on_close')}
                      className="w-full text-left rounded-lg px-2.5 py-2 hover:bg-[var(--cmj-surface-muted)] cursor-pointer"
                    >
                      Al cerrar esta pestaña
                    </button>
                  </div>
                )}
              </div>

              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={openChangelog}
                  className="min-h-[38px] rounded-xl px-2.5 py-1.5 text-xs font-semibold text-[var(--cmj-accent)] hover:underline cursor-pointer"
                >
                  Novedades
                </button>
                <button
                  ref={updateButtonRef}
                  type="button"
                  onClick={() => void applyUpdate()}
                  disabled={isUpdating}
                  className="min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--cmj-accent)] hover:bg-[var(--cmj-accent-strong)] px-3.5 py-1.5 text-xs font-semibold text-[var(--cmj-accent-contrast)] cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${isUpdating ? 'animate-spin' : ''}`} />
                  {isUpdating ? 'Actualizando...' : 'Actualizar'}
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Nivel 3: Modal obligatorio con cuenta regresiva para actualizaciones críticas */}
      <AnimatePresence>
        {showPrompt && urgency === 'critical' && (
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="critical-update-title"
            initial={reduceMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={reduceMotion ? undefined : { opacity: 0 }}
            className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/80 backdrop-blur-sm p-4 no-print"
          >
            <div className="w-full max-w-md rounded-3xl border border-rose-300 dark:border-rose-900 bg-[var(--cmj-surface)] p-6 shadow-2xl space-y-4">
              <div className="flex items-start gap-3">
                <div className="h-11 w-11 rounded-2xl bg-rose-100 dark:bg-rose-950/60 text-rose-700 dark:text-rose-400 flex items-center justify-center shrink-0">
                  <ShieldAlert className="h-5 w-5" />
                </div>
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-rose-600 dark:text-rose-400">
                    Actualización prioritaria de seguridad · {nextVersionLabel}
                  </p>
                  <h2
                    id="critical-update-title"
                    className="text-lg font-extrabold text-[var(--cmj-text)] mt-0.5"
                  >
                    Es necesario actualizar el portal
                  </h2>
                </div>
              </div>

              <p className="text-xs text-[var(--cmj-text-muted)] leading-relaxed">
                {serverVersionInfo?.criticalMessage ||
                  'Esta versión incluye correcciones críticas de seguridad o compatibilidad. Resguardamos tus borradores locales antes de recargar.'}
              </p>

              <div className="rounded-xl bg-[var(--cmj-surface-muted)] px-3.5 py-2.5 flex items-center justify-between text-xs">
                <span className="font-semibold text-[var(--cmj-text)]">
                  Aplicación automática en:
                </span>
                <span className="font-mono-num text-sm font-extrabold text-[var(--cmj-accent)]">
                  {isUpdating ? 'Aplicando...' : `${criticalCountdown} s`}
                </span>
              </div>

              <button
                ref={updateButtonRef}
                type="button"
                onClick={() => void applyUpdate()}
                disabled={isUpdating}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--cmj-accent)] hover:bg-[var(--cmj-accent-strong)] px-4 py-2.5 text-sm font-bold text-[var(--cmj-accent-contrast)] cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`h-4 w-4 ${isUpdating ? 'animate-spin' : ''}`} />
                {isUpdating ? 'Guardando borradores y actualizando...' : 'Guardar borradores y actualizar ahora'}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Modal de Novedades de la Versión (Changelog) */}
      <AnimatePresence>
        {changelogOpen && (
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="changelog-modal-title"
            initial={reduceMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={reduceMotion ? undefined : { opacity: 0 }}
            onClick={dismissChangelog}
            className="fixed inset-0 z-[98] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4 no-print"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-lg max-h-[86dvh] flex flex-col rounded-3xl border border-[var(--cmj-border)] bg-[var(--cmj-surface)] shadow-2xl overflow-hidden"
            >
              <div className="h-1 w-full cmj-tricolor-hairline shrink-0" />
              <div className="px-6 py-4 border-b border-[var(--cmj-border)] flex items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--cmj-accent)]">
                    Portal CMJ Flandes · v{version}
                  </p>
                  <h2
                    id="changelog-modal-title"
                    className="text-lg font-extrabold text-[var(--cmj-text)]"
                  >
                    Novedades y mejoras recientes
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={dismissChangelog}
                  aria-label="Cerrar novedades"
                  className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-[var(--cmj-text-muted)] hover:bg-[var(--cmj-surface-muted)] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto p-6 space-y-5">
                {changelog.map((rel, idx) => (
                  <div
                    key={rel.version}
                    className={`rounded-2xl border p-4 space-y-2.5 ${
                      idx === 0
                        ? 'border-[var(--cmj-accent)]/40 bg-[var(--cmj-surface-muted)]'
                        : 'border-[var(--cmj-border)]'
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono-num text-xs font-extrabold text-[var(--cmj-accent)]">
                        Versión {rel.version}
                      </span>
                      <span className="font-mono-num text-[11px] text-[var(--cmj-text-muted)]">
                        {rel.date}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-[var(--cmj-text)]">{rel.title}</h3>
                    <ul className="space-y-1.5 text-xs text-[var(--cmj-text-muted)]">
                      {rel.highlights.map((item, i) => (
                        <li key={i} className="flex items-start gap-2 leading-relaxed">
                          <CheckCircle2 className="h-3.5 w-3.5 text-[var(--cmj-accent)] shrink-0 mt-0.5" />
                          <span>{item}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>

              <div className="px-6 py-3.5 border-t border-[var(--cmj-border)] flex justify-end">
                <button
                  type="button"
                  onClick={dismissChangelog}
                  className="min-h-[40px] rounded-xl bg-[var(--cmj-accent)] hover:bg-[var(--cmj-accent-strong)] px-5 py-2 text-xs font-bold text-[var(--cmj-accent-contrast)] cursor-pointer"
                >
                  Entendido
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
