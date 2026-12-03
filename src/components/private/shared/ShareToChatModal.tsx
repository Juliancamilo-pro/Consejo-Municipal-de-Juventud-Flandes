import React, { useEffect, useMemo, useState } from 'react';
import { MessageSquare, Send, Users } from 'lucide-react';
import { ApiRequestError, apiRequest } from '../../../lib/apiClient';
import type { ChatRoom, PrivateModule } from '../../../types/cmj';
import { useToast } from '../../ToastProvider';
import { ResponsiveModal } from '../../ui/DataTableUI';

export type ShareableEntityType =
  | 'idea'
  | 'encuesta'
  | 'aviso'
  | 'departamental'
  | 'plan_trabajo'
  | 'certificado';

export interface ShareToChatTarget {
  entityType: ShareableEntityType;
  entityId: string;
  title: string;
  summary?: string;
  linkModule: PrivateModule;
}

export function ShareToChatModal({
  target,
  onClose,
}: {
  target: ShareToChatTarget | null;
  onClose: () => void;
}) {
  const { showToast } = useToast();
  const [rooms, setRooms] = useState<ChatRoom[]>([]);
  const [loading, setLoading] = useState(false);
  const [selectedRoomId, setSelectedRoomId] = useState('');
  const [extraNote, setExtraNote] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!target) {
      setSelectedRoomId('');
      setExtraNote('');
      return;
    }
    let cancelled = false;
    setLoading(true);
    apiRequest<{ rooms: ChatRoom[] }>('/api/chat/rooms', { skipRefresh: true })
      .then((res) => {
        if (cancelled) return;
        const available = (res.rooms || []).filter(
          (r) =>
            !r.leftAt &&
            r.type !== 'citizen' &&
            !(r.type === 'group' && r.onlyAdminsSend && r.myRole === 'member')
        );
        setRooms(available);
        const preferred =
          available.find((r) => r.type === 'general') ||
          available[0];
        setSelectedRoomId(preferred?.id || '');
      })
      .catch((err) => {
        if (!cancelled) {
          showToast(
            err instanceof ApiRequestError ? err.message : 'No fue posible cargar las salas de chat',
            'error'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [target, showToast]);

  const orderedRooms = useMemo(() => {
    const order: Record<string, number> = { general: 0, board: 1, commission: 2, group: 3, direct: 4 };
    return [...rooms].sort((a, b) => (order[a.type] ?? 9) - (order[b.type] ?? 9));
  }, [rooms]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!target || !selectedRoomId) return;
    setSending(true);
    try {
      const composedSummary = [extraNote.trim(), target.summary?.trim()]
        .filter(Boolean)
        .join('\n')
        .slice(0, 600);

      await apiRequest('/api/chat/share-entity', {
        method: 'POST',
        body: {
          roomId: selectedRoomId,
          entityType: target.entityType,
          entityId: target.entityId,
          title: target.title,
          summary: composedSummary,
          linkModule: target.linkModule,
        },
        skipRefresh: true,
      });
      const roomName = orderedRooms.find((r) => r.id === selectedRoomId)?.name || 'Chat Interno';
      showToast(`Compartido en "${roomName}"`, 'success');
      onClose();
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'No se pudo compartir en el chat',
        'error'
      );
    } finally {
      setSending(false);
    }
  };

  return (
    <ResponsiveModal
      open={Boolean(target)}
      title="Compartir en el Chat Interno"
      subtitle={target?.title}
      maxWidthClass="sm:max-w-lg"
      onClose={onClose}
    >
      {target && (
        <form onSubmit={handleSend} className="space-y-4">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 p-3.5 space-y-1">
            <p className="text-xs font-bold text-slate-900 dark:text-white">{target.title}</p>
            {target.summary && (
              <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-3">
                {target.summary}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              Selecciona la sala o grupo de destino
            </label>
            {loading ? (
              <p className="text-xs text-slate-500 py-3">Cargando salas disponibles...</p>
            ) : orderedRooms.length === 0 ? (
              <p className="text-xs text-amber-700 dark:text-amber-300 py-2">
                No tienes salas internas disponibles para enviar este registro.
              </p>
            ) : (
              <div className="max-h-52 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 rounded-xl border border-slate-200 dark:border-slate-800">
                {orderedRooms.map((room) => {
                  const active = selectedRoomId === room.id;
                  return (
                    <label
                      key={room.id}
                      className={`flex items-center justify-between gap-3 px-3.5 py-2.5 cursor-pointer text-xs transition-colors ${
                        active
                          ? 'bg-emerald-50/90 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/40 text-slate-700 dark:text-slate-200'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 min-w-0">
                        <input
                          type="radio"
                          name="share-room"
                          checked={active}
                          onChange={() => setSelectedRoomId(room.id)}
                          className="accent-emerald-700"
                        />
                        <MessageSquare className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                        <span className="font-semibold truncate">{room.name}</span>
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono-num shrink-0">
                        <Users className="h-3 w-3" /> {room.memberCount}
                      </span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-200">
              Nota breve adicional (opcional)
            </label>
            <textarea
              rows={2}
              value={extraNote}
              onChange={(e) => setExtraNote(e.target.value)}
              placeholder="Ej: Revisar antes de la próxima sesión..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={!selectedRoomId || sending || loading}
              className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-4 py-2 text-xs font-semibold text-white cursor-pointer disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              {sending ? 'Enviando...' : 'Enviar al chat'}
            </button>
          </div>
        </form>
      )}
    </ResponsiveModal>
  );
}
