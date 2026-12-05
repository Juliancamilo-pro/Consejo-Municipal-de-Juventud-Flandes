import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Bot,
  Eye,
  FileCheck2,
  FileDown,
  FilePlus2,
  Globe,
  Lock,
  Save,
  Sparkles,
  Trash2,
  Vote,
} from 'lucide-react';
import type {
  ActaPublicVisibility,
  ActaTemplateType,
  Commission,
  Commitment,
  CouncilSession,
  CouncilVote,
  PortalActa,
  PublicCouncilor,
  RoleLabel,
} from '../../../types/cmj';
import { MediaUploader } from '../../MediaUploader';
import { ResponsiveModal } from '../../ui/DataTableUI';
import { ACTA_TEMPLATES, PUBLIC_VISIBILITY_META } from './actasShared';

const SIGNATORY_ROLE_OPTIONS: RoleLabel[] = [
  'Presidente',
  'Vicepresidente',
  'Secretario',
  'Consejero Departamental',
  'Consejero',
];

export function ActaEditorWorkspace({
  acta,
  isImmutable,
  canEditContent,
  canEditActa,
  canApproveActa,
  commissions,
  sessions,
  votes,
  commitments,
  attendanceList,
  // Draft fields
  editConsecutive,
  onConsecutiveChange,
  editTemplateType,
  onTemplateTypeChange,
  editTitle,
  onTitleChange,
  editMeetingDate,
  onMeetingDateChange,
  editTimeRange,
  onTimeRangeChange,
  editLocation,
  onLocationChange,
  editCommissionId,
  onCommissionIdChange,
  editSessionId,
  onSessionIdChange,
  editQuorumCount,
  onQuorumCountChange,
  editQuorumRequired,
  onQuorumRequiredChange,
  editAgenda,
  onAgendaChange,
  editDevelopment,
  onDevelopmentChange,
  editPropositions,
  onPropositionsChange,
  editCommitmentsSummary,
  onCommitmentsSummaryChange,
  editClosingNotes,
  onClosingNotesChange,
  editLinkedVoteIds,
  onToggleVoteId,
  editRequiredRoles,
  onToggleRequiredRole,
  editAiSections,
  onClearAiBadge,
  // Autosave
  hasLocalDraft,
  lastAutosavedAt,
  onDiscardLocalDraft,
  // AI assistant
  aiNotes,
  onAiNotesChange,
  generatingAi,
  onRunAiMode,
  generatingPdf = false,
  onGeneratePdf,
  // Save & media & public
  saving,
  onSaveEdits,
  onSaveScannedPdf,
  onSavePublication,
  onCreateCorrection,
  creatingCorrection,
}: {
  acta: PortalActa;
  isImmutable: boolean;
  canEditContent: boolean;
  canEditActa: boolean;
  canApproveActa: boolean;
  commissions: Commission[];
  sessions: CouncilSession[];
  votes: CouncilVote[];
  commitments: Commitment[];
  attendanceList: { councilor: PublicCouncilor; status: string }[];
  editConsecutive: string;
  onConsecutiveChange: (v: string) => void;
  editTemplateType: ActaTemplateType;
  onTemplateTypeChange: (v: ActaTemplateType) => void;
  editTitle: string;
  onTitleChange: (v: string) => void;
  editMeetingDate: string;
  onMeetingDateChange: (v: string) => void;
  editTimeRange: string;
  onTimeRangeChange: (v: string) => void;
  editLocation: string;
  onLocationChange: (v: string) => void;
  editCommissionId: string;
  onCommissionIdChange: (v: string) => void;
  editSessionId: string;
  onSessionIdChange: (v: string) => void;
  editQuorumCount: number;
  onQuorumCountChange: (v: number) => void;
  editQuorumRequired: number;
  onQuorumRequiredChange: (v: number) => void;
  editAgenda: string;
  onAgendaChange: (v: string) => void;
  editDevelopment: string;
  onDevelopmentChange: (v: string) => void;
  editPropositions: string;
  onPropositionsChange: (v: string) => void;
  editCommitmentsSummary: string;
  onCommitmentsSummaryChange: (v: string) => void;
  editClosingNotes: string;
  onClosingNotesChange: (v: string) => void;
  editLinkedVoteIds: string[];
  onToggleVoteId: (vid: string) => void;
  editRequiredRoles: RoleLabel[];
  onToggleRequiredRole: (role: RoleLabel) => void;
  editAiSections: string[];
  onClearAiBadge: () => void;
  hasLocalDraft: boolean;
  lastAutosavedAt: string | null;
  onDiscardLocalDraft: () => void;
  aiNotes: string;
  onAiNotesChange: (v: string) => void;
  generatingAi: string | null;
  onRunAiMode: (mode: 'redactar' | 'resumir' | 'corregir' | 'compromisos') => Promise<void>;
  generatingPdf?: boolean;
  onGeneratePdf?: () => void;
  saving: boolean;
  onSaveEdits: () => Promise<void>;
  onSaveScannedPdf: (url: string, name: string) => Promise<void>;
  onSavePublication: (payload: {
    publicVisibility: ActaPublicVisibility;
    publicPublishAt: string;
    redactSensitive: boolean;
    allowComments: boolean;
  }) => Promise<void>;
  onCreateCorrection: (reason: string) => Promise<void>;
  creatingCorrection: boolean;
}) {
  const [correctionModalOpen, setCorrectionModalOpen] = useState(false);
  const [correctionReason, setCorrectionReason] = useState('');
  const [pubVisibility, setPubVisibility] = useState<ActaPublicVisibility>(
    acta.publicVisibility || 'oculto'
  );
  const [pubDate, setPubDate] = useState(acta.publicPublishAt || '');
  const [redactSensitive, setRedactSensitive] = useState(Boolean(acta.redactSensitive));
  const [allowComments, setAllowComments] = useState(acta.allowComments !== false);
  const [savingPub, setSavingPub] = useState(false);

  useEffect(() => {
    setPubVisibility(acta.publicVisibility || 'oculto');
    setPubDate(acta.publicPublishAt || '');
    setRedactSensitive(Boolean(acta.redactSensitive));
    setAllowComments(acta.allowComments !== false);
  }, [
    acta.id,
    acta.publicVisibility,
    acta.publicPublishAt,
    acta.redactSensitive,
    acta.allowComments,
  ]);

  const appendText = (current: string, setter: (v: string) => void, snippet: string) => {
    setter(current.trim() ? `${current.trimEnd()}\n${snippet}` : snippet);
  };

  const insertActiveCommitments = () => {
    const scoped = commitments.filter(
      (c) =>
        (c.status === 'pendiente' || c.status === 'en_progreso') &&
        (!editCommissionId || c.commissionId === editCommissionId)
    );
    if (scoped.length === 0) return;
    const block = scoped
      .slice(0, 10)
      .map(
        (c, idx) =>
          `${idx + 1}. ${c.title} — Responsable: ${c.responsibleName}${
            c.dueDate ? ` (Plazo: ${c.dueDate})` : ''
          }`
      )
      .join('\n');
    appendText(editCommitmentsSummary, onCommitmentsSummaryChange, block);
  };

  const handleSavePubClick = async () => {
    setSavingPub(true);
    try {
      await onSavePublication({
        publicVisibility: pubVisibility,
        publicPublishAt: pubDate,
        redactSensitive,
        allowComments,
      });
    } finally {
      setSavingPub(false);
    }
  };

  const handleSubmitCorrection = async (e: React.FormEvent) => {
    e.preventDefault();
    await onCreateCorrection(correctionReason);
    setCorrectionModalOpen(false);
    setCorrectionReason('');
  };

  const locked = !canEditContent || isImmutable;

  return (
    <div className="space-y-5">
      {/* Banner de inmutabilidad jurídica o autoguardado */}
      {isImmutable ? (
        <div className="rounded-2xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/20 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-blue-900 dark:text-cyan-200">
            <Lock className="h-4 w-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Acta en estado {acta.status} — Documento Inmutable</p>
              <p className="text-[11px] opacity-90">
                Por integridad archivística y validez legal, el contenido redactado ya no puede editarse directamente. Puedes adjuntar el PDF escaneado, gestionar su publicación en Transparencia o crear una adenda de corrección.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setCorrectionModalOpen(true)}
            className="min-h-[40px] shrink-0 inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-800 cursor-pointer"
          >
            <FilePlus2 className="h-3.5 w-3.5" /> Crear Adenda / Corrección
          </button>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2 text-slate-500">
            <span className="inline-block h-2 w-2 rounded-full bg-emerald-500" />
            <span>
              {lastAutosavedAt
                ? `Autoguardado local a las ${lastAutosavedAt}`
                : 'Autoguardado local activo mientras redactas'}
            </span>
          </div>
          {hasLocalDraft && (
            <button
              type="button"
              onClick={onDiscardLocalDraft}
              className="text-[11px] font-semibold text-amber-700 dark:text-amber-400 hover:underline cursor-pointer"
            >
              Descartar borrador local sin guardar
            </button>
          )}
        </div>
      )}

      {/* Banner visible si hubo asistencia por IA */}
      {editAiSections.length > 0 && (
        <div className="rounded-2xl border border-purple-200 dark:border-purple-900/60 bg-purple-50/70 dark:bg-purple-950/20 px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-purple-900 dark:text-purple-200">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-purple-700 dark:text-purple-300 shrink-0" />
            <span>
              <strong>Borrador asistido por IA:</strong> verifica datos, nombres, votos y compromisos antes de enviar a revisión o aprobar.
            </span>
          </div>
          {!locked && (
            <button
              type="button"
              onClick={onClearAiBadge}
              className="text-[11px] font-bold underline cursor-pointer"
            >
              Marcar como verificado manualmente
            </button>
          )}
        </div>
      )}

      {/* Asistente IA (4 modos) */}
      {!locked && (
        <div className="rounded-2xl border border-purple-200 dark:border-purple-900/50 bg-gradient-to-r from-purple-50/70 to-emerald-50/40 dark:from-purple-950/25 dark:to-emerald-950/20 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <Bot className="h-4 w-4 text-purple-700 dark:text-purple-300" />
              Asistente Técnico de Redacción CMJ (IA)
            </p>
            <span className="text-[11px] text-slate-500">
              Inserta sugerencias editables — no modifica datos sin tu guardado.
            </span>
          </div>
          <textarea
            rows={2}
            value={aiNotes}
            onChange={(e) => onAiNotesChange(e.target.value)}
            placeholder="Apuntes rápidos de secretaría, intervenciones o decisiones para guiar a la IA (opcional)..."
            className="w-full rounded-xl border border-purple-200 dark:border-purple-800 bg-white dark:bg-slate-950 px-3 py-2 text-xs"
          />
          <div className="flex flex-wrap gap-2">
            {(
              [
                { id: 'redactar', label: 'Redactar borrador completo' },
                { id: 'resumir', label: 'Resumir sesión' },
                { id: 'corregir', label: 'Corregir ortografía y estilo' },
                { id: 'compromisos', label: 'Extraer compromisos' },
              ] as const
            ).map((btn) => (
              <button
                key={btn.id}
                type="button"
                disabled={Boolean(generatingAi)}
                onClick={() => onRunAiMode(btn.id)}
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-purple-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-purple-800 disabled:opacity-60 cursor-pointer"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {generatingAi === btn.id ? 'Procesando...' : btn.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Bloque 1: Encabezado e Identificación */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 p-4 space-y-3">
        <h4 className="text-xs font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
          Sección 1 · Encabezado Institucional
        </h4>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Consecutivo
            </label>
            <input
              type="text"
              disabled={locked}
              value={editConsecutive}
              onChange={(e) => onConsecutiveChange(e.target.value)}
              className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs font-mono-num disabled:opacity-60"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Plantilla
            </label>
            <select
              disabled={locked}
              value={editTemplateType}
              onChange={(e) => onTemplateTypeChange(e.target.value as ActaTemplateType)}
              className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs disabled:opacity-60"
            >
              {ACTA_TEMPLATES.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Fecha de reunión
            </label>
            <input
              type="date"
              disabled={locked}
              value={editMeetingDate}
              onChange={(e) => onMeetingDateChange(e.target.value)}
              className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs disabled:opacity-60"
            />
          </div>
          <div className="sm:col-span-2">
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Título oficial
            </label>
            <input
              type="text"
              disabled={locked}
              value={editTitle}
              onChange={(e) => onTitleChange(e.target.value)}
              className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs disabled:opacity-60"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Horario
            </label>
            <input
              type="text"
              disabled={locked}
              value={editTimeRange}
              onChange={(e) => onTimeRangeChange(e.target.value)}
              placeholder="Ej: 4:00 PM - 6:15 PM"
              className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs disabled:opacity-60"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Lugar / Recinto
            </label>
            <input
              type="text"
              disabled={locked}
              value={editLocation}
              onChange={(e) => onLocationChange(e.target.value)}
              className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs disabled:opacity-60"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Sesión vinculada
            </label>
            <select
              disabled={locked}
              value={editSessionId}
              onChange={(e) => onSessionIdChange(e.target.value)}
              className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs disabled:opacity-60"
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
              Comisión
            </label>
            <select
              disabled={locked}
              value={editCommissionId}
              onChange={(e) => onCommissionIdChange(e.target.value)}
              className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs disabled:opacity-60"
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

        <div className="pt-1">
          <p className="text-[11px] font-semibold text-slate-500 mb-1.5">
            Firmas requeridas en Mesa Directiva:
          </p>
          <div className="flex flex-wrap gap-2">
            {SIGNATORY_ROLE_OPTIONS.map((role) => {
              const checked = editRequiredRoles.includes(role);
              return (
                <label
                  key={role}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                    checked
                      ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                      : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                  } ${locked ? 'opacity-60 cursor-not-allowed' : ''}`}
                >
                  <input
                    type="checkbox"
                    disabled={locked}
                    checked={checked}
                    onChange={() => onToggleRequiredRole(role)}
                  />
                  {role}
                </label>
              );
            })}
          </div>
        </div>
      </div>

      {/* Bloque 2: Quórum y Asistencia */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-950/40 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            Sección 2 · Verificación de Quórum y Asistencia
          </h4>
          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-500">Asistentes válidos:</span>
            <input
              type="number"
              min={0}
              disabled={locked}
              value={editQuorumCount}
              onChange={(e) => onQuorumCountChange(Number(e.target.value))}
              className="w-16 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs font-mono-num"
            />
            <span className="text-slate-500">de</span>
            <input
              type="number"
              min={1}
              disabled={locked}
              value={editQuorumRequired}
              onChange={(e) => onQuorumRequiredChange(Number(e.target.value))}
              className="w-16 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1 text-xs font-mono-num"
            />
          </div>
        </div>
        {attendanceList.length === 0 ? (
          <p className="text-xs text-slate-500">
            Vincula una sesión con asistencia registrada para sincronizar el listado de consejeros.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-40 overflow-y-auto pr-1">
            {attendanceList.map(({ councilor, status }) => (
              <div
                key={councilor.uid}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs flex items-center justify-between gap-2"
              >
                <span className="font-semibold truncate">{councilor.fullName}</span>
                <span className="font-mono-num uppercase text-[10px] font-bold text-emerald-700 dark:text-emerald-400">
                  {status}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Secciones 3 a 7 */}
      <div className="space-y-4">
        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
            <label className="text-xs font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              Sección 3 · Orden del Día
            </label>
            {!locked && (
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => appendText(editAgenda, onAgendaChange, '1. Verificación de quórum.\n2. ')}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-0.5 text-[11px] font-semibold cursor-pointer"
                >
                  + Numeración
                </button>
              </div>
            )}
          </div>
          <textarea
            rows={4}
            disabled={locked}
            value={editAgenda}
            onChange={(e) => onAgendaChange(e.target.value)}
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-xs leading-relaxed disabled:opacity-60"
          />
        </div>

        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
            <label className="text-xs font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              Sección 4 · Desarrollo Cronológico de la Sesión
            </label>
            {!locked && (
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    appendText(editDevelopment, onDevelopmentChange, '\n[INTERVENCIÓN — Nombre / Cargo]: ')
                  }
                  className="rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-0.5 text-[11px] font-semibold cursor-pointer"
                >
                  + Intervención
                </button>
                <button
                  type="button"
                  onClick={() =>
                    appendText(editDevelopment, onDevelopmentChange, '\n[CONSTANCIA SECRETARIAL]: ')
                  }
                  className="rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-0.5 text-[11px] font-semibold cursor-pointer"
                >
                  + Constancia
                </button>
              </div>
            )}
          </div>
          <textarea
            rows={8}
            disabled={locked}
            value={editDevelopment}
            onChange={(e) => onDevelopmentChange(e.target.value)}
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-xs leading-relaxed disabled:opacity-60"
          />
        </div>

        <div className="space-y-3">
          <label className="block text-xs font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            Sección 5 · Proposiciones, Decisiones y Votaciones Vinculadas
          </label>
          <textarea
            rows={4}
            disabled={locked}
            value={editPropositions}
            onChange={(e) => onPropositionsChange(e.target.value)}
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-xs leading-relaxed disabled:opacity-60"
          />
          {votes.length > 0 && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-2">
              <p className="text-[11px] font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                <Vote className="h-3.5 w-3.5 text-emerald-600" />
                Votaciones vinculadas ({editLinkedVoteIds.length})
              </p>
              <div className="flex flex-wrap gap-2">
                {votes.slice(0, 14).map((v) => {
                  const checked = editLinkedVoteIds.includes(v.id);
                  return (
                    <label
                      key={v.id}
                      className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1 text-[11px] font-semibold cursor-pointer ${
                        checked
                          ? 'border-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900'
                      }`}
                    >
                      <input
                        type="checkbox"
                        disabled={locked}
                        checked={checked}
                        onChange={() => onToggleVoteId(v.id)}
                      />
                      <span className="truncate max-w-[200px]">{v.title}</span>
                    </label>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        <div>
          <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
            <label className="text-xs font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              Sección 6 · Compromisos y Responsables
            </label>
            {!locked && (
              <button
                type="button"
                onClick={insertActiveCommitments}
                className="rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 cursor-pointer"
              >
                + Importar compromisos activos
              </button>
            )}
          </div>
          <textarea
            rows={4}
            disabled={locked}
            value={editCommitmentsSummary}
            onChange={(e) => onCommitmentsSummaryChange(e.target.value)}
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-xs leading-relaxed disabled:opacity-60"
          />
        </div>

        <div>
          <label className="block text-xs font-extrabold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 mb-1.5">
            Sección 7 · Cierre y Constancias Finales
          </label>
          <textarea
            rows={3}
            disabled={locked}
            value={editClosingNotes}
            onChange={(e) => onClosingNotesChange(e.target.value)}
            placeholder="Hora de cierre, citación a próxima plenaria o constancias finales..."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-xs leading-relaxed disabled:opacity-60"
          />
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2">
          {onGeneratePdf && (
            <button
              type="button"
              disabled={generatingPdf}
              onClick={onGeneratePdf}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-2.5 text-xs font-bold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              <FileDown className="h-4 w-4" />
              {generatingPdf ? 'Generando PDF...' : 'Generar PDF'}
            </button>
          )}
          {!locked && (
            <button
              type="button"
              disabled={saving}
              onClick={onSaveEdits}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-5 py-2.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60 cursor-pointer whitespace-nowrap"
            >
              <Save className="h-4 w-4" />
              {saving ? 'Guardando acta...' : 'Guardar cambios del acta'}
            </button>
          )}
        </div>
      </div>

      {/* Adjunto PDF escaneado o generado (disponible para consejeros activos) */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
            <FileCheck2 className="h-4 w-4 text-emerald-700" />
            Acta en PDF (Escaneada o Generada)
          </p>
          {acta.scannedPdfUrl && (
            <div className="flex items-center gap-2 text-xs">
              <a
                href={acta.scannedPdfUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-bold text-emerald-700 dark:text-emerald-400 hover:underline"
              >
                {acta.scannedPdfName || 'Ver PDF adjunto'}
              </a>
              {(canEditActa || canApproveActa || !isImmutable) && (
                <button
                  type="button"
                  onClick={() => onSaveScannedPdf('', '')}
                  className="text-rose-600 hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <Trash2 className="h-3 w-3" /> Quitar
                </button>
              )}
            </div>
          )}
        </div>
        <MediaUploader
          storageFolder={`actas/scanned/${acta.id}`}
          label="Subir o reemplazar archivo PDF del acta"
          onUploaded={(files) => {
            if (files[0]) {
              onSaveScannedPdf(files[0].url, files[0].fileName);
            }
          }}
        />
      </div>

      {/* Control de publicación ciudadana (Transparencia) */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
            <Globe className="h-4 w-4 text-emerald-700" />
            Publicación en Portal Público de Transparencia
          </p>
          <span className={`text-xs font-bold ${PUBLIC_VISIBILITY_META[acta.publicVisibility || 'oculto'].colorCls}`}>
            {PUBLIC_VISIBILITY_META[acta.publicVisibility || 'oculto'].label}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Visibilidad ciudadana
            </label>
            <select
              value={pubVisibility}
              onChange={(e) => setPubVisibility(e.target.value as ActaPublicVisibility)}
              className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
            >
              <option value="oculto">Solo uso interno</option>
              <option value="publicado">Publicar en Transparencia</option>
              <option value="programado">Programar publicación</option>
            </select>
          </div>
          {pubVisibility === 'programado' && (
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                Fecha/hora de publicación
              </label>
              <input
                type="datetime-local"
                value={pubDate.slice(0, 16)}
                onChange={(e) =>
                  setPubDate(e.target.value ? new Date(e.target.value).toISOString() : '')
                }
                className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
              />
            </div>
          )}
          <div className="flex flex-wrap items-end gap-2">
            <label className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs cursor-pointer flex-1 min-h-[40px]">
              <input
                type="checkbox"
                checked={redactSensitive}
                onChange={(e) => setRedactSensitive(e.target.checked)}
              />
              <Eye className="h-3.5 w-3.5 text-slate-500" />
              <span>Reservar detalle sensible</span>
            </label>
            <label className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs cursor-pointer flex-1 min-h-[40px]">
              <input
                type="checkbox"
                checked={allowComments}
                onChange={(e) => setAllowComments(e.target.checked)}
              />
              <span>Permitir comentarios públicos</span>
            </label>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <p className="text-[11px] text-slate-500">
            Cualquier consejero activo puede publicar u ocultar esta acta en Transparencia sin alterar la fecha de reunión ni bloquear futuras ediciones (salvo actas firmadas o archivadas). Si no tiene PDF escaneado, se generará el PDF institucional automáticamente.
          </p>
          <button
            type="button"
            disabled={savingPub}
            onClick={handleSavePubClick}
            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 px-4 py-1.5 text-xs font-bold cursor-pointer disabled:opacity-60 whitespace-nowrap"
          >
            <Globe className="h-3.5 w-3.5" />
            {savingPub
              ? 'Publicando...'
              : pubVisibility === 'publicado'
                ? 'Publicar acta'
                : 'Guardar configuración pública'}
          </button>
        </div>
      </div>

      {/* Modal para crear Adenda / Acta de corrección */}
      <ResponsiveModal
        open={correctionModalOpen}
        onClose={() => setCorrectionModalOpen(false)}
        title="Crear Adenda / Acta de Corrección"
        subtitle={`Vinculada a ${acta.consecutive} · El documento original permanece intacto`}
        maxWidthClass="sm:max-w-lg"
      >
        <form onSubmit={handleSubmitCorrection} className="space-y-4">
          <textarea
            rows={4}
            required
            minLength={10}
            value={correctionReason}
            onChange={(e) => setCorrectionReason(e.target.value)}
            placeholder="Describe qué error material, cifra, nombre o precisión debe quedar aclarada mediante adenda..."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-xs"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCorrectionModalOpen(false)}
              className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={creatingCorrection}
              className="min-h-[40px] rounded-xl bg-blue-700 px-4 py-2 text-xs font-bold text-white hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
            >
              {creatingCorrection ? 'Creando adenda...' : 'Crear borrador de adenda'}
            </button>
          </div>
        </form>
      </ResponsiveModal>
    </div>
  );
}
