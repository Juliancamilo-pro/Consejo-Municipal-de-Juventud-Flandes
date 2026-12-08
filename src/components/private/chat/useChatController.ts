import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ApiRequestError, apiRequest } from '../../../lib/apiClient';
import { processImageWithPreset } from '../../../lib/mediaProcessor';
import {
  loadChatRoomMessagesCache,
  loadChatRoomsCache,
  saveChatRoomMessagesCache,
  saveChatRoomsCache,
} from '../../../lib/offlineLiteStore';
import type {
  ChatAttachment,
  ChatContactData,
  ChatGroupCategory,
  ChatLinkPreview,
  ChatLocationData,
  ChatMeetingData,
  ChatMeetingRsvpStatus,
  ChatMessage,
  ChatMessageKind,
  ChatPinItem,
  ChatPollData,
  ChatPollResponse,
  ChatQuickReply,
  ChatRoom,
  ChatRoomMemberSummary,
  CitizenCaseStatus,
  PublicCouncilor,
  RoleLabel,
  ViewOnceOpenResponse,
} from '../../../types/cmj';
import { useToast } from '../../ToastProvider';
import { readChatDraft } from './Composer';
import { uploadChatMediaWithProgress } from './chatMediaCache';
import type { MediaCarouselItem } from './MediaViewer';
import type { ViewOnceModalPayload } from './ViewOnceModal';

export interface OutboxPayload {
  body: string;
  kind?: ChatMessageKind;
  attachments: ChatAttachment[];
  replyToId?: string;
  mentions: string[];
  mentionAll?: boolean;
  viewOnce?: boolean;
  pollData?: { question: string; options: string[]; allowMultiple: boolean };
  locationData?: ChatLocationData;
  contactData?: Partial<ChatContactData> & { councilorUid: string };
  meetingData?: Omit<ChatMeetingData, 'rsvps'>;
  linkPreview?: ChatLinkPreview | null;
}

interface OutboxItem {
  localId: string;
  roomId: string;
  payload: OutboxPayload;
  createdAt: string;
  status: 'sending' | 'queued' | 'failed';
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

export function useChatController({
  uid,
  roleLabel,
  publicCouncilors,
  initialRoomId,
  onClearInitialRoom,
  onUnreadTotalChange,
}: {
  uid: string;
  roleLabel: RoleLabel;
  publicCouncilors: PublicCouncilor[];
  initialRoomId?: string | null;
  onClearInitialRoom?: () => void;
  onUnreadTotalChange?: (total: number) => void;
}) {
  const { showToast } = useToast();

  const [rooms, setRooms] = useState<ChatRoom[]>(() => loadChatRoomsCache(uid)?.data || []);
  const [loadingRooms, setLoadingRooms] = useState(() => !(loadChatRoomsCache(uid)?.data?.length));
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

  const [viewerMedia, setViewerMedia] = useState<{
    attachment: ChatAttachment;
    messageId: string;
    senderUid: string;
    senderType?: 'councilor' | 'citizen';
    senderName: string;
    senderRoleLabel: RoleLabel | 'Ciudadano';
  } | null>(null);
  const [filesVersion, setFilesVersion] = useState(0);
  const [quickReplies, setQuickReplies] = useState<ChatQuickReply[]>([]);
  const [legalNoticeChat, setLegalNoticeChat] = useState('');
  const [firstUnreadMessageId, setFirstUnreadMessageId] = useState<string | null>(null);
  const [viewOnceModal, setViewOnceModal] = useState<ViewOnceModalPayload | null>(null);
  const [openingViewOnceId, setOpeningViewOnceId] = useState<string | null>(null);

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
  const [isOfflineMode, setIsOfflineMode] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );
  const [roomCacheSavedAt, setRoomCacheSavedAt] = useState<string | null>(null);

  const lastPollIsoRef = useRef<string>('');
  const seenSentIdsRef = useRef<Set<string>>(new Set());
  const selectedRoomRef = useRef<string | null>(selectedRoomId);
  selectedRoomRef.current = selectedRoomId;
  const roomsRef = useRef<ChatRoom[]>(rooms);
  roomsRef.current = rooms;
  const soundEnabledRef = useRef(soundEnabled);
  soundEnabledRef.current = soundEnabled;
  const lastUnreadTotalRef = useRef<number>(-1);
  const onUnreadTotalChangeRef = useRef(onUnreadTotalChange);
  onUnreadTotalChangeRef.current = onUnreadTotalChange;
  const onClearInitialRoomRef = useRef(onClearInitialRoom);
  onClearInitialRoomRef.current = onClearInitialRoom;

  const emitUnreadTotal = useCallback((total: number) => {
    if (lastUnreadTotalRef.current === total) return;
    lastUnreadTotalRef.current = total;
    onUnreadTotalChangeRef.current?.(total);
  }, []);

