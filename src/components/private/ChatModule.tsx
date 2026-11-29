import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Loader2, MessageCircle } from 'lucide-react';
import { ApiRequestError, apiRequest } from '../../lib/apiClient';
import { useToast } from '../ToastProvider';
import type {
  ChatAttachment,
  ChatContactData,
  ChatLinkPreview,
  ChatLocationData,
  ChatMessage,
  ChatMessageKind,
  ChatPinItem,
  ChatPollData,
  ChatPollResponse,
  ChatQuickReply,
  ChatRoom,
  ChatRoomMemberSummary,
  CitizenCaseStatus,
  Commission,
  PublicCouncilor,
  RoleLabel,
  ViewOnceOpenResponse,
} from '../../types/cmj';
import { CouncilorProfileModal } from '../public/CouncilorProfileModal';
import { ConfirmDialog, ResponsiveModal } from '../ui/DataTableUI';
import { CitizenAdminModule } from './CitizenAdminModule';
import { ChatSidebar } from './chat/ChatSidebar';
import { readChatDraft } from './chat/Composer';
import { ConversationView } from './chat/ConversationView';
import { MediaViewer, type MediaCarouselItem } from './chat/MediaViewer';
import { ReportChatModal } from './chat/MessageActionModals';
import { NewChatModal } from './chat/NewChatModal';
import { NewGroupModal } from './chat/NewGroupModal';
import { RoomInfoPanel } from './chat/RoomInfoPanel';
import { ViewOnceModal, type ViewOnceModalPayload } from './chat/ViewOnceModal';

interface OutboxItem {
  localId: string;
  roomId: string;
  payload: {
    body: string;
    kind?: ChatMessageKind;
    attachments: ChatAttachment[];
    replyToId?: string;
    mentions: string[];
    viewOnce?: boolean;
    pollData?: { question: string; options: string[]; allowMultiple: boolean };
    locationData?: ChatLocationData;
    contactData?: Partial<ChatContactData> & { councilorUid: string };
    linkPreview?: ChatLinkPreview | null;
  };
  createdAt: string;
  status: 'sending' | 'failed';
}

function getOutboxStorageKey(uid: string): string {
  return `cmj_chat_outbox_${uid}`;
}

