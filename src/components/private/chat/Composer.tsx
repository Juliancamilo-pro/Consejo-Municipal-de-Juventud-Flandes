import React, { useEffect, useRef, useState } from 'react';
import {
  Ban,
  BarChart3,
  CalendarPlus,
  Camera,
  Clock,
  Contact,
  FileText,
  Image as ImageIcon,
  Link2,
  Loader2,
  MapPin,
  Mic,
  Music2,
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
  processImageWithPreset,
  validateFileMagicBytes,
} from '../../../lib/mediaProcessor';
import { soundSystem } from '../../../lib/soundSystem';
import { registerDraftFlusher, useBusyActivityGuard } from '../../../lib/unsavedChanges';
import type {
  ChatAttachment,
  ChatContactData,
  ChatLinkPreview,
  ChatLocationData,
  ChatMeetingData,
  ChatMessage,
  ChatMessageKind,
  ChatQuickReply,
  ChatRoomMemberSummary,
  ChatRoomType,
} from '../../../types/cmj';
import { uploadChatMediaWithProgress } from './chatMediaCache';
import { ComposerAttachmentQueue, type PendingUploadItem } from './ComposerAttachmentQueue';
import { EmojiPicker } from './EmojiPicker';
import {
  ComposerMediaPreviewModal,
  ContactComposerModal,
  LocationComposerModal,
  MeetingComposerModal,
  PollComposerModal,
} from './RichComposerModals';
import { VoiceRecorder } from './VoiceRecorder';

function getDraftStorageKey(myUid: string, roomId: string): string {
  return `cmj_chat_draft_${myUid}_${roomId}`;
}

export function readChatDraft(myUid: string, roomId: string): string {
  try {
    return localStorage.getItem(getDraftStorageKey(myUid, roomId)) || '';
  } catch {
    return '';
  }
}

export function writeChatDraft(myUid: string, roomId: string, text: string): void {
  try {
    const key = getDraftStorageKey(myUid, roomId);
    if (text.trim()) {
      localStorage.setItem(key, text);
    } else {
      localStorage.removeItem(key);
    }
  } catch {
    // ignore storage quota errors
  }
}

function formatDisappearingLabel(sec?: number): string {
  if (!sec || sec <= 0) return '';
  if (sec === 86400) return 'Temporales · 24h';
  if (sec === 604800) return 'Temporales · 7d';
  if (sec === 2592000) return 'Temporales · 30d';
  return 'Temporales activos';
}

