import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  BookOpenCheck,
  Briefcase,
  Calendar,
  ChevronDown,
  Eye,
  FileCheck2,
  Home,
  Images,
  Layers,
  LayoutDashboard,
  Lock,
  MapPin,
  Megaphone,
  Menu,
  MessageSquareText,
  Moon,
  Newspaper,
  Sparkles,
  Sun,
  UserCheck,
  Users,
  Vote,
  X,
} from 'lucide-react';
import { citizenApiRequest } from '../../lib/citizenApiClient';
import { soundSystem } from '../../lib/soundSystem';
import { useAppUpdate } from '../../lib/updateManager';
import { FestiveSoundToggleButton, ThemeAmbientLayer } from '../theme/ThemeBackdrop';
import { usePortalTheme } from '../theme/ThemeProvider';
import type {
  ActaEngagementSummary,
  CallOrSurvey,
  CitizenAccount,
  CitizenPortalConfig,
  CitizenRecipientOption,
  Commission,
  GalleryAlbum,
  GalleryItem,
  HeartToggleResponse,
  NewsEvent,
  ParticipatoryBudgetSummary,
  PortalActa,
  PortalDocument,
  PortalSettings,
  PublicCalendarEvent,
  PublicCouncilor,
  PublicDepartamentalBundle,
  PublicIdeaItem,
  PublicSection,
  PublicTransparencyMetrics,
  PublicVoteSummary,
  YouthCollective,
  YouthOpportunity,
} from '../../types/cmj';
import { BrandLogo } from '../BrandLogo';
import { CitizenAuthModal } from '../citizen/CitizenAuthModal';
import { CitizenWorkspaceModal } from '../citizen/CitizenWorkspaceModal';
import { LiteModeToggleButton, OfflineIndicator, PWAInstallButton } from '../PWAInstallButton';
import { HeaderUpdateIndicator } from '../PWAUpdatePrompt';
import { SoundControlButton } from '../SoundControlButton';
import { DataPolicyModal } from './DataPolicyModal';
import { PublicDocShareModal } from './PublicDocShareModal';
import { HeroBannerSection, IdentityAndDirectorySection } from './PublicSections';
import { PublicMediaAndCivic } from './PublicMediaAndCivic';
import { PublicTransparencySection } from './PublicTransparencySection';
import { YouthAssistantDrawer } from './YouthAssistantDrawer';
import { OpportunitiesAndVolunteerSection } from './participation/OpportunitiesAndVolunteerSection';
import { ParticipatoryBudgetWidget } from './participation/ParticipatoryBudgetWidget';
import { PublicIdeasBankSection } from './participation/PublicIdeasBankSection';
import { UnderstandCmjGuideModal } from './participation/UnderstandCmjGuideModal';
import { YouthCollectivesSection } from './participation/YouthCollectivesSection';
import { YouthStoriesStrip } from './participation/YouthStoriesStrip';

const INICIO_SUBMENU_GROUPS: Array<{
  title: string;
  items: Array<{
    id: PublicSection;
    label: string;
    desc: string;
    Icon: React.ComponentType<{ className?: string }>;
  }>;
}> = [
  {
    title: 'Institucional',
    items: [
      { id: 'quienes_somos', label: '¿Qué es el CMJ?', desc: 'Leyes 1622 y 1885', Icon: BookOpenCheck },
      { id: 'consejeros', label: 'Consejeros CMJ', desc: 'Directorio y Carnet QR', Icon: Users },
      { id: 'comisiones', label: 'Las 5 Comisiones', desc: 'Mesas temáticas activas', Icon: Layers },
      { id: 'convocatorias', label: 'Convocatorias', desc: 'Encuestas y sondeos', Icon: Megaphone },
    ],
  },
  {
    title: 'Participación Juvenil',
    items: [
      { id: 'participacion', label: 'Participación Viva', desc: 'Presupuesto, Ideas y Colectivos', Icon: Vote },
      { id: 'oportunidades', label: 'Oportunidades', desc: 'Becas, SENA y servicio social', Icon: Briefcase },
      { id: 'calendario', label: 'Calendario Público', desc: 'Sesiones y archivo .ics', Icon: Calendar },
      { id: 'contacto', label: 'Buzón y Contacto', desc: 'PQRS y Canal Ciudadano', Icon: MessageSquareText },
    ],
  },
  {
    title: 'Transparencia y Medios',
    items: [
      { id: 'transparencia', label: 'Resultados y Votos', desc: 'Asistencia, metas y escrutinio', Icon: BarChart3 },
      { id: 'documentos', label: 'Actas y Certificados', desc: 'Archivo SHA-256 y QR', Icon: FileCheck2 },
      { id: 'noticias', label: 'Noticias y Eventos', desc: 'Crónicas y comunicados', Icon: Newspaper },
      { id: 'galeria', label: 'Galería Multimedia', desc: 'Fotos, videos y audios', Icon: Images },
    ],
  },
];

