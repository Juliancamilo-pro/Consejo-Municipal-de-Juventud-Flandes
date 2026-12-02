import React, { useEffect, useMemo, useState } from 'react';
import {
  Ban,
  Bell,
  BellOff,
  Check,
  Crown,
  Eraser,
  ExternalLink,
  Flag,
  Link2,
  Loader2,
  LogOut,
  Pin,
  PinOff,
  Shield,
  ShieldOff,
  Star,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { apiRequest } from '../../../lib/apiClient';
import { formatLastSeen, formatRelativeTime } from '../../../lib/formatters';
import type {
  ChatAttachment,
  ChatCouncilorItem,
  ChatGroupCategory,
  ChatLinkPreview,
  ChatMessage,
  ChatPinItem,
  ChatRoom,
  ChatRoomMemberSummary,
  RoleLabel,
} from '../../../types/cmj';
import { VerifiedBadge } from '../../VerifiedBadge';
import { AvatarBadge } from '../../public/AvatarBadge';
import { ConfirmDialog, ResponsiveModal } from '../../ui/DataTableUI';
import { AttachmentCard } from './AttachmentCard';
import { RoomGroupSettingsSection } from './RoomGroupSettingsSection';
import { useAuthorizedMediaUrl } from './chatMediaCache';

type PanelTab = 'miembros' | 'fijados' | 'destacados' | 'archivos';
type FileCategory = 'fotos' | 'videos' | 'documentos' | 'audios' | 'enlaces';

export interface SharedFileEntry extends ChatAttachment {
  messageId: string;
  senderUid: string;
  senderName: string;
  senderRoleLabel: RoleLabel;
  createdAt: string;
}

interface SharedLinkEntry {
  messageId: string;
  senderUid: string;
  senderName: string;
  createdAt: string;
  url: string;
  linkPreview?: ChatLinkPreview | null;
}

function safeExternalUrl(raw?: string): string | null {
  if (!raw) return null;
  try {
    const u = new URL(raw);
    if (u.protocol === 'https:' || u.protocol === 'http:') return u.toString();
    return null;
  } catch {
    return null;
  }
}

function SharedPhotoThumb({
  file,
  canDelete,
  onPreview,
  onDelete,
}: {
  file: SharedFileEntry;
  canDelete: boolean;
  onPreview: (file: SharedFileEntry) => void;
  onDelete: () => void;
}) {
  const { src, loading } = useAuthorizedMediaUrl(file.url);
  return (
    <div className="group/thumb relative aspect-square rounded-xl overflow-hidden border border-[var(--cmj-border)] bg-[var(--cmj-surface-muted)]">
      <button
        type="button"
        onClick={() => onPreview(file)}
        className="w-full h-full cursor-pointer flex items-center justify-center"
        title={`${file.fileName} · ${file.senderName}`}
      >
        {loading || !src ? (
          <Loader2 className="h-4 w-4 animate-spin text-[var(--cmj-text-muted)]" />
        ) : (
          <img src={src} alt={file.fileName} className="w-full h-full object-cover" />
        )}
      </button>
      {canDelete && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onDelete();
          }}
          title="Eliminar foto"
          aria-label="Eliminar foto"
          className="absolute top-1 right-1 h-7 w-7 rounded-lg bg-slate-950/75 text-white hover:bg-rose-600 flex items-center justify-center cursor-pointer opacity-95 sm:opacity-0 sm:group-hover/thumb:opacity-100 focus-visible:opacity-100 transition-opacity"
        >
          <Trash2 className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}

export function RoomInfoPanel({
  room,
  myUid,
  members,
  pins,
  canModerate,
  isBlockedByMe = false,
  onToggleMute,
  onMuteDuration,
  onUpdateRoomSettings,
  onRegenerateInviteCode,
  onRevokeInvite,
  onAddMembers,
  onToggleMemberRole,
  onTransferOwner,
  onRemoveMember,
  onLeaveGroup,
  onDeleteGroup,
  onRefreshMembers,
  onClearChat,
  onToggleBlockUser,
  onOpenReportRoom,
  onUnpinMessage,
  onUnstarMessage,
  onJumpToMessage,
  onViewProfile,
  onPreviewMedia,
  onDeleteAttachment,
  onError,
  filesRefreshKey = 0,
  onClose,
}: {
  room: ChatRoom;
  myUid: string;
  members: ChatRoomMemberSummary[];
  pins: ChatPinItem[];
  canModerate: boolean;
  isBlockedByMe?: boolean;
  onToggleMute: () => void;
  onMuteDuration?: (duration: '8h' | '1w' | 'forever' | 'off') => Promise<void>;
  onUpdateRoomSettings?: (patch: {
    name?: string;
    description?: string;
    photoUrl?: string;
    disappearingSec?: number;
    groupCategory?: ChatGroupCategory;
    onlyAdminsSend?: boolean;
    onlyAdminsEditInfo?: boolean;
    requireApproval?: boolean;
  }) => Promise<void>;
  onRegenerateInviteCode?: () => Promise<string | null>;
  onRevokeInvite?: (revoked: boolean) => Promise<void>;
  onAddMembers?: (memberUids: string[]) => Promise<void>;
  onToggleMemberRole?: (targetUid: string, nextRole: 'admin' | 'member') => Promise<void>;
  onTransferOwner?: (targetUid: string) => Promise<void>;
  onRemoveMember?: (targetUid: string) => Promise<void>;
  onLeaveGroup?: () => Promise<void>;
  onDeleteGroup?: () => Promise<void>;
  onRefreshMembers?: () => Promise<void>;
  onClearChat?: () => Promise<void>;
  onToggleBlockUser?: (targetUid: string, block: boolean) => Promise<void>;
  onOpenReportRoom?: () => void;
  onUnpinMessage: (messageId: string) => void;
  onUnstarMessage?: (messageId: string) => Promise<void>;
  onJumpToMessage: (messageId: string) => void;
  onViewProfile: (uid: string) => void;
  onPreviewMedia: (file: SharedFileEntry) => void;
  onDeleteAttachment: (messageId: string, attachment: ChatAttachment) => Promise<boolean | void>;
  onError?: (msg: string) => void;
  filesRefreshKey?: number;
  onClose: () => void;
}) {
  const [activeTab, setActiveTab] = useState<PanelTab>('miembros');
  const [fileCategory, setFileCategory] = useState<FileCategory>('fotos');
  const [files, setFiles] = useState<SharedFileEntry[]>([]);
  const [links, setLinks] = useState<SharedLinkEntry[]>([]);
  const [loadingFiles, setLoadingFiles] = useState(false);

  const [starredItems, setStarredItems] = useState<Array<{ message: ChatMessage; roomName: string }>>([]);
  const [loadingStarred, setLoadingStarred] = useState(false);

  const [addMemberOpen, setAddMemberOpen] = useState(false);
  const [allCouncilors, setAllCouncilors] = useState<ChatCouncilorItem[]>([]);
  const [selectedToAdd, setSelectedToAdd] = useState<string[]>([]);
  const [addingBusy, setAddingBusy] = useState(false);

  const [confirmAction, setConfirmAction] = useState<'clear' | 'leave' | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  const isOwner = room.type === 'group' && (room.myRole === 'owner' || canModerate);
  const isGroupAdmin =
    room.type === 'group' && (room.myRole === 'owner' || room.myRole === 'admin' || canModerate);

  useEffect(() => {
    if (activeTab !== 'archivos') return;
    let active = true;
    setLoadingFiles(true);
    apiRequest<{ files: SharedFileEntry[]; links?: SharedLinkEntry[] }>(
      `/api/chat/rooms/${room.id}/files?category=${fileCategory}`,
      { skipRefresh: true }
    )
      .then((res) => {
        if (!active) return;
        setFiles(res.files || []);
        setLinks(res.links || []);
      })
      .catch(() => {
        if (!active) return;
        setFiles([]);
        setLinks([]);
      })
      .finally(() => {
        if (active) setLoadingFiles(false);
      });
    return () => {
      active = false;
    };
  }, [activeTab, fileCategory, room.id, filesRefreshKey]);

  useEffect(() => {
    if (activeTab !== 'destacados') return;
    let active = true;
    setLoadingStarred(true);
    apiRequest<{ items: Array<{ message: ChatMessage; roomName: string }> }>(
      `/api/chat/starred?roomId=${encodeURIComponent(room.id)}`,
      { skipRefresh: true }
    )
      .then((res) => {
        if (active) setStarredItems(res.items || []);
      })
      .catch(() => {
        if (active) setStarredItems([]);
      })
      .finally(() => {
        if (active) setLoadingStarred(false);
      });
    return () => {
      active = false;
    };
  }, [activeTab, room.id]);

  useEffect(() => {
    if (!addMemberOpen) return;
    setSelectedToAdd([]);
    apiRequest<{ councilors: ChatCouncilorItem[] }>('/api/chat/councilors', { skipRefresh: true })
      .then((res) => setAllCouncilors(res.councilors || []))
      .catch(() => setAllCouncilors([]));
  }, [addMemberOpen]);

  const availableToAdd = useMemo(() => {
    const memberSet = new Set(members.map((m) => m.uid));
    return allCouncilors.filter((c) => !memberSet.has(c.uid));
  }, [allCouncilors, members]);

  const handleDeleteFileEntry = async (entry: SharedFileEntry) => {
    const confirmed = await onDeleteAttachment(entry.messageId, entry);
    if (confirmed !== false) {
      setFiles((prev) =>
        prev.filter((f) => !(f.messageId === entry.messageId && f.id === entry.id))
      );
    }
  };

  return (
    <aside className="flex flex-col h-full w-full lg:w-[336px] border-l border-[var(--cmj-border)] bg-[var(--cmj-surface)] shrink-0">
      <div className="h-16 flex items-center justify-between gap-2 px-4 border-b border-[var(--cmj-border)] bg-[var(--cmj-surface)]/95 backdrop-blur-md shrink-0">
        <div className="min-w-0">
          <h3 className="text-sm font-extrabold tracking-tight truncate">Información de sala</h3>
          <p className="text-[11px] text-[var(--cmj-text-muted)] truncate">{room.name}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar panel de información"
          className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-[var(--cmj-surface-muted)] flex items-center justify-center cursor-pointer transition-colors"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <RoomGroupSettingsSection
        room={room}
        canModerateGlobal={canModerate}
        onUpdateRoomSettings={onUpdateRoomSettings}
        onRegenerateInviteCode={onRegenerateInviteCode}
        onRevokeInvite={onRevokeInvite}
        onDeleteGroup={onDeleteGroup}
        onRefreshMembers={onRefreshMembers}
        onError={onError}
      />

      {/* Acción silenciar (con duración) */}
      <div className="px-4 py-2 border-b border-[var(--cmj-border)] flex items-center justify-between gap-2 shrink-0">
        <span className="text-[11px] font-medium text-[var(--cmj-text-muted)]">
          Notificaciones
        </span>
        {onMuteDuration ? (
          <div className="flex items-center gap-1">
            {room.muted ? (
              <button
                type="button"
                onClick={() => onMuteDuration('off')}
                className="px-2.5 py-1 rounded-lg border border-amber-400 bg-amber-50 dark:bg-amber-950/35 text-amber-800 dark:text-amber-300 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <BellOff className="h-3 w-3" />
                Activar
              </button>
            ) : (
              <select
                value="active"
                aria-label="Silenciar notificaciones"
                onChange={(e) => {
                  const val = e.target.value as '8h' | '1w' | 'forever' | 'active';
                  if (val !== 'active') void onMuteDuration(val);
                }}
                className="rounded-lg border border-[var(--cmj-border)] bg-[var(--cmj-surface-muted)] px-2 py-1 text-[11px] font-semibold cursor-pointer"
              >
                <option value="active">Activas</option>
                <option value="8h">Silenciar 8 horas</option>
                <option value="1w">Silenciar 1 semana</option>
                <option value="forever">Silenciar siempre</option>
              </select>
            )}
          </div>
        ) : (
          <button
            type="button"
            onClick={onToggleMute}
            className="px-2.5 py-1 rounded-lg border border-[var(--cmj-border)] hover:bg-[var(--cmj-surface-muted)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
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
        )}
      </div>

      {/* Tabs principales */}
      <div className="p-2 border-b border-[var(--cmj-border)] shrink-0">
        <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[var(--cmj-surface-muted)]">
          {(
            [
              { id: 'miembros', label: `Miembros` },
              { id: 'fijados', label: `Fijados` },
              { id: 'destacados', label: `Destac.` },
              { id: 'archivos', label: `Archivos` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveTab(t.id)}
              className={`min-h-[32px] py-1 px-1 rounded-lg text-[11px] font-semibold cursor-pointer whitespace-nowrap truncate transition-colors ${
                activeTab === t.id
                  ? 'bg-[var(--cmj-surface)] text-[var(--cmj-text)] shadow-2xs'
                  : 'text-[var(--cmj-text-muted)] hover:text-[var(--cmj-text)]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Contenido de tab */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2">
        {activeTab === 'miembros' && (
          <>
            {isGroupAdmin && onAddMembers && !room.leftAt && (
              <button
                type="button"
                onClick={() => setAddMemberOpen(true)}
                className="w-full min-h-[38px] rounded-xl border border-dashed border-emerald-600/50 bg-emerald-50/60 dark:bg-emerald-950/25 hover:bg-emerald-100/70 text-emerald-800 dark:text-emerald-300 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer mb-1"
              >
                <UserPlus className="h-3.5 w-3.5" />
                Agregar consejeros al grupo
              </button>
            )}

            {members.length === 0 ? (
              <div className="py-8 text-center text-xs text-[var(--cmj-text-muted)]">
                <Users className="h-5 w-5 mx-auto mb-1.5 opacity-60" />
                Cargando integrantes...
              </div>
            ) : (
              members.map((m) => (
                <div
                  key={m.uid}
                  className="flex items-center gap-1.5 rounded-xl p-1.5 hover:bg-[var(--cmj-surface-muted)] transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => onViewProfile(m.uid)}
                    title={`Ver perfil completo de ${m.fullName}`}
                    className="flex-1 min-w-0 text-left flex items-center gap-2.5 cursor-pointer"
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
                      <p className="text-xs font-bold flex items-center gap-1 truncate text-[var(--cmj-text)]">
                        <span className="truncate">{m.fullName}</span>
                        {m.verificado && <VerifiedBadge size="xs" />}
                      </p>
                      <p className="text-[11px] text-[var(--cmj-text-muted)] truncate">
                        {m.roleLabel}
                        {m.roomRole === 'owner'
                          ? ' · Propietario'
                          : m.roomRole === 'admin'
                          ? ' · Admin'
                          : ''}
                      </p>
                      <p className="text-[10px] text-[var(--cmj-text-muted)] truncate">
                        {m.online ? 'En línea' : `Últ. vez: ${formatLastSeen(m.lastSeenAt, 'Sin conexión reciente')}`}
                      </p>
                    </div>
                  </button>

                  {isGroupAdmin && m.uid !== myUid && m.roomRole !== 'owner' && (
                    <div className="flex items-center gap-0.5 shrink-0">
                      {isOwner && onTransferOwner && (
                        <button
                          type="button"
                          onClick={() => void onTransferOwner(m.uid)}
                          title="Transferir propiedad del grupo"
                          className="h-7 w-7 rounded-lg hover:bg-amber-50 dark:hover:bg-amber-950/40 flex items-center justify-center text-amber-600 cursor-pointer"
                        >
                          <Crown className="h-3.5 w-3.5" />
                        </button>
                      )}
                      {onToggleMemberRole && (
                        <button
                          type="button"
                          onClick={() =>
                            onToggleMemberRole(m.uid, m.roomRole === 'admin' ? 'member' : 'admin')
                          }
                          title={
                            m.roomRole === 'admin'
                              ? 'Quitar rol de admin'
                              : 'Nombrar administrador'
                          }
                          className="h-7 w-7 rounded-lg hover:bg-slate-200 dark:hover:bg-slate-700 flex items-center justify-center text-[var(--cmj-text-muted)] cursor-pointer"
                        >
                          {m.roomRole === 'admin' ? (
                            <ShieldOff className="h-3.5 w-3.5 text-amber-600" />
                          ) : (
                            <Shield className="h-3.5 w-3.5 text-emerald-700" />
                          )}
                        </button>
                      )}
                      {onRemoveMember && (
                        <button
                          type="button"
                          onClick={() => onRemoveMember(m.uid)}
                          title="Retirar del grupo"
                          className="h-7 w-7 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/40 flex items-center justify-center text-rose-500 cursor-pointer"
                        >
                          <UserMinus className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  )}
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

        {activeTab === 'destacados' && (
          <>
            {loadingStarred ? (
              <div className="py-8 flex justify-center">
                <Loader2 className="h-5 w-5 animate-spin text-emerald-600" />
              </div>
            ) : starredItems.length === 0 ? (
              <div className="py-8 text-center text-xs text-[var(--cmj-text-muted)] space-y-1">
                <Star className="h-5 w-5 mx-auto opacity-60" />
                <p>No tienes mensajes destacados en esta conversación.</p>
              </div>
            ) : (
              starredItems.map(({ message: m }) => (
                <div
                  key={m.id}
                  className="rounded-xl border border-[var(--cmj-border)] bg-[var(--cmj-surface-muted)] p-2.5 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-bold truncate">{m.senderName}</span>
                    {onUnstarMessage && (
                      <button
                        type="button"
                        onClick={async () => {
                          await onUnstarMessage(m.id);
                          setStarredItems((prev) => prev.filter((item) => item.message.id !== m.id));
                        }}
                        title="Quitar destacado"
                        className="text-amber-500 hover:text-rose-600 cursor-pointer p-0.5"
                      >
                        <Star className="h-3.5 w-3.5 fill-amber-400" />
                      </button>
                    )}
                  </div>
                  <p className="text-xs text-[var(--cmj-text)] line-clamp-3">
                    {m.body || 'Contenido multimedia'}
                  </p>
                  <div className="flex items-center justify-between text-[10px] text-[var(--cmj-text-muted)]">
                    <button
                      type="button"
                      onClick={() => onJumpToMessage(m.id)}
                      className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                    >
                      Ir al mensaje
                    </button>
                    <span className="font-mono-num">{formatRelativeTime(m.createdAt)}</span>
                  </div>
                </div>
              ))
            )}
          </>
        )}

        {activeTab === 'archivos' && (
          <div className="space-y-3">
            <div className="grid grid-cols-5 gap-1 p-1 rounded-xl bg-[var(--cmj-surface-muted)]">
              {(
                [
                  { id: 'fotos', label: 'Fotos' },
                  { id: 'videos', label: 'Videos' },
                  { id: 'documentos', label: 'Docs' },
                  { id: 'audios', label: 'Audios' },
                  { id: 'enlaces', label: 'Links' },
                ] as const
              ).map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  onClick={() => setFileCategory(cat.id)}
                  className={`py-1 rounded-lg text-[10px] font-semibold cursor-pointer ${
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
            ) : fileCategory === 'enlaces' ? (
              links.length === 0 ? (
                <p className="py-8 text-center text-xs text-[var(--cmj-text-muted)]">
                  No hay enlaces compartidos en esta sala.
                </p>
              ) : (
                <div className="space-y-2">
                  {links.map((lk, idx) => {
                    const href = safeExternalUrl(lk.url);
                    if (!href) return null;
                    return (
                      <a
                        key={`${lk.messageId}-${idx}`}
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="block rounded-xl border border-[var(--cmj-border)] bg-[var(--cmj-surface-muted)] hover:bg-slate-200/60 dark:hover:bg-slate-800 p-2.5 space-y-1 transition-colors"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs font-bold truncate">
                            <Link2 className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                            <span className="truncate">{lk.linkPreview?.title || lk.url}</span>
                          </span>
                          <ExternalLink className="h-3 w-3 text-[var(--cmj-text-muted)] shrink-0" />
                        </div>
                        <p className="text-[10px] text-[var(--cmj-text-muted)] truncate">{lk.url}</p>
                        <p className="text-[10px] text-[var(--cmj-text-muted)]">
                          Por {lk.senderName} · {formatRelativeTime(lk.createdAt)}
                        </p>
                      </a>
                    );
                  })}
                </div>
              )
            ) : files.length === 0 ? (
              <p className="py-8 text-center text-xs text-[var(--cmj-text-muted)]">
                No hay {fileCategory} compartidos en esta sala.
              </p>
            ) : fileCategory === 'fotos' ? (
              <div className="grid grid-cols-3 gap-1.5">
                {files.map((f) => (
                  <SharedPhotoThumb
                    key={`${f.messageId}-${f.id}`}
                    file={f}
                    canDelete={f.senderUid === myUid || canModerate}
                    onPreview={onPreviewMedia}
                    onDelete={() => handleDeleteFileEntry(f)}
                  />
                ))}
              </div>
            ) : (
              <div className="space-y-2">
                {files.map((f) => {
                  const canDel = f.senderUid === myUid || canModerate;
                  return (
                    <div key={`${f.messageId}-${f.id}`} className="space-y-0.5">
                      <AttachmentCard
                        attachment={f}
                        canDelete={canDel}
                        onPreview={() => onPreviewMedia(f)}
                        onDelete={() => handleDeleteFileEntry(f)}
                      />
                      <p className="text-[10px] text-[var(--cmj-text-muted)] px-1">
                        Enviado por{' '}
                        <button
                          type="button"
                          onClick={() => onViewProfile(f.senderUid)}
                          className="font-semibold hover:underline text-emerald-700 dark:text-emerald-400 cursor-pointer"
                        >
                          {f.senderName}
                        </button>{' '}
                        ({f.senderRoleLabel})
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Footer de acciones de sala */}
      <div className="p-3 border-t border-[var(--cmj-border)] space-y-2 shrink-0 bg-[var(--cmj-surface-muted)]/35">
        {room.type === 'direct' && room.otherMember && onToggleBlockUser && (
          <button
            type="button"
            onClick={() => onToggleBlockUser(room.otherMember!.uid, !isBlockedByMe)}
            className={`w-full min-h-[40px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
              isBlockedByMe
                ? 'border-emerald-500 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30'
                : 'border-rose-300 dark:border-rose-900 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30'
            }`}
          >
            <Ban className="h-3.5 w-3.5" />
            {isBlockedByMe ? 'Desbloquear usuario' : 'Bloquear usuario'}
          </button>
        )}

        <div className="flex items-center gap-1.5">
          {onClearChat && (
            <button
              type="button"
              onClick={() => setConfirmAction('clear')}
              className="flex-1 min-h-[40px] px-2.5 rounded-xl border border-[var(--cmj-border)] bg-[var(--cmj-surface)] hover:bg-[var(--cmj-surface-muted)] text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
            >
              <Eraser className="h-3.5 w-3.5" />
              Vaciar chat
            </button>
          )}
          {onOpenReportRoom && (
            <button
              type="button"
              onClick={onOpenReportRoom}
              className="flex-1 min-h-[40px] px-2.5 rounded-xl border border-[var(--cmj-border)] bg-[var(--cmj-surface)] hover:bg-amber-50 dark:hover:bg-amber-950/30 text-amber-700 dark:text-amber-400 text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors whitespace-nowrap"
            >
              <Flag className="h-3.5 w-3.5" />
              Reportar
            </button>
          )}
        </div>

        {room.type === 'group' && !room.leftAt && onLeaveGroup && (
          <button
            type="button"
            onClick={() => setConfirmAction('leave')}
            className="w-full min-h-[40px] px-3 rounded-xl border border-rose-300 dark:border-rose-900 bg-[var(--cmj-surface)] text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
          >
            <LogOut className="h-3.5 w-3.5" />
            Salir del grupo
          </button>
        )}
      </div>

      {/* Modal agregar miembros al grupo */}
      <ResponsiveModal
        open={addMemberOpen}
        onClose={() => setAddMemberOpen(false)}
        title="Agregar integrantes"
        subtitle={room.name}
        maxWidthClass="sm:max-w-md"
      >
        <div className="space-y-3">
          <div className="max-h-64 overflow-y-auto divide-y divide-[var(--cmj-border)] border border-[var(--cmj-border)] rounded-xl">
            {availableToAdd.length === 0 ? (
              <p className="py-8 text-center text-xs text-[var(--cmj-text-muted)]">
                Todos los consejeros activos ya hacen parte del grupo.
              </p>
            ) : (
              availableToAdd.map((c) => {
                const checked = selectedToAdd.includes(c.uid);
                return (
                  <button
                    key={c.uid}
                    type="button"
                    onClick={() =>
                      setSelectedToAdd((prev) =>
                        prev.includes(c.uid) ? prev.filter((id) => id !== c.uid) : [...prev, c.uid]
                      )
                    }
                    className={`w-full flex items-center gap-2.5 px-3 py-2 text-left cursor-pointer ${
                      checked
                        ? 'bg-emerald-50/70 dark:bg-emerald-950/30'
                        : 'hover:bg-[var(--cmj-surface-muted)]'
                    }`}
                  >
                    <AvatarBadge
                      name={c.fullName}
                      photoUrl={c.photoUrl}
                      thumbUrl={c.thumbUrl}
                      accentColor={c.accentColor}
                      size="xs"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold truncate">{c.fullName}</p>
                      <p className="text-[11px] text-[var(--cmj-text-muted)] truncate">
                        {c.roleLabel}
                      </p>
                    </div>
                    <span
                      className={`h-5 w-5 rounded border flex items-center justify-center ${
                        checked
                          ? 'bg-emerald-700 border-emerald-700 text-white'
                          : 'border-[var(--cmj-border)]'
                      }`}
                    >
                      {checked && <Check className="h-3.5 w-3.5" />}
                    </span>
                  </button>
                );
              })
            )}
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setAddMemberOpen(false)}
              className="min-h-[38px] px-4 rounded-xl border border-[var(--cmj-border)] text-xs font-semibold cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={selectedToAdd.length === 0 || addingBusy}
              onClick={async () => {
                if (!onAddMembers) return;
                setAddingBusy(true);
                try {
                  await onAddMembers(selectedToAdd);
                  setAddMemberOpen(false);
                } finally {
                  setAddingBusy(false);
                }
              }}
              className="min-h-[38px] px-4 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {addingBusy ? 'Agregando...' : `Agregar (${selectedToAdd.length})`}
            </button>
          </div>
        </div>
      </ResponsiveModal>

      {/* Confirmaciones de vaciar chat / salir del grupo */}
      <ConfirmDialog
        open={confirmAction !== null}
        title={confirmAction === 'leave' ? '¿Salir de este grupo?' : '¿Vaciar tu historial de chat?'}
        description={
          confirmAction === 'leave'
            ? 'Dejarás de recibir mensajes de este grupo. Si cambias de opinión, podrás volver con un código de invitación.'
            : 'Se ocultarán en tu pantalla todos los mensajes anteriores de esta conversación. Los demás integrantes seguirán viéndolos.'
        }
        confirmLabel={confirmAction === 'leave' ? 'Salir del grupo' : 'Vaciar chat'}
        loading={actionBusy}
        onCancel={() => !actionBusy && setConfirmAction(null)}
        onConfirm={async () => {
          setActionBusy(true);
          try {
            if (confirmAction === 'leave' && onLeaveGroup) await onLeaveGroup();
            if (confirmAction === 'clear' && onClearChat) await onClearChat();
            setConfirmAction(null);
          } finally {
            setActionBusy(false);
          }
        }}
      />
    </aside>
  );
}
