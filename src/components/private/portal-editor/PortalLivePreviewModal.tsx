import React, { useEffect } from 'react';
import { Eye, Mail, MapPin, X } from 'lucide-react';
import type { ResolvedThemeInfo } from '../../../types/cmj';

export function PortalLivePreviewModal({
  open,
  onClose,
  heroTitle,
  heroSubtitle,
  heroImageUrl,
  customEmblemUrl,
  aboutText,
  missionText,
  visionText,
  contactEmail,
  contactAddress,
  resolvedTheme,
  showThemeCountdown,
}: {
  open: boolean;
  onClose: () => void;
  heroTitle: string;
  heroSubtitle: string;
  heroImageUrl?: string;
  customEmblemUrl?: string;
  aboutText: string;
  missionText: string;
  visionText: string;
  contactEmail: string;
  contactAddress: string;
  resolvedTheme: ResolvedThemeInfo;
  showThemeCountdown: boolean;
}) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="portal-live-preview-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-3 sm:p-6"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[90vh] overflow-y-auto rounded-3xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur px-5 py-3.5">
          <div className="flex items-center gap-2 min-w-0">
            <Eye className="h-4 w-4 text-[var(--cmj-accent)] shrink-0" />
            <h3
              id="portal-live-preview-title"
              className="text-sm font-bold text-slate-900 dark:text-white truncate"
            >
              Vista previa en vivo del Portal Ciudadano
            </h3>
            <span className="text-xs text-slate-500 dark:text-slate-400 hidden sm:inline">
              · {resolvedTheme.emoji} {resolvedTheme.name}
            </span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar vista previa"
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-5">
          {/* Franja temática */}
          {resolvedTheme.ribbonText && (
            <div className="rounded-2xl bg-[var(--cmj-accent)] px-4 py-2.5 text-center text-xs font-semibold text-[var(--cmj-accent-contrast)]">
              <span>
                {resolvedTheme.emoji} {resolvedTheme.ribbonText}
              </span>
              {showThemeCountdown && typeof resolvedTheme.daysUntilEvent === 'number' && (
                <span className="ml-2 font-mono-num opacity-90">
                  ·{' '}
                  {resolvedTheme.daysUntilEvent === 0
                    ? '¡Hoy!'
                    : `Faltan ${resolvedTheme.daysUntilEvent} días`}
                </span>
              )}
            </div>
          )}

          {/* Hero simulado */}
          <div className="relative overflow-hidden rounded-3xl border border-slate-200 dark:border-slate-800 bg-gradient-to-br from-slate-900 via-emerald-950 to-slate-900 text-white p-6 sm:p-8">
            {heroImageUrl && (
              <img
                src={heroImageUrl}
                alt="Portada institucional"
                className="absolute inset-0 h-full w-full object-cover opacity-25"
              />
            )}
            <div className="relative z-10 flex flex-col sm:flex-row sm:items-center gap-5">
              {customEmblemUrl ? (
                <img
                  src={customEmblemUrl}
                  alt="Escudo CMJ Flandes"
                  className="h-16 w-16 rounded-2xl object-cover ring-2 ring-white/30 bg-white/10 shrink-0"
                />
              ) : (
                <div className="h-16 w-16 rounded-2xl bg-emerald-600/80 ring-2 ring-white/30 flex items-center justify-center text-xs font-bold shrink-0">
                  CMJ
                </div>
              )}
              <div className="space-y-1.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300">
                  Consejo Municipal de Juventudes · Flandes, Tolima
                </p>
                <h4 className="text-xl sm:text-2xl font-extrabold tracking-tight">
                  {heroTitle || 'Consejo Municipal de Juventudes de Flandes'}
                </h4>
                <p className="text-sm text-slate-200 max-w-2xl">
                  {heroSubtitle || 'Participación juvenil, control social y desarrollo territorial.'}
                </p>
                {resolvedTheme.greeting && (
                  <p className="pt-1 text-xs text-emerald-200 font-medium">
                    {resolvedTheme.emoji} {resolvedTheme.greeting}
                  </p>
                )}
              </div>
            </div>
          </div>

          {/* Quiénes somos / Misión / Visión */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-1.5 bg-slate-50/70 dark:bg-slate-950/60">
              <p className="text-xs font-bold uppercase tracking-wider text-[var(--cmj-accent)]">
                ¿Qué es el CMJ Flandes?
              </p>
              <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                {aboutText || 'Sin texto registrado aún.'}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-1.5 bg-slate-50/70 dark:bg-slate-950/60">
              <p className="text-xs font-bold uppercase tracking-wider text-[var(--cmj-accent)]">
                Misión
              </p>
              <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                {missionText || 'Sin texto de misión registrado.'}
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-1.5 bg-slate-50/70 dark:bg-slate-950/60">
              <p className="text-xs font-bold uppercase tracking-wider text-[var(--cmj-accent)]">
                Visión
              </p>
              <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                {visionText || 'Sin texto de visión registrado.'}
              </p>
            </div>
          </div>

          {/* Contacto */}
          <div className="flex flex-wrap items-center gap-4 rounded-2xl border border-slate-200 dark:border-slate-800 px-4 py-3 text-xs text-slate-600 dark:text-slate-300">
            <span className="inline-flex items-center gap-1.5">
              <Mail className="h-3.5 w-3.5 text-[var(--cmj-accent)]" />
              {contactEmail || 'Sin correo público configurado'}
            </span>
            <span className="text-slate-300 dark:text-slate-700">·</span>
            <span className="inline-flex items-center gap-1.5">
              <MapPin className="h-3.5 w-3.5 text-[var(--cmj-accent)]" />
              {contactAddress || 'Sin dirección física configurada'}
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
