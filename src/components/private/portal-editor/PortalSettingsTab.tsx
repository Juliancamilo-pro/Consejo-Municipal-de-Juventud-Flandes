import React, { useEffect, useMemo, useState } from 'react';
import {
  CalendarClock,
  Check,
  Eye,
  EyeOff,
  ImageOff,
  Palette,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { apiRequest, triggerPortalRefresh } from '../../../lib/apiClient';
import {
  FESTIVE_THEMES,
  THEME_CATEGORY_LABELS,
  getBogotaDateParts,
  getContrastingTextColor,
  getRelativeLuminance,
  getUpcomingFestiveEvents,
} from '../../../lib/festiveThemes';
import { deleteStorageFile } from '../../../lib/storageUtils';
import { useUnsavedChangesGuard } from '../../../lib/unsavedChanges';
import type {
  CustomFestiveTheme,
  FestiveThemeId,
  PortalSettings,
  RoleLabel,
  ThemeAmbientEffect,
  ThemeCategory,
  ThemeMode,
  ThemePatternId,
  ThemeScheduleEntry,
} from '../../../types/cmj';
import { MediaUploader, type UploadedFileInfo } from '../../MediaUploader';
import { useToast } from '../../ToastProvider';
import { usePortalTheme } from '../../theme/ThemeProvider';
import { recordAudit } from '../auditHelper';

type CategoryFilter = 'todos' | ThemeCategory;

const PATTERN_OPTIONS: Array<{ value: ThemePatternId; label: string }> = [
  { value: 'none', label: 'Sin trama de fondo' },
  { value: 'confetti', label: 'Confeti geométrico' },
  { value: 'tolima_folk', label: 'Trama folclórica del Tolima' },
  { value: 'tricolor', label: 'Bandas tricolor' },
  { value: 'stars', label: 'Estrellas juveniles' },
  { value: 'petals', label: 'Pétalos sutiles' },
  { value: 'waves', label: 'Ondas del río Magdalena' },
  { value: 'leaves', label: 'Hojas ecológicas' },
  { value: 'candles', label: 'Faroles y velitas' },
  { value: 'ballot', label: 'Participación democrática' },
  { value: 'ribbon_black', label: 'Lazo conmemorativo' },
];

const AMBIENT_OPTIONS: Array<{ value: ThemeAmbientEffect; label: string }> = [
  { value: 'none', label: 'Sin partículas flotantes' },
  { value: 'confetti', label: 'Confeti ligero' },
  { value: 'papel_picado', label: 'Papel picado festivo' },
  { value: 'petals', label: 'Pétalos suaves' },
  { value: 'butterflies', label: 'Mariposas simbólicas' },
  { value: 'sparkles', label: 'Destellos juveniles' },
  { value: 'bubbles', label: 'Burbujas de río' },
  { value: 'leaves', label: 'Hojas naturales' },
  { value: 'candles', label: 'Destellos de velitas' },
  { value: 'snow', label: 'Destellos invernales' },
];

const SOURCE_LABELS: Record<'manual' | 'auto' | 'programado' | 'default', string> = {
  manual: 'Selección manual',
  auto: 'Calendario Colombia / Tolima',
  programado: 'Programado por fechas',
  default: 'Identidad institucional',
};

function contrastRatioAgainstWhiteOrDark(hex: string): {
  ratioWhite: number;
  ratioDark: number;
  recommendedText: '#ffffff' | '#0f172a';
  bestRatio: number;
} {
  const lum = getRelativeLuminance(hex);
  const ratioWhite = (1 + 0.05) / (lum + 0.05);
  const darkLum = getRelativeLuminance('#0f172a');
  const ratioDark = (Math.max(lum, darkLum) + 0.05) / (Math.min(lum, darkLum) + 0.05);
  const recommendedText = getContrastingTextColor(hex);
  const bestRatio = recommendedText === '#ffffff' ? ratioWhite : ratioDark;
  return { ratioWhite, ratioDark, recommendedText, bestRatio };
}

export function PortalSettingsTab({
  uid,
  actorName,
  actorRoleLabel,
  settings,
  customThemes = [],
  themeSchedules = [],
}: {
  uid: string;
  actorName: string;
  actorRoleLabel: RoleLabel;
  settings: PortalSettings;
  customThemes?: CustomFestiveTheme[];
  themeSchedules?: ThemeScheduleEntry[];
}) {
  const { showToast } = useToast();
  const { resolvedTheme, previewThemeId, setPreviewThemeId } = usePortalTheme();

  // Estado del formulario general del portal
  const [heroTitle, setHeroTitle] = useState(settings.heroTitle);
  const [heroSubtitle, setHeroSubtitle] = useState(settings.heroSubtitle);
  const [aboutText, setAboutText] = useState(settings.aboutText || '');
  const [missionText, setMissionText] = useState(settings.missionText || '');
  const [visionText, setVisionText] = useState(settings.visionText || '');
  const [contactEmail, setContactEmail] = useState(settings.contactEmail || '');
  const [contactAddress, setContactAddress] = useState(settings.contactAddress || '');
  const [activeTheme, setActiveTheme] = useState<FestiveThemeId>(settings.activeTheme);
  const [themeMode, setThemeMode] = useState<ThemeMode>(settings.themeMode || 'manual');
  const [showThemeCountdown, setShowThemeCountdown] = useState<boolean>(
    settings.showThemeCountdown !== false
  );
  const [savingSettings, setSavingSettings] = useState(false);

  // Filtros de galería de temas
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('todos');
  const [themeSearch, setThemeSearch] = useState('');
  const [confirmDeleteCustomId, setConfirmDeleteCustomId] = useState<string | null>(null);
  const [deletingCustomId, setDeletingCustomId] = useState<string | null>(null);

  // Estado de programación de fechas
  const todayBogota = useMemo(() => getBogotaDateParts().isoDate, []);
  const upcomingEvents = useMemo(
    () => getUpcomingFestiveEvents(todayBogota, 6),
    [todayBogota]
  );
  const [schedThemeId, setSchedThemeId] = useState<string>('san_pedro');
  const [schedStartDate, setSchedStartDate] = useState<string>(todayBogota);
  const [schedEndDate, setSchedEndDate] = useState<string>(todayBogota);
  const [schedPriority, setSchedPriority] = useState<number>(100);
  const [schedBannerOverride, setSchedBannerOverride] = useState<string>('');
  const [schedGreetingOverride, setSchedGreetingOverride] = useState<string>('');
  const [savingSchedule, setSavingSchedule] = useState(false);
  const [updatingScheduleId, setUpdatingScheduleId] = useState<string | null>(null);

  // Estado del creador de temas personalizados
  const [customName, setCustomName] = useState('');
  const [customSubtitle, setCustomSubtitle] = useState('');
  const [customGreeting, setCustomGreeting] = useState('');
  const [customRibbonText, setCustomRibbonText] = useState('');
  const [customPrimaryColor, setCustomPrimaryColor] = useState('#047857');
  const [customSecondaryColor, setCustomSecondaryColor] = useState('#d97706');
  const [customAccentColor, setCustomAccentColor] = useState('#047857');
  const [customPatternId, setCustomPatternId] = useState<ThemePatternId>('stars');
  const [customAmbientEffect, setCustomAmbientEffect] = useState<ThemeAmbientEffect>('sparkles');
  const [customBannerImageUrl, setCustomBannerImageUrl] = useState('');
  const [savingCustomTheme, setSavingCustomTheme] = useState(false);

  useEffect(() => {
    setHeroTitle(settings.heroTitle);
    setHeroSubtitle(settings.heroSubtitle);
    setAboutText(settings.aboutText || '');
    setMissionText(settings.missionText || '');
    setVisionText(settings.visionText || '');
    setContactEmail(settings.contactEmail || '');
    setContactAddress(settings.contactAddress || '');
    setActiveTheme(settings.activeTheme);
    setThemeMode(settings.themeMode || 'manual');
    setShowThemeCountdown(settings.showThemeCountdown !== false);
  }, [settings]);

  const isDirtySettings =
    heroTitle !== settings.heroTitle ||
    heroSubtitle !== settings.heroSubtitle ||
    aboutText !== (settings.aboutText || '') ||
    missionText !== (settings.missionText || '') ||
    visionText !== (settings.visionText || '') ||
    contactEmail !== (settings.contactEmail || '') ||
    contactAddress !== (settings.contactAddress || '') ||
    activeTheme !== settings.activeTheme ||
    themeMode !== (settings.themeMode || 'manual') ||
    showThemeCountdown !== (settings.showThemeCountdown !== false);

  useUnsavedChangesGuard('portal-settings-tab', isDirtySettings);

  const normalizedQuery = themeSearch.trim().toLowerCase();

  const filteredBuiltinThemes = useMemo(() => {
    if (categoryFilter === 'personalizado') return [];
    return FESTIVE_THEMES.filter((t) => {
      const catMatch = categoryFilter === 'todos' || t.category === categoryFilter;
      if (!catMatch) return false;
      if (!normalizedQuery) return true;
      const haystack = `${t.name} ${t.subtitle} ${t.greeting} ${t.calendarRule?.eventLabel || ''}`.toLowerCase();
      return haystack.includes(normalizedQuery);
    });
  }, [categoryFilter, normalizedQuery]);

  const filteredCustomThemes = useMemo(() => {
    if (categoryFilter !== 'todos' && categoryFilter !== 'personalizado') return [];
    return customThemes.filter((t) => {
      if (!normalizedQuery) return true;
      return `${t.name} ${t.subtitle} ${t.greeting}`.toLowerCase().includes(normalizedQuery);
    });
  }, [categoryFilter, customThemes, normalizedQuery]);

  const primaryContrast = useMemo(
    () => contrastRatioAgainstWhiteOrDark(customPrimaryColor),
    [customPrimaryColor]
  );

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSettings(true);
    try {
      await apiRequest('/api/portal-settings', {
        method: 'PUT',
        body: {
          heroTitle: heroTitle.trim(),
          heroSubtitle: heroSubtitle.trim(),
          heroImageUrl: settings.heroImageUrl || '',
          heroStoragePath: settings.heroStoragePath || '',
          customEmblemUrl: settings.customEmblemUrl || '',
          customEmblemStoragePath: settings.customEmblemStoragePath || '',
          aboutText: aboutText.trim(),
          missionText: missionText.trim(),
          visionText: visionText.trim(),
          contactEmail: contactEmail.trim(),
          contactAddress: contactAddress.trim(),
          activeTheme,
          themeMode,
          showThemeCountdown,
        },
      });
      await recordAudit({
        uid,
        actorName,
        actorRoleLabel,
        action: 'Actualizó identidad y tema del portal público',
        module: 'Editor del Portal',
        targetTitle: `Modo ${themeMode} · Tema ${activeTheme}`,
      });
      setPreviewThemeId(null);
      triggerPortalRefresh();
      showToast('Configuración e identidad visual actualizadas', 'success');
    } catch {
      showToast('No se pudieron guardar los cambios', 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleRestoreInstitutional = async () => {
    setActiveTheme('default');
    setThemeMode('manual');
    setPreviewThemeId(null);
    setSavingSettings(true);
    try {
      await apiRequest('/api/portal-settings', {
        method: 'PUT',
        body: {
          activeTheme: 'default',
          themeMode: 'manual',
          showThemeCountdown,
        },
      });
      await recordAudit({
        uid,
        actorName,
        actorRoleLabel,
        action: 'Restauró identidad institucional oficial',
        module: 'Editor del Portal',
        targetTitle: 'default',
      });
      triggerPortalRefresh();
      showToast('Identidad institucional CMJ restaurada', 'success');
    } catch {
      showToast('No se pudo restaurar el tema institucional', 'error');
    } finally {
      setSavingSettings(false);
    }
  };

  const handleHeroUpload = async (files: UploadedFileInfo[]) => {
    const f = files[0];
    if (!f) return;
    try {
      if (settings.heroStoragePath) {
        await deleteStorageFile(settings.heroStoragePath, settings.heroImageUrl);
      }
      await apiRequest('/api/portal-settings', {
        method: 'PUT',
        body: {
          heroImageUrl: f.url,
          heroStoragePath: f.storagePath || '',
        },
      });
      triggerPortalRefresh();
      showToast('Portada del portal actualizada', 'success');
    } catch {
      showToast('No se pudo actualizar la portada', 'error');
    }
  };

  const handleRemoveHeroImage = async () => {
    try {
      if (settings.heroStoragePath || settings.heroImageUrl) {
        await deleteStorageFile(settings.heroStoragePath, settings.heroImageUrl);
      }
      await apiRequest('/api/portal-settings', {
        method: 'PUT',
        body: {
          heroImageUrl: '',
          heroStoragePath: '',
        },
      });
      triggerPortalRefresh();
      showToast('Imagen de portada retirada', 'info');
    } catch {
      showToast('No se pudo retirar la portada', 'error');
    }
  };

  const handleEmblemUpload = async (files: UploadedFileInfo[]) => {
    const f = files[0];
    if (!f) return;
    try {
      if (settings.customEmblemStoragePath) {
        await deleteStorageFile(settings.customEmblemStoragePath, settings.customEmblemUrl);
      }
      await apiRequest('/api/portal-settings', {
        method: 'PUT',
        body: {
          customEmblemUrl: f.url,
          customEmblemStoragePath: f.storagePath || '',
        },
      });
      await recordAudit({
        uid,
        actorName,
        actorRoleLabel,
        action: 'Actualizó el escudo o emblema oficial de Flandes',
        module: 'Editor del Portal',
        targetTitle: 'Escudo / Emblema institucional',
      });
      triggerPortalRefresh();
      showToast('Escudo de Flandes actualizado en todo el portal', 'success');
    } catch {
      showToast('No se pudo actualizar el escudo', 'error');
    }
  };

  const handleRemoveEmblem = async () => {
    try {
      if (settings.customEmblemStoragePath || settings.customEmblemUrl) {
        await deleteStorageFile(settings.customEmblemStoragePath, settings.customEmblemUrl);
      }
      await apiRequest('/api/portal-settings', {
        method: 'PUT',
        body: {
          customEmblemUrl: '',
          customEmblemStoragePath: '',
        },
      });
      triggerPortalRefresh();
      showToast('Se restauró el escudo institucional predeterminado', 'info');
    } catch {
      showToast('No se pudo restaurar el escudo', 'error');
    }
  };

  const handleCreateSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!schedThemeId || !schedStartDate || !schedEndDate) {
      showToast('Completa el tema y las fechas de programación.', 'info');
      return;
    }
    if (schedEndDate < schedStartDate) {
      showToast('La fecha final debe ser igual o posterior a la fecha inicial.', 'info');
      return;
    }
    const isCustomSelected = customThemes.some((c) => c.id === schedThemeId);
    setSavingSchedule(true);
    try {
      await apiRequest('/api/theme-schedules', {
        method: 'POST',
        body: {
          themeId: schedThemeId,
          customThemeId: isCustomSelected ? schedThemeId : '',
          startDate: schedStartDate,
          endDate: schedEndDate,
          priority: Math.max(1, Math.min(999, Number(schedPriority) || 100)),
          enabled: true,
          bannerOverride: schedBannerOverride.trim(),
          greetingOverride: schedGreetingOverride.trim(),
        },
      });
      setSchedBannerOverride('');
      setSchedGreetingOverride('');
      triggerPortalRefresh();
      showToast('Programación de tema creada correctamente', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo programar el tema', 'error');
    } finally {
      setSavingSchedule(false);
    }
  };

  const handleToggleSchedule = async (item: ThemeScheduleEntry) => {
    setUpdatingScheduleId(item.id);
    try {
      await apiRequest(`/api/theme-schedules/${item.id}`, {
        method: 'PATCH',
        body: { enabled: !item.enabled },
      });
      triggerPortalRefresh();
      showToast(item.enabled ? 'Programación pausada' : 'Programación activada', 'info');
    } catch {
      showToast('No se pudo actualizar la programación', 'error');
    } finally {
      setUpdatingScheduleId(null);
    }
  };

  const handleDeleteSchedule = async (id: string) => {
    setUpdatingScheduleId(id);
    try {
      await apiRequest(`/api/theme-schedules/${id}`, { method: 'DELETE' });
      triggerPortalRefresh();
      showToast('Programación eliminada', 'info');
    } catch {
      showToast('No se pudo eliminar la programación', 'error');
    } finally {
      setUpdatingScheduleId(null);
    }
  };

  const handleCreateCustomTheme = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customName.trim()) {
      showToast('Escribe un nombre para el tema personalizado.', 'info');
      return;
    }
    setSavingCustomTheme(true);
    try {
      const res = await apiRequest<{ id: string; ok: boolean }>('/api/custom-themes', {
        method: 'POST',
        body: {
          name: customName.trim(),
          subtitle: customSubtitle.trim(),
          greeting: customGreeting.trim() || customName.trim(),
          ribbonText: customRibbonText.trim(),
          primaryColor: customPrimaryColor,
          secondaryColor: customSecondaryColor,
          accentColor: customAccentColor,
          bannerImageUrl: customBannerImageUrl,
          patternId: customPatternId,
          ambientEffect: customAmbientEffect,
        },
      });
      setCustomName('');
      setCustomSubtitle('');
      setCustomGreeting('');
      setCustomRibbonText('');
      setCustomBannerImageUrl('');
      if (res?.id) {
        setPreviewThemeId(res.id);
      }
      triggerPortalRefresh();
      showToast('Tema personalizado creado y previsualizado', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo crear el tema personalizado', 'error');
    } finally {
      setSavingCustomTheme(false);
    }
  };

  const handleDeleteCustomTheme = async (id: string) => {
    setDeletingCustomId(id);
    try {
      await apiRequest(`/api/custom-themes/${id}`, { method: 'DELETE' });
      if (activeTheme === id) setActiveTheme('default');
      if (previewThemeId === id) setPreviewThemeId(null);
      setConfirmDeleteCustomId(null);
      triggerPortalRefresh();
      showToast('Tema personalizado eliminado', 'info');
    } catch {
      showToast('No se pudo eliminar el tema personalizado', 'error');
    } finally {
      setDeletingCustomId(null);
    }
  };

  const resolveThemeLabel = (themeId: string, customThemeId?: string) => {
    const targetId = customThemeId || themeId;
    const custom = customThemes.find((c) => c.id === targetId);
    if (custom) return `🎨 ${custom.name}`;
    const builtin = FESTIVE_THEMES.find((t) => t.id === targetId);
    return builtin ? `${builtin.emoji} ${builtin.name}` : targetId;
  };

  return (
    <div className="space-y-6">
      {/* Estado efectivo y modos */}
      <form onSubmit={handleSaveSettings} className="cmj-card p-6 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <Palette className="h-5 w-5 text-[var(--cmj-accent)]" />
            <div>
              <h2 className="text-xl font-bold text-slate-900 dark:text-white">
                Identidad, Temas Festivos y Portada Pública
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Personaliza la apariencia completa del portal según el calendario oficial de Flandes, Tolima y Colombia.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleRestoreInstitutional}
            disabled={savingSettings}
            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Restaurar identidad institucional
          </button>
        </div>

        {/* Resumen del tema efectivo actual */}
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/80 dark:bg-slate-950/60 p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-lg" aria-hidden="true">
                {resolvedTheme.emoji}
              </span>
              <p className="text-sm font-bold text-slate-900 dark:text-white">
                Tema efectivo actual: {resolvedTheme.name}
              </p>
              <span className="rounded-md border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-0.5 text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                {previewThemeId ? 'Vista previa local activa' : SOURCE_LABELS[resolvedTheme.source]}
              </span>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300">{resolvedTheme.greeting}</p>
          </div>
          {previewThemeId && (
            <button
              type="button"
              onClick={() => setPreviewThemeId(null)}
              className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl border border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/40 px-3 py-1.5 text-xs font-semibold text-amber-800 dark:text-amber-300 cursor-pointer whitespace-nowrap"
            >
              <EyeOff className="h-3.5 w-3.5" /> Salir de vista previa
            </button>
          )}
        </div>

        {/* Selector de modo de activación */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Modo de activación del tema
            </h3>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={showThemeCountdown}
                onChange={(e) => setShowThemeCountdown(e.target.checked)}
                className="h-4 w-4 rounded accent-[var(--cmj-accent)]"
              />
              Mostrar cuenta regresiva en el banner público
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
            {(
              [
                {
                  value: 'manual' as ThemeMode,
                  title: 'Selección manual',
                  desc: 'Usa exactamente el tema elegido abajo hasta que lo cambies.',
                },
                {
                  value: 'auto' as ThemeMode,
                  title: 'Automático (Colombia / Tolima)',
                  desc: 'Cambia según la fecha en zona horaria America/Bogota y fechas programadas activas.',
                },
                {
                  value: 'programado' as ThemeMode,
                  title: 'Programado por fechas',
                  desc: 'Prioriza tus rangos de fechas configurados abajo; si no hay ninguno activo, usa el manual.',
                },
              ] as const
            ).map((opt) => {
              const selected = themeMode === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setThemeMode(opt.value)}
                  className={`rounded-2xl border p-3.5 text-left transition-all cursor-pointer ${
                    selected
                      ? 'border-[var(--cmj-accent)] ring-2 ring-[var(--cmj-ring)] bg-slate-50 dark:bg-slate-900'
                      : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900 dark:text-white">
                      {opt.title}
                    </span>
                    {selected && <Check className="h-4 w-4 text-[var(--cmj-accent)]" />}
                  </div>
                  <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">{opt.desc}</p>
                </button>
              );
            })}
          </div>
        </div>

        {/* Filtros y buscador de catálogo */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'todos', label: `Todos (${FESTIVE_THEMES.length + customThemes.length})` },
                  { id: 'institucional', label: THEME_CATEGORY_LABELS.institucional },
                  { id: 'flandes_tolima', label: THEME_CATEGORY_LABELS.flandes_tolima },
                  { id: 'colombia', label: THEME_CATEGORY_LABELS.colombia },
                  { id: 'especial', label: THEME_CATEGORY_LABELS.especial },
                  {
                    id: 'personalizado',
                    label: `${THEME_CATEGORY_LABELS.personalizado} (${customThemes.length})`,
                  },
                ] as Array<{ id: CategoryFilter; label: string }>
              ).map((tab) => {
                const active = categoryFilter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setCategoryFilter(tab.id)}
                    className={`min-h-[34px] rounded-xl px-3 py-1.5 text-xs font-semibold transition-all cursor-pointer ${
                      active
                        ? 'bg-[var(--cmj-accent)] text-[var(--cmj-accent-contrast)]'
                        : 'border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div className="relative min-w-[220px] flex-1 max-w-xs">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={themeSearch}
                onChange={(e) => setThemeSearch(e.target.value)}
                placeholder="Buscar fecha o tema..."
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-8 pr-3 py-1.5 text-xs"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 max-h-[480px] overflow-y-auto pr-1">
            {filteredCustomThemes.map((custom) => {
              const isSelected = activeTheme === custom.id;
              const isPreview = previewThemeId === custom.id;
              const isConfirmDelete = confirmDeleteCustomId === custom.id;
              return (
                <div
                  key={custom.id}
                  className={`rounded-2xl border p-3.5 flex flex-col justify-between gap-2.5 transition-all ${
                    isSelected
                      ? 'border-[var(--cmj-accent)] ring-2 ring-[var(--cmj-ring)] bg-slate-50/80 dark:bg-slate-900'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/60'
                  }`}
                >
                  <div>
                    <div
                      className="h-2.5 w-full rounded-full mb-2.5"
                      style={{
                        background: `linear-gradient(90deg, ${custom.primaryColor}, ${custom.secondaryColor}, ${custom.accentColor})`,
                      }}
                    />
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-bold text-slate-900 dark:text-white">
                        🎨 {custom.name}
                      </p>
                      <span className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                        Personalizado
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">
                      {custom.subtitle || custom.greeting || 'Tema institucional personalizado'}
                    </p>
                    <div className="mt-2 flex items-center gap-1.5">
                      <span
                        className="h-3.5 w-3.5 rounded-full border border-slate-300 dark:border-slate-600"
                        style={{ backgroundColor: custom.primaryColor }}
                        title="Color primario"
                      />
                      <span
                        className="h-3.5 w-3.5 rounded-full border border-slate-300 dark:border-slate-600"
                        style={{ backgroundColor: custom.secondaryColor }}
                        title="Color secundario"
                      />
                      <span
                        className="h-3.5 w-3.5 rounded-full border border-slate-300 dark:border-slate-600"
                        style={{ backgroundColor: custom.accentColor }}
                        title="Color de acento"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => setActiveTheme(custom.id)}
                      className={`min-h-[32px] flex-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                        isSelected
                          ? 'bg-[var(--cmj-accent)] text-[var(--cmj-accent-contrast)]'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                      }`}
                    >
                      {isSelected ? 'Seleccionado' : 'Seleccionar'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewThemeId(isPreview ? null : custom.id)}
                      className={`min-h-[32px] inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                        isPreview
                          ? 'border-amber-400 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Eye className="h-3 w-3" />
                      {isPreview ? 'Quitar' : 'Probar'}
                    </button>
                    {isConfirmDelete ? (
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={deletingCustomId === custom.id}
                          onClick={() => handleDeleteCustomTheme(custom.id)}
                          className="min-h-[32px] rounded-lg bg-rose-600 px-2 py-1 text-[11px] font-semibold text-white cursor-pointer"
                        >
                          Sí
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteCustomId(null)}
                          className="min-h-[32px] rounded-lg border border-slate-300 dark:border-slate-700 px-2 py-1 text-[11px] font-semibold cursor-pointer"
                        >
                          No
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteCustomId(custom.id)}
                        aria-label={`Eliminar tema ${custom.name}`}
                        className="min-h-[32px] inline-flex items-center justify-center rounded-lg border border-rose-200 dark:border-rose-900/50 px-2 py-1 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}

            {filteredBuiltinThemes.map((t) => {
              const isSelected = activeTheme === t.id;
              const isPreview = previewThemeId === t.id;
              return (
                <div
                  key={t.id}
                  className={`rounded-2xl border p-3.5 flex flex-col justify-between gap-2.5 transition-all ${
                    isSelected
                      ? 'border-[var(--cmj-accent)] ring-2 ring-[var(--cmj-ring)] bg-slate-50/80 dark:bg-slate-900'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/60'
                  }`}
                >
                  <div>
                    <div className={`h-2.5 w-full rounded-full bg-gradient-to-r ${t.accentGradient} mb-2.5`} />
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-xs font-bold text-slate-900 dark:text-white">
                        {t.emoji} {t.name}
                      </p>
                      <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 shrink-0">
                        {THEME_CATEGORY_LABELS[t.category]}
                      </span>
                    </div>
                    <p className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">
                      {t.subtitle}
                    </p>
                    {t.calendarRule?.eventLabel && (
                      <p className="mt-1.5 text-[10px] font-medium text-slate-600 dark:text-slate-300">
                        📅 {t.calendarRule.eventLabel}
                      </p>
                    )}
                    <div className="mt-2 flex items-center gap-1.5">
                      <span
                        className="h-3.5 w-3.5 rounded-full border border-slate-300 dark:border-slate-600"
                        style={{ backgroundColor: t.light.accent }}
                        title="Acento modo claro"
                      />
                      <span
                        className="h-3.5 w-3.5 rounded-full border border-slate-300 dark:border-slate-600"
                        style={{ backgroundColor: t.light.secondary }}
                        title="Secundario"
                      />
                      <span
                        className="h-3.5 w-3.5 rounded-full border border-slate-300 dark:border-slate-600"
                        style={{ backgroundColor: t.dark.accent }}
                        title="Acento modo oscuro"
                      />
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 pt-1 border-t border-slate-100 dark:border-slate-800">
                    <button
                      type="button"
                      onClick={() => setActiveTheme(t.id)}
                      className={`min-h-[32px] flex-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                        isSelected
                          ? 'bg-[var(--cmj-accent)] text-[var(--cmj-accent-contrast)]'
                          : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 hover:bg-slate-200 dark:hover:bg-slate-700'
                      }`}
                    >
                      {isSelected ? 'Seleccionado' : 'Seleccionar'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setPreviewThemeId(isPreview ? null : t.id)}
                      className={`min-h-[32px] inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                        isPreview
                          ? 'border-amber-400 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                          : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      <Eye className="h-3 w-3" />
                      {isPreview ? 'Quitar' : 'Vista previa'}
                    </button>
                  </div>
                </div>
              );
            })}

            {filteredBuiltinThemes.length === 0 && filteredCustomThemes.length === 0 && (
              <div className="col-span-full py-8 text-center text-xs text-slate-500">
                No se encontraron temas con ese criterio de búsqueda.
              </div>
            )}
          </div>
        </div>

        {/* Textos institucionales y portada */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100 dark:border-slate-800">
          <input
            type="text"
            required
            value={heroTitle}
            onChange={(e) => setHeroTitle(e.target.value)}
            placeholder="Título principal del portal"
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm"
          />
          <input
            type="text"
            required
            value={heroSubtitle}
            onChange={(e) => setHeroSubtitle(e.target.value)}
            placeholder="Subtítulo"
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm"
          />
          <textarea
            rows={2}
            value={aboutText}
            onChange={(e) => setAboutText(e.target.value)}
            placeholder="¿Qué es el CMJ Flandes?"
            className="sm:col-span-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-xs"
          />
          <textarea
            rows={2}
            value={missionText}
            onChange={(e) => setMissionText(e.target.value)}
            placeholder="Misión"
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-xs"
          />
          <textarea
            rows={2}
            value={visionText}
            onChange={(e) => setVisionText(e.target.value)}
            placeholder="Visión"
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-xs"
          />
          <input
            type="email"
            value={contactEmail}
            onChange={(e) => setContactEmail(e.target.value)}
            placeholder="Correo público de contacto"
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-xs"
          />
          <input
            type="text"
            value={contactAddress}
            onChange={(e) => setContactAddress(e.target.value)}
            placeholder="Dirección física / punto de encuentro"
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-xs"
          />
        </div>

        <div className="space-y-2">
          {settings.heroImageUrl && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 p-3 bg-slate-50 dark:bg-slate-950">
              <div className="flex items-center gap-3">
                <img
                  src={settings.heroImageUrl}
                  alt="Portada actual"
                  className="h-14 w-24 rounded-xl object-cover"
                />
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Portada institucional actual
                </span>
              </div>
              <button
                type="button"
                onClick={handleRemoveHeroImage}
                className="inline-flex items-center gap-1 rounded-xl border border-rose-200 dark:border-rose-900/50 px-3 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer whitespace-nowrap"
              >
                <ImageOff className="h-3.5 w-3.5" /> Quitar imagen de portada
              </button>
            </div>
          )}
          <MediaUploader
            storageFolder="public/hero"
            imagePreset="cover"
            label="Imagen de portada institucional (opcional)"
            onUploaded={handleHeroUpload}
          />
        </div>

        <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 p-3 bg-slate-50 dark:bg-slate-950">
            <div className="flex items-center gap-3">
              {settings.customEmblemUrl ? (
                <img
                  src={settings.customEmblemUrl}
                  alt="Escudo personalizado CMJ Flandes"
                  className="h-14 w-14 rounded-xl object-cover ring-1 ring-slate-200 dark:ring-slate-700"
                />
              ) : (
                <div className="h-14 w-14 rounded-xl bg-emerald-800 text-white flex items-center justify-center text-[11px] font-bold">
                  Base
                </div>
              )}
              <div>
                <p className="text-xs font-bold text-slate-800 dark:text-slate-100">
                  Escudo / Emblema oficial de Flandes (reemplazable)
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {settings.customEmblemUrl
                    ? 'Emblema personalizado activo en encabezados, portada y pie de página.'
                    : 'Usa el escudo institucional base. Sube un PNG o SVG cuadrado para reemplazarlo.'}
                </p>
              </div>
            </div>
            {settings.customEmblemUrl && (
              <button
                type="button"
                onClick={handleRemoveEmblem}
                className="inline-flex items-center gap-1 rounded-xl border border-rose-200 dark:border-rose-900/50 px-3 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Restaurar escudo base
              </button>
            )}
          </div>
          <MediaUploader
            storageFolder="public/emblem"
            imagePreset="profile"
            label="Subir nuevo escudo o emblema de Flandes (cuadrado, PNG/JPG/WebP)"
            onUploaded={handleEmblemUpload}
          />
        </div>

        <button
          type="submit"
          disabled={savingSettings}
          className="min-h-[42px] inline-flex items-center gap-2 rounded-xl bg-[var(--cmj-accent)] px-5 py-2.5 text-xs font-semibold text-[var(--cmj-accent-contrast)] hover:opacity-95 cursor-pointer disabled:opacity-60 whitespace-nowrap"
        >
          <Sparkles className="h-4 w-4" />
          {savingSettings ? 'Guardando...' : 'Guardar configuración pública'}
        </button>
      </form>

      {/* Programación de fechas y calendario oficial */}
      <div className="cmj-card p-6 space-y-5">
        <div className="flex items-center gap-2">
          <CalendarClock className="h-5 w-5 text-[var(--cmj-accent)]" />
          <div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">
              Programación por Fechas y Calendario Oficial
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Define rangos especiales (con prioridad y mensajes propios) que aplican automáticamente en modo Automático o Programado.
            </p>
          </div>
        </div>

        <form
          onSubmit={handleCreateSchedule}
          className="grid grid-cols-1 md:grid-cols-6 gap-3 rounded-2xl border border-slate-200 dark:border-slate-800 p-4 bg-slate-50/70 dark:bg-slate-950/50"
        >
          <div className="md:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Tema a programar
            </label>
            <select
              value={schedThemeId}
              onChange={(e) => setSchedThemeId(e.target.value)}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
            >
              <optgroup label="Temas incorporados">
                {FESTIVE_THEMES.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.emoji} {t.name}
                  </option>
                ))}
              </optgroup>
              {customThemes.length > 0 && (
                <optgroup label="Temas personalizados">
                  {customThemes.map((c) => (
                    <option key={c.id} value={c.id}>
                      🎨 {c.name}
                    </option>
                  ))}
                </optgroup>
              )}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Fecha inicial
            </label>
            <input
              type="date"
              required
              value={schedStartDate}
              onChange={(e) => setSchedStartDate(e.target.value)}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Fecha final
            </label>
            <input
              type="date"
              required
              value={schedEndDate}
              onChange={(e) => setSchedEndDate(e.target.value)}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
              Prioridad (1-999)
            </label>
            <input
              type="number"
              min={1}
              max={999}
              value={schedPriority}
              onChange={(e) => setSchedPriority(Number(e.target.value) || 100)}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
            />
          </div>

          <div className="flex items-end">
            <button
              type="submit"
              disabled={savingSchedule}
              className="min-h-[38px] w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--cmj-accent)] px-3 py-2 text-xs font-semibold text-[var(--cmj-accent-contrast)] hover:opacity-95 cursor-pointer disabled:opacity-60"
            >
              <Plus className="h-3.5 w-3.5" />
              {savingSchedule ? 'Guardando...' : 'Programar'}
            </button>
          </div>

          <input
            type="text"
            value={schedBannerOverride}
            onChange={(e) => setSchedBannerOverride(e.target.value)}
            placeholder="Texto opcional para la franja del banner en este rango..."
            className="md:col-span-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
          />
          <input
            type="text"
            value={schedGreetingOverride}
            onChange={(e) => setSchedGreetingOverride(e.target.value)}
            placeholder="Saludo o mensaje corto opcional sobre la portada..."
            className="md:col-span-3 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
          />
        </form>

        {/* Lista de programaciones activas o registradas */}
        <div className="space-y-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Programaciones registradas ({themeSchedules.length})
          </h4>
          {themeSchedules.length === 0 ? (
            <p className="text-xs text-slate-500">
              Aún no hay rangos programados manualmente. En modo Automático se aplicará el calendario oficial de Colombia y Tolima.
            </p>
          ) : (
            <div className="space-y-2">
              {themeSchedules.map((sch) => {
                const isLiveToday =
                  sch.enabled !== false && sch.startDate <= todayBogota && todayBogota <= sch.endDate;
                return (
                  <div
                    key={sch.id}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 bg-white dark:bg-slate-950/60"
                  >
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-bold text-slate-900 dark:text-white">
                          {resolveThemeLabel(sch.themeId, sch.customThemeId)}
                        </span>
                        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          {sch.startDate} → {sch.endDate} · Prioridad {sch.priority}
                        </span>
                        {isLiveToday && (
                          <span className="rounded-md bg-emerald-100 dark:bg-emerald-950/60 px-2 py-0.5 text-[10px] font-bold text-emerald-800 dark:text-emerald-300">
                            Vigente hoy
                          </span>
                        )}
                        {!sch.enabled && (
                          <span className="rounded-md bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[10px] font-semibold text-slate-500">
                            Pausado
                          </span>
                        )}
                      </div>
                      {(sch.bannerOverride || sch.greetingOverride) && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400">
                          {sch.greetingOverride || sch.bannerOverride}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={updatingScheduleId === sch.id}
                        onClick={() => handleToggleSchedule(sch)}
                        className="min-h-[32px] inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        {sch.enabled ? (
                          <>
                            <Pause className="h-3 w-3" /> Pausar
                          </>
                        ) : (
                          <>
                            <Play className="h-3 w-3" /> Activar
                          </>
                        )}
                      </button>
                      <button
                        type="button"
                        disabled={updatingScheduleId === sch.id}
                        onClick={() => handleDeleteSchedule(sch.id)}
                        aria-label="Eliminar programación"
                        className="min-h-[32px] inline-flex items-center justify-center rounded-lg border border-rose-200 dark:border-rose-900/50 px-2.5 py-1 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Próximas fechas automáticas del calendario */}
        <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
            Próximas fechas automáticas (Flandes, Tolima y Colombia)
          </h4>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {upcomingEvents.map((ev) => (
              <div
                key={`${ev.themeId}-${ev.eventDate}`}
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2 text-xs bg-slate-50/60 dark:bg-slate-950/40"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                    {ev.emoji} {ev.eventLabel}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {ev.eventDate} ·{' '}
                    {ev.daysUntil === 0
                      ? 'Hoy'
                      : ev.daysUntil === 1
                      ? 'Falta 1 día'
                      : `En ${ev.daysUntil} días`}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setSchedThemeId(ev.themeId);
                    setSchedStartDate(ev.eventDate);
                    setSchedEndDate(ev.eventDate);
                  }}
                  className="shrink-0 rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-white dark:hover:bg-slate-800 cursor-pointer"
                >
                  Usar fecha
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Creador de temas personalizados */}
      <form onSubmit={handleCreateCustomTheme} className="cmj-card p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white">
              Creador de Temas Personalizados
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Crea identidades propias para campañas municipales, encuentros juveniles o eventos especiales con contraste AA verificado.
            </p>
          </div>
          <span
            className="rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-[11px] font-semibold"
            style={{
              backgroundColor: customPrimaryColor,
              color: primaryContrast.recommendedText,
            }}
          >
            Contraste primario: {primaryContrast.bestRatio.toFixed(1)}:1{' '}
            {primaryContrast.bestRatio >= 4.5 ? '(AA)' : '(Ajustado automáticamente)'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input
            type="text"
            required
            value={customName}
            onChange={(e) => setCustomName(e.target.value)}
            placeholder="Nombre del tema (ej. Festival del Río Flandes)"
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-xs"
          />
          <input
            type="text"
            value={customSubtitle}
            onChange={(e) => setCustomSubtitle(e.target.value)}
            placeholder="Subtítulo descriptivo"
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-xs"
          />
          <input
            type="text"
            value={customGreeting}
            onChange={(e) => setCustomGreeting(e.target.value)}
            placeholder="Saludo sobre la portada (opcional)"
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-xs"
          />
          <input
            type="text"
            value={customRibbonText}
            onChange={(e) => setCustomRibbonText(e.target.value)}
            placeholder="Texto para el banner superior (opcional)"
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-xs"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          <label className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300">Color primario</span>
            <input
              type="color"
              value={customPrimaryColor}
              onChange={(e) => setCustomPrimaryColor(e.target.value)}
              className="h-7 w-10 rounded border-0 bg-transparent cursor-pointer"
            />
          </label>
          <label className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300">Secundario</span>
            <input
              type="color"
              value={customSecondaryColor}
              onChange={(e) => setCustomSecondaryColor(e.target.value)}
              className="h-7 w-10 rounded border-0 bg-transparent cursor-pointer"
            />
          </label>
          <label className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300">Acento botones</span>
            <input
              type="color"
              value={customAccentColor}
              onChange={(e) => setCustomAccentColor(e.target.value)}
              className="h-7 w-10 rounded border-0 bg-transparent cursor-pointer"
            />
          </label>
          <select
            value={customPatternId}
            onChange={(e) => setCustomPatternId(e.target.value as ThemePatternId)}
            aria-label="Patrón de fondo"
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
          >
            {PATTERN_OPTIONS.map((p) => (
              <option key={p.value} value={p.value}>
                {p.label}
              </option>
            ))}
          </select>
          <select
            value={customAmbientEffect}
            onChange={(e) => setCustomAmbientEffect(e.target.value as ThemeAmbientEffect)}
            aria-label="Efecto ambiental"
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
          >
            {AMBIENT_OPTIONS.map((a) => (
              <option key={a.value} value={a.value}>
                {a.label}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-2">
          <MediaUploader
            storageFolder="public/themes"
            imagePreset="cover"
            label="Imagen de banner opcional para el tema personalizado"
            onUploaded={(files) => {
              if (files[0]?.url) setCustomBannerImageUrl(files[0].url);
            }}
          />
          {customBannerImageUrl && (
            <p className="text-[11px] text-emerald-700 dark:text-emerald-400 font-medium">
              Imagen de banner lista para el nuevo tema.
            </p>
          )}
        </div>

        <button
          type="submit"
          disabled={savingCustomTheme}
          className="min-h-[40px] inline-flex items-center gap-2 rounded-xl bg-[var(--cmj-accent)] px-4 py-2 text-xs font-semibold text-[var(--cmj-accent-contrast)] hover:opacity-95 cursor-pointer disabled:opacity-60"
        >
          <Plus className="h-4 w-4" />
          {savingCustomTheme ? 'Creando tema...' : 'Crear tema personalizado'}
        </button>
      </form>
    </div>
  );
}
export default PortalSettingsTab;
