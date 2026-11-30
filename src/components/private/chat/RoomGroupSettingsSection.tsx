import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Clock,
  Copy,
  KeyRound,
  Link2Off,
  Loader2,
  Pencil,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UserCheck,
  UserX,
} from 'lucide-react';
import { apiRequest } from '../../../lib/apiClient';
import { processImageWithPreset } from '../../../lib/mediaProcessor';
import type { ChatGroupCategory, ChatJoinRequest, ChatRoom } from '../../../types/cmj';
import { ResponsiveModal } from '../../ui/DataTableUI';
import { uploadChatMediaWithProgress, useAuthorizedMediaUrl } from './chatMediaCache';

const DISAPPEARING_CHOICES = [
  { value: 0, label: 'Desactivados' },
  { value: 86400, label: '24 horas' },
  { value: 604800, label: '7 días' },
  { value: 2592000, label: '30 días' },
] as const;

const CATEGORY_LABELS: Array<{ value: ChatGroupCategory; label: string }> = [
  { value: 'trabajo', label: 'Equipo de trabajo' },
  { value: 'mesa', label: 'Mesa técnica' },
  { value: 'comision', label: 'Comisión' },
  { value: 'temporal', label: 'Grupo temporal' },
];

export function RoomGroupSettingsSection({
  room,
  canModerateGlobal,
  onUpdateRoomSettings,
  onRegenerateInviteCode,
  onRevokeInvite,
  onDeleteGroup,
  onRefreshMembers,
  onError,
}: {
  room: ChatRoom;
  canModerateGlobal: boolean;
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
  onDeleteGroup?: () => Promise<void>;
  onRefreshMembers?: () => Promise<void>;
  onError?: (msg: string) => void;
}) {
  const isOwner = room.type === 'group' && (room.myRole === 'owner' || canModerateGlobal);
  const isGroupAdmin =
    room.type === 'group' && (room.myRole === 'owner' || room.myRole === 'admin' || canModerateGlobal);
  const canEditInfo =
    room.type === 'group' && (isGroupAdmin || room.onlyAdminsEditInfo === false);
  const canChangeDisappearing =
    isGroupAdmin ||
    room.type === 'direct' ||
    ((room.type === 'general' || room.type === 'commission' || room.type === 'board') &&
      canModerateGlobal);

  const [editingGroup, setEditingGroup] = useState(false);
  const [editName, setEditName] = useState(room.name);
  const [editDesc, setEditDesc] = useState(room.description || '');
  const [savingGroup, setSavingGroup] = useState(false);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const [copiedCode, setCopiedCode] = useState(false);
  const [regeneratingCode, setRegeneratingCode] = useState(false);
  const [revokingInvite, setRevokingInvite] = useState(false);

  const [joinRequests, setJoinRequests] = useState<ChatJoinRequest[]>([]);
  const [loadingRequests, setLoadingRequests] = useState(false);
  const [processingReqId, setProcessingReqId] = useState<string | null>(null);

  const [deleteModalOpen, setDeleteModalOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletingGroup, setDeletingGroup] = useState(false);

  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const { src: groupPhotoSrc } = useAuthorizedMediaUrl(
    room.type === 'group' ? room.photoUrl : undefined
  );

  useEffect(() => {
    setEditName(room.name);
    setEditDesc(room.description || '');
    setEditingGroup(false);
  }, [room.id, room.name, room.description]);

  useEffect(() => {
    if (room.type !== 'group' || !isGroupAdmin || room.leftAt) {
      setJoinRequests([]);
      return;
    }
    let active = true;
    setLoadingRequests(true);
    apiRequest<{ requests: ChatJoinRequest[] }>(`/api/chat/rooms/${room.id}/join-requests`, {
      skipRefresh: true,
    })
      .then((res) => {
        if (active) setJoinRequests(res.requests || []);
      })
      .catch(() => {
        if (active) setJoinRequests([]);
      })
      .finally(() => {
        if (active) setLoadingRequests(false);
      });
    return () => {
      active = false;
    };
  }, [room.id, room.type, room.pendingJoinCount, isGroupAdmin, room.leftAt]);

  if (room.type !== 'group' && !canChangeDisappearing) return null;

  const handlePhotoChange = async (file: File | undefined) => {
    if (!file || !onUpdateRoomSettings) return;
    setUploadingPhoto(true);
    try {
      const processed = await processImageWithPreset(file, 'profile');
      const uploaded = await uploadChatMediaWithProgress({
        roomId: room.id,
        blob: processed.blob,
        fileName: processed.fileName,
        mimeType: processed.mimeType,
        kind: 'image',
        width: processed.width,
        height: processed.height,
      });
      await onUpdateRoomSettings({ photoUrl: uploaded.url });
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'No se pudo actualizar la foto del grupo.');
    } finally {
      setUploadingPhoto(false);
    }
  };

  const handleResolveJoinRequest = async (reqId: string, action: 'approve' | 'reject') => {
    setProcessingReqId(reqId);
    try {
      await apiRequest(`/api/chat/join-requests/${reqId}`, {
        method: 'PATCH',
        body: { action },
        skipRefresh: true,
      });
      setJoinRequests((prev) => prev.filter((r) => r.id !== reqId));
      await onRefreshMembers?.();
    } catch (err) {
      onError?.(err instanceof Error ? err.message : 'No fue posible resolver la solicitud.');
    } finally {
      setProcessingReqId(null);
    }
  };

  return (
    <div className="px-4 py-3 border-b border-[var(--cmj-border)] space-y-3 shrink-0 bg-[var(--cmj-surface-muted)]/35">
      {room.type === 'group' && (
        <div className="space-y-2.5">
          {/* Foto + Nombre + Descripción */}
          <div className="flex items-start gap-2.5">
            <div className="relative shrink-0">
              {groupPhotoSrc ? (
                <img
                  src={groupPhotoSrc}
                  alt={room.name}
                  className="h-11 w-11 rounded-2xl object-cover border border-[var(--cmj-border)]"
                />
              ) : (
                <div className="h-11 w-11 rounded-2xl bg-teal-700 text-white flex items-center justify-center text-sm font-extrabold">
                  {room.name.slice(0, 2).toUpperCase()}
                </div>
              )}
              {canEditInfo && onUpdateRoomSettings && (
                <>
                  <input
                    ref={photoInputRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      e.target.value = '';
                      void handlePhotoChange(f);
                    }}
                  />
                  <button
                    type="button"
                    disabled={uploadingPhoto}
                    onClick={() => photoInputRef.current?.click()}
                    title="Cambiar foto del grupo"
                    aria-label="Cambiar foto del grupo"
                    className="absolute -bottom-1 -right-1 h-5 w-5 rounded-full bg-[var(--cmj-surface)] border border-[var(--cmj-border)] flex items-center justify-center text-[var(--cmj-text)] hover:bg-[var(--cmj-surface-muted)] cursor-pointer shadow-xs"
                  >
                    {uploadingPhoto ? (
                      <Loader2 className="h-2.5 w-2.5 animate-spin" />
                    ) : (
                      <Camera className="h-2.5 w-2.5" />
                    )}
                  </button>
                </>
              )}
            </div>

            {editingGroup ? (
              <div className="flex-1 min-w-0 space-y-1.5">
                <input
                  type="text"
                  maxLength={80}
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  placeholder="Nombre del grupo"
                  className="w-full rounded-lg border border-[var(--cmj-border)] bg-[var(--cmj-surface)] px-2.5 py-1.5 text-xs font-semibold"
                />
                <input
                  type="text"
                  maxLength={300}
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  placeholder="Descripción del grupo"
                  className="w-full rounded-lg border border-[var(--cmj-border)] bg-[var(--cmj-surface)] px-2.5 py-1.5 text-xs"
                />
                <div className="flex justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => setEditingGroup(false)}
                    className="px-2.5 py-1 rounded-lg border border-[var(--cmj-border)] text-[11px] font-semibold cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="button"
                    disabled={savingGroup || editName.trim().length < 2}
                    onClick={async () => {
                      if (!onUpdateRoomSettings) return;
                      setSavingGroup(true);
                      try {
                        await onUpdateRoomSettings({
                          name: editName.trim(),
                          description: editDesc.trim(),
                        });
                        setEditingGroup(false);
                      } finally {
                        setSavingGroup(false);
                      }
                    }}
                    className="px-2.5 py-1 rounded-lg bg-emerald-700 text-white text-[11px] font-bold cursor-pointer disabled:opacity-50"
                  >
                    {savingGroup ? 'Guardando...' : 'Guardar'}
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex-1 min-w-0 flex items-start justify-between gap-1.5">
                <div className="min-w-0">
                  <p className="text-xs font-bold truncate">{room.name}</p>
                  <p className="text-[11px] text-[var(--cmj-text-muted)] line-clamp-2">
                    {room.description || 'Grupo de coordinación CMJ'}
                  </p>
                </div>
                {canEditInfo && onUpdateRoomSettings && (
                  <button
                    type="button"
                    onClick={() => setEditingGroup(true)}
                    title="Editar nombre o descripción"
                    className="h-7 w-7 rounded-lg hover:bg-[var(--cmj-surface)] flex items-center justify-center text-[var(--cmj-text-muted)] cursor-pointer shrink-0"
                  >
                    <Pencil className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Código de invitación y revocación */}
          {(room.inviteCode || (isGroupAdmin && room.inviteRevoked)) && (
            <div className="rounded-lg border border-[var(--cmj-border)] bg-[var(--cmj-surface)] px-2.5 py-1.5 text-[11px] space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 min-w-0">
                  <KeyRound className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                  {room.inviteRevoked ? (
                    <span className="text-[11px] font-semibold text-rose-600 dark:text-rose-400 truncate">
                      Enlace revocado
                    </span>
                  ) : (
                    <span className="font-mono-num font-bold tracking-wider truncate">
                      {room.inviteCode}
                    </span>
                  )}
                </span>
                <div className="flex items-center gap-1 shrink-0">
                  {!room.inviteRevoked && room.inviteCode && (
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(room.inviteCode || '');
                        setCopiedCode(true);
                        window.setTimeout(() => setCopiedCode(false), 1800);
                      }}
                      title="Copiar código"
                      className="h-7 px-2 rounded-md hover:bg-[var(--cmj-surface-muted)] inline-flex items-center gap-1 font-semibold cursor-pointer"
                    >
                      {copiedCode ? (
                        <Check className="h-3 w-3 text-emerald-600" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                      {copiedCode ? 'Copiado' : 'Copiar'}
                    </button>
                  )}
                  {isGroupAdmin && onRegenerateInviteCode && (
                    <button
                      type="button"
                      disabled={regeneratingCode}
                      onClick={async () => {
                        setRegeneratingCode(true);
                        try {
                          await onRegenerateInviteCode();
                        } finally {
                          setRegeneratingCode(false);
                        }
                      }}
                      title="Regenerar código"
                      className="h-7 w-7 rounded-md hover:bg-[var(--cmj-surface-muted)] flex items-center justify-center cursor-pointer"
                    >
                      <RefreshCw className={`h-3 w-3 ${regeneratingCode ? 'animate-spin' : ''}`} />
                    </button>
                  )}
                  {isGroupAdmin && onRevokeInvite && (
                    <button
                      type="button"
                      disabled={revokingInvite}
                      onClick={async () => {
                        setRevokingInvite(true);
                        try {
                          await onRevokeInvite(!room.inviteRevoked);
                        } finally {
                          setRevokingInvite(false);
                        }
                      }}
                      title={room.inviteRevoked ? 'Reactivar enlace' : 'Revocar enlace'}
                      className="h-7 w-7 rounded-md hover:bg-[var(--cmj-surface-muted)] flex items-center justify-center text-rose-600 dark:text-rose-400 cursor-pointer"
                    >
                      <Link2Off className="h-3 w-3" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Reglas y categoría del grupo (admins / propietario) */}
          {isGroupAdmin && onUpdateRoomSettings && (
            <div className="space-y-2 pt-1">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="text-[11px] font-semibold text-[var(--cmj-text-muted)]">
                  Categoría
                </span>
                <select
                  value={room.groupCategory || 'trabajo'}
                  onChange={(e) =>
                    onUpdateRoomSettings({ groupCategory: e.target.value as ChatGroupCategory })
                  }
                  aria-label="Categoría del grupo"
                  className="rounded-lg border border-[var(--cmj-border)] bg-[var(--cmj-surface)] px-2 py-1 text-[11px] font-semibold cursor-pointer"
                >
                  {CATEGORY_LABELS.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              <label className="flex items-center justify-between gap-2 text-[11px] cursor-pointer">
                <span className="text-[var(--cmj-text-muted)] font-medium">
                  Solo admins envían mensajes
                </span>
                <input
                  type="checkbox"
                  checked={Boolean(room.onlyAdminsSend)}
                  onChange={(e) => onUpdateRoomSettings({ onlyAdminsSend: e.target.checked })}
                  className="accent-emerald-700 h-3.5 w-3.5 cursor-pointer"
                />
              </label>

              <label className="flex items-center justify-between gap-2 text-[11px] cursor-pointer">
                <span className="text-[var(--cmj-text-muted)] font-medium">
                  Solo admins editan info del grupo
                </span>
                <input
                  type="checkbox"
                  checked={room.onlyAdminsEditInfo !== false}
                  onChange={(e) => onUpdateRoomSettings({ onlyAdminsEditInfo: e.target.checked })}
                  className="accent-emerald-700 h-3.5 w-3.5 cursor-pointer"
                />
              </label>

              <label className="flex items-center justify-between gap-2 text-[11px] cursor-pointer">
                <span className="text-[var(--cmj-text-muted)] font-medium">
                  Aprobar ingreso por código
                </span>
                <input
                  type="checkbox"
                  checked={Boolean(room.requireApproval)}
                  onChange={(e) => onUpdateRoomSettings({ requireApproval: e.target.checked })}
                  className="accent-emerald-700 h-3.5 w-3.5 cursor-pointer"
                />
              </label>
            </div>
          )}

          {/* Solicitudes pendientes de ingreso */}
          {isGroupAdmin && (loadingRequests || joinRequests.length > 0) && (
            <div className="rounded-xl border border-amber-300 dark:border-amber-800/70 bg-amber-50/70 dark:bg-amber-950/25 p-2 space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-bold text-amber-800 dark:text-amber-300">
                <span className="inline-flex items-center gap-1">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  Solicitudes de ingreso
                </span>
                <span className="font-mono-num">{joinRequests.length}</span>
              </div>
              {loadingRequests ? (
                <div className="py-2 flex justify-center">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-700" />
                </div>
              ) : (
                <div className="space-y-1 max-h-32 overflow-y-auto">
                  {joinRequests.map((req) => (
                    <div
                      key={req.id}
                      className="flex items-center justify-between gap-1.5 rounded-lg bg-[var(--cmj-surface)] px-2 py-1.5 text-[11px]"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="font-bold truncate">{req.fullName}</p>
                        <p className="text-[10px] text-[var(--cmj-text-muted)] truncate">
                          {req.roleLabel}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          disabled={processingReqId === req.id}
                          onClick={() => handleResolveJoinRequest(req.id, 'approve')}
                          title="Aprobar ingreso"
                          className="h-7 w-7 rounded-md bg-emerald-700 text-white hover:bg-emerald-800 flex items-center justify-center cursor-pointer disabled:opacity-50"
                        >
                          <UserCheck className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={processingReqId === req.id}
                          onClick={() => handleResolveJoinRequest(req.id, 'reject')}
                          title="Rechazar solicitud"
                          className="h-7 w-7 rounded-md bg-rose-600 text-white hover:bg-rose-700 flex items-center justify-center cursor-pointer disabled:opacity-50"
                        >
                          <UserX className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {canChangeDisappearing && onUpdateRoomSettings && room.type !== 'citizen' && (
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--cmj-text-muted)]">
            <Clock className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
            Temporales
          </span>
          <select
            value={room.disappearingSec || 0}
            onChange={(e) => onUpdateRoomSettings({ disappearingSec: Number(e.target.value) })}
            aria-label="Duración de mensajes temporales"
            className="rounded-lg border border-[var(--cmj-border)] bg-[var(--cmj-surface)] px-2 py-1 text-[11px] font-semibold cursor-pointer"
          >
            {DISAPPEARING_CHOICES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </div>
      )}

      {isOwner && onDeleteGroup && (
        <button
          type="button"
          onClick={() => {
            setDeleteConfirmText('');
            setDeleteModalOpen(true);
          }}
          className="w-full min-h-[34px] rounded-lg border border-rose-300 dark:border-rose-900 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/35 text-[11px] font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <Trash2 className="h-3.5 w-3.5" />
          Eliminar grupo permanentemente
        </button>
      )}

      <ResponsiveModal
        open={deleteModalOpen}
        onClose={() => !deletingGroup && setDeleteModalOpen(false)}
        title="Eliminar grupo del chat"
        subtitle="Esta acción cerrará el grupo y sus invitaciones para todos los integrantes."
        maxWidthClass="sm:max-w-md"
      >
        <div className="space-y-3 text-xs">
          <p className="text-[var(--cmj-text-muted)] leading-relaxed">
            Para confirmar, escribe exactamente el nombre del grupo:{' '}
            <strong className="text-[var(--cmj-text)]">{room.name}</strong>
          </p>
          <input
            type="text"
            value={deleteConfirmText}
            onChange={(e) => setDeleteConfirmText(e.target.value)}
            placeholder={room.name}
            className="w-full rounded-xl border border-[var(--cmj-border)] bg-[var(--cmj-surface-muted)] px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-rose-500"
          />
          <div className="flex justify-end gap-2 pt-1">
            <button
              type="button"
              disabled={deletingGroup}
              onClick={() => setDeleteModalOpen(false)}
              className="min-h-[36px] px-3.5 rounded-xl border border-[var(--cmj-border)] font-semibold cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="button"
              disabled={deletingGroup || deleteConfirmText.trim() !== room.name.trim()}
              onClick={async () => {
                if (!onDeleteGroup) return;
                setDeletingGroup(true);
                try {
                  await onDeleteGroup();
                  setDeleteModalOpen(false);
                } finally {
                  setDeletingGroup(false);
                }
              }}
              className="min-h-[36px] px-3.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold cursor-pointer disabled:opacity-50"
            >
              {deletingGroup ? 'Eliminando...' : 'Eliminar grupo'}
            </button>
          </div>
        </div>
      </ResponsiveModal>
    </div>
  );
}
