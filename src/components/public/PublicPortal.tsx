import React, { useCallback, useEffect, useState } from 'react';
import {
  LayoutDashboard,
  Lock,
  MapPin,
  Menu,
  MessageSquareText,
  Moon,
  Sparkles,
  Sun,
  UserCheck,
  X,
} from 'lucide-react';
import { FESTIVE_THEMES } from '../../lib/seedData';
import { citizenApiRequest } from '../../lib/citizenApiClient';
import type {
  CallOrSurvey,
  CitizenAccount,
  CitizenPortalConfig,
  CitizenRecipientOption,
  Commission,
  GalleryAlbum,
  GalleryItem,
  HeartToggleResponse,
  NewsEvent,
  PortalActa,
  PortalDocument,
  PortalSettings,
  PublicCouncilor,
  PublicDepartamentalBundle,
  PublicSection,
} from '../../types/cmj';
import { BrandLogo } from '../BrandLogo';
import { CitizenAuthModal } from '../citizen/CitizenAuthModal';
import { CitizenWorkspaceModal } from '../citizen/CitizenWorkspaceModal';
import { OfflineIndicator, PWAInstallButton } from '../PWAInstallButton';
import { HeroBannerSection, IdentityAndDirectorySection } from './PublicSections';
import { PublicMediaAndCivic } from './PublicMediaAndCivic';

const DESKTOP_NAV_ITEMS: { id: PublicSection; label: string }[] = [
  { id: 'inicio', label: 'Inicio' },
  { id: 'quienes_somos', label: 'Consejo' },
  { id: 'consejeros', label: 'Consejeros' },
  { id: 'noticias', label: 'Actualidad' },
  { id: 'convocatorias', label: 'Participa' },
];

