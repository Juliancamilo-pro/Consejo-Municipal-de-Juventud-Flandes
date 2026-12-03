import React, { useEffect, useState } from 'react';
import { Paperclip, Save, Trash2 } from 'lucide-react';
import { ApiRequestError, apiRequest } from '../../../lib/apiClient';
import { useUnsavedChangesGuard } from '../../../lib/unsavedChanges';
import type { Commission, IdeaItem, PortalAttachment, RoleLabel } from '../../../types/cmj';
import { MediaUploader, type UploadedFileInfo } from '../../MediaUploader';
import { useToast } from '../../ToastProvider';
import { ResponsiveModal } from '../../ui/DataTableUI';
import { recordAudit } from '../auditHelper';

const PRESET_CATEGORIES = [
  'Participación',
  'Cultura y Deporte',
  'Empleo y Emprendimiento',
  'Ambiente y Río Magdalena',
  'Educación y Salud Mental',
  'Control Social',
];

export function IdeaFormModal({
  open,
  editingIdea,
  uid,
  actorName,
  actorRoleLabel,
  commissions,
  canModerate,
  onClose,
}: {
  open: boolean;
  editingIdea: IdeaItem | null;
  uid: string;
  actorName: string;
  actorRoleLabel: RoleLabel;
  commissions: Commission[];
  canModerate: boolean;
  onClose: () => void;
}) {
  const { showToast } = useToast();
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Participación');
  const [commissionId, setCommissionId] = useState('');
  const [description, setDescription] = useState('');
  const [attachments, setAttachments] = useState<PortalAttachment[]>([]);
  const [publicVisible, setPublicVisible] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editingIdea) {
      setTitle(editingIdea.title);
      setCategory(editingIdea.category || 'Participación');
      setCommissionId(editingIdea.commissionId || '');
      setDescription(editingIdea.description);
      setAttachments(editingIdea.attachments || []);
      setPublicVisible(Boolean(editingIdea.publicVisible));
    } else {
      setTitle('');
      setCategory('Participación');
      setCommissionId('');
      setDescription('');
      setAttachments([]);
      setPublicVisible(false);
    }
  }, [open, editingIdea]);

  const isDirty = open && (Boolean(title.trim()) || Boolean(description.trim()));
  useUnsavedChangesGuard('idea_form_modal', isDirty);

  const handleFilesUploaded = (files: UploadedFileInfo[]) => {
    const mapped: PortalAttachment[] = files.map((f) => ({
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      name: f.fileName,
      url: f.url,
      mimeType: f.mimeType,
      size: f.fileSize,
    }));
    setAttachments((prev) => [...prev, ...mapped].slice(0, 6));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !description.trim()) {
      showToast('Completa título y descripción de la iniciativa', 'error');
      return;
    }
    setSaving(true);
    try {
      if (editingIdea) {
        await apiRequest(`/api/ideas/${encodeURIComponent(editingIdea.id)}`, {
          method: 'PATCH',
          body: {
            title: title.trim(),
            description: description.trim(),
            category: category.trim() || 'Participación',
            commissionId,
            attachments,
            ...(canModerate ? { publicVisible } : {}),
          },
        });
        showToast('Iniciativa actualizada correctamente', 'success');
      } else {
        await apiRequest('/api/ideas', {
          method: 'POST',
          body: {
            title: title.trim(),
            description: description.trim(),
            category: category.trim() || 'Participación',
            commissionId,
            attachments,
            ...(canModerate ? { publicVisible } : {}),
          },
        });
        await recordAudit({
          uid,
          actorName,
          actorRoleLabel,
          action: 'Propuso iniciativa en Banco de Ideas',
          module: 'Banco de Ideas',
          targetTitle: title.trim(),
        });
        showToast('Iniciativa publicada en el Banco de Ideas', 'success');
      }
      onClose();
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'No fue posible guardar la iniciativa',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <ResponsiveModal
      open={open}
      title={editingIdea ? 'Editar iniciativa juvenil' : 'Nueva iniciativa para Flandes'}
      subtitle="Formula propuestas claras para transformar en metas, votaciones o agenda plenaria."
      maxWidthClass="sm:max-w-2xl"
      onClose={onClose}
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
            Título de la iniciativa *
          </label>
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ej: Escuela juvenil de liderazgo comunitario en Flandes"
            className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              Categoría temática
            </label>
            <input
              type="text"
              list="cmj-idea-categories"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="Ej: Participación"
              className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-xs"
            />
            <datalist id="cmj-idea-categories">
              {PRESET_CATEGORIES.map((cat) => (
                <option key={cat} value={cat} />
              ))}
            </datalist>
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              Comisión sugerida
            </label>
            <select
              value={commissionId}
              onChange={(e) => setCommissionId(e.target.value)}
              className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
            >
              <option value="">General / Sin comisión específica</option>
              {commissions.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
            Descripción, alcance e impacto esperado *
          </label>
          <textarea
            rows={4}
            required
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe el problema identificado, la población juvenil beneficiada y las acciones concretas..."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-xs"
          />
        </div>

        <div className="space-y-2">
          <MediaUploader
            storageFolder="ideas"
            multiple
            label="Soportes o anexos opcionales (máx. 6 archivos)"
            helperText="Adjunta PDFs, presentaciones, imágenes o actas de respaldo."
            onUploaded={handleFilesUploaded}
          />
          {attachments.length > 0 && (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
              {attachments.map((att) => (
                <div
                  key={att.id}
                  className="flex items-center justify-between gap-2 px-3 py-2 text-xs"
                >
                  <span className="inline-flex items-center gap-1.5 truncate text-slate-700 dark:text-slate-200">
                    <Paperclip className="h-3.5 w-3.5 text-emerald-700 shrink-0" />
                    <span className="truncate">{att.name}</span>
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      setAttachments((prev) => prev.filter((item) => item.id !== att.id))
                    }
                    className="text-rose-500 hover:text-rose-700 p-1 cursor-pointer"
                    aria-label={`Quitar ${att.name}`}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        {canModerate && (
          <label className="flex items-start gap-2.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-3 text-xs cursor-pointer">
            <input
              type="checkbox"
              checked={publicVisible}
              onChange={(e) => setPublicVisible(e.target.checked)}
              className="mt-0.5 accent-emerald-700"
            />
            <span>
              <strong className="block text-slate-900 dark:text-white">
                Visible en el portal ciudadano
              </strong>
              <span className="text-slate-500 dark:text-slate-400">
                Cuando la iniciativa esté aprobada, en ejecución o completada, se mostrará en la
                sección de participación ciudadana.
              </span>
            </span>
          </label>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving}
            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-4 py-2 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? 'Guardando...' : editingIdea ? 'Guardar cambios' : 'Publicar iniciativa'}
          </button>
        </div>
      </form>
    </ResponsiveModal>
  );
}
