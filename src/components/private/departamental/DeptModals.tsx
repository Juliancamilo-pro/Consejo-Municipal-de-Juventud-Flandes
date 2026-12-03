import React from 'react';
import { AlertTriangle } from 'lucide-react';
import type {
  Commission,
  DeptInterlocutionReport,
  DeptOversightRecord,
  DeptProposal,
} from '../../../types/cmj';
import { MediaUploader, type UploadedFileInfo } from '../../MediaUploader';
import { ResponsiveModal } from '../../ui/DataTableUI';
import {
  OVERSIGHT_STATUS_LABELS,
  PROPOSAL_STATUS_LABELS,
  type DeptKind,
} from './deptShared';

export function DeptModals({
  commissions,
  // Proposal modal
  proposalFormOpen,
  onCloseProposal,
  editingProposal,
  propTitle,
  setPropTitle,
  propEntity,
  setPropEntity,
  propAxis,
  setPropAxis,
  propCommId,
  setPropCommId,
  propStatus,
  setPropStatus,
  propSummary,
  setPropSummary,
  propJustification,
  setPropJustification,
  setPropFileUrl,
  setPropFileName,
  propRequestPub,
  setPropRequestPub,
  savingProp,
  onSaveProposal,
  // Oversight modal
  oversightFormOpen,
  onCloseOversight,
  editingOversight,
  ovTitle,
  setOvTitle,
  ovEntity,
  setOvEntity,
  ovPolicy,
  setOvPolicy,
  ovCommId,
  setOvCommId,
  ovRisk,
  setOvRisk,
  ovStatus,
  setOvStatus,
  ovFindings,
  setOvFindings,
  ovRecommendations,
  setOvRecommendations,
  setOvFileUrl,
  setOvFileName,
  ovRequestPub,
  setOvRequestPub,
  savingOv,
  onSaveOversight,
  // Report modal
  reportFormOpen,
  onCloseReport,
  editingReport,
  repTitle,
  setRepTitle,
  repPeriod,
  setRepPeriod,
  repDate,
  setRepDate,
  repSpace,
  setRepSpace,
  repCommId,
  setRepCommId,
  repSummary,
  setRepSummary,
  repAgreements,
  setRepAgreements,
  repStrategies,
  setRepStrategies,
  setRepFileUrl,
  setRepFileName,
  repRequestPub,
  setRepRequestPub,
  savingRep,
  onSaveReport,
  // Reject modal
  rejectTarget,
  onCloseReject,
  rejectReason,
  setRejectReason,
  decidingPubId,
  onConfirmReject,
}: {
  commissions: Commission[];
  proposalFormOpen: boolean;
  onCloseProposal: () => void;
  editingProposal: DeptProposal | null;
  propTitle: string;
  setPropTitle: (v: string) => void;
  propEntity: string;
  setPropEntity: (v: string) => void;
  propAxis: string;
  setPropAxis: (v: string) => void;
  propCommId: string;
  setPropCommId: (v: string) => void;
  propStatus: DeptProposal['status'];
  setPropStatus: (v: DeptProposal['status']) => void;
  propSummary: string;
  setPropSummary: (v: string) => void;
  propJustification: string;
  setPropJustification: (v: string) => void;
  setPropFileUrl: (v: string) => void;
  setPropFileName: (v: string) => void;
  propRequestPub: boolean;
  setPropRequestPub: (v: boolean) => void;
  savingProp: boolean;
  onSaveProposal: (e: React.FormEvent) => void;

  oversightFormOpen: boolean;
  onCloseOversight: () => void;
  editingOversight: DeptOversightRecord | null;
  ovTitle: string;
  setOvTitle: (v: string) => void;
  ovEntity: string;
  setOvEntity: (v: string) => void;
  ovPolicy: string;
  setOvPolicy: (v: string) => void;
  ovCommId: string;
  setOvCommId: (v: string) => void;
  ovRisk: DeptOversightRecord['riskLevel'];
  setOvRisk: (v: DeptOversightRecord['riskLevel']) => void;
  ovStatus: DeptOversightRecord['status'];
  setOvStatus: (v: DeptOversightRecord['status']) => void;
  ovFindings: string;
  setOvFindings: (v: string) => void;
  ovRecommendations: string;
  setOvRecommendations: (v: string) => void;
  setOvFileUrl: (v: string) => void;
  setOvFileName: (v: string) => void;
  ovRequestPub: boolean;
  setOvRequestPub: (v: boolean) => void;
  savingOv: boolean;
  onSaveOversight: (e: React.FormEvent) => void;

  reportFormOpen: boolean;
  onCloseReport: () => void;
  editingReport: DeptInterlocutionReport | null;
  repTitle: string;
  setRepTitle: (v: string) => void;
  repPeriod: string;
  setRepPeriod: (v: string) => void;
  repDate: string;
  setRepDate: (v: string) => void;
  repSpace: string;
  setRepSpace: (v: string) => void;
  repCommId: string;
  setRepCommId: (v: string) => void;
  repSummary: string;
  setRepSummary: (v: string) => void;
  repAgreements: string;
  setRepAgreements: (v: string) => void;
  repStrategies: string;
  setRepStrategies: (v: string) => void;
  setRepFileUrl: (v: string) => void;
  setRepFileName: (v: string) => void;
  repRequestPub: boolean;
  setRepRequestPub: (v: boolean) => void;
  savingRep: boolean;
  onSaveReport: (e: React.FormEvent) => void;

  rejectTarget: { kind: DeptKind; id: string; title: string } | null;
  onCloseReject: () => void;
  rejectReason: string;
  setRejectReason: (v: string) => void;
  decidingPubId: string | null;
  onConfirmReject: () => void;
}) {
  return (
    <>
      <ResponsiveModal
        open={proposalFormOpen}
        onClose={onCloseProposal}
        title={
          editingProposal ? 'Editar Propuesta Departamental' : 'Nueva Propuesta ante Administración'
        }
        subtitle="Mecanismo de interlocución y concertación juvenil (Ley 1622 / Ley 1885)"
        maxWidthClass="sm:max-w-xl"
      >
        <form onSubmit={onSaveProposal} className="space-y-3.5">
          <input
            type="text"
            required
            value={propTitle}
            onChange={(e) => setPropTitle(e.target.value)}
            placeholder="Título de la propuesta *"
            className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              required
              value={propEntity}
              onChange={(e) => setPropEntity(e.target.value)}
              placeholder="Entidad destinataria *"
              className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-xs"
            />
            <input
              type="text"
              value={propAxis}
              onChange={(e) => setPropAxis(e.target.value)}
              placeholder="Eje temático"
              className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-xs"
            />
            <select
              value={propCommId}
              onChange={(e) => setPropCommId(e.target.value)}
              aria-label="Comisión vinculada"
              className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
            >
              <option value="">Transversal (sin comisión específica)</option>
              {commissions.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
            <select
              value={propStatus}
              onChange={(e) => setPropStatus(e.target.value as DeptProposal['status'])}
              aria-label="Estado de la propuesta"
              className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
            >
              {Object.entries(PROPOSAL_STATUS_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <textarea
            rows={3}
            required
            value={propSummary}
            onChange={(e) => setPropSummary(e.target.value)}
            placeholder="Descripción del plan o programa propuesto (mín. 10 caracteres) *"
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-xs"
          />
          <textarea
            rows={2}
            value={propJustification}
            onChange={(e) => setPropJustification(e.target.value)}
            placeholder="Estrategia de participación juvenil e impacto esperado..."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-xs"
          />
          <MediaUploader
            storageFolder="departamental/proposals"
            label="Adjuntar documento soporte (PDF / DOCX opcional)"
            onUploaded={(files: UploadedFileInfo[]) => {
              if (files[0]) {
                setPropFileUrl(files[0].url);
                setPropFileName(files[0].fileName);
              }
            }}
          />
          {!editingProposal && (
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={propRequestPub}
                onChange={(e) => setPropRequestPub(e.target.checked)}
              />
              <span>Solicitar autorización de Presidencia para publicar en Transparencia</span>
            </label>
          )}
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onCloseProposal}
              className="min-h-[42px] sm:min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={savingProp}
              className="min-h-[42px] sm:min-h-[38px] rounded-xl bg-emerald-700 hover:bg-emerald-800 px-4 py-2 text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
            >
              {savingProp ? 'Guardando...' : editingProposal ? 'Guardar cambios' : 'Registrar propuesta'}
            </button>
          </div>
        </form>
      </ResponsiveModal>

      <ResponsiveModal
        open={oversightFormOpen}
        onClose={onCloseOversight}
        title={editingOversight ? 'Editar Registro de Veeduría' : 'Nuevo Registro de Veeduría Juvenil'}
        subtitle="Control social sobre políticas públicas y planes de desarrollo juvenil"
        maxWidthClass="sm:max-w-xl"
      >
        <form onSubmit={onSaveOversight} className="space-y-3.5">
          <input
            type="text"
            required
            value={ovTitle}
            onChange={(e) => setOvTitle(e.target.value)}
            placeholder="Título de la veeduría o seguimiento *"
            className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              required
              value={ovEntity}
              onChange={(e) => setOvEntity(e.target.value)}
              placeholder="Entidad o secretaría vigilada *"
              className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-xs"
            />
            <input
              type="text"
              required
              value={ovPolicy}
              onChange={(e) => setOvPolicy(e.target.value)}
              placeholder="Plan de desarrollo o política pública *"
              className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-xs"
            />
            <select
              value={ovRisk}
              onChange={(e) => setOvRisk(e.target.value as DeptOversightRecord['riskLevel'])}
              aria-label="Nivel de riesgo"
              className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
            >
              <option value="bajo">Riesgo bajo</option>
              <option value="medio">Riesgo medio</option>
              <option value="alto">Riesgo alto</option>
            </select>
            <select
              value={ovStatus}
              onChange={(e) => setOvStatus(e.target.value as DeptOversightRecord['status'])}
              aria-label="Estado de seguimiento"
              className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
            >
              {Object.entries(OVERSIGHT_STATUS_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <select
            value={ovCommId}
            onChange={(e) => setOvCommId(e.target.value)}
            aria-label="Comisión relacionada"
            className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
          >
            <option value="">Transversal (sin comisión específica)</option>
            {commissions.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
          <textarea
            rows={3}
            required
            value={ovFindings}
            onChange={(e) => setOvFindings(e.target.value)}
            placeholder="Hallazgos, avance presupuestal o ejecución observada (mín. 10 caracteres) *"
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-xs"
          />
          <textarea
            rows={2}
            value={ovRecommendations}
            onChange={(e) => setOvRecommendations(e.target.value)}
            placeholder="Recomendaciones y acciones de mejora..."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-xs"
          />
          <MediaUploader
            storageFolder="departamental/oversight"
            label="Adjuntar evidencia o acta de visita (opcional)"
            onUploaded={(files: UploadedFileInfo[]) => {
              if (files[0]) {
                setOvFileUrl(files[0].url);
                setOvFileName(files[0].fileName);
              }
            }}
          />
          {!editingOversight && (
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={ovRequestPub}
                onChange={(e) => setOvRequestPub(e.target.checked)}
              />
              <span>Solicitar autorización de Presidencia para publicar en Transparencia</span>
            </label>
          )}
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onCloseOversight}
              className="min-h-[42px] sm:min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={savingOv}
              className="min-h-[42px] sm:min-h-[38px] rounded-xl bg-emerald-700 hover:bg-emerald-800 px-4 py-2 text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
            >
              {savingOv ? 'Guardando...' : editingOversight ? 'Guardar cambios' : 'Guardar veeduría'}
            </button>
          </div>
        </form>
      </ResponsiveModal>

      <ResponsiveModal
        open={reportFormOpen}
        onClose={onCloseReport}
        title={editingReport ? 'Editar Informe Departamental' : 'Nuevo Informe de Interlocución'}
        subtitle="Representación del municipio ante el Consejo Departamental de Juventud del Tolima"
        maxWidthClass="sm:max-w-xl"
      >
        <form onSubmit={onSaveReport} className="space-y-3.5">
          <input
            type="text"
            required
            value={repTitle}
            onChange={(e) => setRepTitle(e.target.value)}
            placeholder="Título del informe *"
            className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              required
              value={repPeriod}
              onChange={(e) => setRepPeriod(e.target.value)}
              placeholder="Período (Ej: Trimestre II - 2026) *"
              className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-xs"
            />
            <input
              type="date"
              value={repDate}
              onChange={(e) => setRepDate(e.target.value)}
              aria-label="Fecha de sesión"
              className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-xs"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              value={repSpace}
              onChange={(e) => setRepSpace(e.target.value)}
              placeholder="Espacio departamental"
              className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-xs"
            />
            <select
              value={repCommId}
              onChange={(e) => setRepCommId(e.target.value)}
              aria-label="Comisión vinculada"
              className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
            >
              <option value="">Plenaria / Todas las comisiones</option>
              {commissions.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
          <textarea
            rows={3}
            required
            value={repSummary}
            onChange={(e) => setRepSummary(e.target.value)}
            placeholder="Resumen ejecutivo de la gestión ante el Tolima (mín. 10 caracteres) *"
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-xs"
          />
          <textarea
            rows={2}
            value={repAgreements}
            onChange={(e) => setRepAgreements(e.target.value)}
            placeholder="Acuerdos y compromisos interinstitucionales..."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-xs"
          />
          <textarea
            rows={2}
            value={repStrategies}
            onChange={(e) => setRepStrategies(e.target.value)}
            placeholder="Estrategias para promover la participación juvenil..."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-xs"
          />
          <MediaUploader
            storageFolder="departamental/reports"
            label="Adjuntar documento del informe (opcional)"
            onUploaded={(files: UploadedFileInfo[]) => {
              if (files[0]) {
                setRepFileUrl(files[0].url);
                setRepFileName(files[0].fileName);
              }
            }}
          />
          {!editingReport && (
            <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={repRequestPub}
                onChange={(e) => setRepRequestPub(e.target.checked)}
              />
              <span>Solicitar autorización de Presidencia para publicar en Transparencia</span>
            </label>
          )}
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onCloseReport}
              className="min-h-[42px] sm:min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={savingRep}
              className="min-h-[42px] sm:min-h-[38px] rounded-xl bg-emerald-700 hover:bg-emerald-800 px-4 py-2 text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
            >
              {savingRep ? 'Guardando...' : editingReport ? 'Guardar cambios' : 'Guardar informe'}
            </button>
          </div>
        </form>
      </ResponsiveModal>

      <ResponsiveModal
        open={Boolean(rejectTarget)}
        onClose={onCloseReject}
        title="Devolver solicitud de publicación"
        subtitle={rejectTarget?.title}
        maxWidthClass="sm:max-w-md"
      >
        <div className="space-y-4">
          <div className="rounded-xl border border-amber-200 dark:border-amber-900/50 bg-amber-50/70 dark:bg-amber-950/30 p-3 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600" />
            <p>
              El registro permanecerá privado en el portal interno y el autor recibirá una notificación con tus observaciones.
            </p>
          </div>
          <textarea
            rows={3}
            value={rejectReason}
            onChange={(e) => setRejectReason(e.target.value)}
            placeholder="Describe el ajuste necesario antes de publicar (mín. 5 caracteres)..."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-xs"
          />
          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
            <button
              type="button"
              onClick={onCloseReject}
              className="min-h-[42px] sm:min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={!rejectTarget || decidingPubId === rejectTarget.id}
              onClick={onConfirmReject}
              className="min-h-[42px] sm:min-h-[38px] rounded-xl bg-rose-600 hover:bg-rose-700 px-4 py-2 text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
            >
              Confirmar devolución
            </button>
          </div>
        </div>
      </ResponsiveModal>
    </>
  );
}
