import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  Check,
  CheckCircle2,
  Download,
  Edit3,
  ExternalLink,
  Eye,
  FileArchive,
  FileDown,
  FilePlus2,
  FileText,
  Folder,
  Globe,
  History,
  LayoutGrid,
  List,
  Lock,
  MailCheck,
  RotateCcw,
  Share2,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { ApiRequestError, apiRequest, triggerPortalRefresh } from '../../lib/apiClient';
import { downloadActaDocx, downloadActaPdf } from '../../lib/actaDocxExport';
import type { UnifiedExportColumn, UnifiedExportOptions } from '../../lib/export';
import { formatBytes } from '../../lib/mediaProcessor';
import { deleteStorageFile } from '../../lib/storageUtils';
import type {
  AccessTier,
  Commission,
  Commitment,
  CouncilSession,
  CouncilVote,
  DocumentAccessScope,
  DocumentLinkedEntityType,
  DocumentShareLink,
  DocumentsFilterPrefill,
  IdeaItem,
  IssuedLetter,
  LetterComposerPrefill,
  PortalActa,
  PortalDocument,
  PublicCouncilor,
  RoleLabel,
  RoleTerm,
  WorkPlanItem,
} from '../../types/cmj';
import { ExportMenu } from '../export/ExportMenu';
import { MediaPreviewModal, type PreviewMediaPayload } from '../MediaPreviewModal';
import { useToast } from '../ToastProvider';
import { ConfirmDialog, DataToolbar, PaginationBar, ResponsiveModal } from '../ui/DataTableUI';
import { recordAudit } from './auditHelper';
import { DocumentShareAndLogsModal } from './documents/DocumentShareAndLogsModal';
import { DocumentUploadModal } from './documents/DocumentUploadModal';
import { DocumentVersionsModal } from './documents/DocumentVersionsModal';
import {
  ACCESS_SCOPE_META,
  BASE_DOCUMENT_FOLDERS,
  DOCUMENT_CATEGORIES,
  LINKED_ENTITY_LABELS,
  downloadDocumentsBatchZip,
  formatDocDate,
  inferPreviewMediaType,
} from './documents/documentsShared';
import { PermissionDeniedBanner, usePermissions } from './PermissionGate';

type FolderViewMode = string; // 'todas' | 'archivados' | 'papelera' | folder name

