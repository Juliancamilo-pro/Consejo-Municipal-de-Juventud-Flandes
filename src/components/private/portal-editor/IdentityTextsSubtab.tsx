import React from 'react';
import { Eye, ImageOff, RotateCcw, Sparkles } from 'lucide-react';
import type { PortalSettings } from '../../../types/cmj';
import { MediaUploader, type UploadedFileInfo } from '../../MediaUploader';

export function IdentityTextsSubtab({
  settings,
  heroTitle,
  setHeroTitle,
  heroSubtitle,
  setHeroSubtitle,
  aboutText,
  setAboutText,
  missionText,
  setMissionText,
  visionText,
  setVisionText,
  contactEmail,
  setContactEmail,
  contactAddress,
  setContactAddress,
  savingSettings,
  isDirtySettings,
  onOpenPreview,
  onSaveSettings,
  onHeroUpload,
  onRemoveHeroImage,
  onEmblemUpload,
  onRemoveEmblem,
}: {
  settings: PortalSettings;
  heroTitle: string;
  setHeroTitle: (val: string) => void;
  heroSubtitle: string;
  setHeroSubtitle: (val: string) => void;
  aboutText: string;
  setAboutText: (val: string) => void;
  missionText: string;
  setMissionText: (val: string) => void;
  visionText: string;
  setVisionText: (val: string) => void;
  contactEmail: string;
  setContactEmail: (val: string) => void;
  contactAddress: string;
  setContactAddress: (val: string) => void;
  savingSettings: boolean;
  isDirtySettings: boolean;
  onOpenPreview: () => void;
  onSaveSettings: (e: React.FormEvent) => void;
  onHeroUpload: (files: UploadedFileInfo[]) => void;
  onRemoveHeroImage: () => void;
  onEmblemUpload: (files: UploadedFileInfo[]) => void;
  onRemoveEmblem: () => void;
}) {
  return (
    <form onSubmit={onSaveSettings} className="cmj-card p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            Textos Institucionales, Portada y Escudo Oficial
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Edita la presentación pública del CMJ Flandes y verifica cómo se verá antes de guardar.
          </p>
        </div>
        <button
          type="button"
          onClick={onOpenPreview}
          className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap"
        >
          <Eye className="h-3.5 w-3.5 text-[var(--cmj-accent)]" />
          Vista previa en vivo
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
            Título principal del portal
          </label>
          <input
            type="text"
            required
            value={heroTitle}
            onChange={(e) => setHeroTitle(e.target.value)}
            placeholder="Título principal del portal"
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm"
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
            Subtítulo institucional
          </label>
          <input
            type="text"
            required
            value={heroSubtitle}
            onChange={(e) => setHeroSubtitle(e.target.value)}
            placeholder="Subtítulo"
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm"
          />
        </div>
        <div className="sm:col-span-2">
          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
            ¿Qué es el CMJ Flandes?
          </label>
          <textarea
            rows={2}
            value={aboutText}
            onChange={(e) => setAboutText(e.target.value)}
            placeholder="Descripción institucional para el portal público"
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-xs"
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
            Misión
          </label>
          <textarea
            rows={2}
            value={missionText}
            onChange={(e) => setMissionText(e.target.value)}
            placeholder="Misión del Consejo Municipal de Juventudes"
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-xs"
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
            Visión
          </label>
          <textarea
            rows={2}
            value={visionText}
            onChange={(e) => setVisionText(e.target.value)}
            placeholder="Visión estratégica juvenil"
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-xs"
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
            Correo público de contacto
          </label>
          <input
            type="email"
            value={contactEmail}
            onChange={(e) => setContactEmail(e.target.value)}
            placeholder="correo@flandes-tolima.gov.co"
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-xs"
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
            Dirección física / punto de encuentro
          </label>
          <input
            type="text"
            value={contactAddress}
            onChange={(e) => setContactAddress(e.target.value)}
            placeholder="Palacio Municipal / Casa de la Juventud"
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-xs"
          />
        </div>
      </div>

      {/* Portada */}
      <div className="space-y-2 pt-2 border-t border-slate-100 dark:border-slate-800">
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
              onClick={onRemoveHeroImage}
              className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-rose-200 dark:border-rose-900/50 px-3 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer whitespace-nowrap"
            >
              <ImageOff className="h-3.5 w-3.5" /> Quitar imagen de portada
            </button>
          </div>
        )}
        <MediaUploader
          storageFolder="public/hero"
          imagePreset="cover"
          label="Imagen de portada institucional (opcional)"
          onUploaded={onHeroUpload}
        />
      </div>

      {/* Escudo / Emblema */}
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
              onClick={onRemoveEmblem}
              className="min-h-[38px] inline-flex items-center gap-1 rounded-xl border border-rose-200 dark:border-rose-900/50 px-3 py-1.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer whitespace-nowrap"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Restaurar escudo base
            </button>
          )}
        </div>
        <MediaUploader
          storageFolder="public/emblem"
          imagePreset="profile"
          label="Subir nuevo escudo o emblema de Flandes (cuadrado, PNG/JPG/WebP)"
          onUploaded={onEmblemUpload}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
        <span className="text-xs text-slate-500 dark:text-slate-400">
          {isDirtySettings
            ? 'Tienes cambios pendientes por guardar.'
            : 'La identidad y textos están sincronizados.'}
        </span>
        <button
          type="submit"
          disabled={savingSettings}
          className="min-h-[42px] inline-flex items-center gap-2 rounded-xl bg-[var(--cmj-accent)] px-5 py-2.5 text-xs font-semibold text-[var(--cmj-accent-contrast)] hover:opacity-95 cursor-pointer disabled:opacity-60 whitespace-nowrap"
        >
          <Sparkles className="h-4 w-4" />
          {savingSettings ? 'Guardando...' : 'Guardar configuración pública'}
        </button>
      </div>
    </form>
  );
}
