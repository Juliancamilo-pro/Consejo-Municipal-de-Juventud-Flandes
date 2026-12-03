import React, { useEffect, useMemo, useState } from 'react';
import {
  Award,
  CheckCircle2,
  Copy,
  FileSpreadsheet,
  FileText,
  MessageSquareShare,
  Printer,
  ShieldAlert,
  ShieldOff,
  Users,
} from 'lucide-react';
import { ApiRequestError, apiRequest } from '../../../lib/apiClient';
import { downloadCertificateDocx } from '../../../lib/certificateDocxExport';
import { exportStyledWorkbook } from '../../../lib/excelExport';
import { buildCleanExportFileName } from '../../../lib/exportSignatures';
import { formatBogotaDate } from '../../../lib/formatters';
import type {
  CertificateEligibilityItem,
  CertificateRecord,
  CertificateType,
  Commission,
  PublicCouncilor,
  RoleTerm,
} from '../../../types/cmj';
import { useToast } from '../../ToastProvider';
import { EmptyState } from '../../ui/AnimatedPrimitives';
import { DataToolbar, ResponsiveModal } from '../../ui/DataTableUI';

const CERT_TYPE_LABELS: Record<CertificateType, string> = {
  participacion: 'Participación Activa',
  asistencia: 'Asistencia Plenaria',
  mesa_directiva: 'Mesa Directiva',
  coordinacion: 'Coordinación de Comisión',
  gestion: 'Gestión y Plan de Trabajo',
};