export function DocumentsAndArchiveModule({
  uid,
  actorName,
  actorRoleLabel,
  accessTier: _accessTier,
  commissions,
  documents,
  documentShares = [],
  actas = [],
  sessions = [],
  votes = [],
  commitments = [],
  workPlans = [],
  ideas = [],
  issuedLetters = [],
  publicCouncilors = [],
  roleTerms = [],
  filterPrefill = null,
  onClearFilterPrefill,
  onOpenLetterForDoc,
}: {
  uid: string;
  actorName: string;
  actorRoleLabel: RoleLabel;
  accessTier: AccessTier;
  commissions: Commission[];
  documents: PortalDocument[];
  documentShares?: DocumentShareLink[];
  actas?: PortalActa[];
  sessions?: CouncilSession[];
  votes?: CouncilVote[];
  commitments?: Commitment[];
  workPlans?: WorkPlanItem[];
  ideas?: IdeaItem[];
  issuedLetters?: IssuedLetter[];
  publicCouncilors?: PublicCouncilor[];
  roleTerms?: RoleTerm[];
  filterPrefill?: DocumentsFilterPrefill | null;
  onClearFilterPrefill?: () => void;
  onOpenLetterForDoc?: (prefill: LetterComposerPrefill) => void;
}) {
  const { showToast } = useToast();
  const { can, isCoordinatorOf } = usePermissions();
  const canApproveOrPublish = can('documentos.aprobar');
  const canEditAny = can('documentos.editar');
  const canDelete = can('documentos.eliminar');
  const canUpload = can('documentos.subir');

  const [folderView, setFolderView] = useState<FolderViewMode>('todas');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('todas');
  const [commissionFilter, setCommissionFilter] = useState('todas');
  const [tagFilter, setTagFilter] = useState('todos');
  const [linkedFilterType, setLinkedFilterType] = useState<DocumentLinkedEntityType>('');
  const [linkedFilterId, setLinkedFilterId] = useState('');
  const [viewLayout, setViewLayout] = useState<'table' | 'grid'>('table');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [uploadDefaults, setUploadDefaults] = useState<{
    folder: string;
    linkedType: DocumentLinkedEntityType;
    linkedId: string;
  }>({ folder: 'Actas', linkedType: '', linkedId: '' });

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [zipProgress, setZipProgress] = useState<number | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [downloadingActaId, setDownloadingActaId] = useState<string | null>(null);

  const [preview, setPreview] = useState<PreviewMediaPayload | null>(null);
  const [editingDoc, setEditingDoc] = useState<PortalDocument | null>(null);
  const [editForm, setEditForm] = useState<{
    title: string;
    description: string;
    folder: string;
    category: string;
    version: string;
    commissionId: string;
    accessScope: DocumentAccessScope;
    tagsText: string;
  }>({
    title: '',
    description: '',
    folder: 'General',
    category: 'Acta',
    version: 'v1.0',
    commissionId: '',
    accessScope: 'todos_consejeros',
    tagsText: '',
  });
  const [savingEdit, setSavingEdit] = useState(false);

  const [versioningDoc, setVersioningDoc] = useState<PortalDocument | null>(null);
  const [shareModalDoc, setShareModalDoc] = useState<PortalDocument | null>(null);
  const [shareInitialTab, setShareInitialTab] = useState<'share' | 'logs'>('share');
  const [deleteTarget, setDeleteTarget] = useState<{
    doc: PortalDocument;
    permanent: boolean;
  } | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!filterPrefill) return;
    if (filterPrefill.folder) setFolderView(filterPrefill.folder);
    if (filterPrefill.search) setSearch(filterPrefill.search);
    if (filterPrefill.linkedEntityType) {
      setLinkedFilterType(filterPrefill.linkedEntityType);
      setLinkedFilterId(filterPrefill.linkedEntityId || '');
    }
    if (filterPrefill.openUpload && canUpload) {
      setUploadDefaults({
        folder: filterPrefill.folder || 'General',
        linkedType: filterPrefill.linkedEntityType || '',
        linkedId: filterPrefill.linkedEntityId || '',
      });
      setUploadModalOpen(true);
    }
    setPage(1);
    onClearFilterPrefill?.();
  }, [filterPrefill, canUpload, onClearFilterPrefill]);

  const folders = useMemo(() => {
    const list = [...BASE_DOCUMENT_FOLDERS];
    documents.forEach((d) => {
      if (d.status !== 'papelera' && d.folder && !list.includes(d.folder)) {
        list.push(d.folder);
      }
    });
    return list;
  }, [documents]);

  const allTags = useMemo(() => {
    const map = new Map<string, string>();
    documents.forEach((d) => {
      (d.tags || []).forEach((t) => {
        const clean = t.trim();
        if (clean && !map.has(clean.toLowerCase())) map.set(clean.toLowerCase(), clean);
      });
    });
    return Array.from(map.values()).slice(0, 30);
  }, [documents]);

  const activeDocsCount = useMemo(
    () => documents.filter((d) => !d.status || d.status === 'activo').length,
    [documents]
  );
  const archivedDocsCount = useMemo(
    () => documents.filter((d) => d.status === 'archivado').length,
    [documents]
  );
  const trashDocsCount = useMemo(
    () => documents.filter((d) => d.status === 'papelera').length,
    [documents]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return documents
      .filter((d) => {
        const status = d.status || 'activo';
        if (folderView === 'papelera') return status === 'papelera';
        if (folderView === 'archivados') return status === 'archivado';
        if (status !== 'activo') return false;
        if (folderView === 'todas') return true;
        return (d.folder || 'General') === folderView;
      })
      .filter((d) => categoryFilter === 'todas' || d.category === categoryFilter)
      .filter((d) => commissionFilter === 'todas' || (d.commissionId || '') === commissionFilter)
      .filter(
        (d) =>
          tagFilter === 'todos' ||
          (d.tags || []).some((t) => t.toLowerCase() === tagFilter.toLowerCase())
      )
      .filter(
        (d) =>
          !linkedFilterType ||
          (d.linkedEntityType === linkedFilterType &&
            (!linkedFilterId || d.linkedEntityId === linkedFilterId))
      )
      .filter((d) => {
        if (!q) return true;
        const hay = `${d.title} ${d.description || ''} ${d.category} ${d.fileName} ${(
          d.tags || []
        ).join(' ')} ${d.searchText || ''}`.toLowerCase();
        return hay.includes(q);
      });
  }, [
    documents,
    folderView,
    categoryFilter,
    commissionFilter,
    tagFilter,
    linkedFilterType,
    linkedFilterId,
    search,
  ]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedDocs = useMemo(
    () => filtered.slice((safePage - 1) * pageSize, safePage * pageSize),
    [filtered, safePage, pageSize]
  );

  const syncedOfficialActas = useMemo(() => {
    const q = search.trim().toLowerCase();
    return actas
      .filter((a) => a.status === 'firmada' || a.status === 'archivada')
      .filter(
        (a) => commissionFilter === 'todas' || (a.commissionId || '') === commissionFilter
      )
      .filter(
        (a) =>
          !q ||
          a.consecutive.toLowerCase().includes(q) ||
          a.title.toLowerCase().includes(q) ||
          (a.verificationHash || '').toLowerCase().includes(q)
      );
  }, [actas, search, commissionFilter]);

  const showSyncedActasShelf =
    (folderView === 'todas' || folderView === 'Actas') &&
    (categoryFilter === 'todas' || categoryFilter === 'Acta') &&
    !linkedFilterType &&
    syncedOfficialActas.length > 0;

  const inventoryExportOptions = useMemo<UnifiedExportOptions>(() => {
    const columns: UnifiedExportColumn[] = [
      { key: 'titulo', header: 'Título del Documento', type: 'text', minWidth: 24, maxWidth: 42, wrap: true },
      { key: 'carpeta', header: 'Carpeta', type: 'text', minWidth: 14, maxWidth: 20 },
      { key: 'categoria', header: 'Categoría', type: 'text', minWidth: 13, maxWidth: 18 },
      { key: 'version', header: 'Versión', type: 'text', minWidth: 10, maxWidth: 14, align: 'center' },
      { key: 'alcance', header: 'Alcance Acceso', type: 'text', minWidth: 16, maxWidth: 24 },
      { key: 'aprobado', header: 'Aprobado', type: 'text', minWidth: 12, maxWidth: 16, align: 'center' },
      { key: 'comision', header: 'Comisión', type: 'text', minWidth: 18, maxWidth: 28 },
      { key: 'archivo', header: 'Archivo', type: 'text', minWidth: 20, maxWidth: 32 },
      { key: 'tamanoKb', header: 'Tamaño (KB)', type: 'number', minWidth: 12, maxWidth: 15 },
      { key: 'vistas', header: 'Vistas', type: 'integer', minWidth: 9, maxWidth: 12 },
      { key: 'fecha', header: 'Fecha Registro', type: 'date', minWidth: 14, maxWidth: 18 },
    ];
    const rows = filtered.map((d) => ({
      titulo: d.title,
      carpeta: d.folder || 'General',
      categoria: d.category,
      version: d.version,
      alcance:
        ACCESS_SCOPE_META[(d.accessScope as DocumentAccessScope) || 'todos_consejeros']?.label ||
        d.visibility,
      aprobado: d.approvedByPresidente ? 'Sí' : 'Pendiente',
      comision: commissions.find((c) => c.id === d.commissionId)?.name || 'General / Todas',
      archivo: d.fileName,
      tamanoKb: d.fileSize ? Math.round((d.fileSize / 1024) * 10) / 10 : 0,
      vistas: d.viewCount || 0,
      fecha: d.createdAt ? String(d.createdAt) : '',
    }));
    const publicCount = filtered.filter((d) => d.visibility === 'publico').length;
    const approvedCount = filtered.filter((d) => d.approvedByPresidente).length;
    return {
      fileType: 'Inventario-Documental',
      fileDetail: folderView !== 'todas' ? folderView : undefined,
      reportTitle: 'Inventario del Archivo Documental CMJ',
      subtitle: `Vista: ${folderView} · ${filtered.length} documentos`,
      moduleName: 'Documentos y Archivo',
      generatedBy: `${actorName} (${actorRoleLabel})`,
      filtersSummary: `Carpeta: ${folderView} · Categoría: ${categoryFilter}`,
      kpis: [
        { label: 'Total documentos', value: filtered.length },
        { label: 'Públicos', value: publicCount },
        { label: 'Aprobados Presidencia', value: approvedCount },
      ],
      columns,
      rows,
      signatures: {
        scope: commissionFilter !== 'todas' ? 'commission' : 'cmj',
        commissionId: commissionFilter !== 'todas' ? commissionFilter : undefined,
        roleTerms,
        publicCouncilors,
        commissions,
      },
    };
  }, [
    filtered,
    folderView,
    categoryFilter,
    commissionFilter,
    commissions,
    actorName,
    actorRoleLabel,
    roleTerms,
    publicCouncilors,
  ]);

  const toggleSelectDoc = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const toggleSelectPage = () => {
    const pageIds = pagedDocs.map((d) => d.id);
    const allSelected = pageIds.length > 0 && pageIds.every((id) => selectedIds.includes(id));
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !pageIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...pageIds])));
    }
  };

  const selectedDocs = useMemo(
    () => documents.filter((d) => selectedIds.includes(d.id)),
    [documents, selectedIds]
  );

  const handleOpenPreview = (d: PortalDocument) => {
    setPreview({
      title: d.title,
      subtitle: `${d.category} · ${d.version}`,
      url: d.fileUrl,
      fileName: d.fileName,
      mimeType: d.mimeType,
      mediaType: inferPreviewMediaType(d.mimeType, d.fileName),
    });
    apiRequest(`/api/documents/${encodeURIComponent(d.id)}/access-log`, {
      method: 'POST',
      body: { action: 'vista' },
      skipRefresh: true,
    }).catch(() => undefined);
  };

  const handleTrackDownload = (d: PortalDocument) => {
    apiRequest(`/api/documents/${encodeURIComponent(d.id)}/access-log`, {
      method: 'POST',
      body: { action: 'descarga' },
      skipRefresh: true,
    }).catch(() => undefined);
  };

  const handleBatchZip = async () => {
    if (selectedDocs.length === 0) return;
    setZipProgress(5);
    try {
      const res = await downloadDocumentsBatchZip(
        selectedDocs,
        `CMJ-Flandes-Documentos-${new Date().toISOString().slice(0, 10)}.zip`,
        (pct) => setZipProgress(pct)
      );
      showToast(
        res.failed > 0
          ? `ZIP descargado con ${res.included} archivo(s) (${res.failed} no disponibles)`
          : `Paquete ZIP descargado con ${res.included} archivo(s)`,
        'success'
      );
      setSelectedIds([]);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'No fue posible comprimir los archivos.',
        'error'
      );
    } finally {
      setZipProgress(null);
    }
  };

  const handleBatchStatus = async (nextStatus: 'activo' | 'archivado' | 'papelera') => {
    if (selectedDocs.length === 0) return;
    setBulkBusy(true);
    try {
      for (const doc of selectedDocs) {
        await apiRequest(`/api/documents/${encodeURIComponent(doc.id)}`, {
          method: 'PATCH',
          body: { status: nextStatus },
          skipRefresh: true,
        });
      }
      setSelectedIds([]);
      showToast(`${selectedDocs.length} documento(s) actualizados`, 'success');
      triggerPortalRefresh();
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'Error en acción masiva',
        'error'
      );
    } finally {
      setBulkBusy(false);
    }
  };

  const handleBatchMoveFolder = async (targetFolder: string) => {
    if (!targetFolder || selectedDocs.length === 0) return;
    setBulkBusy(true);
    try {
      for (const doc of selectedDocs) {
        await apiRequest(`/api/documents/${encodeURIComponent(doc.id)}`, {
          method: 'PATCH',
          body: { folder: targetFolder },
          skipRefresh: true,
        });
      }
      setSelectedIds([]);
      showToast(`${selectedDocs.length} documento(s) movidos a ${targetFolder}`, 'success');
      triggerPortalRefresh();
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'No se pudieron mover',
        'error'
      );
    } finally {
      setBulkBusy(false);
    }
  };

  const openEditModal = (d: PortalDocument) => {
    setEditingDoc(d);
    setEditForm({
      title: d.title,
      description: d.description || '',
      folder: d.folder || 'General',
      category: d.category,
      version: d.version,
      commissionId: d.commissionId || '',
      accessScope:
        (d.accessScope as DocumentAccessScope) ||
        (d.visibility === 'publico' ? 'publico' : 'todos_consejeros'),
      tagsText: (d.tags || []).join(', '),
    });
  };

  const handleSaveDocEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingDoc || !editForm.title.trim()) return;
    setSavingEdit(true);
    try {
      const tags = editForm.tagsText
        .split(',')
        .map((t) => t.trim().replace(/^#/, ''))
        .filter(Boolean);
      await apiRequest(`/api/documents/${encodeURIComponent(editingDoc.id)}`, {
        method: 'PATCH',
        body: {
          title: editForm.title.trim(),
          description: editForm.description.trim(),
          folder: editForm.folder.trim() || 'General',
          category: editForm.category,
          version: editForm.version.trim() || 'v1.0',
          commissionId: editForm.commissionId,
          visibility: editForm.accessScope === 'publico' ? 'publico' : 'privado',
          accessScope: editForm.accessScope,
          tags,
        },
      });
      setEditingDoc(null);
      showToast('Metadatos actualizados', 'success');
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'No se pudo actualizar el documento',
        'error'
      );
    } finally {
      setSavingEdit(false);
    }
  };

  const handleToggleApprove = async (d: PortalDocument) => {
    try {
      await apiRequest(`/api/documents/${encodeURIComponent(d.id)}`, {
        method: 'PATCH',
        body: { approvedByPresidente: !d.approvedByPresidente },
      });
      showToast(
        !d.approvedByPresidente ? 'Documento aprobado' : 'Aprobación retirada',
        'success'
      );
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'Sin permisos para aprobar documento',
        'error'
      );
    }
  };

  const handleToggleVisibility = async (d: PortalDocument) => {
    const next = d.visibility === 'publico' ? 'privado' : 'publico';
    try {
      await apiRequest(`/api/documents/${encodeURIComponent(d.id)}`, {
        method: 'PATCH',
        body: {
          visibility: next,
          accessScope: next === 'publico' ? 'publico' : 'todos_consejeros',
        },
      });
      showToast(`Visibilidad cambiada a ${next}`, 'info');
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'No se pudo cambiar la visibilidad',
        'error'
      );
    }
  };

  const handleRestoreFromTrashOrArchive = async (d: PortalDocument) => {
    try {
      await apiRequest(`/api/documents/${encodeURIComponent(d.id)}`, {
        method: 'PATCH',
        body: { status: 'activo' },
      });
      showToast('Documento restaurado al archivo activo', 'success');
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'No se pudo restaurar',
        'error'
      );
    }
  };

  const handleConfirmDeleteDoc = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      if (deleteTarget.permanent) {
        await deleteStorageFile(deleteTarget.doc.storagePath, deleteTarget.doc.fileUrl);
        await apiRequest(`/api/documents/${encodeURIComponent(deleteTarget.doc.id)}?permanent=1`, {
          method: 'DELETE',
        });
        await recordAudit({
          uid,
          actorName,
          actorRoleLabel,
          action: 'Eliminó documento definitivamente',
          module: 'Documentos',
          targetTitle: deleteTarget.doc.title,
        });
        showToast('Documento eliminado definitivamente', 'info');
      } else {
        await apiRequest(`/api/documents/${encodeURIComponent(deleteTarget.doc.id)}`, {
          method: 'DELETE',
        });
        showToast('Documento movido a la papelera', 'info');
      }
      setDeleteTarget(null);
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'No se pudo eliminar el documento',
        'error'
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-5">
      {/* Encabezado principal */}
      <div className="cmj-card p-5 sm:p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="h-10 w-10 rounded-2xl bg-gradient-to-br from-emerald-500/15 to-teal-500/10 border border-emerald-500/20 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <Folder className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              Archivo Documental Institucional
            </h2>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              Repositorio unificado con carpetas, versiones restaurables, enlaces temporales, descarga en ZIP y trazabilidad de accesos.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {canUpload ? (
            <button
              type="button"
              onClick={() => {
                setUploadDefaults({
                  folder:
                    folderView !== 'todas' && folderView !== 'archivados' && folderView !== 'papelera'
                      ? folderView
                      : 'Actas',
                  linkedType: linkedFilterType,
                  linkedId: linkedFilterId,
                });
                setUploadModalOpen(true);
              }}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
            >
              <FilePlus2 className="h-4 w-4" /> Subir documento(s)
            </button>
          ) : (
            <PermissionDeniedBanner permission="documentos.subir" compact />
          )}

          <ExportMenu
            permission="documentos.exportar"
            formats={['xlsx', 'pdf', 'csv', 'docx', 'print']}
            options={inventoryExportOptions}
            label="Exportar inventario"
          />
        </div>
      </div>

      {/* Layout Sidebar de Carpetas + Contenido */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Sidebar de Carpetas */}
        <aside className="lg:col-span-3 cmj-card p-3.5 space-y-3">
          <p className="px-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
            Explorador de carpetas
          </p>
          <div className="space-y-1">
            <button
              type="button"
              onClick={() => {
                setFolderView('todas');
                setPage(1);
                setSelectedIds([]);
              }}
              className={`w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-semibold cursor-pointer ${
                folderView === 'todas'
                  ? 'bg-emerald-700 text-white'
                  : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <span className="inline-flex items-center gap-2 truncate">
                <Folder className="h-3.5 w-3.5 shrink-0" /> Todos activos
              </span>
              <span className="font-mono-num text-[11px] opacity-80">{activeDocsCount}</span>
            </button>

            {folders.map((f) => {
              const count = documents.filter(
                (d) => (!d.status || d.status === 'activo') && (d.folder || 'General') === f
              ).length;
              return (
                <button
                  key={f}
                  type="button"
                  onClick={() => {
                    setFolderView(f);
                    setPage(1);
                    setSelectedIds([]);
                  }}
                  className={`w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-semibold cursor-pointer ${
                    folderView === f
                      ? 'bg-emerald-700 text-white'
                      : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <span className="inline-flex items-center gap-2 truncate">
                    <Folder className="h-3.5 w-3.5 shrink-0" /> {f}
                  </span>
                  <span className="font-mono-num text-[11px] opacity-75">{count}</span>
                </button>
              );
            })}

            <div className="border-t border-slate-100 dark:border-slate-800 pt-2 mt-2 space-y-1">
              <button
                type="button"
                onClick={() => {
                  setFolderView('archivados');
                  setPage(1);
                  setSelectedIds([]);
                }}
                className={`w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-semibold cursor-pointer ${
                  folderView === 'archivados'
                    ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                <span className="inline-flex items-center gap-2">
                  <Archive className="h-3.5 w-3.5" /> Archivados
                </span>
                <span className="font-mono-num text-[11px]">{archivedDocsCount}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setFolderView('papelera');
                  setPage(1);
                  setSelectedIds([]);
                }}
                className={`w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-semibold cursor-pointer ${
                  folderView === 'papelera'
                    ? 'bg-rose-600 text-white'
                    : 'text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30'
                }`}
              >
                <span className="inline-flex items-center gap-2">
                  <Trash2 className="h-3.5 w-3.5" /> Papelera
                </span>
                <span className="font-mono-num text-[11px]">{trashDocsCount}</span>
              </button>
            </div>
          </div>

          {allTags.length > 0 && (
            <div className="border-t border-slate-100 dark:border-slate-800 pt-3 space-y-2">
              <p className="px-2 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Etiquetas rápidas
              </p>
              <div className="flex flex-wrap gap-1 px-1">
                <button
                  type="button"
                  onClick={() => {
                    setTagFilter('todos');
                    setPage(1);
                  }}
                  className={`rounded-lg px-2 py-0.5 text-[11px] font-medium cursor-pointer border ${
                    tagFilter === 'todos'
                      ? 'border-emerald-600 text-emerald-700 dark:text-emerald-400 bg-emerald-50/70 dark:bg-emerald-950/30'
                      : 'border-slate-200 dark:border-slate-700 text-slate-500'
                  }`}
                >
                  Todas
                </button>
                {allTags.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => {
                      setTagFilter(tagFilter === t ? 'todos' : t);
                      setPage(1);
                    }}
                    className={`rounded-lg px-2 py-0.5 text-[11px] font-medium cursor-pointer border ${
                      tagFilter === t
                        ? 'border-emerald-600 text-emerald-700 dark:text-emerald-400 bg-emerald-50/70 dark:bg-emerald-950/30'
                        : 'border-slate-200 dark:border-slate-700 text-slate-500'
                    }`}
                  >
                    #{t}
                  </button>
                ))}
              </div>
            </div>
          )}
        </aside>

        {/* Área principal de archivos */}
        <div className="lg:col-span-9 cmj-card p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                {folderView === 'todas'
                  ? 'Todos los documentos activos'
                  : folderView === 'archivados'
                  ? 'Documentos archivados'
                  : folderView === 'papelera'
                  ? 'Papelera de reciclaje'
                  : `Carpeta: ${folderView}`}
              </h3>
              <span className="font-mono-num text-xs text-slate-500">({filtered.length})</span>
              {linkedFilterType && (
                <button
                  type="button"
                  onClick={() => {
                    setLinkedFilterType('');
                    setLinkedFilterId('');
                  }}
                  className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 border border-emerald-300 dark:border-emerald-800 rounded-lg px-2 py-0.5 cursor-pointer"
                >
                  Filtro módulo: {LINKED_ENTITY_LABELS[linkedFilterType]} ×
                </button>
              )}
            </div>

            <div className="inline-flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 gap-1 self-start sm:self-auto">
              <button
                type="button"
                onClick={() => setViewLayout('table')}
                aria-label="Vista en tabla"
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                  viewLayout === 'table'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white'
                    : 'text-slate-500'
                }`}
              >
                <List className="h-3.5 w-3.5" /> Lista
              </button>
              <button
                type="button"
                onClick={() => setViewLayout('grid')}
                aria-label="Vista en cuadrícula"
                className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold cursor-pointer ${
                  viewLayout === 'grid'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white'
                    : 'text-slate-500'
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" /> Tarjetas
              </button>
            </div>
          </div>

          <DataToolbar
            search={search}
            onSearchChange={(val) => {
              setSearch(val);
              setPage(1);
            }}
            searchPlaceholder="Buscar por título, descripción, etiqueta o archivo..."
          >
            <select
              aria-label="Filtrar por categoría"
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value);
                setPage(1);
              }}
              className="cmj-input text-xs sm:w-auto"
            >
              <option value="todas">Todas las categorías</option>
              {DOCUMENT_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select
              aria-label="Filtrar por comisión"
              value={commissionFilter}
              onChange={(e) => {
                setCommissionFilter(e.target.value);
                setPage(1);
              }}
              className="cmj-input text-xs sm:w-auto"
            >
              <option value="todas">Todas las comisiones</option>
              {commissions.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </DataToolbar>

          {/* Barra de acciones masivas cuando hay selección */}
          {selectedIds.length > 0 && (
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/60 dark:bg-emerald-950/20 p-3 flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs font-bold text-emerald-800 dark:text-emerald-300 font-mono-num">
                {selectedIds.length} seleccionado(s)
              </span>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={zipProgress !== null}
                  onClick={() => void handleBatchZip()}
                  className="min-h-[34px] inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1 text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
                >
                  <FileArchive className="h-3.5 w-3.5" />
                  {zipProgress !== null ? `Empaquetando ${zipProgress}%` : 'Descargar .zip'}
                </button>
                {canEditAny && folderView !== 'papelera' && (
                  <>
                    <select
                      aria-label="Mover seleccionados a carpeta"
                      defaultValue=""
                      disabled={bulkBusy}
                      onChange={(e) => {
                        if (e.target.value) {
                          void handleBatchMoveFolder(e.target.value);
                          e.target.value = '';
                        }
                      }}
                      className="min-h-[34px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs"
                    >
                      <option value="">Mover a carpeta...</option>
                      {folders.map((f) => (
                        <option key={f} value={f}>
                          {f}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={bulkBusy}
                      onClick={() =>
                        void handleBatchStatus(folderView === 'archivados' ? 'activo' : 'archivado')
                      }
                      className="min-h-[34px] rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-xs font-semibold cursor-pointer"
                    >
                      {folderView === 'archivados' ? 'Reactivar' : 'Archivar'}
                    </button>
                  </>
                )}
                {canDelete && folderView !== 'papelera' && (
                  <button
                    type="button"
                    disabled={bulkBusy}
                    onClick={() => void handleBatchStatus('papelera')}
                    className="min-h-[34px] rounded-lg border border-rose-200 dark:border-rose-900 text-rose-600 px-2.5 py-1 text-xs font-semibold cursor-pointer"
                  >
                    A papelera
                  </button>
                )}
                {canEditAny && folderView === 'papelera' && (
                  <button
                    type="button"
                    disabled={bulkBusy}
                    onClick={() => void handleBatchStatus('activo')}
                    className="min-h-[34px] rounded-lg bg-blue-600 text-white px-2.5 py-1 text-xs font-semibold cursor-pointer"
                  >
                    Restaurar
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedIds([])}
                  className="text-xs text-slate-500 px-2 py-1 cursor-pointer"
                >
                  Limpiar
                </button>
              </div>
            </div>
          )}

          {/* Estantería automática de Actas Oficiales Firmadas y Archivadas */}
          {showSyncedActasShelf && (
            <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20 p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                  <h4 className="text-xs font-extrabold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                    Actas Oficiales Firmadas y Archivadas ({syncedOfficialActas.length})
                  </h4>
                </div>
                <span className="text-[11px] text-slate-500 dark:text-slate-400">
                  Sincronizadas desde el módulo de Actas
                </span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                {syncedOfficialActas.slice(0, 6).map((a) => (
                  <div
                    key={a.id}
                    className="rounded-xl border border-emerald-200/80 dark:border-emerald-900/50 bg-white dark:bg-slate-900 p-3 flex flex-col gap-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono-num text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                        {a.consecutive}
                      </span>
                      <span className="text-[10px] font-bold uppercase text-emerald-800 dark:text-emerald-300 font-mono-num">
                        {a.status} · {a.signatures.length} firma(s)
                      </span>
                    </div>
                    <p className="text-xs font-bold text-slate-900 dark:text-white line-clamp-1">
                      {a.title}
                    </p>
                    <p className="font-mono-num text-[10px] text-slate-500 truncate">
                      {a.meetingDate}
                      {a.verificationHash ? ` · SHA-256: ${a.verificationHash}` : ''}
                    </p>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        disabled={downloadingActaId === a.id}
                        onClick={async () => {
                          setDownloadingActaId(a.id);
                          try {
                            await downloadActaDocx({
                              acta: a,
                              commissionName: commissions.find((c) => c.id === a.commissionId)?.name,
                              attendanceList: [],
                              votes: [],
                              publicCouncilors,
                              roleTerms,
                              commissions,
                            });
                            showToast('Acta Word (.docx) descargada', 'success');
                          } catch {
                            showToast('No se pudo generar el documento Word', 'error');
                          } finally {
                            setDownloadingActaId(null);
                          }
                        }}
                        className="min-h-[32px] inline-flex items-center gap-1 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 dark:text-emerald-300 cursor-pointer"
                      >
                        <FileDown className="h-3.5 w-3.5" /> Word
                      </button>
                      <button
                        type="button"
                        disabled={downloadingActaId === a.id}
                        onClick={async () => {
                          setDownloadingActaId(a.id);
                          try {
                            await downloadActaPdf({
                              acta: a,
                              commissionName: commissions.find((c) => c.id === a.commissionId)?.name,
                              attendanceList: [],
                              votes: [],
                              publicCouncilors,
                              roleTerms,
                              commissions,
                            });
                            showToast('Acta PDF descargada', 'success');
                          } catch {
                            showToast('No se pudo generar el PDF', 'error');
                          } finally {
                            setDownloadingActaId(null);
                          }
                        }}
                        className="min-h-[32px] inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        <FileDown className="h-3.5 w-3.5" /> PDF
                      </button>
                      {a.scannedPdfUrl && (
                        <a
                          href={a.scannedPdfUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[32px] inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200"
                        >
                          <ExternalLink className="h-3.5 w-3.5" /> Escaneado
                        </a>
                      )}
                      {onOpenLetterForDoc && (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenLetterForDoc({
                              templateCategory: 'Oficio',
                              subject: `Remisión oficial ${a.consecutive} — ${a.title}`,
                              commissionId: a.commissionId || undefined,
                              linkedEntityType: 'acta',
                              linkedEntityId: a.id,
                              variables: {
                                asunto: `Remisión oficial ${a.consecutive} — ${a.title}`,
                                contenido: `Nos permitimos remitir el Acta Oficial ${a.consecutive} ("${a.title}"), celebrada el ${a.meetingDate}, debidamente aprobada y firmada por el Consejo Municipal de Juventudes de Flandes.`,
                              },
                            })
                          }
                          className="min-h-[32px] inline-flex items-center gap-1 rounded-lg border border-blue-200 dark:border-blue-900 px-2.5 py-1 text-[11px] font-semibold text-blue-700 dark:text-cyan-300 cursor-pointer"
                        >
                          <MailCheck className="h-3.5 w-3.5" /> Remitir oficio
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Lista / Cuadrícula de documentos */}
          {pagedDocs.length === 0 ? (
            <p className="py-10 text-center text-xs text-slate-500">
              No hay documentos en esta vista o filtro.
            </p>
          ) : viewLayout === 'grid' ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {pagedDocs.map((d) => {
                const isSelected = selectedIds.includes(d.id);
                const canEditMeta = canEditAny || d.uploadedByUid === uid;
                return (
                  <div
                    key={d.id}
                    className={`rounded-2xl border p-4 space-y-3 transition-colors ${
                      isSelected
                        ? 'border-emerald-600 bg-emerald-50/40 dark:bg-emerald-950/20'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <label className="flex items-start gap-2.5 min-w-0 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelectDoc(d.id)}
                          className="mt-1 rounded border-slate-300 text-emerald-700"
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-slate-900 dark:text-white line-clamp-1">
                            {d.title}
                          </p>
                          <p className="text-[11px] text-slate-500 font-mono-num">
                            {d.folder || 'General'} · {d.category} · {d.version} ·{' '}
                            {d.fileSize ? formatBytes(d.fileSize) : '—'}
                          </p>
                        </div>
                      </label>
                      <span className="font-mono-num text-[11px] text-slate-400 shrink-0">
                        {formatDocDate(d.createdAt)}
                      </span>
                    </div>

                    {d.description && (
                      <p className="text-xs text-slate-600 dark:text-slate-400 line-clamp-2">
                        {d.description}
                      </p>
                    )}

                    {(d.tags?.length || 0) > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {d.tags!.slice(0, 4).map((t) => (
                          <span
                            key={t}
                            className="rounded-md border border-slate-200 dark:border-slate-700 px-1.5 py-0.5 text-[10px] text-slate-500"
                          >
                            #{t}
                          </span>
                        ))}
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-slate-100 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => handleOpenPreview(d)}
                        className="min-h-[32px] inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-[11px] font-semibold cursor-pointer"
                      >
                        <Eye className="h-3 w-3" /> Ver
                      </button>
                      <a
                        href={d.fileUrl}
                        download={d.fileName || true}
                        onClick={() => handleTrackDownload(d)}
                        className="min-h-[32px] inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-[11px] font-semibold"
                      >
                        <Download className="h-3 w-3" /> Descargar
                      </a>
                      <button
                        type="button"
                        onClick={() => setVersioningDoc(d)}
                        className="min-h-[32px] inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-1 text-[11px] font-semibold cursor-pointer"
                      >
                        <History className="h-3 w-3" /> {(d.versionHistory?.length || 0) + 1} v
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setShareInitialTab('share');
                          setShareModalDoc(d);
                        }}
                        className="min-h-[32px] inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-1 text-[11px] font-semibold cursor-pointer"
                      >
                        <Share2 className="h-3 w-3" /> Compartir
                      </button>
                      {d.status !== 'papelera' && (
                        <button
                          type="button"
                          onClick={() => void handleToggleVisibility(d)}
                          title="Cambiar visibilidad pública/privada"
                          className={`min-h-[32px] rounded-lg px-2 py-1 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                            d.visibility === 'publico'
                              ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                              : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                          }`}
                        >
                          {d.visibility === 'publico' ? (
                            <Globe className="h-3 w-3" />
                          ) : (
                            <Lock className="h-3 w-3" />
                          )}
                          {d.visibility}
                        </button>
                      )}
                      {canEditMeta && (
                        <button
                          type="button"
                          onClick={() => openEditModal(d)}
                          className="min-h-[32px] rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          title="Editar metadatos"
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {onOpenLetterForDoc && d.status !== 'papelera' && (
                        <button
                          type="button"
                          onClick={() =>
                            onOpenLetterForDoc({
                              templateCategory: 'Oficio',
                              subject: `Remisión documento: ${d.title}`,
                              commissionId: d.commissionId || undefined,
                              variables: {
                                asunto: `Remisión documento: ${d.title}`,
                                contenido: `Nos permitimos remitir el documento "${d.title}" (${d.category}, ${d.version}) para su conocimiento y trámite institucional.`,
                              },
                            })
                          }
                          title="Emitir oficio remisorio"
                          className="min-h-[32px] inline-flex items-center gap-1 rounded-lg border border-blue-200 dark:border-blue-900 px-2 py-1 text-[11px] font-semibold text-blue-700 dark:text-cyan-300 cursor-pointer"
                        >
                          <MailCheck className="h-3 w-3" /> Oficio
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              <div className="pb-2 flex items-center justify-between text-[11px] text-slate-500">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={
                      pagedDocs.length > 0 &&
                      pagedDocs.every((d) => selectedIds.includes(d.id))
                    }
                    onChange={toggleSelectPage}
                    className="rounded border-slate-300 text-emerald-700"
                  />
                  <span>Seleccionar página para paquete .zip o acción masiva</span>
                </label>
              </div>
              {pagedDocs.map((d) => {
                const isSelected = selectedIds.includes(d.id);
                const prevCount = d.versionHistory?.length || 0;
                const canEditDocMeta = canEditAny || d.uploadedByUid === uid;
                const canUploadNewVersion =
                  canEditAny || d.uploadedByUid === uid || isCoordinatorOf(d.commissionId);
                const isTrashed = d.status === 'papelera';
                const isArchived = d.status === 'archivado';

                return (
                  <div
                    key={d.id}
                    className="py-3.5 flex flex-col xl:flex-row xl:items-center justify-between gap-3"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelectDoc(d.id)}
                        aria-label={`Seleccionar ${d.title}`}
                        className="mt-2.5 rounded border-slate-300 text-emerald-700 shrink-0"
                      />
                      <div className="h-10 w-10 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-cyan-400 flex items-center justify-center shrink-0">
                        <FileText className="h-5 w-5" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                          {d.title}
                        </p>
                        <p className="text-[11px] text-slate-500 truncate">
                          {d.folder || 'General'} · {d.category} ·{' '}
                          <strong className="font-mono-num text-blue-600 dark:text-cyan-400">
                            {d.version}
                          </strong>{' '}
                          · {d.fileName}
                          {d.fileSize ? ` (${formatBytes(d.fileSize)})` : ''} ·{' '}
                          <span className="font-mono-num">
                            {d.viewCount || 0} vistas
                          </span>
                        </p>
                        {(d.description || (d.tags && d.tags.length > 0)) && (
                          <p className="text-[11px] text-slate-400 truncate mt-0.5">
                            {(d.tags || []).map((t) => `#${t}`).join(' ')}
                            {d.tags?.length && d.description ? ' · ' : ''}
                            {d.description}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0 pt-1 xl:pt-0">
                      <button
                        type="button"
                        onClick={() => handleOpenPreview(d)}
                        className="min-h-[34px] inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs font-semibold cursor-pointer"
                      >
                        <Eye className="h-3.5 w-3.5" /> Ver
                      </button>
                      <a
                        href={d.fileUrl}
                        download={d.fileName || true}
                        onClick={() => handleTrackDownload(d)}
                        aria-label={`Descargar ${d.title}`}
                        className="min-h-[34px] inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-xs font-semibold"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </a>
                      {!isTrashed && (
                        <>
                          <button
                            type="button"
                            onClick={() => setVersioningDoc(d)}
                            title="Versiones y actualización"
                            className="min-h-[34px] inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                          >
                            <History className="h-3 w-3" />{' '}
                            <span className="font-mono-num">{prevCount + 1} v</span>
                            {canUploadNewVersion ? ' +' : ''}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setShareInitialTab('share');
                              setShareModalDoc(d);
                            }}
                            title="Compartir enlace temporal o ver trazabilidad"
                            className="min-h-[34px] inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                          >
                            <Share2 className="h-3 w-3" />
                          </button>
                          {onOpenLetterForDoc && (
                            <button
                              type="button"
                              onClick={() =>
                                onOpenLetterForDoc({
                                  templateCategory: 'Oficio',
                                  subject: `Remisión documento: ${d.title}`,
                                  commissionId: d.commissionId || undefined,
                                  variables: {
                                    asunto: `Remisión documento: ${d.title}`,
                                    contenido: `Nos permitimos remitir el documento "${d.title}" (${d.category}, ${d.version}) para su conocimiento y fines pertinentes.`,
                                  },
                                })
                              }
                              title="Emitir oficio remisorio"
                              className="min-h-[34px] inline-flex items-center gap-1 rounded-lg border border-blue-200 dark:border-blue-900 px-2 py-1 text-[11px] font-semibold text-blue-700 dark:text-cyan-300 cursor-pointer"
                            >
                              <MailCheck className="h-3 w-3" />
                            </button>
                          )}
                          {canEditDocMeta && (
                            <button
                              type="button"
                              onClick={() => openEditModal(d)}
                              title="Editar metadatos"
                              className="min-h-[34px] rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => void handleToggleVisibility(d)}
                            title="Cambiar visibilidad pública o privada"
                            className={`min-h-[34px] rounded-lg px-2 py-1 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                              d.visibility === 'publico'
                                ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300'
                                : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                          >
                            {d.visibility === 'publico' ? (
                              <Globe className="h-3 w-3" />
                            ) : (
                              <Lock className="h-3 w-3" />
                            )}
                            {d.visibility}
                          </button>
                          {canApproveOrPublish && (
                            <button
                              type="button"
                              onClick={() => void handleToggleApprove(d)}
                              className={`min-h-[34px] rounded-lg px-2 py-1 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer ${
                                d.approvedByPresidente
                                  ? 'bg-blue-600 text-white'
                                  : 'border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              <CheckCircle2 className="h-3 w-3" />
                              {d.approvedByPresidente ? 'Aprobado' : 'Aprobar'}
                            </button>
                          )}
                        </>
                      )}

                      {(isTrashed || isArchived) && (canEditDocMeta || canDelete) && (
                        <button
                          type="button"
                          onClick={() => void handleRestoreFromTrashOrArchive(d)}
                          className="min-h-[34px] inline-flex items-center gap-1 rounded-lg bg-emerald-700 text-white px-2.5 py-1 text-[11px] font-semibold cursor-pointer"
                        >
                          <RotateCcw className="h-3 w-3" /> Restaurar
                        </button>
                      )}

                      {(canDelete || (!isTrashed && d.uploadedByUid === uid)) && (
                        <button
                          type="button"
                          onClick={() =>
                            setDeleteTarget({ doc: d, permanent: isTrashed })
                          }
                          title={isTrashed ? 'Eliminar definitivamente' : 'Mover a papelera'}
                          className="min-h-[34px] rounded-lg p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <PaginationBar
            totalItems={filtered.length}
            page={safePage}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={setPageSize}
          />
        </div>
      </div>

      {/* Modal Subida */}
      <DocumentUploadModal
        open={uploadModalOpen}
        uid={uid}
        actorName={actorName}
        actorRoleLabel={actorRoleLabel}
        canApproveOrPublish={canApproveOrPublish}
        folders={folders}
        commissions={commissions}
        sessions={sessions}
        actas={actas}
        votes={votes}
        commitments={commitments}
        workPlans={workPlans}
        ideas={ideas}
        issuedLetters={issuedLetters}
        defaultFolder={uploadDefaults.folder}
        defaultLinkedType={uploadDefaults.linkedType}
        defaultLinkedId={uploadDefaults.linkedId}
        onClose={() => setUploadModalOpen(false)}
      />

      {/* Modal Editar Metadatos */}
      <ResponsiveModal
        open={Boolean(editingDoc)}
        title="Editar Metadatos del Documento"
        subtitle={editingDoc?.fileName}
        maxWidthClass="sm:max-w-lg"
        onClose={() => setEditingDoc(null)}
      >
        {editingDoc && (
          <form onSubmit={handleSaveDocEdit} className="space-y-4 text-xs">
            <div>
              <label htmlFor="doc-edit-title" className="cmj-label">Título del documento *</label>
              <input
                id="doc-edit-title"
                type="text"
                required
                value={editForm.title}
                onChange={(e) => setEditForm((p) => ({ ...p, title: e.target.value }))}
                placeholder="Título"
                className="cmj-input"
              />
            </div>
            <div>
              <label htmlFor="doc-edit-desc" className="cmj-label">Descripción</label>
              <textarea
                id="doc-edit-desc"
                rows={2}
                value={editForm.description}
                onChange={(e) => setEditForm((p) => ({ ...p, description: e.target.value }))}
                placeholder="Descripción o resumen ejecutivo"
                className="cmj-textarea min-h-[92px] text-xs"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div>
                <label htmlFor="doc-edit-folder" className="cmj-label">Carpeta</label>
                <input
                  id="doc-edit-folder"
                  type="text"
                  value={editForm.folder}
                  onChange={(e) => setEditForm((p) => ({ ...p, folder: e.target.value }))}
                  placeholder="Carpeta"
                  className="cmj-input text-xs"
                />
              </div>
              <div>
                <label htmlFor="doc-edit-category" className="cmj-label">Categoría</label>
                <select
                  id="doc-edit-category"
                  value={editForm.category}
                  onChange={(e) => setEditForm((p) => ({ ...p, category: e.target.value }))}
                  className="cmj-input text-xs"
                >
                  {DOCUMENT_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="doc-edit-version" className="cmj-label">Versión</label>
                <input
                  id="doc-edit-version"
                  type="text"
                  value={editForm.version}
                  onChange={(e) => setEditForm((p) => ({ ...p, version: e.target.value }))}
                  placeholder="v1.0"
                  className="cmj-input text-xs font-mono-num"
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label htmlFor="doc-edit-scope" className="cmj-label">Alcance de acceso</label>
                <select
                  id="doc-edit-scope"
                  value={editForm.accessScope}
                  onChange={(e) =>
                    setEditForm((p) => ({
                      ...p,
                      accessScope: e.target.value as DocumentAccessScope,
                    }))
                  }
                  className="cmj-input text-xs"
                >
                  {(Object.keys(ACCESS_SCOPE_META) as DocumentAccessScope[]).map((sc) => (
                    <option key={sc} value={sc}>
                      {ACCESS_SCOPE_META[sc].label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="doc-edit-comm" className="cmj-label">Comisión responsable</label>
                <select
                  id="doc-edit-comm"
                  value={editForm.commissionId}
                  onChange={(e) => setEditForm((p) => ({ ...p, commissionId: e.target.value }))}
                  className="cmj-input text-xs"
                >
                  <option value="">General</option>
                  {commissions.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <div>
              <label htmlFor="doc-edit-tags" className="cmj-label">Etiquetas (separadas por coma)</label>
              <input
                id="doc-edit-tags"
                type="text"
                value={editForm.tagsText}
                onChange={(e) => setEditForm((p) => ({ ...p, tagsText: e.target.value }))}
                placeholder="Ej: presupuesto, ley1622"
                className="cmj-input text-xs"
              />
            </div>
            <div className="flex justify-end gap-2.5 pt-2">
              <button
                type="button"
                onClick={() => setEditingDoc(null)}
                className="cmj-btn-secondary"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="cmj-btn-primary"
              >
                <Check className="h-3.5 w-3.5" /> {savingEdit ? 'Guardando...' : 'Guardar cambios'}
              </button>
            </div>
          </form>
        )}
      </ResponsiveModal>

      <DocumentVersionsModal
        doc={versioningDoc}
        uid={uid}
        actorName={actorName}
        actorRoleLabel={actorRoleLabel}
        canEdit={Boolean(
          versioningDoc &&
            (canEditAny ||
              versioningDoc.uploadedByUid === uid ||
              isCoordinatorOf(versioningDoc.commissionId))
        )}
        onClose={() => setVersioningDoc(null)}
      />

      <DocumentShareAndLogsModal
        doc={shareModalDoc}
        shares={documentShares}
        initialTab={shareInitialTab}
        canShare={Boolean(
          shareModalDoc &&
            (canEditAny || canApproveOrPublish || shareModalDoc.uploadedByUid === uid)
        )}
        onClose={() => setShareModalDoc(null)}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title={
          deleteTarget?.permanent
            ? 'Eliminar definitivamente del servidor'
            : 'Mover documento a la papelera'
        }
        description={
          deleteTarget
            ? deleteTarget.permanent
              ? `¿Deseas eliminar permanentemente "${deleteTarget.doc.title}"? Esta acción no se puede deshacer.`
              : `El documento "${deleteTarget.doc.title}" pasará a la Papelera y podrás restaurarlo cuando lo necesites.`
            : ''
        }
        confirmLabel={deleteTarget?.permanent ? 'Eliminar definitivamente' : 'Mover a papelera'}
        loading={deleting}
        onConfirm={handleConfirmDeleteDoc}
        onCancel={() => setDeleteTarget(null)}
      />

      <MediaPreviewModal item={preview} onClose={() => setPreview(null)} />
    </div>
  );
}

export default DocumentsAndArchiveModule;
