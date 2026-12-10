import React, { useState } from 'react';
import {
  AlertCircle,
  BarChart3,
  Calendar,
  CalendarPlus,
  Check,
  Clock,
  Copy,
  ExternalLink,
  EyeOff,
  Flag,
  Forward,
  Loader2,
  MapPin,
  MessageSquare,
  MoreHorizontal,
  Pencil,
  Pin,
  PinOff,
  Reply,
  RotateCcw,
  SmilePlus,
  Star,
  Trash2,
  WifiOff,
} from 'lucide-react';
import { formatMessageTime } from '../../../lib/formatters';
import { downloadIcsFile } from '../../../lib/offlineLiteStore';
import type { ChatAttachment, ChatMeetingRsvpStatus, ChatMessage } from '../../../types/cmj';
import { VerifiedBadge } from '../../VerifiedBadge';
import { AvatarBadge } from '../../public/AvatarBadge';
import { AttachmentCard } from './AttachmentCard';
import { useAuthorizedMediaUrl } from './chatMediaCache';
import {
  getCmjEmojiByKey,
  isOnlyCmjEmojis,
  renderMessageBodyWithEmojis,
} from './cmjEmojis';
import { EmojiPicker } from './EmojiPicker';
import { MessageReceiptsPopover } from './MessageReceiptsPopover';

const SENDER_NAME_COLORS = [
  'text-emerald-700 dark:text-emerald-400',
  'text-blue-700 dark:text-blue-400',
  'text-amber-700 dark:text-amber-400',
  'text-purple-700 dark:text-purple-400',
  'text-rose-700 dark:text-rose-400',
  'text-teal-700 dark:text-teal-400',
];

function senderColorClass(uid: string): string {
  let hash = 0;
  for (let i = 0; i < uid.length; i++) {
    hash = (hash + uid.charCodeAt(i) * (i + 3)) % SENDER_NAME_COLORS.length;
  }
  return SENDER_NAME_COLORS[hash];
}

function safeExternalHref(raw?: string): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw);
    if (u.protocol === 'https:' || u.protocol === 'http:') return u.toString();
    return null;
  } catch {
    return null;
  }
}

function describeViewOnceContent(message: ChatMessage): string {
  if (!message.attachments || message.attachments.length === 0) {
    return 'Mensaje de texto';
  }
  const labels = Array.from(
    new Set(
      message.attachments.map((att) => {
        if (att.kind === 'image') return 'Foto';
        if (att.kind === 'video') return 'Video';
        if (att.kind === 'voice') return 'Nota de voz';
        if (att.kind === 'audio') return 'Audio';
        if (att.kind === 'pdf') return 'PDF';
        if (att.kind === 'word') return 'Documento Word';
        if (att.kind === 'excel') return 'Hoja Excel';
        if (att.kind === 'powerpoint') return 'Presentación';
        if (att.kind === 'zip') return 'Archivo comprimido';
        if (att.kind === 'text') return 'Archivo de texto';
        return 'Archivo';
      })
    )
  );
  if (message.attachments.length > 1 && labels.length === 1) {
    return `${message.attachments.length} ${labels[0].toLowerCase()}s`;
  }
  return labels.join(' · ');
}

