import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  buildCustomThemeTokens,
  getBuiltinTheme,
  resolveActiveThemeForDate,
} from '../../lib/festiveThemes';
import type {
  CustomFestiveTheme,
  FestiveThemeId,
  PortalSettings,
  ResolvedThemeInfo,
  ThemePaletteTokens,
  ThemeScheduleEntry,
} from '../../types/cmj';

const EFFECTS_PREF_KEY = 'cmj_festive_effects';
const SOUND_PREF_KEY = 'cmj_festive_sound';
const THEME_ASSETS_CACHE = 'cmj-theme-assets-v1';

interface ThemeContextValue {
  resolvedTheme: ResolvedThemeInfo;
  palette: ThemePaletteTokens;
  previewThemeId: FestiveThemeId | null;
  setPreviewThemeId: (id: FestiveThemeId | null) => void;
  festiveEffectsEnabled: boolean;
  setFestiveEffectsEnabled: (enabled: boolean) => void;
  festiveSoundEnabled: boolean;
  setFestiveSoundEnabled: (enabled: boolean) => void;
  effectiveEffectsAllowed: boolean;
  reducedMotion: boolean;
  saveDataMode: boolean;
  darkMode: boolean;
  customEmblemUrl: string;
  playFestiveCue: () => void;
}

const fallbackResolved = resolveActiveThemeForDate({ settings: null });
const fallbackPalette = getBuiltinTheme('default').light;

const ThemeContext = createContext<ThemeContextValue>({
  resolvedTheme: fallbackResolved,
  palette: fallbackPalette,
  previewThemeId: null,
  setPreviewThemeId: () => {},
  festiveEffectsEnabled: true,
  setFestiveEffectsEnabled: () => {},
  festiveSoundEnabled: false,
  setFestiveSoundEnabled: () => {},
  effectiveEffectsAllowed: true,
  reducedMotion: false,
  saveDataMode: false,
  darkMode: false,
  customEmblemUrl: '',
  playFestiveCue: () => {},
});

export function usePortalTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}

function readBoolPref(key: string, defaultVal: boolean): boolean {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return defaultVal;
    return raw === '1' || raw === 'true';
  } catch {
    return defaultVal;
  }
}

function detectSaveData(): boolean {
  if (typeof navigator === 'undefined') return false;
  const conn = (navigator as unknown as { connection?: { saveData?: boolean } }).connection;
  return Boolean(conn?.saveData);
}

