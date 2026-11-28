import React, { useEffect, useState } from 'react';
import {
  Bell,
  BellOff,
  Loader2,
  Pin,
  PinOff,
  Users,
  X,
} from 'lucide-react';
import { apiRequest } from '../../../lib/apiClient';
import type {
  ChatAttachment,
  ChatPinItem,
  ChatRoom,
  ChatRoomMemberSummary,
} from '../../../types/cmj';
import { AvatarBadge } from '../../public/AvatarBadge';
import { AttachmentCard } from './AttachmentCard';
import { useAuthorizedMediaUrl } from './chatMediaCache';

type PanelTab = 'miembros' | 'fijados' | 'archivos';
type FileCategory = 'fotos' | 'videos' | 'documentos' | 'audios';

interface SharedFileEntry extends ChatAttachment {
  messageId: string;
  senderName: string;
  createdAt: string;
}

function formatLastSeen(iso?: string): string {
  if (!iso) return 'Sin conexión reciente';
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return 'Sin conexión reciente';
  const diffMin = Math.floor((Date.now() - ms) / 60000);
  if (diffMin < 1) return 'Hace un momento';
  if (diffMin < 60) return `Hace ${diffMin} min`;
  const diffH = Math.floor(diffMin / 60);
  if (diffH < 24) return `Hace ${diffH} h`;
  return new Intl.DateTimeFormat('es-CO', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(ms));
}

function SharedPhotoThumb({
  file,
  onPreview,
}: {
  file: SharedFileEntry;
  onPreview: (att: ChatAttachment, senderName: string) => void;
}) {
  const { src, loading } = useAuthorizedMediaUrl(file.url);
  return (
    <button
      type="button"
      onClick={() => onPreview(file, file.senderName)}
      className="aspect-square rounded-xl overflow-hidden border border-[var(--cmj-border)] bg-[var(--cmj-surface-muted)] cursor-pointer flex items-center justify-center"
      title={`${file.fileName} · ${file.senderName}`}
    >
      {loading || !src ? (
        <Loader2 className="h-4 w-4 animate-spin text-[var(--cmj-text-muted)]" />
      ) : (
        <img src={src} alt={file.fileName} className="w-full h-full object-cover" />
      )}
    </button>
  );
}

