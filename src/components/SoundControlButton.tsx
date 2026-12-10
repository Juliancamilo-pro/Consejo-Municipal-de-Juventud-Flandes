import React, { useEffect, useRef, useState } from 'react';
import { BellRing, SlidersHorizontal, Sparkles, Volume2, VolumeX } from 'lucide-react';
import {
  SUPPORTED_AUDIO_FORMATS,
  soundSystem,
  useSoundSettings,
} from '../lib/soundSystem';

export function SoundControlButton({
  className = '',
  compact = false,
  variant = 'surface',
}: {
  className?: string;
  compact?: boolean;
  variant?: 'surface' | 'banner';
}) {
  const settings = useSoundSettings();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [open]);

  const volumePct = Math.round(settings.volume * 100);
  const isMuted = !settings.enabled || volumePct === 0;

  return (
    <div ref={containerRef} className={`relative inline-flex items-center ${className}`}>
      <div
        className={`inline-flex items-center rounded-xl overflow-hidden border transition-colors ${
          variant === 'banner'
            ? 'border-white/25 bg-black/15 text-current'
            : 'border-[var(--cmj-border)] bg-[var(--cmj-surface)] text-[var(--cmj-text)]'
        }`}
      >
        <button
          type="button"
          onClick={() => soundSystem.setEnabled(!settings.enabled)}
          aria-label={isMuted ? 'Activar sonidos del portal' : 'Silenciar sonidos del portal'}
          title={isMuted ? 'Activar sonidos del portal' : `Sonido activo (${volumePct}%)`}
          className="min-h-[38px] min-w-[38px] px-2.5 flex items-center justify-center gap-1.5 text-xs font-semibold hover:bg-[var(--cmj-surface-muted)] transition-colors cursor-pointer"
        >
          {isMuted ? <VolumeX className="h-4 w-4 text-rose-500" /> : <Volume2 className="h-4 w-4 text-[var(--cmj-accent)]" />}
          {!compact && (
            <span className="hidden xl:inline font-mono-num text-[11px]">
              {isMuted ? 'Mute' : `${volumePct}%`}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => {
            soundSystem.play('click');
            setOpen((v) => !v);
          }}
          aria-label="Ajustar volumen y preferencias de sonido"
          aria-expanded={open}
          title="Volumen y preferencias de sonido"
          className="min-h-[38px] px-2 border-l border-[var(--cmj-border)] flex items-center justify-center text-[var(--cmj-text-muted)] hover:text-[var(--cmj-text)] hover:bg-[var(--cmj-surface-muted)] transition-colors cursor-pointer"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
        </button>
      </div>

      {open && (
        <div
          role="dialog"
          aria-label="Control de sonido del portal"
          className="absolute right-0 top-full mt-2 z-50 w-72 rounded-2xl border border-[var(--cmj-border)] bg-[var(--cmj-surface)] text-[var(--cmj-text)] p-4 shadow-2xl space-y-3.5 text-left"
        >
          <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--cmj-border)]">
            <span className="text-xs font-extrabold flex items-center gap-1.5">
              <Volume2 className="h-4 w-4 text-[var(--cmj-accent)]" />
              Audio e interacciones
            </span>
            <button
              type="button"
              onClick={() => soundSystem.setEnabled(!settings.enabled)}
              className={`rounded-lg px-2 py-1 text-[11px] font-bold cursor-pointer transition-colors ${
                settings.enabled
                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                  : 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
              }`}
            >
              {settings.enabled ? 'Activo' : 'Silenciado'}
            </button>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-semibold">
              <span className="text-[var(--cmj-text-muted)]">Volumen maestro</span>
              <span className="font-mono-num font-bold text-[var(--cmj-accent)]">
                {volumePct}%
              </span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={volumePct}
              aria-label="Nivel de volumen maestro"
              onChange={(e) => {
                const next = Number(e.target.value) / 100;
                soundSystem.setVolume(next);
                if (next > 0 && !settings.enabled) soundSystem.setEnabled(true);
              }}
              onMouseUp={() => soundSystem.play('click', { force: true })}
              onTouchEnd={() => soundSystem.play('click', { force: true })}
              className="w-full accent-[var(--cmj-accent)] cursor-pointer"
            />
          </div>

          <label className="flex items-center justify-between gap-2 rounded-xl border border-[var(--cmj-border)] bg-[var(--cmj-surface-muted)] px-3 py-2 text-[11px] font-semibold cursor-pointer">
            <span>Tono sutil al pasar sobre tarjetas clave</span>
            <input
              type="checkbox"
              checked={settings.hoverEnabled}
              onChange={(e) => soundSystem.setHoverEnabled(e.target.checked)}
              className="h-4 w-4 accent-[var(--cmj-accent)]"
            />
          </label>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => soundSystem.play('notifySuccess', { force: true })}
              className="flex-1 min-h-[36px] rounded-xl border border-[var(--cmj-border)] bg-[var(--cmj-surface-muted)] hover:border-[var(--cmj-accent)] text-[11px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <BellRing className="h-3.5 w-3.5 text-[var(--cmj-accent)]" />
              Probar sonido
            </button>
            <button
              type="button"
              onClick={() => soundSystem.play('festiveCue', { force: true, preset: 'chime' })}
              className="flex-1 min-h-[36px] rounded-xl border border-[var(--cmj-border)] bg-[var(--cmj-surface-muted)] hover:border-[var(--cmj-accent)] text-[11px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5 text-amber-500" />
              Melodía CMJ
            </button>
          </div>

          <p className="text-[10px] leading-relaxed text-[var(--cmj-text-muted)]">
            Formatos admitidos: {SUPPORTED_AUDIO_FORMATS.map((f) => f.label).join(' · ')}.
          </p>
        </div>
      )}
    </div>
  );
}