function AuthorizedImageTile({
  attachment,
  onClick,
  canDelete = false,
  onDelete,
  single = false,
}: {
  attachment: ChatAttachment;
  onClick: () => void;
  canDelete?: boolean;
  onDelete?: () => void;
  single?: boolean;
}) {
  const { src, loading, error } = useAuthorizedMediaUrl(attachment.url);

  if (loading) {
    return (
      <div
        className={`rounded-xl bg-slate-200 dark:bg-slate-800 flex items-center justify-center ${
          single ? 'w-56 h-40' : 'h-32 w-full'
        }`}
      >
        <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
      </div>
    );
  }
  if (error || !src) {
    return (
      <div
        className={`relative rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/70 flex items-center justify-center text-[11px] text-slate-500 p-3 ${
          single ? 'w-52 h-24' : 'h-28 w-full'
        }`}
      >
        <span>No se pudo cargar imagen</span>
        {canDelete && onDelete && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onDelete();
            }}
            title="Eliminar foto"
            aria-label="Eliminar foto"
            className="absolute top-1.5 right-1.5 h-8 w-8 rounded-lg bg-slate-900/80 text-white hover:bg-rose-600 flex items-center justify-center cursor-pointer shadow"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      className={`group/tile relative overflow-hidden rounded-xl border border-black/10 dark:border-white/10 ${
        single ? 'max-w-[280px] max-h-[280px]' : 'h-36 w-full'
      }`}
    >
      <button
        type="button"
        onClick={onClick}
        className="block w-full h-full cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
      >
        <img
          src={src}
          alt={attachment.fileName}
          loading="lazy"
          className="w-full h-full object-cover hover:scale-[1.02] transition-transform duration-200"
        />
      </button>
      {canDelete && onDelete && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
          title="Eliminar foto"
          aria-label="Eliminar foto"
          className="absolute top-1.5 right-1.5 h-8 w-8 rounded-lg bg-slate-950/75 text-white hover:bg-rose-600 flex items-center justify-center cursor-pointer shadow-md opacity-95 sm:opacity-0 sm:group-hover/tile:opacity-100 focus-visible:opacity-100 transition-opacity"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}

export function MessageBubble({
  message,
  myUid,
  isOwn,
  showSenderHeader,
  isLastInGroup = true,
  canModerate,
  otherLastReadAt,
  highlighted,
  onReply,
  onEdit,
  onDelete,
  onDeleteAttachment,
  onForward,
  onToggleReaction,
  onTogglePin,
  onToggleStar,
  onVotePoll,
  onClosePoll,
  onRsvpMeeting,
  onOpenDirectChat,
  onReportMessage,
  onRetryOffline,
  onViewProfile,
  onJumpToMessage,
  onPreviewMedia,
  onOpenViewOnce,
  openingViewOnce = false,
  onCopySuccess,
}: {
  message: ChatMessage;
  myUid?: string;
  isOwn: boolean;
  showSenderHeader: boolean;
  isLastInGroup?: boolean;
  canModerate: boolean;
  otherLastReadAt: string;
  highlighted?: boolean;
  onReply: (msg: ChatMessage) => void;
  onEdit: (msg: ChatMessage) => void;
  onDelete: (msg: ChatMessage) => void;
  onDeleteAttachment: (msg: ChatMessage, att: ChatAttachment) => void;
  onForward: (msg: ChatMessage) => void;
  onToggleReaction: (msgId: string, emojiKey: string, currentlyReacted: boolean) => void;
  onTogglePin: (msg: ChatMessage) => void;
  onToggleStar?: (msg: ChatMessage) => void;
  onVotePoll?: (messageId: string, optionId: string) => void;
  onClosePoll?: (messageId: string) => Promise<void>;
  onRsvpMeeting?: (messageId: string, status: ChatMeetingRsvpStatus) => void;
  onOpenDirectChat?: (targetUid: string) => void;
  onReportMessage?: (msg: ChatMessage) => void;
  onRetryOffline?: (msg: ChatMessage) => void;
  onViewProfile: (uid: string) => void;
  onJumpToMessage: (msgId: string) => void;
  onPreviewMedia: (att: ChatAttachment, msg: ChatMessage) => void;
  onOpenViewOnce?: (msg: ChatMessage) => void;
  openingViewOnce?: boolean;
  onCopySuccess: () => void;
}) {
  const [reactPickerOpen, setReactPickerOpen] = useState(false);
  const [actionsPinnedOpen, setActionsPinnedOpen] = useState(false);

  if (message.isSystem || message.kind === 'system') {
    return (
      <div id={`chat-msg-${message.id}`} className="flex justify-center my-2.5 px-3">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--cmj-border)] bg-[var(--cmj-surface)] px-3 py-1 text-[11px] font-medium text-[var(--cmj-text-muted)] text-center shadow-xs">
          {message.body}
        </span>
      </div>
    );
  }

  const isDeleted = Boolean(message.deletedAt);
  const isViewOnce = Boolean(message.viewOnce) && !isDeleted;
  const isOfflinePending =
    message.clientStatus === 'sending' ||
    message.clientStatus === 'queued' ||
    message.clientStatus === 'failed';
  const isCitizenSender =
    message.senderType === 'citizen' || message.senderRoleLabel === 'Ciudadano';
  const emojiOnly =
    !isDeleted &&
    !isViewOnce &&
    message.attachments.length === 0 &&
    !message.pollData &&
    !message.locationData &&
    !message.contactData &&
    !message.meetingData &&
    !message.linkPreview &&
    isOnlyCmjEmojis(message.body);
  const imageAtts = message.attachments.filter((a) => a.kind === 'image');
  const nonImageAtts = message.attachments.filter((a) => a.kind !== 'image');
  const canDeleteAny = isOwn || canModerate;

  const bubbleCornerCls = isOwn
    ? `${showSenderHeader ? '' : 'rounded-tr-md'} ${isLastInGroup ? 'rounded-br-[4px]' : 'rounded-br-md'}`
    : `${showSenderHeader ? '' : 'rounded-tl-md'} ${isLastInGroup ? 'rounded-bl-[4px]' : 'rounded-bl-md'}`;

  const previewHref = safeExternalHref(message.linkPreview?.url);

  const pollTotalVotes = message.pollData
    ? message.pollData.options.reduce(
        (acc, opt) => acc + (Array.isArray(opt.voterUids) ? opt.voterUids.length : 0),
        0
      )
    : 0;

  return (
    <div
      id={`chat-msg-${message.id}`}
      data-msg-id={message.id}
      data-incoming={!isOwn && !isDeleted ? '1' : '0'}
      className={`cmj-msg-enter group flex gap-2 px-1.5 sm:px-3 transition-colors rounded-xl ${
        isOwn ? 'justify-end' : 'justify-start'
      } ${showSenderHeader ? 'mt-3.5' : 'mt-0.5'} ${
        highlighted ? 'bg-amber-100/70 dark:bg-amber-900/25 py-1' : ''
      }`}
    >
      {/* Foto del remitente */}
      {!isOwn && (
        <div className="w-8 shrink-0 flex items-start pt-0.5">
          {showSenderHeader ? (
            isCitizenSender ? (
              <div title={`${message.senderName} (Ciudadano)`}>
                <AvatarBadge
                  name={message.senderName}
                  photoUrl={message.senderPhotoUrl}
                  thumbUrl={message.senderThumbUrl}
                  accentColor="#0f766e"
                  size="xs"
                />
              </div>
            ) : (
              <button
                type="button"
                onClick={() => onViewProfile(message.senderUid)}
                title={`Ver perfil de ${message.senderName}`}
                aria-label={`Ver perfil de ${message.senderName}`}
                className="rounded-xl cursor-pointer transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
              >
                <AvatarBadge
                  name={message.senderName}
                  photoUrl={message.senderPhotoUrl}
                  thumbUrl={message.senderThumbUrl}
                  accentColor={message.senderAccentColor}
                  size="xs"
                />
              </button>
            )
          ) : null}
        </div>
      )}

      <div className={`relative max-w-[85%] sm:max-w-[72%] flex flex-col ${isOwn ? 'items-end' : 'items-start'}`}>
        {/* Toolbar de acciones */}
        {!isDeleted && !isOfflinePending && (
          <div
            className={`flex items-center gap-1 mb-0.5 ${
              isOwn ? 'self-end flex-row-reverse' : 'self-start'
            }`}
          >
            <div
              className={`${
                actionsPinnedOpen
                  ? 'opacity-100 pointer-events-auto'
                  : 'opacity-0 pointer-events-none sm:group-hover:opacity-100 sm:group-hover:pointer-events-auto sm:focus-within:opacity-100 sm:focus-within:pointer-events-auto'
              } transition-opacity flex items-center gap-0.5 rounded-xl border border-[var(--cmj-border)] bg-[var(--cmj-surface)] shadow-md px-1 py-0.5`}
            >
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setReactPickerOpen((v) => !v)}
                  title="Reaccionar"
                  aria-label="Reaccionar al mensaje"
                  className="h-8 w-8 rounded-lg flex items-center justify-center text-[var(--cmj-text-muted)] hover:bg-[var(--cmj-surface-muted)] hover:text-[var(--cmj-text)] cursor-pointer"
                >
                  <SmilePlus className="h-3.5 w-3.5" />
                </button>
                <EmojiPicker
                  open={reactPickerOpen}
                  align={isOwn ? 'right' : 'left'}
                  title="Reaccionar con emoji CMJ"
                  onSelect={(emojiKey) => {
                    const existing = message.reactions.find((r) => r.emojiKey === emojiKey);
                    onToggleReaction(message.id, emojiKey, Boolean(existing?.reactedByMe));
                    setActionsPinnedOpen(false);
                  }}
                  onClose={() => setReactPickerOpen(false)}
                />
              </div>

              <button
                type="button"
                onClick={() => {
                  onReply(message);
                  setActionsPinnedOpen(false);
                }}
                title="Responder"
                aria-label="Responder mensaje"
                className="h-8 w-8 rounded-lg flex items-center justify-center text-[var(--cmj-text-muted)] hover:bg-[var(--cmj-surface-muted)] hover:text-[var(--cmj-text)] cursor-pointer"
              >
                <Reply className="h-3.5 w-3.5" />
              </button>

              {!isViewOnce && onToggleStar && (
                <button
                  type="button"
                  onClick={() => {
                    onToggleStar(message);
                    setActionsPinnedOpen(false);
                  }}
                  title={message.isStarred ? 'Quitar destacado' : 'Destacar mensaje'}
                  aria-label={message.isStarred ? 'Quitar destacado' : 'Destacar mensaje'}
                  className={`h-8 w-8 rounded-lg flex items-center justify-center cursor-pointer ${
                    message.isStarred
                      ? 'text-amber-500 bg-amber-50 dark:bg-amber-950/40'
                      : 'text-[var(--cmj-text-muted)] hover:bg-[var(--cmj-surface-muted)] hover:text-[var(--cmj-text)]'
                  }`}
                >
                  <Star className={`h-3.5 w-3.5 ${message.isStarred ? 'fill-amber-400' : ''}`} />
                </button>
              )}

              {!isViewOnce && message.body && (
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(message.body).then(onCopySuccess).catch(() => undefined);
                    setActionsPinnedOpen(false);
                  }}
                  title="Copiar texto"
                  aria-label="Copiar texto"
                  className="h-8 w-8 rounded-lg flex items-center justify-center text-[var(--cmj-text-muted)] hover:bg-[var(--cmj-surface-muted)] hover:text-[var(--cmj-text)] cursor-pointer"
                >
                  <Copy className="h-3.5 w-3.5" />
                </button>
              )}

              {!isViewOnce && (
                <button
                  type="button"
                  onClick={() => {
                    onForward(message);
                    setActionsPinnedOpen(false);
                  }}
                  title="Reenviar a otro chat"
                  aria-label="Reenviar mensaje"
                  className="h-8 w-8 rounded-lg flex items-center justify-center text-[var(--cmj-text-muted)] hover:bg-[var(--cmj-surface-muted)] hover:text-[var(--cmj-text)] cursor-pointer"
                >
                  <Forward className="h-3.5 w-3.5" />
                </button>
              )}

              {!isViewOnce && canModerate && (
                <button
                  type="button"
                  onClick={() => {
                    onTogglePin(message);
                    setActionsPinnedOpen(false);
                  }}
                  title={message.isPinned ? 'Desfijar mensaje' : 'Fijar mensaje'}
                  aria-label={message.isPinned ? 'Desfijar mensaje' : 'Fijar mensaje'}
                  className={`h-8 w-8 rounded-lg flex items-center justify-center cursor-pointer ${
                    message.isPinned
                      ? 'text-amber-600 bg-amber-50 dark:bg-amber-950/40'
                      : 'text-[var(--cmj-text-muted)] hover:bg-[var(--cmj-surface-muted)] hover:text-[var(--cmj-text)]'
                  }`}
                >
                  {message.isPinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
                </button>
              )}

              {!isViewOnce && isOwn && message.kind === 'text' && (
                <button
                  type="button"
                  onClick={() => {
                    onEdit(message);
                    setActionsPinnedOpen(false);
                  }}
                  title="Editar mensaje"
                  aria-label="Editar mensaje"
                  className="h-8 w-8 rounded-lg flex items-center justify-center text-[var(--cmj-text-muted)] hover:bg-[var(--cmj-surface-muted)] hover:text-[var(--cmj-text)] cursor-pointer"
                >
                  <Pencil className="h-3.5 w-3.5" />
                </button>
              )}

              {!isOwn && onReportMessage && (
                <button
                  type="button"
                  onClick={() => {
                    onReportMessage(message);
                    setActionsPinnedOpen(false);
                  }}
                  title="Reportar mensaje"
                  aria-label="Reportar mensaje"
                  className="h-8 w-8 rounded-lg flex items-center justify-center text-amber-600 hover:bg-amber-50 dark:hover:bg-amber-950/40 cursor-pointer"
                >
                  <Flag className="h-3.5 w-3.5" />
                </button>
              )}

              <button
                type="button"
                onClick={() => {
                  onDelete(message);
                  setActionsPinnedOpen(false);
                }}
                title="Eliminar mensaje"
                aria-label="Eliminar mensaje"
                className="h-8 w-8 rounded-lg flex items-center justify-center text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => setActionsPinnedOpen((v) => !v)}
              aria-label="Opciones del mensaje"
              title="Más opciones (responder, reaccionar, destacar, eliminar)"
              className={`min-h-[32px] min-w-[32px] rounded-lg flex items-center justify-center transition-colors cursor-pointer sm:opacity-60 sm:group-hover:opacity-100 ${
                actionsPinnedOpen
                  ? 'bg-[var(--cmj-accent)] text-[var(--cmj-accent-contrast)] opacity-100'
                  : 'text-[var(--cmj-text-muted)] hover:bg-[var(--cmj-surface-muted)]'
              }`}
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Burbuja principal */}
        <div
          className={`rounded-2xl px-3.5 py-2.5 transition-colors ${bubbleCornerCls} ${
            isDeleted
              ? 'border border-dashed border-[var(--cmj-border)] bg-[var(--cmj-surface-muted)] text-[var(--cmj-text-muted)] italic'
              : emojiOnly
              ? 'bg-transparent shadow-none px-1 py-0.5'
              : isOwn
              ? message.clientStatus === 'failed'
                ? 'bg-gradient-to-br from-[var(--cmj-accent)] to-[var(--cmj-accent-strong)] border-2 border-rose-400 text-[var(--cmj-accent-contrast)] shadow-sm'
                : message.clientStatus === 'queued'
                ? 'bg-gradient-to-br from-[var(--cmj-accent)] to-[var(--cmj-accent-strong)] border-2 border-amber-300/80 text-[var(--cmj-accent-contrast)] shadow-sm'
                : 'bg-gradient-to-br from-[var(--cmj-accent)] to-[var(--cmj-accent-strong)] text-[var(--cmj-accent-contrast)] shadow-sm'
              : 'bg-[var(--cmj-surface)] border border-[var(--cmj-border)] text-[var(--cmj-text)] shadow-xs'
          }`}
        >
          {/* Identidad completa */}
          {!isDeleted && showSenderHeader && (
            isCitizenSender ? (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] mb-1.5">
                <span className="font-bold text-teal-700 dark:text-teal-300">
                  {message.senderName}
                </span>
                <span aria-hidden="true" className="text-[var(--cmj-text-muted)]">·</span>
                <span className="font-semibold text-teal-700 dark:text-teal-400">
                  Ciudadano
                </span>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => onViewProfile(message.senderUid)}
                title={`Ver perfil completo de ${message.senderName}`}
                className={`group/sender flex items-center gap-1.5 text-[11px] mb-1.5 text-left cursor-pointer hover:underline ${
                  isOwn && !emojiOnly ? 'text-[var(--cmj-accent-contrast)]' : ''
                }`}
              >
                <span
                  className={`font-bold inline-flex items-center gap-1 ${
                    isOwn && !emojiOnly
                      ? 'text-[var(--cmj-accent-contrast)]'
                      : senderColorClass(message.senderUid)
                  }`}
                >
                  {message.senderName}
                  {message.senderVerificado && <VerifiedBadge size="xs" />}
                </span>
                <span
                  aria-hidden="true"
                  className={
                    isOwn && !emojiOnly
                      ? 'text-[var(--cmj-accent-contrast)] opacity-70'
                      : 'text-[var(--cmj-text-muted)]'
                  }
                >
                  ·
                </span>
                <span
                  className={`truncate ${
                    isOwn && !emojiOnly
                      ? 'text-[var(--cmj-accent-contrast)] opacity-85'
                      : 'text-[var(--cmj-text-muted)]'
                  }`}
                >
                  {message.senderRoleLabel}
                </span>
              </button>
            )
          )}

          {/* Indicador de reenvío */}
          {!isDeleted && message.forwardedFrom && (
            <div
              className={`flex items-center gap-1 text-[11px] italic mb-1.5 ${
                isOwn ? 'text-[var(--cmj-accent-contrast)] opacity-85' : 'text-[var(--cmj-text-muted)]'
              }`}
            >
              <Forward className="h-3 w-3 shrink-0" />
              <span>
                Reenviado desde {message.forwardedFrom.fromRoomName} ({message.forwardedFrom.fromSenderName})
              </span>
            </div>
          )}

          {/* Cita de respuesta */}
          {!isDeleted && message.replyTo && (
            <button
              type="button"
              onClick={() => onJumpToMessage(message.replyTo!.id)}
              className={`w-full flex items-stretch gap-2 text-left rounded-xl px-2.5 py-1.5 mb-2 text-xs cursor-pointer transition-colors ${
                isOwn
                  ? 'bg-[var(--cmj-accent-contrast)]/12 hover:bg-[var(--cmj-accent-contrast)]/20 text-[var(--cmj-accent-contrast)]'
                  : 'bg-[var(--cmj-surface-muted)] hover:bg-slate-200/80 dark:hover:bg-slate-800 text-[var(--cmj-text)]'
              }`}
            >
              <span
                aria-hidden="true"
                className={`w-0.5 rounded-full shrink-0 ${
                  isOwn ? 'bg-[var(--cmj-accent-contrast)]/75' : 'bg-[var(--cmj-accent)]'
                }`}
              />
              <div className="min-w-0 flex-1">
                <p className="font-bold text-[11px] truncate">{message.replyTo.senderName}</p>
                <p className="text-[11px] opacity-85 truncate">{message.replyTo.bodyPreview}</p>
              </div>
            </button>
          )}

          {isDeleted ? (
            <p className="text-xs">Mensaje eliminado</p>
          ) : isViewOnce ? (
            isOwn ? (
              <div className="flex items-center gap-2.5 rounded-xl bg-[var(--cmj-accent-contrast)]/12 border border-[var(--cmj-accent-contrast)]/20 px-3 py-2 text-xs">
                <span className="h-7 w-7 rounded-full border-2 border-dashed border-[var(--cmj-accent-contrast)]/75 text-[var(--cmj-accent-contrast)] flex items-center justify-center font-extrabold text-xs shrink-0">
                  1
                </span>
                <div className="min-w-0 flex-1">
                  <p className="font-bold text-[var(--cmj-accent-contrast)] leading-tight">
                    {describeViewOnceContent(message)} · Ver una vez
                  </p>
                  <p className="text-[11px] text-[var(--cmj-accent-contrast)] opacity-85">
                    {message.viewOnceOpenedCount && message.viewOnceOpenedCount > 0
                      ? `Abierto (${message.viewOnceOpenedCount})`
                      : 'Pendiente de abrir'}
                  </p>
                </div>
              </div>
            ) : message.viewOnceOpenedByMe ? (
              <div className="flex items-center gap-2.5 rounded-xl border border-dashed border-[var(--cmj-border)] bg-[var(--cmj-surface-muted)] px-3 py-2 text-xs text-[var(--cmj-text-muted)]">
                <span className="h-7 w-7 rounded-full border border-dashed border-slate-400 flex items-center justify-center shrink-0">
                  <EyeOff className="h-3.5 w-3.5" />
                </span>
                <div className="min-w-0">
                  <p className="font-bold leading-tight">Contenido visto · Expirado</p>
                  <p className="text-[11px] opacity-80">
                    {describeViewOnceContent(message)} de una sola vista
                  </p>
                </div>
              </div>
            ) : (
              <button
                type="button"
                disabled={openingViewOnce}
                onClick={() => onOpenViewOnce?.(message)}
                className="flex items-center gap-2.5 rounded-xl border border-amber-500/40 bg-amber-50 dark:bg-amber-950/35 hover:bg-amber-100 dark:hover:bg-amber-950/60 px-3 py-2 text-left text-xs transition-colors cursor-pointer disabled:opacity-60"
              >
                <span className="h-8 w-8 rounded-full border-2 border-dashed border-amber-600 dark:border-amber-400 text-amber-700 dark:text-amber-300 flex items-center justify-center font-extrabold text-xs shrink-0">
                  {openingViewOnce ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : '1'}
                </span>
                <div className="min-w-0">
                  <p className="font-extrabold text-amber-900 dark:text-amber-200 leading-tight">
                    {describeViewOnceContent(message)} · Ver una vez
                  </p>
                  <p className="text-[11px] text-amber-700 dark:text-amber-300/90">
                    Toca para abrir (desaparecerá al cerrar)
                  </p>
                </div>
              </button>
            )
          ) : (
            <div className="space-y-2">
              {/* Encuesta interactiva */}
              {message.kind === 'poll' && message.pollData && (
                <div className="space-y-2 min-w-[230px] sm:min-w-[260px]">
                  <div className="flex items-start gap-2">
                    <BarChart3
                      className={`h-4 w-4 shrink-0 mt-0.5 ${
                        isOwn ? 'text-[var(--cmj-accent-contrast)] opacity-90' : 'text-[var(--cmj-accent)]'
                      }`}
                    />
                    <div>
                      <p className="text-sm font-extrabold leading-snug">
                        {message.pollData.question}
                      </p>
                      <p
                        className={`text-[10px] ${
                          isOwn ? 'text-[var(--cmj-accent-contrast)] opacity-85' : 'text-[var(--cmj-text-muted)]'
                        }`}
                      >
                        {message.pollData.allowMultiple
                          ? 'Múltiples opciones permitidas'
                          : 'Selecciona una opción'}
                      </p>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    {message.pollData.options.map((opt) => {
                      const voters = Array.isArray(opt.voterUids) ? opt.voterUids : [];
                      const voted = Boolean(myUid && voters.includes(myUid));
                      const pct =
                        pollTotalVotes > 0 ? Math.round((voters.length / pollTotalVotes) * 100) : 0;
                      const isClosed = Boolean(message.pollData?.closed);
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={isClosed}
                          onClick={() => !isClosed && onVotePoll?.(message.id, opt.id)}
                          className={`relative w-full overflow-hidden rounded-xl border px-3 py-2 text-left text-xs transition-colors ${
                            isClosed ? 'cursor-default opacity-90' : 'cursor-pointer'
                          } ${
                            isOwn
                              ? voted
                                ? 'border-[var(--cmj-accent-contrast)] bg-[var(--cmj-accent-contrast)]/20 text-[var(--cmj-accent-contrast)]'
                                : 'border-[var(--cmj-accent-contrast)]/25 bg-[var(--cmj-accent-contrast)]/10 hover:bg-[var(--cmj-accent-contrast)]/18 text-[var(--cmj-accent-contrast)]'
                              : voted
                              ? 'border-[var(--cmj-accent)] bg-emerald-50/70 dark:bg-emerald-950/35 text-[var(--cmj-text)]'
                              : 'border-[var(--cmj-border)] bg-[var(--cmj-surface-muted)] hover:bg-slate-200/70 dark:hover:bg-slate-800 text-[var(--cmj-text)]'
                          }`}
                        >
                          <div
                            className={`absolute inset-y-0 left-0 transition-all duration-300 ${
                              isOwn
                                ? 'bg-[var(--cmj-accent-contrast)]/18'
                                : 'bg-emerald-500/15 dark:bg-emerald-500/20'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                          <div className="relative flex items-center justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 font-semibold min-w-0">
                              <span
                                className={`h-4 w-4 rounded-full border flex items-center justify-center shrink-0 ${
                                  voted
                                    ? isOwn
                                      ? 'border-[var(--cmj-accent-contrast)] bg-[var(--cmj-accent-contrast)] text-[var(--cmj-accent)]'
                                      : 'border-[var(--cmj-accent)] bg-[var(--cmj-accent)] text-[var(--cmj-accent-contrast)]'
                                    : isOwn
                                    ? 'border-[var(--cmj-accent-contrast)]/60'
                                    : 'border-slate-400'
                                }`}
                              >
                                {voted && <Check className="h-2.5 w-2.5" />}
                              </span>
                              <span className="truncate">{opt.text}</span>
                            </span>
                            <span className="font-mono-num text-[11px] font-bold shrink-0">
                              {voters.length} ({pct}%)
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                    <p
                      className={`text-[10px] font-mono-num ${
                        isOwn ? 'text-[var(--cmj-accent-contrast)] opacity-85' : 'text-[var(--cmj-text-muted)]'
                      }`}
                    >
                      {pollTotalVotes}{' '}
                      {pollTotalVotes === 1 ? 'voto registrado' : 'votos registrados'}
                      {message.pollData.closed && (
                        <span className="font-sans font-semibold ml-1.5">
                          · Encuesta cerrada
                          {message.pollData.closedByName
                            ? ` por ${message.pollData.closedByName}`
                            : ''}
                        </span>
                      )}
                    </p>
                    {!message.pollData.closed && (isOwn || canModerate) && onClosePoll && (
                      <button
                        type="button"
                        onClick={() => void onClosePoll(message.id)}
                        className={`text-[10px] font-bold underline cursor-pointer ${
                          isOwn
                            ? 'text-[var(--cmj-accent-contrast)]'
                            : 'text-rose-600 dark:text-rose-400 hover:text-rose-700'
                        }`}
                      >
                        Cerrar encuesta
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Tarjeta de Ubicación */}
              {message.kind === 'location' && message.locationData && (
                <div
                  className={`rounded-xl border p-3 space-y-2 min-w-[220px] ${
                    isOwn
                      ? 'border-[var(--cmj-accent-contrast)]/25 bg-[var(--cmj-accent-contrast)]/12 text-[var(--cmj-accent-contrast)]'
                      : 'border-[var(--cmj-border)] bg-[var(--cmj-surface-muted)] text-[var(--cmj-text)]'
                  }`}
                >
                  <div className="flex items-start gap-2.5">
                    <div
                      className={`h-9 w-9 rounded-xl flex items-center justify-center shrink-0 ${
                        isOwn
                          ? 'bg-[var(--cmj-accent-contrast)] text-[var(--cmj-accent)]'
                          : 'bg-[var(--cmj-accent)] text-[var(--cmj-accent-contrast)]'
                      }`}
                    >
                      <MapPin className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold leading-snug">{message.locationData.label}</p>
                      {message.locationData.address && (
                        <p className="text-[11px] opacity-85 leading-snug mt-0.5">
                          {message.locationData.address}
                        </p>
                      )}
                      <p className="text-[10px] font-mono-num opacity-75 mt-1">
                        {message.locationData.lat.toFixed(5)}, {message.locationData.lng.toFixed(5)}
                      </p>
                    </div>
                  </div>
                  <a
                    href={`https://www.openstreetmap.org/?mlat=${encodeURIComponent(
                      String(message.locationData.lat)
                    )}&mlon=${encodeURIComponent(
                      String(message.locationData.lng)
                    )}#map=16/${encodeURIComponent(String(message.locationData.lat))}/${encodeURIComponent(
                      String(message.locationData.lng)
                    )}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`w-full min-h-[34px] rounded-lg px-3 py-1.5 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors ${
                      isOwn
                        ? 'bg-[var(--cmj-accent-contrast)]/18 hover:bg-[var(--cmj-accent-contrast)]/28 text-[var(--cmj-accent-contrast)]'
                        : 'bg-[var(--cmj-surface)] hover:bg-slate-200 dark:hover:bg-slate-700 border border-[var(--cmj-border)] text-[var(--cmj-accent)]'
                    }`}
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Abrir en mapa
                  </a>
                </div>
              )}

              {/* Tarjeta de Contacto */}
              {message.kind === 'contact' && message.contactData && (
                <div
                  className={`rounded-xl border p-3 space-y-2.5 min-w-[230px] ${
                    isOwn
                      ? 'border-[var(--cmj-accent-contrast)]/25 bg-[var(--cmj-accent-contrast)]/12 text-[var(--cmj-accent-contrast)]'
                      : 'border-[var(--cmj-border)] bg-[var(--cmj-surface-muted)] text-[var(--cmj-text)]'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <AvatarBadge
                      name={message.contactData.fullName}
                      photoUrl={message.contactData.photoUrl}
                      size="sm"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-extrabold truncate">{message.contactData.fullName}</p>
                      <p className="text-[11px] opacity-85 truncate">
                        {message.contactData.roleLabel} · {message.contactData.commissionName}
                      </p>
                      {message.contactData.phone && (
                        <p className="text-[10px] font-mono-num opacity-80 mt-0.5">
                          Tel: {message.contactData.phone}
                        </p>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onViewProfile(message.contactData!.councilorUid)}
                      className={`flex-1 min-h-[32px] rounded-lg px-2.5 text-[11px] font-bold cursor-pointer ${
                        isOwn
                          ? 'bg-[var(--cmj-accent-contrast)]/18 hover:bg-[var(--cmj-accent-contrast)]/28 text-[var(--cmj-accent-contrast)]'
                          : 'bg-[var(--cmj-surface)] border border-[var(--cmj-border)] hover:bg-slate-200 dark:hover:bg-slate-700'
                      }`}
                    >
                      Ver perfil
                    </button>
                    {onOpenDirectChat && message.contactData.councilorUid !== myUid && (
                      <button
                        type="button"
                        onClick={() => onOpenDirectChat(message.contactData!.councilorUid)}
                        className={`flex-1 min-h-[32px] rounded-lg px-2.5 text-[11px] font-bold inline-flex items-center justify-center gap-1 cursor-pointer ${
                          isOwn
                            ? 'bg-[var(--cmj-accent-contrast)] text-[var(--cmj-accent)] hover:opacity-90'
                            : 'bg-[var(--cmj-accent)] text-[var(--cmj-accent-contrast)] hover:bg-[var(--cmj-accent-strong)]'
                        }`}
                      >
                        <MessageSquare className="h-3 w-3" />
                        Enviar mensaje
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Tarjeta de Convocatoria a Reunión / Sesión */}
              {message.kind === 'meeting' && message.meetingData && (() => {
                const md = message.meetingData;
                const rsvpEntries = Object.values(md.rsvps || {});
                const confirmedNames = rsvpEntries
                  .filter((r) => r.status === 'asistire')
                  .map((r) => r.fullName);
                const yesCount = confirmedNames.length;
                const noCount = rsvpEntries.filter((r) => r.status === 'no_puedo').length;
                const pendingCount = rsvpEntries.filter((r) => r.status === 'pendiente').length;
                const myRsvp = myUid ? md.rsvps?.[myUid]?.status : undefined;

                return (
                  <div
                    className={`rounded-xl border p-3.5 space-y-2.5 min-w-[250px] sm:min-w-[290px] ${
                      isOwn
                        ? 'border-[var(--cmj-accent-contrast)]/25 bg-[var(--cmj-accent-contrast)]/12 text-[var(--cmj-accent-contrast)]'
                        : 'border-[var(--cmj-border)] bg-[var(--cmj-surface-muted)] text-[var(--cmj-text)]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 space-y-1">
                        <p
                          className={`text-[10px] font-bold uppercase tracking-wider flex items-center gap-1.5 ${
                            isOwn ? 'text-[var(--cmj-accent-contrast)] opacity-90' : 'text-[var(--cmj-accent)]'
                          }`}
                        >
                          <Calendar className="h-3.5 w-3.5 shrink-0" />
                          <span>Convocatoria · {md.dateIso}</span>
                        </p>
                        <h4 className="text-sm font-extrabold leading-snug">{md.title}</h4>
                      </div>
                    </div>

                    <div
                      className={`text-xs space-y-1 ${
                        isOwn ? 'text-[var(--cmj-accent-contrast)] opacity-90' : 'text-[var(--cmj-text-muted)]'
                      }`}
                    >
                      <p className="inline-flex items-center gap-1.5 font-mono-num">
                        <Clock className="h-3.5 w-3.5 shrink-0" />
                        <span>
                          {md.startTime}
                          {md.endTime ? ` – ${md.endTime}` : ''}
                        </span>
                      </p>
                      <p className="flex items-start gap-1.5">
                        <MapPin className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                        <span>{md.location}</span>
                      </p>
                      {md.description && (
                        <p className="pt-1 text-xs opacity-90 whitespace-pre-line leading-relaxed">
                          {md.description}
                        </p>
                      )}
                    </div>

                    <div
                      className={`text-[11px] pt-1 border-t ${
                        isOwn
                          ? 'border-[var(--cmj-accent-contrast)]/20 text-[var(--cmj-accent-contrast)] opacity-90'
                          : 'border-[var(--cmj-border)] text-[var(--cmj-text-muted)]'
                      }`}
                    >
                      <p className="font-semibold">
                        Asistirán: {yesCount} · No pueden: {noCount} · Pendientes: {pendingCount}
                      </p>
                      {confirmedNames.length > 0 && (
                        <p className="text-[10px] opacity-85 truncate mt-0.5">
                          Confirmados: {confirmedNames.slice(0, 4).join(', ')}
                          {confirmedNames.length > 4 ? ` +${confirmedNames.length - 4}` : ''}
                        </p>
                      )}
                    </div>

                    {!isOfflinePending && onRsvpMeeting && (
                      <div className="grid grid-cols-3 gap-1.5">
                        {(
                          [
                            { id: 'asistire', label: 'Asistiré' },
                            { id: 'no_puedo', label: 'No puedo' },
                            { id: 'pendiente', label: 'Pendiente' },
                          ] as const
                        ).map((opt) => {
                          const selected = myRsvp === opt.id;
                          return (
                            <button
                              key={opt.id}
                              type="button"
                              onClick={() => onRsvpMeeting(message.id, opt.id)}
                              className={`min-h-[36px] rounded-lg px-2 py-1 text-[11px] font-bold transition-colors cursor-pointer ${
                                selected
                                  ? isOwn
                                    ? 'bg-[var(--cmj-accent-contrast)] text-[var(--cmj-accent)] shadow-xs'
                                    : 'bg-[var(--cmj-accent)] text-[var(--cmj-accent-contrast)] shadow-xs'
                                  : isOwn
                                  ? 'bg-[var(--cmj-accent-contrast)]/14 hover:bg-[var(--cmj-accent-contrast)]/24 text-[var(--cmj-accent-contrast)]'
                                  : 'bg-[var(--cmj-surface)] border border-[var(--cmj-border)] hover:bg-slate-200/70 dark:hover:bg-slate-800 text-[var(--cmj-text)]'
                              }`}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        downloadIcsFile({
                          id: message.id,
                          title: md.title,
                          dateIso: md.dateIso,
                          startTime: md.startTime,
                          endTime: md.endTime,
                          location: md.location,
                          description: md.description,
                        })
                      }
                      className={`w-full min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                        isOwn
                          ? 'bg-[var(--cmj-accent-contrast)]/18 hover:bg-[var(--cmj-accent-contrast)]/28 text-[var(--cmj-accent-contrast)]'
                          : 'bg-[var(--cmj-surface)] hover:bg-slate-200/70 dark:hover:bg-slate-700 border border-[var(--cmj-border)] text-[var(--cmj-accent)]'
                      }`}
                    >
                      <CalendarPlus className="h-3.5 w-3.5" />
                      Agregar al calendario (.ics)
                    </button>
                  </div>
                );
              })()}

              {/* Galería de imágenes */}
              {imageAtts.length > 0 && (
                <div
                  className={`grid gap-1.5 ${
                    imageAtts.length === 1
                      ? 'grid-cols-1'
                      : imageAtts.length === 2
                      ? 'grid-cols-2'
                      : 'grid-cols-2 sm:grid-cols-3'
                  }`}
                >
                  {imageAtts.map((imgAtt) => (
                    <AuthorizedImageTile
                      key={imgAtt.id}
                      attachment={imgAtt}
                      single={imageAtts.length === 1}
                      canDelete={canDeleteAny}
                      onDelete={() => onDeleteAttachment(message, imgAtt)}
                      onClick={() => onPreviewMedia(imgAtt, message)}
                    />
                  ))}
                </div>
              )}

              {/* Otros adjuntos */}
              {nonImageAtts.map((att) => (
                <AttachmentCard
                  key={att.id}
                  attachment={att}
                  isOwn={isOwn}
                  canDelete={canDeleteAny}
                  onPreview={(target) => onPreviewMedia(target, message)}
                  onDelete={(target) => onDeleteAttachment(message, target)}
                />
              ))}

              {/* Cuerpo de texto + CMJ SVG Emojis */}
              {message.body &&
                message.kind !== 'poll' &&
                !(message.kind === 'location' && message.locationData?.label === message.body) &&
                !(message.kind === 'contact' && message.contactData?.fullName === message.body) &&
                !(message.kind === 'meeting' && message.meetingData?.title === message.body) && (
                  <p className="text-sm leading-relaxed whitespace-pre-wrap break-words">
                    {renderMessageBodyWithEmojis(message.body, {
                      largeEmojiMode: emojiOnly,
                      isOwn: isOwn && !emojiOnly,
                    })}
                  </p>
                )}

              {/* Vista previa de enlace */}
              {message.linkPreview && previewHref && (
                <a
                  href={previewHref}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`block rounded-xl border overflow-hidden transition-colors ${
                    isOwn
                      ? 'border-[var(--cmj-accent-contrast)]/25 bg-[var(--cmj-accent-contrast)]/12 hover:bg-[var(--cmj-accent-contrast)]/18 text-[var(--cmj-accent-contrast)]'
                      : 'border-[var(--cmj-border)] bg-[var(--cmj-surface-muted)] hover:bg-slate-200/70 dark:hover:bg-slate-800 text-[var(--cmj-text)]'
                  }`}
                >
                  {safeExternalHref(message.linkPreview.imageUrl) && (
                    <img
                      src={safeExternalHref(message.linkPreview.imageUrl)!}
                      alt={message.linkPreview.title}
                      loading="lazy"
                      className="w-full max-h-36 object-cover"
                    />
                  )}
                  <div className="p-2.5 space-y-0.5">
                    {message.linkPreview.siteName && (
                      <p className="text-[10px] font-bold uppercase tracking-wide opacity-75 truncate">
                        {message.linkPreview.siteName}
                      </p>
                    )}
                    <p className="text-xs font-bold leading-snug line-clamp-2">
                      {message.linkPreview.title}
                    </p>
                    {message.linkPreview.description && (
                      <p className="text-[11px] opacity-80 line-clamp-2">
                        {message.linkPreview.description}
                      </p>
                    )}
                  </div>
                </a>
              )}
            </div>
          )}

          {/* Footer: temporal, destacado, fijado, editado, hora, ticks o reintento offline */}
          <div
            className={`relative flex items-center justify-end gap-1.5 mt-1 text-[10px] font-mono-num ${
              emojiOnly
                ? 'text-[var(--cmj-text-muted)]'
                : isOwn && !isDeleted
                ? 'text-[var(--cmj-accent-contrast)] opacity-85'
                : 'text-[var(--cmj-text-muted)]'
            }`}
          >
            {message.expiresAt && !isDeleted && (
              <span title="Mensaje temporal" className="inline-flex items-center gap-0.5 opacity-90">
                <Clock className="h-2.5 w-2.5" />
              </span>
            )}
            {message.isStarred && !isDeleted && (
              <span title="Mensaje destacado" className="inline-flex items-center text-amber-400">
                <Star className="h-2.5 w-2.5 fill-amber-400" />
              </span>
            )}
            {message.isPinned && !isDeleted && (
              <span title="Mensaje fijado" className="inline-flex items-center gap-0.5 text-amber-500">
                <Pin className="h-2.5 w-2.5" />
              </span>
            )}
            {message.editedAt && !isDeleted && <span className="font-sans">editado</span>}
            <span>{formatMessageTime(message.createdAt)}</span>

            {message.clientStatus === 'sending' ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : message.clientStatus === 'queued' ? (
              <button
                type="button"
                onClick={() => onRetryOffline?.(message)}
                className="inline-flex items-center gap-1 rounded bg-amber-600/90 hover:bg-amber-600 text-white px-1.5 py-0.5 text-[10px] font-sans font-bold cursor-pointer"
                title="Guardado en cola sin conexión. Se enviará automáticamente al volver internet."
              >
                <WifiOff className="h-2.5 w-2.5" />
                <span>En cola · Se enviará al conectar</span>
              </button>
            ) : message.clientStatus === 'failed' ? (
              <button
                type="button"
                onClick={() => onRetryOffline?.(message)}
                className="inline-flex items-center gap-1 rounded bg-rose-600 hover:bg-rose-500 text-white px-1.5 py-0.5 text-[10px] font-sans font-bold cursor-pointer"
                title="Error al enviar. Toca para reintentar."
              >
                <AlertCircle className="h-2.5 w-2.5" />
                <span>Reintentar</span>
                <RotateCcw className="h-2.5 w-2.5" />
              </button>
            ) : (
              isOwn &&
              !isDeleted && (
                <MessageReceiptsPopover
                  message={message}
                  otherLastReadAt={otherLastReadAt}
                  emojiOnly={emojiOnly}
                />
              )
            )}
          </div>
        </div>

        {/* Barra de reacciones */}
        {!isDeleted && message.reactions.length > 0 && (
          <div className={`flex flex-wrap items-center gap-1 mt-1 ${isOwn ? 'justify-end' : 'justify-start'}`}>
            {message.reactions.map((rx) => {
              const def = getCmjEmojiByKey(rx.emojiKey);
              if (!def) return null;
              const reactorNames = rx.users.map((u) => u.fullName).join(', ');
              return (
                <button
                  key={rx.emojiKey}
                  type="button"
                  title={`${def.label}: ${reactorNames}`}
                  onClick={() => onToggleReaction(message.id, rx.emojiKey, rx.reactedByMe)}
                  className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold border transition-colors cursor-pointer ${
                    rx.reactedByMe
                      ? 'border-emerald-600 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                      : 'border-[var(--cmj-border)] bg-[var(--cmj-surface)] text-[var(--cmj-text)] hover:bg-[var(--cmj-surface-muted)]'
                  }`}
                >
                  {def.render('h-4 w-4')}
                  <span className="font-mono-num">{rx.count}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Avatar propio */}
      {isOwn && (
        <div className="w-8 shrink-0 flex items-start pt-0.5">
          {showSenderHeader ? (
            <button
              type="button"
              onClick={() => onViewProfile(message.senderUid)}
              title={`Ver tu perfil (${message.senderName})`}
              aria-label={`Ver perfil de ${message.senderName}`}
              className="rounded-xl cursor-pointer transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600"
            >
              <AvatarBadge
                name={message.senderName}
                photoUrl={message.senderPhotoUrl}
                thumbUrl={message.senderThumbUrl}
                accentColor={message.senderAccentColor}
                size="xs"
              />
            </button>
          ) : null}
        </div>
      )}
    </div>
  );
}
