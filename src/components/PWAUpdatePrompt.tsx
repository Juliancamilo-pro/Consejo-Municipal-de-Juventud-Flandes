import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  CheckCircle2,
  ChevronDown,
  History,
  RefreshCw,
  Sparkles,
  TrendingUp,
  Wrench,
  X,
} from 'lucide-react';
import { soundSystem } from '../lib/soundSystem';
import { useAppUpdate } from '../lib/updateManager';
import type { ChangelogChangeType, ChangelogRelease } from '../types/cmj';

const CHANGE_BADGE_CONFIG: Record<
  ChangelogChangeType,
  { label: string; cls: string; icon: React.ReactNode }
> = {
  nuevo: {
    label: 'Nuevo',
    cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
    icon: <Sparkles className="h-3 w-3 shrink-0" />,
  },
  mejorado: {
    label: 'Mejorado',
    cls: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30',
    icon: <TrendingUp className="h-3 w-3 shrink-0" />,
  },
  corregido: {
    label: 'Corregido',
    cls: 'bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/30',
    icon: <Wrench className="h-3 w-3 shrink-0" />,
  },
};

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
 * Chip discreto, no bloqueante y cerrable para nuevas versiones + Modal Timeline de Novedades.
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
  const visibleReleases: ChangelogRelease[] = changelog.slice(0, 3);

  const [expandedVersions, setExpandedVersions] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!changelogOpen) return;
    soundSystem.play('modalOpen');
    const latestVer = changelog[0]?.version;
    if (latestVer) {
      setExpandedVersions({ [latestVer]: true });
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') dismissChangelog();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [changelogOpen, changelog, dismissChangelog]);

  const toggleVersion = (ver: string) => {
    soundSystem.play('click');
    setExpandedVersions((prev) => ({ ...prev, [ver]: !prev[ver] }));
  };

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

      {/* Modal Timeline de Novedades (3 versiones principales) */}
      <AnimatePresence>
        {changelogOpen && (
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-labelledby="changelog-modal-title"
            initial={reduceMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={reduceMotion ? undefined : { opacity: 0 }}
            onClick={() => {
              soundSystem.play('modalClose');
              dismissChangelog();
            }}
            className="fixed inset-0 z-[98] flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-3 sm:p-4 no-print"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-2xl max-h-[88dvh] flex flex-col rounded-3xl border border-[var(--cmj-border)] bg-[var(--cmj-surface)] shadow-2xl overflow-hidden"
            >
              <div className="h-1 w-full cmj-tricolor-hairline shrink-0" />
              <div className="px-5 sm:px-6 py-4 border-b border-[var(--cmj-border)] flex items-center justify-between gap-3">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--cmj-accent)] inline-flex items-center gap-1.5">
                    <History className="h-3.5 w-3.5" />
                    Portal CMJ Flandes · Versión {version} ({visibleReleases.length} hitos principales)
                  </p>
                  <h2
                    id="changelog-modal-title"
                    className="text-lg font-extrabold text-[var(--cmj-text)]"
                  >
                    Línea de tiempo de versiones
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    soundSystem.play('modalClose');
                    dismissChangelog();
                  }}
                  aria-label="Cerrar novedades"
                  className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-[var(--cmj-text-muted)] hover:bg-[var(--cmj-surface-muted)] cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5">
                <div className="relative pl-6 sm:pl-7 space-y-4">
                  {/* Línea vertical del timeline */}
                  <div
                    aria-hidden="true"
                    className="absolute left-[11px] sm:left-[13px] top-3 bottom-3 w-0.5 rounded-full bg-[var(--cmj-border)]"
                  />

                  {visibleReleases.map((rel, idx) => {
                    const isCurrent = Boolean(rel.isCurrent || idx === 0);
                    const isExpanded = Boolean(expandedVersions[rel.version]);
                    const structuredChanges = rel.changes;

                    return (
                      <div key={rel.version} className="relative">
                        {/* Nodo de versión en el rail */}
                        <span
                          aria-hidden="true"
                          className={`absolute -left-6 sm:-left-7 top-4 h-5 w-5 rounded-full border-2 flex items-center justify-center ${
                            isCurrent
                              ? 'border-[var(--cmj-accent)] bg-[var(--cmj-accent)] text-[var(--cmj-accent-contrast)] shadow-sm'
                              : 'border-[var(--cmj-border)] bg-[var(--cmj-surface)] text-[var(--cmj-text-muted)]'
                          }`}
                        >
                          <span className="h-1.5 w-1.5 rounded-full bg-current" />
                        </span>

                        <div
                          className={`rounded-2xl border transition-colors overflow-hidden ${
                            isCurrent
                              ? 'border-[var(--cmj-accent)]/45 bg-[var(--cmj-surface-muted)]/85'
                              : 'border-[var(--cmj-border)] bg-[var(--cmj-surface)]'
                          }`}
                        >
                          <button
                            type="button"
                            onClick={() => toggleVersion(rel.version)}
                            aria-expanded={isExpanded}
                            className="w-full px-4 py-3.5 text-left flex items-start justify-between gap-3 cursor-pointer hover:bg-[var(--cmj-surface-muted)]/60 transition-colors"
                          >
                            <div className="min-w-0 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono-num text-xs font-extrabold text-[var(--cmj-accent)]">
                                  Versión {rel.version}
                                </span>
                                {isCurrent && (
                                  <span className="inline-flex items-center gap-1 rounded-md bg-[var(--cmj-accent)] text-[var(--cmj-accent-contrast)] px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wide">
                                    Actual
                                  </span>
                                )}
                                <span className="font-mono-num text-[11px] text-[var(--cmj-text-muted)]">
                                  · {rel.date}
                                </span>
                              </div>
                              <h3 className="text-sm font-bold text-[var(--cmj-text)] leading-snug">
                                {rel.title}
                              </h3>
                            </div>
                            <ChevronDown
                              className={`h-4 w-4 text-[var(--cmj-text-muted)] shrink-0 mt-1 transition-transform duration-200 ${
                                isExpanded ? 'rotate-180' : ''
                              }`}
                            />
                          </button>

                          {isExpanded && (
                            <div className="px-4 pb-4 pt-1 border-t border-[var(--cmj-border-soft)] space-y-2.5">
                              {structuredChanges && structuredChanges.length > 0 ? (
                                <ul className="space-y-2 text-xs text-[var(--cmj-text-muted)]">
                                  {structuredChanges.map((item, i) => {
                                    const cfg = CHANGE_BADGE_CONFIG[item.type];
                                    return (
                                      <li key={i} className="flex items-start gap-2.5 leading-relaxed">
                                        <span
                                          className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-bold shrink-0 mt-0.5 ${cfg.cls}`}
                                        >
                                          {cfg.icon}
                                          {cfg.label}
                                        </span>
                                        <span className="text-[var(--cmj-text)]/90">{item.text}</span>
                                      </li>
                                    );
                                  })}
                                </ul>
                              ) : (
                                <ul className="space-y-1.5 text-xs text-[var(--cmj-text-muted)]">
                                  {rel.highlights.map((item, i) => (
                                    <li key={i} className="flex items-start gap-2 leading-relaxed">
                                      <CheckCircle2 className="h-3.5 w-3.5 text-[var(--cmj-accent)] shrink-0 mt-0.5" />
                                      <span>{item}</span>
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="px-5 sm:px-6 py-3.5 border-t border-[var(--cmj-border)] flex items-center justify-between gap-3">
                <span className="text-[11px] text-[var(--cmj-text-muted)]">
                  Toca cualquier versión para expandir o contraer sus detalles.
                </span>
                <button
                  type="button"
                  onClick={() => {
                    soundSystem.play('modalClose');
                    dismissChangelog();
                  }}
                  className="min-h-[40px] rounded-xl bg-[var(--cmj-accent)] hover:bg-[var(--cmj-accent-strong)] px-5 py-2 text-xs font-bold text-[var(--cmj-accent-contrast)] cursor-pointer shrink-0"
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
