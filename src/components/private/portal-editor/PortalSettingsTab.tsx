import React, { useEffect, useState } from 'react';
import { Eye, FileText, Palette } from 'lucide-react';
import { apiRequest, triggerPortalRefresh } from '../../../lib/apiClient';
import { deleteStorageFile } from '../../../lib/storageUtils';
import { useUnsavedChangesGuard } from '../../../lib/unsavedChanges';
import type {
  CustomFestiveTheme,
  FestiveThemeId,
  PortalSettings,
  RoleLabel,
  ThemeMode,
  ThemeScheduleEntry,
} from '../../../types/cmj';
import type { UploadedFileInfo } from '../../MediaUploader';
import { useToast } from '../../ToastProvider';
import { usePortalTheme } from '../../theme/ThemeProvider';
import { recordAudit } from '../auditHelper';
import { IdentityTextsSubtab } from './IdentityTextsSubtab';
import { PortalLivePreviewModal } from './PortalLivePreviewModal';
import { ThemeSettingsSubtab } from './ThemeSettingsSubtab';

type SettingsSubtab = 'textos' | 'temas';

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

  const [subtab, setSubtab] = useState<SettingsSubtab>('textos');
  const [previewModalOpen, setPreviewModalOpen] = useState(false);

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

  const persistPortalSettings = async (override?: Partial<{ activeTheme: FestiveThemeId; themeMode: ThemeMode }>) => {
    const nextTheme = override?.activeTheme ?? activeTheme;
    const nextMode = override?.themeMode ?? themeMode;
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
          activeTheme: nextTheme,
          themeMode: nextMode,
          showThemeCountdown,
        },
      });
      await recordAudit({
        uid,
        actorName,
        actorRoleLabel,
        action: 'Actualizó identidad y tema del portal público',
        module: 'Editor del Portal',
        targetTitle: `Modo ${nextMode} · Tema ${nextTheme}`,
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

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    await persistPortalSettings();
  };

  const handleRestoreInstitutional = async () => {
    setActiveTheme('default');
    setThemeMode('manual');
    await persistPortalSettings({ activeTheme: 'default', themeMode: 'manual' });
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
        body: { heroImageUrl: f.url, heroStoragePath: f.storagePath || '' },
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
        body: { heroImageUrl: '', heroStoragePath: '' },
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
        body: { customEmblemUrl: f.url, customEmblemStoragePath: f.storagePath || '' },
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
        body: { customEmblemUrl: '', customEmblemStoragePath: '' },
      });
      triggerPortalRefresh();
      showToast('Se restauró el escudo institucional predeterminado', 'info');
    } catch {
      showToast('No se pudo restaurar el escudo', 'error');
    }
  };

  return (
    <div className="space-y-4">
      <div className="cmj-card p-2 flex flex-wrap items-center justify-between gap-2">
        <div role="tablist" aria-label="Subsecciones de identidad del portal" className="flex flex-wrap gap-1.5">
          <button
            role="tab"
            aria-selected={subtab === 'textos'}
            type="button"
            onClick={() => setSubtab('textos')}
            className={`min-h-[40px] inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer ${
              subtab === 'textos'
                ? 'bg-[var(--cmj-accent)] text-[var(--cmj-accent-contrast)]'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <FileText className="h-4 w-4" />
            Textos, Portada y Escudo
          </button>
          <button
            role="tab"
            aria-selected={subtab === 'temas'}
            type="button"
            onClick={() => setSubtab('temas')}
            className={`min-h-[40px] inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold cursor-pointer ${
              subtab === 'temas'
                ? 'bg-[var(--cmj-accent)] text-[var(--cmj-accent-contrast)]'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Palette className="h-4 w-4" />
            Temas Festivos y Programación
          </button>
        </div>

        <button
          type="button"
          onClick={() => setPreviewModalOpen(true)}
          className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
        >
          <Eye className="h-3.5 w-3.5 text-[var(--cmj-accent)]" />
          Vista previa pública
        </button>
      </div>

      {subtab === 'textos' ? (
        <IdentityTextsSubtab
          settings={settings}
          heroTitle={heroTitle}
          setHeroTitle={setHeroTitle}
          heroSubtitle={heroSubtitle}
          setHeroSubtitle={setHeroSubtitle}
          aboutText={aboutText}
          setAboutText={setAboutText}
          missionText={missionText}
          setMissionText={setMissionText}
          visionText={visionText}
          setVisionText={setVisionText}
          contactEmail={contactEmail}
          setContactEmail={setContactEmail}
          contactAddress={contactAddress}
          setContactAddress={setContactAddress}
          savingSettings={savingSettings}
          isDirtySettings={isDirtySettings}
          onOpenPreview={() => setPreviewModalOpen(true)}
          onSaveSettings={handleSaveSettings}
          onHeroUpload={handleHeroUpload}
          onRemoveHeroImage={handleRemoveHeroImage}
          onEmblemUpload={handleEmblemUpload}
          onRemoveEmblem={handleRemoveEmblem}
        />
      ) : (
        <ThemeSettingsSubtab
          activeTheme={activeTheme}
          setActiveTheme={setActiveTheme}
          themeMode={themeMode}
          setThemeMode={setThemeMode}
          showThemeCountdown={showThemeCountdown}
          setShowThemeCountdown={setShowThemeCountdown}
          customThemes={customThemes}
          themeSchedules={themeSchedules}
          resolvedTheme={resolvedTheme}
          previewThemeId={previewThemeId}
          setPreviewThemeId={setPreviewThemeId}
          savingSettings={savingSettings}
          onSaveThemeSelection={() => persistPortalSettings()}
          onRestoreInstitutional={handleRestoreInstitutional}
        />
      )}

      <PortalLivePreviewModal
        open={previewModalOpen}
        onClose={() => setPreviewModalOpen(false)}
        heroTitle={heroTitle}
        heroSubtitle={heroSubtitle}
        heroImageUrl={settings.heroImageUrl}
        customEmblemUrl={settings.customEmblemUrl}
        aboutText={aboutText}
        missionText={missionText}
        visionText={visionText}
        contactEmail={contactEmail}
        contactAddress={contactAddress}
        resolvedTheme={resolvedTheme}
        showThemeCountdown={showThemeCountdown}
      />
    </div>
  );
}
export default PortalSettingsTab;
