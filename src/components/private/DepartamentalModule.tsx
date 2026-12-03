import React, { useMemo, useState } from 'react';
import {
  Building2,
  FileSpreadsheet,
  Lock,
  Plus,
  ShieldCheck,
} from 'lucide-react';
import { ApiRequestError, apiRequest } from '../../lib/apiClient';
import { exportStyledWorkbook } from '../../lib/excelExport';
import { buildCleanExportFileName } from '../../lib/exportSignatures';
import { useUnsavedChangesGuard } from '../../lib/unsavedChanges';
import type {
  Commission,
  DeptInterlocutionReport,
  DeptOversightRecord,
  DeptProposal,
  PublicCouncilor,
  RoleLabel,
  RoleTerm,
} from '../../types/cmj';
import { useToast } from '../ToastProvider';
import { ConfirmDialog, DataToolbar } from '../ui/DataTableUI';
import { PermissionDeniedBanner, usePermissions } from './PermissionGate';
import { ShareToChatModal, type ShareToChatTarget } from './shared/ShareToChatModal';
import {
  DeptApprovalsTab,
  type PendingDeptApprovalItem,
} from './departamental/DeptApprovalsTab';
import { DeptModals } from './departamental/DeptModals';
import { DeptOversightTab } from './departamental/DeptOversightTab';
import { DeptOverviewPanel } from './departamental/DeptOverviewPanel';
import { DeptProposalsTab } from './departamental/DeptProposalsTab';
import { DeptReportsTab } from './departamental/DeptReportsTab';
import {
  OVERSIGHT_STATUS_LABELS,
  PROPOSAL_STATUS_LABELS,
  PUB_STATUS_META,
  RISK_LABELS,
  type DeptKind,
  type DeptTab,
} from './departamental/deptShared';

