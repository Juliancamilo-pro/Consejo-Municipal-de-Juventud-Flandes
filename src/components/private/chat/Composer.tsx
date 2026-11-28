import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  FileText,
  Image as ImageIcon,
  Loader2,
  Mic,
  Music2,
  Paperclip,
  Pencil,
  Plus,
  Reply,
  Send,
  Smile,
  X,
  Zap,
} from 'lucide-react';
import { apiRequest } from '../../../lib/apiClient';
import {
  classifyFile,
  formatBytes,
  processImageWithPreset,
  validateFileMagicBytes,
} from '../../../lib/mediaProcessor';
import type {
  ChatAttachment,
  ChatMessage,
  ChatQuickReply,
  ChatRoomMemberSummary,
} from '../../../types/cmj';
import { uploadChatMediaWithProgress } from './chatMediaCache';
import { EmojiPicker } from './EmojiPicker';
import { VoiceRecorder } from './VoiceRecorder';

interface PendingUploadItem {
  localId: string;
  fileName: string;
  fileSize: number;
  kind: ChatAttachment['kind'];
  previewUrl?: string;
  progress: number;
  status: 'processing' | 'uploading' | 'ready' | 'error';
  errorMsg?: string;
  attachment?: ChatAttachment;
  abortFn?: () => void;
}

