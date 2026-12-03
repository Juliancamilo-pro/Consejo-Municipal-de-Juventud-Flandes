import React, { useMemo, useState } from 'react';
import { Tag, X } from 'lucide-react';
import { ApiRequestError, apiRequest } from '../../../lib/apiClient';
import type {
  Commission,
  Commitment,
  CouncilSession,
  CouncilVote,
  DocumentAccessScope,
  DocumentLinkedEntityType,
  IdeaItem,
  IssuedLetter,
  PortalActa,
  RoleLabel,
  WorkPlanItem,
} from '../../../types/cmj';
import { MediaUploader, type UploadedFileInfo } from '../../MediaUploader';
import { useToast } from '../../ToastProvider';
import { ResponsiveModal } from '../../ui/DataTableUI';
import { recordAudit } from '../auditHelper';
import {
  ACCESS_SCOPE_META,
  DOCUMENT_CATEGORIES,
  LINKED_ENTITY_LABELS,
} from './documentsShared';

export function DocumentUploadModal({
  open,
  uid,
  actorName,
  actorRoleLabel,
  canApproveOrPublish,
  folders,
  commissions,
  sessions = [],
  actas = [],
  votes = [],
  commitments = [],
  workPlans = [],
  ideas = [],
  issuedLetters = [],
  defaultFolder = 'Actas',
  defaultLinkedType = '',
  defaultLinkedId = '',
  onClose,
}: {
  open: boolean;
  uid: string;
  actorName: string;
  actorRoleLabel: RoleLabel;
  canApproveOrPublish: boolean;
  folders: string[];
  commissions: Commission[];
  sessions?: CouncilSession[];
  actas?: PortalActa[];
  votes?: CouncilVote[];
  commitments?: Commitment[];
  workPlans?: WorkPlanItem[];
  ideas?: IdeaItem[];
  issuedLetters?: IssuedLetter[];
  defaultFolder?: string;
  defaultLinkedType?: DocumentLinkedEntityType;
  defaultLinkedId?: string;
  onClose: () => void;
}) {
  const { showToast } = useToast();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [folder, setFolder] = useState(defaultFolder || 'Actas');
  const [category, setCategory] = useState('Acta');
  const [version, setVersion] = useState('v1.0');
  const [accessScope, setAccessScope] = useState<DocumentAccessScope>(
    canApproveOrPublish ? 'publico' : 'todos_consejeros'
  );
  const [commissionId, setCommissionId] = useState('');
  const [allowedCommissionIds, setAllowedCommissionIds] = useState<string[]>([]);
  const [tags, setTags] = useState<string[]>([]);
  const [tagDraft, setTagDraft] = useState('');
  const [linkedEntityType, setLinkedEntityType] =
    useState<DocumentLinkedEntityType>(defaultLinkedType);
  const [linkedEntityId, setLinkedEntityId] = useState(defaultLinkedId);
  const [saving, setSaving] = useState(false);

  const entityOptions = useMemo(() => {
    switch (linkedEntityType) {
      case 'session':
        return sessions.map((s) => ({ id: s.id, label: `${s.dateIso} · ${s.title}` }));
      case 'acta':
        return actas.map((a) => ({ id: a.id, label: `${a.consecutive} — ${a.title}` }));
      case 'vote':
        return votes.map((v) => ({ id: v.id, label: v.title }));
      case 'commitment':
        return commitments.map((c) => ({ id: c.id, label: c.title }));
      case 'work_plan':
        return workPlans.map((w) => ({ id: w.id, label: `${w.quarter} · ${w.title}` }));
      case 'idea':
        return ideas.map((i) => ({ id: i.id, label: i.title }));
      case 'letter':
        return issuedLetters.map((l) => ({ id: l.id, label: `${l.consecutive} · ${l.subject}` }));
      case 'commission':
        return commissions.map((c) => ({ id: c.id, label: c.name }));
      default:
        return [];
    }
  }, [
    linkedEntityType,
    sessions,
    actas,
    votes,
    commitments,
    workPlans,
    ideas,
    issuedLetters,
    commissions,
  ]);

  const addTag = () => {
    const clean = tagDraft.trim().replace(/^#/, '');
    if (!clean) return;
    if (!tags.some((t) => t.toLowerCase() === clean.toLowerCase())) {
      setTags((prev) => [...prev, clean].slice(0, 12));
    }
    setTagDraft('');
  };

  const toggleAllowedCommission = (cid: string) => {
    setAllowedCommissionIds((prev) =>
      prev.includes(cid) ? prev.filter((x) => x !== cid) : [...prev, cid]
    );
  };

  const handleUploadedDoc = async (files: UploadedFileInfo[]) => {
    if (!files.length) return;
    setSaving(true);
    try {
      for (const file of files) {
        const docTitle =
          files.length === 1 && title.trim()
            ? title.trim()
            : file.fileName.replace(/\.[^.]+$/, '');
        const resolvedPublic = canApproveOrPublish && accessScope === 'publico';
        await apiRequest('/api/documents', {
          method: 'POST',
          body: {
            title: docTitle,
            description: description.trim(),
            folder: folder.trim() || 'General',
            category,
            tags,
            version: version.trim() || 'v1.0',
            fileUrl: file.url,
            storagePath: file.storagePath || '',
            fileName: file.fileName,
            mimeType: file.mimeType,
            fileSize: file.fileSize,
            visibility: resolvedPublic ? 'publico' : 'privado',
            accessScope: canApproveOrPublish
              ? accessScope
              : accessScope === 'publico'
              ? 'todos_consejeros'
              : accessScope,
            allowedCommissionIds:
              accessScope === 'comision'
                ? allowedCommissionIds.length > 0
                  ? allowedCommissionIds
                  : commissionId
                  ? [commissionId]
                  : []
                : commissionId
                ? [commissionId]
                : [],
            linkedEntityType,
            linkedEntityId,
            commissionId,
          },
        });
        await recordAudit({
          uid,
          actorName,
          actorRoleLabel,
          action: 'Subió documento al archivo',
          module: 'Documentos',
          targetTitle: docTitle,
        });
      }
      setTitle('');
      setDescription('');
      setTags([]);
      showToast(
        files.length > 1
          ? `${files.length} documentos registrados en el archivo`
          : 'Documento guardado en el archivo',
        'success'
      );
      onClose();
    } catch (err) {
      const msg =
        err instanceof ApiRequestError
          ? err.message
          : 'No se pudo registrar el documento en la base de datos';
      showToast(msg, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ResponsiveModal
      open={open}
      title="Subir Documento(s) al Archivo"
      subtitle="Soporte por fragmentos para archivos pesados (hasta 20 MB), etiquetas y control de acceso"
      maxWidthClass="sm:max-w-2xl"
      onClose={onClose}
    >
      <div className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Título (opcional si subes varios)"
            aria-label="Título del documento"
            className="sm:col-span-2 min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
          />

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">Carpeta</label>
            <input
              type="text"
              list="cmj-upload-folders"
              value={folder}
              onChange={(e) => setFolder(e.target.value)}
              className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
            />
            <datalist id="cmj-upload-folders">
              {folders.map((f) => (
                <option key={f} value={f} />
              ))}
            </datalist>
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Categoría</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs"
              >
                {DOCUMENT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Versión</label>
              <input
                type="text"
                value={version}
                onChange={(e) => setVersion(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs font-mono-num"
              />
            </div>
          </div>
        </div>

        <textarea
          rows={2}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Descripción o resumen ejecutivo del documento..."
          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
        />

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Alcance de acceso
            </label>
            <select
              value={accessScope}
              onChange={(e) => setAccessScope(e.target.value as DocumentAccessScope)}
              className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
            >
              {(Object.keys(ACCESS_SCOPE_META) as DocumentAccessScope[]).map((sc) => {
                if (sc === 'publico' && !canApproveOrPublish) return null;
                return (
                  <option key={sc} value={sc}>
                    {ACCESS_SCOPE_META[sc].label}
                  </option>
                );
              })}
            </select>
            <p className="text-[11px] text-slate-500 mt-1">{ACCESS_SCOPE_META[accessScope]?.desc}</p>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Comisión responsable
            </label>
            <select
              value={commissionId}
              onChange={(e) => setCommissionId(e.target.value)}
              className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
            >
              <option value="">General / Todas</option>
              {commissions.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {accessScope === 'comision' && commissions.length > 0 && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 space-y-2">
            <p className="text-[11px] font-semibold text-slate-700 dark:text-slate-300">
              Comisiones autorizadas para consultar este documento:
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
              {commissions.map((c) => {
                const checked = allowedCommissionIds.includes(c.id);
                return (
                  <label
                    key={c.id}
                    className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer"
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleAllowedCommission(c.id)}
                      className="rounded border-slate-300 text-emerald-700"
                    />
                    <span className="truncate">{c.name}</span>
                  </label>
                );
              })}
            </div>
          </div>
        )}

        {/* Vinculación con registro de la plataforma */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Vincular con módulo (opcional)
            </label>
            <select
              value={linkedEntityType}
              onChange={(e) => {
                setLinkedEntityType(e.target.value as DocumentLinkedEntityType);
                setLinkedEntityId('');
              }}
              className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs"
            >
              <option value="">Sin vinculación específica</option>
              {(Object.keys(LINKED_ENTITY_LABELS) as Array<Exclude<DocumentLinkedEntityType, ''>>).map(
                (key) => (
                  <option key={key} value={key}>
                    {LINKED_ENTITY_LABELS[key]}
                  </option>
                )
              )}
            </select>
          </div>

          {linkedEntityType && (
            <div>
              <label className="block text-[11px] font-semibold text-slate-500 mb-1">
                Registro vinculado
              </label>
              <select
                value={linkedEntityId}
                onChange={(e) => setLinkedEntityId(e.target.value)}
                className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs"
              >
                <option value="">Selecciona registro...</option>
                {entityOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Etiquetas */}
        <div className="space-y-1.5">
          <div className="flex gap-2">
            <div className="relative flex-1">
              <Tag className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={tagDraft}
                onChange={(e) => setTagDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addTag();
                  }
                }}
                placeholder="Agregar etiqueta (ej: presupuesto, ley1622)..."
                className="w-full min-h-[36px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-8 pr-3 py-1.5 text-xs"
              />
            </div>
            <button
              type="button"
              onClick={addTag}
              className="min-h-[36px] rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              Añadir
            </button>
          </div>
          {tags.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {tags.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTags((prev) => prev.filter((x) => x !== t))}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 px-2 py-0.5 text-[11px] font-medium cursor-pointer"
                >
                  #{t} <X className="h-3 w-3 opacity-70" />
                </button>
              ))}
            </div>
          )}
        </div>

        <MediaUploader
          storageFolder={`documents/${folder.replace(/[^a-zA-Z0-9_-]/g, '_') || 'general'}`}
          multiple
          label={saving ? 'Guardando en base de datos...' : 'Seleccionar o pegar archivo(s) (hasta 20 MB)'}
          onUploaded={handleUploadedDoc}
        />
      </div>
    </ResponsiveModal>
  );
}
