import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Award,
  BookOpen,
  Briefcase,
  Compass,
  Download,
  ExternalLink,
  FileText,
  Globe,
  GraduationCap,
  HeartPulse,
  Layers,
  LayoutGrid,
  Leaf,
  List,
  MapPin,
  Megaphone,
  MessageSquareText,
  Mountain,
  Music,
  Scale,
  Search,
  Shield,
  Sparkles,
  Target,
  Users,
  Waves,
  X,
} from 'lucide-react';
import type {
  Commission,
  HeartToggleResponse,
  PortalActa,
  PortalDocument,
  PortalSettings,
  PublicCouncilor,
  PublicSection,
} from '../../types/cmj';
import { BrandLogo } from '../BrandLogo';
import { ThemeSvgPattern } from '../theme/ThemeBackdrop';
import { usePortalTheme } from '../theme/ThemeProvider';
import { VerifiedBadge } from '../VerifiedBadge';
import {
  AnimatedCounter,
  EmptyState,
  ParallaxHero,
  SectionReveal,
  TiltCard,
} from '../ui/AnimatedPrimitives';
import { AvatarBadge } from './AvatarBadge';
import { CouncilorProfileModal } from './CouncilorProfileModal';
import { HeartSupportButton } from './HeartSupportButton';

export function CommissionIcon({ name }: { name?: string }) {
  switch (name) {
    case 'GraduationCap':
      return <GraduationCap className="h-5 w-5" />;
    case 'BookOpen':
      return <BookOpen className="h-5 w-5" />;
    case 'HeartPulse':
      return <HeartPulse className="h-5 w-5" />;
    case 'Leaf':
      return <Leaf className="h-5 w-5" />;
    case 'Music':
      return <Music className="h-5 w-5" />;
    case 'Briefcase':
      return <Briefcase className="h-5 w-5" />;
    case 'Scale':
      return <Scale className="h-5 w-5" />;
    case 'Users':
      return <Users className="h-5 w-5" />;
    case 'Sparkles':
      return <Sparkles className="h-5 w-5" />;
    case 'Shield':
      return <Shield className="h-5 w-5" />;
    case 'Megaphone':
      return <Megaphone className="h-5 w-5" />;
    case 'Globe':
      return <Globe className="h-5 w-5" />;
    default:
      return <Layers className="h-5 w-5" />;
  }
}

function buildSocialHref(raw: string | undefined, network: 'instagram' | 'facebook'): string | null {
  const val = (raw || '').trim();
  if (!val) return null;
  if (/^https?:\/\//i.test(val)) return val;
  const cleanHandle = val.replace(/^@+/, '').replace(/^\/+/, '');
  if (!cleanHandle) return null;
  return network === 'instagram'
    ? `https://www.instagram.com/${encodeURIComponent(cleanHandle)}`
    : `https://www.facebook.com/${encodeURIComponent(cleanHandle)}`;
}

function isActaVisiblePublicly(acta: PortalActa): boolean {
  if (acta.publicVisibility === 'publicado') return true;
  if (acta.publicVisibility === 'programado' && acta.publicPublishAt) {
    const ms = Date.parse(acta.publicPublishAt);
    return !Number.isNaN(ms) && ms <= Date.now();
  }
  return false;
}

function formatAffiliationLabel(type?: string): string {
  if (type === 'partido') return 'Partido político';
  if (type === 'fundacion') return 'Fundación / Organización';
  if (type === 'independiente') return 'Independiente';
  return '';
}

function TolimaLandscapeBackdrop() {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden select-none"
    >
      {/* Resplandor suave esmeralda + calidez tolimense */}
      <div className="absolute -top-24 -left-24 h-80 w-80 rounded-full bg-emerald-500/10 dark:bg-emerald-500/15 blur-3xl" />
      <div
        className="absolute top-12 right-0 h-72 w-72 rounded-full opacity-20 dark:opacity-15 blur-3xl"
        style={{ background: 'radial-gradient(circle, var(--cmj-tolima), transparent 70%)' }}
      />

      {/* Silueta en capas del Nevado del Tolima / Cordillera Central y ondas del Río Magdalena */}
      <svg
        viewBox="0 0 1440 320"
        preserveAspectRatio="none"
        className="absolute bottom-0 left-0 right-0 w-full h-40 sm:h-52 text-emerald-700/[0.06] dark:text-emerald-400/[0.07]"
      >
        <path
          fill="currentColor"
          d="M0,256L90,224C180,192,360,128,540,144C720,160,900,256,1080,250.7C1260,245,1350,139,1440,117.3L1440,320L0,320Z"
        />
        <path
          fill="currentColor"
          fillOpacity="0.55"
          d="M0,288L120,266.7C240,245,480,203,720,213.3C960,224,1200,288,1320,298.7L1440,309L1440,320L0,320Z"
        />
      </svg>
    </div>
  );
}

function RiverWaveDivider() {
  return (
    <div aria-hidden="true" className="w-full overflow-hidden leading-none text-emerald-700/[0.06] dark:text-emerald-400/[0.07]">
      <svg viewBox="0 0 1200 40" preserveAspectRatio="none" className="w-full h-5 sm:h-7">
        <path
          d="M0,22 C220,42 420,2 640,22 C860,42 1040,6 1200,22 L1200,40 L0,40 Z"
          fill="currentColor"
        />
      </svg>
    </div>
  );
}

