import React, { useMemo, useState } from 'react';
import { FileSpreadsheet, Lightbulb, Plus } from 'lucide-react';
import { ApiRequestError, apiRequest } from '../../lib/apiClient';
import { exportStyledWorkbook } from '../../lib/excelExport';
import { buildCleanExportFileName } from '../../lib/exportSignatures';
import type {
  AccessTier,
  Commission,
  CouncilSession,
  IdeaItem,
  IdeaStatus,
  PublicCouncilor,
  RoleLabel,
  RoleTerm,
} from '../../types/cmj';
import { useToast } from '../ToastProvider';
import { EmptyState } from '../ui/AnimatedPrimitives';
import { ConfirmDialog, DataToolbar, PaginationBar } from '../ui/DataTableUI';
import { PermissionDeniedBanner, usePermissions } from './PermissionGate';
import { IdeaCard, IDEA_STATUS_META } from './ideas/IdeaCard';
import { IdeaConvertModal } from './ideas/IdeaConvertModal';
import { IdeaDetailModal } from './ideas/IdeaDetailModal';
import { IdeaFormModal } from './ideas/IdeaFormModal';
import { ShareToChatModal, type ShareToChatTarget } from './shared/ShareToChatModal';

export function IdeasBankModule({
  uid,
  actorName,
  actorRoleLabel,
  accessTier: _accessTier,
  commissions,
  ideas,
  sessions = [],
  publicCouncilors = [],
  roleTerms = [],
}: {
  uid: string;
  actorName: string;
  actorRoleLabel: RoleLabel;
  accessTier: AccessTier;
  commissions: Commission[];
  ideas: IdeaItem[];
  sessions?: CouncilSession[];
  publicCouncilors?: PublicCouncilor[];
  roleTerms?: RoleTerm[];
}) {
  const { showToast } = useToast();
  const { can } = usePermissions();
  const canCreateIdea = can('ideas.crear');
  const canVoteIdea = can('ideas.votar');
  const canModerateIdeas = can('ideas.moderar');
  const canShareChat = can('chat.usar');

  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | IdeaStatus>('all');
  const [commissionFilter, setCommissionFilter] = useState('all');
  const [sortBy, setSortBy] = useState<'recent' | 'votes'>('recent');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(6);
  const [exporting, setExporting] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [editingIdea, setEditingIdea] = useState<IdeaItem | null>(null);
  const [detailIdeaId, setDetailIdeaId] = useState<string | null>(null);
  const [convertIdea, setConvertIdea] = useState<IdeaItem | null>(null);
  const [shareTarget, setShareTarget] = useState<ShareToChatTarget | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<IdeaItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const detailIdea = useMemo(
    () => (detailIdeaId ? ideas.find((i) => i.id === detailIdeaId) || null : null),
    [ideas, detailIdeaId]
  );

  const stats = useMemo(() => {
    const nuevas = ideas.filter((i) => i.status === 'nueva' || i.status === 'en_revision').length;
    const aprobadasOEjecucion = ideas.filter(
      (i) => i.status === 'aprobada' || i.status === 'en_ejecucion' || i.status === 'completada'
    ).length;
    const publicas = ideas.filter((i) => i.publicVisible).length;
    return { total: ideas.length, nuevas, aprobadasOEjecucion, publicas };
  }, [ideas]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = ideas
      .filter((i) => statusFilter === 'all' || i.status === statusFilter)
      .filter((i) => commissionFilter === 'all' || (i.commissionId || '') === commissionFilter)
      .filter(
        (i) =>
          !q ||
          i.title.toLowerCase().includes(q) ||
          i.description.toLowerCase().includes(q) ||
          i.authorName.toLowerCase().includes(q) ||
          (i.category || '').toLowerCase().includes(q)
      );
    if (sortBy === 'votes') {
      return [...list].sort((a, b) => b.upvoterUids.length - a.upvoterUids.length);
    }
    return list;
  }, [ideas, search, statusFilter, commissionFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pagedIdeas = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const handleExportExcel = async () => {
    if (filtered.length === 0) {
      showToast('No hay ideas en el filtro actual para exportar', 'info');
      return;
    }
    setExporting(true);
    try {
      await exportStyledWorkbook({
        fileName: buildCleanExportFileName('Banco-Ideas', 'xlsx'),
        reportTitle: 'Banco Colaborativo de Ideas e Iniciativas Juveniles',
        moduleName: 'Banco de Ideas',
        generatedBy: actorName,
        signatures: {
          scope: commissionFilter !== 'all' ? 'commission' : 'cmj',
          commissionId: commissionFilter !== 'all' ? commissionFilter : undefined,
          roleTerms,
          publicCouncilors,
          commissions,
        },
        sheets: [
          {
            name: 'Iniciativas',
            title: 'Listado de Iniciativas Juveniles',
            kpis: [
              { label: 'Total ideas', value: filtered.length },
              {
                label: 'Aprobadas / en curso',
                value: filtered.filter((i) =>
                  ['aprobada', 'en_ejecucion', 'completada'].includes(i.status)
                ).length,
              },
            ],
            columns: [
              { key: 'titulo', header: 'Iniciativa', type: 'text', minWidth: 24, maxWidth: 40, wrap: true },
              { key: 'categoria', header: 'Categoría', type: 'text', minWidth: 16, maxWidth: 22 },
              { key: 'comision', header: 'Comisión', type: 'text', minWidth: 20, maxWidth: 32 },
              { key: 'estado', header: 'Estado', type: 'text', minWidth: 14, maxWidth: 18, align: 'center' },
              { key: 'apoyos', header: 'Apoyos', type: 'integer', minWidth: 10, maxWidth: 12 },
              { key: 'comentarios', header: 'Comentarios', type: 'integer', minWidth: 12, maxWidth: 14 },
              { key: 'autor', header: 'Autor(a)', type: 'text', minWidth: 18, maxWidth: 28 },
              { key: 'portal', header: 'Visible Portal', type: 'text', minWidth: 12, maxWidth: 14, align: 'center' },
              { key: 'descripcion', header: 'Descripción / Impacto', type: 'text', minWidth: 32, maxWidth: 50, wrap: true },
            ],
            rows: filtered.map((i) => ({
              titulo: i.title,
              categoria: i.category || 'Participación',
              comision: commissions.find((c) => c.id === i.commissionId)?.name || 'General',
              estado: IDEA_STATUS_META[i.status]?.label || i.status,
              apoyos: i.upvoterUids.length,
              comentarios: i.comments?.length || 0,
              autor: i.authorName,
              portal: i.publicVisible ? 'Sí' : 'No',
              descripcion: i.description,
            })),
          },
        ],
      });
      showToast('Banco de ideas exportado a Excel', 'success');
    } catch {
      showToast('No se pudo exportar el archivo Excel', 'error');
    } finally {
      setExporting(false);
    }
  };

  const handleToggleVote = async (idea: IdeaItem) => {
    try {
      await apiRequest(`/api/ideas/${encodeURIComponent(idea.id)}/upvote`, {
        method: 'POST',
      });
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'No se pudo registrar apoyo',
        'error'
      );
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/ideas/${encodeURIComponent(deleteTarget.id)}`, {
        method: 'DELETE',
      });
      if (detailIdeaId === deleteTarget.id) setDetailIdeaId(null);
      setDeleteTarget(null);
      showToast('Iniciativa eliminada', 'info');
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'No se pudo eliminar la idea',
        'error'
      );
    } finally {
      setDeleting(false);
    }
  };

  const openShareModal = (idea: IdeaItem) => {
    const commName = commissions.find((c) => c.id === idea.commissionId)?.name || 'General';
    setShareTarget({
      entityType: 'idea',
      entityId: idea.id,
      title: idea.title,
      summary: `${idea.category} · ${commName} · ${IDEA_STATUS_META[idea.status]?.label || idea.status}\n${idea.description.slice(0, 260)}`,
      linkModule: 'buzon',
    });
  };

  return (
    <div className="space-y-6">
      <div className="cmj-card p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <Lightbulb className="h-5 w-5 text-amber-500" />
              Banco Colaborativo de Ideas
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Propón iniciativas juveniles, comenta mejoras, vota apoyos y conviértelas en metas o agenda oficial.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={exporting}
              onClick={handleExportExcel}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 px-3.5 py-2 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet className="h-3.5 w-3.5" />
              {exporting ? 'Generando...' : 'Exportar Excel'}
            </button>
            <button
              type="button"
              disabled={!canCreateIdea}
              onClick={() => {
                setEditingIdea(null);
                setFormOpen(true);
              }}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-4 py-2 text-xs font-semibold text-white cursor-pointer whitespace-nowrap disabled:opacity-50"
            >
              <Plus className="h-4 w-4" /> Nueva iniciativa
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Total iniciativas
            </p>
            <p className="mt-1 text-2xl font-extrabold font-mono-num text-slate-900 dark:text-white">
              {stats.total}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              En revisión / nuevas
            </p>
            <p className="mt-1 text-2xl font-extrabold font-mono-num text-amber-700 dark:text-amber-400">
              {stats.nuevas}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Aprobadas / en ejecución
            </p>
            <p className="mt-1 text-2xl font-extrabold font-mono-num text-emerald-700 dark:text-emerald-400">
              {stats.aprobadasOEjecucion}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4">
            <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
              Visibles en portal público
            </p>
            <p className="mt-1 text-2xl font-extrabold font-mono-num text-indigo-700 dark:text-indigo-400">
              {stats.publicas}
            </p>
          </div>
        </div>

        {!canModerateIdeas && (
          <PermissionDeniedBanner
            permission="ideas.moderar"
            compact
            customText="Mesa Directiva modera estados y convierte iniciativas en acciones oficiales."
          />
        )}
      </div>

      <div className="cmj-card p-6 space-y-4">
        <DataToolbar
          search={search}
          onSearchChange={(val) => {
            setSearch(val);
            setPage(1);
          }}
          searchPlaceholder="Buscar iniciativa, autor o categoría..."
        >
          <select
            aria-label="Filtrar estado"
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as 'all' | IdeaStatus);
              setPage(1);
            }}
            className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
          >
            <option value="all">Todos los estados</option>
            <option value="nueva">Nueva</option>
            <option value="en_revision">En revisión</option>
            <option value="aprobada">Aprobada</option>
            <option value="en_ejecucion">En ejecución</option>
            <option value="completada">Completada</option>
            <option value="descartada">Descartada</option>
          </select>

          <select
            aria-label="Filtrar comisión"
            value={commissionFilter}
            onChange={(e) => {
              setCommissionFilter(e.target.value);
              setPage(1);
            }}
            className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
          >
            <option value="all">Todas las comisiones</option>
            {commissions.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Ordenar iniciativas"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as 'recent' | 'votes')}
            className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
          >
            <option value="recent">Más recientes</option>
            <option value="votes">Más apoyadas</option>
          </select>
        </DataToolbar>

        {pagedIdeas.length === 0 ? (
          <EmptyState
            icon={Lightbulb}
            title="Sin iniciativas en este filtro"
            description="Ajusta la búsqueda o crea la primera propuesta juvenil para Flandes."
            actionLabel={canCreateIdea ? 'Crear iniciativa' : undefined}
            onAction={
              canCreateIdea
                ? () => {
                    setEditingIdea(null);
                    setFormOpen(true);
                  }
                : undefined
            }
          />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {pagedIdeas.map((idea) => (
              <IdeaCard
                key={idea.id}
                idea={idea}
                uid={uid}
                commissions={commissions}
                publicCouncilors={publicCouncilors}
                canVote={canVoteIdea}
                canModerate={canModerateIdeas}
                canShareChat={canShareChat}
                onToggleUpvote={handleToggleVote}
                onOpenDetail={(item) => setDetailIdeaId(item.id)}
                onEdit={(item) => {
                  setEditingIdea(item);
                  setFormOpen(true);
                }}
                onConvert={(item) => setConvertIdea(item)}
                onShareChat={openShareModal}
                onDelete={(item) => setDeleteTarget(item)}
              />
            ))}
          </div>
        )}

        <PaginationBar
          totalItems={filtered.length}
          page={safePage}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={setPageSize}
          pageSizeOptions={[6, 12, 24]}
        />
      </div>

      <IdeaFormModal
        open={formOpen}
        editingIdea={editingIdea}
        uid={uid}
        actorName={actorName}
        actorRoleLabel={actorRoleLabel}
        commissions={commissions}
        canModerate={canModerateIdeas}
        onClose={() => {
          setFormOpen(false);
          setEditingIdea(null);
        }}
      />

      <IdeaDetailModal
        idea={detailIdea}
        uid={uid}
        commissions={commissions}
        publicCouncilors={publicCouncilors}
        canVote={canVoteIdea}
        canComment={canVoteIdea || canCreateIdea || canModerateIdeas}
        canModerate={canModerateIdeas}
        canShareChat={canShareChat}
        onClose={() => setDetailIdeaId(null)}
        onToggleUpvote={handleToggleVote}
        onConvert={(item) => {
          setDetailIdeaId(null);
          setConvertIdea(item);
        }}
        onShareChat={openShareModal}
      />

      <IdeaConvertModal
        idea={convertIdea}
        commissions={commissions}
        sessions={sessions}
        onClose={() => setConvertIdea(null)}
      />

      <ShareToChatModal target={shareTarget} onClose={() => setShareTarget(null)} />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Eliminar iniciativa del Banco de Ideas"
        description={
          deleteTarget
            ? `¿Seguro deseas eliminar la iniciativa "${deleteTarget.title}" y sus comentarios?`
            : ''
        }
        confirmLabel="Sí, eliminar"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
export default IdeasBankModule;