export function Composer({
  roomId,
  myUid,
  members,
  replyingTo,
  editingMessage,
  onCancelReply,
  onCancelEdit,
  onSendMessage,
  onSaveEdit,
  onError,
  externalFiles,
  onClearExternalFiles,
  quickReplies = [],
}: {
  roomId: string;
  myUid: string;
  members: ChatRoomMemberSummary[];
  replyingTo: ChatMessage | null;
  editingMessage: ChatMessage | null;
  onCancelReply: () => void;
  onCancelEdit: () => void;
  onSendMessage: (payload: {
    body: string;
    attachments: ChatAttachment[];
    replyToId?: string;
    mentions: string[];
  }) => Promise<void>;
  onSaveEdit: (messageId: string, nextBody: string) => Promise<void>;
  onError: (msg: string) => void;
  externalFiles?: File[] | null;
  onClearExternalFiles?: () => void;
  quickReplies?: ChatQuickReply[];
}) {
  const [text, setText] = useState('');
  const [pendingUploads, setPendingUploads] = useState<PendingUploadItem[]>([]);
  const [selectedMentions, setSelectedMentions] = useState<Record<string, string>>({});
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [quickRepliesOpen, setQuickRepliesOpen] = useState(false);
  const [recordingVoice, setRecordingVoice] = useState(false);
  const [sending, setSending] = useState(false);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [draggingOver, setDraggingOver] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const attachMenuRef = useRef<HTMLDivElement | null>(null);
  const quickRepliesRef = useRef<HTMLDivElement | null>(null);
  const mediaInputRef = useRef<HTMLInputElement | null>(null);
  const docInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const lastTypingPingRef = useRef<number>(0);

  // Al cambiar de sala, limpiar borradores temporales de adjuntos/grabación
  useEffect(() => {
    setPendingUploads((prev) => {
      prev.forEach((p) => {
        p.abortFn?.();
        if (p.previewUrl) URL.revokeObjectURL(p.previewUrl);
      });
      return [];
    });
    setEmojiOpen(false);
    setAttachMenuOpen(false);
    setQuickRepliesOpen(false);
    setRecordingVoice(false);
    setMentionQuery(null);
  }, [roomId]);

  // Cargar texto al editar
  useEffect(() => {
    if (editingMessage) {
      setText(editingMessage.body);
      textareaRef.current?.focus();
    } else if (!replyingTo) {
      // keep user text
    }
  }, [editingMessage, replyingTo]);

  useEffect(() => {
    if (replyingTo) {
      textareaRef.current?.focus();
    }
  }, [replyingTo]);

  // Auto resize textarea
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(136, Math.max(40, el.scrollHeight))}px`;
  }, [text]);

  // Cerrar menús al click afuera
  useEffect(() => {
    if (!attachMenuOpen && !quickRepliesOpen) return;
    const onDown = (e: MouseEvent) => {
      if (attachMenuRef.current && !attachMenuRef.current.contains(e.target as Node)) {
        setAttachMenuOpen(false);
      }
      if (quickRepliesRef.current && !quickRepliesRef.current.contains(e.target as Node)) {
        setQuickRepliesOpen(false);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [attachMenuOpen, quickRepliesOpen]);

  const pingTyping = (typing: boolean) => {
    const now = Date.now();
    if (typing && now - lastTypingPingRef.current < 2600) return;
    lastTypingPingRef.current = now;
    apiRequest(`/api/chat/rooms/${roomId}/typing`, {
      method: 'POST',
      body: { typing },
      skipRefresh: true,
    }).catch(() => undefined);
  };

  const enqueueFiles = async (files: File[]) => {
    if (!files.length) return;
    const availableSlots = Math.max(0, 8 - pendingUploads.length);
    if (availableSlots <= 0) {
      onError('Máximo 8 archivos adjuntos por mensaje.');
      return;
    }

    for (const file of files.slice(0, availableSlots)) {
      const localId = `up-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      const cat = classifyFile(file);

      const magic = await validateFileMagicBytes(file);
      if (!magic.valid) {
        onError(magic.reason || `Archivo no permitido: ${file.name}`);
        continue;
      }

      const initialKind: ChatAttachment['kind'] =
        cat === 'image'
          ? 'image'
          : cat === 'video'
          ? 'video'
          : cat === 'audio'
          ? 'audio'
          : cat === 'pdf'
          ? 'pdf'
          : cat === 'word'
          ? 'word'
          : cat === 'excel'
          ? 'excel'
          : cat === 'powerpoint'
          ? 'powerpoint'
          : cat === 'zip'
          ? 'zip'
          : cat === 'text'
          ? 'text'
          : 'file';

      setPendingUploads((prev) => [
        ...prev,
        {
          localId,
          fileName: file.name,
          fileSize: file.size,
          kind: initialKind,
          progress: 5,
          status: cat === 'image' ? 'processing' : 'uploading',
        },
      ]);

      try {
        let blobToUpload: Blob = file;
        let finalName = file.name;
        let finalMime = file.type || 'application/octet-stream';
        let previewUrl: string | undefined;
        let width: number | undefined;
        let height: number | undefined;

        if (cat === 'image') {
          const processed = await processImageWithPreset(file, 'gallery');
          blobToUpload = processed.blob;
          finalName = processed.fileName;
          finalMime = processed.mimeType;
          previewUrl = processed.previewUrl;
          width = processed.width;
          height = processed.height;

          setPendingUploads((prev) =>
            prev.map((p) =>
              p.localId === localId
                ? {
                    ...p,
                    fileName: finalName,
                    fileSize: blobToUpload.size,
                    previewUrl,
                    status: 'uploading',
                    progress: 15,
                  }
                : p
            )
          );
        }

        const maxBytes =
          cat === 'image'
            ? 10 * 1024 * 1024
            : cat === 'audio'
            ? 15 * 1024 * 1024
            : cat === 'video'
            ? 50 * 1024 * 1024
            : 20 * 1024 * 1024;

        if (blobToUpload.size > maxBytes) {
          throw new Error(
            `El archivo supera el límite permitido (${Math.round(maxBytes / (1024 * 1024))} MB).`
          );
        }

        const uploaded = await uploadChatMediaWithProgress({
          roomId,
          blob: blobToUpload,
          fileName: finalName,
          mimeType: finalMime,
          kind: initialKind,
          width,
          height,
          onProgress: (pct) => {
            setPendingUploads((prev) =>
              prev.map((p) => (p.localId === localId ? { ...p, progress: pct } : p))
            );
          },
          registerAbort: (abortFn) => {
            setPendingUploads((prev) =>
              prev.map((p) => (p.localId === localId ? { ...p, abortFn } : p))
            );
          },
        });

        setPendingUploads((prev) =>
          prev.map((p) =>
            p.localId === localId
              ? { ...p, status: 'ready', progress: 100, attachment: uploaded }
              : p
          )
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Error al subir archivo.';
        setPendingUploads((prev) =>
          prev.map((p) =>
            p.localId === localId ? { ...p, status: 'error', errorMsg: msg } : p
          )
        );
        onError(msg);
      }
    }
  };

  useEffect(() => {
    if (externalFiles && externalFiles.length > 0) {
      enqueueFiles(externalFiles);
      onClearExternalFiles?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [externalFiles]);

  const removePendingUpload = (localId: string) => {
    setPendingUploads((prev) => {
      const target = prev.find((p) => p.localId === localId);
      target?.abortFn?.();
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((p) => p.localId !== localId);
    });
  };

  const handleVoiceRecorded = async (payload: {
    blob: Blob;
    mimeType: string;
    fileName: string;
    durationSec: number;
  }) => {
    setRecordingVoice(false);
    setSending(true);
    try {
      const uploaded = await uploadChatMediaWithProgress({
        roomId,
        blob: payload.blob,
        fileName: payload.fileName,
        mimeType: payload.mimeType,
        kind: 'voice',
        durationSec: payload.durationSec,
      });
      await onSendMessage({
        body: '',
        attachments: [uploaded],
        replyToId: replyingTo?.id,
        mentions: [],
      });
    } catch (err) {
      onError(err instanceof Error ? err.message : 'No se pudo enviar la nota de voz.');
    } finally {
      setSending(false);
    }
  };

  const handleTextChange = (val: string) => {
    setText(val);
    if (val.trim()) pingTyping(true);

    // Detectar @mención activa
    const cursorPos = textareaRef.current?.selectionStart ?? val.length;
    const beforeCursor = val.slice(0, cursorPos);
    const match = beforeCursor.match(/(?:^|\s)@([A-Za-zÁÉÍÓÚáéíóúÑñ0-9_.-]{0,24})$/);
    if (match) {
      setMentionQuery(match[1].toLowerCase());
    } else {
      setMentionQuery(null);
    }
  };

  const insertMention = (member: ChatRoomMemberSummary) => {
    const el = textareaRef.current;
    const cursorPos = el?.selectionStart ?? text.length;
    const before = text.slice(0, cursorPos);
    const after = text.slice(cursorPos);
    const updatedBefore = before.replace(
      /(?:^|\s)@([A-Za-zÁÉÍÓÚáéíóúÑñ0-9_.-]{0,24})$/,
      (full) => {
        const leadingSpace = full.startsWith(' ') ? ' ' : full.startsWith('\n') ? '\n' : '';
        return `${leadingSpace}@${member.fullName} `;
      }
    );
    const nextVal = `${updatedBefore}${after}`;
    setText(nextVal);
    setSelectedMentions((prev) => ({ ...prev, [member.uid]: member.fullName }));
    setMentionQuery(null);
    window.setTimeout(() => {
      el?.focus();
    }, 0);
  };

  const insertEmoji = (emojiKey: string) => {
    const el = textareaRef.current;
    const start = el?.selectionStart ?? text.length;
    const end = el?.selectionEnd ?? text.length;
    const next = `${text.slice(0, start)}${emojiKey} ${text.slice(end)}`;
    setText(next);
    window.setTimeout(() => el?.focus(), 0);
  };

  const handleSubmit = async () => {
    if (sending) return;

    if (editingMessage) {
      const trimmed = text.trim();
      if (!trimmed && editingMessage.attachments.length === 0) {
        onError('El mensaje no puede quedar vacío.');
        return;
      }
      setSending(true);
      try {
        await onSaveEdit(editingMessage.id, trimmed);
        setText('');
        onCancelEdit();
      } catch (err) {
        onError(err instanceof Error ? err.message : 'No fue posible editar el mensaje.');
      } finally {
        setSending(false);
      }
      return;
    }

    const stillUploading = pendingUploads.some(
      (p) => p.status === 'processing' || p.status === 'uploading'
    );
    if (stillUploading) {
      onError('Espera un momento mientras terminan de subir los archivos.');
      return;
    }

    const readyAttachments = pendingUploads
      .filter((p) => p.status === 'ready' && p.attachment)
      .map((p) => p.attachment!);

    const trimmed = text.trim();
    if (!trimmed && readyAttachments.length === 0) return;

    const activeMentionUids = Object.entries(selectedMentions)
      .filter(([, name]) => trimmed.includes(`@${name}`))
      .map(([uid]) => uid);

    setSending(true);
    try {
      await onSendMessage({
        body: trimmed,
        attachments: readyAttachments,
        replyToId: replyingTo?.id,
        mentions: activeMentionUids,
      });
      setText('');
      setSelectedMentions({});
      setMentionQuery(null);
      pendingUploads.forEach((p) => {
        if (p.previewUrl) URL.revokeObjectURL(p.previewUrl);
      });
      setPendingUploads([]);
      pingTyping(false);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'No fue posible enviar el mensaje.');
    } finally {
      setSending(false);
    }
  };

  const filteredMentions =
    mentionQuery === null
      ? []
      : members
          .filter(
            (m) =>
              m.uid !== myUid &&
              (m.fullName.toLowerCase().includes(mentionQuery) ||
                m.roleLabel.toLowerCase().includes(mentionQuery))
          )
          .slice(0, 6);

  const hasContentOrQueue =
    Boolean(text.trim()) || pendingUploads.length > 0 || Boolean(editingMessage);

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDraggingOver(true);
      }}
      onDragLeave={() => setDraggingOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDraggingOver(false);
        const dropped = Array.from(e.dataTransfer.files || []);
        if (dropped.length > 0) enqueueFiles(dropped);
      }}
      className={`relative border-t border-[var(--cmj-border)] bg-[var(--cmj-surface)] p-2.5 sm:p-3 space-y-2 transition-colors ${
        draggingOver ? 'ring-2 ring-inset ring-emerald-500 bg-emerald-50/40 dark:bg-emerald-950/20' : ''
      }`}
    >
      {/* Hidden File Inputs */}
      <input
        ref={mediaInputRef}
        type="file"
        accept="image/*,video/*"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files || []);
          e.target.value = '';
          enqueueFiles(files);
        }}
      />
      <input
        ref={docInputRef}
        type="file"
        accept=".pdf,.doc,.docx,.xls,.xlsx,.csv,.ppt,.pptx,.zip,.rar,.txt,.md"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files || []);
          e.target.value = '';
          enqueueFiles(files);
        }}
      />
      <input
        ref={audioInputRef}
        type="file"
        accept="audio/*"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files || []);
          e.target.value = '';
          enqueueFiles(files);
        }}
      />
      <input
        ref={cameraInputRef}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files || []);
          e.target.value = '';
          enqueueFiles(files);
        }}
      />

      {/* Reply or Edit Context Banner */}
      {(replyingTo || editingMessage) && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--cmj-border)] bg-[var(--cmj-surface-muted)] px-3 py-2 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            {editingMessage ? (
              <Pencil className="h-3.5 w-3.5 text-amber-600 shrink-0" />
            ) : (
              <Reply className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
            )}
            <div className="min-w-0">
              <p className="font-bold truncate">
                {editingMessage
                  ? 'Editando mensaje'
                  : `Respondiendo a ${replyingTo?.senderName}`}
              </p>
              <p className="text-[11px] text-[var(--cmj-text-muted)] truncate">
                {editingMessage
                  ? editingMessage.body
                  : replyingTo?.body || 'Archivo adjunto'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              if (editingMessage) {
                setText('');
                onCancelEdit();
              } else {
                onCancelReply();
              }
            }}
            aria-label="Cancelar"
            className="h-7 w-7 rounded-lg flex items-center justify-center hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer shrink-0"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Pending Attachments Queue */}
      {pendingUploads.length > 0 && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {pendingUploads.map((item) => (
            <div
              key={item.localId}
              className="relative flex items-center gap-2 rounded-xl border border-[var(--cmj-border)] bg-[var(--cmj-surface-muted)] p-2 pr-8 shrink-0 max-w-[220px]"
            >
              {item.previewUrl ? (
                <img
                  src={item.previewUrl}
                  alt={item.fileName}
                  className="h-10 w-10 rounded-lg object-cover shrink-0"
                />
              ) : (
                <div className="h-10 w-10 rounded-lg bg-emerald-700/10 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <Paperclip className="h-4 w-4" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="text-[11px] font-semibold truncate">{item.fileName}</p>
                <p className="text-[10px] text-[var(--cmj-text-muted)] font-mono-num">
                  {item.status === 'error'
                    ? 'Error'
                    : item.status === 'ready'
                    ? formatBytes(item.fileSize)
                    : `${item.progress}%`}
                </p>
                {(item.status === 'uploading' || item.status === 'processing') && (
                  <div className="mt-1 h-1 w-full rounded-full bg-slate-300 dark:bg-slate-700 overflow-hidden">
                    <div
                      className="h-full bg-emerald-600 transition-all"
                      style={{ width: `${item.progress}%` }}
                    />
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => removePendingUpload(item.localId)}
                aria-label="Quitar archivo"
                className="absolute top-1.5 right-1.5 h-6 w-6 rounded-full bg-slate-900/70 text-white flex items-center justify-center hover:bg-rose-600 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}

      {/* @Mención Autocomplete Popover */}
      {filteredMentions.length > 0 && (
        <div className="absolute bottom-full left-3 mb-2 z-40 w-72 max-w-[calc(100%-1.5rem)] rounded-2xl border border-[var(--cmj-border)] bg-[var(--cmj-surface)] shadow-xl p-1.5 space-y-0.5">
          <p className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-[var(--cmj-text-muted)]">
            Mencionar consejero
          </p>
          {filteredMentions.map((m) => (
            <button
              key={m.uid}
              type="button"
              onClick={() => insertMention(m)}
              className="w-full flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs hover:bg-[var(--cmj-surface-muted)] cursor-pointer"
            >
              <span className="font-semibold truncate">{m.fullName}</span>
              <span className="text-[10px] text-[var(--cmj-text-muted)] shrink-0">
                {m.roleLabel}
              </span>
            </button>
          ))}
        </div>
      )}

      {recordingVoice ? (
        <VoiceRecorder
          onRecorded={handleVoiceRecorded}
          onCancel={() => setRecordingVoice(false)}
          onError={onError}
        />
      ) : (
        <div className="flex items-end gap-1.5 sm:gap-2">
          {/* Botón Adjuntar (+) */}
          {!editingMessage && (
            <div ref={attachMenuRef} className="relative shrink-0">
              <button
                type="button"
                onClick={() => {
                  setAttachMenuOpen((v) => !v);
                  setEmojiOpen(false);
                }}
                aria-label="Adjuntar archivo"
                title="Adjuntar foto, video, documento o audio"
                className="min-h-[44px] min-w-[44px] sm:min-h-[40px] sm:min-w-[40px] rounded-xl border border-[var(--cmj-border)] bg-[var(--cmj-surface-muted)] hover:bg-slate-200 dark:hover:bg-slate-800 flex items-center justify-center text-[var(--cmj-text)] cursor-pointer"
              >
                <Plus className={`h-4 w-4 transition-transform ${attachMenuOpen ? 'rotate-45' : ''}`} />
              </button>

              {attachMenuOpen && (
                <div className="absolute bottom-full left-0 mb-2 z-40 w-56 rounded-2xl border border-[var(--cmj-border)] bg-[var(--cmj-surface)] shadow-xl p-1.5 space-y-0.5">
                  <button
                    type="button"
                    onClick={() => {
                      setAttachMenuOpen(false);
                      mediaInputRef.current?.click();
                    }}
                    className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-semibold hover:bg-[var(--cmj-surface-muted)] cursor-pointer text-left"
                  >
                    <ImageIcon className="h-4 w-4 text-emerald-600" />
                    Fotos o videos
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAttachMenuOpen(false);
                      docInputRef.current?.click();
                    }}
                    className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-semibold hover:bg-[var(--cmj-surface-muted)] cursor-pointer text-left"
                  >
                    <FileText className="h-4 w-4 text-blue-600" />
                    Documentos (PDF / Office)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAttachMenuOpen(false);
                      audioInputRef.current?.click();
                    }}
                    className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-semibold hover:bg-[var(--cmj-surface-muted)] cursor-pointer text-left"
                  >
                    <Music2 className="h-4 w-4 text-amber-600" />
                    Archivo de audio
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAttachMenuOpen(false);
                      cameraInputRef.current?.click();
                    }}
                    className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-xs font-semibold hover:bg-[var(--cmj-surface-muted)] cursor-pointer text-left sm:hidden"
                  >
                    <Camera className="h-4 w-4 text-rose-600" />
                    Tomar foto (Cámara)
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Botón Emojis CMJ */}
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => {
                setEmojiOpen((v) => !v);
                setAttachMenuOpen(false);
                setQuickRepliesOpen(false);
              }}
              aria-label="Insertar emoji CMJ"
              title="Stickers y emojis CMJ"
              className="min-h-[44px] min-w-[44px] sm:min-h-[40px] sm:min-w-[40px] rounded-xl border border-[var(--cmj-border)] bg-[var(--cmj-surface-muted)] hover:bg-slate-200 dark:hover:bg-slate-800 flex items-center justify-center text-[var(--cmj-text)] cursor-pointer"
            >
              <Smile className="h-4 w-4" />
            </button>
            <EmojiPicker
              open={emojiOpen}
              onSelect={insertEmoji}
              onClose={() => setEmojiOpen(false)}
              title="Emojis institucionales CMJ"
            />
          </div>

          {/* Botón Respuestas Rápidas */}
          {!editingMessage && quickReplies.length > 0 && (
            <div ref={quickRepliesRef} className="relative shrink-0">
              <button
                type="button"
                onClick={() => {
                  setQuickRepliesOpen((v) => !v);
                  setEmojiOpen(false);
                  setAttachMenuOpen(false);
                }}
                aria-label="Respuestas rápidas"
                title="Respuestas rápidas institucionales"
                className={`min-h-[44px] min-w-[44px] sm:min-h-[40px] sm:min-w-[40px] rounded-xl border border-[var(--cmj-border)] flex items-center justify-center cursor-pointer ${
                  quickRepliesOpen
                    ? 'bg-emerald-700 text-white'
                    : 'bg-[var(--cmj-surface-muted)] hover:bg-slate-200 dark:hover:bg-slate-800 text-[var(--cmj-text)]'
                }`}
              >
                <Zap className="h-4 w-4" />
              </button>

              {quickRepliesOpen && (
                <div className="absolute bottom-full left-0 mb-2 z-40 w-72 max-w-[85vw] rounded-2xl border border-[var(--cmj-border)] bg-[var(--cmj-surface)] shadow-xl p-2 space-y-1 max-h-64 overflow-y-auto">
                  <p className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                    Respuestas rápidas CMJ
                  </p>
                  {quickReplies.map((qr) => (
                    <button
                      key={qr.id}
                      type="button"
                      onClick={() => {
                        setText((prev) => (prev.trim() ? `${prev.trim()}\n${qr.body}` : qr.body));
                        setQuickRepliesOpen(false);
                        window.setTimeout(() => textareaRef.current?.focus(), 0);
                      }}
                      className="w-full text-left rounded-xl px-2.5 py-2 hover:bg-[var(--cmj-surface-muted)] cursor-pointer space-y-0.5"
                    >
                      <p className="text-xs font-bold text-[var(--cmj-text)]">{qr.label}</p>
                      <p className="text-[11px] text-[var(--cmj-text-muted)] line-clamp-2">
                        {qr.body}
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Textarea */}
          <textarea
            ref={textareaRef}
            rows={1}
            value={text}
            onChange={(e) => handleTextChange(e.target.value)}
            onPaste={(e) => {
              const items = Array.from(e.clipboardData?.items || []);
              const imageFiles: File[] = [];
              for (const item of items) {
                if (item.kind === 'file' && item.type.startsWith('image/')) {
                  const f = item.getAsFile();
                  if (f) imageFiles.push(f);
                }
              }
              if (imageFiles.length > 0 && !editingMessage) {
                e.preventDefault();
                enqueueFiles(imageFiles);
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleSubmit();
              } else if (e.key === 'Escape') {
                if (editingMessage) {
                  setText('');
                  onCancelEdit();
                } else if (replyingTo) {
                  onCancelReply();
                }
              }
            }}
            placeholder={
              editingMessage
                ? 'Edita el contenido del mensaje...'
                : 'Escribe un mensaje o usa @ para mencionar...'
            }
            aria-label="Escribir mensaje"
            className="flex-1 min-w-0 resize-none rounded-xl border border-[var(--cmj-border)] bg-[var(--cmj-surface-muted)] px-3.5 py-2.5 text-sm text-[var(--cmj-text)] placeholder:text-[var(--cmj-text-muted)] focus:outline-none focus:ring-2 focus:ring-emerald-600 max-h-[136px] leading-snug"
          />

          {/* Enviar o Nota de voz */}
          {hasContentOrQueue ? (
            <button
              type="button"
              disabled={sending}
              onClick={handleSubmit}
              aria-label={editingMessage ? 'Guardar cambios' : 'Enviar mensaje'}
              className="min-h-[44px] min-w-[44px] sm:min-h-[40px] sm:px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0 whitespace-nowrap"
            >
              {sending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Send className="h-4 w-4" />
              )}
              <span className="hidden sm:inline">
                {editingMessage ? 'Guardar' : 'Enviar'}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setRecordingVoice(true)}
              aria-label="Grabar nota de voz"
              title="Grabar nota de voz"
              className="min-h-[44px] min-w-[44px] sm:min-h-[40px] sm:min-w-[40px] rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white flex items-center justify-center cursor-pointer shrink-0"
            >
              <Mic className="h-4 w-4" />
            </button>
          )}
        </div>
      )}
    </div>
  );
}
