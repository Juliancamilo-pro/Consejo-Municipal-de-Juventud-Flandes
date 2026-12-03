import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Edit3,
  FileText,
  Layers,
  ListChecks,
  PenTool,
  Plus,
  Save,
  Search,
  Sparkles,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { ApiRequestError, apiRequest } from '../../lib/apiClient';
import type {
  AccessTier,
  Commission,
  CouncilorPrivate,
  IssuedLetter,
  LetterComposerPrefill,
  LetterTemplate,
  PublicCouncilor,
  RoleLabel,
  RoleTerm,
  SpreadsheetDoc,
} from '../../types/cmj';
import { useToast } from '../ToastProvider';
import { ConfirmDialog } from '../ui/DataTableUI';
import { PermissionDeniedBanner, usePermissions } from './PermissionGate';
import { BulkMailMergeModal } from './letters/BulkMailMergeModal';
import { IssuedLettersRegistry } from './letters/IssuedLettersRegistry';
import { LetterComposer } from './letters/LetterComposer';
import { LETTER_CATEGORIES, LETTER_VARIABLES_CATALOG } from './letters/lettersShared';

type LetterTab = 'composer' | 'registry' | 'studio';

const DEFAULT_BODY_SKELETON =
  'Flandes, Tolima, {{fecha}}\n\nOficio N.º {{consecutivo}}\n\nSeñor(a)\n{{destinatario}}\n{{cargo_destinatario}}\n{{entidad}}\n\nAsunto: {{asunto}}\n\nCordial saludo.\n\n{{contenido}}\n\nAtentamente,\n\n{{firmante}}\n{{cargo_firmante}}\nConsejo Municipal de Juventudes de Flandes';

