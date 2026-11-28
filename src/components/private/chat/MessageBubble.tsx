import React, { useState } from 'react';
import {
  Check,
  CheckCheck,
  Copy,
  Forward,
  Loader2,
  Pencil,
  Pin,
  PinOff,
  Reply,
  SmilePlus,
  Trash2,
} from 'lucide-react';
import type { ChatAttachment, ChatMessage } from '../../../types/cmj';
import { AvatarBadge } from '../../public/AvatarBadge';
import { AttachmentCard } from './AttachmentCard';
import { useAuthorizedMediaUrl } from './chatMediaCache';
import {
  getCmjEmojiByKey,
  isOnlyCmjEmojis,
  renderMessageBodyWithEmojis,
} from './cmjEmojis';
import { EmojiPicker } from './EmojiPicker';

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

function formatMessageTime(iso: string): string {
  try {
    return new Intl.DateTimeFormat('es-CO', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(new Date(iso));
  } catch {
    return '';
  }
}

function AuthorizedImageTile({
  attachment,
  onClick,
  single = false,
}: {
  attachment: ChatAttachment;
  onClick: () => void;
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
        className={`rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/70 flex items-center justify-center text-[11px] text-slate-500 p-3 ${
          single ? 'w-52 h-24' : 'h-28 w-full'
        }`}
      >
        No se pudo cargar imagen
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      className={`block overflow-hidden rounded-xl border border-black/10 dark:border-white/10 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 ${
        single ? 'max-w-[280px] max-h-[280px]' : 'h-36 w-full'
      }`}
    >
      <img
        src={src}
        alt={attachment.fileName}
        loading="lazy"
        className="w-full h-full object-cover hover:scale-[1.02] transition-transform duration-200"
      />
    </button>
  );
}

export function MessageBubble({
  message,
  isOwn,
  showSenderHeader,
  isGroupRoom,
  canModerate,
  otherLastReadAt,
  highlighted,
  onReply,
  onEdit,
  onDelete,
  onForward,
  onToggleReaction,
  onTogglePin,
  onJumpToMessage,
  onPreviewMedia,
  onCopySuccess,
}: {
  message: ChatMessage;
  isOwn: boolean;
  showSenderHeader: boolean;
  isGroupRoom: boolean;
  canModerate: boolean;
  otherLastReadAt: string;
  highlighted?: boolean;
  onReply: (msg: ChatMessage) => void;
  onEdit: (msg: ChatMessage) => void;
  onDelete: (msg: ChatMessage) => void;
  onForward: (msg: ChatMessage) => void;
  onToggleReaction: (msgId: string, emojiKey: string, currentlyReacted: boolean) => void;
  onTogglePin: (msg: ChatMessage) => void;
  onJumpToMessage: (msgId: string) => void;
  onPreviewMedia: (att: ChatAttachment, senderName: string) => void;
  onCopySuccess: () => void;
}) {
  const [reactPickerOpen, setReactPickerOpen] = useState(false);

  const isDeleted = Boolean(message.deletedAt);
  const emojiOnly = !isDeleted && message.attachments.length === 0 && isOnlyCmjEmojis(message.body);
  const imageAtts = message.attachments.filter((a) => a.kind === 'image');
  const nonImageAtts = message.attachments.filter((a) => a.kind !== 'image');

  const isReadByOther =
    isOwn &&
    Boolean(otherLastReadAt) &&
    !Number.isNaN(Date.parse(otherLastReadAt)) &&
    Date.parse(otherLastReadAt) >= Date.parse(message.createdAt);

  return (
    <div
      id={`chat-msg-${message.id}`}
      className={`group flex gap-2 px-2 sm:px-3 transition-colors rounded-xl ${
        isOwn ? 'justify-end' : 'justify-start'
      } ${showSenderHeader ? 'mt-3' : 'mt-0.5'} ${
        highlighted ? 'bg-amber-100/70 dark:bg-amber-900/25 py-1' : ''
      }`}
    >
      {/* Avatar en mensajes de otros (solo inicio de racha en grupos) */}
      {!isOwn && isGroupRoom && (
        <div className="w-8 shrink-0 flex items-start pt-0.5">
          {showSenderHeader ? (
            <AvatarBadge
              name={message.senderName}
              photoUrl={message.senderPhotoUrl}
              thumbUrl={message.senderThumbUrl}
              accentColor={message.senderAccentColor}
              size="xs"
            />
          ) : null}
        </div>
      )}

      <div className={`relative max-w-[85%] sm:max-w-[72%] flex flex-col ${isOwn ? 'items-end' : 'items-start'}`}>
        {/* Toolbar de acciones (hover / focus-within) */}
        {!isDeleted && (
          <div
            className={`opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity flex items-center gap-0.5 rounded-xl border border-[var(--cmj-border)] bg-[var(--cmj-surface)] shadow-md px-1 py-0.5 mb-1 ${
              isOwn ? 'self-end' : 'self-start'
            }`}
          >
            <div className="relative">
              <button
                type="button"
                onClick={() => setReactPickerOpen((v) => !v)}
                title="Reaccionar"
                aria-label="Reaccionar al mensaje"
                className="h-7 w-7 rounded-lg flex items-center justify-center text-[var(--cmj-text-muted)] hover:bg-[var(--cmj-surface-muted)] hover:text-[var(--cmj-text)] cursor-pointer"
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
                }}
                onClose={() => setReactPickerOpen(false)}
              />
            </div>

            <button
              type="button"
              onClick={() => onReply(message)}
              title="Responder"
              aria-label="Responder mensaje"
              className="h-7 w-7 rounded-lg flex items-center justify-center text-[var(--cmj-text-muted)] hover:bg-[var(--cmj-surface-muted)] hover:text-[var(--cmj-text)] cursor-pointer"
            >
              <Reply className="h-3.5 w-3.5" />
            </button>

            {message.body && (
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard?.writeText(message.body).then(onCopySuccess).catch(() => undefined);
                }}
                title="Copiar texto"
                aria-label="Copiar texto"
                className="h-7 w-7 rounded-lg flex items-center justify-center text-[var(--cmj-text-muted)] hover:bg-[var(--cmj-surface-muted)] hover:text-[var(--cmj-text)] cursor-pointer"
              >
                <Copy className="h-3.5 w-3.5" />
              </button>
            )}

            <button
              type="button"
              onClick={() => onForward(message)}
              title="Reenviar a otro chat"
              aria-label="Reenviar mensaje"
              className="h-7 w-7 rounded-lg flex items-center justify-center text-[var(--cmj-text-muted)] hover:bg-[var(--cmj-surface-muted)] hover:text-[var(--cmj-text)] cursor-pointer"
            >
              <Forward className="h-3.5 w-3.5" />
            </button>

            {canModerate && (
              <button
                type="button"
                onClick={() => onTogglePin(message)}
                title={message.isPinned ? 'Desfijar mensaje' : 'Fijar mensaje'}
                aria-label={message.isPinned ? 'Desfijar mensaje' : 'Fijar mensaje'}
                className={`h-7 w-7 rounded-lg flex items-center justify-center cursor-pointer ${
                  message.isPinned
                    ? 'text-amber-600 bg-amber-50 dark:bg-amber-950/40'
                    : 'text-[var(--cmj-text-muted)] hover:bg-[var(--cmj-surface-muted)] hover:text-[var(--cmj-text)]'
                }`}
              >
                {message.isPinned ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
              </button>
            )}

            {isOwn && (
              <button
                type="button"
                onClick={() => onEdit(message)}
                title="Editar mensaje"
                aria-label="Editar mensaje"
                className="h-7 w-7 rounded-lg flex items-center justify-center text-[var(--cmj-text-muted)] hover:bg-[var(--cmj-surface-muted)] hover:text-[var(--cmj-text)] cursor-pointer"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
            )}

            {(isOwn || canModerate) && (
              <button
                type="button"
                onClick={() => onDelete(message)}
                title="Eliminar mensaje"
                aria-label="Eliminar mensaje"
                className="h-7 w-7 rounded-lg flex items-center justify-center text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        )}

        {/* Burbuja principal */}
        <div
          className={`rounded-2xl px-3.5 py-2.5 shadow-sm transition-colors ${
            isDeleted
              ? 'border border-dashed border-[var(--cmj-border)] bg-[var(--cmj-surface-muted)] text-[var(--cmj-text-muted)] italic'
              : emojiOnly
              ? 'bg-transparent shadow-none px-1 py-0.5'
              : isOwn
              ? 'bg-emerald-700 text-white rounded-br-sm'
              : 'bg-[var(--cmj-surface)] border border-[var(--cmj-border)] text-[var(--cmj-text)] rounded-bl-sm'
          }`}
        >
          {/* Nombre + Cargo (limpio sin pills) */}
          {!isOwn && isGroupRoom && showSenderHeader && !isDeleted && (
            <div className="flex items-center gap-1.5 text-[11px] mb-1">
              <span className={`font-bold ${senderColorClass(message.senderUid)}`}>
                {message.senderName}
              </span>
              <span aria-hidden="true" className="text-[var(--cmj-text-muted)]">
                ·
              </span>
              <span className="text-[var(--cmj-text-muted)] truncate">
                {message.senderRoleLabel}
              </span>
            </div>
          )}

          {/* Indicador de reenvío */}
          {!isDeleted && message.forwardedFrom && (
            <div
              className={`flex items-center gap-1 text-[11px] italic mb-1.5 ${
                isOwn ? 'text-emerald-100' : 'text-[var(--cmj-text-muted)]'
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
              className={`w-full text-left rounded-xl px-2.5 py-1.5 mb-2 text-xs cursor-pointer transition-colors ${
                isOwn
                  ? 'bg-black/15 hover:bg-black/25 text-white'
                  : 'bg-[var(--cmj-surface-muted)] hover:bg-slate-200/80 dark:hover:bg-slate-800 text-[var(--cmj-text)]'
              }`}
            >
              <p className="font-bold text-[11px] truncate">{message.replyTo.senderName}</p>
              <p className="text-[11px] opacity-85 truncate">{message.replyTo.bodyPreview}</p>
            </button>
          )}

          {isDeleted ? (
            <p className="text-xs">Mensaje eliminado</p>
          ) : (
            <div className="space-y-2">
              {/* Galería de imágenes adjuntas */}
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
                      onClick={() => onPreviewMedia(imgAtt, message.senderName)}
                    />
                  ))}
                </div>
              )}

              {/* Otros adjuntos (voz, audio, video, docs) */}
              {nonImageAtts.map((att) => (
                <AttachmentCard
                  key={att.id}
                  attachment={att}
                  isOwn={isOwn}
                  onPreview={(target) => onPreviewMedia(target, message.senderName)}
                />
              ))}

              {/* Cuerpo de texto + CMJ SVG Emojis */}
              {message.body && (
                <p className="text-sm leading-relaxed whitespace-pre-wrap break-words">
                  {renderMessageBodyWithEmojis(message.body, {
                    largeEmojiMode: emojiOnly,
                    isOwn: isOwn && !emojiOnly,
                  })}
                </p>
              )}
            </div>
          )}

          {/* Footer: fijado, editado, hora, ticks */}
          <div
            className={`flex items-center justify-end gap-1.5 mt-1 text-[10px] font-mono-num ${
              emojiOnly
                ? 'text-[var(--cmj-text-muted)]'
                : isOwn && !isDeleted
                ? 'text-emerald-100'
                : 'text-[var(--cmj-text-muted)]'
            }`}
          >
            {message.isPinned && !isDeleted && (
              <span title="Mensaje fijado" className="inline-flex items-center gap-0.5 text-amber-500">
                <Pin className="h-2.5 w-2.5" />
              </span>
            )}
            {message.editedAt && !isDeleted && <span className="font-sans">editado</span>}
            <span>{formatMessageTime(message.createdAt)}</span>
            {isOwn && !isDeleted && (
              <span
                title={isReadByOther ? 'Leído' : 'Enviado'}
                className={isReadByOther ? 'text-sky-200' : 'opacity-80'}
              >
                {isReadByOther ? (
                  <CheckCheck className="h-3.5 w-3.5" />
                ) : (
                  <Check className="h-3.5 w-3.5" />
                )}
              </span>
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
    </div>
  );
}