export function DepartamentalModule({
  uid,
  actorName,
  actorRoleLabel,
  commissions,
  deptProposals,
  deptOversight,
  deptReports,
  publicCouncilors = [],
  roleTerms = [],
}: {
  uid: string;
  actorName: string;
  actorRoleLabel: RoleLabel;
  commissions: Commission[];
  deptProposals: DeptProposal[];
  deptOversight: DeptOversightRecord[];
  deptReports: DeptInterlocutionReport[];
  publicCouncilors?: PublicCouncilor[];
  roleTerms?: RoleTerm[];
}) {
  const { showToast } = useToast();
  const { can } = usePermissions();

  const canView = can('departamental.ver') || can('departamental.publicacion_aprobar');
  const canCreateProposal = can('departamental.propuestas_crear');
  const canManageOversight = can('departamental.veeduria_gestionar');
  const canManageReports = can('departamental.informes_gestionar');
  const canApprovePublish = can('departamental.publicacion_aprobar');
  const canShareChat = can('chat.usar');
  const isLeadership = ['Presidente', 'Vicepresidente', 'Secretario'].includes(actorRoleLabel);

  const [tab, setTab] = useState<DeptTab>('resumen');
  const [search, setSearch] = useState('');
  const [exporting, setExporting] = useState(false);
  const [shareTarget, setShareTarget] = useState<ShareToChatTarget | null>(null);

  // Propuestas
  const [proposalFormOpen, setProposalFormOpen] = useState(false);
  const [editingProposal, setEditingProposal] = useState<DeptProposal | null>(null);
  const [propTitle, setPropTitle] = useState('');
  const [propEntity, setPropEntity] = useState('Gobernación del Tolima / Alcaldía de Flandes');
  const [propAxis, setPropAxis] = useState('Política Pública de Juventud');
  const [propCommId, setPropCommId] = useState('');
  const [propStatus, setPropStatus] = useState<DeptProposal['status']>('borrador');
  const [propSummary, setPropSummary] = useState('');
  const [propJustification, setPropJustification] = useState('');
  const [propFileUrl, setPropFileUrl] = useState('');
  const [propFileName, setPropFileName] = useState('');
  const [propRequestPub, setPropRequestPub] = useState(false);
  const [savingProp, setSavingProp] = useState(false);

  // Veeduría
  const [oversightFormOpen, setOversightFormOpen] = useState(false);
  const [editingOversight, setEditingOversight] = useState<DeptOversightRecord | null>(null);
  const [ovTitle, setOvTitle] = useState('');
  const [ovEntity, setOvEntity] = useState('');
  const [ovPolicy, setOvPolicy] = useState('');
  const [ovCommId, setOvCommId] = useState('');
  const [ovRisk, setOvRisk] = useState<DeptOversightRecord['riskLevel']>('medio');
  const [ovStatus, setOvStatus] = useState<DeptOversightRecord['status']>('en_seguimiento');
  const [ovFindings, setOvFindings] = useState('');
  const [ovRecommendations, setOvRecommendations] = useState('');
  const [ovFileUrl, setOvFileUrl] = useState('');
  const [ovFileName, setOvFileName] = useState('');
  const [ovRequestPub, setOvRequestPub] = useState(false);
  const [savingOv, setSavingOv] = useState(false);

  // Informes
  const [reportFormOpen, setReportFormOpen] = useState(false);
  const [editingReport, setEditingReport] = useState<DeptInterlocutionReport | null>(null);
  const [repTitle, setRepTitle] = useState('');
  const [repPeriod, setRepPeriod] = useState('Trimestre Actual');
  const [repDate, setRepDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [repSpace, setRepSpace] = useState('Consejo Departamental de Juventud del Tolima');
  const [repCommId, setRepCommId] = useState('');
  const [repSummary, setRepSummary] = useState('');
  const [repAgreements, setRepAgreements] = useState('');
  const [repStrategies, setRepStrategies] = useState('');
  const [repFileUrl, setRepFileUrl] = useState('');
  const [repFileName, setRepFileName] = useState('');
  const [repRequestPub, setRepRequestPub] = useState(false);
  const [savingRep, setSavingRep] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<{
    kind: DeptKind;
    id: string;
    title: string;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [rejectTarget, setRejectTarget] = useState<{
    kind: DeptKind;
    id: string;
    title: string;
  } | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [decidingPubId, setDecidingPubId] = useState<string | null>(null);

  const isDirty = proposalFormOpen || oversightFormOpen || reportFormOpen || Boolean(rejectTarget);
  useUnsavedChangesGuard('departamental-editor', isDirty);

  const pendingApprovals = useMemo<PendingDeptApprovalItem[]>(() => {
    const items: PendingDeptApprovalItem[] = [];
    deptProposals
      .filter((p) => p.publicationStatus === 'pendiente_presidencia')
      .forEach((p) =>
        items.push({
          kind: 'proposals',
          kindLabel: 'Propuesta',
          id: p.id,
          title: p.title,
          authorName: p.authorName,
          subtitle: `${p.targetEntity} · ${p.thematicAxis}`,
          detail: p.summary,
          fileUrl: p.attachmentUrl,
          fileName: p.attachmentName,
        })
      );
    deptOversight
      .filter((o) => o.publicationStatus === 'pendiente_presidencia')
      .forEach((o) =>
        items.push({
          kind: 'oversight',
          kindLabel: 'Veeduría',
          id: o.id,
          title: o.title,
          authorName: o.authorName,
          subtitle: `${o.watchedEntity} · ${o.policyOrPlan}`,
          detail: o.findings,
          fileUrl: o.evidenceUrl,
          fileName: o.evidenceName,
        })
      );
    deptReports
      .filter((r) => r.publicationStatus === 'pendiente_presidencia')
      .forEach((r) =>
        items.push({
          kind: 'reports',
          kindLabel: 'Informe',
          id: r.id,
          title: r.title,
          authorName: r.authorName,
          subtitle: `${r.departamentalSpace} · ${r.reportPeriod}`,
          detail: r.summary,
          fileUrl: r.attachmentUrl,
          fileName: r.attachmentName,
        })
      );
    return items;
  }, [deptProposals, deptOversight, deptReports]);

  const filteredProposals = useMemo(() => {
    const q = search.trim().toLowerCase();
    return deptProposals.filter(
      (p) =>
        !q ||
        p.title.toLowerCase().includes(q) ||
        p.targetEntity.toLowerCase().includes(q) ||
        p.thematicAxis.toLowerCase().includes(q) ||
        p.summary.toLowerCase().includes(q)
    );
  }, [deptProposals, search]);

  const filteredOversight = useMemo(() => {
    const q = search.trim().toLowerCase();
    return deptOversight.filter(
      (o) =>
        !q ||
        o.title.toLowerCase().includes(q) ||
        o.watchedEntity.toLowerCase().includes(q) ||
        o.policyOrPlan.toLowerCase().includes(q) ||
        o.findings.toLowerCase().includes(q)
    );
  }, [deptOversight, search]);

  const filteredReports = useMemo(() => {
    const q = search.trim().toLowerCase();
    return deptReports.filter(
      (r) =>
        !q ||
        r.title.toLowerCase().includes(q) ||
        r.departamentalSpace.toLowerCase().includes(q) ||
        r.reportPeriod.toLowerCase().includes(q) ||
        r.summary.toLowerCase().includes(q)
    );
  }, [deptReports, search]);

  if (!canView) {
    return (
      <div className="cmj-card p-6">
        <PermissionDeniedBanner permission="departamental.ver" />
      </div>
    );
  }

  const openCreateProposal = () => {
    setEditingProposal(null);
    setPropTitle('');
    setPropEntity('Gobernación del Tolima / Alcaldía de Flandes');
    setPropAxis('Política Pública de Juventud');
    setPropCommId('');
    setPropStatus('borrador');
    setPropSummary('');
    setPropJustification('');
    setPropFileUrl('');
    setPropFileName('');
    setPropRequestPub(false);
    setProposalFormOpen(true);
  };

  const openEditProposal = (p: DeptProposal) => {
    setEditingProposal(p);
    setPropTitle(p.title);
    setPropEntity(p.targetEntity);
    setPropAxis(p.thematicAxis);
    setPropCommId(p.commissionId || '');
    setPropStatus(p.status);
    setPropSummary(p.summary);
    setPropJustification(p.justification || '');
    setPropFileUrl(p.attachmentUrl || '');
    setPropFileName(p.attachmentName || '');
    setPropRequestPub(false);
    setProposalFormOpen(true);
  };

  const openCreateOversight = () => {
    setEditingOversight(null);
    setOvTitle('');
    setOvEntity('');
    setOvPolicy('');
    setOvCommId('');
    setOvRisk('medio');
    setOvStatus('en_seguimiento');
    setOvFindings('');
    setOvRecommendations('');
    setOvFileUrl('');
    setOvFileName('');
    setOvRequestPub(false);
    setOversightFormOpen(true);
  };

  const openEditOversight = (o: DeptOversightRecord) => {
    setEditingOversight(o);
    setOvTitle(o.title);
    setOvEntity(o.watchedEntity);
    setOvPolicy(o.policyOrPlan);
    setOvCommId(o.commissionId || '');
    setOvRisk(o.riskLevel);
    setOvStatus(o.status);
    setOvFindings(o.findings);
    setOvRecommendations(o.recommendations || '');
    setOvFileUrl(o.evidenceUrl || '');
    setOvFileName(o.evidenceName || '');
    setOvRequestPub(false);
    setOversightFormOpen(true);
  };

  const openCreateReport = () => {
    setEditingReport(null);
    setRepTitle('');
    setRepPeriod('');
    setRepDate(new Date().toISOString().slice(0, 10));
    setRepSpace('Consejo Departamental de Juventud del Tolima');
    setRepCommId('');
    setRepSummary('');
    setRepAgreements('');
    setRepStrategies('');
    setRepFileUrl('');
    setRepFileName('');
    setRepRequestPub(false);
    setReportFormOpen(true);
  };

  const openEditReport = (r: DeptInterlocutionReport) => {
    setEditingReport(r);
    setRepTitle(r.title);
    setRepPeriod(r.reportPeriod);
    setRepDate(r.sessionDate || '');
    setRepSpace(r.departamentalSpace);
    setRepCommId(r.commissionId || '');
    setRepSummary(r.summary);
    setRepAgreements(r.agreements || '');
    setRepStrategies(r.participationStrategies || '');
    setRepFileUrl(r.attachmentUrl || '');
    setRepFileName(r.attachmentName || '');
    setRepRequestPub(false);
    setReportFormOpen(true);
  };

  const handleSaveProposal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (propTitle.trim().length < 4 || propEntity.trim().length < 3 || propSummary.trim().length < 10) {
      showToast('Completa título, entidad y resumen (mín. 10 caracteres)', 'error');
      return;
    }
    setSavingProp(true);
    try {
      const payload = {
        title: propTitle.trim(),
        targetEntity: propEntity.trim(),
        thematicAxis: propAxis.trim(),
        commissionId: propCommId,
        status: propStatus,
        summary: propSummary.trim(),
        justification: propJustification.trim(),
        attachmentUrl: propFileUrl,
        attachmentName: propFileName,
        requestPublish: propRequestPub,
      };
      if (editingProposal) {
        await apiRequest(`/api/departamental/proposals/${encodeURIComponent(editingProposal.id)}`, {
          method: 'PATCH',
          body: payload,
        });
        showToast('Propuesta actualizada', 'success');
      } else {
        await apiRequest('/api/departamental/proposals', { method: 'POST', body: payload });
        showToast(
          propRequestPub
            ? 'Propuesta guardada y enviada a Presidencia para publicación'
            : 'Propuesta guardada en repositorio privado',
          'success'
        );
      }
      setProposalFormOpen(false);
    } catch (err) {
      showToast(err instanceof ApiRequestError ? err.message : 'Error al guardar propuesta', 'error');
    } finally {
      setSavingProp(false);
    }
  };

  const handleSaveOversight = async (e: React.FormEvent) => {
    e.preventDefault();
    if (
      ovTitle.trim().length < 4 ||
      ovEntity.trim().length < 3 ||
      ovPolicy.trim().length < 3 ||
      ovFindings.trim().length < 10
    ) {
      showToast(
        'Completa título, entidad vigilada, política/plan y hallazgos (mín. 10 caracteres)',
        'error'
      );
      return;
    }
    setSavingOv(true);
    try {
      const payload = {
        title: ovTitle.trim(),
        watchedEntity: ovEntity.trim(),
        policyOrPlan: ovPolicy.trim(),
        commissionId: ovCommId,
        riskLevel: ovRisk,
        status: ovStatus,
        findings: ovFindings.trim(),
        recommendations: ovRecommendations.trim(),
        evidenceUrl: ovFileUrl,
        evidenceName: ovFileName,
        requestPublish: ovRequestPub,
      };
      if (editingOversight) {
        await apiRequest(`/api/departamental/oversight/${encodeURIComponent(editingOversight.id)}`, {
          method: 'PATCH',
          body: payload,
        });
        showToast('Registro de veeduría actualizado', 'success');
      } else {
        await apiRequest('/api/departamental/oversight', { method: 'POST', body: payload });
        showToast(
          ovRequestPub
            ? 'Veeduría guardada y enviada a Presidencia para publicación'
            : 'Registro de veeduría guardado en privado',
          'success'
        );
      }
      setOversightFormOpen(false);
    } catch (err) {
      showToast(err instanceof ApiRequestError ? err.message : 'Error al guardar veeduría', 'error');
    } finally {
      setSavingOv(false);
    }
  };

  const handleSaveReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (repTitle.trim().length < 4 || repPeriod.trim().length < 2 || repSummary.trim().length < 10) {
      showToast('Completa título, período y resumen ejecutivo (mín. 10 caracteres)', 'error');
      return;
    }
    setSavingRep(true);
    try {
      const payload = {
        title: repTitle.trim(),
        reportPeriod: repPeriod.trim(),
        sessionDate: repDate,
        departamentalSpace: repSpace.trim(),
        commissionId: repCommId,
        summary: repSummary.trim(),
        agreements: repAgreements.trim(),
        participationStrategies: repStrategies.trim(),
        attachmentUrl: repFileUrl,
        attachmentName: repFileName,
        requestPublish: repRequestPub,
      };
      if (editingReport) {
        await apiRequest(`/api/departamental/reports/${encodeURIComponent(editingReport.id)}`, {
          method: 'PATCH',
          body: payload,
        });
        showToast('Informe actualizado', 'success');
      } else {
        await apiRequest('/api/departamental/reports', { method: 'POST', body: payload });
        showToast(
          repRequestPub
            ? 'Informe guardado y enviado a Presidencia para publicación'
            : 'Informe de interlocución guardado en privado',
          'success'
        );
      }
      setReportFormOpen(false);
    } catch (err) {
      showToast(err instanceof ApiRequestError ? err.message : 'Error al guardar informe', 'error');
    } finally {
      setSavingRep(false);
    }
  };

  const handleRequestPublish = async (kind: DeptKind, id: string) => {
    try {
      await apiRequest(`/api/departamental/${kind}/${encodeURIComponent(id)}/request-publish`, {
        method: 'POST',
      });
      showToast('Enviado a Presidencia para revisión y publicación', 'success');
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'No se pudo solicitar la publicación',
        'error'
      );
    }
  };

  const handlePublishDecision = async (
    kind: DeptKind,
    id: string,
    decision: 'aprobar' | 'rechazar',
    reasonText = ''
  ) => {
    if (decision === 'rechazar' && reasonText.trim().length < 5) {
      showToast('Indica el motivo de devolución (mínimo 5 caracteres)', 'error');
      return;
    }
    setDecidingPubId(id);
    try {
      await apiRequest(`/api/departamental/${kind}/${encodeURIComponent(id)}/publish-decision`, {
        method: 'POST',
        body: { decision, rejectionReason: reasonText.trim() },
      });
      showToast(
        decision === 'aprobar'
          ? 'Publicado en el Portal de Transparencia ciudadano'
          : 'Devuelto al autor con observaciones',
        decision === 'aprobar' ? 'success' : 'info'
      );
      setRejectTarget(null);
      setRejectReason('');
    } catch (err) {
      showToast(err instanceof ApiRequestError ? err.message : 'Error al procesar decisión', 'error');
    } finally {
      setDecidingPubId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(
        `/api/departamental/${deleteTarget.kind}/${encodeURIComponent(deleteTarget.id)}`,
        { method: 'DELETE' }
      );
      showToast('Registro eliminado', 'info');
      setDeleteTarget(null);
    } catch (err) {
      showToast(err instanceof ApiRequestError ? err.message : 'Error al eliminar', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleExportExcel = async () => {
    setExporting(true);
    try {
      await exportStyledWorkbook({
        fileName: buildCleanExportFileName('Gestion-Departamental', 'xlsx'),
        reportTitle: 'Gestión e Interlocución Departamental · Tolima',
        moduleName: 'Gestión Departamental',
        generatedBy: actorName,
        signatures: { scope: 'cmj', roleTerms, publicCouncilors, commissions },
        sheets: [
          {
            name: 'Propuestas',
            title: 'Propuestas ante la Administración Municipal y Departamental',
            columns: [
              { key: 'titulo', header: 'Título', minWidth: 28 },
              { key: 'entidad', header: 'Entidad Destinataria', minWidth: 24 },
              { key: 'eje', header: 'Eje Temático', minWidth: 20 },
              { key: 'estado', header: 'Estado', minWidth: 16 },
              { key: 'visibilidad', header: 'Publicación', minWidth: 18 },
              { key: 'autor', header: 'Autor', minWidth: 20 },
            ],
            rows: deptProposals.map((p) => ({
              titulo: p.title,
              entidad: p.targetEntity,
              eje: p.thematicAxis,
              estado: PROPOSAL_STATUS_LABELS[p.status],
              visibilidad: PUB_STATUS_META[p.publicationStatus].label,
              autor: p.authorName,
            })),
          },
          {
            name: 'Veeduria',
            title: 'Veeduría y Control Social sobre Políticas de Juventud',
            columns: [
              { key: 'titulo', header: 'Título', minWidth: 28 },
              { key: 'entidad', header: 'Entidad Vigilada', minWidth: 24 },
              { key: 'politica', header: 'Política / Plan', minWidth: 24 },
              { key: 'riesgo', header: 'Nivel de Riesgo', minWidth: 14 },
              { key: 'estado', header: 'Estado', minWidth: 16 },
              { key: 'visibilidad', header: 'Publicación', minWidth: 18 },
            ],
            rows: deptOversight.map((o) => ({
              titulo: o.title,
              entidad: o.watchedEntity,
              politica: o.policyOrPlan,
              riesgo: RISK_LABELS[o.riskLevel].label,
              estado: OVERSIGHT_STATUS_LABELS[o.status],
              visibilidad: PUB_STATUS_META[o.publicationStatus].label,
            })),
          },
          {
            name: 'Informes',
            title: 'Informes de Interlocución Departamental',
            columns: [
              { key: 'titulo', header: 'Título', minWidth: 28 },
              { key: 'periodo', header: 'Período', minWidth: 16 },
              { key: 'fecha', header: 'Fecha', minWidth: 14, type: 'date' },
              { key: 'espacio', header: 'Espacio Departamental', minWidth: 26 },
              { key: 'visibilidad', header: 'Publicación', minWidth: 18 },
              { key: 'autor', header: 'Autor', minWidth: 20 },
            ],
            rows: deptReports.map((r) => ({
              titulo: r.title,
              periodo: r.reportPeriod,
              fecha: r.sessionDate || '—',
              espacio: r.departamentalSpace,
              visibilidad: PUB_STATUS_META[r.publicationStatus].label,
              autor: r.authorName,
            })),
          },
        ],
      });
      showToast('Reporte Excel de Gestión Departamental descargado', 'success');
    } catch {
      showToast('No fue posible exportar a Excel', 'error');
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="cmj-card p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Building2 className="h-5 w-5 text-purple-600 dark:text-purple-400 shrink-0" />
              <span className="truncate">Gestión e Interlocución Departamental · Tolima</span>
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Articulación con el Consejo Departamental de Juventud del Tolima (Ley 1622 de 2013 y Ley 1885 de 2018): propuestas, veeduría juvenil e informes de gestión.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={exporting}
              onClick={handleExportExcel}
              className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer whitespace-nowrap disabled:opacity-60"
            >
              <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
              {exporting ? 'Generando...' : 'Exportar Excel'}
            </button>

            {canCreateProposal && (tab === 'propuestas' || tab === 'resumen') && (
              <button
                type="button"
                onClick={openCreateProposal}
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
              >
                <Plus className="h-4 w-4" /> Nueva propuesta
              </button>
            )}
            {tab === 'veeduria' && canManageOversight && (
              <button
                type="button"
                onClick={openCreateOversight}
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
              >
                <Plus className="h-4 w-4" /> Nuevo registro de veeduría
              </button>
            )}
            {tab === 'informes' && canManageReports && (
              <button
                type="button"
                onClick={openCreateReport}
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
              >
                <Plus className="h-4 w-4" /> Nuevo informe
              </button>
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-purple-200/80 dark:border-purple-900/50 bg-purple-50/60 dark:bg-purple-950/20 px-4 py-3 text-xs text-purple-900 dark:text-purple-200 flex items-start gap-2.5">
          <Lock className="h-4 w-4 shrink-0 mt-0.5 text-purple-700 dark:text-purple-400" />
          <p className="leading-relaxed">
            <strong>Control de publicación ciudadana:</strong> Todo documento creado aquí permanece privado por defecto. Solo <strong>Presidencia</strong> puede autorizar su visibilidad en Transparencia.
          </p>
        </div>

        <div className="flex flex-wrap gap-2 pt-1">
          {(
            [
              { id: 'resumen', label: 'Tablero Ejecutivo' },
              { id: 'propuestas', label: `Propuestas (${deptProposals.length})` },
              { id: 'veeduria', label: `Veeduría (${deptOversight.length})` },
              { id: 'informes', label: `Informes (${deptReports.length})` },
            ] as { id: DeptTab; label: string }[]
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`min-h-[38px] rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                tab === item.id
                  ? 'bg-emerald-700 text-white'
                  : 'border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {item.label}
            </button>
          ))}

          {canApprovePublish && (
            <button
              type="button"
              onClick={() => setTab('aprobaciones')}
              className={`min-h-[38px] inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                tab === 'aprobaciones'
                  ? 'bg-amber-600 text-white'
                  : 'border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 text-amber-800 dark:text-amber-300 hover:bg-amber-100'
              }`}
            >
              <ShieldCheck className="h-3.5 w-3.5" />
              Aprobación Presidencia ({pendingApprovals.length})
            </button>
          )}
        </div>

        {tab !== 'aprobaciones' && tab !== 'resumen' && (
          <DataToolbar
            search={search}
            onSearchChange={setSearch}
            searchPlaceholder="Buscar por título, entidad, eje o hallazgos..."
          />
        )}
      </div>

      {tab === 'resumen' && (
        <DeptOverviewPanel
          refreshSignature={`${deptProposals.length}-${deptOversight.length}-${deptReports.length}-${pendingApprovals.length}`}
          canApprovePublish={canApprovePublish}
          onSelectTab={setTab}
        />
      )}

      {tab === 'propuestas' && (
        <DeptProposalsTab
          uid={uid}
          isLeadership={isLeadership}
          canCreateProposal={canCreateProposal}
          canApprovePublish={canApprovePublish}
          canShareChat={canShareChat}
          proposals={filteredProposals}
          commissions={commissions}
          onCreate={openCreateProposal}
          onEdit={openEditProposal}
          onDelete={(kind, id, title) => setDeleteTarget({ kind, id, title })}
          onRequestPublish={handleRequestPublish}
          onQuickApprove={(kind, id) => handlePublishDecision(kind, id, 'aprobar')}
          onShareChat={(p) =>
            setShareTarget({
              entityType: 'departamental',
              entityId: p.id,
              title: p.title,
              summary: `Propuesta a ${p.targetEntity} · ${p.thematicAxis}`,
              linkModule: 'departamental',
            })
          }
        />
      )}

      {tab === 'veeduria' && (
        <DeptOversightTab
          uid={uid}
          isLeadership={isLeadership}
          canManageOversight={canManageOversight}
          canApprovePublish={canApprovePublish}
          canShareChat={canShareChat}
          oversight={filteredOversight}
          onCreate={openCreateOversight}
          onEdit={openEditOversight}
          onDelete={(kind, id, title) => setDeleteTarget({ kind, id, title })}
          onRequestPublish={handleRequestPublish}
          onQuickApprove={(kind, id) => handlePublishDecision(kind, id, 'aprobar')}
          onShareChat={(o) =>
            setShareTarget({
              entityType: 'departamental',
              entityId: o.id,
              title: o.title,
              summary: `Veeduría (${o.watchedEntity}) · ${RISK_LABELS[o.riskLevel].label}`,
              linkModule: 'departamental',
            })
          }
        />
      )}

      {tab === 'informes' && (
        <DeptReportsTab
          uid={uid}
          isLeadership={isLeadership}
          canManageReports={canManageReports}
          canApprovePublish={canApprovePublish}
          canShareChat={canShareChat}
          reports={filteredReports}
          onCreate={openCreateReport}
          onEdit={openEditReport}
          onDelete={(kind, id, title) => setDeleteTarget({ kind, id, title })}
          onRequestPublish={handleRequestPublish}
          onQuickApprove={(kind, id) => handlePublishDecision(kind, id, 'aprobar')}
          onShareChat={(r) =>
            setShareTarget({
              entityType: 'departamental',
              entityId: r.id,
              title: r.title,
              summary: `Informe ${r.reportPeriod} · ${r.departamentalSpace}`,
              linkModule: 'departamental',
            })
          }
        />
      )}

      {tab === 'aprobaciones' && canApprovePublish && (
        <DeptApprovalsTab
          pendingApprovals={pendingApprovals}
          decidingPubId={decidingPubId}
          onApprove={(kind, id) => handlePublishDecision(kind, id, 'aprobar')}
          onOpenReject={(item) => {
            setRejectTarget({ kind: item.kind, id: item.id, title: item.title });
            setRejectReason('');
          }}
        />
      )}

      <DeptModals
        commissions={commissions}
        proposalFormOpen={proposalFormOpen}
        onCloseProposal={() => setProposalFormOpen(false)}
        editingProposal={editingProposal}
        propTitle={propTitle}
        setPropTitle={setPropTitle}
        propEntity={propEntity}
        setPropEntity={setPropEntity}
        propAxis={propAxis}
        setPropAxis={setPropAxis}
        propCommId={propCommId}
        setPropCommId={setPropCommId}
        propStatus={propStatus}
        setPropStatus={setPropStatus}
        propSummary={propSummary}
        setPropSummary={setPropSummary}
        propJustification={propJustification}
        setPropJustification={setPropJustification}
        setPropFileUrl={setPropFileUrl}
        setPropFileName={setPropFileName}
        propRequestPub={propRequestPub}
        setPropRequestPub={setPropRequestPub}
        savingProp={savingProp}
        onSaveProposal={handleSaveProposal}
        oversightFormOpen={oversightFormOpen}
        onCloseOversight={() => setOversightFormOpen(false)}
        editingOversight={editingOversight}
        ovTitle={ovTitle}
        setOvTitle={setOvTitle}
        ovEntity={ovEntity}
        setOvEntity={setOvEntity}
        ovPolicy={ovPolicy}
        setOvPolicy={setOvPolicy}
        ovCommId={ovCommId}
        setOvCommId={setOvCommId}
        ovRisk={ovRisk}
        setOvRisk={setOvRisk}
        ovStatus={ovStatus}
        setOvStatus={setOvStatus}
        ovFindings={ovFindings}
        setOvFindings={setOvFindings}
        ovRecommendations={ovRecommendations}
        setOvRecommendations={setOvRecommendations}
        setOvFileUrl={setOvFileUrl}
        setOvFileName={setOvFileName}
        ovRequestPub={ovRequestPub}
        setOvRequestPub={setOvRequestPub}
        savingOv={savingOv}
        onSaveOversight={handleSaveOversight}
        reportFormOpen={reportFormOpen}
        onCloseReport={() => setReportFormOpen(false)}
        editingReport={editingReport}
        repTitle={repTitle}
        setRepTitle={setRepTitle}
        repPeriod={repPeriod}
        setRepPeriod={setRepPeriod}
        repDate={repDate}
        setRepDate={setRepDate}
        repSpace={repSpace}
        setRepSpace={setRepSpace}
        repCommId={repCommId}
        setRepCommId={setRepCommId}
        repSummary={repSummary}
        setRepSummary={setRepSummary}
        repAgreements={repAgreements}
        setRepAgreements={setRepAgreements}
        repStrategies={repStrategies}
        setRepStrategies={setRepStrategies}
        setRepFileUrl={setRepFileUrl}
        setRepFileName={setRepFileName}
        repRequestPub={repRequestPub}
        setRepRequestPub={setRepRequestPub}
        savingRep={savingRep}
        onSaveReport={handleSaveReport}
        rejectTarget={rejectTarget}
        onCloseReject={() => setRejectTarget(null)}
        rejectReason={rejectReason}
        setRejectReason={setRejectReason}
        decidingPubId={decidingPubId}
        onConfirmReject={() =>
          rejectTarget &&
          handlePublishDecision(rejectTarget.kind, rejectTarget.id, 'rechazar', rejectReason)
        }
      />

      <ShareToChatModal target={shareTarget} onClose={() => setShareTarget(null)} />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Eliminar registro departamental"
        description={`¿Confirmas eliminar "${deleteTarget?.title || ''}"? Esta acción no se puede deshacer.`}
        confirmLabel="Sí, eliminar"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
export default DepartamentalModule;
