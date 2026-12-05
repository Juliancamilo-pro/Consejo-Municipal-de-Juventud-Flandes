import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Copy,
  Eye,
  FileCheck2,
  FileDown,
  FilePlus2,
  Globe,
  Lock,
  PanelRightClose,
  PanelRightOpen,
  Save,
  Trash2,
  Unlock,
} from 'lucide-react';
import {
  buildActaVerificationUrl,
  evaluateActaReadiness,
  mapSignaturesToInstitutionalSlots,
  parseLegacyAgendaToItems,
} from '../../../lib/actasLogic';
import type {
  ActaAttendanceDetailStatus,
  ActaPublicVisibility,
  ActaStructuredData,
  ActaTemplateType,
  AttendanceRecord,
  Commission,
  Commitment,
  CouncilSession,
  CouncilVote,
  PortalActa,
  PublicCouncilor,
  RoleLabel,
  RoleTerm,
} from '../../../types/cmj';
import { BrandLogo } from '../../BrandLogo';
import { MediaUploader } from '../../MediaUploader';
import { useToast } from '../../ToastProvider';
import { ResponsiveModal } from '../../ui/DataTableUI';
import { ActaAgendaSection } from './ActaAgendaSection';
import { ActaClosingSection } from './ActaClosingSection';
import { ActaCommitmentsSection } from './ActaCommitmentsSection';
import { ActaDevelopmentSection } from './ActaDevelopmentSection';
import { ActaDocumentPreview } from './ActaDocumentPreview';
import { ActaPropositionsSection } from './ActaPropositionsSection';
import { ActaQuorumSection } from './ActaQuorumSection';
import { ACTA_TEMPLATES, PUBLIC_VISIBILITY_META } from './actasShared';

const SIGNATORY_ROLE_OPTIONS: RoleLabel[] = [
  'Presidente',
  'Vicepresidente',
  'Secretario',
  'Consejero Departamental',
  'Consejero',
];

const STEPPER_SECTIONS = [
  { id: 'acta-sec-1', num: 1, short: 'Encabezado' },
  { id: 'acta-sec-2', num: 2, short: 'Quórum' },
  { id: 'acta-sec-3', num: 3, short: 'Orden del día' },
  { id: 'acta-sec-4', num: 4, short: 'Desarrollo' },
  { id: 'acta-sec-5', num: 5, short: 'Proposiciones' },
  { id: 'acta-sec-6', num: 6, short: 'Compromisos' },
  { id: 'acta-sec-7', num: 7, short: 'Cierre' },
] as const;

