import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Bell,
  BellOff,
  Clock,
  FolderKanban,
  Globe2,
  Inbox,
  Info,
  Loader2,
  Megaphone,
  Pin,
  Search,
  Shield,
  Upload,
  UsersRound,
  Volume2,
  VolumeX,
  WifiOff,
} from 'lucide-react';
import { apiRequest } from '../../../lib/apiClient';
import { formatDayLabel, formatLastSeen, getBogotaDayKey } from '../../../lib/formatters';
import { formatOfflineCacheAge } from '../../../lib/offlineLiteStore';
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
  ChatQuickReply,
  ChatRoom,
  ChatRoomMemberSummary,
  CitizenCaseStatus,
  Commission,
  PublicCouncilor,
} from '../../../types/cmj';
import { VerifiedBadge } from '../../VerifiedBadge';
import { AvatarBadge } from '../../public/AvatarBadge';
import { ConfirmDialog } from '../../ui/DataTableUI';
import { useAuthorizedMediaUrl } from './chatMediaCache';
import { CitizenCaseBanner } from './CitizenCaseBanner';
import { Composer } from './Composer';
import { ForwardMessageModal } from './ForwardMessageModal';
import { DeleteMessageModal, ReportChatModal } from './MessageActionModals';
import { MessageBubble } from './MessageBubble';
import { MessageSearchBar } from './MessageSearchBar';

const GROUP_CATEGORY_LABEL: Record<ChatGroupCategory, string> = {
  comision: 'Comisión',
  mesa: 'Mesa técnica',
  trabajo: 'Equipo de trabajo',
  temporal: 'Grupo temporal',
};

function GroupHeaderAvatar({ room }: { room: ChatRoom }) {
  const { src } = useAuthorizedMediaUrl(room.type === 'group' ? room.photoUrl : undefined);
  if (room.type === 'group' && src) {
    return (
      <img
        src={src}
        alt={room.name}
        className="h-10 w-10 rounded-2xl object-cover shrink-0 border border-[var(--cmj-border)]"
      />
    );
  }
  return (
    <div
      className="h-10 w-10 rounded-2xl flex items-center justify-center shrink-0 text-white shadow-xs"
      style={{
        backgroundColor:
          room.type === 'general'
            ? '#047857'
            : room.type === 'board'
            ? '#003893'
            : room.type === 'citizen'
            ? '#0f766e'
            : room.type === 'group'
            ? '#0d9488'
            : room.accentColor || '#059669',
      }}
    >
      {room.type === 'general' ? (
        <Globe2 className="h-4.5 w-4.5" />
      ) : room.type === 'board' ? (
        <Shield className="h-4.5 w-4.5" />
      ) : room.type === 'citizen' ? (
        <Inbox className="h-4.5 w-4.5" />
      ) : room.type === 'group' ? (
        <UsersRound className="h-4.5 w-4.5" />
      ) : (
        <FolderKanban className="h-4.5 w-4.5" />
      )}
    </div>
  );
}

function formatDisappearingShort(sec?: number): string {
  if (!sec || sec <= 0) return '';
  if (sec === 86400) return '24h';
  if (sec === 604800) return '7d';
  if (sec === 2592000) return '30d';
  return 'Temp.';
}