export function RoomInfoPanel({
  room,
  members,
  pins,
  canModerate,
  onToggleMute,
  onUnpinMessage,
  onJumpToMessage,
  onPreviewMedia,
  onClose,
}: {
  room: ChatRoom;
  members: ChatRoomMemberSummary[];
  pins: ChatPinItem[];
  canModerate: boolean;
  onToggleMute: () => void;
  onUnpinMessage: (messageId: string) => void;
  onJumpToMessage: (messageId: string) => void;
  onPreviewMedia: (att: ChatAttachment, senderName: string) => void;
  onClose: () => void;
}) {
  const [activeTab, setActiveTab] = useState<PanelTab>('miembros');
  const [fileCategory, setFileCategory] = useState<FileCategory>('fotos');
  const [files, setFiles] = useState<SharedFileEntry[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);

  useEffect(() => {
    if (activeTab !== 'archivos') return;
    let active = true;
    setLoadingFiles(true);
    apiRequest<{ files: SharedFileEntry[] }>(
      `/api/chat/rooms/${room.id}/files?category=${fileCategory}`,
      { skipRefresh: true }
    )
      .then((res) => {
        if (active) setFiles(res.files || []);
      })
      .catch(() => {
        if (active) setFiles([]);
      })
      .finally(() => {
        if (active) setLoadingFiles(false);
      });
    return () => {
      active = false;
    };
  }, [activeTab, fileCategory, room.id]);

  return (
    <aside className="flex flex-col h-full w-full lg:w-80 border-l border-[var(--cmj-border)] bg-[var(--cmj-surface)] shrink-0">
      <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-[var(--cmj-border)] shrink-0">
        <div className="min-w-0">
          <h3 className="text-sm font-extrabold truncate">Información de sala</h3>
          <p className="text-[11px] text-[var(--cmj-text-muted)] truncate">{room.name}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar panel de información"
          className="min-h-[36px] min-w-[36px] rounded-xl hover:bg-[var(--cmj-surface-muted)] flex items-center justify-center cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Acción rápida silenciar */}
      <div className="px-4 py-2.5 border-b border-[var(--cmj-border)] flex items-center justify-between gap-2 shrink-0">
        <span className="text-xs font-medium text-[var(--cmj-text-muted)]">
          Notificaciones de sala
        </span>
        <button
          type="button"
          onClick={onToggleMute}
          className="px-2.5 py-1.5 rounded-lg border border-[var(--cmj-border)] hover:bg-[var(--cmj-surface-muted)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
        >
          {room.muted ? (
            <>
              <BellOff className="h-3.5 w-3.5 text-amber-600" />
              Silenciada
            </>
          ) : (
            <>
              <Bell className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
              Activas
            </>
          )}
        </button>
      </div>

      {/* Tabs principales */}
      <div className="grid grid-cols-3 gap-1 p-2 border-b border-[var(--cmj-border)] shrink-0">
        <button
          type="button"
          onClick={() => setActiveTab('miembros')}
          className={`py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap ${
            activeTab === 'miembros'
              ? 'bg-emerald-700 text-white'
              : 'text-[var(--cmj-text-muted)] hover:bg-[var(--cmj-surface-muted)]'
          }`}
        >
          Miembros ({members.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('fijados')}
          className={`py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap ${
            activeTab === 'fijados'
              ? 'bg-emerald-700 text-white'
              : 'text-[var(--cmj-text-muted)] hover:bg-[var(--cmj-surface-muted)]'
          }`}
        >
          Fijados ({pins.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('archivos')}
          className={`py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap ${
            activeTab === 'archivos'
              ? 'bg-emerald-700 text-white'
              : 'text-[var(--cmj-text-muted)] hover:bg-[var(--cmj-surface-muted)]'
          }`}
        >
          Archivos
        </button>
      </div>

      {/* Contenido de tab */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        {activeTab === 'miembros' && (
          <>
            {members.length === 0 ? (
              <div className="py-8 text-center text-xs text-[var(--cmj-text-muted)]">
                <Users className="h-5 w-5 mx-auto mb-1.5 opacity-60" />
                Cargando integrantes...
              </div>
            ) : (
              members.map((m) => (
                <div
                  key={m.uid}
                  className="flex items-center gap-2.5 rounded-xl p-2 hover:bg-[var(--cmj-surface-muted)]"
                >
                  <AvatarBadge
                    name={m.fullName}
                    photoUrl={m.photoUrl}
                    thumbUrl={m.thumbUrl}
                    accentColor={m.accentColor}
                    statusIndicator={m.online ? 'active' : 'inactive'}
                    size="sm"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold truncate text-[var(--cmj-text)]">
                      {m.fullName}
                    </p>
                    <p className="text-[11px] text-[var(--cmj-text-muted)] truncate">
                      {m.roleLabel}
                      {m.roomRole === 'admin' ? ' · Admin' : ''}
                    </p>
                    <p className="text-[10px] text-[var(--cmj-text-muted)]">
                      {m.online ? 'En línea' : `Últ. vez: ${formatLastSeen(m.lastSeenAt)}`}
                    </p>
                  </div>
                </div>
              ))
            )}
          </>
        )}

        {activeTab === 'fijados' && (
          <>
            {pins.length === 0 ? (
              <div className="py-8 text-center text-xs text-[var(--cmj-text-muted)] space-y-1">
                <Pin className="h-5 w-5 mx-auto opacity-60" />
                <p>No hay mensajes fijados en esta sala.</p>
              </div>
            ) : (
              pins.map((p) => (
                <div
                  key={p.id}
                  className="rounded-xl border border-[var(--cmj-border)] bg-[var(--cmj-surface-muted)] p-2.5 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-bold truncate">{p.message?.senderName || 'Consejero'}</span>
                    {canModerate && (
                      <button
                        type="button"
                        onClick={() => onUnpinMessage(p.messageId)}
                        title="Desfijar"
                        aria-label="Desfijar mensaje"
                        className="text-amber-600 hover:text-rose-600 cursor-pointer p-1"
                      >
                        <PinOff className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                  <p className="text-xs text-[var(--cmj-text)] line-clamp-3">
                    {p.message?.body || 'Archivo adjunto'}
                  </p>
                  <button
                    type="button"
                    onClick={() => onJumpToMessage(p.messageId)}
                    className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                  >
                    Ir al mensaje
                  </button>
                </div>
              ))
            )}
          </>
        )}

        {activeTab === 'archivos' && (
          <div className="space-y-3">
            <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[var(--cmj-surface-muted)]">
              {(
                [
                  { id: 'fotos', label: 'Fotos' },
                  { id: 'videos', label: 'Videos' },
                  { id: 'documentos', label: 'Docs' },
                  { id: 'audios', label: 'Audios' },
                ] as const
              ).map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setFileCategory(cat.id)}
                  className={`py-1 rounded-lg text-[11px] font-semibold cursor-pointer ${
                    fileCategory === cat.id
                      ? 'bg-[var(--cmj-surface)] text-[var(--cmj-text)] shadow-sm'
                      : 'text-[var(--cmj-text-muted)]'
                  }`}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            {loadingFiles ? (
              <div className="py-8 flex justify-center">
                <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
              </div>
            ) : files.length === 0 ? (
              <p className="py-8 text-center text-xs text-[var(--cmj-text-muted)]">
                No hay {fileCategory} compartidos en esta sala.
              </p>
            ) : fileCategory === 'fotos' ? (
              <div className="grid grid-cols-3 gap-1.5">
                {files.map((f) => (
                  <SharedPhotoThumb key={`${f.messageId}-${f.id}`} file={f} onPreview={onPreviewMedia} />
                ))}
              </div>
            ) : (
              <div className="space-y-2">
                {files.map((f) => (
                  <div key={`${f.messageId}-${f.id}`} className="space-y-0.5">
                    <AttachmentCard
                      attachment={f}
                      onPreview={(att) => onPreviewMedia(att, f.senderName)}
                    />
                    <p className="text-[10px] text-[var(--cmj-text-muted)] px-1">
                      Enviado por {f.senderName}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
