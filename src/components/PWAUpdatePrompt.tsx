import React, { useEffect, useRef } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { CheckCircle2, RefreshCw, Sparkles, X } from 'lucide-react';
import { useAppUpdate } from '../lib/updateManager';

/**
 * Indicador discreto en el header cuando hay una actualización pendiente
 * pero el usuario está escribiendo en el chat, editando un acta, grabando audio
 * o diligenciando un formulario.
 */
export function HeaderUpdateIndicator() {
  const { shouldShowHeaderIndicator, targetUpdateVersion, revealUpdateChipFromHeader } =
    useAppUpdate();

  if (!shouldShowHeaderIndicator) return null;

  return (
    <button
      type="button"
      onClick={revealUpdateChipFromHeader}
      title={`Nueva versión disponible (v${targetUpdateVersion}) · Clic para ver opciones`}
      aria-label={`Nueva versión disponible v${targetUpdateVersion}`}
      className="relative min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-[var(--cmj-accent)] hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer shrink-0 no-print"
    >
      <RefreshCw className="h-4 w-4" />
      <span
        aria-hidden="true"
        className="absolute top-1.5 right-1.5 h-2 w-2 rounded-full bg-amber-500 ring-2 ring-white dark:ring-slate-950"
      />
    </button>
  );
}

/**
 * Chip discreto, no bloqueante y cerrable para nuevas versiones + Modal de Novedades (una vez por versión).
 */
export function PWAUpdatePrompt() {
  const reduceMotion = useReducedMotion();
  const {
    version,
    status,
    urgency,
    shouldShowUpdateChip,
    serverVersionInfo,
    changelog,
    changelogOpen,
    applyUpdate,
    snoozeUpdate,
    dismissUpdateForVersion,
    dismissChangelog,
  } = useAppUpdate();

  const updateButtonRef = useRef<HTMLButtonElement | null>(null);
  const isUpdating = status === 'applying' || status === 'reloading';

  useEffect(() => {
    if (!changelogOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') dismissChangelog();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [changelogOpen, dismissChangelog]);

  const versionSuffix =
    serverVersionInfo?.version && serverVersionInfo.version !== version
      ? ` · v${serverVersionInfo.version}`
      : '';

  return (
    <>
      {/* Chip discreto de actualización */}
      <AnimatePresence>
        {shouldShowUpdateChip && (
          <motion.div
            role="status"
            aria-live="polite"
            initial={reduceMotion ? false : { opacity: 0, y: 10, scale: 0.97 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduceMotion ? undefined : { opacity: 0, y: 8, scale: 0.97 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            className={`fixed bottom-20 lg:bottom-5 right-3 sm:right-5 z-[90] max-w-[calc(100vw-1.5rem)] flex items-center gap-2 rounded-2xl border px-3 py-2 shadow-lg backdrop-blur-md no-print ${
              urgency === 'critical'
                ? 'border-amber-400/70 dark:border-amber-700 bg-white/95 dark:bg-slate-900/95 text-[var(--cmj-text)]'
                : 'border-[var(--cmj-border)] bg-[var(--cmj-surface)]/95 text-[var(--cmj-text)]'
            }`}
          >
            <span
              className="h-2 w-2 rounded-full bg-[var(--cmj-accent)] shrink-0"
              aria-hidden="true"
            />
            <span className="text-xs font-semibold truncate">
              Nueva versión disponible
              {versionSuffix && (
                <span className="hidden sm:inline font-mono-num text-[11px] text-[var(--cmj-text-muted)]">
                  {versionSuffix}
                </span>
              )}
            </span>

            <span className="text-[var(--cmj-border)] select-none" aria-hidden="true">
              ·
            </span>

            <button
              ref={updateButtonRef}
              type="button"
              onClick={() => void applyUpdate()}
              disabled={isUpdating}
              className="inline-flex items-center gap-1 rounded-lg bg-[var(--cmj-accent)] hover:bg-[var(--cmj-accent-strong)] px-2.5 py-1 text-[11px] font-bold text-[var(--cmj-accent-contrast)] transition-colors cursor-pointer disabled:opacity-60 whitespace-nowrap shrink-0"
            >
              <RefreshCw className={`h-3 w-3 ${isUpdating ? 'animate-spin' : ''}`} />
              {isUpdating ? 'Actualizando...' : 'Actualizar'}
            </button>

            <button
              type="button"
              onClick={() => snoozeUpdate('6h')}
              disabled={isUpdating}
              title="Posponer aviso por 6 horas"
              className="rounded-lg px-2 py-1 text-[11px] font-semibold text-[var(--cmj-text-muted)] hover:bg-[var(--cmj-surface-muted)] hover:text-[var(--cmj-text)] transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              Después
            </button>

            <button
              type="button"
              onClick={dismissUpdateForVersion}
              disabled={isUpdating}
              aria-label="Cerrar aviso de esta versión"
              title="Ocultar aviso para esta versión"
              className="h-7 w-7 flex items-center justify-center rounded-lg text-[var(--cmj-text-muted)] hover:bg-[var(--cmj-surface-muted)] hover:text-[var(--cmj-text)] transition-colors cursor-pointer disabled:opacity-50 shrink-0"
            >
              <X className="h-3.5 w-3.5" />
            </button>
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
              className="w-full max-w-2xl max-h-[86dvh] flex flex-col rounded-3xl border border-[var(--cmj-border)] bg-[var(--cmj-surface)] shadow-2xl overflow-hidden"
            >
              <div className="h-1 w-full cmj-tricolor-hairline shrink-0" />
              <div className="px-6 py-4 border-b border-[var(--cmj-border)] flex items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--cmj-accent)] inline-flex items-center gap-1.5">
                    <Sparkles className="h-3.5 w-3.5" />
                    Portal CMJ Flandes · v{version} ({changelog.length} versiones registradas)
                  </p>
                  <h2
                    id="changelog-modal-title"
                    className="text-lg font-extrabold text-[var(--cmj-text)]"
                  >
                    Historial de novedades y actualizaciones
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