export function Composer({
  roomId,
  roomType = 'general',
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
  allowViewOnce = true,
  roomLeft = false,
  blockedByMe = false,
  blockedMe = false,
  onlyAdminsSend = false,
  isAdminInGroup = false,
  onUnblock,
  disappearingSec = 0,
  onDraftChange,
}: {
  roomId: string;
  roomType?: ChatRoomType;
  myUid: string;
  members: ChatRoomMemberSummary[];
  replyingTo: ChatMessage | null;
  editingMessage: ChatMessage | null;
  onCancelReply: () => void;
  onCancelEdit: () => void;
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
  onSaveEdit: (messageId: string, nextBody: string) => Promise<void>;
  onError: (msg: string) => void;
  externalFiles?: File[] | null;
  onClearExternalFiles?: () => void;
  quickReplies?: ChatQuickReply[];
  allowViewOnce?: boolean;
  roomLeft?: boolean;
  blockedByMe?: boolean;
  blockedMe?: boolean;
  onlyAdminsSend?: boolean;
  isAdminInGroup?: boolean;
  onUnblock?: () => Promise<void>;
  disappearingSec?: number;
  onDraftChange?: (roomId: string, text: string) => void;
}) {
  const [text, setText] = useState(() => readChatDraft(myUid, roomId));
  const [pendingUploads, setPendingUploads] = useState<PendingUploadItem[]>([]);
  const [selectedMentions, setSelectedMentions] = useState<Record<string, string>>({});
  const [mentionAllSelected, setMentionAllSelected] = useState(false);
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);
  const [quickRepliesOpen, setQuickRepliesOpen] = useState(false);
  const [recordingVoice, setRecordingVoice] = useState(false);
  const [sending, setSending] = useState(false);
  const [viewOnce, setViewOnce] = useState(false);
  const [mentionQuery, setMentionQuery] = useState<string | null>(null);
  const [draggingOver, setDraggingOver] = useState(false);

  // Modales enriquecidos + vista previa pre-envío
  const [stagedFiles, setStagedFiles] = useState<File[] | null>(null);
  const [pollOpen, setPollOpen] = useState(false);
  const [meetingOpen, setMeetingOpen] = useState(false);
  const [locationOpen, setLocationOpen] = useState(false);
  const [contactOpen, setContactOpen] = useState(false);

  // Vista previa automática de enlace
  const [linkPreview, setLinkPreview] = useState<ChatLinkPreview | null>(null);
  const [loadingLinkPreview, setLoadingLinkPreview] = useState(false);
  const dismissedUrlsRef = useRef<Set<string>>(new Set());
  const lastFetchedUrlRef = useRef<string>('');

  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const attachMenuRef = useRef<HTMLDivElement | null>(null);
  const quickRepliesRef = useRef<HTMLDivElement | null>(null);
  const mediaInputRef = useRef<HTMLInputElement | null>(null);
  const docInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const lastTypingPingRef = useRef<number>(0);

  const onDraftChangeRef = useRef(onDraftChange);
  onDraftChangeRef.current = onDraftChange;

  // Al cambiar de sala: restaurar borrador local y limpiar colas temporales
  useEffect(() => {
    setPendingUploads((prev) => {
      prev.forEach((p) => {
        p.abortFn?.();
        if (p.previewUrl) URL.revokeObjectURL(p.previewUrl);
      });
      return [];
    });
    const saved = readChatDraft(myUid, roomId);
    setText(saved);
    setEmojiOpen(false);
    setAttachMenuOpen(false);
    setQuickRepliesOpen(false);
    setRecordingVoice(false);
    setViewOnce(false);
    setMentionQuery(null);
    setMentionAllSelected(false);
    setStagedFiles(null);
    setLinkPreview(null);
    lastFetchedUrlRef.current = '';
    dismissedUrlsRef.current.clear();
  }, [roomId, myUid]);

  const textRef = useRef(text);
  textRef.current = text;

  const hasActiveUpload = pendingUploads.some(
    (p) => p.status === 'uploading' || p.status === 'processing'
  );
  useBusyActivityGuard('chat-composer-busy', recordingVoice || hasActiveUpload);
  useBusyActivityGuard(
    'chat-composer-typing',
    text.trim().length > 0 || Boolean(editingMessage)
  );

  useEffect(() => {
    return registerDraftFlusher('chat-composer-draft', () => {
      if (!editingMessage) {
        writeChatDraft(myUid, roomId, textRef.current);
      }
    });
  }, [myUid, roomId, editingMessage]);

  // Persistir borrador cuando no estamos editando
  useEffect(() => {
    if (editingMessage) return;
    writeChatDraft(myUid, roomId, text);
    onDraftChangeRef.current?.(roomId, text);
  }, [text, editingMessage, myUid, roomId]);

  // Cargar texto al editar
  useEffect(() => {
    if (editingMessage) {
      setText(editingMessage.body);
      setViewOnce(false);
      setLinkPreview(null);
      textareaRef.current?.focus();
    }
  }, [editingMessage]);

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

  // Detección automática de enlace con debounce para vista previa SSRF-hardened
  useEffect(() => {
    if (editingMessage || roomLeft || blockedByMe || blockedMe) return;
    const match = text.match(/https?:\/\/[^\s<>"{}|\\^`[\]]{4,}/i);
    const detectedUrl = match?.[0] || '';
    if (!detectedUrl) {
      setLinkPreview(null);
      lastFetchedUrlRef.current = '';
      return;
    }
    if (dismissedUrlsRef.current.has(detectedUrl)) return;
    if (lastFetchedUrlRef.current === detectedUrl) return;

    const timer = window.setTimeout(() => {
      lastFetchedUrlRef.current = detectedUrl;
      setLoadingLinkPreview(true);
      apiRequest<{ preview: ChatLinkPreview | null }>('/api/chat/link-preview', {
        method: 'POST',
        body: { url: detectedUrl },
        skipRefresh: true,
      })
        .then((res) => {
          if (res.preview && !dismissedUrlsRef.current.has(detectedUrl)) {
            setLinkPreview(res.preview);
          } else {
            setLinkPreview(null);
          }
        })
        .catch(() => setLinkPreview(null))
        .finally(() => setLoadingLinkPreview(false));
    }, 550);

    return () => window.clearTimeout(timer);
  }, [text, editingMessage, roomLeft, blockedByMe, blockedMe]);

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

  const uploadSingleFile = async (localId: string, file: File) => {
    const cat = classifyFile(file);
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
                  errorMsg: undefined,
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
            ? { ...p, status: 'ready', progress: 100, attachment: uploaded, errorMsg: undefined }
            : p
        )
      );
      soundSystem.play('uploadSuccess');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Error al subir archivo.';
      setPendingUploads((prev) =>
        prev.map((p) =>
          p.localId === localId ? { ...p, status: 'error', errorMsg: msg } : p
        )
      );
      soundSystem.play('uploadError');
      onError(msg);
    }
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

      const previewUrl =
        cat === 'audio' || cat === 'video' ? URL.createObjectURL(file) : undefined;

      setPendingUploads((prev) => [
        ...prev,
        {
          localId,
          file,
          fileName: file.name,
          fileSize: file.size,
          kind: initialKind,
          previewUrl,
          progress: 5,
          status: cat === 'image' ? 'processing' : 'uploading',
        },
      ]);

      void uploadSingleFile(localId, file);
    }
  };

  const handleRetryUpload = (localId: string) => {
    const target = pendingUploads.find((p) => p.localId === localId);
    if (!target?.file) return;
    setPendingUploads((prev) =>
      prev.map((p) =>
        p.localId === localId
          ? { ...p, status: 'uploading', progress: 10, errorMsg: undefined }
          : p
      )
    );
    void uploadSingleFile(localId, target.file);
  };

  useEffect(() => {
    if (externalFiles && externalFiles.length > 0) {
      setStagedFiles(externalFiles.slice(0, 8));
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
        kind: 'voice',
        attachments: [uploaded],
        replyToId: replyingTo?.id,
        mentions: [],
        viewOnce: allowViewOnce ? viewOnce : false,
      });
      setViewOnce(false);
    } catch (err) {
      onError(err instanceof Error ? err.message : 'No se pudo enviar la nota de voz.');
    } finally {
      setSending(false);
    }
  };

  const handleTextChange = (val: string) => {
    setText(val);
    if (val.trim()) pingTyping(true);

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

  const insertMentionAll = () => {
    const el = textareaRef.current;
    const cursorPos = el?.selectionStart ?? text.length;
    const before = text.slice(0, cursorPos);
    const after = text.slice(cursorPos);
    const updatedBefore = before.replace(
      /(?:^|\s)@([A-Za-zÁÉÍÓÚáéíóúÑñ0-9_.-]{0,24})$/,
      (full) => {
        const leadingSpace = full.startsWith(' ') ? ' ' : full.startsWith('\n') ? '\n' : '';
        return `${leadingSpace}@todos `;
      }
    );
    setText(`${updatedBefore}${after}`);
    setMentionAllSelected(true);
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
    const hasMentionAll = mentionAllSelected || /(?:^|\s)@todos\b/i.test(trimmed);

    setSending(true);
    try {
      await onSendMessage({
        body: trimmed,
        attachments: readyAttachments,
        replyToId: replyingTo?.id,
        mentions: activeMentionUids,
        mentionAll: hasMentionAll,
        viewOnce: allowViewOnce ? viewOnce : false,
        linkPreview: linkPreview || undefined,
      });
      setText('');
      writeChatDraft(myUid, roomId, '');
      onDraftChangeRef.current?.(roomId, '');
      setViewOnce(false);
      setLinkPreview(null);
      lastFetchedUrlRef.current = '';
      setSelectedMentions({});
      setMentionAllSelected(false);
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

  const showMentionAllOption =
    mentionQuery !== null &&
    members.length > 1 &&
    (mentionQuery === '' || 'todos'.includes(mentionQuery));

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
  const disappearingLabel = formatDisappearingLabel(disappearingSec);

  if (roomLeft) {
    return (
      <div className="border-t border-[var(--cmj-border)] bg-[var(--cmj-surface)] px-4 py-3 text-center text-xs text-[var(--cmj-text-muted)]">
        Saliste de este grupo. No puedes enviar mensajes aquí salvo que un administrador vuelva a agregarte.
      </div>
    );
  }

  if (blockedByMe) {
    return (
      <div className="border-t border-[var(--cmj-border)] bg-[var(--cmj-surface)] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="inline-flex items-center gap-1.5 text-[var(--cmj-text-muted)] font-medium">
          <Ban className="h-4 w-4 text-rose-500 shrink-0" />
          Bloqueaste a este consejero. Desbloquéalo para retomar la conversación.
        </span>
        {onUnblock && (
          <button
            type="button"
            onClick={onUnblock}
            className="px-3 py-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white font-semibold cursor-pointer"
          >
            Desbloquear
          </button>
        )}
      </div>
    );
  }

  if (blockedMe) {
    return (
      <div className="border-t border-[var(--cmj-border)] bg-[var(--cmj-surface)] px-4 py-3 text-center text-xs text-[var(--cmj-text-muted)]">
        No es posible enviar mensajes en esta conversación en este momento.
      </div>
    );
  }

  if (onlyAdminsSend && !isAdminInGroup) {
    return (
      <div className="border-t border-[var(--cmj-border)] bg-[var(--cmj-surface)] px-4 py-3 text-center text-xs font-medium text-[var(--cmj-text-muted)]">
        En este grupo solo administradores y el propietario pueden enviar mensajes.
      </div>
    );
  }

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
        if (dropped.length > 0) setStagedFiles(dropped.slice(0, 8));
      }}
      className={`relative border-t border-[var(--cmj-border)] bg-[var(--cmj-surface)]/95 backdrop-blur-sm px-2.5 sm:px-4 py-2.5 sm:py-3 pb-safe-bottom space-y-2 transition-colors ${
        draggingOver ? 'ring-2 ring-inset ring-[var(--cmj-accent)] bg-emerald-50/40 dark:bg-emerald-950/20' : ''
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
          if (files.length > 0) setStagedFiles(files.slice(0, 8));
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
          if (files.length > 0) setStagedFiles(files.slice(0, 8));
        }}
      />
      <input
        ref={audioInputRef}
        type="file"
        accept="audio/*,.mp3,.wav,.ogg,.oga,.opus,.aac,.m4a,.flac,.weba,.webm,.aiff,.amr,.3gp"
        multiple
        className="hidden"
        onChange={(e) => {
          const files = Array.from(e.target.files || []);
          e.target.value = '';
          if (files.length > 0) setStagedFiles(files.slice(0, 8));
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
          if (files.length > 0) setStagedFiles(files.slice(0, 8));
        }}
      />

      {/* Reply or Edit Context Banner */}
      {(replyingTo || editingMessage) && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-[var(--cmj-border)] bg-[var(--cmj-surface-muted)] px-3 py-2 text-xs">
          <div className="flex items-stretch gap-2.5 min-w-0 flex-1">
            <span
              aria-hidden="true"
              className={`w-0.5 rounded-full shrink-0 ${
                editingMessage ? 'bg-amber-500' : 'bg-emerald-600'
              }`}
            />
            <div className="flex items-center gap-2 min-w-0 flex-1">
              {editingMessage ? (
                <Pencil className="h-3.5 w-3.5 text-amber-600 shrink-0" />
              ) : (
                <Reply className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
              )}
              <div className="min-w-0 flex-1">
                <p className="font-bold truncate">
                  {editingMessage
                    ? 'Editando mensaje'
                    : `Respondiendo a ${replyingTo?.senderName}`}
                </p>
                <p className="text-[11px] text-[var(--cmj-text-muted)] truncate">
                  {editingMessage
                    ? editingMessage.body
                    : replyingTo?.viewOnce
                    ? 'Mensaje para ver una vez'
                    : replyingTo?.body || 'Archivo adjunto'}
                </p>
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              if (editingMessage) {
                setText(readChatDraft(myUid, roomId));
                onCancelEdit();
              } else {
                onCancelReply();
              }
            }}
            aria-label="Cancelar"
            className="h-8 w-8 rounded-lg flex items-center justify-center hover:bg-slate-200 dark:hover:bg-slate-700 cursor-pointer shrink-0 transition-colors"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Link preview draft card */}
      {(loadingLinkPreview || linkPreview) && !editingMessage && (
        <div className="flex items-center justify-between gap-2.5 rounded-xl border border-[var(--cmj-border)] bg-[var(--cmj-surface-muted)] px-3 py-2 text-xs">
          {loadingLinkPreview ? (
            <div className="flex items-center gap-2 text-[var(--cmj-text-muted)]">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-emerald-600" />
              <span>Generando vista previa del enlace...</span>
            </div>
          ) : linkPreview ? (
            <div className="flex items-center gap-2.5 min-w-0 flex-1">
              {linkPreview.imageUrl ? (
                <img
                  src={linkPreview.imageUrl}
                  alt={linkPreview.title}
                  className="h-10 w-10 rounded-lg object-cover shrink-0"
                />
              ) : (
                <div className="h-9 w-9 rounded-lg bg-emerald-700/10 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <Link2 className="h-4 w-4" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="font-bold truncate">{linkPreview.title}</p>
                <p className="text-[11px] text-[var(--cmj-text-muted)] truncate">
                  {linkPreview.description || linkPreview.siteName || linkPreview.url}
                </p>
              </div>
            </div>
          ) : null}
          {linkPreview && (
            <button
              type="button"
              onClick={() => {
                dismissedUrlsRef.current.add(linkPreview.url);
                setLinkPreview(null);
              }}
              aria-label="Quitar vista previa"
              className="h-7 w-7 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center justify-center cursor-pointer shrink-0"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      )}

      {/* Pending Attachments Queue */}
      <ComposerAttachmentQueue
        items={pendingUploads}
        onRemove={removePendingUpload}
        onRetry={handleRetryUpload}
      />

      {/* @Mención Autocomplete Popover */}
      {(showMentionAllOption || filteredMentions.length > 0) && (
        <div className="absolute bottom-full left-3 mb-2 z-40 w-72 max-w-[calc(100%-1.5rem)] rounded-2xl border border-[var(--cmj-border)] bg-[var(--cmj-surface)] shadow-xl p-1.5 space-y-0.5">
          <p className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-[var(--cmj-text-muted)]">
            Mencionar en el chat
          </p>
          {showMentionAllOption && (
            <button
              type="button"
              onClick={insertMentionAll}
              className="w-full flex items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-xs bg-emerald-50/70 dark:bg-emerald-950/35 hover:bg-emerald-100 dark:hover:bg-emerald-950/60 cursor-pointer"
            >
              <span className="font-bold text-emerald-800 dark:text-emerald-300">@todos</span>
              <span className="text-[10px] text-emerald-700 dark:text-emerald-400 shrink-0">
                Notificar a toda la sala
              </span>
            </button>
          )}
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

      {/* Indicador de Modo Ver una vez */}
      {allowViewOnce && !editingMessage && viewOnce && (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-500/40 bg-amber-50 dark:bg-amber-950/35 px-3 py-1.5 text-xs">
          <div className="flex items-center gap-2 min-w-0">
            <span className="h-5 w-5 rounded-full border-2 border-dashed border-amber-600 dark:border-amber-400 text-amber-700 dark:text-amber-300 flex items-center justify-center text-[10px] font-extrabold shrink-0">
              1
            </span>
            <span className="font-semibold text-amber-900 dark:text-amber-200 truncate">
              Ver una vez activo: texto, foto, audio, video o PDF desaparecerá al cerrarse.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setViewOnce(false)}
            className="text-[11px] font-bold text-amber-800 dark:text-amber-300 hover:underline cursor-pointer shrink-0"
          >
            Quitar
          </button>
        </div>
      )}

      {/* Indicador discreto de mensajes temporales */}
      {disappearingLabel && !editingMessage && (
        <div className="flex items-center gap-1.5 px-1 text-[10px] font-semibold text-emerald-700 dark:text-emerald-400">
          <Clock className="h-3 w-3 shrink-0" />
          <span>{disappearingLabel} activos en esta conversación</span>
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
          <div className="flex-1 min-w-0 flex items-end gap-1 rounded-2xl border border-[var(--cmj-border)] bg-[var(--cmj-surface-muted)]/75 p-1.5 focus-within:ring-2 focus-within:ring-emerald-600/35 focus-within:border-emerald-600 transition-all">
            {/* Botón Adjuntar (+) */}
            {!editingMessage && (
              <div ref={attachMenuRef} className="relative shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setAttachMenuOpen((v) => !v);
                    setEmojiOpen(false);
                    setQuickRepliesOpen(false);
                  }}
                  aria-label="Adjuntar archivo o contenido"
                  title="Adjuntar foto, video, documento, encuesta o ubicación"
                  className={`min-h-[44px] min-w-[44px] sm:min-h-[38px] sm:min-w-[38px] rounded-xl flex items-center justify-center cursor-pointer transition-colors ${
                    attachMenuOpen
                      ? 'bg-emerald-700 text-white'
                      : 'hover:bg-[var(--cmj-surface)] text-[var(--cmj-text-muted)] hover:text-[var(--cmj-text)]'
                  }`}
                >
                  <Plus className={`h-4 w-4 transition-transform ${attachMenuOpen ? 'rotate-45' : ''}`} />
                </button>

                {attachMenuOpen && (
                  <div className="absolute bottom-full left-0 mb-3 z-40 w-60 rounded-2xl border border-[var(--cmj-border)] bg-[var(--cmj-surface)] shadow-xl p-1.5 space-y-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        setAttachMenuOpen(false);
                        mediaInputRef.current?.click();
                      }}
                      className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold hover:bg-[var(--cmj-surface-muted)] cursor-pointer text-left"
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
                      className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold hover:bg-[var(--cmj-surface-muted)] cursor-pointer text-left"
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
                      className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold hover:bg-[var(--cmj-surface-muted)] cursor-pointer text-left"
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
                      className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold hover:bg-[var(--cmj-surface-muted)] cursor-pointer text-left sm:hidden"
                    >
                      <Camera className="h-4 w-4 text-rose-600" />
                      Tomar foto (Cámara)
                    </button>

                    <div className="my-1 border-t border-[var(--cmj-border)]" />

                    {roomType !== 'citizen' && (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            setAttachMenuOpen(false);
                            setMeetingOpen(true);
                          }}
                          className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold hover:bg-[var(--cmj-surface-muted)] cursor-pointer text-left"
                        >
                          <CalendarPlus className="h-4 w-4 text-emerald-600" />
                          Convocar reunión / sesión
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setAttachMenuOpen(false);
                            setPollOpen(true);
                          }}
                          className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold hover:bg-[var(--cmj-surface-muted)] cursor-pointer text-left"
                        >
                          <BarChart3 className="h-4 w-4 text-teal-600" />
                          Crear encuesta
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setAttachMenuOpen(false);
                        setLocationOpen(true);
                      }}
                      className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold hover:bg-[var(--cmj-surface-muted)] cursor-pointer text-left"
                    >
                      <MapPin className="h-4 w-4 text-rose-600" />
                      Compartir ubicación
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAttachMenuOpen(false);
                        setContactOpen(true);
                      }}
                      className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2 text-xs font-semibold hover:bg-[var(--cmj-surface-muted)] cursor-pointer text-left"
                    >
                      <Contact className="h-4 w-4 text-sky-600" />
                      Contacto de consejero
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
                className={`min-h-[44px] min-w-[44px] sm:min-h-[38px] sm:min-w-[38px] rounded-xl flex items-center justify-center cursor-pointer transition-colors ${
                  emojiOpen
                    ? 'bg-emerald-700 text-white'
                    : 'hover:bg-[var(--cmj-surface)] text-[var(--cmj-text-muted)] hover:text-[var(--cmj-text)]'
                }`}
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
                  className={`min-h-[44px] min-w-[44px] sm:min-h-[38px] sm:min-w-[38px] rounded-xl flex items-center justify-center cursor-pointer transition-colors ${
                    quickRepliesOpen
                      ? 'bg-emerald-700 text-white'
                      : 'hover:bg-[var(--cmj-surface)] text-[var(--cmj-text-muted)] hover:text-[var(--cmj-text)]'
                  }`}
                >
                  <Zap className="h-4 w-4" />
                </button>

                {quickRepliesOpen && (
                  <div className="absolute bottom-full left-0 mb-3 z-40 w-72 max-w-[85vw] rounded-2xl border border-[var(--cmj-border)] bg-[var(--cmj-surface)] shadow-xl p-2 space-y-1 max-h-64 overflow-y-auto">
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
                  setStagedFiles(imageFiles.slice(0, 8));
                }
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSubmit();
                } else if (e.key === 'Escape') {
                  if (editingMessage) {
                    setText(readChatDraft(myUid, roomId));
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
              className="flex-1 min-w-0 resize-none bg-transparent px-2 py-2.5 sm:py-2 text-sm text-[var(--cmj-text)] placeholder:text-[var(--cmj-text-muted)] focus:outline-none max-h-[136px] leading-snug"
            />

            {/* Botón Ver una vez */}
            {allowViewOnce && !editingMessage && (
              <button
                type="button"
                onClick={() => setViewOnce((v) => !v)}
                aria-pressed={viewOnce}
                aria-label={viewOnce ? 'Desactivar ver una vez' : 'Activar ver una vez'}
                title="Enviar para ver una vez (texto, foto, audio, video, PDF o archivo)"
                className={`min-h-[44px] min-w-[44px] sm:min-h-[38px] sm:px-2.5 rounded-xl flex items-center justify-center gap-1 cursor-pointer shrink-0 transition-colors ${
                  viewOnce
                    ? 'bg-amber-500 text-white shadow-xs'
                    : 'hover:bg-[var(--cmj-surface)] text-[var(--cmj-text-muted)] hover:text-[var(--cmj-text)]'
                }`}
              >
                <span
                  className={`inline-flex h-5 w-5 items-center justify-center rounded-full border-2 border-dashed text-[11px] font-extrabold leading-none ${
                    viewOnce
                      ? 'border-white text-white'
                      : 'border-amber-600 dark:border-amber-400 text-amber-700 dark:text-amber-400'
                  }`}
                >
                  1
                </span>
                <span className="hidden md:inline text-[11px] font-bold whitespace-nowrap">1 vez</span>
              </button>
            )}
          </div>

          {/* Enviar o Nota de voz */}
          {hasContentOrQueue ? (
            <button
              type="button"
              disabled={sending}
              onClick={handleSubmit}
              aria-label={editingMessage ? 'Guardar cambios' : 'Enviar mensaje'}
              className="min-h-[44px] min-w-[44px] sm:min-h-[44px] sm:px-4 rounded-2xl bg-[var(--cmj-accent)] hover:bg-[var(--cmj-accent-strong)] text-[var(--cmj-accent-contrast)] text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0 whitespace-nowrap transition-all active:scale-95 shadow-xs"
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
              onClick={() => {
                soundSystem.play('click');
                setRecordingVoice(true);
              }}
              aria-label="Grabar nota de voz"
              title="Grabar nota de voz"
              className="min-h-[44px] min-w-[44px] rounded-2xl bg-[var(--cmj-accent)] hover:bg-[var(--cmj-accent-strong)] text-[var(--cmj-accent-contrast)] flex items-center justify-center cursor-pointer shrink-0 transition-all active:scale-95 shadow-xs"
            >
              <Mic className="h-4 w-4" />
            </button>
          )}
        </div>
      )}

      {/* Modales enriquecidos */}
      <ComposerMediaPreviewModal
        files={stagedFiles}
        initialCaption={text}
        allowViewOnce={allowViewOnce}
        initialViewOnce={viewOnce}
        onConfirmAttach={({ files, caption, viewOnce: vo }) => {
          setText(caption);
          if (allowViewOnce) setViewOnce(vo);
          void enqueueFiles(files);
        }}
        onClose={() => setStagedFiles(null)}
      />

      <PollComposerModal
        open={pollOpen}
        onSubmit={async (poll) => {
          await onSendMessage({
            body: poll.question,
            kind: 'poll',
            attachments: [],
            mentions: [],
            pollData: poll,
          });
        }}
        onClose={() => setPollOpen(false)}
      />

      <LocationComposerModal
        open={locationOpen}
        onSubmit={async (loc) => {
          await onSendMessage({
            body: loc.label,
            kind: 'location',
            attachments: [],
            mentions: [],
            locationData: loc,
          });
        }}
        onClose={() => setLocationOpen(false)}
      />

      <ContactComposerModal
        open={contactOpen}
        onSelectCouncilor={async (councilorUid) => {
          await onSendMessage({
            body: '',
            kind: 'contact',
            attachments: [],
            mentions: [],
            contactData: { councilorUid },
          });
        }}
        onClose={() => setContactOpen(false)}
      />

      <MeetingComposerModal
        open={meetingOpen}
        onSubmit={async (meeting) => {
          await onSendMessage({
            body: meeting.title,
            kind: 'meeting',
            attachments: [],
            mentions: [],
            meetingData: meeting,
          });
        }}
        onClose={() => setMeetingOpen(false)}
      />
    </div>
  );
}
