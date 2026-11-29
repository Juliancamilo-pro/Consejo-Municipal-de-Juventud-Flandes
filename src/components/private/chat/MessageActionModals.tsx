import React, { useEffect, useState } from 'react';
import { Flag, Loader2, Trash2 } from 'lucide-react';
import type { ChatMessage } from '../../../types/cmj';
import { ResponsiveModal } from '../../ui/DataTableUI';

export function DeleteMessageModal({
  message,
  canDeleteForEveryone,
  onDelete,
  onClose,
}: {
  message: ChatMessage | null;
  canDeleteForEveryone: boolean;
  onDelete: (messageId: string, scope: 'me' | 'everyone') => Promise<void>;
  onClose: () => void;
}) {
  const [busyScope, setBusyScope] = useState<'me' | 'everyone' | null>(null);

  if (!message) return null;

  const runDelete = async (scope: 'me' | 'everyone') => {
    setBusyScope(scope);
    try {
      await onDelete(message.id, scope);
      onClose();
    } finally {
      setBusyScope(null);
    }
  };

  return (
    <ResponsiveModal
      open={Boolean(message)}
      onClose={() => !busyScope && onClose()}
      title="¿Cómo deseas eliminar este mensaje?"
      subtitle="Elige si deseas ocultarlo solo en tu vista o retirarlo para toda la sala"
      maxWidthClass="sm:max-w-md"
    >
      <div className="space-y-2.5">
        <button
          type="button"
          disabled={Boolean(busyScope)}
          onClick={() => runDelete('me')}
          className="w-full flex items-center justify-between gap-3 rounded-xl border border-[var(--cmj-border)] bg-[var(--cmj-surface-muted)] hover:bg-slate-200/70 dark:hover:bg-slate-800 px-4 py-3 text-left cursor-pointer disabled:opacity-60"
        >
          <div>
            <p className="text-xs font-bold text-[var(--cmj-text)]">Eliminar para mí</p>
            <p className="text-[11px] text-[var(--cmj-text-muted)]">
              Solo desaparecerá de tu historial; los demás integrantes seguirán viéndolo.
            </p>
          </div>
          {busyScope === 'me' ? (
            <Loader2 className="h-4 w-4 animate-spin text-emerald-600 shrink-0" />
          ) : (
            <Trash2 className="h-4 w-4 text-[var(--cmj-text-muted)] shrink-0" />
          )}
        </button>

        {canDeleteForEveryone && (
          <button
            type="button"
            disabled={Boolean(busyScope)}
            onClick={() => runDelete('everyone')}
            className="w-full flex items-center justify-between gap-3 rounded-xl border border-rose-300 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/35 hover:bg-rose-100 dark:hover:bg-rose-950/60 px-4 py-3 text-left cursor-pointer disabled:opacity-60"
          >
            <div>
              <p className="text-xs font-bold text-rose-700 dark:text-rose-300">
                Eliminar para todos
              </p>
              <p className="text-[11px] text-rose-700/80 dark:text-rose-300/80">
                El contenido y sus adjuntos se retirarán de forma permanente para todos.
              </p>
            </div>
            {busyScope === 'everyone' ? (
              <Loader2 className="h-4 w-4 animate-spin text-rose-600 shrink-0" />
            ) : (
              <Trash2 className="h-4 w-4 text-rose-600 shrink-0" />
            )}
          </button>
        )}

        <div className="flex justify-end pt-2">
          <button
            type="button"
            disabled={Boolean(busyScope)}
            onClick={onClose}
            className="min-h-[38px] px-4 rounded-xl border border-[var(--cmj-border)] text-xs font-semibold cursor-pointer"
          >
            Cancelar
          </button>
        </div>
      </div>
    </ResponsiveModal>
  );
}

const REPORT_REASONS = [
  'Lenguaje ofensivo o falta de respeto',
  'Información confidencial expuesta',
  'Contenido fuera de lugar o spam',
  'Acoso o conducta inapropiada',
  'Otro motivo',
] as const;

export function ReportChatModal({
  open,
  roomName,
  targetMessage,
  onSubmit,
  onClose,
}: {
  open: boolean;
  roomName: string;
  targetMessage?: ChatMessage | null;
  onSubmit: (payload: {
    messageId?: string;
    reason: string;
    details: string;
  }) => Promise<void>;
  onClose: () => void;
}) {
  const [reason, setReason] = useState<string>(REPORT_REASONS[0]);
  const [details, setDetails] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!open) return;
    setReason(REPORT_REASONS[0]);
    setDetails('');
  }, [open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await onSubmit({
        messageId: targetMessage?.id,
        reason,
        details: details.trim(),
      });
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ResponsiveModal
      open={open}
      onClose={onClose}
      title={targetMessage ? 'Reportar mensaje' : `Reportar conversación: ${roomName}`}
      subtitle="La Mesa Directiva recibirá una alerta confidencial para revisar este caso"
      maxWidthClass="sm:max-w-md"
    >
      <form onSubmit={handleSubmit} className="space-y-3.5">
        {targetMessage && (
          <div className="rounded-xl border border-[var(--cmj-border)] bg-[var(--cmj-surface-muted)] p-3 text-xs">
            <p className="font-bold text-[var(--cmj-text)]">{targetMessage.senderName}</p>
            <p className="text-[11px] text-[var(--cmj-text-muted)] line-clamp-2 mt-0.5">
              {targetMessage.body || 'Archivo adjunto / contenido multimedia'}
            </p>
          </div>
        )}

        <div className="space-y-1.5">
          <label className="flex items-center gap-1.5 text-xs font-bold">
            <Flag className="h-3.5 w-3.5 text-rose-600" />
            Motivo del reporte *
          </label>
          <div className="space-y-1">
            {REPORT_REASONS.map((r) => (
              <label
                key={r}
                className={`flex items-center gap-2.5 rounded-xl border px-3 py-2 text-xs cursor-pointer transition-colors ${
                  reason === r
                    ? 'border-emerald-600 bg-emerald-50/70 dark:bg-emerald-950/35 font-semibold'
                    : 'border-[var(--cmj-border)] bg-[var(--cmj-surface-muted)]'
                }`}
              >
                <input
                  type="radio"
                  name="chat-report-reason"
                  checked={reason === r}
                  onChange={() => setReason(r)}
                  className="text-emerald-700 focus:ring-emerald-600"
                />
                <span>{r}</span>
              </label>
            ))}
          </div>
        </div>

        <div>
          <label className="block text-xs font-bold mb-1">Detalles adicionales (opcional)</label>
          <textarea
            rows={3}
            maxLength={800}
            value={details}
            onChange={(e) => setDetails(e.target.value)}
            placeholder="Describe brevemente lo sucedido..."
            className="w-full rounded-xl border border-[var(--cmj-border)] bg-[var(--cmj-surface-muted)] px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-emerald-600 resize-none"
          />
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] px-4 rounded-xl border border-[var(--cmj-border)] text-xs font-semibold cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="min-h-[40px] px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
          >
            {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Enviar reporte
          </button>
        </div>
      </form>
    </ResponsiveModal>
  );
}