const ALL_SECTION_ITEMS: { id: PublicSection; label: string }[] = [
  { id: 'inicio', label: 'Inicio' },
  { id: 'quienes_somos', label: '¿Qué es el CMJ?' },
  { id: 'consejeros', label: 'Consejeros' },
  { id: 'comisiones', label: 'Las 5 Comisiones' },
  { id: 'noticias', label: 'Noticias y Eventos' },
  { id: 'galeria', label: 'Galería Multimedia' },
  { id: 'documentos', label: 'Transparencia y Actas' },
  { id: 'convocatorias', label: 'Convocatorias y Encuestas' },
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
  publicDepartamental = { proposals: [], oversight: [], reports: [] },
  callsSurveys,
  heartCounts = {},
  myHeartedUids = [],
  viewerUid = null,
  onHeartChange,
  isAuthenticated,
  darkMode,
  onToggleDarkMode,
  onOpenAuth,
  onEnterPrivatePortal,
}: {
  settings: PortalSettings;
  commissions: Commission[];
  councilors: PublicCouncilor[];
  newsEvents: NewsEvent[];
  galleryItems: GalleryItem[];
  galleryAlbums?: GalleryAlbum[];
  documents: PortalDocument[];
  actas?: PortalActa[];
  publicDepartamental?: PublicDepartamentalBundle;
  callsSurveys: CallOrSurvey[];
  heartCounts?: Record<string, number>;
  myHeartedUids?: string[];
  viewerUid?: string | null;
  onHeartChange?: (res: HeartToggleResponse) => void;
  isAuthenticated: boolean;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  onOpenAuth: () => void;
  onEnterPrivatePortal: () => void;
}) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [citizenAccount, setCitizenAccount] = useState<CitizenAccount | null>(null);
  const [citizenConfig, setCitizenConfig] = useState<Partial<CitizenPortalConfig> | null>(null);
  const [citizenRecipients, setCitizenRecipients] = useState<CitizenRecipientOption[]>([]);
  const [citizenAuthMode, setCitizenAuthMode] = useState<'login' | 'register' | null>(null);
  const [citizenWorkspaceTab, setCitizenWorkspaceTab] = useState<'mensajes' | 'perfil' | 'nuevo' | null>(null);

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
    } catch {
      setCitizenAccount(null);
    }
  }, []);

  useEffect(() => {
    void loadCitizenContext();
  }, [loadCitizenContext]);

  const activeTheme =
    FESTIVE_THEMES.find((t) => t.id === settings.activeTheme) || FESTIVE_THEMES[0];

  const scrollToSection = (sectionId: PublicSection) => {
    setMobileMenuOpen(false);
    const el = document.getElementById(sectionId);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const publicDeptCount =
    publicDepartamental.proposals.length +
    publicDepartamental.oversight.length +
    publicDepartamental.reports.length;

  const publishedCount =
    newsEvents.filter((n) => n.status === 'publicado').length +
    documents.filter((d) => d.visibility === 'publico').length +
    actas.length +
    publicDeptCount;
  const openCallsCount = callsSurveys.filter((c) => c.status === 'abierta').length;

  return (
    <div className="min-h-screen overflow-x-clip bg-slate-50 dark:bg-[#090D16] text-slate-900 dark:text-slate-100">
      {activeTheme.ribbonText && (
        <div className={`${activeTheme.bannerBg} px-4 py-2 text-center text-xs font-semibold`}>
          <span className="inline-flex items-center gap-2">
            <Sparkles className="h-3.5 w-3.5" />
            {activeTheme.ribbonText}
          </span>
        </div>
      )}

      {/* Barra de navegación de 3 zonas con línea tricolor sutil y glassmorphism */}
      <header className="sticky top-0 z-40 border-b border-slate-200/80 dark:border-slate-800/80 cmj-glass">
        <div className="h-0.5 w-full cmj-tricolor-hairline opacity-90" aria-hidden="true" />
        <div className="mx-auto max-w-7xl px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2 sm:gap-4">
          <button
            type="button"
            onClick={() => scrollToSection('inicio')}
            className="flex items-center gap-2.5 sm:gap-3 text-left cursor-pointer min-w-0"
          >
            <BrandLogo size="md" />
            <div className="min-w-0">
              <p className="text-sm font-extrabold tracking-tight text-slate-900 dark:text-white leading-none truncate">
                CMJ Flandes
              </p>
              <p className="hidden xs:block sm:block text-[11px] font-medium text-emerald-700 dark:text-emerald-400 mt-0.5 truncate">
                Consejo Municipal de Juventudes
              </p>
            </div>
          </button>

          <nav aria-label="Navegación principal" className="hidden lg:flex items-center gap-1">
            {DESKTOP_NAV_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => scrollToSection(item.id)}
                className="rounded-lg px-3.5 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white transition-colors cursor-pointer whitespace-nowrap"
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-1 sm:gap-2 shrink-0">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={onToggleDarkMode}
              aria-label="Cambiar modo claro u oscuro"
              className="min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 flex items-center justify-center rounded-xl p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            {citizenAccount ? (
              <button
                type="button"
                onClick={() => setCitizenWorkspaceTab('mensajes')}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/50 px-2.5 sm:px-3 py-2 text-xs font-semibold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 transition-colors cursor-pointer whitespace-nowrap"
              >
                <MessageSquareText className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden sm:inline">
                  Mi Canal ({citizenAccount.fullName.split(' ')[0]})
                </span>
                <span className="sm:hidden">Mi Canal</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setCitizenAuthMode('login')}
                className="hidden md:inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer whitespace-nowrap"
              >
                <UserCheck className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                <span>Ciudadano</span>
              </button>
            )}

            {isAuthenticated ? (
              <button
                type="button"
                onClick={onEnterPrivatePortal}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3 sm:px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 transition-colors cursor-pointer whitespace-nowrap"
              >
                <LayoutDashboard className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden sm:inline">Portal Privado</span>
                <span className="sm:hidden">Portal</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenAuth}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-white px-3 sm:px-3.5 py-2 text-xs font-semibold text-white dark:text-slate-900 hover:opacity-90 transition-opacity cursor-pointer whitespace-nowrap"
              >
                <Lock className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden sm:inline">Acceso Consejeros</span>
                <span className="sm:hidden">Acceso</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Abrir menú de navegación"
              className="lg:hidden min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl p-2 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="lg:hidden border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-4 py-3 grid grid-cols-2 sm:grid-cols-3 gap-1.5">
            {ALL_SECTION_ITEMS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => scrollToSection(item.id)}
                className="rounded-xl px-3 py-2 text-left text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                {item.label}
              </button>
            ))}
          </div>
        )}
      </header>

      <main>
        <HeroBannerSection
          settings={settings}
          councilorsCount={councilors.length}
          commissionsCount={commissions.length}
          publishedCount={publishedCount}
          openCallsCount={openCallsCount}
          themeGradient={activeTheme.accentGradient}
          onNavigate={scrollToSection}
        />

        <IdentityAndDirectorySection
          settings={settings}
          councilors={councilors}
          commissions={commissions}
          heartCounts={heartCounts}
          myHeartedUids={myHeartedUids}
          viewerUid={viewerUid}
          onHeartChange={onHeartChange}
          isAuthenticated={isAuthenticated}
          onEnterPrivatePortal={onEnterPrivatePortal}
        />

        <PublicMediaAndCivic
          settings={settings}
          commissions={commissions}
          newsEvents={newsEvents}
          galleryItems={galleryItems}
          galleryAlbums={galleryAlbums}
          documents={documents}
          actas={actas}
          publicDepartamental={publicDepartamental}
          callsSurveys={callsSurveys}
          isAuthenticated={isAuthenticated}
          onEnterPrivatePortal={onEnterPrivatePortal}
          citizenAccount={citizenAccount}
          portalConfig={citizenConfig}
          citizenRecipients={citizenRecipients}
          onOpenCitizenAuth={(mode) => setCitizenAuthMode(mode)}
          onOpenCitizenWorkspace={(tab) => setCitizenWorkspaceTab(tab)}
        />
      </main>
      <OfflineIndicator />

      <CitizenAuthModal
        open={citizenAuthMode !== null}
        initialMode={citizenAuthMode || 'login'}
        portalConfig={citizenConfig}
        onClose={() => setCitizenAuthMode(null)}
        onAuthenticated={(citizen) => {
          setCitizenAccount(citizen);
          setCitizenAuthMode(null);
          setCitizenWorkspaceTab('mensajes');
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
          }}
        />
      )}

      <footer className="relative border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 overflow-hidden">
        <div className="h-0.5 w-full cmj-tricolor-hairline opacity-80" aria-hidden="true" />
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-12 space-y-8">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-start">
            <div className="md:col-span-5 flex items-start gap-4">
              <BrandLogo size="lg" />
              <div className="space-y-1.5">
                <p className="text-sm font-extrabold text-slate-900 dark:text-white">
                  Consejo Municipal de Juventudes de Flandes
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
                  Mecanismo autónomo de participación, concertación y control social juvenil en el municipio de Flandes, Tolima.
                </p>
                <p className="inline-flex items-center gap-1.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-400">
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
                  className="text-left text-slate-600 dark:text-slate-400 hover:text-emerald-700 dark:hover:text-emerald-400 py-1 transition-colors cursor-pointer"
                >
                  {item.label}
                </button>
              ))}
            </div>

            <div className="md:col-span-3 md:text-right space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                Acceso Institucional
              </p>
              <div>
                <button
                  type="button"
                  onClick={isAuthenticated ? onEnterPrivatePortal : onOpenAuth}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <Lock className="h-3.5 w-3.5" />
                  {isAuthenticated ? 'Ir al Portal Privado' : 'Ingreso de Consejeros'}
                </button>
              </div>
            </div>
          </div>

          <div className="pt-6 border-t border-slate-100 dark:border-slate-800/80 flex flex-col sm:flex-row items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
            <p className="inline-flex items-center gap-2 font-semibold text-slate-700 dark:text-slate-300">
              <span className="inline-flex h-2 w-6 rounded-full cmj-tricolor-hairline" aria-hidden="true" />
              Orgullo de Flandes · Tolima · Colombia
            </p>
            <p>Puerta de Oro del Tolima · A orillas de los ríos Magdalena y Coello</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
export default PublicPortal;
