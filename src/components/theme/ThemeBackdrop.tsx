import React from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import type { ThemeAmbientEffect, ThemePatternId } from '../../types/cmj';
import { usePortalTheme } from './ThemeProvider';

/**
 * Patrones SVG vectoriales livianos para fondos de cabecera/hero según el tema activo.
 */
export function ThemeSvgPattern({
  patternId,
  className = '',
}: {
  patternId: ThemePatternId;
  className?: string;
}) {
  if (!patternId || patternId === 'none') return null;

  return (
    <svg
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 h-full w-full select-none ${className}`}
    >
      <defs>
        {patternId === 'tolima_folk' && (
          <pattern id="cmj-pat-tolima" width="48" height="48" patternUnits="userSpaceOnUse">
            <path d="M24 4 L44 24 L24 44 L4 24 Z" fill="none" stroke="currentColor" strokeWidth="1" strokeOpacity="0.22" />
            <circle cx="24" cy="24" r="5" fill="currentColor" fillOpacity="0.16" />
          </pattern>
        )}
        {patternId === 'waves' && (
          <pattern id="cmj-pat-waves" width="64" height="32" patternUnits="userSpaceOnUse">
            <path d="M0 16 Q16 4 32 16 T64 16" fill="none" stroke="currentColor" strokeWidth="1.2" strokeOpacity="0.22" />
          </pattern>
        )}
        {patternId === 'stars' && (
          <pattern id="cmj-pat-stars" width="44" height="44" patternUnits="userSpaceOnUse">
            <path d="M22 6 L24 14 L32 16 L24 18 L22 26 L20 18 L12 16 L20 14 Z" fill="currentColor" fillOpacity="0.2" />
          </pattern>
        )}
        {patternId === 'confetti' && (
          <pattern id="cmj-pat-confetti" width="48" height="48" patternUnits="userSpaceOnUse">
            <rect x="8" y="10" width="6" height="3" rx="1" transform="rotate(24 11 11)" fill="currentColor" fillOpacity="0.22" />
            <circle cx="34" cy="14" r="2.2" fill="currentColor" fillOpacity="0.22" />
            <rect x="24" y="32" width="6" height="3" rx="1" transform="rotate(-18 27 33)" fill="currentColor" fillOpacity="0.2" />
          </pattern>
        )}
        {patternId === 'petals' && (
          <pattern id="cmj-pat-petals" width="52" height="52" patternUnits="userSpaceOnUse">
            <ellipse cx="18" cy="18" rx="6" ry="3" transform="rotate(35 18 18)" fill="currentColor" fillOpacity="0.18" />
            <ellipse cx="38" cy="36" rx="5" ry="2.5" transform="rotate(-30 38 36)" fill="currentColor" fillOpacity="0.16" />
          </pattern>
        )}
        {patternId === 'tricolor' && (
          <pattern id="cmj-pat-tricolor" width="60" height="24" patternUnits="userSpaceOnUse">
            <rect x="0" y="0" width="60" height="8" fill="#FCD116" fillOpacity="0.14" />
            <rect x="0" y="8" width="60" height="4" fill="#003893" fillOpacity="0.14" />
            <rect x="0" y="12" width="60" height="4" fill="#CE1126" fillOpacity="0.14" />
          </pattern>
        )}
        {patternId === 'candles' && (
          <pattern id="cmj-pat-candles" width="56" height="56" patternUnits="userSpaceOnUse">
            <path d="M28 12 C32 18 30 23 28 24 C26 23 24 18 28 12 Z" fill="currentColor" fillOpacity="0.24" />
            <rect x="25" y="25" width="6" height="14" rx="2" fill="currentColor" fillOpacity="0.14" />
          </pattern>
        )}
        {patternId === 'leaves' && (
          <pattern id="cmj-pat-leaves" width="52" height="52" patternUnits="userSpaceOnUse">
            <path d="M16 32 C16 18 28 12 36 12 C36 24 28 34 16 32 Z" fill="currentColor" fillOpacity="0.18" />
          </pattern>
        )}
        {patternId === 'ballot' && (
          <pattern id="cmj-pat-ballot" width="48" height="48" patternUnits="userSpaceOnUse">
            <rect x="12" y="12" width="24" height="24" rx="4" fill="none" stroke="currentColor" strokeWidth="1" strokeOpacity="0.2" />
            <path d="M18 24 L22 28 L30 19" fill="none" stroke="currentColor" strokeWidth="1.5" strokeOpacity="0.24" />
          </pattern>
        )}
        {patternId === 'ribbon_black' && (
          <pattern id="cmj-pat-luto" width="48" height="48" patternUnits="userSpaceOnUse">
            <line x1="0" y1="48" x2="48" y2="0" stroke="currentColor" strokeWidth="1" strokeOpacity="0.14" />
          </pattern>
        )}
      </defs>

      <rect
        width="100%"
        height="100%"
        fill={
          patternId === 'tolima_folk'
            ? 'url(#cmj-pat-tolima)'
            : patternId === 'waves'
            ? 'url(#cmj-pat-waves)'
            : patternId === 'stars'
            ? 'url(#cmj-pat-stars)'
            : patternId === 'confetti'
            ? 'url(#cmj-pat-confetti)'
            : patternId === 'petals'
            ? 'url(#cmj-pat-petals)'
            : patternId === 'tricolor'
            ? 'url(#cmj-pat-tricolor)'
            : patternId === 'candles'
            ? 'url(#cmj-pat-candles)'
            : patternId === 'leaves'
            ? 'url(#cmj-pat-leaves)'
            : patternId === 'ballot'
            ? 'url(#cmj-pat-ballot)'
            : 'url(#cmj-pat-luto)'
        }
      />
    </svg>
  );
}

const PARTICLE_SEEDS = Array.from({ length: 12 }, (_, idx) => ({
  id: idx,
  leftPct: ((idx * 17 + 7) % 92) + 4,
  delaySec: (idx * 0.65) % 4.5,
  durationSec: 7.5 + (idx % 4) * 1.6,
  sizePx: 8 + (idx % 3) * 3,
}));

function renderParticleGlyph(effect: ThemeAmbientEffect, idx: number, accent: string, secondary: string) {
  const palette = [accent, secondary, '#fcd116', '#38bdf8'];
  const color = palette[idx % palette.length];

  if (effect === 'snow') {
    return (
      <span
        className="block rounded-full bg-white/80 dark:bg-sky-100/70 shadow-xs"
        style={{ width: 6 + (idx % 3) * 2, height: 6 + (idx % 3) * 2 }}
      />
    );
  }
  if (effect === 'candles' || effect === 'sparkles') {
    return (
      <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
        <path
          d="M8 1L9.6 6.4L15 8L9.6 9.6L8 15L6.4 9.6L1 8L6.4 6.4L8 1Z"
          fill={color}
          fillOpacity="0.65"
        />
      </svg>
    );
  }
  if (effect === 'petals' || effect === 'leaves') {
    return (
      <svg width="14" height="14" viewBox="0 0 16 16" fill="none">
        <path
          d="M3 13C3 6 8 2 14 2C14 8 10 13 3 13Z"
          fill={color}
          fillOpacity="0.45"
        />
      </svg>
    );
  }
  if (effect === 'butterflies') {
    return (
      <svg width="16" height="14" viewBox="0 0 18 14" fill="none">
        <path
          d="M9 7C6 2 1 2 2 7C1 11 6 11 9 7ZM9 7C12 2 17 2 16 7C17 11 12 11 9 7Z"
          fill={color}
          fillOpacity="0.48"
        />
      </svg>
    );
  }
  if (effect === 'bubbles') {
    return (
      <span
        className="block rounded-full border"
        style={{
          width: 10 + (idx % 3) * 3,
          height: 10 + (idx % 3) * 3,
          borderColor: `${color}88`,
          backgroundColor: `${color}18`,
        }}
      />
    );
  }
  if (effect === 'papel_picado') {
    return (
      <span
        className="block rounded-xs"
        style={{
          width: 11,
          height: 8,
          backgroundColor: color,
          opacity: 0.55,
          transform: `rotate(${(idx % 4) * 18}deg)`,
        }}
      />
    );
  }
  return (
    <span
      className="block rounded-sm"
      style={{
        width: 8,
        height: 4,
        backgroundColor: color,
        opacity: 0.52,
        transform: `rotate(${(idx % 5) * 25}deg)`,
      }}
    />
  );
}

/**
 * Blobs orgánicos suaves en el fondo general (sin saturar la lectura, adaptados al tema activo y reducedMotion).
 */
export function ThemeAmbientBlobs({ className = '' }: { className?: string }) {
  const { palette, reducedMotion, darkMode } = usePortalTheme();

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none fixed inset-0 z-0 overflow-hidden select-none no-print ${className}`}
    >
      <div
        className={`absolute -top-36 -left-24 h-[420px] w-[420px] rounded-full blur-3xl ${
          reducedMotion ? '' : 'transition-all duration-700'
        }`}
        style={{
          background: `radial-gradient(circle, ${palette.accent} 0%, transparent 72%)`,
          opacity: darkMode ? 0.14 : 0.11,
        }}
      />
      <div
        className={`absolute top-[28%] -right-28 h-[380px] w-[380px] rounded-full blur-3xl ${
          reducedMotion ? '' : 'transition-all duration-700'
        }`}
        style={{
          background: `radial-gradient(circle, ${palette.secondary} 0%, transparent 72%)`,
          opacity: darkMode ? 0.11 : 0.09,
        }}
      />
      <div
        className="absolute -bottom-40 left-[22%] h-[360px] w-[460px] rounded-full blur-3xl"
        style={{
          background: `radial-gradient(circle, #0ea5e9 0%, transparent 72%)`,
          opacity: darkMode ? 0.09 : 0.07,
        }}
      />
    </div>
  );
}