export function ThemeProvider({
  settings,
  customThemes = [],
  themeSchedules = [],
  darkMode,
  children,
}: {
  settings: PortalSettings;
  customThemes?: CustomFestiveTheme[];
  themeSchedules?: ThemeScheduleEntry[];
  darkMode: boolean;
  children: React.ReactNode;
}) {
  const [previewThemeId, setPreviewThemeId] = useState<FestiveThemeId | null>(null);
  const [festiveEffectsEnabled, setFestiveEffectsEnabledState] = useState<boolean>(() =>
    readBoolPref(EFFECTS_PREF_KEY, true)
  );
  const [festiveSoundEnabled, setFestiveSoundEnabledState] = useState<boolean>(() =>
    readBoolPref(SOUND_PREF_KEY, false)
  );
  const [reducedMotion, setReducedMotion] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });
  const [saveDataMode, setSaveDataMode] = useState<boolean>(() => detectSaveData());

  const manifestBlobUrlRef = useRef<string | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = () => setReducedMotion(mq.matches);
    mq.addEventListener?.('change', onChange);
    return () => mq.removeEventListener?.('change', onChange);
  }, []);

  useEffect(() => {
    const conn = (
      navigator as unknown as {
        connection?: { addEventListener?: (t: string, cb: () => void) => void; removeEventListener?: (t: string, cb: () => void) => void };
      }
    ).connection;
    if (!conn?.addEventListener) return;
    const onConnChange = () => setSaveDataMode(detectSaveData());
    conn.addEventListener('change', onConnChange);
    return () => conn.removeEventListener?.('change', onConnChange);
  }, []);

  const setFestiveEffectsEnabled = useCallback((enabled: boolean) => {
    setFestiveEffectsEnabledState(enabled);
    try {
      localStorage.setItem(EFFECTS_PREF_KEY, enabled ? '1' : '0');
    } catch {
      // ignore
    }
  }, []);

  const setFestiveSoundEnabled = useCallback((enabled: boolean) => {
    setFestiveSoundEnabledState(enabled);
    try {
      localStorage.setItem(SOUND_PREF_KEY, enabled ? '1' : '0');
    } catch {
      // ignore
    }
  }, []);

  const resolvedTheme = useMemo(
    () =>
      resolveActiveThemeForDate({
        settings,
        schedules: themeSchedules,
        customThemes,
        overrideThemeId: previewThemeId,
      }),
    [settings, themeSchedules, customThemes, previewThemeId]
  );

  const palette = useMemo<ThemePaletteTokens>(() => {
    if (resolvedTheme.isCustom && resolvedTheme.customTheme) {
      return buildCustomThemeTokens(resolvedTheme.customTheme, darkMode);
    }
    const cfg = getBuiltinTheme(resolvedTheme.themeId);
    return darkMode ? cfg.dark : cfg.light;
  }, [resolvedTheme, darkMode]);

  const effectiveEffectsAllowed =
    festiveEffectsEnabled &&
    !reducedMotion &&
    !saveDataMode &&
    resolvedTheme.themeId !== 'luto_nacional' &&
    resolvedTheme.ambientEffect !== 'none';

  // Aplicar variables CSS, data-theme y clase cmj-no-motion en <html>
  useEffect(() => {
    const root = document.documentElement;
    root.setAttribute('data-theme', resolvedTheme.themeId);
    root.classList.toggle('cmj-no-motion', !festiveEffectsEnabled || reducedMotion);

    root.style.setProperty('--cmj-bg', palette.bg);
    root.style.setProperty('--cmj-surface', palette.surface);
    root.style.setProperty('--cmj-surface-muted', palette.surfaceMuted);
    root.style.setProperty('--cmj-border', palette.border);
    root.style.setProperty('--cmj-text', palette.text);
    root.style.setProperty('--cmj-text-muted', palette.textMuted);
    root.style.setProperty('--cmj-accent', palette.accent);
    root.style.setProperty('--cmj-accent-strong', palette.accentStrong);
    root.style.setProperty('--cmj-accent-contrast', palette.accentContrast);
    root.style.setProperty('--cmj-secondary', palette.secondary);
    root.style.setProperty('--cmj-hero-bg', palette.heroBg);
    root.style.setProperty('--cmj-banner-bg', palette.bannerBg);
    root.style.setProperty('--cmj-banner-text', palette.bannerText);
    root.style.setProperty('--cmj-ring', `${palette.accent}40`);

    // Actualizar meta theme-color
    let metaTheme = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!metaTheme) {
      metaTheme = document.createElement('meta');
      metaTheme.name = 'theme-color';
      document.head.appendChild(metaTheme);
    }
    metaTheme.content = palette.themeColor;

    // Actualizar manifiesto PWA dinámico (tema y color de fondo sincronizados)
    if (typeof URL !== 'undefined' && typeof Blob !== 'undefined') {
      try {
        const origin = window.location.origin;
        const dynamicManifest = {
          id: '/',
          name: 'CMJ Flandes — Consejo Municipal de Juventudes',
          short_name: 'CMJ Flandes',
          description:
            'Portal oficial del Consejo Municipal de Juventudes de Flandes, Tolima.',
          theme_color: palette.themeColor,
          background_color: palette.bg,
          display: 'standalone',
          start_url: `${origin}/`,
          scope: `${origin}/`,
          lang: 'es-CO',
          icons: [
            { src: `${origin}/pwa-192x192.png`, sizes: '192x192', type: 'image/png', purpose: 'any' },
            { src: `${origin}/pwa-512x512.png`, sizes: '512x512', type: 'image/png', purpose: 'any' },
            {
              src: `${origin}/pwa-maskable-512x512.png`,
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
        };
        const blob = new Blob([JSON.stringify(dynamicManifest)], {
          type: 'application/manifest+json',
        });
        const nextUrl = URL.createObjectURL(blob);
        let link = document.querySelector<HTMLLinkElement>('link[rel="manifest"]');
        if (!link) {
          link = document.createElement('link');
          link.rel = 'manifest';
          document.head.appendChild(link);
        }
        const prevUrl = manifestBlobUrlRef.current;
        link.href = nextUrl;
        manifestBlobUrlRef.current = nextUrl;
        if (prevUrl) {
          URL.revokeObjectURL(prevUrl);
        }
      } catch {
        // Silencioso en entornos sin soporte Blob manifest
      }
    }
  }, [resolvedTheme.themeId, palette, festiveEffectsEnabled, reducedMotion]);

  useEffect(() => {
    return () => {
      if (manifestBlobUrlRef.current) {
        URL.revokeObjectURL(manifestBlobUrlRef.current);
        manifestBlobUrlRef.current = null;
      }
    };
  }, []);

  // Precachear imágenes de portada/banner del tema activo cuando hay conexión
  useEffect(() => {
    if (typeof caches === 'undefined' || saveDataMode) return;
    const urls = [resolvedTheme.bannerImageUrl, settings.heroImageUrl].filter(
      (u): u is string => Boolean(u && /^(\/|https?:\/\/)/.test(u))
    );
    if (urls.length === 0) return;

    caches
      .open(THEME_ASSETS_CACHE)
      .then((cache) => Promise.all(urls.map((url) => cache.add(url).catch(() => undefined))))
      .catch(() => undefined);
  }, [resolvedTheme.bannerImageUrl, settings.heroImageUrl, saveDataMode]);

  const playFestiveCue = useCallback(() => {
    if (!festiveSoundEnabled || reducedMotion) return;
    if (resolvedTheme.soundPreset === 'none') return;
    if (typeof window === 'undefined') return;
    const AudioCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return;

    try {
      if (!audioCtxRef.current) {
        audioCtxRef.current = new AudioCtor();
      }
      const ctx = audioCtxRef.current;
      if (ctx.state === 'suspended') {
        void ctx.resume();
      }
      const now = ctx.currentTime;
      const notes =
        resolvedTheme.soundPreset === 'drum'
          ? [196, 261.63, 329.63]
          : resolvedTheme.soundPreset === 'sparkle'
          ? [523.25, 659.25, 783.99, 1046.5]
          : [440, 554.37, 659.25];

      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = resolvedTheme.soundPreset === 'drum' ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.085);
        gain.gain.setValueAtTime(0.001, now + idx * 0.085);
        gain.gain.exponentialRampToValueAtTime(0.055, now + idx * 0.085 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0008, now + idx * 0.085 + 0.34);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.085);
        osc.stop(now + idx * 0.085 + 0.36);
      });
    } catch {
      // Silencioso si el navegador bloquea WebAudio
    }
  }, [festiveSoundEnabled, reducedMotion, resolvedTheme.soundPreset]);

  const customEmblemUrl = settings?.customEmblemUrl || '';

  const value = useMemo<ThemeContextValue>(
    () => ({
      resolvedTheme,
      palette,
      previewThemeId,
      setPreviewThemeId,
      festiveEffectsEnabled,
      setFestiveEffectsEnabled,
      festiveSoundEnabled,
      setFestiveSoundEnabled,
      effectiveEffectsAllowed,
      reducedMotion,
      saveDataMode,
      darkMode,
      customEmblemUrl,
      playFestiveCue,
    }),
    [
      resolvedTheme,
      palette,
      previewThemeId,
      festiveEffectsEnabled,
      setFestiveEffectsEnabled,
      festiveSoundEnabled,
      setFestiveSoundEnabled,
      effectiveEffectsAllowed,
      reducedMotion,
      saveDataMode,
      darkMode,
      customEmblemUrl,
      playFestiveCue,
    ]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}
