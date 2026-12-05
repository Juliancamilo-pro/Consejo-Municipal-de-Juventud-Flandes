import React, { useEffect, useState } from 'react';
import { usePortalTheme } from './theme/ThemeProvider';

export const CMJ_PORTAL_LOGO_SRC =
  '/assets/aistudio/751360231_18083936480402166_5535085692637315625_n__1__996feb43.jpg';
export const CMJ_ACTAS_LOGO_SRC = '/assets/aistudio/image_d9250c04.png';
export const CMJ_LOGO_SRC = CMJ_ACTAS_LOGO_SRC;

function FlandesShieldSvg({ size }: { size: 'sm' | 'md' | 'lg' | 'xl' | 'hero' }) {
  const isHero = size === 'hero' || size === 'xl';
  return (
    <svg
      viewBox="0 0 120 120"
      role="img"
      aria-label="Escudo institucional del Consejo Municipal de Juventudes de Flandes, Tolima"
      className="h-full w-full select-none"
    >
      <defs>
        <linearGradient id="cmj-shield-bg" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#065f46" />
          <stop offset="55%" stopColor="#047857" />
          <stop offset="100%" stopColor="#022c22" />
        </linearGradient>
        <linearGradient id="cmj-river" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#38bdf8" />
          <stop offset="100%" stopColor="#0284c7" />
        </linearGradient>
      </defs>
      <rect width="120" height="120" fill="url(#cmj-shield-bg)" />
      {/* Banda superior tricolor colombiana sutil */}
      <rect x="0" y="0" width="60" height="8" fill="#fcd116" />
      <rect x="60" y="0" width="30" height="8" fill="#003893" />
      <rect x="90" y="0" width="30" height="8" fill="#ce1126" />

      {/* Silueta heráldica de escudo municipal */}
      <path
        d="M24 22 H96 V62 C96 86 60 104 60 104 C60 104 24 86 24 62 Z"
        fill="#022c22"
        fillOpacity="0.45"
        stroke="#fcd116"
        strokeWidth="2.5"
      />
      {/* Montañas del Tolima y sol naciente */}
      <circle cx="60" cy="40" r="10" fill="#fbbf24" fillOpacity="0.92" />
      <path d="M27 72 L46 47 L60 63 L75 45 L93 72 Z" fill="#10b981" fillOpacity="0.88" />
      {/* Ondas del río Magdalena */}
      <path
        d="M28 76 Q44 70 60 76 T92 76 V84 Q75 94 60 99 Q45 94 28 84 Z"
        fill="url(#cmj-river)"
        fillOpacity="0.92"
      />
      {isHero && (
        <text
          x="60"
          y="96"
          textAnchor="middle"
          fill="#ffffff"
          fontSize="8.5"
          fontWeight="800"
          letterSpacing="1.1"
        >
          FLANDES
        </text>
      )}
    </svg>
  );
}

export function BrandLogo({
  size = 'md',
  variant = 'portal',
  src,
  className = '',
}: {
  size?: 'sm' | 'md' | 'lg' | 'xl' | 'hero';
  variant?: 'portal' | 'acta';
  src?: string;
  className?: string;
}) {
  const { customEmblemUrl } = usePortalTheme();
  const effectiveSrc =
    variant === 'acta'
      ? (src || CMJ_ACTAS_LOGO_SRC).trim()
      : (src || customEmblemUrl || CMJ_PORTAL_LOGO_SRC).trim();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [effectiveSrc]);

  const portalSizeCls =
    size === 'sm'
      ? 'h-9 w-9 rounded-xl'
      : size === 'lg'
      ? 'h-14 w-14 rounded-2xl'
      : size === 'xl'
      ? 'h-24 w-24 rounded-2xl'
      : size === 'hero'
      ? 'w-40 h-40 sm:w-52 sm:h-52 rounded-3xl'
      : 'h-11 w-11 rounded-xl';

  const actaSizeCls =
    size === 'sm'
      ? 'h-9 w-28 sm:w-32 rounded-xl px-2 py-1'
      : size === 'lg'
      ? 'h-14 w-44 sm:w-52 rounded-2xl px-2.5 py-1.5'
      : size === 'xl'
      ? 'h-20 w-60 rounded-2xl px-3 py-1.5'
      : size === 'hero'
      ? 'h-24 w-72 sm:h-28 sm:w-80 rounded-3xl px-3.5 py-2'
      : 'h-11 w-36 sm:w-44 rounded-xl px-2 py-1';

  if (failed || !effectiveSrc) {
    return (
      <div
        aria-label="Escudo oficial CMJ Flandes"
        className={`${portalSizeCls} aspect-square shrink-0 overflow-hidden ring-1 ring-emerald-900/20 dark:ring-white/15 shadow-sm ${className}`}
      >
        <FlandesShieldSvg size={size} />
      </div>
    );
  }

  if (variant === 'acta') {
    return (
      <div
        className={`${actaSizeCls} shrink-0 overflow-hidden bg-white ring-1 ring-slate-900/10 shadow-sm flex items-center justify-center ${className}`}
      >
        <img
          src={effectiveSrc}
          alt="Logo oficial de Actas — Consejo de Juventudes Flandes, Tolima"
          onError={() => setFailed(true)}
          referrerPolicy="no-referrer"
          className="h-full w-full object-contain object-center select-none"
        />
      </div>
    );
  }

  return (
    <div
      className={`${portalSizeCls} aspect-square shrink-0 overflow-hidden bg-emerald-950 ring-1 ring-emerald-950/15 dark:ring-white/15 shadow-sm flex items-center justify-center ${className}`}
    >
      <img
        src={effectiveSrc}
        alt="Escudo oficial Consejo Municipal de Juventudes de Flandes, Tolima"
        onError={() => setFailed(true)}
        referrerPolicy="no-referrer"
        className="h-full w-full object-cover object-center select-none"
      />
    </div>
  );
}