export function ConversationView({
  room,
  rooms,
  myUid,
  canModerateGlobal,
  messages,
  members,
  pins,
  typingUsers,
  otherLastReadAt,
  hasMore,
  loadingMessages,
  loadingMore,
  infoOpen,
  soundEnabled = true,
  blockedByMe = false,
  blockedMe = false,
  onToggleSound,
  onUnblockUser,
  onBackMobile,
  onToggleInfo,
  onToggleMute,
  onLoadOlder,
  onSendMessage,
  onEditMessage,
  onDeleteMessage,
  onDeleteAttachment,
  onForwardMessage,
  onToggleReaction,
  onTogglePin,
  onToggleStar,
  onVotePoll,
  onClosePoll,
  onRsvpMeeting,
  onOpenDirectChat,
  onReportChat,
  onRetryOffline,
  onDraftChange,
  onViewProfile,
  onPreviewMedia,
  onOpenViewOnce,
  openingViewOnceId = null,
  onCopySuccess,
  onError,
  firstUnreadMessageId = null,
  quickReplies = [],
  legalNoticeChat = '',
  councilors = [],
  commissions = [],
  isOfflineMode = false,
  cachedSavedAt = null,
  onMarkMessagesSeen,
  onUpdateCaseStatus,
  onReassignCase,
}: {
  room: ChatRoom;
  rooms: ChatRoom[];
  myUid: string;
  canModerateGlobal: boolean;
  messages: ChatMessage[];
  members: ChatRoomMemberSummary[];
  pins: ChatPinItem[];
  typingUsers: Array<{ uid: string; fullName: string }>;
  otherLastReadAt: string;
  hasMore: boolean;
  loadingMessages: boolean;
  loadingMore: boolean;
  infoOpen: boolean;
  soundEnabled?: boolean;
  blockedByMe?: boolean;
  blockedMe?: boolean;
  onToggleSound?: () => void;
  onUnblockUser?: () => Promise<void>;
  onBackMobile: () => void;
  onToggleInfo: () => void;
  onToggleMute: () => void;
  onLoadOlder: () => Promise<void>;
  onSendMessage: (payload: {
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
  }) => Promise<void>;
  onEditMessage: (messageId: string, nextBody: string) => Promise<void>;
  onDeleteMessage: (messageId: string, scope?: 'me' | 'everyone') => Promise<void>;
  onDeleteAttachment: (messageId: string, attachmentId: string) => Promise<void>;
  onForwardMessage: (messageId: string, targetRoomId: string) => Promise<void>;
  onToggleReaction: (messageId: string, emojiKey: string, currentlyReacted: boolean) => Promise<void>;
  onTogglePin: (message: ChatMessage) => Promise<void>;
  onToggleStar?: (message: ChatMessage) => Promise<void>;
  onVotePoll?: (messageId: string, optionId: string) => Promise<void>;
  onClosePoll?: (messageId: string) => Promise<void>;
  onRsvpMeeting?: (messageId: string, status: ChatMeetingRsvpStatus) => Promise<void>;
  onOpenDirectChat?: (targetUid: string) => Promise<void>;
  onReportChat?: (payload: {
    messageId?: string;
    reason: string;
    details: string;
  }) => Promise<void>;
  onRetryOffline?: (msg: ChatMessage) => Promise<void>;
  onDraftChange?: (roomId: string, text: string) => void;
  onViewProfile: (uid: string) => void;
  onPreviewMedia: (att: ChatAttachment, msg: ChatMessage) => void;
  onOpenViewOnce?: (msg: ChatMessage) => void;
  openingViewOnceId?: string | null;
  onCopySuccess: () => void;
  onError: (msg: string) => void;
  firstUnreadMessageId?: string | null;
  quickReplies?: ChatQuickReply[];
  legalNoticeChat?: string;
  councilors?: PublicCouncilor[];
  commissions?: Commission[];
  isOfflineMode?: boolean;
  cachedSavedAt?: string | null;
  onMarkMessagesSeen?: (roomId: string, messageIds: string[]) => void;
  onUpdateCaseStatus?: (caseId: string, status: CitizenCaseStatus) => Promise<void>;
  onReassignCase?: (
    caseId: string,
    target: { targetUid?: string; targetCommissionId?: string }
  ) => Promise<void>;
}) {
  const [replyingTo, setReplyingTo] = useState<ChatMessage | null>(null);
  const [editingMessage, setEditingMessage] = useState<ChatMessage | null>(null);
  const [forwardingMessage, setForwardingMessage] = useState<ChatMessage | null>(null);
  const [deleteMsgTarget, setDeleteMsgTarget] = useState<ChatMessage | null>(null);
  const [confirmDeleteAttTarget, setConfirmDeleteAttTarget] = useState<{
    message: ChatMessage;
    attachment: ChatAttachment;
  } | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);
  const [reportTargetMsg, setReportTargetMsg] = useState<ChatMessage | null>(null);
  const [reportOpen, setReportOpen] = useState(false);

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<ChatMessage[]>([]);
  const [searching, setSearching] = useState(false);
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);

  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const [unseenBelow, setUnseenBelow] = useState(0);
  const [unreadBannerDismissed, setUnreadBannerDismissed] = useState(false);
  const [dragOverlay, setDragOverlay] = useState(false);
  const [droppedFiles, setDroppedFiles] = useState<File[] | null>(null);
  const [pinIndex, setPinIndex] = useState(0);
  const [caseStatusBusy, setCaseStatusBusy] = useState(false);

  const feedRef = useRef<HTMLDivElement | null>(null);
  const prevRoomIdRef = useRef<string>(room.id);
  const prevMsgCountRef = useRef<number>(messages.length);
  const nearBottomRef = useRef<boolean>(true);
  const seenQueueRef = useRef<Set<string>>(new Set());
  const seenTimerRef = useRef<number | null>(null);

  const canModerate = room.myRole === 'owner' || room.myRole === 'admin' || canModerateGlobal;

  useEffect(() => {
    setReplyingTo(null);
    setEditingMessage(null);
    setForwardingMessage(null);
    setDeleteMsgTarget(null);
    setConfirmDeleteAttTarget(null);
    setReportTargetMsg(null);
    setReportOpen(false);
    setSearchOpen(false);
    setSearchQuery('');
    setSearchResults([]);
    setHighlightedMsgId(null);
    setShowScrollBottom(false);
    setUnseenBelow(0);
    setUnreadBannerDismissed(false);
    setPinIndex(0);
    seenQueueRef.current.clear();
    nearBottomRef.current = true;
    prevRoomIdRef.current = room.id;
  }, [room.id]);

  useEffect(() => {
    const el = feedRef.current;
    if (!el) return;

    const countChanged = messages.length !== prevMsgCountRef.current;
    const isInitialOrSwitch =
      prevRoomIdRef.current === room.id && prevMsgCountRef.current === 0 && messages.length > 0;
    const lastMsg = messages[messages.length - 1];
    const lastIsOwn = lastMsg?.senderUid === myUid;

    if (isInitialOrSwitch || (countChanged && (nearBottomRef.current || lastIsOwn))) {
      requestAnimationFrame(() => {
        if (!feedRef.current) return;
        feedRef.current.scrollTop = feedRef.current.scrollHeight;
        setShowScrollBottom(false);
        setUnseenBelow(0);
      });
    } else if (countChanged && messages.length > prevMsgCountRef.current && !nearBottomRef.current) {
      setUnseenBelow((c) => c + (messages.length - prevMsgCountRef.current));
    }
    prevMsgCountRef.current = messages.length;
  }, [messages, myUid, room.id]);

  useEffect(() => {
    if (!onMarkMessagesSeen || !feedRef.current) return;
    const rootEl = feedRef.current;

    const flushSeen = () => {
      if (document.visibilityState !== 'visible') return;
      const ids = Array.from(seenQueueRef.current);
      if (ids.length === 0) return;
      seenQueueRef.current.clear();
      onMarkMessagesSeen(room.id, ids);
    };

    const scheduleFlush = () => {
      if (seenTimerRef.current !== null) window.clearTimeout(seenTimerRef.current);
      seenTimerRef.current = window.setTimeout(flushSeen, 450);
    };

    const observer = new IntersectionObserver(
      (entries) => {
        if (document.visibilityState !== 'visible') return;
        let added = false;
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const target = entry.target as HTMLElement;
          const msgId = target.dataset.msgId;
          if (msgId) {
            seenQueueRef.current.add(msgId);
            added = true;
          }
        }
        if (added) scheduleFlush();
      },
      { root: rootEl, threshold: 0.45 }
    );

    const nodes = rootEl.querySelectorAll('[data-msg-id][data-incoming="1"]');
    nodes.forEach((n) => observer.observe(n));

    const onVisChange = () => {
      if (document.visibilityState === 'visible') {
        nodes.forEach((n) => {
          const rect = n.getBoundingClientRect();
          const rootRect = rootEl.getBoundingClientRect();
          if (rect.bottom > rootRect.top && rect.top < rootRect.bottom) {
            const msgId = (n as HTMLElement).dataset.msgId;
            if (msgId) seenQueueRef.current.add(msgId);
          }
        });
        scheduleFlush();
      }
    };
    document.addEventListener('visibilitychange', onVisChange);

    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', onVisChange);
      if (seenTimerRef.current !== null) window.clearTimeout(seenTimerRef.current);
    };
  }, [room.id, messages, onMarkMessagesSeen]);

  useEffect(() => {
    if (!searchOpen) return;
    const q = searchQuery.trim();
    if (!q) {
      setSearchResults([]);
      return;
    }
    const t = window.setTimeout(() => {
      setSearching(true);
      apiRequest<{ results: ChatMessage[] }>(
        `/api/chat/rooms/${room.id}/search?q=${encodeURIComponent(q)}`,
        { skipRefresh: true }
      )
        .then((res) => setSearchResults(res.results || []))
        .catch(() => setSearchResults([]))
        .finally(() => setSearching(false));
    }, 280);
    return () => window.clearTimeout(t);
  }, [searchOpen, searchQuery, room.id]);

  const scrollToBottom = () => {
    if (!feedRef.current) return;
    feedRef.current.scrollTo({ top: feedRef.current.scrollHeight, behavior: 'smooth' });
    setShowScrollBottom(false);
    setUnseenBelow(0);
    nearBottomRef.current = true;
  };

  const handleFeedScroll = () => {
    const el = feedRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const isNear = distanceFromBottom < 120;
    nearBottomRef.current = isNear;
    setShowScrollBottom(!isNear);
    if (isNear) setUnseenBelow(0);

    if (el.scrollTop < 32 && hasMore && !loadingMore && !loadingMessages) {
      const prevHeight = el.scrollHeight;
      onLoadOlder().then(() => {
        requestAnimationFrame(() => {
          if (!feedRef.current) return;
          const delta = feedRef.current.scrollHeight - prevHeight;
          if (delta > 0) feedRef.current.scrollTop += delta;
        });
      });
    }
  };

  const jumpToMessage = (msgId: string) => {
    const el = document.getElementById(`chat-msg-${msgId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      setHighlightedMsgId(msgId);
      window.setTimeout(() => setHighlightedMsgId(null), 1800);
    } else {
      onError('El mensaje citado es más antiguo; carga mensajes anteriores arriba para verlo.');
    }
  };

  const activePin = pins.length > 0 ? pins[pinIndex % pins.length] : null;
  const citizenCase = room.type === 'citizen' ? room.citizenCase || null : null;
  const disappearingShort = formatDisappearingShort(room.disappearingSec);

  const statusText =
    typingUsers.length > 0
      ? typingUsers.length === 1
        ? `${typingUsers[0].fullName.split(' ')[0]} está escribiendo...`
        : `${typingUsers.length} consejeros están escribiendo...`
      : room.type === 'citizen' && citizenCase
      ? `Radicado ${citizenCase.radicado} · ${citizenCase.category}`
      : room.type === 'direct' && room.otherMember
      ? `${room.otherMember.roleLabel} · ${
          room.otherMember.online
            ? 'En línea'
            : `Últ. vez ${formatLastSeen(room.otherMember.lastSeenAt, 'Desconectado')}`
        } · Ver perfil`
      : room.type === 'group' && room.groupCategory
      ? `${GROUP_CATEGORY_LABEL[room.groupCategory]} · ${room.memberCount} integrantes`
      : `${room.memberCount} integrantes`;

  return (
    <section
      onDragOver={(e) => {
        if (e.dataTransfer?.types?.includes('Files')) {
          e.preventDefault();
          setDragOverlay(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragOverlay(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragOverlay(false);
        const files = Array.from(e.dataTransfer.files || []);
        if (files.length > 0) setDroppedFiles(files);
      }}
      className="relative flex-1 flex flex-col min-w-0 h-full bg-slate-50/80 dark:bg-slate-950/60"
    >
      {/* Drag & drop overlay */}
      {dragOverlay && (
        <div className="absolute inset-0 z-30 bg-emerald-900/20 backdrop-blur-[2px] border-2 border-dashed border-emerald-600 rounded-xl flex flex-col items-center justify-center gap-2 pointer-events-none">
          <div className="h-12 w-12 rounded-2xl bg-emerald-700 text-white flex items-center justify-center shadow-lg">
            <Upload className="h-6 w-6" />
          </div>
          <p className="text-sm font-bold text-emerald-900 dark:text-emerald-100">
            Suelta los archivos para adjuntarlos a {room.name}
          </p>
        </div>
      )}

      {/* Conversation Header */}
      <header className="h-16 flex items-center justify-between gap-2 px-3 sm:px-4 border-b border-[var(--cmj-border)] bg-[var(--cmj-surface)]/95 backdrop-blur-md shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onBackMobile}
            aria-label="Volver a lista de chats"
            className="lg:hidden min-h-[44px] min-w-[44px] -ml-1 rounded-xl hover:bg-[var(--cmj-surface-muted)] flex items-center justify-center cursor-pointer shrink-0 transition-colors"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>

          {room.type === 'direct' && room.otherMember ? (
            <button
              type="button"
              onClick={() => onViewProfile(room.otherMember!.uid)}
              title={`Ver perfil completo de ${room.otherMember.fullName}`}
              className="flex items-center gap-2.5 min-w-0 text-left rounded-xl px-1.5 py-1 -my-1 hover:bg-[var(--cmj-surface-muted)] cursor-pointer transition-colors"
            >
              <AvatarBadge
                name={room.otherMember.fullName}
                photoUrl={room.otherMember.photoUrl}
                thumbUrl={room.otherMember.thumbUrl}
                accentColor={room.otherMember.accentColor}
                statusIndicator={room.otherMember.online ? 'active' : 'inactive'}
                size="md"
              />
              <div className="min-w-0">
                <h2 className="text-sm font-extrabold tracking-tight text-[var(--cmj-text)] flex items-center gap-1 truncate">
                  <span className="truncate">{room.name}</span>
                  {room.otherMember.verificado && <VerifiedBadge size="xs" />}
                </h2>
                <p
                  className={`text-[11px] flex items-center gap-1.5 truncate ${
                    typingUsers.length > 0
                      ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                      : 'text-[var(--cmj-text-muted)]'
                  }`}
                >
                  {typingUsers.length > 0 && (
                    <span className="inline-flex items-center gap-0.5 shrink-0" aria-hidden="true">
                      <span className="h-1 w-1 rounded-full bg-current cmj-typing-dot" />
                      <span className="h-1 w-1 rounded-full bg-current cmj-typing-dot [animation-delay:0.18s]" />
                      <span className="h-1 w-1 rounded-full bg-current cmj-typing-dot [animation-delay:0.36s]" />
                    </span>
                  )}
                  <span className="truncate">{statusText}</span>
                </p>
              </div>
            </button>
          ) : (
            <div className="flex items-center gap-2.5 min-w-0">
              <GroupHeaderAvatar room={room} />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 min-w-0">
                  <h2 className="text-sm font-extrabold tracking-tight text-[var(--cmj-text)] truncate">
                    {citizenCase ? citizenCase.citizenName : room.name}
                  </h2>
                  {citizenCase && (
                    <span className="shrink-0 text-[10px] font-semibold text-teal-700 dark:text-teal-400">
                      · Ciudadano
                    </span>
                  )}
                  {disappearingShort && (
                    <span
                      title="Mensajes temporales activos"
                      className="shrink-0 inline-flex items-center gap-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400"
                    >
                      <Clock className="h-2.5 w-2.5" />
                      {disappearingShort}
                    </span>
                  )}
                </div>
                <p
                  className={`text-[11px] flex items-center gap-1.5 truncate ${
                    typingUsers.length > 0
                      ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                      : 'text-[var(--cmj-text-muted)]'
                  }`}
                >
                  {typingUsers.length > 0 && (
                    <span className="inline-flex items-center gap-0.5 shrink-0" aria-hidden="true">
                      <span className="h-1 w-1 rounded-full bg-current cmj-typing-dot" />
                      <span className="h-1 w-1 rounded-full bg-current cmj-typing-dot [animation-delay:0.18s]" />
                      <span className="h-1 w-1 rounded-full bg-current cmj-typing-dot [animation-delay:0.36s]" />
                    </span>
                  )}
                  <span className="truncate">{statusText}</span>
                </p>
              </div>
            </div>
          )}
        </div>

        <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
          {onToggleSound && (
            <button
              type="button"
              onClick={onToggleSound}
              aria-label={soundEnabled ? 'Desactivar sonido del chat' : 'Activar sonido del chat'}
              title={soundEnabled ? 'Sonido de mensajes activo' : 'Sonido de mensajes silenciado'}
              className="hidden sm:flex min-h-[40px] min-w-[40px] rounded-xl text-[var(--cmj-text-muted)] hover:bg-[var(--cmj-surface-muted)] hover:text-[var(--cmj-text)] items-center justify-center cursor-pointer transition-colors"
            >
              {soundEnabled ? (
                <Volume2 className="h-4 w-4 text-[var(--cmj-accent)]" />
              ) : (
                <VolumeX className="h-4 w-4 text-[var(--cmj-text-muted)]" />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={() => setSearchOpen((v) => !v)}
            aria-label="Buscar mensajes en sala"
            title="Buscar en conversación"
            className={`min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center cursor-pointer transition-colors ${
              searchOpen
                ? 'bg-[var(--cmj-accent)] text-[var(--cmj-accent-contrast)]'
                : 'text-[var(--cmj-text-muted)] hover:bg-[var(--cmj-surface-muted)] hover:text-[var(--cmj-text)]'
            }`}
          >
            <Search className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={room.muted ? 'Activar notificaciones' : 'Silenciar sala'}
            title={room.muted ? 'Activar notificaciones' : 'Silenciar notificaciones'}
            className="min-h-[40px] min-w-[40px] rounded-xl text-[var(--cmj-text-muted)] hover:bg-[var(--cmj-surface-muted)] hover:text-[var(--cmj-text)] flex items-center justify-center cursor-pointer transition-colors"
          >
            {room.muted ? (
              <BellOff className="h-4 w-4 text-amber-600" />
            ) : (
              <Bell className="h-4 w-4" />
            )}
          </button>

          <button
            type="button"
            onClick={onToggleInfo}
            aria-label="Información de la sala"
            title="Miembros, fijados, destacados y archivos"
            className={`min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center cursor-pointer transition-colors ${
              infoOpen
                ? 'bg-[var(--cmj-accent)] text-[var(--cmj-accent-contrast)]'
                : 'text-[var(--cmj-text-muted)] hover:bg-[var(--cmj-surface-muted)] hover:text-[var(--cmj-text)]'
            }`}
          >
            <Info className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Search Bar */}
      <MessageSearchBar
        open={searchOpen}
        query={searchQuery}
        searching={searching}
        results={searchResults}
        onQueryChange={setSearchQuery}
        onJumpToMessage={jumpToMessage}
        onClose={() => {
          setSearchOpen(false);
          setSearchQuery('');
          setSearchResults([]);
        }}
      />

      {/* Barra de gestión de caso ciudadano */}
      {citizenCase && (
        <CitizenCaseBanner
          citizenCase={citizenCase}
          legalNoticeChat={legalNoticeChat}
          councilors={councilors}
          commissions={commissions}
          onUpdateCaseStatus={onUpdateCaseStatus}
          onReassignCase={onReassignCase}
        />
      )}

      {/* Aviso de modo sin conexión */}
      {isOfflineMode && (
        <div className="flex items-center justify-center gap-2 px-3 py-1.5 bg-amber-50/90 dark:bg-amber-950/35 border-b border-amber-300/70 dark:border-amber-800/60 text-[11px] font-semibold text-amber-900 dark:text-amber-200 shrink-0">
          <WifiOff className="h-3.5 w-3.5 shrink-0" />
          <span className="truncate">
            Sin conexión · Mostrando historial guardado ({formatOfflineCacheAge(cachedSavedAt || undefined)}). Los envíos quedarán en cola.
          </span>
        </div>
      )}

      {/* Pinned Banner / Anuncios de Mesa Directiva */}
      {activePin && activePin.message && (() => {
        const isBoardAnnouncement = ['Presidente', 'Vicepresidente', 'Secretario'].includes(
          activePin.message.senderRoleLabel
        );
        return (
          <div
            className={`flex items-center justify-between gap-2 px-3 sm:px-4 py-2 border-b text-xs shrink-0 ${
              isBoardAnnouncement
                ? 'border-emerald-300/70 dark:border-emerald-800/60 bg-gradient-to-r from-emerald-50 via-teal-50/70 to-amber-50/60 dark:from-emerald-950/40 dark:via-teal-950/30 dark:to-amber-950/20'
                : 'border-[var(--cmj-border)] bg-amber-50/70 dark:bg-amber-950/20'
            }`}
          >
            <button
              type="button"
              onClick={() => {
                jumpToMessage(activePin.messageId);
                if (pins.length > 1) setPinIndex((i) => (i + 1) % pins.length);
              }}
              className="flex items-center gap-2.5 min-w-0 flex-1 text-left cursor-pointer"
            >
              {isBoardAnnouncement ? (
                <Megaphone className="h-4 w-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
              ) : (
                <Pin className="h-3.5 w-3.5 text-amber-600 shrink-0" />
              )}
              <div className="min-w-0 flex-1">
                <p
                  className={`text-[11px] font-extrabold truncate ${
                    isBoardAnnouncement
                      ? 'text-emerald-800 dark:text-emerald-300'
                      : 'text-amber-800 dark:text-amber-300'
                  }`}
                >
                  {isBoardAnnouncement ? 'Anuncio de Mesa Directiva' : 'Mensaje fijado'}
                  {pins.length > 1 ? ` (${(pinIndex % pins.length) + 1}/${pins.length})` : ''}
                  {' · '}
                  <span className="font-semibold opacity-90">
                    {activePin.message.senderName} ({activePin.message.senderRoleLabel})
                  </span>
                </p>
                <p className="text-[var(--cmj-text)] truncate">
                  {activePin.message.meetingData
                    ? `Convocatoria: ${activePin.message.meetingData.title} (${activePin.message.meetingData.dateIso})`
                    : activePin.message.body || 'Archivo adjunto'}
                </p>
              </div>
            </button>
          </div>
        );
      })()}

      {/* Aviso de mensajes temporales */}
      {Boolean(room.disappearingSec && room.disappearingSec > 0) && room.type !== 'citizen' && (
        <div className="flex items-center justify-center gap-1.5 px-3 py-1 bg-emerald-50/80 dark:bg-emerald-950/30 border-b border-emerald-200/70 dark:border-emerald-900/50 text-[11px] font-medium text-emerald-800 dark:text-emerald-300 shrink-0">
          <Clock className="h-3 w-3 shrink-0" />
          <span>
            Mensajes temporales activados ({disappearingShort}): los mensajes nuevos expirarán automáticamente.
          </span>
        </div>
      )}

      {/* Botón "Ir al primer no leído" */}
      {firstUnreadMessageId &&
        !unreadBannerDismissed &&
        messages.some((m) => m.id === firstUnreadMessageId) && (
          <div className="flex items-center justify-center px-3 py-1.5 bg-emerald-50 dark:bg-emerald-950/40 border-b border-emerald-200 dark:border-emerald-900/50 shrink-0">
            <button
              type="button"
              onClick={() => {
                jumpToMessage(firstUnreadMessageId);
                setUnreadBannerDismissed(true);
              }}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-800 dark:text-emerald-300 hover:underline cursor-pointer"
            >
              <ArrowUp className="h-3.5 w-3.5" />
              Ir al primer mensaje no leído
            </button>
          </div>
        )}

      {/* Message List Feed */}
      <div
        ref={feedRef}
        onScroll={handleFeedScroll}
        className="flex-1 overflow-y-auto px-2 sm:px-5 py-4 space-y-0.5"
      >
        {loadingMessages ? (
          <div className="h-full flex flex-col items-center justify-center gap-2.5 text-[var(--cmj-text-muted)]">
            <Loader2 className="h-6 w-6 animate-spin text-emerald-600" />
            <p className="text-xs font-medium">Cargando conversación...</p>
          </div>
        ) : (
          <>
            {hasMore && (
              <div className="flex justify-center pb-3">
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={onLoadOlder}
                  className="min-h-[36px] px-4 py-1.5 rounded-xl border border-[var(--cmj-border)] bg-[var(--cmj-surface)] text-xs font-semibold text-[var(--cmj-text-muted)] hover:text-[var(--cmj-text)] hover:bg-[var(--cmj-surface-muted)] cursor-pointer disabled:opacity-50 transition-colors"
                >
                  {loadingMore ? 'Cargando anteriores...' : 'Cargar mensajes anteriores'}
                </button>
              </div>
            )}

            {messages.length === 0 ? (
              <div className="h-full min-h-[260px] flex flex-col items-center justify-center text-center px-6 space-y-2.5">
                <div className="max-w-sm rounded-2xl border border-[var(--cmj-border)] bg-[var(--cmj-surface)] px-6 py-5 space-y-1.5">
                  <p className="text-sm font-bold text-[var(--cmj-text)]">
                    Aún no hay mensajes en {room.name}
                  </p>
                  <p className="text-xs leading-relaxed text-[var(--cmj-text-muted)]">
                    Envía el primer mensaje, adjunta documentos del Consejo, crea una encuesta o graba una nota de voz.
                  </p>
                </div>
              </div>
            ) : (
              messages.map((msg, idx) => {
                const prev = idx > 0 ? messages[idx - 1] : null;
                const next = idx < messages.length - 1 ? messages[idx + 1] : null;

                const currDay = getBogotaDayKey(msg.createdAt);
                const prevDay = prev ? getBogotaDayKey(prev.createdAt) : '';
                const nextDay = next ? getBogotaDayKey(next.createdAt) : '';

                const showDateSep = !prev || currDay !== prevDay;
                const gapMs = prev
                  ? Date.parse(msg.createdAt) - Date.parse(prev.createdAt)
                  : 999_999;
                const nextGapMs = next
                  ? Date.parse(next.createdAt) - Date.parse(msg.createdAt)
                  : 999_999;

                const showSenderHeader =
                  showDateSep ||
                  !prev ||
                  Boolean(prev.isSystem) ||
                  prev.senderUid !== msg.senderUid ||
                  gapMs > 5 * 60 * 1000;

                const isLastInGroup =
                  !next ||
                  nextDay !== currDay ||
                  Boolean(next.isSystem) ||
                  next.senderUid !== msg.senderUid ||
                  nextGapMs > 5 * 60 * 1000;

                const showUnreadDivider = firstUnreadMessageId === msg.id;

                return (
                  <React.Fragment key={msg.id}>
                    {showDateSep && (
                      <div className="flex items-center justify-center my-4">
                        <span className="text-[11px] font-semibold text-[var(--cmj-text-muted)] bg-[var(--cmj-surface)]/90 border border-[var(--cmj-border)] rounded-lg px-3 py-1 shadow-2xs">
                          {formatDayLabel(msg.createdAt)}
                        </span>
                      </div>
                    )}

                    {showUnreadDivider && (
                      <div className="flex items-center gap-2.5 my-3 px-2">
                        <div className="flex-1 h-px bg-emerald-400/60 dark:bg-emerald-700/60" />
                        <span className="text-[10px] font-bold tracking-wide text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-300/80 dark:border-emerald-800 rounded-lg px-3 py-0.5 shrink-0">
                          Mensajes no leídos
                        </span>
                        <div className="flex-1 h-px bg-emerald-400/60 dark:bg-emerald-700/60" />
                      </div>
                    )}

                    <MessageBubble
                      message={msg}
                      myUid={myUid}
                      isOwn={msg.senderUid === myUid}
                      showSenderHeader={showSenderHeader}
                      isLastInGroup={isLastInGroup}
                      canModerate={canModerate}
                      otherLastReadAt={otherLastReadAt}
                      highlighted={highlightedMsgId === msg.id}
                      onReply={(m) => {
                        setEditingMessage(null);
                        setReplyingTo(m);
                      }}
                      onEdit={(m) => {
                        setReplyingTo(null);
                        setEditingMessage(m);
                      }}
                      onDelete={(m) => setDeleteMsgTarget(m)}
                      onDeleteAttachment={(m, att) =>
                        setConfirmDeleteAttTarget({ message: m, attachment: att })
                      }
                      onForward={(m) => setForwardingMessage(m)}
                      onToggleReaction={(msgId, emojiKey, reacted) =>
                        onToggleReaction(msgId, emojiKey, reacted)
                      }
                      onTogglePin={(m) => onTogglePin(m)}
                      onToggleStar={onToggleStar}
                      onVotePoll={onVotePoll}
                      onClosePoll={onClosePoll}
                      onRsvpMeeting={onRsvpMeeting}
                      onOpenDirectChat={onOpenDirectChat}
                      onReportMessage={
                        onReportChat
                          ? (m) => {
                              setReportTargetMsg(m);
                              setReportOpen(true);
                            }
                          : undefined
                      }
                      onRetryOffline={onRetryOffline}
                      onViewProfile={onViewProfile}
                      onJumpToMessage={jumpToMessage}
                      onPreviewMedia={onPreviewMedia}
                      onOpenViewOnce={onOpenViewOnce}
                      openingViewOnce={openingViewOnceId === msg.id}
                      onCopySuccess={onCopySuccess}
                    />
                  </React.Fragment>
                );
              })
            )}
            {typingUsers.length > 0 && (
              <div className="cmj-msg-enter flex items-center gap-2 px-2 sm:px-3 pt-2">
                <div className="w-8 shrink-0" aria-hidden="true" />
                <div className="inline-flex items-center gap-2 rounded-2xl rounded-bl-[4px] border border-[var(--cmj-border)] bg-[var(--cmj-surface)] px-3 py-2 text-xs text-[var(--cmj-text-muted)] shadow-xs">
                  <span className="inline-flex items-center gap-1" aria-hidden="true">
                    <span className="h-1.5 w-1.5 rounded-full bg-[var(--cmj-accent)] cmj-typing-dot" />
                    <span className="h-1.5 w-1.5 rounded-full bg-[var(--cmj-accent)] cmj-typing-dot [animation-delay:0.18s]" />
                    <span className="h-1.5 w-1.5 rounded-full bg-[var(--cmj-accent)] cmj-typing-dot [animation-delay:0.36s]" />
                  </span>
                  <span className="font-medium">
                    {typingUsers.length === 1
                      ? `${typingUsers[0].fullName.split(' ')[0]} está escribiendo...`
                      : `${typingUsers.length} personas escribiendo...`}
                  </span>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Floating Scroll To Bottom */}
      {showScrollBottom && (
        <button
          type="button"
          onClick={scrollToBottom}
          aria-label="Ir al final"
          className="absolute bottom-20 right-4 z-20 min-h-[40px] px-3.5 rounded-full bg-[var(--cmj-surface)]/95 backdrop-blur-md border border-[var(--cmj-border)] shadow-lg flex items-center gap-2 text-xs font-bold text-[var(--cmj-accent)] hover:bg-[var(--cmj-surface-muted)] cursor-pointer transition-all hover:scale-105"
        >
          <ArrowDown className="h-4 w-4" />
          {unseenBelow > 0 && (
            <span className="font-mono-num rounded-full bg-[var(--cmj-accent)] text-[var(--cmj-accent-contrast)] px-2 py-0.5 text-[10px]">
              {unseenBelow} {unseenBelow === 1 ? 'nuevo' : 'nuevos'}
            </span>
          )}
        </button>
      )}

      {/* Composer o aviso de caso cerrado */}
      {citizenCase?.status === 'cerrado' ? (
        <div className="border-t border-[var(--cmj-border)] bg-[var(--cmj-surface)] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-[var(--cmj-text-muted)]">
            Este caso ciudadano fue cerrado{citizenCase.closedByName ? ` por ${citizenCase.closedByName}` : ''}.
          </span>
          {onUpdateCaseStatus && (
            <button
              type="button"
              disabled={caseStatusBusy}
              onClick={async () => {
                setCaseStatusBusy(true);
                try {
                  await onUpdateCaseStatus(citizenCase.id, 'en_tramite');
                } finally {
                  setCaseStatusBusy(false);
                }
              }}
              className="px-3 py-1.5 rounded-xl bg-teal-700 hover:bg-teal-800 text-white font-semibold cursor-pointer disabled:opacity-60"
            >
              Reabrir a En trámite
            </button>
          )}
        </div>
      ) : (
        <Composer
          roomId={room.id}
          roomType={room.type}
          myUid={myUid}
          members={members}
          replyingTo={replyingTo}
          editingMessage={editingMessage}
          onCancelReply={() => setReplyingTo(null)}
          onCancelEdit={() => setEditingMessage(null)}
          onSendMessage={async (payload) => {
            await onSendMessage(payload);
            setReplyingTo(null);
          }}
          onSaveEdit={onEditMessage}
          onError={onError}
          externalFiles={droppedFiles}
          onClearExternalFiles={() => setDroppedFiles(null)}
          quickReplies={quickReplies}
          allowViewOnce={room.type !== 'citizen'}
          roomLeft={Boolean(room.leftAt)}
          blockedByMe={blockedByMe}
          blockedMe={blockedMe}
          onlyAdminsSend={room.type === 'group' && Boolean(room.onlyAdminsSend)}
          isAdminInGroup={canModerate}
          onUnblock={onUnblockUser}
          disappearingSec={room.disappearingSec || 0}
          onDraftChange={onDraftChange}
        />
      )}

      {/* Forward Modal */}
      <ForwardMessageModal
        message={forwardingMessage}
        currentRoomId={room.id}
        rooms={rooms}
        onForward={onForwardMessage}
        onClose={() => setForwardingMessage(null)}
      />

      {/* Smart Delete Message Choice Modal (Eliminar para mí / Eliminar para todos) */}
      <DeleteMessageModal
        message={deleteMsgTarget}
        canDeleteForEveryone={Boolean(
          deleteMsgTarget && (deleteMsgTarget.senderUid === myUid || canModerate)
        )}
        onDelete={async (messageId, scope) => {
          await onDeleteMessage(messageId, scope);
        }}
        onClose={() => setDeleteMsgTarget(null)}
      />

      {/* Confirm Delete Single Attachment Modal */}
      <ConfirmDialog
        open={Boolean(confirmDeleteAttTarget)}
        title={
          confirmDeleteAttTarget?.attachment.kind === 'image'
            ? '¿Eliminar esta foto?'
            : confirmDeleteAttTarget?.attachment.kind === 'video'
            ? '¿Eliminar este video?'
            : confirmDeleteAttTarget?.attachment.kind === 'voice'
            ? '¿Eliminar esta nota de voz?'
            : confirmDeleteAttTarget?.attachment.kind === 'audio'
            ? '¿Eliminar este audio?'
            : '¿Eliminar este archivo?'
        }
        description={
          confirmDeleteAttTarget
            ? `Se retirará «${confirmDeleteAttTarget.attachment.fileName}» de la conversación para todos los integrantes.${
                !confirmDeleteAttTarget.message.body.trim() &&
                confirmDeleteAttTarget.message.attachments.length <= 1
                  ? ' Como no tiene texto adicional, el mensaje completo también se eliminará.'
                  : ''
              }`
            : ''
        }
        confirmLabel="Eliminar"
        loading={deletingBusy}
        onCancel={() => !deletingBusy && setConfirmDeleteAttTarget(null)}
        onConfirm={async () => {
          if (!confirmDeleteAttTarget) return;
          setDeletingBusy(true);
          try {
            await onDeleteAttachment(
              confirmDeleteAttTarget.message.id,
              confirmDeleteAttTarget.attachment.id
            );
            setConfirmDeleteAttTarget(null);
          } finally {
            setDeletingBusy(false);
          }
        }}
      />

      {/* Report Modal */}
      {onReportChat && (
        <ReportChatModal
          open={reportOpen}
          roomName={room.name}
          targetMessage={reportTargetMsg}
          onSubmit={onReportChat}
          onClose={() => {
            setReportOpen(false);
            setReportTargetMsg(null);
          }}
        />
      )}
    </section>
  );
}