/**
 * Capa ambiental ligera (CSS keyframes + máx. 12 nodos SVG/DOM) que respeta ahorro de datos y prefers-reduced-motion.
 */
export function ThemeAmbientLayer() {
  const { resolvedTheme, palette, effectiveEffectsAllowed } = usePortalTheme();

  return (
    <>
      <ThemeAmbientBlobs />
      {effectiveEffectsAllowed && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-x-0 top-0 h-[55vh] z-10 overflow-hidden select-none no-print"
        >
          {PARTICLE_SEEDS.map((seed) => (
            <div
              key={seed.id}
              style={{
                left: `${seed.leftPct}%`,
                top:
                  resolvedTheme.ambientEffect === 'bubbles' ||
                  resolvedTheme.ambientEffect === 'butterflies'
                    ? '100%'
                    : '-24px',
                animation: `${
                  resolvedTheme.ambientEffect === 'bubbles' ||
                  resolvedTheme.ambientEffect === 'butterflies'
                    ? 'cmj-float-slow'
                    : 'cmj-fall-slow'
                } ${seed.durationSec}s linear ${seed.delaySec}s infinite`,
                willChange: 'transform, opacity',
              }}
              className="absolute"
            >
              {renderParticleGlyph(
                resolvedTheme.ambientEffect,
                seed.id,
                palette.accent,
                palette.secondary
              )}
            </div>
          ))}
        </div>
      )}
    </>
  );
}

export function FestiveSoundToggleButton({ className = '' }: { className?: string }) {
  const { resolvedTheme, festiveSoundEnabled, setFestiveSoundEnabled, playFestiveCue } =
    usePortalTheme();

  if (resolvedTheme.soundPreset === 'none') return null;

  return (
    <button
      type="button"
      onClick={() => {
        const next = !festiveSoundEnabled;
        setFestiveSoundEnabled(next);
        if (next) {
          window.setTimeout(() => playFestiveCue(), 30);
        }
      }}
      title={festiveSoundEnabled ? 'Silenciar sonido ambiental festivo' : 'Activar tono festivo sutil'}
      aria-label={festiveSoundEnabled ? 'Silenciar sonido ambiental festivo' : 'Activar tono festivo'}
      className={`inline-flex items-center justify-center rounded-xl px-2.5 py-1.5 text-[11px] font-semibold bg-white/15 hover:bg-white/25 transition-colors cursor-pointer ${className}`}
    >
      {festiveSoundEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
    </button>
  );
}
