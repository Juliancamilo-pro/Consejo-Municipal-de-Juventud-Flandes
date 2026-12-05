import React, { useMemo } from 'react';
import { CheckCircle2, FileCheck2, FilePlus2, Globe, Sparkles, Trash2 } from 'lucide-react';
import { computeSessionQuorum, getEffectiveAttendanceMap } from '../../../lib/attendanceUtils';
import type {
  ActaTemplateType,
  AttendanceRecord,
  Commission,
  CouncilSession,
  CouncilVote,
} from '../../../types/cmj';
import { MediaUploader } from '../../MediaUploader';
import { useToast } from '../../ToastProvider';
import { ResponsiveModal } from '../../ui/DataTableUI';
import { ACTA_TEMPLATES } from './actasShared';

export function ActaCreateModal({
  open,
  onClose,
  sessions,
  attendanceRecords = [],
  votes = [],
  commissions,
  createMode,
  onCreateModeChange,
  newConsecutive,
  onConsecutiveChange,
  newTemplateId,
  onTemplateChange,
  newSessionId,
  onSessionSelect,
  newCommissionId,
  onCommissionChange,
  newYear,
  onYearChange,
  newTitle,
  onTitleChange,
  newDate,
  onDateChange,
  newLocation,
  onLocationChange,
  newScannedPdfUrl,
  newScannedPdfName,
  onScannedPdfChange,
  newPublishImmediately,
  onPublishImmediatelyChange,
  newRedactImmediately,
  onRedactImmediatelyChange,
  creating,
  onSubmit,
}: {
  open: boolean;
  onClose: () => void;
  sessions: CouncilSession[];
  attendanceRecords?: AttendanceRecord[];
  votes?: CouncilVote[];
  commissions: Commission[];
  createMode: 'redactar' | 'pdf';
  onCreateModeChange: (v: 'redactar' | 'pdf') => void;
  newConsecutive: string;
  onConsecutiveChange: (v: string) => void;
  newTemplateId: ActaTemplateType;
  onTemplateChange: (v: ActaTemplateType) => void;
  newSessionId: string;
  onSessionSelect: (sid: string) => void;
  newCommissionId: string;
  onCommissionChange: (v: string) => void;
  newYear: number;
  onYearChange: (v: number) => void;
  newTitle: string;
  onTitleChange: (v: string) => void;
  newDate: string;
  onDateChange: (v: string) => void;
  newLocation: string;
  onLocationChange: (v: string) => void;
  newScannedPdfUrl: string;
  newScannedPdfName: string;
  onScannedPdfChange: (url: string, name: string) => void;
  newPublishImmediately: boolean;
  onPublishImmediatelyChange: (v: boolean) => void;
  newRedactImmediately: boolean;
  onRedactImmediatelyChange: (v: boolean) => void;
  creating: boolean;
  onSubmit: (e: React.FormEvent) => void;
}) {
  const { showToast } = useToast();

  const prefillSummary = useMemo(() => {
    if (!newSessionId) return null;
    const sess = sessions.find((s) => s.id === newSessionId);
    if (!sess) return null;
    const effMap = getEffectiveAttendanceMap(sess, attendanceRecords);
    const q = computeSessionQuorum(sess, [], attendanceRecords);
    const linkedVotes = votes.filter((v) => v.sessionId === sess.id);
    return {
      quorumText: `${q.presentForQuorum}/${q.quorumRequired}`,
      attendanceCount: Object.keys(effMap).length,
      votesCount: linkedVotes.length,
      hasAgenda: Boolean(sess.agenda?.trim()),
    };
  }, [newSessionId, sessions, attendanceRecords, votes]);

  return (
    <ResponsiveModal
      open={open}
      onClose={onClose}
      title="Nueva Acta Oficial"
      subtitle={`Consecutivo secuencial sin colisiones · Vigencia ${newYear}`}
      maxWidthClass="sm:max-w-2xl"
    >
      <form onSubmit={onSubmit} className="space-y-4">
        <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 p-1">
          <button
            type="button"
            onClick={() => onCreateModeChange('redactar')}
            className={`min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors ${
              createMode === 'redactar'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
            }`}
          >
            <FilePlus2 className="h-3.5 w-3.5" /> Redactar en la página
          </button>
          <button
            type="button"
            onClick={() => onCreateModeChange('pdf')}
            className={`min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer whitespace-nowrap transition-colors ${
              createMode === 'pdf'
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
            }`}
          >
            <FileCheck2 className="h-3.5 w-3.5" /> Subir PDF firmado/escaneado
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {createMode === 'redactar' ? (
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                Plantilla institucional
              </label>
              <select
                value={newTemplateId}
                onChange={(e) => onTemplateChange(e.target.value as ActaTemplateType)}
                className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
              >
                {ACTA_TEMPLATES.filter((t) => t.id !== 'correccion').map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.label}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                Consecutivo (opcional, o automático)
              </label>
              <input
                type="text"
                value={newConsecutive}
                onChange={(e) => onConsecutiveChange(e.target.value)}
                placeholder={`Automático (ej: Acta No. 001 de ${newYear})`}
                className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono-num"
              />
            </div>
          )}

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Vigencia (Año)
            </label>
            <input
              type="number"
              value={newYear}
              onChange={(e) => onYearChange(Number(e.target.value))}
              min={2020}
              max={2040}
              className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono-num"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Vincular sesión (autocompleta datos)
            </label>
            <select
              value={newSessionId}
              onChange={(e) => onSessionSelect(e.target.value)}
              className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
            >
              <option value="">Sin sesión vinculada</option>
              {sessions.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.dateIso} · {s.title}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Ámbito / Comisión
            </label>
            <select
              value={newCommissionId}
              onChange={(e) => onCommissionChange(e.target.value)}
              className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
            >
              <option value="">Plenaria General CMJ</option>
              {commissions.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {createMode === 'redactar' && (
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Consecutivo personalizado (opcional)
            </label>
            <input
              type="text"
              value={newConsecutive}
              onChange={(e) => onConsecutiveChange(e.target.value)}
              placeholder={`Dejar vacío para asignar consecutivo automático ${newYear}`}
              className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono-num"
            />
          </div>
        )}

        {prefillSummary && (
          <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/20 p-3.5 text-xs space-y-1">
            <p className="font-bold text-emerald-800 dark:text-emerald-300 flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5" /> Autocompletado automático desde la sesión:
            </p>
            <div className="flex flex-wrap gap-3 text-[11px] text-emerald-900 dark:text-emerald-200">
              <span className="inline-flex items-center gap-1">
                <CheckCircle2 className="h-3 w-3" /> Quórum {prefillSummary.quorumText}
              </span>
              <span className="inline-flex items-center gap-1">
                <CheckCircle2 className="h-3 w-3" /> {prefillSummary.attendanceCount} registros asistencia
              </span>
              <span className="inline-flex items-center gap-1">
                <CheckCircle2 className="h-3 w-3" /> {prefillSummary.votesCount} votaciones vinculadas
              </span>
              {prefillSummary.hasAgenda && (
                <span className="inline-flex items-center gap-1">
                  <CheckCircle2 className="h-3 w-3" /> Orden del día copiado
                </span>
              )}
            </div>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-3">
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Título oficial del acta *
            </label>
            <input
              type="text"
              required
              value={newTitle}
              onChange={(e) => onTitleChange(e.target.value)}
              placeholder="Ej: Plenaria Ordinaria de Mayo"
              className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-xs"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Fecha de reunión
            </label>
            <input
              type="date"
              value={newDate}
              onChange={(e) => onDateChange(e.target.value)}
              className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Lugar de reunión
            </label>
            <input
              type="text"
              value={newLocation}
              onChange={(e) => onLocationChange(e.target.value)}
              placeholder="Lugar de reunión"
              className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
            />
          </div>
        </div>

        {createMode === 'pdf' && (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <FileCheck2 className="h-4 w-4 text-emerald-700" />
                Documento PDF del Acta *
              </p>
              {newScannedPdfUrl && (
                <div className="flex items-center gap-2 text-xs">
                  <a
                    href={newScannedPdfUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="font-bold text-emerald-700 dark:text-emerald-400 hover:underline truncate max-w-[200px]"
                  >
                    {newScannedPdfName || 'PDF adjunto listo'}
                  </a>
                  <button
                    type="button"
                    onClick={() => onScannedPdfChange('', '')}
                    className="text-rose-600 hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Trash2 className="h-3 w-3" /> Quitar
                  </button>
                </div>
              )}
            </div>
            <MediaUploader
              storageFolder="actas/scanned/new"
              label="Seleccionar archivo PDF (máx. 20 MB)"
              helperText="Sube directamente el acta en formato PDF sin tener que redactar las 7 secciones."
              onUploaded={(files) => {
                const first = files[0];
                if (!first) return;
                const isPdf =
                  first.mimeType.toLowerCase().includes('pdf') ||
                  first.fileName.toLowerCase().endsWith('.pdf');
                if (!isPdf) {
                  showToast('Por favor selecciona un archivo en formato PDF (.pdf).', 'error');
                  return;
                }
                onScannedPdfChange(first.url, first.fileName);
                if (!newTitle.trim()) {
                  onTitleChange(first.fileName.replace(/\.pdf$/i, ''));
                }
              }}
            />
          </div>
        )}

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3.5 space-y-2">
          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-100 cursor-pointer">
            <input
              type="checkbox"
              checked={newPublishImmediately}
              onChange={(e) => onPublishImmediatelyChange(e.target.checked)}
              className="rounded border-slate-300 text-emerald-700"
            />
            <Globe className="h-3.5 w-3.5 text-emerald-700" />
            Publicar de una vez en el portal público de Transparencia
          </label>
          {newPublishImmediately && (
            <label className="ml-6 flex items-center gap-2 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={newRedactImmediately}
                onChange={(e) => onRedactImmediatelyChange(e.target.checked)}
                className="rounded border-slate-300 text-emerald-700"
              />
              Ocultar detalle sensible en la vista ciudadana (resumen ejecutivo)
            </label>
          )}
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[42px] sm:min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={creating || (createMode === 'pdf' && !newScannedPdfUrl)}
            className="min-h-[42px] sm:min-h-[38px] rounded-xl bg-emerald-700 px-5 py-2 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 cursor-pointer whitespace-nowrap"
          >
            {creating
              ? 'Guardando...'
              : createMode === 'pdf'
                ? newPublishImmediately
                  ? 'Subir PDF y publicar acta'
                  : 'Guardar acta con PDF'
                : newPublishImmediately
                  ? 'Crear y publicar acta'
                  : 'Crear borrador de acta'}
          </button>
        </div>
      </form>
    </ResponsiveModal>
  );
}
