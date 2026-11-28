import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, MessageCircle } from 'lucide-react';
import { apiRequest } from '../../lib/apiClient';
import { useToast } from '../ToastProvider';
import type {
  ChatAttachment,
  ChatMessage,
  ChatPinItem,
  ChatPollResponse,
  ChatRoom,
  ChatRoomMemberSummary,
} from '../../types/cmj';
import { ChatSidebar } from './chat/ChatSidebar';
import { ConversationView } from './chat/ConversationView';
import { MediaViewer } from './chat/MediaViewer';
import { NewChatModal } from './chat/NewChatModal';
import { RoomInfoPanel } from './chat/RoomInfoPanel';

export function ChatModule({
  uid,
  canModerate,
  initialRoomId,
  onClearInitialRoom,
  onUnreadTotalChange,
}: {
  uid: string;
  canModerate: boolean;
  initialRoomId?: string | null;
  onClearInitialRoom?: () => void;
  onUnreadTotalChange?: (total: number) => void;
}) {
  const { showToast } = useToast();

  const [rooms, setRooms] = useState<ChatRoom[]>([]);
  const [loadingRooms, setLoadingRooms] = useState(true);
  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(initialRoomId || null);

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [members, setMembers] = useState<ChatRoomMemberSummary[]>([]);
  const [pins, setPins] = useState<ChatPinItem[]>([]);
  const [typingUsers, setTypingUsers] = useState<Array<{ uid: string; fullName: string }>>([]);
  const [otherLastReadAt, setOtherLastReadAt] = useState('');
  const [hasMore, setHasMore] = useState(false);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);

  const [infoOpen, setInfoOpen] = useState(false);
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [viewerMedia, setViewerMedia] = useState<{
    attachment: ChatAttachment;
    senderName: string;
  } | null>(null);

  const lastPollIsoRef = useRef<string>('');
  const selectedRoomRef = useRef<string | null>(selectedRoomId);
  selectedRoomRef.current = selectedRoomId;

  const selectedRoom = useMemo(
    () => rooms.find((r) => r.id === selectedRoomId) || null,
    [rooms, selectedRoomId]
  );

  const fetchRooms = useCallback(async () => {
    try {
      const data = await apiRequest<{ rooms: ChatRoom[]; unreadTotal: number }>(
        '/api/chat/rooms',
        { skipRefresh: true }
      );
      const nextRooms = data.rooms || [];
      setRooms(nextRooms);
      onUnreadTotalChange?.(data.unreadTotal || 0);

      // En escritorio, seleccionar automáticamente la primera sala si no hay una seleccionada
      if (!selectedRoomRef.current && nextRooms.length > 0 && window.innerWidth >= 1024) {
        setSelectedRoomId(nextRooms[0].id);
      }
    } catch {
      // Silencioso en polling
    } finally {
      setLoadingRooms(false);
    }
  }, [onUnreadTotalChange]);

  useEffect(() => {
    fetchRooms();
  }, [fetchRooms]);

  useEffect(() => {
    if (initialRoomId) {
      setSelectedRoomId(initialRoomId);
      onClearInitialRoom?.();
    }
  }, [initialRoomId, onClearInitialRoom]);

  const markRoomAsRead = useCallback(
    async (roomId: string, lastReadMessageId?: string) => {
      try {
        const res = await apiRequest<{ ok: boolean; unreadTotal: number; lastReadAt: string }>(
          `/api/chat/rooms/${roomId}/read`,
          {
            method: 'POST',
            body: { lastReadMessageId },
            skipRefresh: true,
          }
        );
        setRooms((prev) =>
          prev.map((r) =>
            r.id === roomId ? { ...r, unreadCount: 0, lastReadAt: res.lastReadAt } : r
          )
        );
        if (typeof res.unreadTotal === 'number') {
          onUnreadTotalChange?.(res.unreadTotal);
        }
      } catch {
        // ignore
      }
    },
    [onUnreadTotalChange]
  );

  // Cargar historial y miembros al cambiar de sala
  useEffect(() => {
    if (!selectedRoomId) return;
    let active = true;
    setLoadingMessages(true);
    setTypingUsers([]);
    setInfoOpen(false);

    Promise.all([
      apiRequest<{
        messages: ChatMessage[];
        hasMore: boolean;
        pins: ChatPinItem[];
        otherLastReadAt: string;
        serverTime: string;
      }>(`/api/chat/rooms/${selectedRoomId}/messages?limit=40`, { skipRefresh: true }),
      apiRequest<{ members: ChatRoomMemberSummary[] }>(
        `/api/chat/rooms/${selectedRoomId}/members`,
        { skipRefresh: true }
      ),
    ])
      .then(([msgRes, memRes]) => {
        if (!active) return;
        const loaded = msgRes.messages || [];
        setMessages(loaded);
        setHasMore(Boolean(msgRes.hasMore));
        setPins(msgRes.pins || []);
        setOtherLastReadAt(msgRes.otherLastReadAt || '');
        lastPollIsoRef.current = msgRes.serverTime || new Date().toISOString();
        setMembers(memRes.members || []);

        const latestId = loaded.length > 0 ? loaded[loaded.length - 1].id : undefined;
        markRoomAsRead(selectedRoomId, latestId);
      })
      .catch((err) => {
        if (!active) return;
        showToast(
          err instanceof Error ? err.message : 'No fue posible cargar la conversación.',
          'error'
        );
      })
      .finally(() => {
        if (active) setLoadingMessages(false);
      });

    return () => {
      active = false;
    };
  }, [selectedRoomId, markRoomAsRead, showToast]);

  // Polling adaptativo inteligente (2.5s visible, 10s oculto)
  const runPoll = useCallback(async () => {
    const activeRoomId = selectedRoomRef.current;
    if (!activeRoomId) {
      await fetchRooms();
      return;
    }

    try {
      const sinceParam = lastPollIsoRef.current
        ? `?since=${encodeURIComponent(lastPollIsoRef.current)}`
        : '';
      const poll = await apiRequest<ChatPollResponse>(
        `/api/chat/rooms/${activeRoomId}/poll${sinceParam}`,
        { skipRefresh: true }
      );
      if (selectedRoomRef.current !== activeRoomId) return;

      lastPollIsoRef.current = poll.serverTime || new Date().toISOString();
      setTypingUsers(poll.typingUsers || []);
      setPins(poll.pins || []);
      setOtherLastReadAt(poll.otherLastReadAt || '');
      onUnreadTotalChange?.(poll.unreadTotal || 0);

      // Actualizar presencia de miembros
      if (poll.membersPresence) {
        setMembers((prev) =>
          prev.map((m) => {
            const p = poll.membersPresence[m.uid];
            return p ? { ...m, online: p.online, lastSeenAt: p.lastSeenAt } : m;
          })
        );
        setRooms((prev) =>
          prev.map((rm) => {
            const summary = poll.roomsSummary?.find((s) => s.id === rm.id);
            const otherPresence =
              rm.otherMember && poll.membersPresence[rm.otherMember.uid]
                ? poll.membersPresence[rm.otherMember.uid]
                : null;
            return {
              ...rm,
              unreadCount: summary ? summary.unreadCount : rm.unreadCount,
              lastMessageAt: summary ? summary.lastMessageAt : rm.lastMessageAt,
              lastMessagePreview: summary ? summary.lastMessagePreview : rm.lastMessagePreview,
              lastMessageSenderName: summary
                ? summary.lastMessageSenderName
                : rm.lastMessageSenderName,
              otherMember:
                rm.otherMember && otherPresence
                  ? {
                      ...rm.otherMember,
                      online: otherPresence.online,
                      lastSeenAt: otherPresence.lastSeenAt,
                    }
                  : rm.otherMember,
            };
          })
        );
      }

      // Mezclar deltas de mensajes + reacciones
      let hasNewIncoming = false;
      let newestId = '';
      setMessages((prev) => {
        const byId = new Map(prev.map((m) => [m.id, m]));
        for (const incoming of poll.messages || []) {
          if (!byId.has(incoming.id) && incoming.senderUid !== uid) {
            hasNewIncoming = true;
            newestId = incoming.id;
          }
          byId.set(incoming.id, incoming);
        }
        const merged = Array.from(byId.values()).map((m) => ({
          ...m,
          reactions: poll.reactionsByMessage[m.id] ?? m.reactions,
        }));
        merged.sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
        return merged;
      });

      if (hasNewIncoming && document.visibilityState === 'visible') {
        markRoomAsRead(activeRoomId, newestId);
      }
    } catch {
      // Silencioso si ocurre error transitorio de red
    }
  }, [fetchRooms, markRoomAsRead, onUnreadTotalChange, uid]);

  useEffect(() => {
    let timerId: number | null = null;
    let cancelled = false;

    const schedule = () => {
      if (cancelled) return;
      if (timerId !== null) window.clearTimeout(timerId);
      const delay = document.visibilityState === 'visible' ? 2500 : 10000;
      timerId = window.setTimeout(async () => {
        await runPoll();
        schedule();
      }, delay);
    };

    const onVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        runPoll();
        schedule();
      }
    };

    schedule();
    document.addEventListener('visibilitychange', onVisibilityOrFocus);
    window.addEventListener('focus', onVisibilityOrFocus);

    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
      document.removeEventListener('visibilitychange', onVisibilityOrFocus);
      window.removeEventListener('focus', onVisibilityOrFocus);
    };
  }, [runPoll]);

  const handleLoadOlder = async () => {
    if (!selectedRoomId || loadingMore || !hasMore || messages.length === 0) return;
    setLoadingMore(true);
    try {
      const oldestIso = messages[0].createdAt;
      const res = await apiRequest<{ messages: ChatMessage[]; hasMore: boolean }>(
        `/api/chat/rooms/${selectedRoomId}/messages?limit=40&before=${encodeURIComponent(oldestIso)}`,
        { skipRefresh: true }
      );
      setHasMore(Boolean(res.hasMore));
      setMessages((prev) => {
        const existing = new Set(prev.map((m) => m.id));
        const older = (res.messages || []).filter((m) => !existing.has(m.id));
        return [...older, ...prev];
      });
    } finally {
      setLoadingMore(false);
    }
  };

  const handleSendMessage = async (payload: {
    body: string;
    attachments: ChatAttachment[];
    replyToId?: string;
    mentions: string[];
  }) => {
    if (!selectedRoomId) return;
    const res = await apiRequest<{ message: ChatMessage }>(
      `/api/chat/rooms/${selectedRoomId}/messages`,
      {
        method: 'POST',
        body: payload,
        skipRefresh: true,
      }
    );
    if (res.message) {
      setMessages((prev) => {
        if (prev.some((m) => m.id === res.message.id)) return prev;
        return [...prev, res.message];
      });
      fetchRooms();
    }
  };

  const handleEditMessage = async (messageId: string, nextBody: string) => {
    const res = await apiRequest<{ message: ChatMessage }>(`/api/chat/messages/${messageId}`, {
      method: 'PATCH',
      body: { body: nextBody },
      skipRefresh: true,
    });
    if (res.message) {
      setMessages((prev) => prev.map((m) => (m.id === messageId ? res.message : m)));
      fetchRooms();
    }
  };

  const handleDeleteMessage = async (messageId: string) => {
    try {
      const res = await apiRequest<{ ok: boolean; deletedAt?: string }>(
        `/api/chat/messages/${messageId}`,
        { method: 'DELETE', skipRefresh: true }
      );
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId
            ? {
                ...m,
                deletedAt: res.deletedAt || new Date().toISOString(),
                body: '',
                attachments: [],
                reactions: [],
                isPinned: false,
              }
            : m
        )
      );
      setPins((prev) => prev.filter((p) => p.messageId !== messageId));
      fetchRooms();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo eliminar el mensaje.', 'error');
    }
  };

  const handleForwardMessage = async (messageId: string, targetRoomId: string) => {
    try {
      await apiRequest(`/api/chat/rooms/${targetRoomId}/messages`, {
        method: 'POST',
        body: { forwardFromMessageId: messageId },
        skipRefresh: true,
      });
      const targetName = rooms.find((r) => r.id === targetRoomId)?.name || 'la sala';
      showToast(`Mensaje reenviado a ${targetName}`, 'success');
      fetchRooms();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo reenviar el mensaje.', 'error');
    }
  };

  const handleToggleReaction = async (
    messageId: string,
    emojiKey: string,
    currentlyReacted: boolean
  ) => {
    try {
      const res = await apiRequest<{ reactions: ChatMessage['reactions'] }>(
        `/api/chat/messages/${messageId}/reactions`,
        {
          method: currentlyReacted ? 'DELETE' : 'POST',
          body: { emojiKey },
          skipRefresh: true,
        }
      );
      setMessages((prev) =>
        prev.map((m) => (m.id === messageId ? { ...m, reactions: res.reactions || [] } : m))
      );
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo actualizar reacción.', 'error');
    }
  };

  const handleTogglePin = async (message: ChatMessage) => {
    if (!selectedRoomId) return;
    try {
      if (message.isPinned) {
        await apiRequest(`/api/chat/rooms/${selectedRoomId}/pins/${message.id}`, {
          method: 'DELETE',
          skipRefresh: true,
        });
        setPins((prev) => prev.filter((p) => p.messageId !== message.id));
        setMessages((prev) =>
          prev.map((m) => (m.id === message.id ? { ...m, isPinned: false } : m))
        );
        showToast('Mensaje desfijado', 'info');
      } else {
        await apiRequest(`/api/chat/rooms/${selectedRoomId}/pins`, {
          method: 'POST',
          body: { messageId: message.id },
          skipRefresh: true,
        });
        showToast('Mensaje fijado en la conversación', 'success');
        runPoll();
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo actualizar mensaje fijado.', 'error');
    }
  };

  const handleToggleMute = async () => {
    if (!selectedRoom) return;
    try {
      const res = await apiRequest<{ muted: boolean; unreadTotal: number }>(
        `/api/chat/rooms/${selectedRoom.id}/mute`,
        {
          method: 'PATCH',
          body: { muted: !selectedRoom.muted },
          skipRefresh: true,
        }
      );
      setRooms((prev) =>
        prev.map((r) => (r.id === selectedRoom.id ? { ...r, muted: res.muted } : r))
      );
      onUnreadTotalChange?.(res.unreadTotal);
      showToast(
        res.muted ? 'Notificaciones silenciadas en esta sala' : 'Notificaciones activadas',
        'info'
      );
    } catch {
      showToast('No fue posible actualizar las notificaciones.', 'error');
    }
  };

  const handleCreateDirectChat = async (targetUid: string) => {
    const res = await apiRequest<{ room: ChatRoom | null }>('/api/chat/direct', {
      method: 'POST',
      body: { targetUid },
      skipRefresh: true,
    });
    if (res.room) {
      setRooms((prev) => {
        const exists = prev.some((r) => r.id === res.room!.id);
        return exists ? prev : [...prev, res.room!];
      });
      setSelectedRoomId(res.room.id);
    }
  };

  return (
    <div className="cmj-card overflow-hidden h-[calc(100dvh-9.5rem)] lg:h-[calc(100dvh-7.5rem)] min-h-[480px] flex relative">
      {/* Sidebar: siempre visible en desktop, o cuando no hay sala seleccionada en móvil */}
      <div
        className={`${
          selectedRoom ? 'hidden lg:block' : 'block w-full'
        } lg:w-80 shrink-0 h-full`}
      >
        {loadingRooms && rooms.length === 0 ? (
          <div className="h-full flex items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-emerald-600" />
          </div>
        ) : (
          <ChatSidebar
            rooms={rooms}
            selectedRoomId={selectedRoomId}
            onSelectRoom={(roomId) => setSelectedRoomId(roomId)}
            onOpenNewChat={() => setNewChatOpen(true)}
          />
        )}
      </div>

      {/* Área central de conversación */}
      {selectedRoom ? (
        <div className="flex-1 flex min-w-0 h-full">
          <div className={`${infoOpen ? 'hidden lg:flex' : 'flex'} flex-1 min-w-0 h-full`}>
            <ConversationView
              room={selectedRoom}
              rooms={rooms}
              myUid={uid}
              canModerateGlobal={canModerate}
              messages={messages}
              members={members}
              pins={pins}
              typingUsers={typingUsers}
              otherLastReadAt={otherLastReadAt}
              hasMore={hasMore}
              loadingMessages={loadingMessages}
              loadingMore={loadingMore}
              infoOpen={infoOpen}
              onBackMobile={() => setSelectedRoomId(null)}
              onToggleInfo={() => setInfoOpen((v) => !v)}
              onToggleMute={handleToggleMute}
              onLoadOlder={handleLoadOlder}
              onSendMessage={handleSendMessage}
              onEditMessage={handleEditMessage}
              onDeleteMessage={handleDeleteMessage}
              onForwardMessage={handleForwardMessage}
              onToggleReaction={handleToggleReaction}
              onTogglePin={handleTogglePin}
              onPreviewMedia={(attachment, senderName) =>
                setViewerMedia({ attachment, senderName })
              }
              onCopySuccess={() => showToast('Texto copiado al portapapeles', 'info')}
              onError={(msg) => showToast(msg, 'error')}
            />
          </div>

          {infoOpen && (
            <RoomInfoPanel
              room={selectedRoom}
              members={members}
              pins={pins}
              canModerate={selectedRoom.myRole === 'admin' || canModerate}
              onToggleMute={handleToggleMute}
              onUnpinMessage={async (messageId) => {
                const target = messages.find((m) => m.id === messageId);
                if (target) await handleTogglePin(target);
              }}
              onJumpToMessage={(msgId) => {
                setInfoOpen(false);
                window.setTimeout(() => {
                  const el = document.getElementById(`chat-msg-${msgId}`);
                  el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
                }, 60);
              }}
              onPreviewMedia={(attachment, senderName) =>
                setViewerMedia({ attachment, senderName })
              }
              onClose={() => setInfoOpen(false)}
            />
          )}
        </div>
      ) : (
        <div className="hidden lg:flex flex-1 flex-col items-center justify-center text-center p-8 space-y-3 bg-[var(--cmj-bg)]">
          <div className="h-14 w-14 rounded-2xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-400 flex items-center justify-center">
            <MessageCircle className="h-7 w-7" />
          </div>
          <h3 className="text-base font-extrabold text-[var(--cmj-text)]">
            Chat Interno CMJ Flandes
          </h3>
          <p className="text-xs text-[var(--cmj-text-muted)] max-w-sm">
            Selecciona una sala de comisión, el canal general o inicia una conversación privada 1 a 1.
          </p>
        </div>
      )}

      <NewChatModal
        open={newChatOpen}
        myUid={uid}
        onSelectCouncilor={handleCreateDirectChat}
        onClose={() => setNewChatOpen(false)}
      />

      <MediaViewer
        attachment={viewerMedia?.attachment || null}
        senderName={viewerMedia?.senderName}
        onClose={() => setViewerMedia(null)}
      />
    </div>
  );
}