export function HeroBannerSection({
  settings,
  councilorsCount,
  commissionsCount,
  publishedCount,
  openCallsCount,
  themeGradient: _themeGradient,
  isAuthenticated = false,
  hasCitizenAccount = false,
  onOpenAuth,
  onOpenCitizenAuth,
  onOpenCitizenWorkspace,
  onEnterPrivatePortal,
  onOpenGuide,
  onNavigate,
}: {
  settings: PortalSettings;
  councilorsCount: number;
  commissionsCount: number;
  publishedCount: number;
  openCallsCount: number;
  themeGradient: string;
  isAuthenticated?: boolean;
  hasCitizenAccount?: boolean;
  onOpenAuth?: () => void;
  onOpenCitizenAuth?: (mode: 'login' | 'register') => void;
  onOpenCitizenWorkspace?: () => void;
  onEnterPrivatePortal?: () => void;
  onOpenGuide?: () => void;
  onNavigate: (sec: PublicSection) => void;
}) {
  const { resolvedTheme } = usePortalTheme();
  const isSpecialTheme = resolvedTheme.themeId !== 'default';

  return (
    <section
      id="inicio"
      style={isSpecialTheme ? { backgroundColor: 'var(--cmj-hero-bg)' } : undefined}
      className="relative pt-8 pb-16 sm:pt-12 sm:pb-20 overflow-hidden transition-colors duration-200"
    >
      <TolimaLandscapeBackdrop />
      <ThemeSvgPattern
        patternId={resolvedTheme.patternId}
        className="text-[var(--cmj-accent)] opacity-60"
      />

      <div className="relative z-10 mx-auto max-w-[1360px] px-4 sm:px-6 lg:px-8 space-y-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-center space-y-5">
            <div className="inline-flex flex-wrap items-center gap-2 text-xs font-semibold text-emerald-800 dark:text-emerald-300">
              <span className="inline-flex h-2 w-5 rounded-full cmj-tricolor-hairline" aria-hidden="true" />
              <MapPin className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>Flandes, Tolima · Puerta de Oro del Tolima</span>
              <span aria-hidden="true" className="text-slate-400 dark:text-slate-600">·</span>
              <span className="text-slate-600 dark:text-slate-400">
                Ley 1622 y Ley 1885
              </span>
            </div>

            {isSpecialTheme && (
              <p className="inline-flex w-fit items-center gap-2 rounded-xl border border-[var(--cmj-accent)]/25 bg-[var(--cmj-surface)]/90 px-3 py-1.5 text-xs font-semibold text-[var(--cmj-accent)]">
                {resolvedTheme.emoji && <span aria-hidden="true">{resolvedTheme.emoji}</span>}
                <span>{resolvedTheme.greeting}</span>
              </p>
            )}

            <h1 className="font-display text-[clamp(2.1rem,4vw,3.35rem)] font-extrabold tracking-tight text-slate-900 dark:text-white leading-[1.06] text-balance">
              {settings.heroTitle}
            </h1>

            <p className="text-base sm:text-lg text-slate-600 dark:text-slate-300 leading-relaxed max-w-2xl">
              {settings.heroSubtitle}
            </p>

            <div className="flex flex-wrap items-center gap-3.5 pt-2">
              <button
                type="button"
                onClick={() => onNavigate('convocatorias')}
                className="cmj-btn-primary whitespace-nowrap shrink-0"
              >
                Participar ahora
                <ArrowUpRight className="h-4 w-4" />
              </button>

              {!hasCitizenAccount && !isAuthenticated && onOpenCitizenAuth && (
                <button
                  type="button"
                  onClick={() => onOpenCitizenAuth('register')}
                  className="cmj-btn-secondary whitespace-nowrap shrink-0"
                >
                  Registrarme
                </button>
              )}

              {hasCitizenAccount && onOpenCitizenWorkspace && (
                <button
                  type="button"
                  onClick={onOpenCitizenWorkspace}
                  className="cmj-btn-secondary whitespace-nowrap shrink-0"
                >
                  Mi Canal Ciudadano
                </button>
              )}

              {isAuthenticated && onEnterPrivatePortal ? (
                <button
                  type="button"
                  onClick={onEnterPrivatePortal}
                  className="cmj-btn-secondary whitespace-nowrap shrink-0"
                >
                  Ir al Portal Privado
                </button>
              ) : (
                onOpenAuth && (
                  <button
                    type="button"
                    onClick={onOpenAuth}
                    className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-emerald-200/80 dark:border-emerald-900/70 bg-emerald-50/70 dark:bg-emerald-950/40 px-4 py-2 text-sm font-semibold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100/80 dark:hover:bg-emerald-900/50 transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Ingresar (Consejeros)
                  </button>
                )
              )}

              <button
                type="button"
                onClick={() => onNavigate('documentos')}
                className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100/80 dark:hover:bg-slate-800/80 transition-colors duration-150 cursor-pointer whitespace-nowrap shrink-0"
              >
                Actas públicas
              </button>

              {onOpenGuide && (
                <button
                  type="button"
                  onClick={onOpenGuide}
                  className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white/90 dark:bg-slate-900/90 px-3.5 py-2 text-xs font-bold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <BookOpen className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                  Entiende el CMJ · Quiz
                </button>
              )}
            </div>
          </div>

          <ParallaxHero className="lg:col-span-6 flex">
            <div className="relative w-full rounded-3xl overflow-hidden border border-slate-200/90 dark:border-slate-800 bg-white dark:bg-slate-900 min-h-[300px] lg:h-full shadow-xl flex flex-col">
              {settings.heroImageUrl ? (
                <>
                  <img
                    src={settings.heroImageUrl}
                    alt="Consejo Municipal de Juventudes de Flandes"
                    loading="eager"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/20 to-transparent pointer-events-none" />
                  <div className="absolute bottom-4 left-4 right-4 flex flex-wrap items-center gap-3">
                    <BrandLogo variant="portal" size="sm" />
                    <div className="text-white drop-shadow">
                      <p className="text-xs font-extrabold tracking-tight">CMJ Flandes · Tolima</p>
                      <p className="text-[11px] text-white/85">
                        Puerta de Oro del Tolima · Portal Oficial de Juventudes
                      </p>
                    </div>
                  </div>
                </>
              ) : (
                <div className="relative h-full w-full bg-gradient-to-br from-white via-emerald-50/70 to-amber-50/75 dark:from-slate-900 dark:via-emerald-950/55 dark:to-slate-950 p-6 sm:p-8 flex flex-col justify-between gap-5">
                  <div className="h-1 w-full rounded-full cmj-tricolor-hairline opacity-90" aria-hidden="true" />

                  {/* Silueta geométrica del Nevado del Tolima y el Río Magdalena */}
                  <svg
                    aria-hidden="true"
                    viewBox="0 0 600 320"
                    className="absolute inset-0 h-full w-full text-emerald-800/[0.06] dark:text-emerald-300/[0.07] pointer-events-none"
                  >
                    <path
                      d="M0 280 L110 205 L195 240 L315 135 L430 220 L515 175 L600 225 L600 320 L0 320 Z"
                      fill="currentColor"
                    />
                    <path
                      d="M0 278 C 140 242, 260 310, 380 266 C 470 232, 540 275, 600 250 L 600 320 L 0 320 Z"
                      fill="#d97706"
                      fillOpacity="0.08"
                    />
                  </svg>

                  <div className="relative z-10 flex flex-col items-center justify-center gap-3 my-auto text-center">
                    <BrandLogo variant="portal" size="lg" className="ring-2 ring-emerald-700/15 dark:ring-white/15" />
                  </div>

                  <div className="relative z-10 rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-white/90 dark:bg-slate-950/85 backdrop-blur-sm p-4 space-y-1.5">
                    <p className="text-[11px] font-bold text-amber-700 dark:text-amber-400">
                      Puerta de Oro del Tolima · A orillas de los ríos Magdalena y Coello
                    </p>
                    <h2 className="text-base sm:text-lg font-extrabold text-slate-900 dark:text-white leading-snug text-balance">
                      Participación, control social y agenda juvenil en Flandes
                    </h2>
                    <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                      Transparencia pública, actas verificables con firma digital SHA-256 y diálogo directo entre juventud, Mesa Directiva y ciudadanía.
                    </p>
                  </div>
                </div>
              )}
            </div>
          </ParallaxHero>
        </div>

        {/* Fila horizontal de indicadores calculados desde datos reales */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 pt-2">
          <div className="cmj-glass-card rounded-2xl p-4 sm:p-5 flex items-center gap-3.5 transition-transform duration-200 hover:-translate-y-0.5">
            <div className="h-11 w-11 rounded-2xl bg-emerald-500/12 dark:bg-emerald-400/15 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
              <Users className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="font-mono-num text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums leading-none">
                <AnimatedCounter value={councilorsCount} />
              </p>
              <p className="text-xs font-semibold text-slate-600 dark:text-slate-400 mt-1 truncate">
                Consejeros activos
              </p>
            </div>
          </div>
          <div className="cmj-glass-card rounded-2xl p-4 sm:p-5 flex items-center gap-3.5 transition-transform duration-200 hover:-translate-y-0.5">
            <div className="h-11 w-11 rounded-2xl bg-amber-500/12 dark:bg-amber-400/15 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
              <Layers className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="font-mono-num text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums leading-none">
                <AnimatedCounter value={commissionsCount} />
              </p>
              <p className="text-xs font-semibold text-slate-600 dark:text-slate-400 mt-1 truncate">
                Comisiones de trabajo
              </p>
            </div>
          </div>
          <div className="cmj-glass-card rounded-2xl p-4 sm:p-5 flex items-center gap-3.5 transition-transform duration-200 hover:-translate-y-0.5">
            <div className="h-11 w-11 rounded-2xl bg-cyan-500/12 dark:bg-cyan-400/15 text-cyan-700 dark:text-cyan-300 flex items-center justify-center shrink-0">
              <FileText className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="font-mono-num text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums leading-none">
                <AnimatedCounter value={publishedCount} />
              </p>
              <p className="text-xs font-semibold text-slate-600 dark:text-slate-400 mt-1 truncate">
                Publicaciones y actas
              </p>
            </div>
          </div>
          <div className="cmj-glass-card rounded-2xl p-4 sm:p-5 flex items-center gap-3.5 transition-transform duration-200 hover:-translate-y-0.5">
            <div className="h-11 w-11 rounded-2xl bg-violet-500/12 dark:bg-violet-400/15 text-violet-700 dark:text-violet-300 flex items-center justify-center shrink-0">
              <Megaphone className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <p className="font-mono-num text-2xl font-extrabold text-slate-900 dark:text-white tabular-nums leading-none">
                <AnimatedCounter value={openCallsCount} />
              </p>
              <p className="text-xs font-semibold text-slate-600 dark:text-slate-400 mt-1 truncate">
                Consultas abiertas
              </p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export function IdentityAndDirectorySection({
  settings,
  councilors,
  commissions,
  actas = [],
  documents = [],
  heartCounts = {},
  myHeartedUids = [],
  viewerUid = null,
  onHeartChange,
  canInteract = true,
  onOpenCitizenAuth,
  onOpenAuth,
  onContactCouncilor,
  onOpenGuide,
  isAuthenticated,
  onEnterPrivatePortal,
}: {
  settings: PortalSettings;
  councilors: PublicCouncilor[];
  commissions: Commission[];
  actas?: PortalActa[];
  documents?: PortalDocument[];
  heartCounts?: Record<string, number>;
  myHeartedUids?: string[];
  viewerUid?: string | null;
  onHeartChange?: (res: HeartToggleResponse) => void;
  canInteract?: boolean;
  onOpenCitizenAuth?: (mode: 'login' | 'register') => void;
  onOpenAuth?: () => void;
  onContactCouncilor?: (councilor: PublicCouncilor) => void;
  onOpenGuide?: () => void;
  isAuthenticated: boolean;
  onEnterPrivatePortal: () => void;
}) {
  const [searchText, setSearchText] = useState('');
  const [roleFilter, setRoleFilter] = useState('todos');
  const [commissionFilter, setCommissionFilter] = useState('todas');
  const [affiliationFilter, setAffiliationFilter] = useState('todas');
  const [sortBy, setSortBy] = useState<'orden' | 'mas_apoyados' | 'nombre'>('orden');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [selectedCouncilor, setSelectedCouncilor] = useState<PublicCouncilor | null>(null);
  const [selectedCommission, setSelectedCommission] = useState<Commission | null>(null);

  const openCouncilorProfile = useCallback((c: PublicCouncilor) => {
    setSelectedCouncilor(c);
    try {
      const targetHash = `#consejero-${encodeURIComponent(c.id)}`;
      if (window.location.hash !== targetHash) {
        window.history.replaceState(null, '', targetHash);
      }
    } catch {
      // ignore history errors
    }
  }, []);

  const closeCouncilorProfile = useCallback(() => {
    setSelectedCouncilor(null);
    try {
      if (window.location.hash.startsWith('#consejero-')) {
        window.history.replaceState(
          null,
          '',
          `${window.location.pathname}${window.location.search}`
        );
      }
    } catch {
      // ignore history errors
    }
  }, []);

  useEffect(() => {
    const syncFromHash = () => {
      const hash = window.location.hash || '';
      if (!hash.startsWith('#consejero-')) return;
      const rawId = hash.slice('#consejero-'.length);
      let decodedId = rawId;
      try {
        decodedId = decodeURIComponent(rawId);
      } catch {
        decodedId = rawId;
      }
      if (!decodedId) return;
      const match = councilors.find((c) => c.id === decodedId || c.uid === decodedId);
      if (match) {
        setSelectedCouncilor(match);
      }
    };

    syncFromHash();
    window.addEventListener('hashchange', syncFromHash);
    return () => window.removeEventListener('hashchange', syncFromHash);
  }, [councilors]);

  useEffect(() => {
    if (!selectedCommission) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedCommission(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedCommission]);

  const getHeartCount = useCallback(
    (c: PublicCouncilor) => heartCounts[c.uid] ?? heartCounts[c.id] ?? 0,
    [heartCounts]
  );

  const isHeartedByMe = useCallback(
    (c: PublicCouncilor) => myHeartedUids.includes(c.uid) || myHeartedUids.includes(c.id),
    [myHeartedUids]
  );

  const filteredCouncilors = useMemo(() => {
    const q = searchText.trim().toLowerCase();
    return councilors
      .filter((c) => {
        if (roleFilter === 'mesa') {
          if (!['Presidente', 'Vicepresidente', 'Secretario'].includes(c.roleLabel)) return false;
        } else if (roleFilter !== 'todos' && c.roleLabel !== roleFilter) {
          return false;
        }

        if (commissionFilter === 'sin_comision') {
          if (c.commissionId) return false;
        } else if (commissionFilter !== 'todas' && c.commissionId !== commissionFilter) {
          return false;
        }

        if (affiliationFilter !== 'todas' && (c.affiliationType || '') !== affiliationFilter) {
          return false;
        }

        if (!q) return true;
        return (
          c.fullName.toLowerCase().includes(q) ||
          c.roleLabel.toLowerCase().includes(q) ||
          (c.commissionName || 'Sin comisión').toLowerCase().includes(q) ||
          (c.affiliationName || '').toLowerCase().includes(q) ||
          formatAffiliationLabel(c.affiliationType).toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (sortBy === 'mas_apoyados') {
          const diff = getHeartCount(b) - getHeartCount(a);
          if (diff !== 0) return diff;
        } else if (sortBy === 'nombre') {
          return a.fullName.localeCompare(b.fullName, 'es');
        }
        return (a.displayOrder ?? 99) - (b.displayOrder ?? 99);
      });
  }, [
    councilors,
    searchText,
    roleFilter,
    commissionFilter,
    affiliationFilter,
    sortBy,
    getHeartCount,
  ]);

  return (
    <>
      {/* Identidad Institucional */}
      <SectionReveal
        id="quienes_somos"
        className="relative py-16 border-t border-slate-200/80 dark:border-slate-800/80"
      >
        <div className="mx-auto max-w-[1360px] px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-end">
            <div className="lg:col-span-5">
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                Identidad Institucional
              </span>
              <h2 className="font-display mt-1.5 text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white text-balance">
                ¿Qué es el CMJ Flandes?
              </h2>
            </div>
            <div className="lg:col-span-7 space-y-3">
              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
                {settings.aboutText}
              </p>
              {onOpenGuide && (
                <button
                  type="button"
                  onClick={onOpenGuide}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                >
                  <BookOpen className="h-3.5 w-3.5" />
                  Abrir guía interactiva (Qué SÍ y qué NO hace el CMJ + Quiz)
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            <div className="cmj-card rounded-3xl p-6 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md">
              <div className="h-11 w-11 rounded-2xl bg-emerald-500/12 dark:bg-emerald-400/15 text-emerald-700 dark:text-emerald-300 flex items-center justify-center mb-4">
                <Compass className="h-5 w-5" />
              </div>
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">Misión</h3>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {settings.missionText}
              </p>
            </div>
            <div className="cmj-card rounded-3xl p-6 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md">
              <div className="h-11 w-11 rounded-2xl bg-cyan-500/12 dark:bg-cyan-400/15 text-cyan-700 dark:text-cyan-300 flex items-center justify-center mb-4">
                <Award className="h-5 w-5" />
              </div>
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">Visión</h3>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                {settings.visionText}
              </p>
            </div>
            <div className="cmj-card rounded-3xl p-6 transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md">
              <div className="h-11 w-11 rounded-2xl bg-amber-500/12 dark:bg-amber-400/15 text-amber-700 dark:text-amber-300 flex items-center justify-center mb-4">
                <Shield className="h-5 w-5" />
              </div>
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">Marco Legal</h3>
              <p className="mt-2 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                Estatuto de Ciudadanía Juvenil (Ley 1622 de 2013 y Ley 1885 de 2018): interlocución directa ante la Alcaldía y el Concejo Municipal.
              </p>
            </div>
          </div>

          {/* Bloque compacto de identidad regional: Orgullo de Flandes · Tolima · Colombia */}
          <div className="rounded-3xl border border-slate-200/90 dark:border-slate-800 bg-gradient-to-r from-emerald-50/70 via-white to-amber-50/60 dark:from-emerald-950/30 dark:via-slate-900 dark:to-amber-950/20 p-5 sm:p-6">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
              <div className="space-y-1 max-w-xl">
                <p className="inline-flex items-center gap-2 text-xs font-extrabold uppercase tracking-wider text-slate-900 dark:text-white">
                  <span className="inline-flex h-2 w-6 rounded-full cmj-tricolor-hairline" aria-hidden="true" />
                  Orgullo de Flandes · Tolima · Colombia
                </p>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                  Juventud que construye territorio desde la Puerta de Oro del Tolima, conectando las veredas, barrios y comunas con el futuro del departamento.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 shrink-0">
                <div className="flex items-center gap-2.5 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 px-3.5 py-2.5 text-xs">
                  <Mountain className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
                  <div>
                    <p className="font-bold text-slate-900 dark:text-white">Tolima Grande</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Identidad tolimense</p>
                  </div>
                </div>
                <div className="flex items-center gap-2.5 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 px-3.5 py-2.5 text-xs">
                  <Waves className="h-4 w-4 text-blue-600 dark:text-cyan-400 shrink-0" />
                  <div>
                    <p className="font-bold text-slate-900 dark:text-white">Magdalena y Coello</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Territorio vivo</p>
                  </div>
                </div>
                <div className="flex items-center gap-2.5 rounded-2xl border border-slate-200/80 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 px-3.5 py-2.5 text-xs">
                  <Users className="h-4 w-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                  <div>
                    <p className="font-bold text-slate-900 dark:text-white">Voz Juvenil</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Control y propuesta</p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </SectionReveal>

      <RiverWaveDivider />

      {/* Directorio de Consejeros */}
      <SectionReveal
        id="consejeros"
        className="py-16 border-t border-slate-200/80 dark:border-slate-800/80"
      >
        <div className="mx-auto max-w-[1360px] px-4 sm:px-6 lg:px-8 space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                Mesa Directiva y Plenaria
              </span>
              <h2 className="font-display mt-1.5 text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white text-balance">
                Directorio de Consejeros de Juventud
              </h2>
              <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
                Explora la ficha completa, logros, metas, asistencias y apoya la gestión con tu corazón ciudadano.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:flex lg:flex-wrap items-center gap-3">
              <div className="relative sm:col-span-2 lg:w-64">
                <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={searchText}
                  onChange={(e) => setSearchText(e.target.value)}
                  placeholder="Buscar nombre, cargo o comisión..."
                  className="cmj-input cmj-input-with-icon"
                />
              </div>
              <select
                value={roleFilter}
                onChange={(e) => setRoleFilter(e.target.value)}
                aria-label="Filtrar por cargo"
                className="cmj-input sm:w-auto lg:w-44"
              >
                <option value="todos">Todos los cargos</option>
                <option value="mesa">Solo Mesa Directiva</option>
                <option value="Presidente">Presidente</option>
                <option value="Vicepresidente">Vicepresidente</option>
                <option value="Secretario">Secretario</option>
                <option value="Consejero Departamental">Consejero Departamental</option>
                <option value="Consejero">Consejero</option>
              </select>
              <select
                value={commissionFilter}
                onChange={(e) => setCommissionFilter(e.target.value)}
                aria-label="Filtrar por comisión"
                className="cmj-input sm:w-auto lg:w-48"
              >
                <option value="todas">Todas las comisiones</option>
                <option value="sin_comision">Sin comisión asignada</option>
                {commissions.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <select
                value={affiliationFilter}
                onChange={(e) => setAffiliationFilter(e.target.value)}
                aria-label="Filtrar por filiación"
                className="cmj-input sm:w-auto lg:w-44"
              >
                <option value="todas">Todas las filiaciones</option>
                <option value="partido">Partido político</option>
                <option value="fundacion">Fundación / Organización</option>
                <option value="independiente">Independiente</option>
              </select>
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as 'orden' | 'mas_apoyados' | 'nombre')}
                aria-label="Ordenar consejeros"
                className="cmj-input sm:w-auto lg:w-44 !border-emerald-300/80 dark:!border-emerald-800 !bg-emerald-50/50 dark:!bg-emerald-950/30 font-semibold text-emerald-900 dark:text-emerald-200"
              >
                <option value="orden">Orden institucional</option>
                <option value="mas_apoyados">Más apoyados</option>
                <option value="nombre">Nombre (A–Z)</option>
              </select>

              <div
                role="group"
                aria-label="Cambiar vista del directorio"
                className="inline-flex items-center gap-1.5 p-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shrink-0"
              >
                <button
                  type="button"
                  onClick={() => setViewMode('grid')}
                  aria-pressed={viewMode === 'grid'}
                  className={`min-h-[38px] inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    viewMode === 'grid'
                      ? 'bg-[var(--cmj-accent)] text-[var(--cmj-accent-contrast)] shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <LayoutGrid className="h-3.5 w-3.5 shrink-0" />
                  <span>Tarjetas</span>
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode('list')}
                  aria-pressed={viewMode === 'list'}
                  className={`min-h-[38px] inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    viewMode === 'list'
                      ? 'bg-[var(--cmj-accent)] text-[var(--cmj-accent-contrast)] shadow-xs'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <List className="h-3.5 w-3.5 shrink-0" />
                  <span>Lista</span>
                </button>
              </div>
            </div>
          </div>

          {filteredCouncilors.length === 0 ? (
            <EmptyState
              title="No se encontraron consejeros con esos filtros"
              description="Ajusta los filtros de búsqueda o registra consejeros desde el portal privado."
              actionLabel={isAuthenticated ? 'Gestionar consejeros' : undefined}
              onAction={isAuthenticated ? onEnterPrivatePortal : undefined}
            />
          ) : viewMode === 'list' ? (
            <div className="space-y-3">
              {filteredCouncilors.map((c) => {
                const affLabel = formatAffiliationLabel(c.affiliationType);
                const igHref = buildSocialHref(c.instagram, 'instagram');
                const fbHref = buildSocialHref(c.facebook, 'facebook');
                const isBoard = ['Presidente', 'Vicepresidente', 'Secretario'].includes(c.roleLabel);
                const commAccent =
                  commissions.find((cm) => cm.id === c.commissionId)?.accentColor || '#047857';
                const cardHearts = getHeartCount(c);
                const cardHearted = isHeartedByMe(c);
                const isSelfCard = Boolean(viewerUid && viewerUid === c.uid);

                return (
                  <div
                    key={c.id}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:border-emerald-400 dark:hover:border-emerald-700 transition-colors"
                  >
                    <div className="flex items-start sm:items-center gap-4 min-w-0 flex-1">
                      <div className="shrink-0">
                        <AvatarBadge
                          name={c.fullName}
                          photoUrl={c.photoUrl}
                          thumbUrl={c.photoThumbUrl}
                          mediumUrl={c.photoMediumUrl}
                          accentColor={commAccent}
                          statusIndicator={c.active ? 'active' : 'inactive'}
                          size="lg"
                        />
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                          <span
                            className={`font-bold uppercase tracking-wider ${
                              c.roleLabel === 'Consejero Departamental'
                                ? 'text-amber-700 dark:text-amber-400'
                                : isBoard
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-blue-600 dark:text-cyan-400'
                            }`}
                          >
                            {c.roleLabel}
                          </span>
                          <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                          <span className="font-medium text-slate-600 dark:text-slate-300 truncate">
                            {c.commissionName || 'Sin comisión asignada'}
                          </span>
                          {(affLabel || c.affiliationName) && (
                            <>
                              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                              <span className="text-slate-500 dark:text-slate-400 truncate">
                                {affLabel || 'Representación'}
                                {c.affiliationName ? ` (${c.affiliationName})` : ''}
                              </span>
                            </>
                          )}
                        </div>

                        <h3 className="text-base font-extrabold text-slate-900 dark:text-white flex flex-wrap items-center gap-1.5">
                          <span className="break-words">{c.fullName}</span>
                          {c.verificado && <VerifiedBadge size="sm" />}
                        </h3>

                        {c.bio && (
                          <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 max-w-2xl">
                            {c.bio}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2.5 lg:justify-end shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 border-slate-100 dark:border-slate-800">
                      <HeartSupportButton
                        councilorUid={c.uid || c.id}
                        councilorName={c.fullName}
                        count={cardHearts}
                        hearted={cardHearted}
                        isSelf={isSelfCard}
                        canInteract={canInteract}
                        variant="compact"
                        onOpenCitizenAuth={onOpenCitizenAuth}
                        onOpenAuth={onOpenAuth}
                        onToggleResult={(res) => onHeartChange?.(res)}
                      />

                      {(igHref || fbHref) && (
                        <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 px-1">
                          {igHref && (
                            <a
                              href={igHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`Instagram de ${c.fullName}`}
                              className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white"
                            >
                              <ExternalLink className="h-3 w-3 shrink-0" />
                              <span>IG</span>
                            </a>
                          )}
                          {fbHref && (
                            <a
                              href={fbHref}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`Facebook de ${c.fullName}`}
                              className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white"
                            >
                              <ExternalLink className="h-3 w-3 shrink-0" />
                              <span>FB</span>
                            </a>
                          )}
                        </div>
                      )}

                      {onContactCouncilor && (
                        <button
                          type="button"
                          onClick={() => onContactCouncilor(c)}
                          className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-emerald-500 hover:text-emerald-700 dark:hover:text-emerald-300 cursor-pointer transition-colors whitespace-nowrap"
                        >
                          <MessageSquareText className="h-3.5 w-3.5 shrink-0" />
                          <span>Contactar</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => openCouncilorProfile(c)}
                        className="min-h-[40px] inline-flex items-center gap-1 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 px-3.5 py-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 shrink-0 cursor-pointer transition-colors whitespace-nowrap"
                      >
                        <span>Ver ficha</span>
                        <ArrowUpRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
              {filteredCouncilors.map((c) => {
                const affLabel = formatAffiliationLabel(c.affiliationType);
                const igHref = buildSocialHref(c.instagram, 'instagram');
                const fbHref = buildSocialHref(c.facebook, 'facebook');
                const isBoard = ['Presidente', 'Vicepresidente', 'Secretario'].includes(c.roleLabel);
                const commAccent =
                  commissions.find((cm) => cm.id === c.commissionId)?.accentColor || '#047857';
                const cardHearts = getHeartCount(c);
                const cardHearted = isHeartedByMe(c);
                const isSelfCard = Boolean(viewerUid && viewerUid === c.uid);

                return (
                  <TiltCard
                    key={c.id}
                    className="group relative rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden flex flex-col hover:border-emerald-400 dark:hover:border-emerald-700 hover:shadow-xl transition-all"
                  >
                    {/* Franja superior institucional por comisión */}
                    <div
                      aria-hidden="true"
                      className="h-1.5 w-full"
                      style={{
                        background: `linear-gradient(90deg, ${commAccent}, var(--cmj-accent), var(--cmj-tolima))`,
                      }}
                    />

                    <div className="p-6 flex-1 flex flex-col gap-4">
                      <div className="flex items-start gap-4">
                        <div className="shrink-0 ring-2 ring-emerald-500/15 dark:ring-emerald-400/20 rounded-full p-0.5">
                          <AvatarBadge
                            name={c.fullName}
                            photoUrl={c.photoUrl}
                            thumbUrl={c.photoThumbUrl}
                            mediumUrl={c.photoMediumUrl}
                            accentColor={commAccent}
                            statusIndicator={c.active ? 'active' : 'inactive'}
                            size="xl"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <p
                            className={`text-[11px] font-bold uppercase tracking-wider ${
                              c.roleLabel === 'Consejero Departamental'
                                ? 'text-amber-700 dark:text-amber-400'
                                : isBoard
                                  ? 'text-emerald-700 dark:text-emerald-400'
                                  : 'text-blue-600 dark:text-cyan-400'
                            }`}
                          >
                            {c.roleLabel}
                          </p>
                          <h3 className="font-display mt-0.5 text-base font-extrabold text-slate-900 dark:text-white leading-snug text-balance flex flex-wrap items-center gap-1.5">
                            <span className="break-words">{c.fullName}</span>
                            {c.verificado && <VerifiedBadge size="sm" />}
                          </h3>
                          <p className="mt-1 text-xs font-medium text-slate-600 dark:text-slate-300 line-clamp-2">
                            {c.commissionName || 'Sin comisión asignada'}
                          </p>
                        </div>
                      </div>

                      {(affLabel || c.affiliationName) && (
                        <div className="text-xs text-slate-600 dark:text-slate-300 border-t border-slate-100 dark:border-slate-800/80 pt-3">
                          <span className="font-semibold text-slate-900 dark:text-white">
                            {affLabel || 'Curul / Filiación'}
                          </span>
                          {c.affiliationName ? ` · ${c.affiliationName}` : ''}
                        </div>
                      )}

                      {c.bio && (
                        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-3">
                          {c.bio}
                        </p>
                      )}

                      {/* Footer tarjeta: corazón, redes, contactar y ver ficha */}
                      <div className="mt-auto pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col gap-3 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <HeartSupportButton
                            councilorUid={c.uid || c.id}
                            councilorName={c.fullName}
                            count={cardHearts}
                            hearted={cardHearted}
                            isSelf={isSelfCard}
                            canInteract={canInteract}
                            variant="compact"
                            onOpenCitizenAuth={onOpenCitizenAuth}
                            onOpenAuth={onOpenAuth}
                            onToggleResult={(res) => onHeartChange?.(res)}
                          />
                          {(igHref || fbHref) && (
                            <div className="flex items-center gap-2.5 text-slate-500 dark:text-slate-400">
                              {igHref && (
                                <a
                                  href={igHref}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  aria-label={`Instagram de ${c.fullName}`}
                                  title="Instagram"
                                  className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white"
                                >
                                  <ExternalLink className="h-3 w-3 shrink-0" />
                                  <span>Instagram</span>
                                </a>
                              )}
                              {fbHref && (
                                <a
                                  href={fbHref}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  aria-label={`Facebook de ${c.fullName}`}
                                  title="Facebook"
                                  className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white"
                                >
                                  <ExternalLink className="h-3 w-3 shrink-0" />
                                  <span>Facebook</span>
                                </a>
                              )}
                            </div>
                          )}
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                          {onContactCouncilor ? (
                            <button
                              type="button"
                              onClick={() => onContactCouncilor(c)}
                              className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-800/70 px-3 py-1.5 font-semibold text-slate-700 dark:text-slate-200 hover:border-emerald-500 hover:text-emerald-700 dark:hover:text-emerald-300 cursor-pointer transition-colors whitespace-nowrap"
                            >
                              <MessageSquareText className="h-3.5 w-3.5 shrink-0" />
                              <span>Contactar</span>
                            </button>
                          ) : (
                            <div />
                          )}

                          <button
                            type="button"
                            onClick={() => openCouncilorProfile(c)}
                            className="min-h-[40px] inline-flex items-center justify-center gap-1 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 px-3 py-1.5 font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/60 cursor-pointer transition-colors whitespace-nowrap"
                          >
                            <span>Ver ficha</span>
                            <ArrowUpRight className="h-3.5 w-3.5 shrink-0" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </TiltCard>
                );
              })}
            </div>
          )}
        </div>
      </SectionReveal>

      {/* Las 5 Comisiones */}
      <SectionReveal
        id="comisiones"
        className="py-16 border-t border-slate-200/80 dark:border-slate-800/80"
      >
        <div className="mx-auto max-w-[1360px] px-4 sm:px-6 lg:px-8 space-y-6">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              Estructura Operativa
            </span>
            <h2 className="font-display mt-1.5 text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white text-balance">
              Las 5 Comisiones del CMJ Flandes
            </h2>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
              Selecciona una comisión para ver su plan de trabajo e integrantes asignados.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {commissions
              .slice()
              .sort((a, b) => a.number - b.number)
              .map((comm) => {
                const membersCount = councilors.filter((u) => u.commissionId === comm.id).length;
                return (
                  <TiltCard
                    key={comm.id}
                    onClick={() => setSelectedCommission(comm)}
                    className="group rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden flex flex-col hover:border-emerald-400 dark:hover:border-emerald-700 hover:shadow-lg transition-all cursor-pointer"
                  >
                    <div className="relative h-36 bg-slate-100 dark:bg-slate-800/80 overflow-hidden">
                      {comm.coverUrl ? (
                        <img
                          src={comm.coverUrl}
                          alt={comm.name}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      ) : (
                        <div
                          className="h-full w-full flex items-center justify-between p-5 text-white"
                          style={{
                            background: `linear-gradient(135deg, ${comm.accentColor || '#047857'}, #0f172a)`,
                          }}
                        >
                          <div className="h-11 w-11 rounded-2xl bg-white/15 backdrop-blur-sm flex items-center justify-center">
                            <CommissionIcon name={comm.iconName} />
                          </div>
                          <span className="font-mono-num text-3xl font-extrabold opacity-25">
                            0{comm.number}
                          </span>
                        </div>
                      )}
                    </div>
                    <div className="p-5 flex-1 flex flex-col gap-2.5">
                      <h3 className="text-base font-bold text-slate-900 dark:text-white group-hover:text-emerald-700 dark:group-hover:text-emerald-400 transition-colors">
                        {comm.name}
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed flex-1 line-clamp-3">
                        {comm.description}
                      </p>
                      <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className="text-slate-500 dark:text-slate-400">
                          Coordina:{' '}
                          <strong className="text-slate-800 dark:text-slate-200">
                            {comm.coordinatorName || 'Por asignar'}
                          </strong>
                        </span>
                        <span className="font-mono-num text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 shrink-0">
                          {membersCount} {membersCount === 1 ? 'integrante' : 'integrantes'}
                        </span>
                      </div>
                    </div>
                  </TiltCard>
                );
              })}
          </div>
        </div>
      </SectionReveal>

      {/* Modal Perfil Completo del Consejero */}
      {selectedCouncilor && (
        <CouncilorProfileModal
          councilor={selectedCouncilor}
          commissions={commissions}
          initialHeartCount={getHeartCount(selectedCouncilor)}
          initialHearted={isHeartedByMe(selectedCouncilor)}
          viewerUid={viewerUid}
          canInteract={canInteract}
          onOpenCitizenAuth={onOpenCitizenAuth}
          onOpenAuth={onOpenAuth}
          onClose={closeCouncilorProfile}
          onHeartChange={(res) => onHeartChange?.(res)}
          onContactCouncilor={onContactCouncilor}
        />
      )}

      {/* Modal Perfil Público de Comisión */}
      {selectedCommission && (() => {
        const commMembers = councilors.filter(
          (u) => u.active && u.commissionId === selectedCommission.id
        );
        const commPublicActas = actas.filter(
          (a) => a.commissionId === selectedCommission.id && isActaVisiblePublicly(a)
        );
        const commPublicDocs = documents.filter(
          (d) =>
            d.commissionId === selectedCommission.id &&
            d.visibility === 'publico' &&
            d.status !== 'papelera'
        );
        const commGoals = selectedCommission.goals || [];
        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Perfil público de ${selectedCommission.name}`}
            className="fixed inset-0 z-50 flex items-stretch sm:items-center justify-center bg-slate-950/75 backdrop-blur-sm p-0 sm:p-4"
            onClick={() => setSelectedCommission(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full sm:max-w-3xl h-[100dvh] sm:h-auto sm:max-h-[90dvh] overflow-y-auto rounded-none sm:rounded-3xl border-0 sm:border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-7 pb-safe-bottom shadow-2xl space-y-6"
            >
              <div className="flex items-start justify-between gap-4 border-b border-slate-100 dark:border-slate-800 pb-4">
                <div>
                  <p className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                    Perfil Público de Comisión · 0{selectedCommission.number}
                  </p>
                  <h3 className="mt-1 text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white text-balance">
                    {selectedCommission.name}
                  </h3>
                  <p className="mt-1.5 text-xs text-slate-500">
                    Coordinación:{' '}
                    <strong className="text-slate-800 dark:text-slate-200">
                      {selectedCommission.coordinatorName || 'Por asignar'}
                    </strong>{' '}
                    · <span className="font-mono-num">{commMembers.length}</span> integrante(s)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedCommission(null)}
                  aria-label="Cerrar comisión"
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="space-y-3">
                {selectedCommission.objective && (
                  <div className="space-y-1">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                      Objetivo General
                    </h4>
                    <p className="text-sm text-slate-800 dark:text-slate-100 leading-relaxed">
                      {selectedCommission.objective}
                    </p>
                  </div>
                )}

                <div className="space-y-1">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Objeto Temático
                  </h4>
                  <p className="text-sm text-slate-700 dark:text-slate-200 leading-relaxed">
                    {selectedCommission.description}
                  </p>
                </div>
              </div>

              {selectedCommission.workPlanSummary && (
                <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4 space-y-1.5">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Plan de Acción Vigente
                  </h4>
                  <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-wrap">
                    {selectedCommission.workPlanSummary}
                  </p>
                </div>
              )}

              {commGoals.length > 0 && (
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 inline-flex items-center gap-1.5">
                      <Target className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                      Metas de la Comisión
                    </h4>
                    <span className="text-[11px] font-mono-num text-slate-500">
                      {commGoals.filter((g) => g.status === 'completada').length} de {commGoals.length} cumplidas
                    </span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {commGoals.map((goal) => {
                      const statusLabel =
                        goal.status === 'completada'
                          ? 'Completada'
                          : goal.status === 'en_curso'
                            ? 'En curso'
                            : 'Pendiente';
                      const pct = Math.max(0, Math.min(100, Number(goal.progress) || 0));
                      return (
                        <div
                          key={goal.id}
                          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3.5 space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-xs font-bold text-slate-900 dark:text-white leading-snug">
                              {goal.title}
                            </p>
                            <span className="font-mono-num text-xs font-extrabold text-emerald-700 dark:text-emerald-400 shrink-0">
                              {pct}%
                            </span>
                          </div>
                          <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                            <div
                              className="h-full rounded-full transition-all duration-300"
                              style={{
                                width: `${pct}%`,
                                backgroundColor: selectedCommission.accentColor || '#047857',
                              }}
                            />
                          </div>
                          <p className="text-[11px] text-slate-500 font-mono-num">
                            {statusLabel}
                            {goal.dueDate ? ` · Plazo ${goal.dueDate}` : ''}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="space-y-2.5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Integrantes asignados ({commMembers.length})
                </h4>
                {commMembers.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Aún no hay consejeros asignados a esta comisión.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {commMembers.map((member) => (
                      <button
                        key={member.id}
                        type="button"
                        onClick={() => {
                          setSelectedCommission(null);
                          openCouncilorProfile(member);
                        }}
                        className="w-full flex items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 p-3 text-left hover:border-emerald-400 transition-colors cursor-pointer"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <AvatarBadge
                            name={member.fullName}
                            photoUrl={member.photoUrl}
                            thumbUrl={member.photoThumbUrl}
                            mediumUrl={member.photoMediumUrl}
                            accentColor={selectedCommission.accentColor}
                            statusIndicator={member.active ? 'active' : 'inactive'}
                            size="sm"
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                              {member.fullName}
                            </p>
                            <p className="text-[11px] text-slate-500 truncate">
                              {member.roleLabel}
                            </p>
                          </div>
                        </div>
                        <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 shrink-0">
                          Ver ficha →
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {/* Actas públicas vinculadas */}
              <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Actas públicas de esta comisión ({commPublicActas.length})
                  </h4>
                  {commPublicActas.length > 0 && (
                    <a
                      href="#documentos"
                      onClick={() => setSelectedCommission(null)}
                      className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline"
                    >
                      Ir a Transparencia →
                    </a>
                  )}
                </div>
                {commPublicActas.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Aún no hay actas públicas asociadas a esta comisión.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {commPublicActas.map((actaItem) => (
                      <div
                        key={actaItem.id}
                        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <p className="font-mono-num text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                            {actaItem.consecutive} · {actaItem.meetingDate}
                          </p>
                          <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                            {actaItem.title}
                          </p>
                        </div>
                        {actaItem.scannedPdfUrl ? (
                          <a
                            href={actaItem.scannedPdfUrl}
                            download={actaItem.scannedPdfName || `${actaItem.consecutive}.pdf`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[34px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 shrink-0 whitespace-nowrap"
                          >
                            <Download className="h-3.5 w-3.5" /> Descargar PDF
                          </a>
                        ) : (
                          <button
                            type="button"
                            onClick={async () => {
                              const { downloadActaPdf } = await import('../../lib/actaDocxExport');
                              await downloadActaPdf({
                                acta: actaItem,
                                commissionName: selectedCommission.name,
                                attendanceList: [],
                                votes: [],
                                publicCouncilors: councilors,
                                commissions,
                              });
                            }}
                            className="min-h-[34px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 cursor-pointer shrink-0 whitespace-nowrap"
                          >
                            <Download className="h-3.5 w-3.5" /> Descargar PDF
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Documentos públicos vinculados */}
              <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                  Documentos públicos vinculados ({commPublicDocs.length})
                </h4>
                {commPublicDocs.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No hay documentos públicos vinculados a esta comisión todavía.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {commPublicDocs.map((doc) => (
                      <div
                        key={doc.id}
                        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2.5 min-w-0">
                          <FileText className="h-4 w-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                              {doc.title}
                            </p>
                            <p className="text-[11px] text-slate-500 truncate">
                              {doc.category} · {doc.version}
                            </p>
                          </div>
                        </div>
                        <a
                          href={doc.fileUrl}
                          download={doc.fileName || true}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[34px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:border-emerald-500 shrink-0 whitespace-nowrap"
                        >
                          <Download className="h-3.5 w-3.5" /> Descargar
                        </a>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </>
  );
}