function loadOutbox(uid: string): OutboxItem[] {
  try {
    const raw = localStorage.getItem(getOutboxStorageKey(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveOutbox(uid: string, items: OutboxItem[]): void {
  try {
    if (items.length === 0) {
      localStorage.removeItem(getOutboxStorageKey(uid));
    } else {
      localStorage.setItem(getOutboxStorageKey(uid), JSON.stringify(items));
    }
  } catch {
    // ignore storage errors
  }
}

function playIncomingChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(680, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(920, ctx.currentTime + 0.08);
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.22);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.24);
    window.setTimeout(() => {
      ctx.close().catch(() => undefined);
    }, 350);
  } catch {
    // ignore audio policy restrictions
  }
}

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
  const [newGroupOpen, setNewGroupOpen] = useState(false);
  const [roomReportOpen, setRoomReportOpen] = useState(false);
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
  const [viewOnceModal, setViewOnceModal] = useState<ViewOnceModalPayload | null>(null);
  const [openingViewOnceId, setOpeningViewOnceId] = useState<string | null>(null);

  // Bloqueos y preferencias locales
  const [blockedByMe, setBlockedByMe] = useState<string[]>([]);
  const [blockedMe, setBlockedMe] = useState<string[]>([]);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(() => {
    try {
      return localStorage.getItem(`cmj_chat_sound_${uid}`) !== '0';
    } catch {
      return true;
    }
  });
  const [outbox, setOutbox] = useState<OutboxItem[]>(() => loadOutbox(uid));
  const [draftsByRoom, setDraftsByRoom] = useState<Record<string, string>>({});
  const [pendingJumpMsgId, setPendingJumpMsgId] = useState<string | null>(null);

  const lastPollIsoRef = useRef<string>('');
  const seenSentIdsRef = useRef<Set<string>>(new Set());
  const selectedRoomRef = useRef<string | null>(selectedRoomId);
  selectedRoomRef.current = selectedRoomId;
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;

  const selectedRoom = useMemo(
    () => rooms.find((r) => r.id === selectedRoomId) || null,
    [rooms, selectedRoomId]
  );

  // Cargar borradores guardados en localStorage para el sidebar
  useEffect(() => {
    const next: Record<string, string> = {};
    for (const r of rooms) {
      const d = readChatDraft(uid, r.id);
      if (d) next[r.id] = d;
    }
    setDraftsByRoom(next);
  }, [rooms, uid]);

  useEffect(() => {
    saveOutbox(uid, outbox);
  }, [uid, outbox]);

  const handleToggleSound = () => {
    setSoundEnabled((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(`cmj_chat_sound_${uid}`, next ? '1' : '0');
      } catch {
        // ignore
      }
      if (next && typeof Notification !== 'undefined' && Notification.permission === 'default') {
        Notification.requestPermission().catch(() => undefined);
      }
      return next;
    });
  };

  // Combinar mensajes del servidor + cola offline del cuarto activo
  const displayMessages = useMemo(() => {
    if (!selectedRoomId) return messages;
    const roomOutbox = outbox.filter((item) => item.roomId === selectedRoomId);
    if (roomOutbox.length === 0) return messages;
    const myCouncilor = publicCouncilors.find((c) => c.uid === uid);
    const pendingMsgs: ChatMessage[] = roomOutbox.map((item) => ({
      id: item.localId,
      clientLocalId: item.localId,
      clientStatus: item.status,
      roomId: item.roomId,
      senderUid: uid,
      senderType: 'councilor',
      senderName: myCouncilor?.fullName || 'Tú',
      senderRoleLabel: roleLabel,
      senderPhotoUrl: myCouncilor?.photoUrl,
      senderThumbUrl: myCouncilor?.photoThumbUrl,
      kind: item.payload.kind || 'text',
      body: item.payload.body,
      replyToId: item.payload.replyToId || '',
      attachments: item.payload.attachments || [],
      mentions: item.payload.mentions || [],
      reactions: [],
      isPinned: false,
      viewOnce: Boolean(item.payload.viewOnce),
      locationData: item.payload.locationData || null,
      linkPreview: item.payload.linkPreview || null,
      sentAt: item.createdAt,
      createdAt: item.createdAt,
    }));
    return [...messages, ...pendingMsgs];
  }, [messages, outbox, selectedRoomId, publicCouncilors, uid, roleLabel]);

  // Carrusel de adjuntos previsualizables (imágenes, videos, pdf) en el cuarto activo
  const roomCarouselItems = useMemo<MediaCarouselItem[]>(() => {
    const items: MediaCarouselItem[] = [];
    for (const msg of displayMessages) {
      if (msg.deletedAt || msg.viewOnce) continue;
      for (const att of msg.attachments || []) {
        if (att.kind === 'image' || att.kind === 'video' || att.kind === 'pdf') {
          items.push({
            attachment: att,
            messageId: msg.id,
            senderUid: msg.senderUid,
            senderType: msg.senderType,
            senderName: msg.senderName,
            senderRoleLabel: msg.senderRoleLabel,
          });
        }
      }
    }
    return items;
  }, [displayMessages]);

  const viewerIndex = useMemo(() => {
    if (!viewerMedia) return 0;
    const idx = roomCarouselItems.findIndex(
      (i) => i.messageId === viewerMedia.messageId && i.attachment.id === viewerMedia.attachment.id
    );
    return idx >= 0 ? idx : 0;
  }, [viewerMedia, roomCarouselItems]);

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

  const fetchBlocks = useCallback(async () => {
    try {
      const res = await apiRequest<{ blockedByMe: string[]; blockedMe: string[] }>(
        '/api/chat/blocks',
        { skipRefresh: true }
      );
      setBlockedByMe(res.blockedByMe || []);
      setBlockedMe(res.blockedMe || []);
    } catch {
      // ignore
    }
  }, []);

  const fetchRooms = useCallback(async () => {
    try {
      const data = await apiRequest<{ rooms: ChatRoom[]; unreadTotal: number }>(
        '/api/chat/rooms',
        { skipRefresh: true }
      );
      const nextRooms = data.rooms || [];
      setRooms(nextRooms);
      onUnreadTotalChange?.(data.unreadTotal || 0);

      if (!selectedRoomRef.current && nextRooms.length > 0 && window.innerWidth >= 1024) {
        const firstVisible = nextRooms.find((r) => !r.archivedAt) || nextRooms[0];
        setSelectedRoomId(firstVisible.id);
      }
    } catch {
      // Silencioso en polling
    } finally {
      setLoadingRooms(false);
    }
  }, [onUnreadTotalChange]);

  useEffect(() => {
    fetchRooms();
    fetchBlocks();
  }, [fetchRooms, fetchBlocks]);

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
            r.id === roomId
              ? { ...r, unreadCount: 0, markedUnread: false, lastReadAt: res.lastReadAt }
              : r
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
  const loadActiveRoomData = useCallback(
    async (roomId: string) => {
      setLoadingMessages(true);
      setTypingUsers([]);
      setFirstUnreadMessageId(null);
      setInfoOpen(false);
      seenSentIdsRef.current.clear();

      try {
        const [msgRes, memRes] = await Promise.all([
          apiRequest<{
            messages: ChatMessage[];
            hasMore: boolean;
            firstUnreadMessageId?: string | null;
            pins: ChatPinItem[];
            otherLastReadAt: string;
            serverTime: string;
          }>(`/api/chat/rooms/${roomId}/messages?limit=40`, { skipRefresh: true }),
          apiRequest<{ members: ChatRoomMemberSummary[] }>(
            `/api/chat/rooms/${roomId}/members`,
            { skipRefresh: true }
          ),
        ]);
        if (selectedRoomRef.current !== roomId) return;
        const loaded = msgRes.messages || [];
        setMessages(loaded);
        setHasMore(Boolean(msgRes.hasMore));
        setFirstUnreadMessageId(msgRes.firstUnreadMessageId || null);
        setPins(msgRes.pins || []);
        setOtherLastReadAt(msgRes.otherLastReadAt || '');
        lastPollIsoRef.current = msgRes.serverTime || new Date().toISOString();
        setMembers(memRes.members || []);

        const latestId = loaded.length > 0 ? loaded[loaded.length - 1].id : undefined;
        markRoomAsRead(roomId, latestId);
      } catch (err) {
        if (selectedRoomRef.current === roomId) {
          showToast(
            err instanceof Error ? err.message : 'No fue posible cargar la conversación.',
            'error'
          );
        }
      } finally {
        if (selectedRoomRef.current === roomId) {
          setLoadingMessages(false);
        }
      }
    },
    [markRoomAsRead, showToast]
  );

  useEffect(() => {
    if (!selectedRoomId) return;
    void loadActiveRoomData(selectedRoomId);
  }, [selectedRoomId, loadActiveRoomData]);

  // Saltar al mensaje seleccionado desde la búsqueda global
  useEffect(() => {
    if (!pendingJumpMsgId || loadingMessages) return;
    const id = pendingJumpMsgId;
    setPendingJumpMsgId(null);
    window.setTimeout(() => {
      const el = document.getElementById(`chat-msg-${id}`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 90);
  }, [pendingJumpMsgId, loadingMessages, messages]);

  // Flush automático de mensajes en cola offline cuando vuelve conexión
  const flushOutbox = useCallback(async () => {
    const failedOrSending = loadOutbox(uid).filter((item) => item.status === 'failed');
    if (failedOrSending.length === 0 || !navigator.onLine) return;

    for (const item of failedOrSending) {
      setOutbox((prev) =>
        prev.map((x) => (x.localId === item.localId ? { ...x, status: 'sending' } : x))
      );
      try {
        const res = await apiRequest<{ message: ChatMessage }>(
          `/api/chat/rooms/${item.roomId}/messages`,
          { method: 'POST', body: item.payload, skipRefresh: true }
        );
        setOutbox((prev) => prev.filter((x) => x.localId !== item.localId));
        if (res.message && selectedRoomRef.current === item.roomId) {
          setMessages((prev) =>
            prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]
          );
        }
        void fetchRooms();
      } catch {
        setOutbox((prev) =>
          prev.map((x) => (x.localId === item.localId ? { ...x, status: 'failed' } : x))
        );
      }
    }
  }, [uid, fetchRooms]);

  useEffect(() => {
    const onOnline = () => {
      void flushOutbox();
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [flushOutbox]);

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

      let hasNewIncoming = false;
      let newestId = '';
      let newestIncomingMsg: ChatMessage | null = null;
      setMessages((prev) => {
        const byId = new Map(prev.map((m) => [m.id, m]));
        for (const incoming of poll.messages || []) {
          if (!byId.has(incoming.id) && incoming.senderUid !== uid && !incoming.isSystem) {
            hasNewIncoming = true;
            newestId = incoming.id;
            newestIncomingMsg = incoming;
          }
          byId.set(incoming.id, incoming);
        }
        const merged = Array.from(byId.values()).map((m) => {
          const voUpdate = poll.viewOnceUpdates?.[m.id];
          const pollUpd = poll.pollUpdates?.[m.id];
          return {
            ...m,
            reactions: poll.reactionsByMessage[m.id] ?? m.reactions,
            receiptSummary: poll.receiptUpdates?.[m.id] ?? m.receiptSummary,
            pollData: pollUpd !== undefined ? pollUpd : m.pollData,
            viewOnceOpenedByMe: voUpdate ? voUpdate.openedByMe : m.viewOnceOpenedByMe,
            viewOnceOpenedAt: voUpdate ? voUpdate.openedAt : m.viewOnceOpenedAt,
            viewOnceOpenedCount: voUpdate ? voUpdate.openedCount : m.viewOnceOpenedCount,
          };
        });
        merged.sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
        return merged;
      });

      if (hasNewIncoming) {
        const activeRoomObj = rooms.find((r) => r.id === activeRoomId);
        if (soundEnabledRef.current && !activeRoomObj?.muted) {
          playIncomingChime();
          if (
            document.visibilityState === 'hidden' &&
            newestIncomingMsg &&
            typeof Notification !== 'undefined' &&
            Notification.permission === 'granted'
          ) {
            const msgObj = newestIncomingMsg as ChatMessage;
            new Notification(`${msgObj.senderName} · ${activeRoomObj?.name || 'Chat CMJ'}`, {
              body: msgObj.body || 'Envió un archivo adjunto',
            });
          }
        }
        if (document.visibilityState === 'visible') {
          markRoomAsRead(activeRoomId, newestId);
        }
      }
    } catch {
      // Silencioso en error transitorio
    }
  }, [fetchRooms, markRoomAsRead, onUnreadTotalChange, uid, rooms]);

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

  const handleSendMessage = async (payload: OutboxItem['payload']) => {
    if (!selectedRoomId) return;
    const roomId = selectedRoomId;
    const localId = `loc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const nowIso = new Date().toISOString();

    if (!navigator.onLine) {
      setOutbox((prev) => [
        ...prev,
        { localId, roomId, payload, createdAt: nowIso, status: 'failed' },
      ]);
      showToast('Sin conexión: el mensaje se guardó en la cola para reenviar.', 'info');
      return;
    }

    try {
      const res = await apiRequest<{ message: ChatMessage }>(
        `/api/chat/rooms/${roomId}/messages`,
        { method: 'POST', body: payload, skipRefresh: true }
      );
      if (res.message) {
        setMessages((prev) =>
          prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]
        );
        void fetchRooms();
      }
    } catch (err) {
      if (err instanceof ApiRequestError && err.status >= 400 && err.status < 500) {
        throw err;
      }
      setOutbox((prev) => [
        ...prev,
        { localId, roomId, payload, createdAt: nowIso, status: 'failed' },
      ]);
      showToast('Error de red al enviar. Puedes reintentar desde la burbuja.', 'error');
    }
  };

  const handleRetryOffline = async (msg: ChatMessage) => {
    const targetId = msg.clientLocalId || msg.id;
    const item = outbox.find((x) => x.localId === targetId);
    if (!item) return;
    setOutbox((prev) =>
      prev.map((x) => (x.localId === targetId ? { ...x, status: 'sending' } : x))
    );
    try {
      const res = await apiRequest<{ message: ChatMessage }>(
        `/api/chat/rooms/${item.roomId}/messages`,
        { method: 'POST', body: item.payload, skipRefresh: true }
      );
      setOutbox((prev) => prev.filter((x) => x.localId !== targetId));
      if (res.message && selectedRoomRef.current === item.roomId) {
        setMessages((prev) =>
          prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]
        );
      }
      void fetchRooms();
    } catch (err) {
      setOutbox((prev) =>
        prev.map((x) => (x.localId === targetId ? { ...x, status: 'failed' } : x))
      );
      showToast(err instanceof Error ? err.message : 'No se pudo reenviar.', 'error');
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
      void fetchRooms();
    }
  };

  const handleDeleteMessage = async (messageId: string, scope: 'me' | 'everyone' = 'everyone') => {
    try {
      const res = await apiRequest<{ ok: boolean; scope?: string; deletedAt?: string }>(
        `/api/chat/messages/${messageId}?scope=${scope}`,
        { method: 'DELETE', skipRefresh: true }
      );
      if (scope === 'me') {
        setMessages((prev) => prev.filter((m) => m.id !== messageId));
        setPins((prev) => prev.filter((p) => p.messageId !== messageId));
        showToast('Mensaje ocultado en tu historial', 'info');
      } else {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === messageId
              ? {
                  ...m,
                  deletedAt: res.deletedAt || new Date().toISOString(),
                  body: '',
                  attachments: [],
                  reactions: [],
                  pollData: null,
                  locationData: null,
                  contactData: null,
                  linkPreview: null,
                  isPinned: false,
                  isStarred: false,
                }
              : m
          )
        );
        setPins((prev) => prev.filter((p) => p.messageId !== messageId));
        setViewerMedia((prev) => (prev && prev.messageId === messageId ? null : prev));
        setFilesVersion((v) => v + 1);
        void fetchRooms();
        showToast('Mensaje eliminado para todos', 'info');
      }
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
        void fetchRooms();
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
      void fetchRooms();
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
        void runPoll();
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo actualizar mensaje fijado.', 'error');
    }
  };

  const handleToggleStar = async (message: ChatMessage) => {
    const nextStar = !message.isStarred;
    try {
      await apiRequest(`/api/chat/messages/${message.id}/star`, {
        method: nextStar ? 'POST' : 'DELETE',
        skipRefresh: true,
      });
      setMessages((prev) =>
        prev.map((m) => (m.id === message.id ? { ...m, isStarred: nextStar } : m))
      );
      showToast(nextStar ? 'Mensaje destacado' : 'Quitado de destacados', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo actualizar destacado.', 'error');
    }
  };

  const handleVotePoll = async (messageId: string, optionId: string) => {
    try {
      const res = await apiRequest<{ pollData: ChatPollData }>(
        `/api/chat/messages/${messageId}/poll/vote`,
        {
          method: 'POST',
          body: { optionId },
          skipRefresh: true,
        }
      );
      if (res.pollData) {
        setMessages((prev) =>
          prev.map((m) => (m.id === messageId ? { ...m, pollData: res.pollData } : m))
        );
      }
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo registrar el voto.', 'error');
    }
  };

  const handleMuteDuration = async (
    targetRoom: ChatRoom,
    duration: '8h' | '1w' | 'forever' | 'off'
  ) => {
    try {
      const res = await apiRequest<{ muted: boolean; mutedUntil?: string; unreadTotal: number }>(
        `/api/chat/rooms/${targetRoom.id}/mute`,
        {
          method: 'PATCH',
          body: { duration },
          skipRefresh: true,
        }
      );
      setRooms((prev) =>
        prev.map((r) =>
          r.id === targetRoom.id ? { ...r, muted: res.muted, mutedUntil: res.mutedUntil } : r
        )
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

  const handleTogglePinRoom = async (targetRoom: ChatRoom) => {
    try {
      const nextPinned = !targetRoom.pinnedAt;
      const res = await apiRequest<{ ok: boolean; pinnedAt?: string }>(
        `/api/chat/rooms/${targetRoom.id}/pin`,
        { method: 'PATCH', body: { pinned: nextPinned }, skipRefresh: true }
      );
      setRooms((prev) =>
        prev.map((r) => (r.id === targetRoom.id ? { ...r, pinnedAt: res.pinnedAt } : r))
      );
      void fetchRooms();
      showToast(nextPinned ? 'Chat fijado arriba' : 'Chat desfijado', 'info');
    } catch {
      showToast('No se pudo fijar la conversación.', 'error');
    }
  };

  const handleToggleArchiveRoom = async (targetRoom: ChatRoom) => {
    try {
      const nextArch = !targetRoom.archivedAt;
      const res = await apiRequest<{ ok: boolean; archivedAt?: string; unreadTotal: number }>(
        `/api/chat/rooms/${targetRoom.id}/archive`,
        { method: 'PATCH', body: { archived: nextArch }, skipRefresh: true }
      );
      setRooms((prev) =>
        prev.map((r) => (r.id === targetRoom.id ? { ...r, archivedAt: res.archivedAt } : r))
      );
      onUnreadTotalChange?.(res.unreadTotal);
      showToast(nextArch ? 'Conversación archivada' : 'Conversación restaurada', 'info');
    } catch {
      showToast('No se pudo archivar la conversación.', 'error');
    }
  };

  const handleMarkRoomUnread = async (targetRoom: ChatRoom) => {
    try {
      const nextUnread = !targetRoom.markedUnread;
      const res = await apiRequest<{ ok: boolean; markedUnread: boolean; unreadTotal: number }>(
        `/api/chat/rooms/${targetRoom.id}/mark-unread`,
        { method: 'POST', body: { unread: nextUnread }, skipRefresh: true }
      );
      setRooms((prev) =>
        prev.map((r) =>
          r.id === targetRoom.id ? { ...r, markedUnread: res.markedUnread } : r
        )
      );
      onUnreadTotalChange?.(res.unreadTotal);
    } catch {
      showToast('No se pudo actualizar estado de lectura.', 'error');
    }
  };

  const handleClearRoomChat = async (targetRoomId: string) => {
    try {
      const res = await apiRequest<{ ok: boolean; clearedAt: string; unreadTotal: number }>(
        `/api/chat/rooms/${targetRoomId}/clear`,
        { method: 'POST', skipRefresh: true }
      );
      if (selectedRoomId === targetRoomId) {
        setMessages([]);
        setPins([]);
      }
      onUnreadTotalChange?.(res.unreadTotal);
      void fetchRooms();
      showToast('Historial vaciado en tu vista', 'info');
    } catch {
      showToast('No fue posible vaciar la conversación.', 'error');
    }
  };

  const handleCreateGroup = async (payload: {
    name: string;
    description: string;
    memberUids: string[];
    disappearingSec: number;
  }) => {
    const res = await apiRequest<{ room: ChatRoom | null }>('/api/chat/groups', {
      method: 'POST',
      body: payload,
      skipRefresh: true,
    });
    if (res.room) {
      await fetchRooms();
      setSelectedRoomId(res.room.id);
      showToast(`Grupo «${res.room.name}» creado`, 'success');
    }
  };

  const handleJoinByCode = async (code: string) => {
    const res = await apiRequest<{ room: ChatRoom | null }>(
      `/api/chat/join/${encodeURIComponent(code)}`,
      { method: 'POST', skipRefresh: true }
    );
    if (res.room) {
      await fetchRooms();
      setSelectedRoomId(res.room.id);
      showToast(`Te uniste a «${res.room.name}»`, 'success');
    }
  };

  const handleUpdateRoomSettings = async (patch: {
    name?: string;
    description?: string;
    disappearingSec?: number;
  }) => {
    if (!selectedRoomId) return;
    const res = await apiRequest<{ room: ChatRoom | null }>(
      `/api/chat/rooms/${selectedRoomId}`,
      { method: 'PATCH', body: patch, skipRefresh: true }
    );
    if (res.room) {
      setRooms((prev) => prev.map((r) => (r.id === res.room!.id ? res.room! : r)));
      void runPoll();
      showToast('Configuración de sala actualizada', 'success');
    }
  };

  const handleRegenerateInviteCode = async (): Promise<string | null> => {
    if (!selectedRoomId) return null;
    const res = await apiRequest<{ inviteCode: string }>(
      `/api/chat/rooms/${selectedRoomId}/invite-code`,
      { method: 'POST', skipRefresh: true }
    );
    if (res.inviteCode) {
      setRooms((prev) =>
        prev.map((r) => (r.id === selectedRoomId ? { ...r, inviteCode: res.inviteCode } : r))
      );
      showToast('Código de invitación renovado', 'info');
      return res.inviteCode;
    }
    return null;
  };

  const handleAddGroupMembers = async (memberUids: string[]) => {
    if (!selectedRoomId) return;
    await apiRequest(`/api/chat/rooms/${selectedRoomId}/members`, {
      method: 'POST',
      body: { memberUids },
      skipRefresh: true,
    });
    await loadActiveRoomData(selectedRoomId);
    void fetchRooms();
    showToast('Integrantes agregados al grupo', 'success');
  };

  const handleToggleGroupMemberRole = async (targetUid: string, nextRole: 'admin' | 'member') => {
    if (!selectedRoomId) return;
    await apiRequest(`/api/chat/rooms/${selectedRoomId}/members/${targetUid}`, {
      method: 'PATCH',
      body: { role: nextRole },
      skipRefresh: true,
    });
    await loadActiveRoomData(selectedRoomId);
    showToast('Rol actualizado en el grupo', 'info');
  };

  const handleRemoveGroupMember = async (targetUid: string) => {
    if (!selectedRoomId) return;
    await apiRequest(`/api/chat/rooms/${selectedRoomId}/members/${targetUid}`, {
      method: 'DELETE',
      skipRefresh: true,
    });
    await loadActiveRoomData(selectedRoomId);
    void fetchRooms();
    showToast('Integrante retirado del grupo', 'info');
  };

  const handleLeaveGroup = async () => {
    if (!selectedRoomId) return;
    await apiRequest(`/api/chat/rooms/${selectedRoomId}/leave`, {
      method: 'POST',
      skipRefresh: true,
    });
    setInfoOpen(false);
    await fetchRooms();
    await loadActiveRoomData(selectedRoomId);
    showToast('Saliste del grupo', 'info');
  };

  const handleToggleBlockUser = async (targetUid: string, block: boolean) => {
    try {
      await apiRequest(`/api/chat/blocks/${targetUid}`, {
        method: block ? 'POST' : 'DELETE',
        skipRefresh: true,
      });
      await fetchBlocks();
      showToast(block ? 'Usuario bloqueado en chat privado' : 'Usuario desbloqueado', 'info');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo actualizar el bloqueo.', 'error');
    }
  };

  const handleReportChat = async (payload: {
    messageId?: string;
    reason: string;
    details: string;
  }) => {
    if (!selectedRoomId) return;
    await apiRequest('/api/chat/reports', {
      method: 'POST',
      body: {
        roomId: selectedRoomId,
        messageId: payload.messageId || '',
        reason: payload.reason,
        details: payload.details,
      },
      skipRefresh: true,
    });
    showToast('Reporte enviado a Mesa Directiva CMJ', 'success');
  };

  const handleCreateDirectChat = async (targetUid: string) => {
    try {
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
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo abrir el chat privado.', 'error');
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

  const handleOpenViewOnce = async (msg: ChatMessage) => {
    if (openingViewOnceId) return;
    setOpeningViewOnceId(msg.id);
    try {
      const res = await apiRequest<ViewOnceOpenResponse>(
        `/api/chat/messages/${msg.id}/view-once/open`,
        { method: 'POST', skipRefresh: true }
      );
      setMessages((prev) =>
        prev.map((m) =>
          m.id === msg.id
            ? {
                ...m,
                viewOnceOpenedByMe: true,
                viewOnceOpenedAt: res.openedAt,
                viewOnceOpenedCount: (m.viewOnceOpenedCount || 0) + 1,
              }
            : m
        )
      );
      setViewOnceModal({
        message: msg,
        body: res.body || '',
        attachments: res.attachments || [],
        mediaAccessToken: res.mediaAccessToken,
        openedAt: res.openedAt,
      });
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 410) {
        setMessages((prev) =>
          prev.map((m) => (m.id === msg.id ? { ...m, viewOnceOpenedByMe: true } : m))
        );
      }
      showToast(
        err instanceof Error ? err.message : 'Este contenido de una sola vista ya expiró.',
        'info'
      );
    } finally {
      setOpeningViewOnceId(null);
    }
  };

  const directOtherUid =
    selectedRoom?.type === 'direct' ? selectedRoom.otherMember?.uid || '' : '';
  const isDirectBlockedByMe = Boolean(directOtherUid && blockedByMe.includes(directOtherUid));
  const isDirectBlockedMe = Boolean(directOtherUid && blockedMe.includes(directOtherUid));

  return (
    <div className="cmj-card overflow-hidden h-[calc(100dvh-9.5rem)] lg:h-[calc(100dvh-7.5rem)] min-h-[480px] flex relative">
      {/* Sidebar */}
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
            draftsByRoom={draftsByRoom}
            onSelectRoom={(roomId) => setSelectedRoomId(roomId)}
            onJumpToRoomMessage={(roomId, msgId) => {
              if (roomId === selectedRoomId) {
                const el = document.getElementById(`chat-msg-${msgId}`);
                el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
              } else {
                setPendingJumpMsgId(msgId);
                setSelectedRoomId(roomId);
              }
            }}
            onOpenNewChat={() => setNewChatOpen(true)}
            onOpenNewGroup={() => setNewGroupOpen(true)}
            onTogglePinRoom={handleTogglePinRoom}
            onToggleArchiveRoom={handleToggleArchiveRoom}
            onToggleMuteRoom={(r) => handleMuteDuration(r, r.muted ? 'off' : 'forever')}
            onMarkRoomUnread={handleMarkRoomUnread}
            onClearRoomChat={(r) => handleClearRoomChat(r.id)}
            isLeadership={isLeadership}
            onOpenCitizenAdmin={() => setCitizenAdminOpen(true)}
          />
        )}
      </div>

      {/* Área central */}
      {selectedRoom ? (
        <div className="flex-1 flex min-w-0 h-full">
          <div className={`${infoOpen ? 'hidden lg:flex' : 'flex'} flex-1 min-w-0 h-full`}>
            <ConversationView
              room={selectedRoom}
              rooms={rooms}
              myUid={uid}
              canModerateGlobal={canModerate}
              messages={displayMessages}
              members={members}
              pins={pins}
              typingUsers={typingUsers}
              otherLastReadAt={otherLastReadAt}
              hasMore={hasMore}
              loadingMessages={loadingMessages}
              loadingMore={loadingMore}
              infoOpen={infoOpen}
              soundEnabled={soundEnabled}
              blockedByMe={isDirectBlockedByMe}
              blockedMe={isDirectBlockedMe}
              onToggleSound={handleToggleSound}
              onUnblockUser={
                directOtherUid ? () => handleToggleBlockUser(directOtherUid, false) : undefined
              }
              onBackMobile={() => setSelectedRoomId(null)}
              onToggleInfo={() => setInfoOpen((v) => !v)}
              onToggleMute={() =>
                handleMuteDuration(selectedRoom, selectedRoom.muted ? 'off' : 'forever')
              }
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
              onToggleStar={handleToggleStar}
              onVotePoll={handleVotePoll}
              onOpenDirectChat={handleCreateDirectChat}
              onReportChat={handleReportChat}
              onRetryOffline={handleRetryOffline}
              onDraftChange={(rId, val) => {
                setDraftsByRoom((prev) => ({ ...prev, [rId]: val }));
              }}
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
              onOpenViewOnce={handleOpenViewOnce}
              openingViewOnceId={openingViewOnceId}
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
              isBlockedByMe={isDirectBlockedByMe}
              onToggleMute={() =>
                handleMuteDuration(selectedRoom, selectedRoom.muted ? 'off' : 'forever')
              }
              onMuteDuration={(dur) => handleMuteDuration(selectedRoom, dur)}
              onUpdateRoomSettings={handleUpdateRoomSettings}
              onRegenerateInviteCode={handleRegenerateInviteCode}
              onAddMembers={handleAddGroupMembers}
              onToggleMemberRole={handleToggleGroupMemberRole}
              onRemoveMember={handleRemoveGroupMember}
              onLeaveGroup={handleLeaveGroup}
              onClearChat={() => handleClearRoomChat(selectedRoom.id)}
              onToggleBlockUser={handleToggleBlockUser}
              onOpenReportRoom={() => setRoomReportOpen(true)}
              onUnpinMessage={async (messageId) => {
                const target = messages.find((m) => m.id === messageId);
                if (target) await handleTogglePin(target);
              }}
              onUnstarMessage={async (messageId) => {
                await apiRequest(`/api/chat/messages/${messageId}/star`, {
                  method: 'DELETE',
                  skipRefresh: true,
                });
                setMessages((prev) =>
                  prev.map((m) => (m.id === messageId ? { ...m, isStarred: false } : m))
                );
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
            Selecciona una sala de comisión, el canal general, un grupo de trabajo o inicia una conversación privada 1 a 1.
          </p>
        </div>
      )}

      <NewChatModal
        open={newChatOpen}
        myUid={uid}
        onSelectCouncilor={handleCreateDirectChat}
        onClose={() => setNewChatOpen(false)}
      />

      <NewGroupModal
        open={newGroupOpen}
        myUid={uid}
        onCreateGroup={handleCreateGroup}
        onJoinByCode={handleJoinByCode}
        onClose={() => setNewGroupOpen(false)}
      />

      {selectedRoom && (
        <ReportChatModal
          open={roomReportOpen}
          roomName={selectedRoom.name}
          onSubmit={handleReportChat}
          onClose={() => setRoomReportOpen(false)}
        />
      )}

      <MediaViewer
        attachment={viewerMedia?.attachment || null}
        senderName={viewerMedia?.senderName}
        senderRoleLabel={viewerMedia?.senderRoleLabel}
        carouselItems={roomCarouselItems}
        currentIndex={viewerIndex}
        onSelectIndex={(idx) => {
          const item = roomCarouselItems[idx];
          if (item) {
            setViewerMedia({
              attachment: item.attachment,
              messageId: item.messageId,
              senderUid: item.senderUid,
              senderType: item.senderType,
              senderName: item.senderName,
              senderRoleLabel: item.senderRoleLabel as RoleLabel | 'Ciudadano',
            });
          }
        }}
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

      <ViewOnceModal data={viewOnceModal} onClose={() => setViewOnceModal(null)} />

      <ConfirmDialog
        open={Boolean(pendingAttachmentDelete)}
        title={
          pendingAttachmentDelete?.attachment.kind === 'image'
            ? '¿Eliminar esta foto?'
            : pendingAttachmentDelete?.attachment.kind === 'video'
            ? '¿Eliminar este video?'
            : pendingAttachmentDelete?.attachment.kind === 'voice'
            ? '¿Eliminar esta nota de voz?'
            : pendingAttachmentDelete?.attachment.kind === 'audio'
            ? '¿Eliminar este audio?'
            : '¿Eliminar este archivo?'
        }
        description={
          pendingAttachmentDelete
            ? `Se retirará «${pendingAttachmentDelete.attachment.fileName}» del chat para todos los integrantes.`
            : ''
        }
        confirmLabel="Eliminar"
        loading={deletingAttachmentBusy}
        onCancel={() => {
          if (!deletingAttachmentBusy && pendingAttachmentDelete) {
            pendingAttachmentDelete.resolve(false);
            setPendingAttachmentDelete(null);
          }
        }}
        onConfirm={async () => {
          if (!pendingAttachmentDelete) return;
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
      />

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

      <ResponsiveModal
        open={citizenAdminOpen && isLeadership}
        onClose={() => setCitizenAdminOpen(false)}
        title="Cuentas Ciudadanas y Configuración Legal"
        maxWidthClass="sm:max-w-5xl"
      >
        <CitizenAdminModule />
      </ResponsiveModal>
    </div>
  );
}
