import React from 'react';
import { AlertTriangle, Paperclip, Send, ShieldCheck } from 'lucide-react';
import type {
  Commission,
  PermissionDurationType,
  PermissionKey,
  PermissionRequest,
} from '../../../types/cmj';
import { MediaUploader } from '../../MediaUploader';
import { EmptyState } from '../../ui/AnimatedPrimitives';
import type { PermissionCatalogItem } from '../../../lib/permissions';

export function PermissionsRequestsTab({
  requestableOptions,
  selectedPermKey,
  onSelectedPermKeyChange,
  selectedMeta,
  targetCommissionId,
  onTargetCommissionIdChange,
  commissions,
  purpose,
  onPurposeChange,
  reason,
  onReasonChange,
  realReasonChars,
  liveValidation,
  durationType,
  onDurationTypeChange,
  expiresAt,
  onExpiresAtChange,
  duplicatePendingRequest,
  attachmentName,
  onAttachmentUploaded,
  submitting,
  onSubmit,
}: {
  requestableOptions: PermissionCatalogItem[];
  selectedPermKey: PermissionKey;
  onSelectedPermKeyChange: (k: PermissionKey) => void;
  selectedMeta: PermissionCatalogItem;
  targetCommissionId: string;
  onTargetCommissionIdChange: (v: string) => void;
  commissions: Commission[];
  purpose: string;
  onPurposeChange: (v: string) => void;
  reason: string;
  onReasonChange: (v: string) => void;
  realReasonChars: number;
  liveValidation: { valid: boolean; error?: string };
  durationType: PermissionDurationType;
  onDurationTypeChange: (v: PermissionDurationType) => void;
  expiresAt: string;
  onExpiresAtChange: (v: string) => void;
  duplicatePendingRequest?: PermissionRequest;
  attachmentName: string;
  onAttachmentUploaded: (url: string, fileName: string) => void;
  submitting: boolean;
  onSubmit: (e: React.FormEvent) => void;
}) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <form
        onSubmit={onSubmit}
        className="lg:col-span-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4"
      >
        <h3 className="text-base font-bold text-slate-900 dark:text-white">
          Radicar solicitud de permiso especial
        </h3>

        {requestableOptions.length === 0 ? (
          <EmptyState
            icon={<ShieldCheck className="h-7 w-7 text-emerald-600" />}
            title="Ya cuentas con todos los permisos solicitables"
            description="Tu cargo actual ya incluye los permisos operativos del portal."
          />
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Permiso solicitado *
                </label>
                <select
                  value={selectedPermKey}
                  onChange={(e) => onSelectedPermKeyChange(e.target.value as PermissionKey)}
                  className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-semibold"
                >
                  {requestableOptions.map((item) => (
                    <option key={item.key} value={item.key}>
                      {item.moduleLabel} — {item.label}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-slate-500">{selectedMeta.description}</p>
              </div>

              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Alcance o comisión (opcional)
                </label>
                {selectedMeta.commissionScoped ? (
                  <select
                    value={targetCommissionId}
                    onChange={(e) => onTargetCommissionIdChange(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
                  >
                    <option value="">Todas / Alcance general del permiso</option>
                    {commissions.map((c) => (
                      <option key={c.id} value={c.id}>
                        Comisión {c.number}: {c.name}
                      </option>
                    ))}
                  </select>
                ) : (
                  <div className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-950/60 px-3 py-2.5 text-xs text-slate-600 dark:text-slate-300">
                    Módulo: {selectedMeta.moduleLabel}
                  </div>
                )}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
                Finalidad concreta (¿Para qué lo necesitas?) *
              </label>
              <input
                type="text"
                value={purpose}
                onChange={(e) => onPurposeChange(e.target.value)}
                placeholder="Ej: Subir actas y soportes de la jornada juvenil del barrio La Capilla"
                className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Justificación detallada obligatoria (mínimo 100 caracteres reales) *
                </label>
                <span
                  className={`text-[11px] font-bold font-mono-num ${
                    realReasonChars >= 100 ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-600'
                  }`}
                >
                  {realReasonChars} / 100 reales
                </span>
              </div>
              <textarea
                rows={4}
                value={reason}
                onChange={(e) => onReasonChange(e.target.value)}
                placeholder="Explica detalladamente el motivo institucional, las actividades o sesiones que respaldan esta solicitud y por qué requieres el acceso..."
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 text-xs leading-relaxed"
              />
              {reason.trim().length > 0 && !liveValidation.valid && (
                <p className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                  {liveValidation.error}
                </p>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
                  Duración solicitada *
                </label>
                <select
                  value={durationType}
                  onChange={(e) => onDurationTypeChange(e.target.value as PermissionDurationType)}
                  className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-semibold"
                >
                  <option value="temporal">Temporal (con fecha de vencimiento)</option>
                  <option value="permanente">Permanente (sujeto a revocación)</option>
                </select>
              </div>

              {durationType === 'temporal' && (
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 dark:text-slate-200">
                    Fecha y hora de expiración *
                  </label>
                  <input
                    type="datetime-local"
                    value={expiresAt}
                    onChange={(e) => onExpiresAtChange(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
                  />
                </div>
              )}
            </div>

            {duplicatePendingRequest && (
              <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-3 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                <div>
                  <p className="font-bold">Solicitud duplicada detectada</p>
                  <p className="text-[11px] mt-0.5">
                    Ya tienes una solicitud pendiente ({duplicatePendingRequest.id}) para este mismo permiso y alcance. Espera su decisión o cancélala en “Mis solicitudes” antes de radicar otra.
                  </p>
                </div>
              </div>
            )}

            <div className="space-y-2 pt-1">
              <label className="text-xs font-bold text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                <Paperclip className="h-3.5 w-3.5" /> Documento o soporte opcional (PDF/imagen)
              </label>
              <MediaUploader
                storageFolder="permission-supports"
                label={attachmentName ? `Adjunto: ${attachmentName}` : 'Adjuntar soporte (opcional)'}
                helperText="Puedes adjuntar un archivo PDF o imagen de respaldo institucional (máx. 20 MB)."
                onUploaded={(files) => {
                  const first = files[0];
                  if (first) {
                    onAttachmentUploaded(first.url, first.fileName);
                  }
                }}
              />
            </div>

            <div className="pt-2 flex justify-end">
              <button
                type="submit"
                disabled={submitting || !liveValidation.valid || Boolean(duplicatePendingRequest)}
                className="min-h-[42px] inline-flex items-center gap-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 px-5 py-2.5 text-xs font-bold text-white cursor-pointer whitespace-nowrap"
              >
                <Send className="h-3.5 w-3.5" />
                {submitting ? 'Enviando solicitud...' : 'Enviar para aprobación'}
              </button>
            </div>
          </>
        )}
      </form>

      <aside className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4 h-fit">
        <h4 className="text-sm font-bold text-slate-900 dark:text-white">
          Reglas de aprobación CMJ
        </h4>
        <ol className="space-y-2.5 text-xs text-slate-600 dark:text-slate-300">
          <li className="flex gap-2">
            <span className="font-bold text-emerald-700">1.</span>
            <span>
              <strong>Presidencia</strong> revisa la pertinencia institucional y riesgo del permiso.
            </span>
          </li>
          <li className="flex gap-2">
            <span className="font-bold text-emerald-700">2.</span>
            <span>
              <strong>Vicepresidencia</strong> valida el alcance en comisiones y operatividad.
            </span>
          </li>
          <li className="flex gap-2">
            <span className="font-bold text-emerald-700">3.</span>
            <span>
              <strong>Secretaría</strong> otorga la firma final que activa el permiso en el sistema.
            </span>
          </li>
        </ol>
        <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3 text-[11px] text-slate-500 space-y-1">
          <p>• Ningún usuario puede aprobar su propia solicitud.</p>
          <p>• Si un directivo tarda más de 48h, el portal envía recordatorio automático.</p>
          <p>• Presidencia puede revocar cualquier permiso activo en cualquier momento.</p>
        </div>
      </aside>
    </div>
  );
}