export function LetterTemplatesModule({
  uid = '',
  actorName,
  actorRoleLabel = 'Consejero',
  accessTier: _accessTier,
  templates,
  issuedLetters = [],
  spreadsheets = [],
  commissions = [],
  publicCouncilors = [],
  privateCouncilors = [],
  roleTerms = [],
  prefill = null,
  onClearPrefill,
  onOpenDocumentBySearch,
}: {
  uid?: string;
  actorName: string;
  actorRoleLabel?: RoleLabel;
  accessTier: AccessTier;
  templates: LetterTemplate[];
  issuedLetters?: IssuedLetter[];
  spreadsheets?: SpreadsheetDoc[];
  commissions?: Commission[];
  publicCouncilors?: PublicCouncilor[];
  privateCouncilors?: CouncilorPrivate[];
  roleTerms?: RoleTerm[];
  prefill?: LetterComposerPrefill | null;
  onClearPrefill?: () => void;
  onOpenDocumentBySearch?: (search: string) => void;
}) {
  const { showToast } = useToast();
  const { can } = usePermissions();
  const canManageTemplates = can('plantillas.gestionar');

  const [activeTab, setActiveTab] = useState<LetterTab>('composer');
  const [selectedId, setSelectedId] = useState(templates[0]?.id || '');
  const [bulkOpen, setBulkOpen] = useState(false);

  // Studio state
  const [tplSearch, setTplSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('todas');
  const [editorMode, setEditorMode] = useState<'none' | 'create' | 'edit'>('none');
  const [editingTplId, setEditingTplId] = useState<string | null>(null);
  const [formTitle, setFormTitle] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formCategory, setFormCategory] = useState('Oficio');
  const [formOrgTitle, setFormOrgTitle] = useState('Consejo Municipal de Juventudes de Flandes, Tolima');
  const [formHeaderText, setFormHeaderText] = useState('Ley Estatutaria 1622 de 2013 y Ley 1885 de 2018');
  const [formFooterText, setFormFooterText] = useState('Consejo Municipal de Juventudes de Flandes, Tolima');
  const [formStampText, setFormStampText] = useState('');
  const [formSignatoryRole, setFormSignatoryRole] = useState('Presidencia y Secretaría');
  const [formShowEmblem, setFormShowEmblem] = useState(true);
  const [formBody, setFormBody] = useState(DEFAULT_BODY_SKELETON);
  const [savingStudio, setSavingStudio] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<LetterTemplate | null>(null);
  const [deleting, setDeleting] = useState(false);
  const bodyTextareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    if (prefill) {
      setActiveTab('composer');
    }
  }, [prefill]);

  useEffect(() => {
    if (!selectedId && templates.length > 0) {
      setSelectedId(templates[0].id);
    }
  }, [selectedId, templates]);

  const filteredTemplates = useMemo(() => {
    const q = tplSearch.trim().toLowerCase();
    return templates.filter((t) => {
      if (categoryFilter !== 'todas' && t.category.toLowerCase() !== categoryFilter.toLowerCase()) {
        return false;
      }
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        (t.category || '').toLowerCase().includes(q) ||
        (t.description || '').toLowerCase().includes(q)
      );
    });
  }, [templates, tplSearch, categoryFilter]);

  const startCreate = () => {
    setEditorMode('create');
    setEditingTplId(null);
    setFormTitle('');
    setFormDescription('');
    setFormCategory('Oficio');
    setFormOrgTitle('Consejo Municipal de Juventudes de Flandes, Tolima');
    setFormHeaderText('Ley Estatutaria 1622 de 2013 y Ley 1885 de 2018');
    setFormFooterText('Consejo Municipal de Juventudes de Flandes, Tolima');
    setFormStampText('');
    setFormSignatoryRole('Presidencia y Secretaría');
    setFormShowEmblem(true);
    setFormBody(DEFAULT_BODY_SKELETON);
  };

  const startEdit = (tpl: LetterTemplate) => {
    setEditorMode('edit');
    setEditingTplId(tpl.id);
    setFormTitle(tpl.title);
    setFormDescription(tpl.description || '');
    setFormCategory(tpl.category || 'Oficio');
    setFormOrgTitle(
      tpl.letterheadConfig?.orgTitle || 'Consejo Municipal de Juventudes de Flandes, Tolima'
    );
    setFormHeaderText(tpl.headerText || 'Ley Estatutaria 1622 de 2013 y Ley 1885 de 2018');
    setFormFooterText(tpl.footerText || 'Consejo Municipal de Juventudes de Flandes, Tolima');
    setFormStampText(tpl.stampText || '');
    setFormSignatoryRole(tpl.signatoryRole || 'Secretario');
    setFormShowEmblem(tpl.letterheadConfig?.showEmblem !== false);
    setFormBody(tpl.bodyTemplate);
  };

  const insertVariableToken = (varKey: string) => {
    const token = `{{${varKey}}}`;
    const el = bodyTextareaRef.current;
    if (!el) {
      setFormBody((prev) => `${prev}${prev.endsWith(' ') || prev.endsWith('\n') ? '' : ' '}${token}`);
      return;
    }
    const start = el.selectionStart ?? formBody.length;
    const end = el.selectionEnd ?? formBody.length;
    const next = formBody.slice(0, start) + token + formBody.slice(end);
    setFormBody(next);
    window.requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(start + token.length, start + token.length);
    });
  };

  const handleSaveStudioTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTitle.trim() || formBody.trim().length < 10) {
      showToast('Ingresa un título y al menos 10 caracteres en el cuerpo.', 'error');
      return;
    }
    setSavingStudio(true);
    const extractedVars = Array.from(
      new Set(
        Array.from(formBody.matchAll(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g)).map((m) => m[1])
      )
    );
    const payload = {
      title: formTitle.trim(),
      description: formDescription.trim(),
      category: formCategory.trim() || 'Oficio',
      headerText: formHeaderText.trim(),
      footerText: formFooterText.trim(),
      stampText: formStampText.trim(),
      signatoryRole: formSignatoryRole.trim() || 'Secretario',
      variables: extractedVars,
      letterheadConfig: {
        orgTitle: formOrgTitle.trim() || 'Consejo Municipal de Juventudes de Flandes, Tolima',
        subtitle: formHeaderText.trim(),
        showEmblem: formShowEmblem,
        showLawLine: true,
      },
      bodyTemplate: formBody,
    };

    try {
      if (editorMode === 'edit' && editingTplId) {
        await apiRequest(`/api/templates/${encodeURIComponent(editingTplId)}`, {
          method: 'PATCH',
          body: payload,
        });
        setSelectedId(editingTplId);
        showToast('Plantilla actualizada', 'success');
      } else {
        const res = await apiRequest<{ id: string; ok: boolean }>('/api/templates', {
          method: 'POST',
          body: payload,
        });
        setSelectedId(res.id);
        showToast('Plantilla institucional creada', 'success');
      }
      setEditorMode('none');
      setEditingTplId(null);
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'No fue posible guardar la plantilla',
        'error'
      );
    } finally {
      setSavingStudio(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/templates/${encodeURIComponent(deleteTarget.id)}`, {
        method: 'DELETE',
      });
      if (selectedId === deleteTarget.id) {
        setSelectedId('');
      }
      setDeleteTarget(null);
      showToast('Plantilla eliminada', 'info');
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'No se pudo eliminar la plantilla',
        'error'
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Encabezado y navegación por pestañas */}
      <div className="cmj-card p-5 space-y-4 no-print">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <FileText className="h-5 w-5 text-emerald-700 dark:text-emerald-400" />
              Correspondencia, Oficios y Plantillas
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Redacta oficios con radicado consecutivo automático (<span className="font-mono-num">OF-AAAA-NNN</span>), archiva en Documentos, envía por correo o realiza emisión masiva.
            </p>
          </div>

          <button
            type="button"
            disabled={templates.length === 0}
            onClick={() => setBulkOpen(true)}
            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 text-emerald-800 dark:text-emerald-300 px-3.5 py-2 text-xs font-semibold hover:bg-emerald-100/80 dark:hover:bg-emerald-950/50 cursor-pointer disabled:opacity-50"
          >
            <Users className="h-3.5 w-3.5" />
            Emisión Masiva (.zip / lote)
          </button>
        </div>

        <div className="flex flex-wrap gap-2 border-t border-slate-100 dark:border-slate-800 pt-3">
          <button
            type="button"
            onClick={() => setActiveTab('composer')}
            className={`min-h-[38px] inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === 'composer'
                ? 'bg-emerald-700 text-white'
                : 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <PenTool className="h-3.5 w-3.5" />
            Redactor de Oficios
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('registry')}
            className={`min-h-[38px] inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === 'registry'
                ? 'bg-emerald-700 text-white'
                : 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <ListChecks className="h-3.5 w-3.5" />
            Radicador y Emitidos (<span className="font-mono-num">{issuedLetters.length}</span>)
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('studio')}
            className={`min-h-[38px] inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer ${
              activeTab === 'studio'
                ? 'bg-emerald-700 text-white'
                : 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <Layers className="h-3.5 w-3.5" />
            Estudio de Plantillas (<span className="font-mono-num">{templates.length}</span>)
          </button>
        </div>
      </div>

      {/* Pestaña 1: Redactor */}
      {activeTab === 'composer' && (
        <LetterComposer
          uid={uid}
          actorName={actorName}
          actorRoleLabel={actorRoleLabel}
          templates={templates}
          selectedId={selectedId}
          onSelectTemplateId={setSelectedId}
          commissions={commissions}
          publicCouncilors={publicCouncilors}
          roleTerms={roleTerms}
          prefill={prefill}
          onClearPrefill={onClearPrefill}
        />
      )}

      {/* Pestaña 2: Radicador y Emitidos */}
      {activeTab === 'registry' && (
        <IssuedLettersRegistry
          uid={uid}
          actorName={actorName}
          canManage={canManageTemplates}
          issuedLetters={issuedLetters}
          commissions={commissions}
          publicCouncilors={publicCouncilors}
          roleTerms={roleTerms}
          onOpenDocumentBySearch={onOpenDocumentBySearch}
        />
      )}

      {/* Pestaña 3: Estudio de Plantillas */}
      {activeTab === 'studio' && (
        <div className="space-y-4">
          {!canManageTemplates && (
            <PermissionDeniedBanner
              permission="plantillas.gestionar"
              customText="Puedes explorar y usar todas las plantillas en el Redactor de Oficios. Para crear, editar o eliminar plantillas necesitas permiso de gestión."
            />
          )}

          {canManageTemplates && editorMode !== 'none' && (
            <form
              onSubmit={handleSaveStudioTemplate}
              className="cmj-card p-5 space-y-4 border-emerald-300 dark:border-emerald-900"
            >
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Sparkles className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                  {editorMode === 'edit' ? 'Editar plantilla institucional' : 'Nueva plantilla institucional'}
                </h3>
                <button
                  type="button"
                  onClick={() => {
                    setEditorMode('none');
                    setEditingTplId(null);
                  }}
                  aria-label="Cerrar formulario"
                  className="text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                    Nombre de la plantilla
                  </label>
                  <input
                    type="text"
                    required
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                    placeholder="Ej. Oficio Remisorio de Acta Oficial"
                    className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                    Categoría
                  </label>
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value)}
                    className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3"
                  >
                    {LETTER_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                    Descripción breve (opcional)
                  </label>
                  <input
                    type="text"
                    value={formDescription}
                    onChange={(e) => setFormDescription(e.target.value)}
                    placeholder="Para qué trámite o gestión se utiliza..."
                    className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                    Cargo firmante por defecto
                  </label>
                  <input
                    type="text"
                    value={formSignatoryRole}
                    onChange={(e) => setFormSignatoryRole(e.target.value)}
                    placeholder="Presidencia y Secretaría"
                    className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                    Título membrete
                  </label>
                  <input
                    type="text"
                    value={formOrgTitle}
                    onChange={(e) => setFormOrgTitle(e.target.value)}
                    className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                    Subtítulo / Leyes
                  </label>
                  <input
                    type="text"
                    value={formHeaderText}
                    onChange={(e) => setFormHeaderText(e.target.value)}
                    className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                    Sello / Rótulo (opcional)
                  </label>
                  <input
                    type="text"
                    value={formStampText}
                    onChange={(e) => setFormStampText(e.target.value)}
                    placeholder="Ej. OFICIAL CMJ"
                    className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                    Pie de página institucional
                  </label>
                  <input
                    type="text"
                    value={formFooterText}
                    onChange={(e) => setFormFooterText(e.target.value)}
                    className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3"
                  />
                </div>
                <label className="flex items-center gap-2 pt-5 cursor-pointer font-medium text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={formShowEmblem}
                    onChange={(e) => setFormShowEmblem(e.target.checked)}
                    className="rounded border-slate-300 text-emerald-700"
                  />
                  Mostrar escudo/emblema en membrete
                </label>
              </div>

              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-[11px] font-semibold text-slate-500">
                    Variables rápidas (clic para insertar en el cursor):
                  </label>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {LETTER_VARIABLES_CATALOG.map((v) => (
                    <button
                      key={v.key}
                      type="button"
                      onClick={() => insertVariableToken(v.key)}
                      title={`${v.label} (ej: ${v.defaultExample})`}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900 hover:border-emerald-500 px-2 py-1 text-[11px] font-mono text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      {`{{${v.key}}}`}
                    </button>
                  ))}
                </div>
                <textarea
                  ref={bodyTextareaRef}
                  rows={8}
                  required
                  value={formBody}
                  onChange={(e) => setFormBody(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-xs font-mono"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditorMode('none');
                    setEditingTplId(null);
                  }}
                  className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 text-xs font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={savingStudio}
                  className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white px-4 text-xs font-semibold cursor-pointer disabled:opacity-60"
                >
                  <Save className="h-3.5 w-3.5" />
                  {savingStudio ? 'Guardando...' : 'Guardar plantilla'}
                </button>
              </div>
            </form>
          )}

          <div className="cmj-card p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[220px]">
                <div className="relative flex-1 min-w-[200px]">
                  <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="search"
                    value={tplSearch}
                    onChange={(e) => setTplSearch(e.target.value)}
                    placeholder="Buscar plantilla por título o uso..."
                    className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-8 pr-3 text-xs"
                  />
                </div>
                <select
                  aria-label="Filtrar categoría"
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                  className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-xs"
                >
                  <option value="todas">Todas las categorías</option>
                  {LETTER_CATEGORIES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </select>
              </div>

              {canManageTemplates && (
                <button
                  type="button"
                  onClick={startCreate}
                  className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white px-3.5 py-2 text-xs font-semibold cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" /> Nueva plantilla
                </button>
              )}
            </div>

            {filteredTemplates.length === 0 ? (
              <p className="py-10 text-center text-xs text-slate-500">
                No hay plantillas que coincidan con el filtro actual.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                {filteredTemplates.map((tpl) => (
                  <div
                    key={tpl.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-900/50 p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                        <span>{tpl.category}</span>
                        {tpl.isSystemDefault && (
                          <span className="text-[10px] text-slate-400 normal-case">Base CMJ</span>
                        )}
                      </div>
                      <h4 className="text-sm font-bold text-slate-900 dark:text-white leading-snug">
                        {tpl.title}
                      </h4>
                      {tpl.description && (
                        <p className="text-xs text-slate-500 line-clamp-2">{tpl.description}</p>
                      )}
                      <p className="text-[11px] text-slate-400">
                        Firma: {tpl.signatoryRole || 'Secretario'}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-slate-800">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedId(tpl.id);
                          setActiveTab('composer');
                        }}
                        className="min-h-[32px] inline-flex items-center gap-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white px-2.5 py-1 text-[11px] font-semibold cursor-pointer"
                      >
                        <PenTool className="h-3 w-3" /> Usar en Redactor
                      </button>

                      {canManageTemplates && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => startEdit(tpl)}
                            title="Editar plantilla"
                            className="min-h-[32px] rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:border-blue-400 cursor-pointer inline-flex items-center gap-1"
                          >
                            <Edit3 className="h-3 w-3" /> Editar
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(tpl)}
                            title="Eliminar plantilla"
                            className="min-h-[32px] rounded-lg p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <BulkMailMergeModal
        open={bulkOpen}
        actorName={actorName}
        templates={templates}
        commissions={commissions}
        publicCouncilors={publicCouncilors}
        privateCouncilors={privateCouncilors}
        spreadsheets={spreadsheets}
        roleTerms={roleTerms}
        onClose={() => setBulkOpen(false)}
      />

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Eliminar plantilla de oficio"
        description={
          deleteTarget
            ? `¿Seguro deseas eliminar la plantilla "${deleteTarget.title}"?`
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
export default LetterTemplatesModule;
