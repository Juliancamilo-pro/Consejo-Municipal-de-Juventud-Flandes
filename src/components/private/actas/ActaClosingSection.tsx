import React from 'react';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  Clock,
  FileCheck2,
  MapPin,
  Send,
  Sparkles,
} from 'lucide-react';
import {
  evaluateActaReadiness,
  generateClosingTextFromTemplate,
} from '../../../lib/actasLogic';
import type { ActaStructuredData, Commitment } from '../../../types/cmj';

export function ActaClosingSection({
  locked,
  actaStatus,
  consecutive,
  title,
  meetingDate,
  timeRange,
  onTimeRangeChange,
  location,
  quorumCount,
  quorumRequired,
  agenda,
  development,
  propositions,
  commitmentsSummary,
  closingNotes,
  onClosingNotesChange,
  linkedVoteIds,
  commitments,
  structuredData,
  onUpdateStructuredData,
  onSendForReviewOrSign,
}: {
  locked: boolean;
  actaStatus: string;
  consecutive: string;
  title: string;
  meetingDate: string;
  timeRange: string;
  onTimeRangeChange: (v: string) => void;
  location: string;
  quorumCount: number;
  quorumRequired: number;
  agenda: string;
  development: string;
  propositions: string;
  commitmentsSummary: string;
  closingNotes: string;
  onClosingNotesChange: (v: string) => void;
  linkedVoteIds: string[];
  commitments: Commitment[];
  structuredData: ActaStructuredData;
  onUpdateStructuredData: (updater: (prev: ActaStructuredData) => ActaStructuredData) => void;
  onSendForReviewOrSign?: () => Promise<void> | void;
}) {
  const readiness = evaluateActaReadiness({
    title,
    meetingDate,
    location,
    quorumCount,
    quorumRequired,
    agenda,
    development,
    propositions,
    commitmentsSummary,
    closingNotes,
    linkedVoteIds,
    commitments,
    structuredData,
  });

  const handleSetClosingTimeNow = () => {
    if (locked) return;
    const nowStr = new Date().toLocaleTimeString('es-CO', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    onUpdateStructuredData((prev) => ({
      ...prev,
      closingTime: nowStr,
    }));
    if (timeRange.includes('-')) {
      const startPart = timeRange.split('-')[0].trim();
      onTimeRangeChange(`${startPart} - ${nowStr}`);
    } else if (timeRange.trim()) {
      onTimeRangeChange(`${timeRange.trim()} - ${nowStr}`);
    } else {
      onTimeRangeChange(`Cierre ${nowStr}`);
    }
  };

  const handleApplyClosingTemplate = () => {
    if (locked) return;
    const text = generateClosingTextFromTemplate({
      consecutive,
      meetingDate,
      closingTime: structuredData.closingTime,
      location,
      quorumCount,
      quorumRequired,
      nextSessionDate: structuredData.nextSessionDate,
      nextSessionLocation: structuredData.nextSessionLocation,
    });
    onClosingNotesChange(text);
  };

  const toggleChecklistOverride = (
    key: keyof NonNullable<ActaStructuredData['closingChecklist']>,
    currentVal: boolean
  ) => {
    if (locked) return;
    onUpdateStructuredData((prev) => ({
      ...prev,
      closingChecklist: {
        ...(prev.closingChecklist || {}),
        [key]: !currentVal,
      },
    }));
  };

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-xs font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
            <FileCheck2 className="h-4 w-4" />
            Sección 7 · Cierre, Constancias Finales y Validación Pre-Firma
          </h4>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Registra la hora oficial de clausura, próxima convocatoria y verifica requisitos antes de enviar a firmas.
          </p>
        </div>

        {!locked && (
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={handleSetClosingTimeNow}
              className="min-h-[34px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-emerald-600 cursor-pointer"
            >
              <Clock className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" /> Registrar hora de cierre
            </button>
            <button
              type="button"
              onClick={handleApplyClosingTemplate}
              className="min-h-[34px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-3 py-1 text-xs font-bold text-white hover:bg-emerald-800 cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5" /> Generar cierre formal
            </button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">
            Hora de cierre
          </label>
          <input
            type="time"
            disabled={locked}
            value={structuredData.closingTime || ''}
            onChange={(e) =>
              onUpdateStructuredData((prev) => ({
                ...prev,
                closingTime: e.target.value,
              }))
            }
            className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs font-mono-num"
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1 flex items-center gap-1">
            <Calendar className="h-3 w-3" /> Próxima sesión (fecha)
          </label>
          <input
            type="date"
            disabled={locked}
            value={structuredData.nextSessionDate || ''}
            onChange={(e) =>
              onUpdateStructuredData((prev) => ({
                ...prev,
                nextSessionDate: e.target.value,
              }))
            }
            className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs"
          />
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1 flex items-center gap-1">
            <MapPin className="h-3 w-3" /> Lugar próxima sesión
          </label>
          <input
            type="text"
            disabled={locked}
            value={structuredData.nextSessionLocation || ''}
            onChange={(e) =>
              onUpdateStructuredData((prev) => ({
                ...prev,
                nextSessionLocation: e.target.value,
              }))
            }
            placeholder="Ej: Recinto CMJ — Alcaldía de Flandes"
            className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs"
          />
        </div>
      </div>

      <div>
        <label className="block text-[11px] font-semibold text-slate-500 mb-1">
          Constancias finales y texto de clausura
        </label>
        <textarea
          rows={3}
          disabled={locked}
          value={closingNotes}
          onChange={(e) => onClosingNotesChange(e.target.value)}
          placeholder="Agotado el orden del día, se clausura la sesión dejando constancia..."
          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-xs leading-relaxed disabled:opacity-60"
        />
      </div>

      {/* Checklist pre-firma */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-extrabold text-slate-900 dark:text-white">
            Checklist Pre-Firma Institucional ({readiness.completedSections} de {readiness.totalSections} secciones completas · {readiness.percent}%)
          </p>
          <span
            className={`text-[11px] font-bold ${
              readiness.readyToSendForSignature
                ? 'text-emerald-700 dark:text-emerald-400'
                : 'text-amber-700 dark:text-amber-400'
            }`}
          >
            {readiness.readyToSendForSignature ? 'Lista para enviar a firma' : 'Faltan validaciones'}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
          {(
            [
              { key: 'quorumVerified', label: 'Quórum verificado en Sección 2', ok: readiness.checklist.quorumVerified },
              { key: 'agendaApproved', label: 'Orden del día aprobado en Sección 3', ok: readiness.checklist.agendaApproved },
              {
                key: 'votesLinkedOrConfirmed',
                label: 'Votaciones vinculadas o confirmadas (Sección 5)',
                ok: readiness.checklist.votesLinkedOrConfirmed,
              },
              {
                key: 'commitmentsAssigned',
                label: 'Compromisos con responsable asignado (Sección 6)',
                ok: readiness.checklist.commitmentsAssigned,
              },
            ] as const
          ).map((row) => (
            <button
              key={row.key}
              type="button"
              disabled={locked}
              onClick={() => toggleChecklistOverride(row.key, row.ok)}
              className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-left transition-colors cursor-pointer disabled:cursor-default ${
                row.ok
                  ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200'
                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
              }`}
            >
              {row.ok ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
              ) : (
                <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
              )}
              <span className="font-semibold">{row.label}</span>
            </button>
          ))}
        </div>

        {!readiness.readyToSendForSignature && (
          <div className="rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/20 px-3 py-2 text-[11px] text-amber-900 dark:text-amber-200 space-y-1">
            <p className="font-bold">Para habilitar el envío a firmas completa o valida:</p>
            <ul className="list-disc pl-4 space-y-0.5">
              {readiness.missingItems.map((m) => (
                <li key={m}>{m}</li>
              ))}
            </ul>
          </div>
        )}

        {onSendForReviewOrSign && !locked && (
          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={!readiness.readyToSendForSignature}
              onClick={() => void onSendForReviewOrSign()}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-4 py-2 text-xs font-bold text-white hover:bg-blue-800 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" />
              {actaStatus === 'borrador'
                ? 'Enviar a firma y revisión'
                : 'Ir a firmas digitales'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
