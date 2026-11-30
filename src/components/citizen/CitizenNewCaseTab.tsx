import React, { useState } from 'react';
import { FileText, Paperclip, Send, ShieldCheck, X } from 'lucide-react';
import { citizenApiRequest } from '../../lib/citizenApiClient';
import { formatBytes } from '../../lib/mediaProcessor';
import type {
  ChatAttachment,
  CitizenCase,
  CitizenRecipientOption,
  CitizenTargetType,
} from '../../types/cmj';
import { useToast } from '../ToastProvider';

export function CitizenNewCaseTab({
  recipients,
  onCaseCreated,
}: {
  recipients: CitizenRecipientOption[];
  onCaseCreated: (createdCaseId?: string) => Promise<void> | void;
}) {
  const { showToast } = useToast();
  const [targetType, setTargetType] = useState<CitizenTargetType>('board');
  const [targetUid, setTargetUid] = useState('');
  const [category, setCategory] = useState('Propuesta juvenil');
  const [subject, setSubject] = useState('');
  const [body, setBody] = useState('');
  const [attachments, setAttachments] = useState<ChatAttachment[]>([]);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleUploadAttachment = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (attachments.length >= 4) {
      showToast('Puedes adjuntar máximo 4 archivos por radicado.', 'error');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      showToast('El archivo no debe superar los 8 MB.', 'error');
      return;
    }
    setUploading(true);
    try {
      const base64Data = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ''));
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });
      const uploaded = await citizenApiRequest<ChatAttachment>('/api/citizen/media/upload', {
        method: 'POST',
        body: {
          fileName: file.name,
          mimeType: file.type || 'application/octet-stream',
          base64Data,
        },
      });
      setAttachments((prev) => [...prev, uploaded]);
      showToast('Archivo adjuntado', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo subir el archivo.', 'error');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (targetType === 'councilor' && !targetUid) {
      showToast('Selecciona un consejero destinatario.', 'error');
      return;
    }
    if (subject.trim().length < 3 || body.trim().length < 5) {
      showToast('Completa un asunto y descripción claros.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const res = await citizenApiRequest<{ radicado?: string; case?: CitizenCase }>(
        '/api/citizen/cases',
        {
          method: 'POST',
          body: {
            targetType,
            targetUid: targetType === 'councilor' ? targetUid : '',
            category,
            subject: subject.trim(),
            message: body.trim(),
            attachments: attachments.map((a) => ({ mediaId: a.mediaId })),
          },
        }
      );
      const radicado = res.radicado || res.case?.radicado || 'CMJ';
      showToast(`Mensaje radicado: ${radicado}`, 'success');
      setSubject('');
      setBody('');
      setAttachments([]);
      await onCaseCreated(res.case?.id);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error al radicar mensaje.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="flex-1 overflow-y-auto p-5 sm:p-7 max-w-2xl mx-auto w-full space-y-4"
    >
      <div>
        <p className="text-[11px] font-bold uppercase tracking-wider text-teal-700 dark:text-teal-400">
          Canal Directo con Seguimiento
        </p>
        <h4 className="mt-0.5 text-base font-extrabold text-slate-900 dark:text-white">
          Nuevo mensaje o propuesta ciudadana
        </h4>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Recibirás un número de radicado (CMJ-AAAA-####) y respuesta directa en tu buzón ciudadano.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-semibold mb-1.5">Dirigido a *</label>
          <select
            value={targetType === 'councilor' ? `uid:${targetUid}` : targetType}
            onChange={(e) => {
              const val = e.target.value;
              if (val === 'board' || val === 'any') {
                setTargetType(val);
                setTargetUid('');
              } else if (val.startsWith('uid:')) {
                setTargetType('councilor');
                setTargetUid(val.slice(4));
              }
            }}
            className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
          >
            <option value="board">Mesa Directiva (Presidente, Vicepresidencia y Secretaría)</option>
            <option value="any">Cualquier consejero disponible</option>
            <optgroup label="Consejero específico">
              {recipients.map((r) => (
                <option key={r.uid} value={`uid:${r.uid}`}>
                  {r.fullName} — {r.roleLabel} ({r.commissionName})
                </option>
              ))}
            </optgroup>
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold mb-1.5">Categoría *</label>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
          >
            <option>Propuesta juvenil</option>
            <option>Solicitud de documentos o información</option>
            <option>Consulta o concepto juvenil</option>
            <option>Solicitud de espacio o audiencia</option>
            <option>Veeduría o control social</option>
          </select>
        </div>
      </div>

      <div>
        <label className="block text-xs font-semibold mb-1.5">Asunto *</label>
        <input
          type="text"
          required
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
          placeholder="Resumen claro de tu propuesta o consulta"
          className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm"
        />
      </div>

      <div>
        <label className="block text-xs font-semibold mb-1.5">Mensaje *</label>
        <textarea
          rows={5}
          required
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder="Describe tu iniciativa, barrio, institución educativa o solicitud..."
          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm"
        />
      </div>

      {/* Adjuntos iniciales */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Adjuntos de soporte (opcional, máx. 4 archivos de 8 MB)
          </span>
          <label className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
            <Paperclip className="h-3.5 w-3.5" />
            {uploading ? 'Subiendo...' : 'Adjuntar foto o documento'}
            <input
              type="file"
              onChange={handleUploadAttachment}
              disabled={uploading || attachments.length >= 4}
              accept="image/jpeg,image/png,image/webp,image/gif,application/pdf,.doc,.docx,.txt"
              className="sr-only"
            />
          </label>
        </div>

        {attachments.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {attachments.map((att) => (
              <span
                key={att.id}
                className="inline-flex items-center gap-1.5 rounded-xl border border-teal-200 dark:border-teal-800 bg-teal-50/70 dark:bg-teal-950/30 px-2.5 py-1.5 text-xs font-semibold text-teal-800 dark:text-teal-300"
              >
                <FileText className="h-3.5 w-3.5 shrink-0" />
                <span className="max-w-[180px] truncate">{att.fileName}</span>
                {att.fileSize > 0 && (
                  <span className="font-mono-num text-[10px] opacity-75">
                    ({formatBytes(att.fileSize)})
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => setAttachments((p) => p.filter((x) => x.id !== att.id))}
                  aria-label={`Quitar ${att.fileName}`}
                  className="ml-0.5 text-teal-700 hover:text-rose-600 cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 px-3.5 py-2.5 text-[11px] text-slate-600 dark:text-slate-400 flex items-start gap-2">
        <ShieldCheck className="h-4 w-4 text-teal-600 shrink-0 mt-0.5" />
        <span>
          Tiempos de respuesta orientados por la Ley 1755 de 2015. Evita enviar claves o datos financieros sensibles.
        </span>
      </div>

      <button
        type="submit"
        disabled={submitting || uploading}
        className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-teal-700 hover:bg-teal-800 px-5 py-2.5 text-sm font-bold text-white disabled:opacity-60 cursor-pointer"
      >
        <Send className="h-4 w-4" />
        {submitting ? 'Radicando...' : 'Radicar mensaje ciudadano'}
      </button>
    </form>
  );
}
