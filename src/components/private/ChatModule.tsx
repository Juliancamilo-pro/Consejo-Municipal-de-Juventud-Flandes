import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, MessageCircle, X } from 'lucide-react';
import { apiRequest } from '../../lib/apiClient';
import { useToast } from '../ToastProvider';
import type {
  ChatAttachment,
  ChatMessage,
  ChatPinItem,
  ChatPollResponse,
  ChatQuickReply,
  ChatRoom,
  ChatRoomMemberSummary,
  CitizenCaseStatus,
  Commission,
  PublicCouncilor,
  RoleLabel,
} from '../../types/cmj';
import { CouncilorProfileModal } from '../public/CouncilorProfileModal';
import { CitizenAdminModule } from './CitizenAdminModule';
import { ChatSidebar } from './chat/ChatSidebar';
import { ConversationView } from './chat/ConversationView';
import { MediaViewer } from './chat/MediaViewer';
import { NewChatModal } from './chat/NewChatModal';
import { RoomInfoPanel } from './chat/RoomInfoPanel';

export function ChatModule({
  uid,
  roleLabel = 'Consejero',
  canModerate,
  publicCouncilors = [],
  commissions = [],
  initialRoomId,
  onClearInitialRoom,
  onUnreadTotalChange,
}: {
  uid: string;
  roleLabel?: RoleLabel;
  canModerate: boolean;
  publicCouncilors?: PublicCouncilor[];
  commissions?: Commission[];
  initialRoomId?: string | null;
  onClearInitialRoom?: () => void;
  onUnreadTotalChange?: (total: number) => void;
}) {
  const { showToast } = useToast();
  const isLeadership = ['Presidente', 'Vicepresidente', 'Secretario'].includes(roleLabel);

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
    messageId: string;
    senderUid: string;
    senderType?: 'councilor' | 'citizen';
    senderName: string;
    senderRoleLabel: RoleLabel | 'Ciudadano';
  } | null>(null);
  const [profileTargetUid, setProfileTargetUid] = useState<string | null>(null);
  const [pendingAttachmentDelete, setPendingAttachmentDelete] = useState<{
    messageId: string;
    attachment: ChatAttachment;
    resolve: (confirmed: boolean) => void;
  } | null>(null);
  const [deletingAttachmentBusy, setDeletingAttachmentBusy] = useState(false);
  const [filesVersion, setFilesVersion] = useState(0);
  const [quickReplies, setQuickReplies] = useState<ChatQuickReply[]>([]);
  const [legalNoticeChat, setLegalNoticeChat] = useState('');
  const [firstUnreadMessageId, setFirstUnreadMessageId] = useState<string | null>(null);
  const [citizenAdminOpen, setCitizenAdminOpen] = useState(false);

  const lastPollIsoRef = useRef<string>('');
  const seenSentIdsRef = useRef<Set<string>>(new Set());
  const selectedRoomRef = useRef<string | null>(selectedRoomId);
  selectedRoomRef.current = selectedRoomId;

  const selectedRoom = useMemo(
    () => rooms.find((r) => r.id === selectedRoomId) || null,
    [rooms, selectedRoomId]
  );

  const profileTargetCouncilor = useMemo<PublicCouncilor | null>(() => {
    if (!profileTargetUid) return null;
    const fromPublic = publicCouncilors.find((c) => c.uid === profileTargetUid);
    if (fromPublic) return fromPublic;

    const fromMember = members.find((m) => m.uid === profileTargetUid);
    if (fromMember) {
      return {
        id: fromMember.uid,
        uid: fromMember.uid,
        fullName: fromMember.fullName,
        roleLabel: fromMember.roleLabel,
        commissionId: fromMember.commissionId,
        commissionName: fromMember.commissionName,
        photoUrl: fromMember.photoUrl,
        photoThumbUrl: fromMember.thumbUrl,
        active: true,
        verificado: fromMember.verificado,
      };
    }

    const fromRoomOther = rooms.find((r) => r.otherMember?.uid === profileTargetUid)?.otherMember;
    if (fromRoomOther) {
      return {
        id: fromRoomOther.uid,
        uid: fromRoomOther.uid,
        fullName: fromRoomOther.fullName,
        roleLabel: fromRoomOther.roleLabel,
        commissionId: fromRoomOther.commissionId,
        commissionName: fromRoomOther.commissionName,
        photoUrl: fromRoomOther.photoUrl,
        photoThumbUrl: fromRoomOther.thumbUrl,
        active: true,
        verificado: fromRoomOther.verificado,
      };
    }

    const fromMsg = messages.find((m) => m.senderUid === profileTargetUid);
    if (
      fromMsg &&
      fromMsg.senderType !== 'citizen' &&
      fromMsg.senderRoleLabel !== 'Ciudadano'
    ) {
      return {
        id: fromMsg.senderUid,
        uid: fromMsg.senderUid,
        fullName: fromMsg.senderName,
        roleLabel: fromMsg.senderRoleLabel as RoleLabel,
        commissionId: '',
        commissionName: fromMsg.senderCommissionName || '',
        photoUrl: fromMsg.senderPhotoUrl,
        photoThumbUrl: fromMsg.senderThumbUrl,
        active: true,
        verificado: fromMsg.senderVerificado,
      };
    }

    return null;
  }, [profileTargetUid, publicCouncilors, members, rooms, messages]);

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
    apiRequest<{ quickReplies?: ChatQuickReply[]; legalNoticeChat?: string }>(
      '/api/chat/quick-replies',
      { skipRefresh: true }
    )
      .then((res) => {
        if (Array.isArray(res.quickReplies)) setQuickReplies(res.quickReplies);
        if (res.legalNoticeChat) setLegalNoticeChat(res.legalNoticeChat);
      })
      .catch(() => undefined);
  }, []);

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

  const handleMarkMessagesSeen = useCallback(async (roomId: string, messageIds: string[]) => {
    const fresh = messageIds.filter((id) => !seenSentIdsRef.current.has(id));
    if (fresh.length === 0) return;
    fresh.forEach((id) => seenSentIdsRef.current.add(id));
    try {
      await apiRequest(`/api/chat/rooms/${roomId}/seen`, {
        method: 'POST',
        body: { messageIds: fresh },
        skipRefresh: true,
      });
    } catch {
      fresh.forEach((id) => seenSentIdsRef.current.delete(id));
    }
  }, []);

  // Cargar historial y miembros al cambiar de sala
  useEffect(() => {
    if (!selectedRoomId) return;
    let active = true;
    setLoadingMessages(true);
    setTypingUsers([]);
    setFirstUnreadMessageId(null);
    setInfoOpen(false);
    seenSentIdsRef.current.clear();

    Promise.all([
      apiRequest<{
        messages: ChatMessage[];
        hasMore: boolean;
        firstUnreadMessageId?: string | null;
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
        setFirstUnreadMessageId(msgRes.firstUnreadMessageId || null);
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
          receiptSummary: poll.receiptUpdates?.[m.id] ?? m.receiptSummary,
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
      setViewerMedia((prev) => (prev && prev.messageId === messageId ? null : prev));
      setFilesVersion((v) => v + 1);
      fetchRooms();
      showToast('Mensaje eliminado del chat', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo eliminar el mensaje.', 'error');
    }
  };

  const handleDeleteAttachment = useCallback(
    async (messageId: string, attachmentId: string): Promise<boolean> => {
      try {
        const res = await apiRequest<{
          ok: boolean;
          deletedWholeMessage: boolean;
          deletedAt?: string;
          message?: ChatMessage;
        }>(`/api/chat/messages/${messageId}/attachments/${attachmentId}`, {
          method: 'DELETE',
          skipRefresh: true,
        });

        if (res.deletedWholeMessage) {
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
        } else if (res.message) {
          setMessages((prev) => prev.map((m) => (m.id === messageId ? res.message! : m)));
        }

        setViewerMedia((prev) =>
          prev && prev.messageId === messageId && prev.attachment.id === attachmentId ? null : prev
        );
        setFilesVersion((v) => v + 1);
        fetchRooms();
        showToast('Archivo eliminado del chat', 'info');
        return true;
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'No se pudo eliminar el archivo.', 'error');
        return false;
      }
    },
    [fetchRooms, showToast]
  );

  const requestConfirmDeleteAttachment = useCallback(
    (messageId: string, attachment: ChatAttachment): Promise<boolean> => {
      return new Promise((resolve) => {
        setPendingAttachmentDelete({ messageId, attachment, resolve });
      });
    },
    []
  );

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

  const handleUpdateCaseStatus = async (caseId: string, status: CitizenCaseStatus) => {
    try {
      await apiRequest(`/api/chat/citizen-cases/${caseId}/status`, {
        method: 'PATCH',
        body: { status },
        skipRefresh: true,
      });
      await fetchRooms();
      showToast('Estado del caso actualizado', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo actualizar el estado.', 'error');
    }
  };

  const handleReassignCase = async (
    caseId: string,
    target: { targetUid?: string; targetCommissionId?: string }
  ) => {
    try {
      const res = await apiRequest<{ assignedName?: string }>(
        `/api/chat/citizen-cases/${caseId}/reassign`,
        {
          method: 'PATCH',
          body: target,
          skipRefresh: true,
        }
      );
      await fetchRooms();
      showToast(`Caso reasignado a ${res.assignedName || 'destinatario'}`, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo reasignar el caso.', 'error');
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
            isLeadership={isLeadership}
            onOpenCitizenAdmin={() => setCitizenAdminOpen(true)}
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
              onDeleteAttachment={async (messageId, attachmentId) => {
                await handleDeleteAttachment(messageId, attachmentId);
              }}
              onForwardMessage={handleForwardMessage}
              onToggleReaction={handleToggleReaction}
              onTogglePin={handleTogglePin}
              onViewProfile={(targetUid) => setProfileTargetUid(targetUid)}
              onPreviewMedia={(attachment, msg) =>
                setViewerMedia({
                  attachment,
                  messageId: msg.id,
                  senderUid: msg.senderUid,
                  senderType: msg.senderType,
                  senderName: msg.senderName,
                  senderRoleLabel: msg.senderRoleLabel,
                })
              }
              onCopySuccess={() => showToast('Texto copiado al portapapeles', 'info')}
              onError={(msg) => showToast(msg, 'error')}
              firstUnreadMessageId={firstUnreadMessageId}
              quickReplies={quickReplies}
              legalNoticeChat={legalNoticeChat}
              councilors={publicCouncilors}
              commissions={commissions}
              onMarkMessagesSeen={handleMarkMessagesSeen}
              onUpdateCaseStatus={handleUpdateCaseStatus}
              onReassignCase={handleReassignCase}
            />
          </div>

          {infoOpen && (
            <RoomInfoPanel
              room={selectedRoom}
              myUid={uid}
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
              onViewProfile={(targetUid) => setProfileTargetUid(targetUid)}
              onPreviewMedia={(file) =>
                setViewerMedia({
                  attachment: file,
                  messageId: file.messageId,
                  senderUid: file.senderUid,
                  senderName: file.senderName,
                  senderRoleLabel: file.senderRoleLabel,
                })
              }
              onDeleteAttachment={requestConfirmDeleteAttachment}
              filesRefreshKey={filesVersion}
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
        senderRoleLabel={viewerMedia?.senderRoleLabel}
        canDelete={
          viewerMedia
            ? viewerMedia.senderUid === uid ||
              Boolean(selectedRoom && selectedRoom.myRole === 'admin') ||
              canModerate
            : false
        }
        onDelete={
          viewerMedia
            ? () => {
                void requestConfirmDeleteAttachment(viewerMedia.messageId, viewerMedia.attachment);
              }
            : undefined
        }
        onViewProfile={
          viewerMedia &&
          viewerMedia.senderType !== 'citizen' &&
          viewerMedia.senderRoleLabel !== 'Ciudadano'
            ? () => {
                const target = viewerMedia.senderUid;
                setViewerMedia(null);
                setProfileTargetUid(target);
              }
            : undefined
        }
        onClose={() => setViewerMedia(null)}
      />

      {pendingAttachmentDelete && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirmar eliminación de archivo"
          onClick={() => {
            if (!deletingAttachmentBusy) {
              pendingAttachmentDelete.resolve(false);
              setPendingAttachmentDelete(null);
            }
          }}
          className="fixed inset-0 z-[60] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border border-[var(--cmj-border)] bg-[var(--cmj-surface)] shadow-2xl p-5 space-y-4"
          >
            <div className="space-y-1">
              <h3 className="text-sm font-extrabold">
                {pendingAttachmentDelete.attachment.kind === 'image'
                  ? '¿Eliminar esta foto?'
                  : pendingAttachmentDelete.attachment.kind === 'video'
                  ? '¿Eliminar este video?'
                  : pendingAttachmentDelete.attachment.kind === 'voice'
                  ? '¿Eliminar esta nota de voz?'
                  : pendingAttachmentDelete.attachment.kind === 'audio'
                  ? '¿Eliminar este audio?'
                  : '¿Eliminar este archivo?'}
              </h3>
              <p className="text-xs text-[var(--cmj-text-muted)]">
                Se retirará «{pendingAttachmentDelete.attachment.fileName}» del chat para todos los integrantes.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                disabled={deletingAttachmentBusy}
                onClick={() => {
                  pendingAttachmentDelete.resolve(false);
                  setPendingAttachmentDelete(null);
                }}
                className="px-4 py-2 rounded-xl border border-[var(--cmj-border)] text-xs font-semibold hover:bg-[var(--cmj-surface-muted)] cursor-pointer disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deletingAttachmentBusy}
                onClick={async () => {
                  setDeletingAttachmentBusy(true);
                  try {
                    const ok = await handleDeleteAttachment(
                      pendingAttachmentDelete.messageId,
                      pendingAttachmentDelete.attachment.id
                    );
                    pendingAttachmentDelete.resolve(ok);
                    setPendingAttachmentDelete(null);
                  } finally {
                    setDeletingAttachmentBusy(false);
                  }
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {deletingAttachmentBusy ? 'Eliminando...' : 'Eliminar'}
              </button>
            </div>
          </div>
        </div>
      )}

      {profileTargetCouncilor && (
        <CouncilorProfileModal
          councilor={profileTargetCouncilor}
          commissions={commissions}
          initialHeartCount={0}
          initialHearted={false}
          viewerUid={uid}
          onClose={() => setProfileTargetUid(null)}
          onHeartChange={() => {}}
        />
      )}

      {citizenAdminOpen && isLeadership && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Moderación de cuentas ciudadanas"
          onClick={() => setCitizenAdminOpen(false)}
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-2 sm:p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-5xl max-h-[92dvh] overflow-y-auto rounded-3xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 sm:p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
              <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                Cuentas Ciudadanas y Configuración Legal
              </h3>
              <button
                type="button"
                onClick={() => setCitizenAdminOpen(false)}
                className="min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center hover:bg-slate-200 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <CitizenAdminModule />
          </div>
        </div>
      )}
    </div>
  );
}