const ALL_SECTION_ITEMS: { id: PublicSection; label: string }[] = [
  { id: 'inicio', label: 'Inicio' },
  { id: 'quienes_somos', label: '¿Qué es el CMJ?' },
  { id: 'consejeros', label: 'Consejeros' },
  { id: 'comisiones', label: 'Las 5 Comisiones' },
  { id: 'participacion', label: 'Presupuesto, Ideas y Colectivos' },
  { id: 'oportunidades', label: 'Oportunidades y Voluntariado' },
  { id: 'transparencia', label: 'Resultados y Votaciones' },
  { id: 'noticias', label: 'Noticias y Eventos' },
  { id: 'galeria', label: 'Galería Multimedia' },
  { id: 'documentos', label: 'Transparencia y Actas' },
  { id: 'convocatorias', label: 'Convocatorias y Encuestas' },
  { id: 'calendario', label: 'Calendario Público' },
  { id: 'contacto', label: 'Buzón y Contacto' },
];

export function PublicPortal({
  settings,
  commissions,
  councilors,
  newsEvents,
  galleryItems,
  galleryAlbums = [],
  documents,
  actas = [],
  actaEngagementMap = {},
  publicDepartamental = { proposals: [], oversight: [], reports: [] },
  callsSurveys,
  publicVotes = [],
  publicIdeas = [],
  publicCalendarEvents = [],
  participatoryBudgetSummary = {
    totalVotes: 0,
    averages: { deporte: 0, cultura: 0, empleo: 0, ambiente: 0, educacion: 0, saludMental: 0 },
  },
  youthCollectives = [],
  youthOpportunities = [],
  volunteerVerifiedCount = 0,
  transparencyMetrics = null,
  offlineCivicQueueCount = 0,
  onRefreshPublicState,
  initialVerifyCertCode = '',
  initialVerifyActaCode = '',
  heartCounts = {},
  myHeartedUids = [],
  viewerUid = null,
  onHeartChange,
  isAuthenticated,
  darkMode,
  onToggleDarkMode,
  onOpenAuth,
  onCitizenAuthChange,
  onEnterPrivatePortal,
  externalCitizenAuthTrigger = 0,
}: {
  settings: PortalSettings;
  commissions: Commission[];
  councilors: PublicCouncilor[];
  newsEvents: NewsEvent[];
  galleryItems: GalleryItem[];
  galleryAlbums?: GalleryAlbum[];
  documents: PortalDocument[];
  actas?: PortalActa[];
  actaEngagementMap?: Record<string, ActaEngagementSummary>;
  publicDepartamental?: PublicDepartamentalBundle;
  callsSurveys: CallOrSurvey[];
  publicVotes?: PublicVoteSummary[];
  publicIdeas?: PublicIdeaItem[];
  publicCalendarEvents?: PublicCalendarEvent[];
  participatoryBudgetSummary?: ParticipatoryBudgetSummary;
  youthCollectives?: YouthCollective[];
  youthOpportunities?: YouthOpportunity[];
  volunteerVerifiedCount?: number;
  transparencyMetrics?: PublicTransparencyMetrics | null;
  offlineCivicQueueCount?: number;
  onRefreshPublicState?: () => void;
  initialVerifyCertCode?: string;
  initialVerifyActaCode?: string;
  heartCounts?: Record<string, number>;
  myHeartedUids?: string[];
  viewerUid?: string | null;
  onHeartChange?: (res: HeartToggleResponse) => void;
  isAuthenticated: boolean;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onOpenAuth: () => void;
  onCitizenAuthChange?: () => void;
  onEnterPrivatePortal: () => void;
  externalCitizenAuthTrigger?: number;
}) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [inicioMenuOpen, setInicioMenuOpen] = useState(false);
  const inicioMenuRef = useRef<HTMLDivElement | null>(null);
  const [guideModalOpen, setGuideModalOpen] = useState(false);
  const [citizenAccount, setCitizenAccount] = useState<CitizenAccount | null>(null);
  const [citizenConfig, setCitizenConfig] = useState<Partial<CitizenPortalConfig> | null>(null);
  const [citizenRecipients, setCitizenRecipients] = useState<CitizenRecipientOption[]>([]);
  const [citizenAuthMode, setCitizenAuthMode] = useState<'login' | 'register' | null>(null);
  const [citizenWorkspaceTab, setCitizenWorkspaceTab] = useState<'mensajes' | 'perfil' | 'nuevo' | null>(null);
  const [contactCouncilor, setContactCouncilor] = useState<PublicCouncilor | null>(null);
  const [dataPolicyOpen, setDataPolicyOpen] = useState(false);
  const [unknownPath, setUnknownPath] = useState<string>(() => {
    if (typeof window === 'undefined') return '';
    const path = window.location.pathname || '/';
    if (
      path === '/' ||
      path === '/index.html' ||
      /^\/verificar\/[^/]+$/i.test(path)
    ) {
      return '';
    }
    return path;
  });

  useEffect(() => {
    if (externalCitizenAuthTrigger > 0) {
      setCitizenAuthMode('login');
    }
  }, [externalCitizenAuthTrigger]);

  const loadCitizenContext = useCallback(async () => {
    try {
      const cfg = await citizenApiRequest<{
        config?: Partial<CitizenPortalConfig>;
        recipients?: CitizenRecipientOption[];
      }>('/api/public/citizen-config');
      if (cfg.config) setCitizenConfig(cfg.config);
      if (Array.isArray(cfg.recipients)) setCitizenRecipients(cfg.recipients);
    } catch {
      // keep silent if config not ready yet
    }

    try {
      const me = await citizenApiRequest<{ citizen?: CitizenAccount | null }>('/api/citizen/me');
      setCitizenAccount(me.citizen || null);
      if (me.citizen) onCitizenAuthChange?.();
    } catch {
      setCitizenAccount(null);
    }
  }, [onCitizenAuthChange]);

  useEffect(() => {
    void loadCitizenContext();
  }, [loadCitizenContext]);

  const canInteract = Boolean(isAuthenticated || citizenAccount);

  useEffect(() => {
    if (!initialVerifyCertCode) return;
    const timer = window.setTimeout(() => {
      const el =
        document.getElementById('verificador-certificados') ||
        document.getElementById('transparencia');
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [initialVerifyCertCode]);

  useEffect(() => {
    if (!initialVerifyActaCode) return;
    const timer = window.setTimeout(() => {
      const el =
        document.getElementById('verificador-actas-cmj') ||
        document.getElementById('documentos');
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [initialVerifyActaCode]);

  const { resolvedTheme, previewThemeId, setPreviewThemeId } = usePortalTheme();
  const { version: currentVersion, openChangelog } = useAppUpdate();

  useEffect(() => {
    if (!inicioMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setInicioMenuOpen(false);
    };
    const onPointerDown = (e: MouseEvent) => {
      if (inicioMenuRef.current && !inicioMenuRef.current.contains(e.target as Node)) {
        setInicioMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    document.addEventListener('mousedown', onPointerDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('mousedown', onPointerDown);
    };
  }, [inicioMenuOpen]);

  const scrollToSection = (sectionId: PublicSection) => {
    setMobileMenuOpen(false);
    setInicioMenuOpen(false);
    soundSystem.play('tabSwitch');
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleContactCouncilor = (councilor: PublicCouncilor) => {
    setContactCouncilor(councilor);
    scrollToSection('contacto');
  };

  const publicDeptCount =
    publicDepartamental.proposals.length +
    publicDepartamental.oversight.length +
    publicDepartamental.reports.length;

  const nowIso = new Date().toISOString();
  const visiblePublicActasCount = actas.filter(
    (a) =>
      a.publicVisibility === 'publicado' ||
      (a.publicVisibility === 'programado' &&
        Boolean(a.publicPublishAt) &&
        a.publicPublishAt! <= nowIso)
  ).length;

  const publishedCount =
    newsEvents.filter((n) => n.status === 'publicado').length +
    documents.filter((d) => d.visibility === 'publico').length +
    visiblePublicActasCount +
    publicDeptCount;
  const openCallsCount = callsSurveys.filter((c) => c.status === 'abierta').length;

  const showBanner =
    resolvedTheme.themeId !== 'default' || Boolean(resolvedTheme.ribbonText);
  const bannerLabel = resolvedTheme.ribbonText || resolvedTheme.greeting;
  const countdownText =
    settings.showThemeCountdown !== false &&
    resolvedTheme.daysUntilEvent !== null &&
    resolvedTheme.daysUntilEvent !== undefined
      ? resolvedTheme.daysUntilEvent === 0
        ? 'Hoy'
        : resolvedTheme.daysUntilEvent === 1
        ? 'Falta 1 día'
        : `Faltan ${resolvedTheme.daysUntilEvent} días`
      : null;

  return (
    <div className="relative min-h-screen overflow-x-clip bg-[var(--cmj-bg)] text-[var(--cmj-text)] transition-colors duration-300">
      <ThemeAmbientLayer />

      {previewThemeId && (
        <div className="sticky top-0 z-50 bg-amber-500 text-slate-950 px-4 py-2 text-xs font-bold flex flex-wrap items-center justify-center gap-3 shadow-sm">
          <span className="inline-flex items-center gap-1.5">
            <Eye className="h-3.5 w-3.5" />
            Vista previa de tema (sin publicar): {resolvedTheme.name}
          </span>
          <button
            type="button"
            onClick={() => setPreviewThemeId(null)}
            className="rounded-lg bg-slate-950 text-white px-2.5 py-1 text-[11px] font-semibold hover:opacity-90 cursor-pointer"
          >
            Salir de vista previa
          </button>
        </div>
      )}

      {showBanner && (
        <div
          style={{
            backgroundColor: 'var(--cmj-banner-bg)',
            color: 'var(--cmj-banner-text)',
          }}
          className="relative overflow-hidden px-4 py-2 text-center text-xs font-semibold border-b border-black/10 dark:border-white/10"
        >
          {resolvedTheme.bannerImageUrl && (
            <img
              src={resolvedTheme.bannerImageUrl}
              alt=""
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 h-full w-full object-cover opacity-20"
            />
          )}
          <div className="relative z-10 mx-auto max-w-[1360px] flex flex-wrap items-center justify-center gap-2.5">
            <span className="inline-flex items-center gap-1.5">
              {resolvedTheme.emoji ? (
                <span aria-hidden="true">{resolvedTheme.emoji}</span>
              ) : (
                <Sparkles className="h-3.5 w-3.5" />
              )}
              <span>{bannerLabel}</span>
            </span>
            {countdownText && (
              <span className="font-mono-num rounded-md bg-black/15 px-2 py-0.5 text-[11px] font-bold">
                {countdownText}
              </span>
            )}
            <FestiveSoundToggleButton />
          </div>
        </div>
      )}

      {/* Barra de navegación de 3 zonas ordenada, sin solapamientos y adaptable a claro/oscuro */}
      <header className="sticky top-0 z-40 border-b border-[var(--cmj-border)] cmj-glass">
        <div className="h-0.5 w-full cmj-tricolor-hairline opacity-90" aria-hidden="true" />
        <div className="mx-auto max-w-[1360px] px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          {/* Zona izquierda: Marca */}
          <button
            type="button"
            onClick={() => scrollToSection('inicio')}
            className="flex items-center gap-3 text-left cursor-pointer shrink-0 whitespace-nowrap pr-2"
          >
            <BrandLogo variant="portal" size="sm" />
            <div className="hidden sm:flex flex-col leading-tight">
              <span className="font-display text-[15px] font-extrabold tracking-tight text-[var(--cmj-text)]">
                CMJ Flandes
              </span>
              <span className="hidden xl:block text-[10px] font-semibold text-[var(--cmj-text-muted)]">
                Tolima · Juventudes
              </span>
            </div>
          </button>

          {/* Zona central: Navegación compacta con subpágina en Inicio */}
          <nav
            aria-label="Navegación principal"
            className="hidden lg:flex items-center justify-center gap-1.5 xl:gap-2 shrink-0"
          >
            <div ref={inicioMenuRef} className="relative">
              <button
                type="button"
                onClick={() => {
                  soundSystem.play('click');
                  setInicioMenuOpen((v) => !v);
                }}
                aria-expanded={inicioMenuOpen}
                aria-haspopup="true"
                className={`min-h-[38px] inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap border ${
                  inicioMenuOpen
                    ? 'border-[var(--cmj-accent)]/40 bg-[var(--cmj-surface-muted)] text-[var(--cmj-accent)]'
                    : 'border-transparent text-[var(--cmj-text)] hover:bg-[var(--cmj-surface-muted)] hover:text-[var(--cmj-accent)]'
                }`}
              >
                <Home className="h-3.5 w-3.5 text-[var(--cmj-accent)] shrink-0" />
                <span>Inicio</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 opacity-75 transition-transform duration-200 ${
                    inicioMenuOpen ? 'rotate-180' : ''
                  }`}
                />
              </button>

              {inicioMenuOpen && (
                <div
                  role="region"
                  aria-label="Submenú de secciones del portal"
                  className="absolute left-0 xl:left-1/2 xl:-translate-x-1/2 top-full mt-2.5 w-[min(90vw,740px)] rounded-3xl border border-[var(--cmj-border)] bg-[var(--cmj-surface)] text-[var(--cmj-text)] shadow-2xl p-5 space-y-4 z-50"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--cmj-border)]">
                    <div>
                      <p className="font-display text-sm font-extrabold text-[var(--cmj-text)]">
                        Explora el Portal CMJ Flandes
                      </p>
                      <p className="text-[11px] text-[var(--cmj-text-muted)]">
                        Accede de forma ordenada a todas las secciones y servicios juveniles
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => scrollToSection('inicio')}
                      className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl bg-[var(--cmj-accent)] hover:bg-[var(--cmj-accent-strong)] px-3.5 py-1.5 text-xs font-bold text-[var(--cmj-accent-contrast)] transition-colors cursor-pointer shrink-0"
                    >
                      <Home className="h-3.5 w-3.5" />
                      <span>Ir a Portada</span>
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    {INICIO_SUBMENU_GROUPS.map((group) => (
                      <div key={group.title} className="space-y-2">
                        <p className="px-2 text-[10px] font-extrabold uppercase tracking-wider text-[var(--cmj-text-muted)]">
                          {group.title}
                        </p>
                        <div className="space-y-1">
                          {group.items.map(({ id, label, desc, Icon }) => (
                            <button
                              key={id}
                              type="button"
                              onClick={() => scrollToSection(id)}
                              className="w-full flex items-start gap-2.5 rounded-xl p-2 text-left border border-transparent hover:border-[var(--cmj-border)] hover:bg-[var(--cmj-surface-muted)] transition-colors cursor-pointer group"
                            >
                              <span className="h-8 w-8 rounded-lg bg-[var(--cmj-surface-muted)] group-hover:bg-[var(--cmj-surface)] border border-[var(--cmj-border)] flex items-center justify-center text-[var(--cmj-accent)] shrink-0 transition-colors">
                                <Icon className="h-4 w-4" />
                              </span>
                              <span className="min-w-0">
                                <span className="block text-xs font-bold text-[var(--cmj-text)] group-hover:text-[var(--cmj-accent)] truncate transition-colors">
                                  {label}
                                </span>
                                <span className="block text-[11px] text-[var(--cmj-text-muted)] truncate">
                                  {desc}
                                </span>
                              </span>
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {(
              [
                { id: 'consejeros', label: 'Consejeros' },
                { id: 'participacion', label: 'Participación' },
                { id: 'transparencia', label: 'Resultados' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => scrollToSection(item.id)}
                className="min-h-[38px] inline-flex items-center rounded-xl px-3.5 py-2 text-xs font-semibold text-[var(--cmj-text-muted)] hover:text-[var(--cmj-accent)] hover:bg-[var(--cmj-surface-muted)] transition-colors cursor-pointer whitespace-nowrap"
              >
                {item.label}
              </button>
            ))}
          </nav>

          {/* Zona derecha: Utilidades y accesos armonizados */}
          <div className="flex items-center justify-end gap-2 shrink-0">
            <HeaderUpdateIndicator />
            <PWAInstallButton compact />
            <SoundControlButton compact />
            <button
              type="button"
              onClick={onToggleDarkMode}
              aria-label={darkMode ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
              title={darkMode ? 'Cambiar a modo claro' : 'Cambiar a modo oscuro'}
              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl border border-[var(--cmj-border)] bg-[var(--cmj-surface)] text-[var(--cmj-text)] hover:bg-[var(--cmj-surface-muted)] cursor-pointer transition-colors"
            >
              {darkMode ? (
                <Sun className="h-4 w-4 text-amber-400" />
              ) : (
                <Moon className="h-4 w-4 text-slate-700" />
              )}
            </button>

            {citizenAccount ? (
              <button
                type="button"
                onClick={() => setCitizenWorkspaceTab('mensajes')}
                className="hidden sm:inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--cmj-accent)]/35 bg-[var(--cmj-surface-muted)] px-3 py-1.5 text-xs font-semibold text-[var(--cmj-accent)] hover:border-[var(--cmj-accent)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <MessageSquareText className="h-3.5 w-3.5 shrink-0" />
                <span>Mi Canal ({citizenAccount.fullName.split(' ')[0]})</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setCitizenAuthMode('login')}
                className="hidden md:inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--cmj-border)] bg-[var(--cmj-surface)] px-3 py-1.5 text-xs font-semibold text-[var(--cmj-text)] hover:bg-[var(--cmj-surface-muted)] transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <UserCheck className="h-3.5 w-3.5 text-[var(--cmj-accent)] shrink-0" />
                <span>Ciudadano</span>
              </button>
            )}

            {isAuthenticated ? (
              <button
                type="button"
                onClick={onEnterPrivatePortal}
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-[var(--cmj-accent)] hover:bg-[var(--cmj-accent-strong)] px-3.5 py-1.5 text-xs font-bold text-[var(--cmj-accent-contrast)] shadow-xs transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <LayoutDashboard className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden sm:inline">Portal Privado</span>
                <span className="sm:hidden">Portal</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenAuth}
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-[var(--cmj-accent)] hover:bg-[var(--cmj-accent-strong)] px-3.5 py-1.5 text-xs font-bold text-[var(--cmj-accent-contrast)] shadow-xs transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <Lock className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden sm:inline">Acceso Consejeros</span>
                <span className="sm:hidden">Acceso</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label={mobileMenuOpen ? 'Cerrar menú de navegación' : 'Abrir menú de navegación'}
              aria-expanded={mobileMenuOpen}
              className="lg:hidden min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl border border-[var(--cmj-border)] bg-[var(--cmj-surface)] text-[var(--cmj-text)] hover:bg-[var(--cmj-surface-muted)] cursor-pointer transition-colors"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="lg:hidden border-t border-[var(--cmj-border)] bg-[var(--cmj-surface)] text-[var(--cmj-text)] px-4 py-3.5 space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {ALL_SECTION_ITEMS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => scrollToSection(item.id)}
                  className="rounded-xl border border-transparent hover:border-[var(--cmj-border)] px-3 py-2 text-left text-xs font-semibold text-[var(--cmj-text)] hover:bg-[var(--cmj-surface-muted)] cursor-pointer transition-colors"
                >
                  {item.label}
                </button>
              ))}
            </div>
            <div className="pt-3 border-t border-[var(--cmj-border)] flex flex-wrap items-center gap-3">
              <LiteModeToggleButton compact />
              <PWAInstallButton compact alwaysShowLabel />
            </div>
            <div className="pt-3 border-t border-[var(--cmj-border)] flex flex-wrap gap-3">
              {citizenAccount ? (
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setCitizenWorkspaceTab('mensajes');
                  }}
                  className="flex-1 min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--cmj-accent)]/35 bg-[var(--cmj-surface-muted)] px-3 py-2 text-xs font-semibold text-[var(--cmj-accent)] cursor-pointer whitespace-nowrap"
                >
                  <MessageSquareText className="h-3.5 w-3.5 shrink-0" />
                  <span>Mi Canal Ciudadano</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      setCitizenAuthMode('login');
                    }}
                    className="flex-1 min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--cmj-border)] bg-[var(--cmj-surface-muted)] px-3 py-2 text-xs font-semibold text-[var(--cmj-text)] cursor-pointer whitespace-nowrap"
                  >
                    <UserCheck className="h-3.5 w-3.5 text-[var(--cmj-accent)] shrink-0" />
                    <span>Cuenta Ciudadano</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      setCitizenAuthMode('register');
                    }}
                    className="flex-1 min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--cmj-accent)] hover:bg-[var(--cmj-accent-strong)] px-3 py-2 text-xs font-bold text-[var(--cmj-accent-contrast)] cursor-pointer whitespace-nowrap"
                  >
                    <span>Registrarse</span>
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </header>

      <main className="relative z-10 cmj-flandes-pattern">
        {unknownPath && (
          <section className="mx-auto max-w-[1360px] px-4 sm:px-6 lg:px-8 pt-6">
            <div className="rounded-3xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/90 dark:bg-amber-950/40 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm">
              <div className="flex items-start gap-3">
                <div className="h-10 w-10 rounded-2xl bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-200 flex items-center justify-center shrink-0">
                  <AlertTriangle className="h-5 w-5" />
                </div>
                <div className="space-y-1">
                  <h2 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
                    404 · Ruta no encontrada ({unknownPath})
                  </h2>
                  <p className="text-xs sm:text-sm text-slate-700 dark:text-slate-300">
                    La dirección ingresada no corresponde a una sección directa, pero tienes acceso completo al Portal CMJ Flandes desde aquí.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (typeof window !== 'undefined') {
                    window.history.pushState({}, '', '/');
                  }
                  setUnknownPath('');
                  scrollToSection('inicio');
                }}
                className="min-h-[40px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-4 text-xs font-bold text-white cursor-pointer shrink-0"
              >
                <Home className="h-4 w-4" />
                Volver al inicio
              </button>
            </div>
          </section>
        )}

        <HeroBannerSection
          settings={settings}
          councilorsCount={councilors.length}
          commissionsCount={commissions.length}
          publishedCount={publishedCount}
          openCallsCount={openCallsCount}
          themeGradient={resolvedTheme.accentGradient}
          isAuthenticated={isAuthenticated}
          hasCitizenAccount={Boolean(citizenAccount)}
          onOpenAuth={onOpenAuth}
          onOpenCitizenAuth={(mode) => setCitizenAuthMode(mode)}
          onOpenCitizenWorkspace={() => setCitizenWorkspaceTab('mensajes')}
          onEnterPrivatePortal={onEnterPrivatePortal}
          onOpenGuide={() => setGuideModalOpen(true)}
          onNavigate={scrollToSection}
        />

        <YouthStoriesStrip
          newsEvents={newsEvents}
          opportunities={youthOpportunities}
          actas={actas}
          onNavigate={scrollToSection}
        />

        <IdentityAndDirectorySection
          settings={settings}
          councilors={councilors}
          commissions={commissions}
          actas={actas}
          documents={documents}
          heartCounts={heartCounts}
          myHeartedUids={myHeartedUids}
          viewerUid={viewerUid}
          onHeartChange={onHeartChange}
          canInteract={canInteract}
          onOpenCitizenAuth={(mode) => setCitizenAuthMode(mode)}
          onOpenAuth={onOpenAuth}
          onContactCouncilor={handleContactCouncilor}
          onOpenGuide={() => setGuideModalOpen(true)}
          isAuthenticated={isAuthenticated}
          onEnterPrivatePortal={onEnterPrivatePortal}
        />

        <section
          id="participacion"
          className="py-12 sm:py-16 border-t border-slate-200/70 dark:border-slate-800/70 bg-slate-50/70 dark:bg-slate-950/35"
        >
          <div className="mx-auto max-w-[1360px] px-4 sm:px-6 lg:px-8 space-y-8">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div className="space-y-1.5 max-w-2xl">
                <p className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                  Participación Juvenil Directa · Flandes, Tolima
                </p>
                <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
                  Decide prioridades, propón proyectos y conecta tu colectivo
                </h2>
              </div>
              {offlineCivicQueueCount > 0 && (
                <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-3.5 py-2 text-xs font-semibold text-amber-900 dark:text-amber-200">
                  {offlineCivicQueueCount} envío(s) en cola listos para sincronizar al volver la conexión
                </div>
              )}
            </div>

            <ParticipatoryBudgetWidget
              summary={participatoryBudgetSummary}
              onSubmitted={() => onRefreshPublicState?.()}
            />

            <PublicIdeasBankSection
              ideas={publicIdeas}
              commissions={commissions}
              onCreated={() => onRefreshPublicState?.()}
            />

            <YouthCollectivesSection
              collectives={youthCollectives}
              onCreated={() => onRefreshPublicState?.()}
            />
          </div>
        </section>

        <OpportunitiesAndVolunteerSection
          opportunities={youthOpportunities}
          volunteerVerifiedCount={volunteerVerifiedCount}
        />

        <PublicTransparencySection
          publicVotes={publicVotes}
          councilors={councilors}
          commissions={commissions}
          initialVerifyCertCode={initialVerifyCertCode}
          transparencyMetrics={transparencyMetrics}
        />

        <PublicMediaAndCivic
          settings={settings}
          commissions={commissions}
          councilors={councilors}
          newsEvents={newsEvents}
          galleryItems={galleryItems}
          galleryAlbums={galleryAlbums}
          documents={documents}
          actas={actas}
          actaEngagementMap={actaEngagementMap}
          publicDepartamental={publicDepartamental}
          publicIdeas={publicIdeas}
          publicCalendarEvents={publicCalendarEvents}
          preselectedCouncilor={contactCouncilor}
          onClearPreselectedCouncilor={() => setContactCouncilor(null)}
          callsSurveys={callsSurveys}
          initialVerifyActaCode={initialVerifyActaCode}
          isAuthenticated={isAuthenticated}
          canInteract={canInteract}
          onOpenAuth={onOpenAuth}
          onEnterPrivatePortal={onEnterPrivatePortal}
          citizenAccount={citizenAccount}
          portalConfig={citizenConfig}
          citizenRecipients={citizenRecipients}
          onOpenCitizenAuth={(mode) => setCitizenAuthMode(mode)}
          onOpenCitizenWorkspace={(tab) => setCitizenWorkspaceTab(tab)}
        />
      </main>
      <UnderstandCmjGuideModal
        open={guideModalOpen}
        onClose={() => setGuideModalOpen(false)}
      />
      <YouthAssistantDrawer onNavigate={scrollToSection} />
      <OfflineIndicator />

      <CitizenAuthModal
        open={citizenAuthMode !== null}
        initialMode={citizenAuthMode || 'login'}
        portalConfig={citizenConfig}
        onClose={() => setCitizenAuthMode(null)}
        onSwitchToCouncilor={() => {
          setCitizenAuthMode(null);
          onOpenAuth();
        }}
        onAuthenticated={(citizen) => {
          setCitizenAccount(citizen);
          setCitizenAuthMode(null);
          setCitizenWorkspaceTab('mensajes');
          onCitizenAuthChange?.();
        }}
      />

      {citizenAccount && (
        <CitizenWorkspaceModal
          open={citizenWorkspaceTab !== null}
          citizen={citizenAccount}
          recipients={citizenRecipients}
          portalConfig={citizenConfig}
          initialTab={citizenWorkspaceTab || 'mensajes'}
          onClose={() => setCitizenWorkspaceTab(null)}
          onCitizenUpdated={(updated) => setCitizenAccount(updated)}
          onLogout={() => {
            setCitizenAccount(null);
            setCitizenWorkspaceTab(null);
            onCitizenAuthChange?.();
          }}
        />
      )}

      <PublicDocShareModal />
      <DataPolicyModal
        open={dataPolicyOpen}
        onClose={() => setDataPolicyOpen(false)}
        contactEmail={settings.contactEmail}
      />

      <footer className="relative border-t border-[var(--cmj-border)] bg-[var(--cmj-surface)] text-[var(--cmj-text)] overflow-hidden pb-20 lg:pb-0">
        <div className="h-0.5 w-full cmj-tricolor-hairline opacity-80" aria-hidden="true" />
        <div className="mx-auto max-w-[1360px] px-4 sm:px-6 lg:px-8 py-12 space-y-8">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-start">
            <div className="md:col-span-5 flex items-start gap-4">
              <div className="flex flex-col gap-2 shrink-0">
                <BrandLogo variant="portal" size="md" />
                <BrandLogo variant="acta" size="sm" />
              </div>
              <div className="space-y-1.5">
                <p className="font-display text-sm font-extrabold text-[var(--cmj-text)]">
                  Consejo Municipal de Juventudes de Flandes
                </p>
                <p className="text-xs text-[var(--cmj-text-muted)] leading-relaxed">
                  Mecanismo autónomo de participación, concertación y control social juvenil en el municipio de Flandes, Tolima.
                </p>
                <p className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[var(--cmj-accent)]">
                  <MapPin className="h-3.5 w-3.5" /> Flandes, Tolima · Ley 1622 de 2013 y Ley 1885 de 2018
                </p>
              </div>
            </div>

            <div className="md:col-span-4 grid grid-cols-2 gap-2 text-xs">
              {ALL_SECTION_ITEMS.slice(1).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => scrollToSection(item.id)}
                  className="text-left text-[var(--cmj-text-muted)] hover:text-[var(--cmj-accent)] py-1 transition-colors cursor-pointer"
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="md:col-span-3 md:text-right space-y-2.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--cmj-text-muted)]">
                Acceso y App Móvil
              </p>
              <div className="flex flex-wrap md:justify-end gap-3">
                <LiteModeToggleButton compact />
                <PWAInstallButton compact alwaysShowLabel />
                <button
                  type="button"
                  onClick={isAuthenticated ? onEnterPrivatePortal : onOpenAuth}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--cmj-border)] bg-[var(--cmj-surface-muted)] px-3.5 py-2 text-xs font-semibold text-[var(--cmj-text)] hover:border-[var(--cmj-accent)] cursor-pointer transition-colors"
                >
                  <Lock className="h-3.5 w-3.5 text-[var(--cmj-accent)]" />
                  {isAuthenticated ? 'Ir al Portal Privado' : 'Ingreso de Consejeros'}
                </button>
              </div>
            </div>
          </div>

          <div className="pt-6 border-t border-[var(--cmj-border)] flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] text-[var(--cmj-text-muted)]">
            <p className="inline-flex items-center gap-2 font-semibold text-[var(--cmj-text)]">
              <span className="inline-flex h-2 w-6 rounded-full cmj-tricolor-hairline" aria-hidden="true" />
              Orgullo de Flandes · Tolima · Colombia
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <span>Puerta de Oro del Tolima · A orillas de los ríos Magdalena y Coello</span>
              <button
                type="button"
                onClick={() => setDataPolicyOpen(true)}
                className="font-semibold text-[var(--cmj-text)] hover:text-[var(--cmj-accent)] hover:underline cursor-pointer"
              >
                Política de Datos (Ley 1581)
              </button>
              <button
                type="button"
                onClick={openChangelog}
                className="font-mono-num font-semibold text-[var(--cmj-accent)] hover:underline cursor-pointer"
              >
                v{currentVersion} · Ver novedades
              </button>
            </div>
          </div>
        </div>
      </footer>

      {/* Barra de acceso rápido inferior para móviles */}
      <nav
        aria-label="Acceso rápido móvil"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 cmj-glass border-t border-[var(--cmj-border)] pb-safe-bottom"
      >
        <div className="grid grid-cols-5 h-14 px-1">
          {(
            [
              { id: 'inicio', label: 'Inicio', Icon: Home },
              { id: 'consejeros', label: 'Consejo', Icon: Users },
              { id: 'transparencia', label: 'Votos', Icon: Vote },
              { id: 'documentos', label: 'Actas', Icon: BookOpenCheck },
              { id: 'calendario', label: 'Agenda', Icon: Calendar },
            ] as const
          ).map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => scrollToSection(id)}
              className="min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[10px] font-semibold text-[var(--cmj-text-muted)] hover:text-[var(--cmj-accent)] cursor-pointer transition-colors"
            >
              <Icon className="h-4 w-4 shrink-0" />
              <span className="truncate max-w-full px-0.5">{label}</span>
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
}
export default PublicPortal;
