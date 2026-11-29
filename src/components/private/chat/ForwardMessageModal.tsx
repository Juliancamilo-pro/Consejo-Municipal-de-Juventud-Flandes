import React, { useState } from 'react';
import { Loader2 } from 'lucide-react';
import type { ChatMessage, ChatRoom } from '../../../types/cmj';
import { ResponsiveModal } from '../../ui/DataTableUI';

export function ForwardMessageModal({
  message,
  currentRoomId,
  rooms,
  onForward,
  onClose,
}: {
  message: ChatMessage | null;
  currentRoomId: string;
  rooms: ChatRoom[];
  onForward: (messageId: string, targetRoomId: string) => Promise<void>;
  onClose: () => void;
}) {
  const [forwardingBusy, setForwardingBusy] = useState<string | null>(null);

  return (
    <ResponsiveModal
      open={Boolean(message)}
      onClose={onClose}
      title="Reenviar mensaje a..."
      subtitle="Selecciona la sala o chat privado de destino"
      maxWidthClass="sm:max-w-sm"
    >
      <div className="max-h-[55vh] overflow-y-auto space-y-1">
        {rooms
          .filter((r) => r.id !== currentRoomId)
          .map((target) => (
            <button
              key={target.id}
              type="button"
              disabled={!message || forwardingBusy === target.id}
              onClick={async () => {
                if (!message) return;
                setForwardingBusy(target.id);
                try {
                  await onForward(message.id, target.id);
                  onClose();
                } finally {
                  setForwardingBusy(null);
                }
              }}
              className="w-full flex items-center justify-between gap-2 rounded-xl px-3 py-2.5 text-left text-xs font-semibold hover:bg-[var(--cmj-surface-muted)] cursor-pointer disabled:opacity-60"
            >
              <span className="truncate">{target.name}</span>
              {forwardingBusy === target.id && (
                <Loader2 className="h-4 w-4 animate-spin text-emerald-600 shrink-0" />
              )}
            </button>
          ))}
      </div>
    </ResponsiveModal>
  );
}
