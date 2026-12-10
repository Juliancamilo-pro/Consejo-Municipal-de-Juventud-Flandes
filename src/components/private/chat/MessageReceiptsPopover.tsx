import React, { useState } from 'react';
import { Check, CheckCheck } from 'lucide-react';
import { formatMessageTime } from '../../../lib/formatters';
import type { ChatMessage } from '../../../types/cmj';

export function MessageReceiptsPopover({
  message,
  otherLastReadAt,
  emojiOnly,
}: {
  message: ChatMessage;
  otherLastReadAt: string;
  emojiOnly: boolean;
}) {
  const [receiptDetailsOpen, setReceiptDetailsOpen] = useState(false);

  const isReadByOtherFallback =
    Boolean(otherLastReadAt) &&
    !Number.isNaN(Date.parse(otherLastReadAt)) &&
    Date.parse(otherLastReadAt) >= Date.parse(message.createdAt);

  const receiptSummary = message.receiptSummary;
  const deliveryStatus =
    receiptSummary?.status || (isReadByOtherFallback ? 'seen' : 'sent');

  const receiptTooltip = (() => {
    const sentStr = formatMessageTime(receiptSummary?.sentAt || message.createdAt);
    if (deliveryStatus === 'seen') {
      const seenStr = receiptSummary?.seenAt ? formatMessageTime(receiptSummary.seenAt) : sentStr;
      return receiptSummary && receiptSummary.totalRecipients > 1
        ? `Visto por ${receiptSummary.seenCount} de ${receiptSummary.totalRecipients} · ${seenStr}`
        : `Visto · ${seenStr}`;
    }
    if (deliveryStatus === 'delivered') {
      const delStr = receiptSummary?.deliveredAt
        ? formatMessageTime(receiptSummary.deliveredAt)
        : sentStr;
      return receiptSummary && receiptSummary.totalRecipients > 1
        ? `Entregado a ${receiptSummary.deliveredCount} de ${receiptSummary.totalRecipients} · ${delStr}`
        : `Entregado · ${delStr}`;
    }
    return `Enviado · ${sentStr}`;
  })();

  return (
    <div className="relative inline-flex items-center">
      <button
        type="button"
        onClick={() => setReceiptDetailsOpen((v) => !v)}
        title={receiptTooltip}
        aria-label={receiptTooltip}
        className={`inline-flex items-center cursor-pointer rounded px-0.5 hover:bg-black/10 ${
          deliveryStatus === 'seen'
            ? emojiOnly
              ? 'text-sky-600 dark:text-sky-400'
              : 'text-[var(--cmj-accent-contrast)] font-bold'
            : deliveryStatus === 'delivered'
            ? 'opacity-90'
            : 'opacity-70'
        }`}
      >
        {deliveryStatus === 'seen' ? (
          <span className="inline-flex items-center" aria-hidden="true">
            <CheckCheck className="h-3.5 w-3.5" />
            <Check className="-ml-1.5 h-3 w-3" />
          </span>
        ) : deliveryStatus === 'delivered' ? (
          <CheckCheck className="h-3.5 w-3.5" />
        ) : (
          <Check className="h-3.5 w-3.5" />
        )}
      </button>

      {receiptDetailsOpen && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute bottom-full right-0 mb-1.5 z-40 w-64 rounded-2xl border border-[var(--cmj-border)] bg-[var(--cmj-surface)] text-[var(--cmj-text)] shadow-xl p-3 space-y-2 text-left font-sans"
        >
          <div className="flex items-center justify-between border-b border-[var(--cmj-border)] pb-1.5">
            <span className="text-[11px] font-bold">Estado de entrega</span>
            <button
              type="button"
              onClick={() => setReceiptDetailsOpen(false)}
              className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
            >
              Cerrar
            </button>
          </div>
          <div className="space-y-1 text-[11px]">
            <p className="flex justify-between">
              <span className="text-[var(--cmj-text-muted)]">Enviado:</span>
              <span className="font-mono-num font-semibold">
                {formatMessageTime(receiptSummary?.sentAt || message.createdAt)}
              </span>
            </p>
            {receiptSummary?.deliveredAt && (
              <p className="flex justify-between">
                <span className="text-[var(--cmj-text-muted)]">Entregado:</span>
                <span className="font-mono-num font-semibold">
                  {formatMessageTime(receiptSummary.deliveredAt)}
                </span>
              </p>
            )}
            {receiptSummary?.seenAt && (
              <p className="flex justify-between text-sky-600 dark:text-sky-400">
                <span>Visto:</span>
                <span className="font-mono-num font-semibold">
                  {formatMessageTime(receiptSummary.seenAt)}
                </span>
              </p>
            )}
          </div>
          {receiptSummary && receiptSummary.recipients.length > 0 && (
            <div className="max-h-32 overflow-y-auto pt-1 border-t border-[var(--cmj-border)] space-y-1">
              {receiptSummary.recipients.map((r) => (
                <div key={r.uid} className="flex items-center justify-between gap-2 text-[10px]">
                  <span className="truncate font-semibold">{r.fullName}</span>
                  <span className="shrink-0 font-mono-num text-[var(--cmj-text-muted)]">
                    {r.seenAt
                      ? `Visto ${formatMessageTime(r.seenAt)}`
                      : r.deliveredAt
                      ? `Entr. ${formatMessageTime(r.deliveredAt)}`
                      : 'Pend.'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
