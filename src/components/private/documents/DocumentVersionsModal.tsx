import React, { useState } from 'react';
import { Download, RotateCcw, UploadCloud } from 'lucide-react';
import { ApiRequestError, apiRequest } from '../../../lib/apiClient';
import { formatBytes } from '../../../lib/mediaProcessor';
import type { PortalDocument, RoleLabel } from '../../../types/cmj';
import { MediaUploader, type UploadedFileInfo } from '../../MediaUploader';
import { useToast } from '../../ToastProvider';
import { ResponsiveModal } from '../../ui/DataTableUI';
import { recordAudit } from '../auditHelper';

export function DocumentVersionsModal({
  doc,
  uid,
  actorName,
  actorRoleLabel,
  canEdit,
  onClose,
}: {
  doc: PortalDocument | null;
  uid: string;
  actorName: string;
  actorRoleLabel: RoleLabel;
  canEdit: boolean;
  onClose: () => void;
}) {
  const { showToast } = useToast();
  const [newVersionLabel, setNewVersionLabel] = useState('');
  const [newVersionNote, setNewVersionNote] = useState('');
  const [restoringIdx, setRestoringIdx] = useState<number | null>(null);

  const handleUploadNewVersion = async (files: UploadedFileInfo[]) => {
    const file = files[0];
    if (!file || !doc) return;
    try {
      const res = await apiRequest<{ ok: boolean; version: string }>(
        `/api/documents/${encodeURIComponent(doc.id)}/version`,
        {
          method: 'POST',
          body: {
            version: newVersionLabel.trim() || undefined,
            note: newVersionNote.trim() || undefined,
            fileUrl: file.url,
            storagePath: file.storagePath || '',
            fileName: file.fileName,
            mimeType: file.mimeType,
            fileSize: file.fileSize,
          },
        }
      );
      await recordAudit({
        uid,
        actorName,
        actorRoleLabel,
        action: `Publicó versión ${res.version}`,
        module: 'Documentos',
        targetTitle: doc.title,
      });
      setNewVersionLabel('');
      setNewVersionNote('');
      showToast(`Nueva versión ${res.version} registrada`, 'success');
      onClose();
    } catch (err) {
      const msg =
        err instanceof ApiRequestError ? err.message : 'No se pudo subir la nueva versión';
      showToast(msg, 'error');
    }
  };

  const handleRestoreVersion = async (index: number, verLabel: string) => {
    if (!doc) return;
    setRestoringIdx(index);
    try {
      await apiRequest(`/api/documents/${encodeURIComponent(doc.id)}/restore-version`, {
        method: 'POST',
        body: { versionIndex: index },
      });
      await recordAudit({
        uid,
        actorName,
        actorRoleLabel,
        action: `Restauró versión ${verLabel}`,
        module: 'Documentos',
        targetTitle: doc.title,
      });
      showToast(`Versión ${verLabel} restaurada como vigente`, 'success');
      onClose();
    } catch (err) {
      const msg =
        err instanceof ApiRequestError ? err.message : 'No se pudo restaurar la versión';
      showToast(msg, 'error');
    } finally {
      setRestoringIdx(null);
    }
  };

  return (
    <ResponsiveModal
      open={Boolean(doc)}
      title={doc?.title || 'Control de versiones'}
      subtitle={doc ? `Control de Versiones · Vigente: ${doc.version}` : undefined}
      maxWidthClass="sm:max-w-xl"
      onClose={onClose}
    >
      {doc && (
        <div className="space-y-5 text-xs">
          {canEdit && (
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-3">
              <p className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <UploadCloud className="h-4 w-4 text-emerald-600" />
                Publicar nueva versión
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={newVersionLabel}
                  onChange={(e) => setNewVersionLabel(e.target.value)}
                  placeholder="Ej: v2.0 (opcional automático)"
                  className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs"
                />
                <input
                  type="text"
                  value={newVersionNote}
                  onChange={(e) => setNewVersionNote(e.target.value)}
                  placeholder="Nota de cambios"
                  className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs"
                />
              </div>
              <MediaUploader
                storageFolder={`documents/${doc.folder || 'general'}`}
                label="Seleccionar archivo actualizado"
                onUploaded={handleUploadNewVersion}
              />
            </div>
          )}

          <div className="space-y-2">
            <p className="font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider text-[11px]">
              Historial registrado
            </p>
            <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/40 dark:bg-emerald-950/20 p-3 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <span className="font-mono-num font-bold text-emerald-700 dark:text-emerald-400">
                  {doc.version} (Vigente)
                </span>
                <p className="text-slate-700 dark:text-slate-300 truncate mt-0.5">
                  {doc.fileName}
                  {doc.fileSize ? ` · ${formatBytes(doc.fileSize)}` : ''}
                </p>
              </div>
              <a
                href={doc.fileUrl}
                download={doc.fileName || true}
                className="min-h-[34px] inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1 text-white font-semibold shrink-0"
              >
                <Download className="h-3.5 w-3.5" /> Descargar
              </a>
            </div>

            {(doc.versionHistory || []).length === 0 ? (
              <p className="text-slate-500 py-3 text-center">
                Aún no existen versiones anteriores archivadas.
              </p>
            ) : (
              (doc.versionHistory || []).map((v, idx) => (
                <div
                  key={`${v.version}-${idx}`}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <span className="font-mono-num font-bold text-slate-900 dark:text-white">
                      {v.version}
                    </span>{' '}
                    <span className="text-slate-500">
                      · {new Date(v.uploadedAt).toLocaleDateString('es-CO')} · {v.uploadedByName}
                    </span>
                    <p className="text-slate-600 dark:text-slate-300 truncate">
                      {v.fileName}
                      {v.fileSize ? ` (${formatBytes(v.fileSize)})` : ''}
                    </p>
                    {v.notes && <p className="text-[11px] text-slate-500 mt-0.5">{v.notes}</p>}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <a
                      href={v.fileUrl}
                      download={v.fileName || true}
                      className="min-h-[34px] inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 px-2.5 py-1 font-semibold"
                    >
                      <Download className="h-3.5 w-3.5" /> Descargar
                    </a>
                    {canEdit && (
                      <button
                        type="button"
                        disabled={restoringIdx !== null}
                        onClick={() => void handleRestoreVersion(idx, v.version)}
                        className="min-h-[34px] inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 font-semibold hover:border-emerald-600 hover:text-emerald-700 dark:hover:text-emerald-400 cursor-pointer disabled:opacity-50"
                      >
                        <RotateCcw className="h-3.5 w-3.5" />
                        {restoringIdx === idx ? 'Restaurando...' : 'Restaurar'}
                      </button>
                    )}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}
    </ResponsiveModal>
  );
}
