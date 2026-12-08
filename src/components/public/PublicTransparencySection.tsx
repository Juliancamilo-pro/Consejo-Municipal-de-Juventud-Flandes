import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Award,
  CalendarClock,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Eye,
  Lock,
  Scale,
  Search,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Vote,
  X,
} from 'lucide-react';
import { apiRequest } from '../../lib/apiClient';
import { BLANK_VOTE_OPTION, formatBogotaDate, formatBogotaDateTime } from '../../lib/roleTerms';
import type {
  CertificateMetrics,
  CertificateType,
  Commission,
  PublicCouncilor,
  PublicTransparencyMetrics,
  PublicVoteSummary,
  VoteScope,
} from '../../types/cmj';
import { BrandLogo } from '../BrandLogo';
import { ExportSignatureBlock } from '../ExportSignatureBlock';
import { ExportMenu } from '../export/ExportMenu';
import { useToast } from '../ToastProvider';
import { TransparencyDashboardSection } from './participation/TransparencyDashboardSection';
import { BoardElectionResultsView } from '../private/votes/BoardElectionBallot';
import {
  MAJORITY_LABELS,
  MODE_LABELS,
  VOTE_COLORS,
  VOTE_SCOPE_LABELS,
  VoteDonutChart,
} from '../private/votes/voteShared';
import { EmptyState, SectionReveal } from '../ui/AnimatedPrimitives';

const CERT_TYPE_LABELS: Record<CertificateType, string> = {
  participacion: 'Participación Activa',
  asistencia: 'Asistencia Plenaria',
  mesa_directiva: 'Mesa Directiva',
  coordinacion: 'Coordinación de Comisión',
  gestion: 'Gestión y Plan de Trabajo',
};

interface VerifiedCertificatePayload {
  verificationCode: string;
  recipientName: string;
  recipientRole: string;
  commissionName?: string;
  periodLabel: string;
  certType: CertificateType;
  title: string;
  summary: string;
  metrics: CertificateMetrics;
  issuedByName: string;
  issuedAt: string;
  revoked: boolean;
  revokeReason?: string;
  revokedAt?: string;
}

function formatRemainingTime(isoDate: string | undefined, nowTs: number): string {
  if (!isoDate) return 'Próximamente';
  const target = Date.parse(isoDate);
  if (Number.isNaN(target)) return 'Próximamente';
  const diff = target - nowTs;
  if (diff <= 0) return 'Disponible ahora (actualiza la vista)';
  const days = Math.floor(diff / 86_400_000);
  const hours = Math.floor((diff % 86_400_000) / 3_600_000);
  const mins = Math.floor((diff % 3_600_000) / 60_000);
  const secs = Math.floor((diff % 60_000) / 1000);
  if (days > 0) {
    return `${days}d ${String(hours).padStart(2, '0')}h ${String(mins).padStart(2, '0')}m`;
  }
  return `${String(hours).padStart(2, '0')}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s`;
}