export function ActaEditorWorkspace({
  acta,
  isImmutable,
  canEditContent,
  canEditActa,
  canApproveActa,
  canCreateVote,
  commissions,
  sessions,
  attendanceRecords = [],
  votes,
  commitments,
  activeCouncilors,
  roleTerms = [],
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
  editStructuredData,
  onStructuredDataChange,
  onSaveAttendanceImmediate,
  canReopenActa = false,
  onReopenActa,
  onSendForReviewOrSign,
  // Autosave
  hasLocalDraft,
  lastAutosavedTs,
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
  canCreateVote: boolean;
  commissions: Commission[];
  sessions: CouncilSession[];
  attendanceRecords?: AttendanceRecord[];
  votes: CouncilVote[];
  commitments: Commitment[];
  activeCouncilors: PublicCouncilor[];
  roleTerms?: RoleTerm[];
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
  editStructuredData: ActaStructuredData;
  onStructuredDataChange: (updater: (prev: ActaStructuredData) => ActaStructuredData) => void;
  onSaveAttendanceImmediate?: (payload: {
    structuredData: ActaStructuredData;
    quorumCount: number;
    quorumRequired: number;
    syncedCouncilor?: { uid: string; status: ActaAttendanceDetailStatus };
  }) => Promise<boolean>;
  canReopenActa?: boolean;
  onReopenActa?: (reason?: string) => Promise<void>;
  onSendForReviewOrSign?: () => Promise<void> | void;
  hasLocalDraft: boolean;
  lastAutosavedTs: number | null;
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
  const { showToast } = useToast();
  const [correctionModalOpen, setCorrectionModalOpen] = useState(false);
  const [correctionReason, setCorrectionReason] = useState('');
  const [pubVisibility, setPubVisibility] = useState<ActaPublicVisibility>(
    acta.publicVisibility || 'oculto'
  );
  const [pubDate, setPubDate] = useState(acta.publicPublishAt || '');
  const [redactSensitive, setRedactSensitive] = useState(Boolean(acta.redactSensitive));
  const [allowComments, setAllowComments] = useState(acta.allowComments !== false);
  const [savingPub, setSavingPub] = useState(false);
  const [reopening, setReopening] = useState(false);
  const [showLivePreview, setShowLivePreview] = useState(false);
  const [activeSectionId, setActiveSectionId] = useState<string>('acta-sec-1');
  const [nowTick, setNowTick] = useState(() => Date.now());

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

  useEffect(() => {
    if (!lastAutosavedTs) return;
    const t = window.setInterval(() => setNowTick(Date.now()), 5000);
    return () => window.clearInterval(t);
  }, [lastAutosavedTs]);

  const relativeSaveLabel = useMemo(() => {
    if (!lastAutosavedTs) return 'Autoguardado activo mientras redactas';
    const diffSec = Math.max(1, Math.round((nowTick - lastAutosavedTs) / 1000));
    if (diffSec < 60) return `Guardado hace ${diffSec} s`;
    const mins = Math.round(diffSec / 60);
    return `Guardado hace ${mins} min`;
  }, [lastAutosavedTs, nowTick]);

  const signatureSummary = useMemo(
    () =>
      mapSignaturesToInstitutionalSlots({
        scope: editCommissionId ? 'commission' : 'cmj',
        commissionId: editCommissionId,
        requiredSignatoryRoles: editRequiredRoles,
        signatures: acta.signatures || [],
        roleTerms,
        publicCouncilors: activeCouncilors,
        commissions,
      }),
    [editCommissionId, editRequiredRoles, acta.signatures, roleTerms, activeCouncilors, commissions]
  );

  const readiness = useMemo(
    () =>
      evaluateActaReadiness({
        title: editTitle,
        meetingDate: editMeetingDate,
        location: editLocation,
        quorumCount: editQuorumCount,
        quorumRequired: editQuorumRequired,
        agenda: editAgenda,
        development: editDevelopment,
        propositions: editPropositions,
        commitmentsSummary: editCommitmentsSummary,
        closingNotes: editClosingNotes,
        linkedVoteIds: editLinkedVoteIds,
        commitments,
        structuredData: editStructuredData,
      }),
    [
      editTitle,
      editMeetingDate,
      editLocation,
      editQuorumCount,
      editQuorumRequired,
      editAgenda,
      editDevelopment,
      editPropositions,
      editCommitmentsSummary,
      editClosingNotes,
      editLinkedVoteIds,
      commitments,
      editStructuredData,
    ]
  );

  const sectionDoneMap: Record<number, boolean> = {
    1: Boolean(editTitle.trim() && editMeetingDate.trim() && editLocation.trim()),
    2: readiness.checklist.quorumVerified,
    3: editAgenda.trim().length > 5,
    4: editDevelopment.trim().length > 10,
    5: readiness.checklist.votesLinkedOrConfirmed,
    6: editCommitmentsSummary.trim().length > 5 || commitments.length > 0,
    7: editClosingNotes.trim().length > 10,
  };

  const agendaItemsForDev = useMemo(
    () =>
      editStructuredData.agendaItems && editStructuredData.agendaItems.length > 0
        ? editStructuredData.agendaItems
        : parseLegacyAgendaToItems(editAgenda),
    [editStructuredData.agendaItems, editAgenda]
  );

  const verifyUrl = acta.verificationHash ? buildActaVerificationUrl(acta.verificationHash) : '';

  const statusPillLabel = useMemo(() => {
    if (acta.status === 'archivada') return 'Archivada';
    if (signatureSummary.isFullySigned || acta.status === 'firmada') {
      return `Firmada completamente (${signatureSummary.completedCount}/${signatureSummary.requiredCount})`;
    }
    if (signatureSummary.completedCount > 0) {
      return `En firma · ${signatureSummary.completedCount} de ${signatureSummary.requiredCount}`;
    }
    if (acta.status === 'aprobada') return 'Aprobada · Lista para firmas';
    if (acta.status === 'revision') return 'En revisión';
    return 'Borrador';
  }, [acta.status, signatureSummary]);

  const scrollToSection = (sectionId: string) => {
    setActiveSectionId(sectionId);
    const el = document.getElementById(sectionId);
    if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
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
    <div className="space-y-4">
      {/* Cabecera documental institucional + controles */}
      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <BrandLogo variant="acta" size="sm" className="shrink-0" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="font-mono-num font-extrabold text-emerald-700 dark:text-emerald-400">
                  {editConsecutive || acta.consecutive}
                </span>
                <span className="text-slate-400">·</span>
                <span className="font-mono-num text-slate-600 dark:text-slate-300">
                  {editMeetingDate || 'Sin fecha'}
                </span>
                <span className="text-slate-400">·</span>
                <span className="truncate text-slate-600 dark:text-slate-300">
                  {editLocation || 'Flandes, Tolima'}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-2 mt-1">
                <span
                  className={`rounded-lg px-2 py-0.5 text-[11px] font-bold ${
                    signatureSummary.isFullySigned
                      ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-800 dark:text-emerald-300'
                      : 'bg-sky-100 dark:bg-sky-950/50 text-sky-800 dark:text-sky-300'
                  }`}
                >
                  {statusPillLabel}
                </span>
                {acta.structuredData?.publishedFormatMode === 'original' && (
                  <span className="rounded-lg bg-slate-200 dark:bg-slate-800 px-2 py-0.5 text-[11px] font-semibold text-slate-700 dark:text-slate-300">
                    Formato original
                  </span>
                )}
                {!isImmutable && (
                  <span className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                    <span className="inline-block h-2 w-2 rounded-full bg-emerald-500" />
                    {relativeSaveLabel}
                  </span>
                )}
                {hasLocalDraft && !isImmutable && (
                  <button
                    type="button"
                    onClick={onDiscardLocalDraft}
                    className="text-[11px] font-semibold text-amber-700 dark:text-amber-400 hover:underline cursor-pointer"
                  >
                    Descartar borrador local
                  </button>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {verifyUrl && (
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(verifyUrl);
                  showToast('Enlace /verificar copiado al portapapeles', 'success');
                }}
                className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-emerald-600 cursor-pointer"
              >
                <Copy className="h-3.5 w-3.5" /> Copiar enlace verificación
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowLivePreview((v) => !v)}
              className={`min-h-[36px] inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-bold cursor-pointer ${
                showLivePreview
                  ? 'border-emerald-700 bg-emerald-700 text-white'
                  : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-emerald-600'
              }`}
            >
              {showLivePreview ? (
                <>
                  <PanelRightClose className="h-3.5 w-3.5" /> Ocultar vista previa
                </>
              ) : (
                <>
                  <PanelRightOpen className="h-3.5 w-3.5" /> Vista previa en vivo
                </>
              )}
            </button>
          </div>
        </div>

        {/* Barra de completitud global */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            <span>Progreso del acta ({readiness.completedSections} de {readiness.totalSections} secciones listas)</span>
            <span className="font-mono-num font-extrabold text-emerald-700 dark:text-emerald-400">
              {readiness.percent}%
            </span>
          </div>
          <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
            <div
              className="h-full rounded-full bg-emerald-600 transition-all duration-300"
              style={{ width: `${readiness.percent}%` }}
            />
          </div>
        </div>
      </div>

      {/* Banner de bloqueo por estado / inmutabilidad jurídica */}
      {isImmutable && (
        <div className="rounded-2xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/20 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-blue-900 dark:text-cyan-200">
            <Lock className="h-4 w-4 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">
                {acta.status === 'aprobada'
                  ? 'Acta aprobada en recolección de firmas — Edición bloqueada'
                  : `Acta en estado ${acta.status} — Documento Inmutable`}
              </p>
              <p className="text-[11px] opacity-90">
                {acta.status === 'aprobada'
                  ? 'Mientras se recolectan firmas digitales, el texto y los asistentes no pueden modificarse. Solo Presidente, Secretario o Administrador técnico pueden reabrirla a revisión.'
                  : 'Por integridad archivística y validez legal, el contenido redactado ya no puede editarse directamente. Solo Presidente, Secretario o Administrador técnico pueden reabrirla o crear una adenda.'}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {canReopenActa && onReopenActa && (
              <button
                type="button"
                disabled={reopening}
                onClick={async () => {
                  setReopening(true);
                  try {
                    await onReopenActa('Reapertura desde editor');
                  } finally {
                    setReopening(false);
                  }
                }}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 px-3.5 py-2 text-xs font-bold text-white cursor-pointer disabled:opacity-50"
              >
                <Unlock className="h-3.5 w-3.5" />
                {reopening ? 'Reabriendo...' : 'Reabrir a revisión'}
              </button>
            )}
            {(acta.status === 'firmada' || acta.status === 'archivada') && (
              <button
                type="button"
                onClick={() => setCorrectionModalOpen(true)}
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-blue-700 px-3.5 py-2 text-xs font-bold text-white hover:bg-blue-800 cursor-pointer"
              >
                <FilePlus2 className="h-3.5 w-3.5" /> Crear Adenda / Corrección
              </button>
            )}
          </div>
        </div>
      )}

      {/* Stepper horizontal en móvil/tablet */}
      <div className="xl:hidden flex items-center gap-1.5 overflow-x-auto pb-1">
        {STEPPER_SECTIONS.map((s) => {
          const done = sectionDoneMap[s.num];
          const active = activeSectionId === s.id;
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => scrollToSection(s.id)}
              className={`shrink-0 inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                active
                  ? 'border-emerald-700 bg-emerald-700 text-white'
                  : done
                    ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
              }`}
            >
              <span className="font-mono-num">{s.num}.</span>
              <span>{s.short}</span>
              {done && <CheckCircle2 className="h-3 w-3" />}
            </button>
          );
        })}
      </div>

      {/* Layout principal: Stepper lateral sticky + 7 Secciones (+ Vista previa en vivo opcional) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* Stepper lateral sticky en escritorio */}
        <aside className="hidden xl:block xl:col-span-3 sticky top-20 space-y-3">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 p-3 space-y-1.5">
            <p className="px-2 py-1 text-[10px] font-extrabold uppercase tracking-wider text-slate-400">
              Estructura Oficial (7 Secciones)
            </p>
            {STEPPER_SECTIONS.map((s) => {
              const done = sectionDoneMap[s.num];
              const active = activeSectionId === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => scrollToSection(s.id)}
                  className={`w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-emerald-700 text-white shadow-sm'
                      : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <span className="flex items-center gap-2 truncate">
                    <span
                      className={`font-mono-num h-5 w-5 rounded-md flex items-center justify-center text-[11px] font-bold ${
                        active
                          ? 'bg-white/20 text-white'
                          : done
                            ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400'
                            : 'bg-slate-100 dark:bg-slate-800 text-slate-500'
                      }`}
                    >
                      {s.num}
                    </span>
                    <span className="truncate">{s.short}</span>
                  </span>
                  {done && (
                    <CheckCircle2
                      className={`h-3.5 w-3.5 shrink-0 ${
                        active ? 'text-white' : 'text-emerald-600 dark:text-emerald-400'
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>

          {!locked && (
            <button
              type="button"
              disabled={saving}
              onClick={onSaveEdits}
              className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 px-4 py-2.5 text-xs font-bold text-white hover:bg-emerald-800 disabled:opacity-60 cursor-pointer shadow-sm"
            >
              <Save className="h-4 w-4" />
              {saving ? 'Guardando...' : 'Guardar acta'}
            </button>
          )}
        </aside>

        {/* Columna editor + vista previa opcional */}
        <div
          className={`${
            showLivePreview ? 'xl:col-span-9 grid grid-cols-1 2xl:grid-cols-2 gap-5 items-start' : 'xl:col-span-9'
          } space-y-5 ${showLivePreview ? '2xl:space-y-0' : ''}`}
        >
          <div className="space-y-5">
            {/* Sección 1 · Encabezado Institucional */}
            <div
              id="acta-sec-1"
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 p-4 sm:p-5 space-y-3"
            >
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
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono-num disabled:opacity-60"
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
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs disabled:opacity-60"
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
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs disabled:opacity-60"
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
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs disabled:opacity-60"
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
                    placeholder="Ej: 16:00 - 18:15"
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs disabled:opacity-60"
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
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs disabled:opacity-60"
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
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs disabled:opacity-60"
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
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs disabled:opacity-60"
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
                            : 'border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300'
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

            {/* Sección 2 · Verificación de Quórum y Asistencia */}
            <div id="acta-sec-2">
              <ActaQuorumSection
                locked={locked}
                actaStatus={acta.status}
                canEditContent={canEditContent}
                canReopenActa={canReopenActa}
                onReopenActa={onReopenActa}
                sessions={sessions}
                attendanceRecords={attendanceRecords}
                activeCouncilors={activeCouncilors}
                editSessionId={editSessionId}
                onSessionIdChange={onSessionIdChange}
                editQuorumCount={editQuorumCount}
                onQuorumCountChange={onQuorumCountChange}
                editQuorumRequired={editQuorumRequired}
                onQuorumRequiredChange={onQuorumRequiredChange}
                structuredData={editStructuredData}
                onUpdateStructuredData={onStructuredDataChange}
                onSaveAttendanceImmediate={onSaveAttendanceImmediate}
              />
            </div>

            {/* Sección 3 · Orden del Día */}
            <div id="acta-sec-3">
              <ActaAgendaSection
                locked={locked}
                editAgenda={editAgenda}
                onAgendaChange={onAgendaChange}
                structuredData={editStructuredData}
                onUpdateStructuredData={onStructuredDataChange}
                activeCouncilors={activeCouncilors}
                votes={votes}
              />
            </div>

            {/* Sección 4 · Desarrollo Cronológico */}
            <div id="acta-sec-4">
              <ActaDevelopmentSection
                locked={locked}
                editDevelopment={editDevelopment}
                onDevelopmentChange={onDevelopmentChange}
                structuredData={editStructuredData}
                onUpdateStructuredData={onStructuredDataChange}
                activeCouncilors={activeCouncilors}
                agendaItems={agendaItemsForDev}
                aiNotes={aiNotes}
                onAiNotesChange={onAiNotesChange}
                generatingAi={generatingAi}
                onRunAiMode={onRunAiMode}
                editAiSections={editAiSections}
                onClearAiBadge={onClearAiBadge}
              />
            </div>

            {/* Sección 5 · Proposiciones, Decisiones y Votaciones */}
            <div id="acta-sec-5">
              <ActaPropositionsSection
                locked={locked}
                editPropositions={editPropositions}
                onPropositionsChange={onPropositionsChange}
                editLinkedVoteIds={editLinkedVoteIds}
                onToggleVoteId={onToggleVoteId}
                votes={votes}
                activeCouncilors={activeCouncilors}
                editCommissionId={editCommissionId}
                editSessionId={editSessionId}
                editQuorumRequired={editQuorumRequired}
                canCreateVote={canCreateVote}
                structuredData={editStructuredData}
                onUpdateStructuredData={onStructuredDataChange}
              />
            </div>

            {/* Sección 6 · Compromisos y Responsables */}
            <div id="acta-sec-6">
              <ActaCommitmentsSection
                actaId={acta.id}
                locked={locked}
                commitments={commitments}
                activeCouncilors={activeCouncilors}
                editCommissionId={editCommissionId}
                editCommitmentsSummary={editCommitmentsSummary}
                onCommitmentsSummaryChange={onCommitmentsSummaryChange}
                structuredData={editStructuredData}
                onUpdateStructuredData={onStructuredDataChange}
              />
            </div>

            {/* Sección 7 · Cierre y Constancias Finales */}
            <div id="acta-sec-7">
              <ActaClosingSection
                locked={locked}
                actaStatus={acta.status}
                consecutive={editConsecutive || acta.consecutive}
                title={editTitle}
                meetingDate={editMeetingDate}
                timeRange={editTimeRange}
                onTimeRangeChange={onTimeRangeChange}
                location={editLocation}
                quorumCount={editQuorumCount}
                quorumRequired={editQuorumRequired}
                agenda={editAgenda}
                development={editDevelopment}
                propositions={editPropositions}
                commitmentsSummary={editCommitmentsSummary}
                closingNotes={editClosingNotes}
                onClosingNotesChange={onClosingNotesChange}
                linkedVoteIds={editLinkedVoteIds}
                commitments={commitments}
                structuredData={editStructuredData}
                onUpdateStructuredData={onStructuredDataChange}
                onSendForReviewOrSign={onSendForReviewOrSign}
              />
            </div>

            {/* Botones de guardado y generación PDF */}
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

            {/* Adjunto PDF escaneado o generado */}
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

            {/* Control de publicación ciudadana */}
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
                  Cualquier consejero activo puede publicar u ocultar esta acta sin alterar su fecha de reunión ni bloquear futuras ediciones (salvo actas firmadas o archivadas).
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
          </div>

          {/* Panel lateral de vista previa en vivo (si está activo) */}
          {showLivePreview && (
            <div className="2xl:sticky 2xl:top-20 max-h-[82vh] overflow-y-auto rounded-2xl border border-slate-200 dark:border-slate-800 p-2 bg-slate-100/70 dark:bg-slate-950/80">
              <ActaDocumentPreview
                acta={{
                  ...acta,
                  requiredSignatoryRoles: editRequiredRoles,
                  commissionId: editCommissionId,
                }}
                editConsecutive={editConsecutive}
                editTitle={editTitle}
                editMeetingDate={editMeetingDate}
                editTimeRange={editTimeRange}
                editLocation={editLocation}
                editQuorumCount={editQuorumCount}
                editQuorumRequired={editQuorumRequired}
                editAgenda={editAgenda}
                editDevelopment={editDevelopment}
                editPropositions={editPropositions}
                editCommitmentsSummary={editCommitmentsSummary}
                editClosingNotes={editClosingNotes}
                editLinkedVoteIds={editLinkedVoteIds}
                attendanceList={attendanceList}
                votes={votes}
                commissions={commissions}
                publicCouncilors={activeCouncilors}
                roleTerms={roleTerms}
                canExport={false}
              />
            </div>
          )}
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
