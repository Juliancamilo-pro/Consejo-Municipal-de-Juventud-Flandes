import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileText,
  Plus,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserX,
  Users,
} from 'lucide-react';
import { ApiRequestError, apiRequest, resolveApiUrl } from '../../lib/apiClient';
import type {
  ChatQuickReply,
  CitizenAccount,
  CitizenPortalConfig,
  CitizenStatus,
} from '../../types/cmj';
import { useToast } from '../ToastProvider';

const STATUS_BADGE: Record<CitizenStatus, { label: string; cls: string }> = {
  verificando_correo: {
    label: 'Verificando correo',
    cls: 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  },
  pendiente: {
    label: 'Pendiente de aprobación',
    cls: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
  },
  aprobada: {
    label: 'Aprobada',
    cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
  },
  rechazada: {
    label: 'Rechazada',
    cls: 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300',
  },
  suspendida: {
    label: 'Suspendida',
    cls: 'bg-orange-100 text-orange-800 dark:bg-orange-950/60 dark:text-orange-300',
  },
  eliminada: {
    label: 'Eliminada',
    cls: 'bg-slate-200 text-slate-600 dark:bg-slate-800 dark:text-slate-400',
  },
};

export function CitizenAdminModule() {
  const { showToast } = useToast();
  const [subTab, setSubTab] = useState<'cuentas' | 'legal'>('cuentas');

  // Cuentas ciudadanas
  const [accounts, setAccounts] = useState<CitizenAccount[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [statusFilter, setStatusFilter] = useState<string>('pendiente');
  const [search, setSearch] = useState('');
  const [loadingAccounts, setLoadingAccounts] = useState(false);

  // Modal de motivo (rechazar, suspender, eliminar)
  const [actionModal, setActionModal] = useState<{
    account: CitizenAccount;
    action: 'rechazada' | 'suspendida' | 'eliminada';
  } | null>(null);
  const [actionReason, setActionReason] = useState('');
  const [processingUid, setProcessingUid] = useState<string | null>(null);

  // Configuración legal y respuestas rápidas
  const [config, setConfig] = useState<CitizenPortalConfig | null>(null);
  const [loadingConfig, setLoadingConfig] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [newReplyLabel, setNewReplyLabel] = useState('');
  const [newReplyBody, setNewReplyBody] = useState('');

  const loadAccounts = useCallback(async () => {
    setLoadingAccounts(true);
    try {
      const qs = new URLSearchParams();
      if (statusFilter) qs.set('status', statusFilter);
      if (search.trim()) qs.set('q', search.trim());
      const res = await apiRequest<{
        accounts: CitizenAccount[];
        counts: Record<string, number>;
      }>(`/api/admin/citizens?${qs.toString()}`);
      setAccounts(res.accounts || []);
      setCounts(res.counts || {});
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'No se pudieron cargar las cuentas ciudadanas.',
        'error'
      );
    } finally {
      setLoadingAccounts(false);
    }
  }, [statusFilter, search, showToast]);

  const loadConfig = useCallback(async () => {
    setLoadingConfig(true);
    try {
      const res = await apiRequest<{ config: CitizenPortalConfig }>('/api/admin/citizen-config');
      setConfig(res.config);
    } catch {
      // ignore
    } finally {
      setLoadingConfig(false);
    }
  }, []);

  useEffect(() => {
    void loadAccounts();
  }, [loadAccounts]);

  useEffect(() => {
    if (subTab === 'legal' && !config) {
      void loadConfig();
    }
  }, [subTab, config, loadConfig]);

  const handleModerateStatus = async (
    acc: CitizenAccount,
    nextStatus: 'aprobada' | 'rechazada' | 'suspendida',
    reason = ''
  ) => {
    setProcessingUid(acc.uid);
    try {
      await apiRequest(`/api/admin/citizens/${encodeURIComponent(acc.uid)}/status`, {
        method: 'PATCH',
        body: { status: nextStatus, reason },
      });
      showToast(
        nextStatus === 'aprobada'
          ? `Cuenta aprobada: ${acc.fullName}`
          : nextStatus === 'rechazada'
          ? `Cuenta rechazada: ${acc.fullName}`
          : `Cuenta suspendida: ${acc.fullName}`,
        'success'
      );
      setActionModal(null);
      setActionReason('');
      await loadAccounts();
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'Error actualizando cuenta ciudadana',
        'error'
      );
    } finally {
      setProcessingUid(null);
    }
  };

  const handleDeleteCitizen = async () => {
    if (!actionModal || actionModal.action !== 'eliminada') return;
    setProcessingUid(actionModal.account.uid);
    try {
      await apiRequest(`/api/admin/citizens/${encodeURIComponent(actionModal.account.uid)}`, {
        method: 'DELETE',
        body: { reason: actionReason.trim() || 'Eliminación administrativa' },
      });
      showToast('Cuenta ciudadana eliminada y anonimizada', 'info');
      setActionModal(null);
      setActionReason('');
      await loadAccounts();
    } catch (err) {
      showToast(err instanceof ApiRequestError ? err.message : 'Error eliminando cuenta', 'error');
    } finally {
      setProcessingUid(null);
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!config) return;
    setSavingConfig(true);
    try {
      const res = await apiRequest<{ config: CitizenPortalConfig }>('/api/admin/citizen-config', {
        method: 'PUT',
        body: config,
      });
      setConfig(res.config);
      showToast('Configuración legal y plantillas guardadas', 'success');
    } catch (err) {
      showToast(err instanceof ApiRequestError ? err.message : 'Error guardando configuración', 'error');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleAddQuickReply = () => {
    if (!config || !newReplyLabel.trim() || !newReplyBody.trim()) return;
    const item: ChatQuickReply = {
      id: `qr_${Date.now()}`,
      label: newReplyLabel.trim(),
      body: newReplyBody.trim(),
    };
    setConfig({
      ...config,
      quickReplies: [...(config.quickReplies || []), item],
    });
    setNewReplyLabel('');
    setNewReplyBody('');
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="text-lg font-extrabold text-slate-900 dark:text-white">
            Moderación Ciudadana y Avisos Legales
          </h3>
          <p className="text-xs text-slate-500">
            Acceso exclusivo de Presidencia, Vicepresidencia y Secretaría. Los datos ciudadanos nunca son públicos.
          </p>
        </div>

        <div className="inline-flex rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1">
          <button
            type="button"
            onClick={() => setSubTab('cuentas')}
            className={`min-h-[36px] inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold cursor-pointer ${
              subTab === 'cuentas'
                ? 'bg-emerald-700 text-white'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            Cuentas ciudadanas ({counts.pendiente || 0} pendientes)
          </button>
          <button
            type="button"
            onClick={() => setSubTab('legal')}
            className={`min-h-[36px] inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-bold cursor-pointer ${
              subTab === 'legal'
                ? 'bg-emerald-700 text-white'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            <FileText className="h-3.5 w-3.5" />
            Avisos legales y respuestas rápidas
          </button>
        </div>
      </div>

      {subTab === 'cuentas' && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-1.5">
              {[
                { id: 'pendiente', label: `Pendientes (${counts.pendiente || 0})` },
                { id: 'aprobada', label: `Aprobadas (${counts.aprobada || 0})` },
                { id: 'rechazada', label: `Rechazadas (${counts.rechazada || 0})` },
                { id: 'suspendida', label: `Suspendidas (${counts.suspendida || 0})` },
                { id: 'verificando_correo', label: `Sin verificar (${counts.verificando_correo || 0})` },
                { id: 'todas', label: `Todas (${counts.todas || 0})` },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setStatusFilter(f.id)}
                  className={`min-h-[34px] rounded-xl px-3 py-1 text-xs font-bold border transition-colors cursor-pointer ${
                    statusFilter === f.id
                      ? 'border-emerald-700 bg-emerald-700 text-white'
                      : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Buscar nombre, correo o barrio..."
                  className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 pl-8 pr-3 py-1.5 text-xs"
                />
              </div>
              <button
                type="button"
                onClick={() => void loadAccounts()}
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingAccounts ? 'animate-spin' : ''}`} />
              </button>
            </div>
          </div>

          {accounts.length === 0 ? (
            <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center text-xs text-slate-500">
              No hay cuentas ciudadanas en este filtro.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {accounts.map((acc) => {
                const badge = STATUS_BADGE[acc.status] || STATUS_BADGE.pendiente;
                return (
                  <div
                    key={acc.uid}
                    className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        {acc.photoUrl ? (
                          <img
                            src={resolveApiUrl(acc.photoUrl)}
                            alt={acc.fullName}
                            className="h-11 w-11 rounded-2xl object-cover border border-slate-200"
                          />
                        ) : (
                          <div className="h-11 w-11 rounded-2xl bg-teal-700 text-white font-bold flex items-center justify-center text-xs">
                            {acc.fullName.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div className="min-w-0">
                          <p className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                            {acc.fullName}
                          </p>
                          <p className="text-xs text-slate-500 truncate">{acc.email}</p>
                        </div>
                      </div>
                      <span className={`rounded-lg px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}>
                        {badge.label}
                      </span>
                    </div>

                    <div className="text-xs text-slate-600 dark:text-slate-300 space-y-1">
                      <p>
                        <strong>Ocupación:</strong> {acc.occupation}
                      </p>
                      <p>
                        <strong>Barrio / Institución:</strong> {acc.neighborhoodOrSchool}
                      </p>
                      {acc.phone && (
                        <p>
                          <strong>Teléfono:</strong> {acc.phone}
                        </p>
                      )}
                      {acc.isMinor && (
                        <p className="rounded-xl bg-teal-50 dark:bg-teal-950/30 px-2.5 py-1.5 text-[11px] text-teal-800 dark:text-teal-300">
                          <strong>Menor de edad · Acudiente:</strong> {acc.guardianName} ({acc.guardianPhoneOrId})
                        </p>
                      )}
                      {(acc.rejectionReason || acc.suspensionReason) && (
                        <p className="text-[11px] text-rose-700 dark:text-rose-400">
                          <strong>Motivo:</strong> {acc.suspensionReason || acc.rejectionReason}
                        </p>
                      )}
                    </div>

                    {acc.status !== 'eliminada' && (
                      <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-wrap gap-2">
                        {(acc.status === 'pendiente' ||
                          acc.status === 'rechazada' ||
                          acc.status === 'suspendida') && (
                          <button
                            type="button"
                            disabled={processingUid === acc.uid || !acc.emailVerified}
                            onClick={() => void handleModerateStatus(acc, 'aprobada')}
                            className="min-h-[34px] inline-flex items-center gap-1 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-3 py-1 text-xs font-bold text-white disabled:opacity-50 cursor-pointer"
                          >
                            <UserCheck className="h-3.5 w-3.5" />
                            {acc.status === 'pendiente' ? 'Aprobar' : 'Reactivar'}
                          </button>
                        )}
                        {acc.status === 'pendiente' && (
                          <button
                            type="button"
                            disabled={processingUid === acc.uid}
                            onClick={() => {
                              setActionModal({ account: acc, action: 'rechazada' });
                              setActionReason('');
                            }}
                            className="min-h-[34px] inline-flex items-center gap-1 rounded-xl border border-rose-300 text-rose-700 hover:bg-rose-50 px-3 py-1 text-xs font-bold cursor-pointer"
                          >
                            <UserX className="h-3.5 w-3.5" />
                            Rechazar
                          </button>
                        )}
                        {acc.status === 'aprobada' && (
                          <button
                            type="button"
                            disabled={processingUid === acc.uid}
                            onClick={() => {
                              setActionModal({ account: acc, action: 'suspendida' });
                              setActionReason('');
                            }}
                            className="min-h-[34px] inline-flex items-center gap-1 rounded-xl border border-orange-300 text-orange-700 hover:bg-orange-50 px-3 py-1 text-xs font-bold cursor-pointer"
                          >
                            <ShieldAlert className="h-3.5 w-3.5" />
                            Suspender
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={processingUid === acc.uid}
                          onClick={() => {
                            setActionModal({ account: acc, action: 'eliminada' });
                            setActionReason('');
                          }}
                          className="min-h-[34px] inline-flex items-center gap-1 rounded-xl text-slate-500 hover:bg-rose-50 hover:text-rose-700 px-2.5 py-1 text-xs font-semibold cursor-pointer ml-auto"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Eliminar
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {subTab === 'legal' && (
        <form onSubmit={handleSaveConfig} className="space-y-5">
          {loadingConfig || !config ? (
            <div className="p-8 text-center text-xs text-slate-500">
              Cargando configuración legal...
            </div>
          ) : (
            <>
              {!config.reviewedByLegal && (
                <div className="rounded-2xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-4 flex items-start gap-3 text-xs text-amber-900 dark:text-amber-200">
                  <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600" />
                  <div>
                    <p className="font-extrabold">Revisión jurídica sugerida</p>
                    <p className="mt-0.5">{config.legalReviewNote}</p>
                  </div>
                </div>
              )}

              <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  Plazos de referencia (Ley 1755 de 2015) y privacidad de lectura
                </h4>
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                  <div>
                    <label className="block text-xs font-semibold mb-1">Petición general (días hábiles)</label>
                    <input
                      type="number"
                      min={1}
                      max={60}
                      value={config.daysGeneral}
                      onChange={(e) =>
                        setConfig({ ...config, daysGeneral: Number(e.target.value) || 15 })
                      }
                      className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Documentos/Info (días hábiles)</label>
                    <input
                      type="number"
                      min={1}
                      max={60}
                      value={config.daysDocuments}
                      onChange={(e) =>
                        setConfig({ ...config, daysDocuments: Number(e.target.value) || 10 })
                      }
                      className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Consultas (días hábiles)</label>
                    <input
                      type="number"
                      min={1}
                      max={90}
                      value={config.daysConsultations}
                      onChange={(e) =>
                        setConfig({ ...config, daysConsultations: Number(e.target.value) || 30 })
                      }
                      className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-sm"
                    />
                  </div>
                  <div className="flex items-end">
                    <label className="flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-2 w-full cursor-pointer">
                      <input
                        type="checkbox"
                        checked={config.showSeenToCitizen}
                        onChange={(e) =>
                          setConfig({ ...config, showSeenToCitizen: e.target.checked })
                        }
                        className="h-4 w-4 accent-emerald-700"
                      />
                      <span className="text-xs font-semibold">
                        Mostrar "Visto" (3 chulos) al ciudadano
                      </span>
                    </label>
                  </div>
                </div>
              </div>

              <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  Avisos legales editables (Ley 1622 / Ley 1885 / Ley 1581)
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold mb-1">Aviso en Registro de Ciudadano</label>
                    <textarea
                      rows={4}
                      value={config.legalNoticeRegister}
                      onChange={(e) => setConfig({ ...config, legalNoticeRegister: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Aviso en Buzón Público</label>
                    <textarea
                      rows={4}
                      value={config.legalNoticeMailbox}
                      onChange={(e) => setConfig({ ...config, legalNoticeMailbox: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Aviso en Chat Ciudadano</label>
                    <textarea
                      rows={3}
                      value={config.legalNoticeChat}
                      onChange={(e) => setConfig({ ...config, legalNoticeChat: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Autorización Ley 1581 de 2012</label>
                    <textarea
                      rows={3}
                      value={config.dataPolicyText}
                      onChange={(e) => setConfig({ ...config, dataPolicyText: e.target.value })}
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 text-xs"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-4 pt-2 border-t border-slate-100 dark:border-slate-800">
                  <label className="inline-flex items-center gap-2 text-xs font-semibold cursor-pointer">
                    <input
                      type="checkbox"
                      checked={config.reviewedByLegal}
                      onChange={(e) =>
                        setConfig({ ...config, reviewedByLegal: e.target.checked })
                      }
                      className="h-4 w-4 accent-emerald-700"
                    />
                    Textos revisados por abogado / Personería Municipal
                  </label>
                  <input
                    type="text"
                    value={config.legalReviewNote}
                    onChange={(e) => setConfig({ ...config, legalReviewNote: e.target.value })}
                    placeholder="Nota de revisión jurídica"
                    className="flex-1 min-w-[240px] min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs"
                  />
                </div>
              </div>

              <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
                <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  Plantillas de respuestas rápidas en Chat CMJ
                </h4>
                <div className="space-y-2">
                  {(config.quickReplies || []).map((qr) => (
                    <div
                      key={qr.id}
                      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 flex items-start justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-extrabold text-slate-900 dark:text-white">
                          {qr.label}
                        </p>
                        <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">{qr.body}</p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setConfig({
                            ...config,
                            quickReplies: config.quickReplies.filter((x) => x.id !== qr.id),
                          })
                        }
                        className="p-1.5 text-slate-400 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 pt-2">
                  <input
                    type="text"
                    value={newReplyLabel}
                    onChange={(e) => setNewReplyLabel(e.target.value)}
                    placeholder="Nombre plantilla"
                    className="sm:col-span-3 min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs"
                  />
                  <input
                    type="text"
                    value={newReplyBody}
                    onChange={(e) => setNewReplyBody(e.target.value)}
                    placeholder="Texto de la respuesta rápida..."
                    className="sm:col-span-7 min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={handleAddQuickReply}
                    className="sm:col-span-2 min-h-[38px] inline-flex items-center justify-center gap-1 rounded-xl border border-emerald-700 text-emerald-700 font-bold text-xs cursor-pointer hover:bg-emerald-50"
                  >
                    <Plus className="h-3.5 w-3.5" /> Agregar
                  </button>
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={savingConfig}
                  className="min-h-[42px] inline-flex items-center gap-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-5 py-2 text-xs font-bold text-white cursor-pointer"
                >
                  <ShieldCheck className="h-4 w-4" />
                  {savingConfig ? 'Guardando...' : 'Guardar configuración legal y plantillas'}
                </button>
              </div>
            </>
          )}
        </form>
      )}

      {/* Modal de motivo para rechazar / suspender / eliminar */}
      {actionModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4"
          onClick={() => setActionModal(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 shadow-2xl"
          >
            <h4 className="text-base font-extrabold text-slate-900 dark:text-white">
              {actionModal.action === 'rechazada'
                ? 'Rechazar cuenta ciudadana'
                : actionModal.action === 'suspendida'
                ? 'Suspender cuenta ciudadana'
                : 'Eliminar cuenta ciudadana'}
            </h4>
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Ciudadano: <strong>{actionModal.account.fullName}</strong> ({actionModal.account.email})
            </p>
            <textarea
              rows={3}
              required
              value={actionReason}
              onChange={(e) => setActionReason(e.target.value)}
              placeholder="Indica el motivo institucional (se notificará al ciudadano)..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 text-xs"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setActionModal(null)}
                className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-1.5 text-xs font-semibold cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={
                  processingUid === actionModal.account.uid || actionReason.trim().length < 4
                }
                onClick={() => {
                  if (actionModal.action === 'eliminada') {
                    void handleDeleteCitizen();
                  } else {
                    void handleModerateStatus(
                      actionModal.account,
                      actionModal.action,
                      actionReason.trim()
                    );
                  }
                }}
                className="min-h-[38px] rounded-xl bg-rose-600 hover:bg-rose-700 px-4 py-1.5 text-xs font-bold text-white disabled:opacity-50 cursor-pointer"
              >
                Confirmar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