export function PublicTransparencySection({
  publicVotes,
  councilors = [],
  commissions = [],
  initialVerifyCertCode = '',
  transparencyMetrics = null,
}: {
  publicVotes: PublicVoteSummary[];
  councilors?: PublicCouncilor[];
  commissions?: Commission[];
  initialVerifyCertCode?: string;
  transparencyMetrics?: PublicTransparencyMetrics | null;
}) {
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  const [scopeFilter, setScopeFilter] = useState<'todos' | VoteScope>('todos');
  const [availabilityFilter, setAvailabilityFilter] = useState<'todos' | 'publicados' | 'programados'>(
    'todos'
  );
  const [selectedVote, setSelectedVote] = useState<PublicVoteSummary | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [nowTs, setNowTs] = useState(() => Date.now());

  const [certCodeInput, setCertCodeInput] = useState(initialVerifyCertCode);
  const [verifyingCert, setVerifyingCert] = useState(false);
  const [certVerifyResult, setCertVerifyResult] = useState<{
    checked: boolean;
    status: 'valid' | 'revoked' | 'not_found';
    certificate?: VerifiedCertificatePayload;
    error?: string;
  } | null>(null);

  const runCertVerification = useCallback(
    async (rawCode: string, silentIfEmpty = false) => {
      const code = rawCode.trim().toUpperCase();
      if (!code) {
        if (!silentIfEmpty) {
          showToast('Ingresa el código único del certificado (ej. CMJ-CERT-2026-XXXXXX)', 'info');
        }
        return;
      }
      setVerifyingCert(true);
      try {
        const res = await apiRequest<{
          status: 'valid' | 'revoked' | 'not_found';
          certificate?: VerifiedCertificatePayload;
          error?: string;
        }>(`/api/public/certificates/verify?code=${encodeURIComponent(code)}`, {
          skipRefresh: true,
        });
        setCertVerifyResult({
          checked: true,
          status: res.status || 'not_found',
          certificate: res.certificate,
          error: res.error,
        });
      } catch {
        setCertVerifyResult({
          checked: true,
          status: 'not_found',
          error: 'No se encontró ningún certificado emitido con ese código.',
        });
      } finally {
        setVerifyingCert(false);
      }
    },
    [showToast]
  );

  useEffect(() => {
    const clean = initialVerifyCertCode.trim().toUpperCase();
    if (!clean) return;
    setCertCodeInput(clean);
    void runCertVerification(clean, true);
  }, [initialVerifyCertCode, runCertVerification]);

  const hasScheduledFuture = useMemo(
    () => publicVotes.some((v) => v.isScheduledFuture),
    [publicVotes]
  );

  useEffect(() => {
    if (!hasScheduledFuture) return;
    const id = window.setInterval(() => setNowTs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, [hasScheduledFuture]);

  useEffect(() => {
    if (!selectedVote) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelectedVote(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedVote]);

  const filteredVotes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return publicVotes.filter((v) => {
      const effectiveScope: VoteScope =
        v.voteScope ||
        (v.kind === 'eleccion_mesa_directiva'
          ? 'mesa_directiva'
          : v.kind === 'eleccion_cargo'
            ? 'eleccion_cargo'
            : 'plenaria');
      if (scopeFilter !== 'todos' && effectiveScope !== scopeFilter) return false;
      if (availabilityFilter === 'publicados' && v.isScheduledFuture) return false;
      if (availabilityFilter === 'programados' && !v.isScheduledFuture) return false;
      if (!q) return true;
      return (
        v.title.toLowerCase().includes(q) ||
        (v.description || '').toLowerCase().includes(q) ||
        (v.commissionName || '').toLowerCase().includes(q) ||
        (v.resultSummary || '').toLowerCase().includes(q) ||
        (v.winnerName || '').toLowerCase().includes(q)
      );
    });
  }, [publicVotes, search, scopeFilter, availabilityFilter]);

  const buildShareText = (v: PublicVoteSummary) => {
    const url =
      typeof window !== 'undefined'
        ? `${window.location.origin}/#transparencia`
        : 'https://cmj-flandes.vercel.app/#transparencia';
    if (v.isScheduledFuture && v.publicPublishAt) {
      return `CMJ Flandes — Resultados de "${v.title}" disponibles el ${formatBogotaDateTime(v.publicPublishAt)}: ${url}`;
    }
    const summary = v.resultSummary || `${v.totalVotesCast} votos registrados`;
    return `Resultado oficial CMJ Flandes · "${v.title}": ${summary}. Consulta el acta pública: ${url}`;
  };

  const handleCopyShare = async (v: PublicVoteSummary) => {
    try {
      await navigator.clipboard.writeText(buildShareText(v));
      setCopiedId(v.id);
      showToast('Enlace y resumen copiados al portapapeles', 'success');
      window.setTimeout(() => setCopiedId((curr) => (curr === v.id ? null : curr)), 2200);
    } catch {
      showToast('No se pudo copiar automáticamente', 'error');
    }
  };

  return (
    <SectionReveal
      id="transparencia"
      className="py-16 border-t border-slate-200/80 dark:border-slate-800/80"
    >
      <div className="mx-auto max-w-[1360px] px-4 sm:px-6 lg:px-8 space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <span className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              <Scale className="h-3.5 w-3.5" />
              Resultados y Transparencia Democrática
            </span>
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white text-balance">
              Votaciones y Acuerdos Oficiales del CMJ
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Consulta ciudadana abierta de mociones, elecciones de Mesa Directiva y decisiones de plenaria autorizadas para divulgación pública.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 lg:w-auto">
            <div className="relative sm:min-w-[220px]">
              <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Buscar votación..."
                className="cmj-input cmj-input-with-icon"
              />
            </div>

            <select
              aria-label="Filtrar por alcance"
              value={scopeFilter}
              onChange={(e) => setScopeFilter(e.target.value as 'todos' | VoteScope)}
              className="cmj-input"
            >
              <option value="todos">Todos los alcances</option>
              <option value="plenaria">Plenaria CMJ</option>
              <option value="comision">Comisiones</option>
              <option value="eleccion_cargo">Elecciones de cargo</option>
              <option value="mesa_directiva">Mesa Directiva (Tarjetón)</option>
            </select>

            <select
              aria-label="Filtrar disponibilidad"
              value={availabilityFilter}
              onChange={(e) =>
                setAvailabilityFilter(e.target.value as 'todos' | 'publicados' | 'programados')
              }
              className="cmj-input"
            >
              <option value="todos">Todos los resultados</option>
              <option value="publicados">Publicados</option>
              <option value="programados">Próxima publicación</option>
            </select>
          </div>
        </div>

        {publicVotes.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 px-4 py-3.5 flex items-center justify-between gap-3">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Votaciones publicadas
              </span>
              <span className="font-mono-num text-xl font-extrabold text-emerald-700 dark:text-emerald-400">
                {publicVotes.filter((v) => !v.isScheduledFuture).length}
              </span>
            </div>
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 px-4 py-3.5 flex items-center justify-between gap-3">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Próximas a publicarse
              </span>
              <span className="font-mono-num text-xl font-extrabold text-amber-600 dark:text-amber-400">
                {publicVotes.filter((v) => v.isScheduledFuture).length}
              </span>
            </div>
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 px-4 py-3.5 flex items-center justify-between gap-3">
              <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                Votos registrados acumulados
              </span>
              <span className="font-mono-num text-xl font-extrabold text-slate-900 dark:text-white">
                {publicVotes.reduce((acc, v) => acc + (v.isScheduledFuture ? 0 : v.totalVotesCast || 0), 0)}
              </span>
            </div>
          </div>
        )}

        {filteredVotes.length === 0 ? (
          <EmptyState
            icon={Vote}
            title="Aún no hay resultados públicos disponibles"
            description="Cuando la Mesa Directiva publique o programe resultados de votaciones oficiales, aparecerán aquí para consulta ciudadana."
          />
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {filteredVotes.map((v) => {
              const scopeKey: VoteScope =
                v.voteScope ||
                (v.kind === 'eleccion_mesa_directiva'
                  ? 'mesa_directiva'
                  : v.kind === 'eleccion_cargo'
                    ? 'eleccion_cargo'
                    : 'plenaria');
              const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(buildShareText(v))}`;

              if (v.isScheduledFuture) {
                return (
                  <article
                    key={v.id}
                    className="cmj-card rounded-3xl p-6 space-y-4 hover:shadow-md transition-shadow"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-bold uppercase tracking-wider text-amber-700 dark:text-amber-400 inline-flex items-center gap-1.5">
                        <CalendarClock className="h-4 w-4" />
                        Publicación programada
                      </span>
                      <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                        {VOTE_SCOPE_LABELS[scopeKey]}
                        {v.commissionName ? ` · ${v.commissionName}` : ''}
                      </span>
                    </div>

                    <div>
                      <h3 className="text-lg font-extrabold text-slate-900 dark:text-white">
                        {v.title}
                      </h3>
                      {v.description && (
                        <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                          {v.description}
                        </p>
                      )}
                    </div>

                    <div className="rounded-2xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 p-4 space-y-2">
                      <p className="text-xs font-bold text-amber-900 dark:text-amber-200">
                        Resultados disponibles el{' '}
                        {v.publicPublishAt
                          ? formatBogotaDateTime(v.publicPublishAt)
                          : 'día programado'}
                      </p>
                      <div className="flex items-center gap-2 text-xs font-mono-num font-extrabold text-amber-800 dark:text-amber-300">
                        <Clock className="h-4 w-4 shrink-0" />
                        <span>Cuenta regresiva: {formatRemainingTime(v.publicPublishAt, nowTs)}</span>
                      </div>
                      <p className="text-[11px] text-amber-800/80 dark:text-amber-300/80">
                        El escrutinio permanece reservado hasta la fecha y hora oficial de divulgación ciudadana.
                      </p>
                    </div>
                  </article>
                );
              }

              return (
                <article
                  key={v.id}
                  className="cmj-card rounded-3xl p-6 flex flex-col justify-between gap-4 hover:shadow-md transition-shadow"
                >
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-semibold">
                      <span className="text-emerald-700 dark:text-emerald-400 uppercase tracking-wider">
                        {VOTE_SCOPE_LABELS[scopeKey]}
                        {v.commissionName ? ` · ${v.commissionName}` : ''}
                      </span>
                      <span className="inline-flex items-center gap-1 text-slate-500 dark:text-slate-400">
                        {v.voteMode === 'secreto' && <Lock className="h-3 w-3 text-amber-600" />}
                        {MODE_LABELS[v.voteMode || 'nominal']}
                      </span>
                    </div>

                    <div>
                      <h3 className="text-lg font-extrabold text-slate-900 dark:text-white leading-snug">
                        {v.title}
                      </h3>
                      {v.description && (
                        <p className="mt-1 text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                          {v.description}
                        </p>
                      )}
                    </div>

                    {v.termStartDate && v.termEndDate && v.kind === 'eleccion_mesa_directiva' && (
                      <div className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 px-2.5 py-1 text-[11px] font-bold text-emerald-800 dark:text-emerald-300">
                        <CalendarClock className="h-3.5 w-3.5 shrink-0" />
                        <span>
                          Mandato 1 año: {formatBogotaDate(v.termStartDate)} –{' '}
                          {formatBogotaDate(v.termEndDate)}
                        </span>
                      </div>
                    )}

                    {v.resultSummary && (
                      <div className="rounded-xl border border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 px-3.5 py-2.5 text-xs font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
                        <Award className="h-4 w-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
                        <span>{v.resultSummary}</span>
                      </div>
                    )}

                    {v.status === 'abierta' || v.status === 'programada' ? (
                      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3.5 text-xs text-slate-600 dark:text-slate-300 flex items-center gap-2">
                        <Lock className="h-4 w-4 text-amber-600 shrink-0" />
                        <span>
                          Votación en curso ({v.totalVotesCast} votos recibidos). Los resultados oficiales se publicarán al cierre del escrutinio.
                        </span>
                      </div>
                    ) : v.kind === 'eleccion_mesa_directiva' ? (
                      <BoardElectionResultsView
                        boardPositions={v.boardPositions}
                        boardTallies={v.boardTallies}
                        totalVotesCast={v.totalVotesCast}
                        voteMode={v.voteMode}
                        isPublicView
                      />
                    ) : (
                      <div className="flex flex-col sm:flex-row items-center gap-4 pt-1">
                        <VoteDonutChart options={v.options} tallies={v.tallies} />
                        <div className="flex-1 w-full space-y-2">
                          {v.options.map((opt, idx) => {
                            const count = v.tallies?.[opt] || 0;
                            const pct =
                              v.totalVotesCast > 0
                                ? Math.round((count / v.totalVotesCast) * 100)
                                : 0;
                            const color = VOTE_COLORS[idx % VOTE_COLORS.length];
                            return (
                              <div key={opt} className="space-y-1">
                                <div className="flex items-center justify-between gap-2 text-xs">
                                  <span className="font-semibold text-slate-800 dark:text-slate-100 truncate">
                                    {opt}
                                  </span>
                                  <span className="font-mono-num text-slate-600 dark:text-slate-300 shrink-0">
                                    {count} ({pct}%)
                                  </span>
                                </div>
                                <div className="w-full h-2.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                                  <div
                                    className="h-full rounded-full transition-all duration-500"
                                    style={{ width: `${pct}%`, backgroundColor: color }}
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="pt-3.5 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <span className="text-[11px] font-mono-num text-slate-500 dark:text-slate-400">
                      {v.totalVotesCast} sufragantes · Quórum req. {v.quorumRequired}
                    </span>

                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => setSelectedVote(v)}
                        className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 px-3.5 py-1.5 font-bold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 cursor-pointer"
                      >
                        <Eye className="h-3.5 w-3.5" /> Ficha completa
                      </button>

                      <a
                        href={whatsappUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={`Compartir "${v.title}" por WhatsApp`}
                        className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-1.5 font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        <Share2 className="h-3.5 w-3.5 text-emerald-600" /> WhatsApp
                      </a>

                      <button
                        type="button"
                        onClick={() => handleCopyShare(v)}
                        aria-label={`Copiar resumen de "${v.title}"`}
                        className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-1.5 font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                      >
                        {copiedId === v.id ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                        {copiedId === v.id ? 'Copiado' : 'Copiar'}
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {/* Verificador Oficial de Certificados CMJ */}
        <div
          id="verificador-certificados"
          className="rounded-3xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20 p-5 sm:p-6 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-start gap-3">
              <div className="h-10 w-10 rounded-xl bg-emerald-700 text-white flex items-center justify-center shrink-0">
                <Award className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm sm:text-base font-extrabold text-slate-900 dark:text-white">
                  Verificador Público de Certificados CMJ
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Valida la autenticidad y vigencia de certificados institucionales emitidos por el Consejo Municipal de Juventudes ingresando su código o escaneando su QR.
                </p>
              </div>
            </div>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runCertVerification(certCodeInput);
            }}
            className="flex flex-col sm:flex-row gap-3"
          >
            <input
              type="text"
              value={certCodeInput}
              onChange={(e) => setCertCodeInput(e.target.value)}
              placeholder="Ej: CMJ-CERT-2026-A1B2C3"
              aria-label="Código de verificación de certificado CMJ"
              className="cmj-input flex-1 font-mono-num uppercase"
            />
            <button
              type="submit"
              disabled={verifyingCert}
              className="cmj-btn-primary whitespace-nowrap shrink-0"
            >
              <Search className="h-4 w-4" />
              {verifyingCert ? 'Verificando...' : 'Verificar certificado'}
            </button>
          </form>

          {certVerifyResult?.checked && (
            <div
              className={`rounded-2xl border p-4 text-xs space-y-3 ${
                certVerifyResult.status === 'valid' && certVerifyResult.certificate
                  ? 'border-emerald-300 dark:border-emerald-800 bg-white dark:bg-slate-900'
                  : certVerifyResult.status === 'revoked' && certVerifyResult.certificate
                  ? 'border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30'
                  : 'border-rose-300 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/30'
              }`}
            >
              {certVerifyResult.status === 'valid' && certVerifyResult.certificate ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-extrabold text-emerald-700 dark:text-emerald-400">
                      <CheckCircle2 className="h-4 w-4" /> CERTIFICADO AUTÉNTICO Y VIGENTE
                    </span>
                    <span className="font-mono-num text-[11px] font-bold text-slate-700 dark:text-slate-200">
                      {certVerifyResult.certificate.verificationCode} ·{' '}
                      {CERT_TYPE_LABELS[certVerifyResult.certificate.certType] ||
                        certVerifyResult.certificate.certType}
                    </span>
                  </div>
                  <div>
                    <p className="text-sm font-extrabold text-slate-900 dark:text-white">
                      {certVerifyResult.certificate.recipientName} —{' '}
                      {certVerifyResult.certificate.recipientRole}
                    </p>
                    <p className="font-semibold text-slate-700 dark:text-slate-200 mt-0.5">
                      {certVerifyResult.certificate.title} ({certVerifyResult.certificate.periodLabel})
                    </p>
                    {certVerifyResult.certificate.commissionName && (
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
                        Comisión: {certVerifyResult.certificate.commissionName}
                      </p>
                    )}
                    {certVerifyResult.certificate.summary && (
                      <p className="text-slate-600 dark:text-slate-300 mt-2 leading-relaxed">
                        {certVerifyResult.certificate.summary}
                      </p>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 px-3 py-2.5 text-center">
                      <p className="text-[10px] uppercase tracking-wider text-slate-500">
                        Asistencia
                      </p>
                      <p className="font-mono-num text-sm font-extrabold text-emerald-700 dark:text-emerald-400">
                        {certVerifyResult.certificate.metrics?.attendanceRate ?? 0}% (
                        {certVerifyResult.certificate.metrics?.sessionsAttended ?? 0}/
                        {certVerifyResult.certificate.metrics?.sessionsTotal ?? 0})
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 px-3 py-2.5 text-center">
                      <p className="text-[10px] uppercase tracking-wider text-slate-500">
                        Tareas cumplidas
                      </p>
                      <p className="font-mono-num text-sm font-extrabold text-slate-900 dark:text-white">
                        {certVerifyResult.certificate.metrics?.tasksCompleted ?? 0}
                      </p>
                    </div>
                    <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 px-3 py-2.5 text-center">
                      <p className="text-[10px] uppercase tracking-wider text-slate-500">
                        Votaciones
                      </p>
                      <p className="font-mono-num text-sm font-extrabold text-slate-900 dark:text-white">
                        {certVerifyResult.certificate.metrics?.votesCast ?? 0}
                      </p>
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num">
                    Expedido por {certVerifyResult.certificate.issuedByName} ·{' '}
                    {formatBogotaDate(certVerifyResult.certificate.issuedAt)}
                  </p>
                </>
              ) : certVerifyResult.status === 'revoked' && certVerifyResult.certificate ? (
                <div className="space-y-1.5 text-amber-900 dark:text-amber-200">
                  <p className="inline-flex items-center gap-1.5 font-extrabold">
                    <ShieldAlert className="h-4 w-4 text-amber-600 shrink-0" />
                    CERTIFICADO REVOCADO ({certVerifyResult.certificate.verificationCode})
                  </p>
                  <p className="font-semibold">
                    Titular: {certVerifyResult.certificate.recipientName} ·{' '}
                    {certVerifyResult.certificate.title}
                  </p>
                  {certVerifyResult.certificate.revokeReason && (
                    <p>Motivo: {certVerifyResult.certificate.revokeReason}</p>
                  )}
                  {certVerifyResult.certificate.revokedAt && (
                    <p className="font-mono-num text-[11px]">
                      Fecha de revocación: {formatBogotaDate(certVerifyResult.certificate.revokedAt)}
                    </p>
                  )}
                </div>
              ) : (
                <div className="flex items-center gap-2 font-semibold text-rose-700 dark:text-rose-300">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  <span>
                    {certVerifyResult.error ||
                      'No verificado: el código ingresado no corresponde a ningún certificado registrado en el CMJ Flandes.'}
                  </span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Modal Ficha Detallada Imprimible */}
      {selectedVote && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Resultados oficiales: ${selectedVote.title}`}
          className="fixed inset-0 z-50 flex items-stretch sm:items-center justify-center bg-slate-950/75 backdrop-blur-sm p-0 sm:p-4 print:static print:bg-white print:p-0 print:block"
          onClick={() => setSelectedVote(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-2xl h-[100dvh] sm:h-auto sm:max-h-[90dvh] overflow-y-auto rounded-none sm:rounded-3xl bg-white dark:bg-slate-900 border-0 sm:border border-slate-200 dark:border-slate-800 p-5 sm:p-8 pb-safe-bottom shadow-2xl space-y-5 print:shadow-none print:max-w-none print:max-h-none"
          >
            <div className="flex items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
              <div className="flex items-center gap-3 min-w-0">
                <BrandLogo variant="portal" size="md" />
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                    Reporte Ciudadano de Votación · CMJ Flandes
                  </p>
                  <h3 className="text-lg font-extrabold text-slate-900 dark:text-white">
                    {selectedVote.title}
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {MODE_LABELS[selectedVote.voteMode || 'nominal']} ·{' '}
                    {MAJORITY_LABELS[selectedVote.majorityType || 'simple']} ·{' '}
                    {selectedVote.totalVotesCast} votos
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1.5 no-print shrink-0">
                <ExportMenu
                  compact
                  label="PDF / Imprimir"
                  formats={['pdf', 'print']}
                  allowColumnPicker={false}
                  allowWatermarkToggle={false}
                  getOptions={() => ({
                    fileType: 'Votacion-Publica',
                    fileDetail: selectedVote.title.slice(0, 24),
                    reportTitle: `Reporte Ciudadano de Votación — ${selectedVote.title}`,
                    subtitle: `${MODE_LABELS[selectedVote.voteMode || 'nominal']} · ${MAJORITY_LABELS[selectedVote.majorityType || 'simple']}`,
                    moduleName: 'Portal Público · Transparencia',
                    kpis: [
                      { label: 'Participantes', value: selectedVote.totalVotesCast },
                      { label: 'Estado', value: selectedVote.status.toUpperCase() },
                    ],
                    columns:
                      selectedVote.kind === 'eleccion_mesa_directiva'
                        ? [
                            { key: 'cargo', header: 'Cargo', type: 'text', minWidth: 16 },
                            { key: 'opcion', header: 'Candidatura / Opción', type: 'text', minWidth: 24 },
                            { key: 'votos', header: 'Votos', type: 'integer', minWidth: 10 },
                            { key: 'porcentaje', header: '%', type: 'text', minWidth: 10 },
                          ]
                        : [
                            { key: 'opcion', header: 'Opción', type: 'text', minWidth: 28 },
                            { key: 'votos', header: 'Votos', type: 'integer', minWidth: 10 },
                            { key: 'porcentaje', header: '%', type: 'text', minWidth: 10 },
                          ],
                    rows:
                      selectedVote.kind === 'eleccion_mesa_directiva'
                        ? (selectedVote.boardPositions || []).flatMap((pos) => {
                            const opts = [
                              ...pos.candidates.map((c) => c.fullName),
                              BLANK_VOTE_OPTION,
                            ];
                            return opts.map((opt) => {
                              const cnt = selectedVote.boardTallies?.[pos.role]?.[opt] || 0;
                              const pct = selectedVote.totalVotesCast
                                ? Math.round((cnt / selectedVote.totalVotesCast) * 100)
                                : 0;
                              return { cargo: pos.role, opcion: opt, votos: cnt, porcentaje: `${pct}%` };
                            });
                          })
                        : selectedVote.options.map((opt) => {
                            const cnt = selectedVote.tallies?.[opt] || 0;
                            const pct = selectedVote.totalVotesCast
                              ? Math.round((cnt / selectedVote.totalVotesCast) * 100)
                              : 0;
                            return { opcion: opt, votos: cnt, porcentaje: `${pct}%` };
                          }),
                    sections: [
                      ...(selectedVote.description
                        ? [{ heading: 'Descripción de la Moción', body: selectedVote.description }]
                        : []),
                      ...(selectedVote.resultSummary
                        ? [{ heading: 'Dictamen Oficial', body: selectedVote.resultSummary }]
                        : []),
                    ],
                    signatures: {
                      scope: selectedVote.commissionId ? 'commission' : 'cmj',
                      commissionId: selectedVote.commissionId,
                      publicCouncilors: councilors,
                      commissions,
                    },
                  })}
                />
                <button
                  type="button"
                  onClick={() => setSelectedVote(null)}
                  aria-label="Cerrar reporte de votación"
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            {selectedVote.description && (
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                {selectedVote.description}
              </p>
            )}

            {selectedVote.resultSummary && (
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 p-3.5 text-xs font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                <span>Dictamen oficial: {selectedVote.resultSummary}</span>
              </div>
            )}

            {selectedVote.status === 'abierta' || selectedVote.status === 'programada' ? (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4 text-xs text-slate-600 dark:text-slate-300 flex items-center gap-2">
                <Lock className="h-4 w-4 text-amber-600 shrink-0" />
                <span>
                  Votación en curso: los conteos detallados estarán disponibles únicamente cuando cierre el proceso electoral.
                </span>
              </div>
            ) : selectedVote.kind === 'eleccion_mesa_directiva' ? (
              <BoardElectionResultsView
                boardPositions={selectedVote.boardPositions}
                boardTallies={selectedVote.boardTallies}
                totalVotesCast={selectedVote.totalVotesCast}
                voteMode={selectedVote.voteMode}
                boardNominalBallots={selectedVote.boardNominalBallots}
                isPublicView
              />
            ) : (
              <>
                <div className="cmj-table-wrap">
                  <table className="cmj-table">
                    <thead>
                      <tr>
                        <th>Opción</th>
                        <th className="text-right">Votos</th>
                        <th className="text-right">Porcentaje</th>
                      </tr>
                    </thead>
                    <tbody>
                      {selectedVote.options.map((opt) => {
                        const cnt = selectedVote.tallies?.[opt] || 0;
                        const pct =
                          selectedVote.totalVotesCast > 0
                            ? Math.round((cnt / selectedVote.totalVotesCast) * 100)
                            : 0;
                        return (
                          <tr key={opt}>
                            <td className="font-semibold">{opt}</td>
                            <td className="text-right font-mono-num">{cnt}</td>
                            <td className="text-right font-mono-num">{pct}%</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {selectedVote.voteMode === 'secreto' ? (
                  <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3 text-[11px] text-slate-600 dark:text-slate-300 flex items-center gap-2">
                    <Lock className="h-4 w-4 text-amber-600 shrink-0" />
                    <span>
                      Votación secreta: la identidad y sentido individual del voto están protegidos por el reglamento interno.
                    </span>
                  </div>
                ) : (
                  selectedVote.nominalBallots &&
                  Object.keys(selectedVote.nominalBallots).length > 0 && (
                    <div className="space-y-2">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
                        Sentido nominal del voto ({Object.keys(selectedVote.nominalBallots).length})
                      </h4>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                        {Object.entries(selectedVote.nominalBallots).map(([name, choice]) => (
                          <div
                            key={name}
                            className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 dark:border-slate-800 px-3 py-2.5"
                          >
                            <span className="font-medium break-words">{name}</span>
                            <span className="font-bold text-emerald-700 dark:text-emerald-400 shrink-0">
                              {choice}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )
                )}
              </>
            )}

            {selectedVote.kind === 'eleccion_mesa_directiva' && selectedVote.voteMode === 'secreto' && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3 text-[11px] text-slate-600 dark:text-slate-300 flex items-center gap-2">
                <Lock className="h-4 w-4 text-amber-600 shrink-0" />
                <span>
                  Votación secreta: la identidad y sentido individual del tarjetón están protegidos por el reglamento interno.
                </span>
              </div>
            )}

            <ExportSignatureBlock
              scope={selectedVote.commissionId ? 'commission' : 'cmj'}
              commissionId={selectedVote.commissionId}
              publicCouncilors={councilors}
              commissions={commissions}
              title="Firmas Institucionales"
            />
          </div>
        </div>
      )}

      {transparencyMetrics && (
        <div className="mx-auto max-w-[1360px] px-4 sm:px-6 lg:px-8 pt-10">
          <TransparencyDashboardSection metrics={transparencyMetrics} />
        </div>
      )}
    </SectionReveal>
  );
}
export default PublicTransparencySection;
