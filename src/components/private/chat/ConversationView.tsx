import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  Bell,
  BellOff,
  FolderKanban,
  Forward,
  Globe2,
  Info,
  Loader2,
  Pin,
  Search,
  Shield,
  Upload,
  X,
} from 'lucide-react';
import { apiRequest } from '../../../lib/apiClient';
import type {
  ChatAttachment,
  ChatMessage,
  ChatPinItem,
  ChatRoom,
  ChatRoomMemberSummary,
} from '../../../types/cmj';
import { AvatarBadge } from '../../public/AvatarBadge';
import { Composer } from './Composer';
import { MessageBubble } from './MessageBubble';

function formatDayLabel(iso: string): string {
  const date = new Date(iso);
  const now = new Date();
  if (date.toDateString() === now.toDateString()) return 'Hoy';
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return 'Ayer';
  return new Intl.DateTimeFormat('es-CO', {
    day: 'numeric',
    month: 'long',
    year: date.getFullYear() === now.getFullYear() ? undefined : 'numeric',
  }).format(date);
}

function formatLastSeenShort(iso?: string): string {
  if (!iso) return 'Desconectado';
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return 'Desconectado';
  const diffMin = Math.floor((Date.now() - ms) / 60000);
  if (diffMin < 1) return 'Últ. vez hace un momento';
  if (diffMin < 60) return `Últ. vez hace ${diffMin} min`;
  return `Últ. vez ${new Intl.DateTimeFormat('es-CO', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ms))}`;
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
  onBackMobile,
  onToggleInfo,
  onToggleMute,
  onLoadOlder,
  onSendMessage,
  onEditMessage,
  onDeleteMessage,
  onForwardMessage,
  onToggleReaction,
  onTogglePin,
  onPreviewMedia,
  onCopySuccess,
  onError,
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
  onBackMobile: () => void;
  onToggleInfo: () => void;
  onToggleMute: () => void;
  onLoadOlder: () => Promise<void>;
  onSendMessage: (payload: {
    body: string;
    attachments: ChatAttachment[];
    replyToId?: string;
    mentions: string[];
  }) => Promise<void>;
  onEditMessage: (messageId: string, nextBody: string) => Promise<void>;
  onDeleteMessage: (messageId: string) => Promise<void>;
  onForwardMessage: (messageId: string, targetRoomId: string) => Promise<void>;
  onToggleReaction: (messageId: string, emojiKey: string, currentlyReacted: boolean) => Promise<void>;
  onTogglePin: (message: ChatMessage) => Promise<void>;
  onPreviewMedia: (att: ChatAttachment, senderName: string) => void;
  onCopySuccess: () => void;
  onError: (msg: string) => void;
}) {
  const [replyingTo, setReplyingTo] = useState<ChatMessage | null>(null);
  const [editingMessage, setEditingMessage] = useState<ChatMessage | null>(null);
  const [forwardingMessage, setForwardingMessage] = useState<ChatMessage | null>(null);
  const [forwardingBusy, setForwardingBusy] = useState<string | null>(null);
  const [confirmDeleteMsg, setConfirmDeleteMsg] = useState<ChatMessage | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<ChatMessage[]>([]);
  const [searching, setSearching] = useState(false);
  const [highlightedMsgId, setHighlightedMsgId] = useState<string | null>(null);

  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const [unseenBelow, setUnseenBelow] = useState(0);
  const [dragOverlay, setDragOverlay] = useState(false);
  const [droppedFiles, setDroppedFiles] = useState<File[] | null>(null);
  const [pinIndex, setPinIndex] = useState(0);

  const feedRef = useRef<HTMLDivElement | null>(null);
  const prevRoomIdRef = useRef<string>(room.id);
  const prevMsgCountRef = useRef<number>(messages.length);
  const nearBottomRef = useRef<boolean>(true);

  const canModerate = room.myRole === 'admin' || canModerateGlobal;
  const isGroupRoom = room.type !== 'direct';

  // Reset UI local al cambiar de sala
  useEffect(() => {
    setReplyingTo(null);
    setEditingMessage(null);
    setForwardingMessage(null);
    setConfirmDeleteMsg(null);
    setSearchOpen(false);
    setSearchQuery('');
    setSearchResults([]);
    setHighlightedMsgId(null);
    setShowScrollBottom(false);
    setUnseenBelow(0);
    setPinIndex(0);
    nearBottomRef.current = true;
    prevRoomIdRef.current = room.id;
  }, [room.id]);

  // Auto-scroll inteligente cuando llegan mensajes
  useEffect(() => {
    const el = feedRef.current;
    if (!el) return;

    const countChanged = messages.length !== prevMsgCountRef.current;
    const isInitialOrSwitch = prevRoomIdRef.current === room.id && prevMsgCountRef.current === 0 && messages.length > 0;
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

  // Búsqueda dentro de la sala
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

  const statusText =
    typingUsers.length > 0
      ? typingUsers.length === 1
        ? `${typingUsers[0].fullName.split(' ')[0]} está escribiendo...`
        : `${typingUsers.length} consejeros están escribiendo...`
      : room.type === 'direct' && room.otherMember
      ? room.otherMember.online
        ? 'En línea'
        : formatLastSeenShort(room.otherMember.lastSeenAt)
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
      className="relative flex-1 flex flex-col min-w-0 h-full bg-[var(--cmj-bg)]"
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
      <header className="flex items-center justify-between gap-2 px-3 sm:px-4 py-2.5 border-b border-[var(--cmj-border)] bg-[var(--cmj-surface)] shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={onBackMobile}
            aria-label="Volver a lista de chats"
            className="lg:hidden min-h-[40px] min-w-[40px] rounded-xl hover:bg-[var(--cmj-surface-muted)] flex items-center justify-center cursor-pointer shrink-0"
          >
            <ArrowLeft className="h-5 w-5" />
          </button>

          {room.type === 'direct' && room.otherMember ? (
            <AvatarBadge
              name={room.otherMember.fullName}
              photoUrl={room.otherMember.photoUrl}
              thumbUrl={room.otherMember.thumbUrl}
              accentColor={room.otherMember.accentColor}
              statusIndicator={room.otherMember.online ? 'active' : 'inactive'}
              size="sm"
            />
          ) : (
            <div
              className="h-9 w-9 rounded-2xl flex items-center justify-center shrink-0 text-white"
              style={{
                backgroundColor:
                  room.type === 'general'
                    ? '#047857'
                    : room.type === 'board'
                    ? '#003893'
                    : room.accentColor || '#059669',
              }}
            >
              {room.type === 'general' ? (
                <Globe2 className="h-4 w-4" />
              ) : room.type === 'board' ? (
                <Shield className="h-4 w-4" />
              ) : (
                <FolderKanban className="h-4 w-4" />
              )}
            </div>
          )}

          <div className="min-w-0">
            <h2 className="text-sm font-extrabold text-[var(--cmj-text)] truncate">
              {room.name}
            </h2>
            <p
              className={`text-[11px] truncate ${
                typingUsers.length > 0
                  ? 'text-emerald-700 dark:text-emerald-400 font-semibold'
                  : 'text-[var(--cmj-text-muted)]'
              }`}
            >
              {statusText}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setSearchOpen((v) => !v)}
            aria-label="Buscar mensajes en sala"
            title="Buscar en conversación"
            className={`min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center cursor-pointer ${
              searchOpen
                ? 'bg-emerald-700 text-white'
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
            className="min-h-[40px] min-w-[40px] rounded-xl text-[var(--cmj-text-muted)] hover:bg-[var(--cmj-surface-muted)] hover:text-[var(--cmj-text)] flex items-center justify-center cursor-pointer"
          >
            {room.muted ? <BellOff className="h-4 w-4 text-amber-600" /> : <Bell className="h-4 w-4" />}
          </button>

          <button
            type="button"
            onClick={onToggleInfo}
            aria-label="Información de la sala"
            title="Miembros, fijados y archivos"
            className={`min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center cursor-pointer ${
              infoOpen
                ? 'bg-emerald-700 text-white'
                : 'text-[var(--cmj-text-muted)] hover:bg-[var(--cmj-surface-muted)] hover:text-[var(--cmj-text)]'
            }`}
          >
            <Info className="h-4 w-4" />
          </button>
        </div>
      </header>

      {/* Search Bar */}
      {searchOpen && (
        <div className="border-b border-[var(--cmj-border)] bg-[var(--cmj-surface)] px-3 py-2 space-y-2 shrink-0">
          <div className="flex items-center gap-2">
            <Search className="h-4 w-4 text-[var(--cmj-text-muted)] shrink-0" />
            <input
              type="search"
              autoFocus
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar palabra clave en esta sala..."
              className="flex-1 bg-transparent text-xs focus:outline-none text-[var(--cmj-text)]"
            />
            {searching && <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-600" />}
            <button
              type="button"
              onClick={() => {
                setSearchOpen(false);
                setSearchQuery('');
                setSearchResults([]);
              }}
              aria-label="Cerrar búsqueda"
              className="p-1 text-[var(--cmj-text-muted)] hover:text-[var(--cmj-text)] cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          {searchResults.length > 0 && (
            <div className="max-h-40 overflow-y-auto space-y-1 pt-1 border-t border-[var(--cmj-border)]">
              {searchResults.map((hit) => (
                <button
                  key={hit.id}
                  type="button"
                  onClick={() => jumpToMessage(hit.id)}
                  className="w-full text-left rounded-lg px-2.5 py-1.5 hover:bg-[var(--cmj-surface-muted)] cursor-pointer flex items-center justify-between gap-2 text-xs"
                >
                  <span className="truncate">
                    <strong className="font-bold">{hit.senderName}:</strong> {hit.body}
                  </span>
                  <span className="text-[10px] text-[var(--cmj-text-muted)] font-mono-num shrink-0">
                    {formatDayLabel(hit.createdAt)}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Pinned Banner */}
      {activePin && activePin.message && (
        <div className="flex items-center justify-between gap-2 px-3 sm:px-4 py-2 border-b border-[var(--cmj-border)] bg-amber-50/70 dark:bg-amber-950/20 text-xs shrink-0">
          <button
            type="button"
            onClick={() => {
              jumpToMessage(activePin.messageId);
              if (pins.length > 1) setPinIndex((i) => (i + 1) % pins.length);
            }}
            className="flex items-center gap-2 min-w-0 flex-1 text-left cursor-pointer"
          >
            <Pin className="h-3.5 w-3.5 text-amber-600 shrink-0" />
            <div className="min-w-0">
              <span className="font-bold text-amber-800 dark:text-amber-300">
                Fijado{pins.length > 1 ? ` (${(pinIndex % pins.length) + 1}/${pins.length})` : ''}:{' '}
              </span>
              <span className="text-[var(--cmj-text)] truncate">
                {activePin.message.body || 'Archivo adjunto'}
              </span>
            </div>
          </button>
        </div>
      )}

      {/* Message List Feed */}
      <div
        ref={feedRef}
        onScroll={handleFeedScroll}
        className="flex-1 overflow-y-auto px-2 sm:px-4 py-4 space-y-1"
      >
        {loadingMessages ? (
          <div className="h-full flex flex-col items-center justify-center gap-2 text-[var(--cmj-text-muted)]">
            <Loader2 className="h-6 w-6 animate-spin text-emerald-600" />
            <p className="text-xs">Cargando conversación...</p>
          </div>
        ) : (
          <>
            {hasMore && (
              <div className="flex justify-center pb-3">
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={onLoadOlder}
                  className="px-3 py-1.5 rounded-xl border border-[var(--cmj-border)] bg-[var(--cmj-surface)] text-xs font-semibold text-[var(--cmj-text-muted)] hover:text-[var(--cmj-text)] cursor-pointer disabled:opacity-50"
                >
                  {loadingMore ? 'Cargando anteriores...' : 'Cargar mensajes anteriores'}
                </button>
              </div>
            )}

            {messages.length === 0 ? (
              <div className="h-full min-h-[240px] flex flex-col items-center justify-center text-center px-6 space-y-2">
                <p className="text-sm font-bold text-[var(--cmj-text)]">
                  Aún no hay mensajes en {room.name}
                </p>
                <p className="text-xs text-[var(--cmj-text-muted)] max-w-sm">
                  Envía el primer mensaje, adjunta documentos del Consejo o graba una nota de voz.
                </p>
              </div>
            ) : (
              messages.map((msg, idx) => {
                const prev = idx > 0 ? messages[idx - 1] : null;
                const currDay = new Date(msg.createdAt).toDateString();
                const prevDay = prev ? new Date(prev.createdAt).toDateString() : '';
                const showDateSep = !prev || currDay !== prevDay;
                const gapMs = prev
                  ? Date.parse(msg.createdAt) - Date.parse(prev.createdAt)
                  : 999_999;
                const showSenderHeader =
                  showDateSep || !prev || prev.senderUid !== msg.senderUid || gapMs > 5 * 60 * 1000;

                return (
                  <React.Fragment key={msg.id}>
                    {showDateSep && (
                      <div className="flex items-center justify-center my-4">
                        <span className="text-[11px] font-semibold text-[var(--cmj-text-muted)] bg-[var(--cmj-surface)] border border-[var(--cmj-border)] rounded-lg px-3 py-0.5">
                          {formatDayLabel(msg.createdAt)}
                        </span>
                      </div>
                    )}

                    <MessageBubble
                      message={msg}
                      isOwn={msg.senderUid === myUid}
                      showSenderHeader={showSenderHeader}
                      isGroupRoom={isGroupRoom}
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
                      onDelete={(m) => setConfirmDeleteMsg(m)}
                      onForward={(m) => setForwardingMessage(m)}
                      onToggleReaction={(msgId, emojiKey, reacted) =>
                        onToggleReaction(msgId, emojiKey, reacted)
                      }
                      onTogglePin={(m) => onTogglePin(m)}
                      onJumpToMessage={jumpToMessage}
                      onPreviewMedia={onPreviewMedia}
                      onCopySuccess={onCopySuccess}
                    />
                  </React.Fragment>
                );
              })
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
          className="absolute bottom-20 right-4 z-20 min-h-[40px] px-3 rounded-full bg-[var(--cmj-surface)] border border-[var(--cmj-border)] shadow-lg flex items-center gap-1.5 text-xs font-bold text-emerald-700 dark:text-emerald-400 hover:bg-[var(--cmj-surface-muted)] cursor-pointer"
        >
          <ArrowDown className="h-4 w-4" />
          {unseenBelow > 0 && <span>{unseenBelow} nuevos</span>}
        </button>
      )}

      {/* Composer */}
      <Composer
        roomId={room.id}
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
      />

      {/* Forward Modal */}
      {forwardingMessage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Reenviar mensaje"
          onClick={() => setForwardingMessage(null)}
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border border-[var(--cmj-border)] bg-[var(--cmj-surface)] shadow-2xl overflow-hidden flex flex-col max-h-[75vh]"
          >
            <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-[var(--cmj-border)]">
              <div className="flex items-center gap-2">
                <Forward className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                <h3 className="text-sm font-extrabold">Reenviar mensaje a...</h3>
              </div>
              <button
                type="button"
                onClick={() => setForwardingMessage(null)}
                className="p-1.5 rounded-lg hover:bg-[var(--cmj-surface-muted)] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="overflow-y-auto p-2 space-y-1">
              {rooms
                .filter((r) => r.id !== room.id)
                .map((target) => (
                  <button
                    key={target.id}
                    type="button"
                    disabled={forwardingBusy === target.id}
                    onClick={async () => {
                      setForwardingBusy(target.id);
                      try {
                        await onForwardMessage(forwardingMessage.id, target.id);
                        setForwardingMessage(null);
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
          </div>
        </div>
      )}

      {/* Confirm Delete Modal */}
      {confirmDeleteMsg && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirmar eliminación"
          onClick={() => setConfirmDeleteMsg(null)}
          className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm rounded-2xl border border-[var(--cmj-border)] bg-[var(--cmj-surface)] shadow-2xl p-5 space-y-4"
          >
            <div className="space-y-1">
              <h3 className="text-sm font-extrabold">¿Eliminar este mensaje?</h3>
              <p className="text-xs text-[var(--cmj-text-muted)]">
                El contenido y sus adjuntos se retirarán de la conversación para todos los integrantes.
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteMsg(null)}
                className="px-4 py-2 rounded-xl border border-[var(--cmj-border)] text-xs font-semibold hover:bg-[var(--cmj-surface-muted)] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={deletingBusy}
                onClick={async () => {
                  setDeletingBusy(true);
                  try {
                    await onDeleteMessage(confirmDeleteMsg.id);
                    setConfirmDeleteMsg(null);
                  } finally {
                    setDeletingBusy(false);
                  }
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                {deletingBusy ? 'Eliminando...' : 'Eliminar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
