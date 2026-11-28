import React, { useState } from 'react';
import {
  Check,
  CheckCheck,
  Copy,
  Forward,
  Loader2,
  MoreHorizontal,
  Pencil,
  Pin,
  PinOff,
  Reply,
  SmilePlus,
  Trash2,
} from 'lucide-react';
import type { ChatAttachment, ChatMessage } from '../../../types/cmj';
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
  isOwn,
  showSenderHeader,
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
  onViewProfile,
  onJumpToMessage,
  onPreviewMedia,
  onCopySuccess,
}: {
  message: ChatMessage;
  isOwn: boolean;
  showSenderHeader: boolean;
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
  onViewProfile: (uid: string) => void;
  onJumpToMessage: (msgId: string) => void;
  onPreviewMedia: (att: ChatAttachment, msg: ChatMessage) => void;
  onCopySuccess: () => void;
}) {
  const [reactPickerOpen, setReactPickerOpen] = useState(false);
  const [actionsPinnedOpen, setActionsPinnedOpen] = useState(false);
  const [receiptDetailsOpen, setReceiptDetailsOpen] = useState(false);

  const isDeleted = Boolean(message.deletedAt);
  const isCitizenSender =
    message.senderType === 'citizen' || message.senderRoleLabel === 'Ciudadano';
  const emojiOnly = !isDeleted && message.attachments.length === 0 && isOnlyCmjEmojis(message.body);
  const imageAtts = message.attachments.filter((a) => a.kind === 'image');
  const nonImageAtts = message.attachments.filter((a) => a.kind !== 'image');
  const canDeleteAny = isOwn || canModerate;

  const isReadByOtherFallback =
    isOwn &&
    Boolean(otherLastReadAt) &&
    !Number.isNaN(Date.parse(otherLastReadAt)) &&
    Date.parse(otherLastReadAt) >= Date.parse(message.createdAt);

  const receiptSummary = message.receiptSummary;
  const deliveryStatus =
    receiptSummary?.status || (isReadByOtherFallback ? 'seen' : 'sent');

  const receiptTooltip = (() => {
    const sentStr = formatMessageTime(receiptSummary?.sentAt || message.createdAt);
    if (deliveryStatus === 'seen') {
      const seenStr = receiptSummary?.seenAt ? formatMessageTime(receiptSummary.seenAt) : sentStr;
      return receiptSummary && receiptSummary.totalRecipients > 1
        ? `Visto por ${receiptSummary.seenCount} de ${receiptSummary.totalRecipients} · ${seenStr}`
        : `Visto · ${seenStr}`;
    }
    if (deliveryStatus === 'delivered') {
      const delStr = receiptSummary?.deliveredAt
        ? formatMessageTime(receiptSummary.deliveredAt)
        : sentStr;
      return receiptSummary && receiptSummary.totalRecipients > 1
        ? `Entregado a ${receiptSummary.deliveredCount} de ${receiptSummary.totalRecipients} · ${delStr}`
        : `Entregado · ${delStr}`;
    }
    return `Enviado · ${sentStr}`;
  })();

  return (
    <div
      id={`chat-msg-${message.id}`}
      data-msg-id={message.id}
      data-incoming={!isOwn && !isDeleted ? '1' : '0'}
      className={`group flex gap-2 px-2 sm:px-3 transition-colors rounded-xl ${
        isOwn ? 'justify-end' : 'justify-start'
      } ${showSenderHeader ? 'mt-3' : 'mt-1'} ${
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
        {/* Toolbar de acciones (siempre accesible con el botón ⋮ en móvil/táctil y visible en hover en escritorio) */}
        {!isDeleted && (
          <div
            className={`flex items-center gap-1 mb-1 ${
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

              {message.body && (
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

              {canModerate && (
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

              {isOwn && (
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

              {canDeleteAny && (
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
              )}
            </div>

            {/* Disparador táctil siempre accesible para abrir/cerrar acciones y botón rápido de eliminar */}
            <button
              type="button"
              onClick={() => setActionsPinnedOpen((v) => !v)}
              aria-label="Opciones del mensaje"
              title="Más opciones (responder, reaccionar, eliminar)"
              className={`min-h-[32px] min-w-[32px] rounded-lg flex items-center justify-center transition-colors cursor-pointer sm:opacity-60 sm:group-hover:opacity-100 ${
                actionsPinnedOpen
                  ? 'bg-emerald-700 text-white opacity-100'
                  : 'text-[var(--cmj-text-muted)] hover:bg-[var(--cmj-surface-muted)]'
              }`}
            >
              <MoreHorizontal className="h-4 w-4" />
            </button>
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
          {/* Identidad completa */}
          {!isDeleted && showSenderHeader && (
            isCitizenSender ? (
              <div className="flex flex-wrap items-center gap-1.5 text-[11px] mb-1.5">
                <span className="font-bold text-teal-700 dark:text-teal-300">
                  {message.senderName}
                </span>
                <span className="rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide bg-teal-100 text-teal-800 dark:bg-teal-950/70 dark:text-teal-300">
                  Ciudadano
                </span>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => onViewProfile(message.senderUid)}
                title={`Ver perfil completo de ${message.senderName}`}
                className={`group/sender flex items-center gap-1.5 text-[11px] mb-1.5 text-left cursor-pointer hover:underline ${
                  isOwn && !emojiOnly ? 'text-emerald-100' : ''
                }`}
              >
                <span
                  className={`font-bold inline-flex items-center gap-1 ${
                    isOwn && !emojiOnly
                      ? 'text-white'
                      : senderColorClass(message.senderUid)
                  }`}
                >
                  {message.senderName}
                  {message.senderVerificado && <VerifiedBadge size="xs" />}
                </span>
                <span
                  aria-hidden="true"
                  className={isOwn && !emojiOnly ? 'text-emerald-200' : 'text-[var(--cmj-text-muted)]'}
                >
                  ·
                </span>
                <span
                  className={`truncate ${
                    isOwn && !emojiOnly ? 'text-emerald-100' : 'text-[var(--cmj-text-muted)]'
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
              {/* Galería de imágenes adjuntas con opción de eliminar individualmente */}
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

              {/* Otros adjuntos (voz, audio, video, docs) con opción de eliminar */}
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

          {/* Footer: fijado, editado, hora, 3 estados de ticks */}
          <div
            className={`relative flex items-center justify-end gap-1.5 mt-1 text-[10px] font-mono-num ${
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
              <div className="relative inline-flex items-center">
                <button
                  type="button"
                  onClick={() => setReceiptDetailsOpen((v) => !v)}
                  title={receiptTooltip}
                  aria-label={receiptTooltip}
                  className={`inline-flex items-center cursor-pointer rounded px-0.5 hover:bg-black/10 ${
                    deliveryStatus === 'seen'
                      ? emojiOnly
                        ? 'text-sky-600 dark:text-sky-400'
                        : 'text-sky-200'
                      : deliveryStatus === 'delivered'
                      ? 'opacity-95'
                      : 'opacity-75'
                  }`}
                >
                  {deliveryStatus === 'seen' ? (
                    <span className="inline-flex items-center" aria-hidden="true">
                      <CheckCheck className="h-3.5 w-3.5" />
                      <Check className="-ml-1.5 h-3 w-3" />
                    </span>
                  ) : deliveryStatus === 'delivered' ? (
                    <CheckCheck className="h-3.5 w-3.5" />
                  ) : (
                    <Check className="h-3.5 w-3.5" />
                  )}
                </button>

                {receiptDetailsOpen && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="absolute bottom-full right-0 mb-1.5 z-40 w-64 rounded-2xl border border-[var(--cmj-border)] bg-[var(--cmj-surface)] text-[var(--cmj-text)] shadow-xl p-3 space-y-2 text-left font-sans"
                  >
                    <div className="flex items-center justify-between border-b border-[var(--cmj-border)] pb-1.5">
                      <span className="text-[11px] font-bold">Estado de entrega</span>
                      <button
                        type="button"
                        onClick={() => setReceiptDetailsOpen(false)}
                        className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                      >
                        Cerrar
                      </button>
                    </div>
                    <div className="space-y-1 text-[11px]">
                      <p className="flex justify-between">
                        <span className="text-[var(--cmj-text-muted)]">Enviado:</span>
                        <span className="font-mono-num font-semibold">
                          {formatMessageTime(receiptSummary?.sentAt || message.createdAt)}
                        </span>
                      </p>
                      {receiptSummary?.deliveredAt && (
                        <p className="flex justify-between">
                          <span className="text-[var(--cmj-text-muted)]">Entregado:</span>
                          <span className="font-mono-num font-semibold">
                            {formatMessageTime(receiptSummary.deliveredAt)}
                          </span>
                        </p>
                      )}
                      {receiptSummary?.seenAt && (
                        <p className="flex justify-between text-sky-600 dark:text-sky-400">
                          <span>Visto:</span>
                          <span className="font-mono-num font-semibold">
                            {formatMessageTime(receiptSummary.seenAt)}
                          </span>
                        </p>
                      )}
                    </div>
                    {receiptSummary && receiptSummary.recipients.length > 0 && (
                      <div className="max-h-32 overflow-y-auto pt-1 border-t border-[var(--cmj-border)] space-y-1">
                        {receiptSummary.recipients.map((r) => (
                          <div key={r.uid} className="flex items-center justify-between gap-2 text-[10px]">
                            <span className="truncate font-semibold">{r.fullName}</span>
                            <span className="shrink-0 font-mono-num text-[var(--cmj-text-muted)]">
                              {r.seenAt
                                ? `Visto ${formatMessageTime(r.seenAt)}`
                                : r.deliveredAt
                                ? `Entr. ${formatMessageTime(r.deliveredAt)}`
                                : 'Pend.'}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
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

      {/* Avatar propio a la derecha al inicio de cada bloque */}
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