  const selectedRoom = useMemo(
    () => rooms.find((r) => r.id === selectedRoomId) || null,
    [rooms, selectedRoomId]
  );

  // Sync saved drafts from localStorage only when keys/values actually differ
  useEffect(() => {
    const next: Record<string, string> = {};
    for (const r of rooms) {
      const d = readChatDraft(uid, r.id);
      if (d) next[r.id] = d;
    }
    setDraftsByRoom((prev) => {
      const prevKeys = Object.keys(prev);
      const nextKeys = Object.keys(next);
      if (
        prevKeys.length === nextKeys.length &&
        nextKeys.every((k) => prev[k] === next[k])
      ) {
        return prev;
      }
      return next;
    });
  }, [rooms, uid]);

  const handleDraftChange = useCallback((roomId: string, val: string) => {
    setDraftsByRoom((prev) => {
      if ((prev[roomId] || '') === val) return prev;
      if (!val) {
        if (!(roomId in prev)) return prev;
        const copy = { ...prev };
        delete copy[roomId];
        return copy;
      }
      return { ...prev, [roomId]: val };
    });
  }, []);

  useEffect(() => {
    saveOutbox(uid, outbox);
  }, [uid, outbox]);

  const handleToggleSound = useCallback(() => {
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
  }, [uid]);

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
      meetingData: item.payload.meetingData
        ? { ...item.payload.meetingData, rsvps: {} }
        : null,
      linkPreview: item.payload.linkPreview || null,
      sentAt: item.createdAt,
      createdAt: item.createdAt,
    }));
    return [...messages, ...pendingMsgs];
  }, [messages, outbox, selectedRoomId, publicCouncilors, uid, roleLabel]);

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
      saveChatRoomsCache(uid, nextRooms);
      setIsOfflineMode(false);
      emitUnreadTotal(data.unreadTotal || 0);

      if (!selectedRoomRef.current && nextRooms.length > 0 && window.innerWidth >= 1024) {
        const firstVisible = nextRooms.find((r) => !r.archivedAt) || nextRooms[0];
        setSelectedRoomId(firstVisible.id);
      }
    } catch {
      const cached = loadChatRoomsCache(uid);
      if (cached?.data && roomsRef.current.length === 0) {
        setRooms(cached.data);
      }
      if (!navigator.onLine) setIsOfflineMode(true);
    } finally {
      setLoadingRooms(false);
    }
  }, [emitUnreadTotal, uid]);

  useEffect(() => {
    void fetchRooms();
    void fetchBlocks();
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
    if (!initialRoomId) return;
    const exactMatch = rooms.find((r) => r.id === initialRoomId);
    const commMatch = rooms.find((r) => r.type === 'commission' && r.commissionId === initialRoomId);
    const resolvedId = exactMatch?.id || commMatch?.id || initialRoomId;
    setSelectedRoomId(resolvedId);
    if (exactMatch || commMatch || rooms.length > 0) {
      onClearInitialRoomRef.current?.();
    }
  }, [initialRoomId, rooms]);

  const markRoomAsRead = useCallback(
    async (roomId: string, lastReadMessageId?: string) => {
      try {
        const res = await apiRequest<{ ok: boolean; unreadTotal: number; lastReadAt: string }>(
          `/api/chat/rooms/${roomId}/read`,
          { method: 'POST', body: { lastReadMessageId }, skipRefresh: true }
        );
        setRooms((prev) =>
          prev.map((r) =>
            r.id === roomId
              ? { ...r, unreadCount: 0, markedUnread: false, lastReadAt: res.lastReadAt }
              : r
          )
        );
        if (typeof res.unreadTotal === 'number') {
          emitUnreadTotal(res.unreadTotal);
        }
      } catch {
        // ignore
      }
    },
    [emitUnreadTotal]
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

  const loadActiveRoomData = useCallback(
    async (roomId: string) => {
      const cached = loadChatRoomMessagesCache(uid, roomId);
      if (cached?.data) {
        setMessages(cached.data.messages || []);
        setMembers(cached.data.members || []);
        setPins(cached.data.pins || []);
        setRoomCacheSavedAt(cached.savedAt);
        setLoadingMessages(false);
      } else {
        setLoadingMessages(true);
        setRoomCacheSavedAt(null);
      }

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
        const loadedMembers = memRes.members || [];
        const loadedPins = msgRes.pins || [];

        setMessages(loaded);
        setHasMore(Boolean(msgRes.hasMore));
        setFirstUnreadMessageId(msgRes.firstUnreadMessageId || null);
        setPins(loadedPins);
        setOtherLastReadAt(msgRes.otherLastReadAt || '');
        lastPollIsoRef.current = msgRes.serverTime || new Date().toISOString();
        setMembers(loadedMembers);
        setIsOfflineMode(false);
        setRoomCacheSavedAt(new Date().toISOString());

        saveChatRoomMessagesCache(uid, roomId, {
          messages: loaded,
          members: loadedMembers,
          pins: loadedPins,
        });

        const latestId = loaded.length > 0 ? loaded[loaded.length - 1].id : undefined;
        void markRoomAsRead(roomId, latestId);
      } catch (err) {
        if (selectedRoomRef.current === roomId) {
          if (!navigator.onLine || cached?.data) {
            setIsOfflineMode(true);
            if (!cached?.data) {
              showToast('Sin conexión y sin historial guardado para esta sala.', 'info');
            }
          } else {
            showToast(
              err instanceof Error ? err.message : 'No fue posible cargar la conversación.',
              'error'
            );
          }
        }
      } finally {
        if (selectedRoomRef.current === roomId) {
          setLoadingMessages(false);
        }
      }
    },
    [markRoomAsRead, showToast, uid]
  );

  useEffect(() => {
    if (!selectedRoomId) return;
    void loadActiveRoomData(selectedRoomId);
  }, [selectedRoomId, loadActiveRoomData]);

  // Mantener copia local actualizada de la sala activa para consulta offline instantánea
  useEffect(() => {
    if (!selectedRoomId || loadingMessages || isOfflineMode) return;
    if (messages.length === 0 && members.length === 0) return;
    saveChatRoomMessagesCache(uid, selectedRoomId, { messages, members, pins });
  }, [selectedRoomId, messages, members, pins, loadingMessages, isOfflineMode, uid]);

  useEffect(() => {
    if (!pendingJumpMsgId || loadingMessages) return;
    const id = pendingJumpMsgId;
    setPendingJumpMsgId(null);
    window.setTimeout(() => {
      const el = document.getElementById(`chat-msg-${id}`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 90);
  }, [pendingJumpMsgId, loadingMessages, messages]);

  const flushOutbox = useCallback(async () => {
    const pendingItems = loadOutbox(uid).filter(
      (item) => item.status === 'queued' || item.status === 'failed'
    );
    if (pendingItems.length === 0 || !navigator.onLine) return;

    let sentCount = 0;
    for (const item of pendingItems) {
      setOutbox((prev) =>
        prev.map((x) => (x.localId === item.localId ? { ...x, status: 'sending' } : x))
      );
      try {
        const res = await apiRequest<{ message: ChatMessage }>(
          `/api/chat/rooms/${item.roomId}/messages`,
          { method: 'POST', body: item.payload, skipRefresh: true }
        );
        sentCount += 1;
        setOutbox((prev) => prev.filter((x) => x.localId !== item.localId));
        if (res.message && selectedRoomRef.current === item.roomId) {
          setMessages((prev) =>
            prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]
          );
        }
        void fetchRooms();
      } catch {
        const nextStatus: OutboxItem['status'] = !navigator.onLine ? 'queued' : 'failed';
        setOutbox((prev) =>
          prev.map((x) => (x.localId === item.localId ? { ...x, status: nextStatus } : x))
        );
      }
    }
    if (sentCount > 0) {
      showToast(
        sentCount === 1
          ? 'Mensaje en cola enviado al restablecer la conexión.'
          : `${sentCount} mensajes en cola enviados al restablecer la conexión.`,
        'success'
      );
    }
  }, [uid, fetchRooms, showToast]);

  useEffect(() => {
    const onOnline = () => {
      setIsOfflineMode(false);
      void flushOutbox();
      void fetchRooms();
    };
    const onOffline = () => {
      setIsOfflineMode(true);
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    if (navigator.onLine) {
      void flushOutbox();
    }
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [flushOutbox, fetchRooms]);

  // Poll loop stabilized via refs — never triggers effect teardown on rooms/messages state changes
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
      setIsOfflineMode(false);
      setTypingUsers(poll.typingUsers || []);
      setPins(poll.pins || []);
      setOtherLastReadAt(poll.otherLastReadAt || '');
      emitUnreadTotal(poll.unreadTotal || 0);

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
        const hasNewMsgs = (poll.messages || []).length > 0;
        const hasReactionOrReceiptUpdates =
          Object.keys(poll.reactionsByMessage || {}).length > 0 ||
          Object.keys(poll.receiptUpdates || {}).length > 0 ||
          Object.keys(poll.pollUpdates || {}).length > 0 ||
          Object.keys(poll.meetingUpdates || {}).length > 0 ||
          Object.keys(poll.viewOnceUpdates || {}).length > 0;

        if (!hasNewMsgs && !hasReactionOrReceiptUpdates) return prev;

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
          const meetingUpd = poll.meetingUpdates?.[m.id];
          return {
            ...m,
            reactions: poll.reactionsByMessage[m.id] ?? m.reactions,
            receiptSummary: poll.receiptUpdates?.[m.id] ?? m.receiptSummary,
            pollData: pollUpd !== undefined ? pollUpd : m.pollData,
            meetingData: meetingUpd !== undefined ? meetingUpd : m.meetingData,
            viewOnceOpenedByMe: voUpdate ? voUpdate.openedByMe : m.viewOnceOpenedByMe,
            viewOnceOpenedAt: voUpdate ? voUpdate.openedAt : m.viewOnceOpenedAt,
            viewOnceOpenedCount: voUpdate ? voUpdate.openedCount : m.viewOnceOpenedCount,
          };
        });
        merged.sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt));
        return merged;
      });

      if (hasNewIncoming) {
        const activeRoomObj = roomsRef.current.find((r) => r.id === activeRoomId);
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
          void markRoomAsRead(activeRoomId, newestId);
        }
      }
    } catch {
      // silent during transient poll error
    }
  }, [fetchRooms, markRoomAsRead, emitUnreadTotal, uid]);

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
        void runPoll();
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

  const handleLoadOlder = useCallback(async () => {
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
  }, [selectedRoomId, loadingMore, hasMore, messages]);

  const handleSendMessage = useCallback(
    async (payload: OutboxPayload) => {
      const roomId = selectedRoomRef.current;
      if (!roomId) return;
      const localId = `loc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      const nowIso = new Date().toISOString();

      if (!navigator.onLine) {
        setIsOfflineMode(true);
        setOutbox((prev) => [
          ...prev,
          { localId, roomId, payload, createdAt: nowIso, status: 'queued' },
        ]);
        showToast('Sin conexión: tu mensaje quedó en cola y se enviará al conectar.', 'info');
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
        const queuedOffline = !navigator.onLine || (err instanceof ApiRequestError && err.status === 0);
        if (queuedOffline) setIsOfflineMode(true);
        setOutbox((prev) => [
          ...prev,
          {
            localId,
            roomId,
            payload,
            createdAt: nowIso,
            status: queuedOffline ? 'queued' : 'failed',
          },
        ]);
        showToast(
          queuedOffline
            ? 'Sin conexión: tu mensaje quedó en cola y se enviará al conectar.'
            : 'Error de red al enviar. Puedes reintentar desde la burbuja.',
          queuedOffline ? 'info' : 'error'
        );
      }
    },
    [fetchRooms, showToast]
  );

  const handleRetryOffline = useCallback(
    async (msg: ChatMessage) => {
      const targetId = msg.clientLocalId || msg.id;
      const item = outbox.find((x) => x.localId === targetId);
      if (!item) return;
      if (!navigator.onLine) {
        showToast('Aún no hay conexión. Se enviará automáticamente al volver internet.', 'info');
        return;
      }
      setOutbox((prev) =>
        prev.map((x) => (x.localId === targetId ? { ...x, status: 'sending' } : x))
      );
      try {
        const res = await apiRequest<{ message: ChatMessage }>(
          `/api/chat/rooms/${item.roomId}/messages`,
          { method: 'POST', body: item.payload, skipRefresh: true }
        );
        setOutbox((prev) => prev.filter((x) => x.localId !== targetId));
        setIsOfflineMode(false);
        if (res.message && selectedRoomRef.current === item.roomId) {
          setMessages((prev) =>
            prev.some((m) => m.id === res.message.id) ? prev : [...prev, res.message]
          );
        }
        void fetchRooms();
      } catch (err) {
        setOutbox((prev) =>
          prev.map((x) =>
            x.localId === targetId ? { ...x, status: !navigator.onLine ? 'queued' : 'failed' } : x
          )
        );
        showToast(err instanceof Error ? err.message : 'No se pudo reenviar.', 'error');
      }
    },
    [outbox, fetchRooms, showToast]
  );

  const handleEditMessage = useCallback(
    async (messageId: string, nextBody: string) => {
      const res = await apiRequest<{ message: ChatMessage }>(`/api/chat/messages/${messageId}`, {
        method: 'PATCH',
        body: { body: nextBody },
        skipRefresh: true,
      });
      if (res.message) {
        setMessages((prev) => prev.map((m) => (m.id === messageId ? res.message : m)));
        void fetchRooms();
      }
    },
    [fetchRooms]
  );

  const handleDeleteMessage = useCallback(
    async (messageId: string, scope: 'me' | 'everyone' = 'everyone') => {
      try {
        const res = await apiRequest<{ ok: boolean; deletedAt?: string }>(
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
    },
    [fetchRooms, showToast]
  );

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

  const handleForwardMessage = useCallback(
    async (messageId: string, targetRoomId: string) => {
      try {
        await apiRequest(`/api/chat/rooms/${targetRoomId}/messages`, {
          method: 'POST',
          body: { forwardFromMessageId: messageId },
          skipRefresh: true,
        });
        const targetName = roomsRef.current.find((r) => r.id === targetRoomId)?.name || 'la sala';
        showToast(`Mensaje reenviado a ${targetName}`, 'success');
        void fetchRooms();
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'No se pudo reenviar el mensaje.', 'error');
      }
    },
    [fetchRooms, showToast]
  );

  const handleToggleReaction = useCallback(
    async (messageId: string, emojiKey: string, currentlyReacted: boolean) => {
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
    },
    [showToast]
  );

  const handleTogglePin = useCallback(
    async (message: ChatMessage) => {
      const roomId = selectedRoomRef.current;
      if (!roomId) return;
      try {
        if (message.isPinned) {
          await apiRequest(`/api/chat/rooms/${roomId}/pins/${message.id}`, {
            method: 'DELETE',
            skipRefresh: true,
          });
          setPins((prev) => prev.filter((p) => p.messageId !== message.id));
          setMessages((prev) =>
            prev.map((m) => (m.id === message.id ? { ...m, isPinned: false } : m))
          );
          showToast('Mensaje desfijado', 'info');
        } else {
          await apiRequest(`/api/chat/rooms/${roomId}/pins`, {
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
    },
    [runPoll, showToast]
  );

  const handleToggleStar = useCallback(
    async (message: ChatMessage) => {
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
    },
    [showToast]
  );

  const handleVotePoll = useCallback(
    async (messageId: string, optionId: string) => {
      try {
        const res = await apiRequest<{ pollData: ChatPollData }>(
          `/api/chat/messages/${messageId}/poll/vote`,
          { method: 'POST', body: { optionId }, skipRefresh: true }
        );
        if (res.pollData) {
          setMessages((prev) =>
            prev.map((m) => (m.id === messageId ? { ...m, pollData: res.pollData } : m))
          );
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'No se pudo registrar el voto.', 'error');
      }
    },
    [showToast]
  );

  const handleClosePoll = useCallback(
    async (messageId: string) => {
      try {
        const res = await apiRequest<{ pollData: ChatPollData }>(
          `/api/chat/messages/${messageId}/poll/close`,
          { method: 'POST', skipRefresh: true }
        );
        if (res.pollData) {
          setMessages((prev) =>
            prev.map((m) => (m.id === messageId ? { ...m, pollData: res.pollData } : m))
          );
          showToast('Encuesta cerrada', 'info');
        }
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'No fue posible cerrar la encuesta.', 'error');
      }
    },
    [showToast]
  );

  const handleRsvpMeeting = useCallback(
    async (messageId: string, status: ChatMeetingRsvpStatus) => {
      try {
        const res = await apiRequest<{ meetingData: ChatMeetingData }>(
          `/api/chat/messages/${messageId}/meeting/rsvp`,
          { method: 'POST', body: { status }, skipRefresh: true }
        );
        if (res.meetingData) {
          setMessages((prev) =>
            prev.map((m) => (m.id === messageId ? { ...m, meetingData: res.meetingData } : m))
          );
          showToast(
            status === 'asistire'
              ? 'Asistencia confirmada a la convocatoria'
              : status === 'no_puedo'
              ? 'Registraste que no podrás asistir'
              : 'Asistencia marcada como pendiente',
            'success'
          );
        }
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : 'No fue posible registrar tu asistencia.',
          'error'
        );
      }
    },
    [showToast]
  );

  const handleMuteDuration = useCallback(
    async (targetRoom: ChatRoom, duration: '8h' | '1w' | 'forever' | 'off') => {
      try {
        const res = await apiRequest<{ muted: boolean; mutedUntil?: string; unreadTotal: number }>(
          `/api/chat/rooms/${targetRoom.id}/mute`,
          { method: 'PATCH', body: { duration }, skipRefresh: true }
        );
        setRooms((prev) =>
          prev.map((r) =>
            r.id === targetRoom.id ? { ...r, muted: res.muted, mutedUntil: res.mutedUntil } : r
          )
        );
        emitUnreadTotal(res.unreadTotal);
        showToast(
          res.muted ? 'Notificaciones silenciadas en esta sala' : 'Notificaciones activadas',
          'info'
        );
      } catch {
        showToast('No fue posible actualizar las notificaciones.', 'error');
      }
    },
    [emitUnreadTotal, showToast]
  );

  const handleTogglePinRoom = useCallback(
    async (targetRoom: ChatRoom) => {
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
    },
    [fetchRooms, showToast]
  );

  const handleToggleArchiveRoom = useCallback(
    async (targetRoom: ChatRoom) => {
      try {
        const nextArch = !targetRoom.archivedAt;
        const res = await apiRequest<{ ok: boolean; archivedAt?: string; unreadTotal: number }>(
          `/api/chat/rooms/${targetRoom.id}/archive`,
          { method: 'PATCH', body: { archived: nextArch }, skipRefresh: true }
        );
        setRooms((prev) =>
          prev.map((r) => (r.id === targetRoom.id ? { ...r, archivedAt: res.archivedAt } : r))
        );
        emitUnreadTotal(res.unreadTotal);
        showToast(nextArch ? 'Conversación archivada' : 'Conversación restaurada', 'info');
      } catch {
        showToast('No se pudo archivar la conversación.', 'error');
      }
    },
    [emitUnreadTotal, showToast]
  );

  const handleMarkRoomUnread = useCallback(
    async (targetRoom: ChatRoom) => {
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
        emitUnreadTotal(res.unreadTotal);
      } catch {
        showToast('No se pudo actualizar estado de lectura.', 'error');
      }
    },
    [emitUnreadTotal, showToast]
  );

  const handleClearRoomChat = useCallback(
    async (targetRoomId: string) => {
      try {
        const res = await apiRequest<{ ok: boolean; unreadTotal: number }>(
          `/api/chat/rooms/${targetRoomId}/clear`,
          { method: 'POST', skipRefresh: true }
        );
        if (selectedRoomRef.current === targetRoomId) {
          setMessages([]);
          setPins([]);
        }
        emitUnreadTotal(res.unreadTotal);
        void fetchRooms();
        showToast('Historial vaciado en tu vista', 'info');
      } catch {
        showToast('No fue posible vaciar la conversación.', 'error');
      }
    },
    [emitUnreadTotal, fetchRooms, showToast]
  );

  const handleCreateGroup = useCallback(
    async (payload: {
      name: string;
      description: string;
      memberUids: string[];
      disappearingSec: number;
      groupCategory: ChatGroupCategory;
      onlyAdminsSend: boolean;
      onlyAdminsEditInfo: boolean;
      requireApproval: boolean;
      photoFile?: File | null;
    }) => {
      const { photoFile, ...body } = payload;
      const res = await apiRequest<{ room: ChatRoom | null }>('/api/chat/groups', {
        method: 'POST',
        body,
        skipRefresh: true,
      });
      if (res.room) {
        if (photoFile) {
          try {
            const processed = await processImageWithPreset(photoFile, 'profile');
            const uploaded = await uploadChatMediaWithProgress({
              roomId: res.room.id,
              blob: processed.blob,
              fileName: processed.fileName,
              mimeType: processed.mimeType,
              kind: 'image',
              width: processed.width,
              height: processed.height,
            });
            await apiRequest(`/api/chat/rooms/${res.room.id}`, {
              method: 'PATCH',
              body: { photoUrl: uploaded.url },
              skipRefresh: true,
            });
          } catch {
            // group created even if avatar upload failed
          }
        }
        await fetchRooms();
        setSelectedRoomId(res.room.id);
        showToast(`Grupo «${res.room.name}» creado`, 'success');
      }
    },
    [fetchRooms, showToast]
  );

  const handleJoinByCode = useCallback(
    async (code: string): Promise<{ pendingApproval?: boolean; roomName?: string }> => {
      const res = await apiRequest<{
        room?: ChatRoom | null;
        pendingApproval?: boolean;
        roomName?: string;
      }>(`/api/chat/join/${encodeURIComponent(code)}`, { method: 'POST', skipRefresh: true });
      if (res.pendingApproval) {
        showToast(
          `Solicitud enviada a los administradores de «${res.roomName || 'grupo'}».`,
          'info'
        );
        return { pendingApproval: true, roomName: res.roomName };
      }
      if (res.room) {
        await fetchRooms();
        setSelectedRoomId(res.room.id);
        showToast(`Te uniste a «${res.room.name}»`, 'success');
      }
      return { pendingApproval: false, roomName: res.room?.name };
    },
    [fetchRooms, showToast]
  );

  const handleUpdateRoomSettings = useCallback(
    async (patch: {
      name?: string;
      description?: string;
      photoUrl?: string;
      disappearingSec?: number;
      groupCategory?: ChatGroupCategory;
      onlyAdminsSend?: boolean;
      onlyAdminsEditInfo?: boolean;
      requireApproval?: boolean;
    }) => {
      const roomId = selectedRoomRef.current;
      if (!roomId) return;
      const res = await apiRequest<{ room: ChatRoom | null }>(`/api/chat/rooms/${roomId}`, {
        method: 'PATCH',
        body: patch,
        skipRefresh: true,
      });
      if (res.room) {
        setRooms((prev) => prev.map((r) => (r.id === res.room!.id ? res.room! : r)));
        void runPoll();
        showToast('Configuración de sala actualizada', 'success');
      }
    },
    [runPoll, showToast]
  );

  const handleRegenerateInviteCode = useCallback(async (): Promise<string | null> => {
    const roomId = selectedRoomRef.current;
    if (!roomId) return null;
    const res = await apiRequest<{ inviteCode: string }>(
      `/api/chat/rooms/${roomId}/invite-code`,
      { method: 'POST', skipRefresh: true }
    );
    if (res.inviteCode) {
      setRooms((prev) =>
        prev.map((r) =>
          r.id === roomId ? { ...r, inviteCode: res.inviteCode, inviteRevoked: false } : r
        )
      );
      showToast('Código de invitación renovado', 'info');
      return res.inviteCode;
    }
    return null;
  }, [showToast]);

  const handleRevokeInvite = useCallback(
    async (revoked: boolean) => {
      const roomId = selectedRoomRef.current;
      if (!roomId) return;
      const res = await apiRequest<{ inviteRevoked: boolean; inviteCode?: string }>(
        `/api/chat/rooms/${roomId}/invite-revoke`,
        { method: 'POST', body: { revoked }, skipRefresh: true }
      );
      setRooms((prev) =>
        prev.map((r) =>
          r.id === roomId
            ? {
                ...r,
                inviteRevoked: res.inviteRevoked,
                inviteCode: res.inviteCode !== undefined ? res.inviteCode : r.inviteCode,
              }
            : r
        )
      );
      showToast(
        res.inviteRevoked ? 'Enlace de invitación revocado' : 'Enlace de invitación reactivado',
        'info'
      );
    },
    [showToast]
  );

  const handleAddGroupMembers = useCallback(
    async (memberUids: string[]) => {
      const roomId = selectedRoomRef.current;
      if (!roomId) return;
      await apiRequest(`/api/chat/rooms/${roomId}/members`, {
        method: 'POST',
        body: { memberUids },
        skipRefresh: true,
      });
      await loadActiveRoomData(roomId);
      void fetchRooms();
      showToast('Integrantes agregados al grupo', 'success');
    },
    [loadActiveRoomData, fetchRooms, showToast]
  );

  const handleToggleGroupMemberRole = useCallback(
    async (targetUid: string, nextRole: 'admin' | 'member') => {
      const roomId = selectedRoomRef.current;
      if (!roomId) return;
      await apiRequest(`/api/chat/rooms/${roomId}/members/${targetUid}`, {
        method: 'PATCH',
        body: { role: nextRole },
        skipRefresh: true,
      });
      await loadActiveRoomData(roomId);
      showToast('Rol actualizado en el grupo', 'info');
    },
    [loadActiveRoomData, showToast]
  );

  const handleTransferOwner = useCallback(
    async (targetUid: string) => {
      const roomId = selectedRoomRef.current;
      if (!roomId) return;
      await apiRequest(`/api/chat/rooms/${roomId}/transfer-owner`, {
        method: 'POST',
        body: { targetUid },
        skipRefresh: true,
      });
      await Promise.all([loadActiveRoomData(roomId), fetchRooms()]);
      showToast('Propiedad del grupo transferida', 'success');
    },
    [loadActiveRoomData, fetchRooms, showToast]
  );

  const handleRemoveGroupMember = useCallback(
    async (targetUid: string) => {
      const roomId = selectedRoomRef.current;
      if (!roomId) return;
      await apiRequest(`/api/chat/rooms/${roomId}/members/${targetUid}`, {
        method: 'DELETE',
        skipRefresh: true,
      });
      await loadActiveRoomData(roomId);
      void fetchRooms();
      showToast('Integrante retirado del grupo', 'info');
    },
    [loadActiveRoomData, fetchRooms, showToast]
  );

  const handleLeaveGroup = useCallback(async () => {
    const roomId = selectedRoomRef.current;
    if (!roomId) return;
    await apiRequest(`/api/chat/rooms/${roomId}/leave`, {
      method: 'POST',
      skipRefresh: true,
    });
    setInfoOpen(false);
    await fetchRooms();
    await loadActiveRoomData(roomId);
    showToast('Saliste del grupo', 'info');
  }, [fetchRooms, loadActiveRoomData, showToast]);

  const handleDeleteGroup = useCallback(async () => {
    const roomId = selectedRoomRef.current;
    if (!roomId) return;
    const res = await apiRequest<{ ok: boolean; unreadTotal: number }>(
      `/api/chat/rooms/${roomId}`,
      { method: 'DELETE', skipRefresh: true }
    );
    setInfoOpen(false);
    setSelectedRoomId(null);
    setMessages([]);
    setPins([]);
    setRooms((prev) => prev.filter((r) => r.id !== roomId));
    if (typeof res.unreadTotal === 'number') emitUnreadTotal(res.unreadTotal);
    showToast('Grupo eliminado', 'info');
  }, [emitUnreadTotal, showToast]);

  const handleToggleBlockUser = useCallback(
    async (targetUid: string, block: boolean) => {
      try {
        await apiRequest(`/api/chat/blocks/${targetUid}`, {
          method: block ? 'POST' : 'DELETE',
          skipRefresh: true,
        });
        await fetchBlocks();
        showToast(block ? 'Usuario bloqueado en chat privado' : 'Usuario desbloqueado', 'info');
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : 'No se pudo actualizar el bloqueo.',
          'error'
        );
      }
    },
    [fetchBlocks, showToast]
  );

  const handleReportChat = useCallback(
    async (payload: { messageId?: string; reason: string; details: string }) => {
      const roomId = selectedRoomRef.current;
      if (!roomId) return;
      await apiRequest('/api/chat/reports', {
        method: 'POST',
        body: {
          roomId,
          messageId: payload.messageId || '',
          reason: payload.reason,
          details: payload.details,
        },
        skipRefresh: true,
      });
      showToast('Reporte enviado a Mesa Directiva CMJ', 'success');
    },
    [showToast]
  );

  const handleCreateDirectChat = useCallback(
    async (targetUid: string) => {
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
        showToast(
          err instanceof Error ? err.message : 'No se pudo abrir el chat privado.',
          'error'
        );
      }
    },
    [showToast]
  );

  const handleUpdateCaseStatus = useCallback(
    async (caseId: string, status: CitizenCaseStatus) => {
      try {
        await apiRequest(`/api/chat/citizen-cases/${caseId}/status`, {
          method: 'PATCH',
          body: { status },
          skipRefresh: true,
        });
        await fetchRooms();
        showToast('Estado del caso actualizado', 'success');
      } catch (err) {
        showToast(
          err instanceof Error ? err.message : 'No se pudo actualizar el estado.',
          'error'
        );
      }
    },
    [fetchRooms, showToast]
  );

  const handleReassignCase = useCallback(
    async (caseId: string, target: { targetUid?: string; targetCommissionId?: string }) => {
      try {
        const res = await apiRequest<{ assignedName?: string }>(
          `/api/chat/citizen-cases/${caseId}/reassign`,
          { method: 'PATCH', body: target, skipRefresh: true }
        );
        await fetchRooms();
        showToast(`Caso reasignado a ${res.assignedName || 'destinatario'}`, 'success');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'No se pudo reasignar el caso.', 'error');
      }
    },
    [fetchRooms, showToast]
  );

  const handleOpenViewOnce = useCallback(
    async (msg: ChatMessage) => {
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
    },
    [openingViewOnceId, showToast]
  );

  return {
    rooms,
    setRooms,
    loadingRooms,
    selectedRoomId,
    setSelectedRoomId,
    selectedRoom,
    messages,
    setMessages,
    displayMessages,
    members,
    pins,
    typingUsers,
    otherLastReadAt,
    hasMore,
    loadingMessages,
    loadingMore,
    infoOpen,
    setInfoOpen,
    viewerMedia,
    setViewerMedia,
    roomCarouselItems,
    viewerIndex,
    filesVersion,
    quickReplies,
    legalNoticeChat,
    firstUnreadMessageId,
    viewOnceModal,
    setViewOnceModal,
    openingViewOnceId,
    blockedByMe,
    blockedMe,
    soundEnabled,
    draftsByRoom,
    handleDraftChange,
    setPendingJumpMsgId,
    fetchRooms,
    loadActiveRoomData,
    handleToggleSound,
    handleMarkMessagesSeen,
    handleLoadOlder,
    handleSendMessage,
    handleRetryOffline,
    handleEditMessage,
    handleDeleteMessage,
    handleDeleteAttachment,
    handleForwardMessage,
    handleToggleReaction,
    handleTogglePin,
    handleToggleStar,
    handleVotePoll,
    handleClosePoll,
    handleRsvpMeeting,
    isOfflineMode,
    roomCacheSavedAt,
    handleMuteDuration,
    handleTogglePinRoom,
    handleToggleArchiveRoom,
    handleMarkRoomUnread,
    handleClearRoomChat,
    handleCreateGroup,
    handleJoinByCode,
    handleUpdateRoomSettings,
    handleRegenerateInviteCode,
    handleRevokeInvite,
    handleAddGroupMembers,
    handleToggleGroupMemberRole,
    handleTransferOwner,
    handleRemoveGroupMember,
    handleLeaveGroup,
    handleDeleteGroup,
    handleToggleBlockUser,
    handleReportChat,
    handleCreateDirectChat,
    handleUpdateCaseStatus,
    handleReassignCase,
    handleOpenViewOnce,
  };
}