export function CertificatesSection({
  actorName,
  commissions,
  publicCouncilors,
  roleTerms,
  certificates,
  canManage,
  canShareChat,
  onOpenPrint,
  onShareChat,
}: {
  actorName: string;
  commissions: Commission[];
  publicCouncilors: PublicCouncilor[];
  roleTerms: RoleTerm[];
  certificates: CertificateRecord[];
  canManage: boolean;
  canShareChat: boolean;
  onOpenPrint: (cert: CertificateRecord) => void;
  onShareChat: (cert: CertificateRecord) => void;
}) {
  const { showToast } = useToast();
  const [subTab, setSubTab] = useState<'emitidos' | 'elegibilidad'>('emitidos');
  const [items, setItems] = useState<CertificateRecord[]>(certificates);
  const [search, setSearch] = useState('');

  // Elegibilidad & Emisión
  const [eligibility, setEligibility] = useState<CertificateEligibilityItem[]>([]);
  const [loadingEligibility, setLoadingEligibility] = useState(false);
  const [commFilter, setCommFilter] = useState('');
  const [selectedUids, setSelectedUids] = useState<string[]>([]);
  const [certType, setCertType] = useState<CertificateType>('participacion');
  const [periodLabel, setPeriodLabel] = useState(() => String(new Date().getFullYear()));
  const [emittingSingleUid, setEmittingSingleUid] = useState<string | null>(null);
  const [emittingBulk, setEmittingBulk] = useState(false);

  // Revocación
  const [revokeTarget, setRevokeTarget] = useState<CertificateRecord | null>(null);
  const [revokeReason, setRevokeReason] = useState('');
  const [revoking, setRevoking] = useState(false);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    setItems(certificates);
  }, [certificates]);

  useEffect(() => {
    if (certificates.length > 0) return;
    let cancelled = false;
    apiRequest<{ items: CertificateRecord[] }>('/api/certificates', { skipRefresh: true })
      .then((res) => {
        if (!cancelled && Array.isArray(res.items)) setItems(res.items);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [certificates.length]);

  useEffect(() => {
    if (subTab !== 'elegibilidad' || !canManage) return;
    let cancelled = false;
    setLoadingEligibility(true);
    const qs = commFilter ? `?commissionId=${encodeURIComponent(commFilter)}` : '';
    apiRequest<{ items: CertificateEligibilityItem[] }>(`/api/certificates/eligibility${qs}`, {
      skipRefresh: true,
    })
      .then((res) => {
        if (!cancelled) setEligibility(res.items || []);
      })
      .catch((err) => {
        if (!cancelled) {
          showToast(
            err instanceof ApiRequestError
              ? err.message
              : 'No se pudo cargar la elegibilidad',
            'error'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingEligibility(false);
      });
    return () => {
      cancelled = true;
    };
  }, [subTab, commFilter, canManage, showToast]);

  const filteredCerts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter(
      (c) =>
        !q ||
        c.recipientName.toLowerCase().includes(q) ||
        c.verificationCode.toLowerCase().includes(q) ||
        c.title.toLowerCase().includes(q) ||
        c.periodLabel.toLowerCase().includes(q)
    );
  }, [items, search]);

  const handleEmitSingle = async (uid: string) => {
    setEmittingSingleUid(uid);
    try {
      const res = await apiRequest<{ ok: boolean; certificate: CertificateRecord }>(
        '/api/certificates',
        {
          method: 'POST',
          body: { recipientUid: uid, certType, periodLabel: periodLabel.trim() || '2026' },
        }
      );
      if (res.certificate) {
        setItems((prev) => [res.certificate, ...prev]);
      }
      showToast('Certificado oficial emitido y notificado', 'success');
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'No se pudo emitir el certificado',
        'error'
      );
    } finally {
      setEmittingSingleUid(null);
    }
  };

  const handleEmitBulk = async () => {
    if (selectedUids.length === 0) {
      showToast('Selecciona al menos un consejero en la tabla', 'info');
      return;
    }
    setEmittingBulk(true);
    try {
      const res = await apiRequest<{
        ok: boolean;
        count: number;
        certificates: CertificateRecord[];
      }>('/api/certificates/bulk', {
        method: 'POST',
        body: {
          recipientUids: selectedUids,
          certType,
          periodLabel: periodLabel.trim() || '2026',
          onlyEligible: false,
        },
      });
      if (Array.isArray(res.certificates)) {
        setItems((prev) => [...res.certificates, ...prev]);
      }
      setSelectedUids([]);
      setSubTab('emitidos');
      showToast(`Se emitieron ${res.count} certificado(s) oficial(es)`, 'success');
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'No fue posible completar la emisión masiva',
        'error'
      );
    } finally {
      setEmittingBulk(false);
    }
  };

  const handleConfirmRevoke = async () => {
    if (!revokeTarget) return;
    if (revokeReason.trim().length < 5) {
      showToast('Indica el motivo de anulación (mínimo 5 caracteres)', 'error');
      return;
    }
    setRevoking(true);
    try {
      const res = await apiRequest<{ ok: boolean; revokedAt: string }>(
        `/api/certificates/${encodeURIComponent(revokeTarget.id)}/revoke`,
        {
          method: 'POST',
          body: { reason: revokeReason.trim() },
        }
      );
      setItems((prev) =>
        prev.map((c) =>
          c.id === revokeTarget.id
            ? {
                ...c,
                revoked: true,
                revokeReason: revokeReason.trim(),
                revokedAt: res.revokedAt,
              }
            : c
        )
      );
      setRevokeTarget(null);
      setRevokeReason('');
      showToast('Certificado revocado y actualizado en verificación pública', 'info');
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'No fue posible revocar el certificado',
        'error'
      );
    } finally {
      setRevoking(false);
    }
  };

  const handleExportExcel = async () => {
    setExporting(true);
    try {
      await exportStyledWorkbook({
        fileName: buildCleanExportFileName('Certificados-CMJ', 'xlsx'),
        reportTitle: 'Registro Oficial de Certificados Emitidos CMJ Flandes',
        moduleName: 'Certificaciones CMJ',
        generatedBy: actorName,
        signatures: { scope: 'cmj', roleTerms, publicCouncilors, commissions },
        sheets: [
          {
            name: 'Certificados',
            title: 'Certificados Oficiales con Código de Verificación',
            columns: [
              { key: 'codigo', header: 'Código', type: 'text', minWidth: 20, maxWidth: 26 },
              { key: 'beneficiario', header: 'Consejero(a)', type: 'text', minWidth: 24, maxWidth: 34 },
              { key: 'cargo', header: 'Cargo', type: 'text', minWidth: 18, maxWidth: 24 },
              { key: 'tipo', header: 'Tipo', type: 'text', minWidth: 20, maxWidth: 26 },
              { key: 'periodo', header: 'Período', type: 'text', minWidth: 12, maxWidth: 16 },
              { key: 'asistencia', header: 'Asistencia %', type: 'integer', minWidth: 14, maxWidth: 16 },
              { key: 'estado', header: 'Estado', type: 'text', minWidth: 14, maxWidth: 18 },
            ],
            rows: filteredCerts.map((c) => ({
              codigo: c.verificationCode,
              beneficiario: c.recipientName,
              cargo: c.recipientRole,
              tipo: CERT_TYPE_LABELS[c.certType] || c.certType,
              periodo: c.periodLabel,
              asistencia: c.metrics.attendanceRate,
              estado: c.revoked ? 'Revocado' : 'Vigente',
            })),
          },
        ],
      });
      showToast('Registro de certificados exportado a Excel', 'success');
    } catch {
      showToast('No fue posible exportar el Excel', 'error');
    } finally {
      setExporting(false);
    }
  };

  const toggleSelectAllEligible = () => {
    const eligibleIds = eligibility.filter((e) => e.eligible).map((e) => e.uid);
    if (selectedUids.length === eligibleIds.length && eligibleIds.length > 0) {
      setSelectedUids([]);
    } else {
      setSelectedUids(eligibleIds);
    }
  };

  return (
    <div className="space-y-4">
      <div className="cmj-card p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setSubTab('emitidos')}
              className={`min-h-[36px] rounded-xl px-3.5 py-1.5 text-xs font-semibold cursor-pointer ${
                subTab === 'emitidos'
                  ? 'bg-emerald-700 text-white'
                  : 'border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300'
              }`}
            >
              Certificados Emitidos ({items.length})
            </button>
            {canManage && (
              <button
                type="button"
                onClick={() => setSubTab('elegibilidad')}
                className={`min-h-[36px] inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold cursor-pointer ${
                  subTab === 'elegibilidad'
                    ? 'bg-emerald-700 text-white'
                    : 'border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300'
                }`}
              >
                <Users className="h-3.5 w-3.5" /> Elegibilidad y Emisión
              </button>
            )}
          </div>

          {items.length > 0 && (
            <button
              type="button"
              disabled={exporting}
              onClick={handleExportExcel}
              className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 cursor-pointer self-start sm:self-auto"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              {exporting ? 'Generando...' : 'Exportar registro (.xlsx)'}
            </button>
          )}
        </div>

        {subTab === 'emitidos' && (
          <DataToolbar
            search={search}
            onSearchChange={setSearch}
            searchPlaceholder="Buscar por código CMJ-CERT, consejero o período..."
          />
        )}

        {subTab === 'elegibilidad' && canManage && (
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 pt-1">
            <select
              value={certType}
              onChange={(e) => setCertType(e.target.value as CertificateType)}
              aria-label="Tipo de certificado"
              className="sm:col-span-4 min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs"
            >
              {Object.entries(CERT_TYPE_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={periodLabel}
              onChange={(e) => setPeriodLabel(e.target.value)}
              placeholder="Período (ej. 2026)"
              aria-label="Período"
              className="sm:col-span-2 min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs"
            />
            <select
              value={commFilter}
              onChange={(e) => setCommFilter(e.target.value)}
              aria-label="Filtrar por comisión"
              className="sm:col-span-3 min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs"
            >
              <option value="">Todas las comisiones</option>
              {commissions.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={emittingBulk || selectedUids.length === 0}
              onClick={handleEmitBulk}
              className="sm:col-span-3 min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
            >
              <Award className="h-3.5 w-3.5" />
              {emittingBulk ? 'Emitiendo...' : `Emitir (${selectedUids.length})`}
            </button>
          </div>
        )}
      </div>

      {/* LISTA DE CERTIFICADOS EMITIDOS */}
      {subTab === 'emitidos' && (
        <>
          {filteredCerts.length === 0 ? (
            <div className="cmj-card p-6">
              <EmptyState
                icon={Award}
                title="No hay certificados emitidos aún"
                description="Emite certificados oficiales individuales o masivos con código verificable y código QR desde la pestaña Elegibilidad y Emisión."
                actionLabel={canManage ? 'Ir a Elegibilidad y Emisión' : undefined}
                onAction={canManage ? () => setSubTab('elegibilidad') : undefined}
              />
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {filteredCerts.map((cert) => (
                <article
                  key={cert.id}
                  className="cmj-card p-5 flex flex-col gap-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="font-mono-num font-bold text-emerald-700 dark:text-emerald-400">
                      {cert.verificationCode}
                    </span>
                    <span
                      className={`font-semibold ${
                        cert.revoked
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {cert.revoked ? 'Revocado' : `Vigente · ${cert.periodLabel}`}
                    </span>
                  </div>

                  <div>
                    <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                      {cert.recipientName}
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {cert.recipientRole} · {cert.title}
                    </p>
                  </div>

                  <p className="text-xs text-slate-600 dark:text-slate-300 font-mono-num">
                    Asistencia {cert.metrics.attendanceRate}% ({cert.metrics.sessionsAttended}/
                    {cert.metrics.sessionsTotal}) · {cert.metrics.tasksCompleted} metas ·{' '}
                    {cert.metrics.votesCast} votaciones
                  </p>

                  {cert.revoked && cert.revokeReason && (
                    <p className="text-[11px] text-rose-600 dark:text-rose-400">
                      Motivo de revocación: {cert.revokeReason}
                    </p>
                  )}

                  <div className="mt-auto pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="text-[11px] text-slate-500">
                      {formatBogotaDate(cert.issuedAt) || cert.issuedAt.slice(0, 10)}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onOpenPrint(cert)}
                        className="min-h-[32px] inline-flex items-center gap-1 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 px-2.5 py-1 text-[11px] font-semibold cursor-pointer"
                      >
                        <Printer className="h-3 w-3" /> Imprimir / QR
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          downloadCertificateDocx(cert, {
                            roleTerms,
                            publicCouncilors,
                            commissions,
                          }).catch(() => showToast('Error al generar .docx', 'error'))
                        }
                        className="min-h-[32px] inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-[11px] font-semibold cursor-pointer"
                      >
                        <FileText className="h-3 w-3" /> Word
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard?.writeText(cert.verificationCode);
                          showToast(`Código ${cert.verificationCode} copiado`, 'success');
                        }}
                        title="Copiar código de verificación"
                        className="min-h-[32px] inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-1 text-[11px] cursor-pointer"
                      >
                        <Copy className="h-3 w-3" />
                      </button>
                      {canShareChat && (
                        <button
                          type="button"
                          onClick={() => onShareChat(cert)}
                          title="Compartir en Chat Interno"
                          className="min-h-[32px] inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-1 text-[11px] cursor-pointer"
                        >
                          <MessageSquareShare className="h-3 w-3" />
                        </button>
                      )}
                      {canManage && !cert.revoked && (
                        <button
                          type="button"
                          onClick={() => {
                            setRevokeTarget(cert);
                            setRevokeReason('');
                          }}
                          className="min-h-[32px] inline-flex items-center gap-1 rounded-lg text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40 px-2 py-1 text-[11px] font-semibold cursor-pointer"
                        >
                          <ShieldOff className="h-3 w-3" /> Revocar
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}

      {/* TABLA DE ELEGIBILIDAD Y EMISIÓN */}
      {subTab === 'elegibilidad' && canManage && (
        <div className="cmj-card p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-slate-900 dark:text-white">
              Métricas institucionales reales por consejero ({eligibility.length})
            </h3>
            <button
              type="button"
              onClick={toggleSelectAllEligible}
              className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
            >
              Seleccionar / quitar elegibles
            </button>
          </div>

          {loadingEligibility ? (
            <p className="text-xs text-slate-500 py-6 text-center">
              Calculando asistencia, votos y cumplimiento de metas...
            </p>
          ) : eligibility.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">
              No hay consejeros activos con ese filtro.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-[11px] text-slate-500">
                    <th className="py-2 pr-2 text-left">Sel.</th>
                    <th className="py-2 pr-2 text-left">Consejero(a)</th>
                    <th className="py-2 pr-2 text-right">Asistencia</th>
                    <th className="py-2 pr-2 text-right">Metas</th>
                    <th className="py-2 pr-2 text-right">Votos</th>
                    <th className="py-2 pr-2 text-left">Estado</th>
                    <th className="py-2 text-right">Acción</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                  {eligibility.map((row) => {
                    const checked = selectedUids.includes(row.uid);
                    return (
                      <tr key={row.uid}>
                        <td className="py-2.5 pr-2">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() =>
                              setSelectedUids((prev) =>
                                checked ? prev.filter((u) => u !== row.uid) : [...prev, row.uid]
                              )
                            }
                            aria-label={`Seleccionar a ${row.fullName}`}
                            className="accent-emerald-700"
                          />
                        </td>
                        <td className="py-2.5 pr-2">
                          <p className="font-bold text-slate-900 dark:text-white">{row.fullName}</p>
                          <p className="text-[11px] text-slate-500">
                            {row.roleLabel} · {row.commissionName}
                          </p>
                        </td>
                        <td className="py-2.5 pr-2 text-right font-mono-num">
                          {row.metrics.attendanceRate}% ({row.metrics.sessionsAttended}/
                          {row.metrics.sessionsTotal})
                        </td>
                        <td className="py-2.5 pr-2 text-right font-mono-num">
                          {row.metrics.tasksCompleted}
                        </td>
                        <td className="py-2.5 pr-2 text-right font-mono-num">
                          {row.metrics.votesCast}
                        </td>
                        <td className="py-2.5 pr-2">
                          {row.eligible ? (
                            <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-semibold">
                              <CheckCircle2 className="h-3.5 w-3.5" /> Elegible
                            </span>
                          ) : (
                            <span
                              className="inline-flex items-center gap-1 text-amber-700 dark:text-amber-400 text-[11px]"
                              title={row.reasons.join(' · ')}
                            >
                              <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                              {row.reasons[0]}
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 text-right">
                          <button
                            type="button"
                            disabled={emittingSingleUid === row.uid}
                            onClick={() => handleEmitSingle(row.uid)}
                            className="min-h-[30px] rounded-lg border border-emerald-200 dark:border-emerald-800 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 cursor-pointer disabled:opacity-50"
                          >
                            {emittingSingleUid === row.uid ? 'Emitiendo...' : 'Emitir'}
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* Modal revocar certificado */}
      <ResponsiveModal
        open={Boolean(revokeTarget)}
        onClose={() => setRevokeTarget(null)}
        title="Revocar certificado oficial"
        subtitle={revokeTarget?.verificationCode}
        maxWidthClass="sm:max-w-md"
      >
        <div className="space-y-4">
          <p className="text-xs text-slate-600 dark:text-slate-300">
            Al revocar el certificado de <strong>{revokeTarget?.recipientName}</strong>, cualquier consulta en el portal público mostrará su estado como <strong>Revocado</strong>.
          </p>
          <textarea
            rows={3}
            value={revokeReason}
            onChange={(e) => setRevokeReason(e.target.value)}
            placeholder="Indica el motivo oficial de anulación (mín. 5 caracteres)..."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setRevokeTarget(null)}
              className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-1.5 text-xs font-semibold cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={revoking}
              onClick={handleConfirmRevoke}
              className="min-h-[38px] rounded-xl bg-rose-600 hover:bg-rose-700 px-4 py-1.5 text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
            >
              {revoking ? 'Revocando...' : 'Confirmar revocación'}
            </button>
          </div>
        </div>
      </ResponsiveModal>
    </div>
  );
}
