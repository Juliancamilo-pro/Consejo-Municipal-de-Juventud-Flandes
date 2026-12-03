import React, { useMemo, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Eye,
  FolderOpen,
  Mail,
  Send,
  Trash2,
} from 'lucide-react';
import {
  buildLetterPdfBlob,
  downloadLetterDocx,
  downloadLetterPdf,
} from '../../../lib/actaDocxExport';
import { ApiRequestError, apiRequest } from '../../../lib/apiClient';
import type {
  Commission,
  IssuedLetter,
  IssuedLetterStatus,
  PublicCouncilor,
  RoleTerm,
} from '../../../types/cmj';
import { ExportMenu } from '../../export/ExportMenu';
import { useToast } from '../../ToastProvider';
import { ConfirmDialog, DataToolbar, PaginationBar, ResponsiveModal } from '../../ui/DataTableUI';
import { ISSUED_STATUS_LABELS, blobToBase64 } from './lettersShared';

export function IssuedLettersRegistry({
  uid,
  actorName,
  canManage,
  issuedLetters,
  commissions,
  publicCouncilors,
  roleTerms,
  onOpenDocumentBySearch,
}: {
  uid: string;
  actorName: string;
  canManage: boolean;
  issuedLetters: IssuedLetter[];
  commissions: Commission[];
  publicCouncilors: PublicCouncilor[];
  roleTerms: RoleTerm[];
  onOpenDocumentBySearch?: (search: string) => void;
}) {
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'todos' | IssuedLetterStatus>('todos');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [previewLetter, setPreviewLetter] = useState<IssuedLetter | null>(null);
  const [emailLetter, setEmailLetter] = useState<IssuedLetter | null>(null);
  const [emailInput, setEmailInput] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<IssuedLetter | null>(null);
  const [deleting, setDeleting] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return issuedLetters
      .filter((l) => statusFilter === 'todos' || l.status === statusFilter)
      .filter(
        (l) =>
          !q ||
          l.consecutive.toLowerCase().includes(q) ||
          l.subject.toLowerCase().includes(q) ||
          l.recipientName.toLowerCase().includes(q) ||
          (l.recipientEntity || '').toLowerCase().includes(q)
      );
  }, [issuedLetters, statusFilter, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const paged = filtered.slice((safePage - 1) * pageSize, safePage * pageSize);

  const handleStatusChange = async (letter: IssuedLetter, next: IssuedLetterStatus) => {
    setBusyId(letter.id);
    try {
      await apiRequest(`/api/issued-letters/${encodeURIComponent(letter.id)}`, {
        method: 'PATCH',
        body: { status: next },
      });
      showToast(`Estado actualizado a ${ISSUED_STATUS_LABELS[next]}`, 'success');
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'No se pudo actualizar el oficio',
        'error'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleArchivePdf = async (letter: IssuedLetter) => {
    setBusyId(letter.id);
    try {
      const pdfBlob = await buildLetterPdfBlob({
        title: letter.subject,
        consecutive: letter.consecutive,
        category: letter.category,
        bodyText: letter.bodyRendered,
        commissionId: letter.commissionId || undefined,
        roleTerms,
        publicCouncilors,
        commissions,
        includeQr: true,
      });
      const pdfBase64 = await blobToBase64(pdfBlob);
      await apiRequest(`/api/issued-letters/${encodeURIComponent(letter.id)}/save-to-documents`, {
        method: 'POST',
        body: {
          pdfBase64,
          fileName: `${letter.consecutive}_Oficio_CMJ.pdf`,
          folder: 'Oficios',
        },
      });
      showToast(`Oficio ${letter.consecutive} guardado en Documentos`, 'success');
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'No se pudo archivar el oficio',
        'error'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleSendEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!emailLetter || !emailInput.trim()) return;
    setBusyId(emailLetter.id);
    try {
      const pdfBlob = await buildLetterPdfBlob({
        title: emailLetter.subject,
        consecutive: emailLetter.consecutive,
        category: emailLetter.category,
        bodyText: emailLetter.bodyRendered,
        commissionId: emailLetter.commissionId || undefined,
        roleTerms,
        publicCouncilors,
        commissions,
        includeQr: true,
      });
      const pdfBase64 = await blobToBase64(pdfBlob);
      await apiRequest(`/api/issued-letters/${encodeURIComponent(emailLetter.id)}/send-email`, {
        method: 'POST',
        body: {
          toEmail: emailInput.trim(),
          pdfBase64,
          fileName: `${emailLetter.consecutive}_CMJ_Flandes.pdf`,
        },
      });
      setEmailLetter(null);
      showToast('Correo enviado con oficio PDF adjunto', 'success');
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'No se pudo enviar el correo',
        'error'
      );
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/issued-letters/${encodeURIComponent(deleteTarget.id)}`, {
        method: 'DELETE',
      });
      setDeleteTarget(null);
      showToast('Registro eliminado', 'info');
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'No se pudo eliminar el registro',
        'error'
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="cmj-card p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-bold text-slate-900 dark:text-white">
            Radicador y Registro Oficial de Oficios
          </h3>
          <p className="text-xs text-slate-500">
            Consecutivos anuales automáticos (`OF-YYYY-NNN`), trazabilidad de envío y archivo directo.
          </p>
        </div>

        <ExportMenu
          formats={['xlsx', 'pdf', 'csv', 'docx', 'print']}
          label="Exportar Radicador"
          options={{
            fileType: 'Radicador-Oficios',
            reportTitle: 'Registro Oficial de Oficios Emitidos CMJ',
            moduleName: 'Plantillas de Oficios',
            generatedBy: actorName,
            columns: [
              { key: 'consecutivo', header: 'Consecutivo', type: 'text', minWidth: 16 },
              { key: 'fecha', header: 'Fecha', type: 'date', minWidth: 14 },
              { key: 'categoria', header: 'Categoría', type: 'text', minWidth: 14 },
              { key: 'asunto', header: 'Asunto', type: 'text', minWidth: 28, wrap: true },
              { key: 'destinatario', header: 'Destinatario', type: 'text', minWidth: 22 },
              { key: 'entidad', header: 'Entidad', type: 'text', minWidth: 22 },
              { key: 'estado', header: 'Estado', type: 'text', minWidth: 14 },
              { key: 'remitente', header: 'Elaboró', type: 'text', minWidth: 18 },
            ],
            rows: filtered.map((l) => ({
              consecutivo: l.consecutive,
              fecha: l.createdAt ? String(l.createdAt) : '',
              categoria: l.category,
              asunto: l.subject,
              destinatario: l.recipientName || '—',
              entidad: l.recipientEntity || '—',
              estado: ISSUED_STATUS_LABELS[l.status],
              remitente: l.senderName,
            })),
            signatures: {
              scope: 'cmj',
              roleTerms,
              publicCouncilors,
              commissions,
            },
          }}
        />
      </div>

      <DataToolbar
        search={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
        searchPlaceholder="Buscar por consecutivo OF-2026..., asunto o destinatario..."
      >
        <select
          aria-label="Filtrar por estado"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value as 'todos' | IssuedLetterStatus);
            setPage(1);
          }}
          className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs"
        >
          <option value="todos">Todos los estados</option>
          {(Object.keys(ISSUED_STATUS_LABELS) as IssuedLetterStatus[]).map((st) => (
            <option key={st} value={st}>
              {ISSUED_STATUS_LABELS[st]}
            </option>
          ))}
        </select>
      </DataToolbar>

      {paged.length === 0 ? (
        <p className="py-10 text-center text-xs text-slate-500">
          No hay oficios registrados con este filtro. Emite el primero desde la pestaña &ldquo;Redactor de Oficios&rdquo;.
        </p>
      ) : (
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {paged.map((l) => {
            const canRowManage = canManage || l.senderUid === uid;
            return (
              <div
                key={l.id}
                className="py-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono-num text-xs font-bold text-emerald-700 dark:text-emerald-400">
                      {l.consecutive}
                    </span>
                    <span className="text-[11px] font-semibold uppercase text-slate-500">
                      · {l.category} · {ISSUED_STATUS_LABELS[l.status]}
                    </span>
                  </div>
                  <p className="text-sm font-bold text-slate-900 dark:text-white truncate">
                    {l.subject}
                  </p>
                  <p className="text-[11px] text-slate-500 truncate">
                    Para: {l.recipientName || '—'}
                    {l.recipientEntity ? ` (${l.recipientEntity})` : ''} · Elaboró: {l.senderName}
                    {l.sentAt ? ` · Enviado: ${new Date(l.sentAt).toLocaleDateString('es-CO')}` : ''}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setPreviewLetter(l)}
                    className="min-h-[32px] inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-[11px] font-semibold cursor-pointer"
                  >
                    <Eye className="h-3.5 w-3.5" /> Ver
                  </button>

                  <ExportMenu
                    compact
                    formats={['pdf', 'docx']}
                    allowColumnPicker={false}
                    allowWatermarkToggle={false}
                    label="Descarga"
                    customHandlers={{
                      pdf: ({ includeQr }) =>
                        downloadLetterPdf({
                          title: l.subject,
                          consecutive: l.consecutive,
                          category: l.category,
                          bodyText: l.bodyRendered,
                          commissionId: l.commissionId || undefined,
                          roleTerms,
                          publicCouncilors,
                          commissions,
                          includeQr,
                        }),
                      docx: ({ includeQr }) =>
                        downloadLetterDocx({
                          title: l.subject,
                          consecutive: l.consecutive,
                          category: l.category,
                          bodyText: l.bodyRendered,
                          commissionId: l.commissionId || undefined,
                          roleTerms,
                          publicCouncilors,
                          commissions,
                          includeQr,
                        }),
                    }}
                  />

                  {l.documentId && onOpenDocumentBySearch ? (
                    <button
                      type="button"
                      onClick={() => onOpenDocumentBySearch(l.consecutive)}
                      className="min-h-[32px] inline-flex items-center gap-1 rounded-lg border border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-400 px-2.5 py-1 text-[11px] font-semibold cursor-pointer"
                    >
                      <FolderOpen className="h-3.5 w-3.5" /> En Documentos
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={busyId === l.id}
                      onClick={() => void handleArchivePdf(l)}
                      className="min-h-[32px] inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-[11px] font-semibold cursor-pointer"
                    >
                      <Archive className="h-3.5 w-3.5" /> Archivar PDF
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setEmailLetter(l);
                      setEmailInput(l.recipientEmail || '');
                    }}
                    className="min-h-[32px] inline-flex items-center gap-1 rounded-lg border border-blue-200 dark:border-blue-900 text-blue-700 dark:text-cyan-300 px-2.5 py-1 text-[11px] font-semibold cursor-pointer"
                  >
                    <Mail className="h-3.5 w-3.5" /> Enviar
                  </button>

                  {canRowManage && l.status === 'borrador' && (
                    <button
                      type="button"
                      disabled={busyId === l.id}
                      onClick={() => void handleStatusChange(l, 'emitido')}
                      className="min-h-[32px] inline-flex items-center gap-1 rounded-lg bg-emerald-700 text-white px-2.5 py-1 text-[11px] font-semibold cursor-pointer"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" /> Emitir oficial
                    </button>
                  )}

                  {canRowManage && l.status !== 'borrador' && (
                    <select
                      aria-label="Cambiar estado"
                      value={l.status}
                      disabled={busyId === l.id}
                      onChange={(e) =>
                        void handleStatusChange(l, e.target.value as IssuedLetterStatus)
                      }
                      className="min-h-[32px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2 text-[11px]"
                    >
                      <option value="emitido">Emitido</option>
                      <option value="enviado">Enviado</option>
                      <option value="respondido">Respondido</option>
                      <option value="anulado">Anulado</option>
                    </select>
                  )}

                  {canRowManage && (
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(l)}
                      title="Eliminar registro"
                      className="min-h-[32px] rounded-lg p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer"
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

      <ResponsiveModal
        open={Boolean(previewLetter)}
        title={previewLetter ? `${previewLetter.consecutive} — ${previewLetter.subject}` : ''}
        subtitle={previewLetter ? `Para: ${previewLetter.recipientName || '—'}` : undefined}
        maxWidthClass="sm:max-w-2xl"
        onClose={() => setPreviewLetter(null)}
      >
        {previewLetter && (
          <pre className="whitespace-pre-wrap font-sans text-xs leading-relaxed text-slate-800 dark:text-slate-200 bg-slate-50 dark:bg-slate-950 p-4 rounded-xl border border-slate-200 dark:border-slate-800">
            {previewLetter.bodyRendered}
          </pre>
        )}
      </ResponsiveModal>

      <ResponsiveModal
        open={Boolean(emailLetter)}
        title="Enviar Oficio por Correo Institucional"
        subtitle={emailLetter?.consecutive}
        maxWidthClass="sm:max-w-md"
        onClose={() => setEmailLetter(null)}
      >
        <form onSubmit={handleSendEmail} className="space-y-3 text-xs">
          <p className="text-slate-600 dark:text-slate-300">
            Se adjuntará automáticamente el oficio generado en formato PDF institucional.
          </p>
          <input
            type="email"
            required
            value={emailInput}
            onChange={(e) => setEmailInput(e.target.value)}
            placeholder="correo@entidad.gov.co"
            className="w-full min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setEmailLetter(null)}
              className="min-h-[36px] rounded-xl border border-slate-200 dark:border-slate-700 px-3 font-semibold cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={busyId !== null}
              className="min-h-[36px] inline-flex items-center gap-1 rounded-xl bg-blue-600 text-white px-4 font-semibold cursor-pointer"
            >
              <Send className="h-3.5 w-3.5" /> {busyId ? 'Enviando...' : 'Enviar correo'}
            </button>
          </div>
        </form>
      </ResponsiveModal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Eliminar registro de oficio"
        description={
          deleteTarget
            ? `¿Deseas eliminar "${deleteTarget.consecutive} — ${deleteTarget.subject}" del registro?`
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
