import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Download,
  Megaphone,
  MessageSquareShare,
  Plus,
  Send,
  Trash2,
} from 'lucide-react';
import { ApiRequestError, apiRequest } from '../../../lib/apiClient';
import { formatRelativeTime } from '../../../lib/formatters';
import { useUnsavedChangesGuard } from '../../../lib/unsavedChanges';
import type {
  AnnouncementAudienceType,
  AnnouncementPriority,
  ChatRoom,
  Commission,
  InternalAnnouncement,
  PortalAttachment,
} from '../../../types/cmj';
import { MediaUploader, type UploadedFileInfo } from '../../MediaUploader';
import { useToast } from '../../ToastProvider';
import { EmptyState } from '../../ui/AnimatedPrimitives';
import { ConfirmDialog, DataToolbar, ResponsiveModal } from '../../ui/DataTableUI';

const PRIORITY_META: Record<AnnouncementPriority, { label: string; cls: string }> = {
  normal: { label: 'Normal', cls: 'text-slate-600 dark:text-slate-400' },
  importante: { label: 'Importante', cls: 'text-amber-700 dark:text-amber-400' },
  urgente: { label: 'Urgente', cls: 'text-rose-600 dark:text-rose-400' },
};

export function InternalAnnouncementsTab({
  uid,
  commissions,
  announcements,
  canManage,
  canShareChat,
  onShareChat,
}: {
  uid: string;
  commissions: Commission[];
  announcements: InternalAnnouncement[];
  canManage: boolean;
  canShareChat: boolean;
  onShareChat: (ann: InternalAnnouncement) => void;
}) {
  const { showToast } = useToast();
  const [search, setSearch] = useState('');
  const [priorityFilter, setPriorityFilter] = useState<'all' | AnnouncementPriority>('all');
  const [onlyUnread, setOnlyUnread] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [priority, setPriority] = useState<AnnouncementPriority>('normal');
  const [audienceType, setAudienceType] = useState<AnnouncementAudienceType>('todos');
  const [audienceTargetId, setAudienceTargetId] = useState('');
  const [attachments, setAttachments] = useState<PortalAttachment[]>([]);
  const [rooms, setRooms] = useState<ChatRoom[]>([]);
  const [sendToChatRoomId, setSendToChatRoomId] = useState('');
  const [saving, setSaving] = useState(false);

  const [readingId, setReadingId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<InternalAnnouncement | null>(null);
  const [deleting, setDeleting] = useState(false);

  useUnsavedChangesGuard(
    'internal_announcement_modal',
    createOpen && (Boolean(title.trim()) || Boolean(body.trim())) && !saving
  );

  useEffect(() => {
    if (!createOpen) return;
    let cancelled = false;
    apiRequest<{ rooms: ChatRoom[] }>('/api/chat/rooms', { skipRefresh: true })
      .then((res) => {
        if (cancelled) return;
        const available = (res.rooms || []).filter(
          (r) =>
            !r.leftAt &&
            r.type !== 'citizen' &&
            !(r.type === 'group' && r.onlyAdminsSend && r.myRole === 'member')
        );
        setRooms(available);
      })
      .catch(() => {
        if (!cancelled) setRooms([]);
      });
    return () => {
      cancelled = true;
    };
  }, [createOpen]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return announcements
      .filter((a) => priorityFilter === 'all' || a.priority === priorityFilter)
      .filter((a) => !onlyUnread || !a.readByUids.includes(uid))
      .filter(
        (a) =>
          !q ||
          a.title.toLowerCase().includes(q) ||
          a.body.toLowerCase().includes(q) ||
          a.authorName.toLowerCase().includes(q)
      );
  }, [announcements, search, priorityFilter, onlyUnread, uid]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (title.trim().length < 3 || body.trim().length < 5) {
      showToast('Escribe título y contenido del comunicado', 'error');
      return;
    }
    if (audienceType === 'comision' && !audienceTargetId) {
      showToast('Selecciona la comisión destinataria', 'error');
      return;
    }
    setSaving(true);
    try {
      await apiRequest('/api/announcements', {
        method: 'POST',
        body: {
          title: title.trim(),
          body: body.trim(),
          priority,
          audienceType,
          audienceTargetId: audienceType === 'comision' ? audienceTargetId : '',
          attachments,
          sendToChatRoomId,
        },
      });
      setTitle('');
      setBody('');
      setPriority('normal');
      setAudienceType('todos');
      setAudienceTargetId('');
      setAttachments([]);
      setSendToChatRoomId('');
      setCreateOpen(false);
      showToast('Aviso interno publicado y notificado', 'success');
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'No se pudo publicar el aviso',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmRead = async (ann: InternalAnnouncement) => {
    setReadingId(ann.id);
    try {
      await apiRequest(`/api/announcements/${encodeURIComponent(ann.id)}/read`, {
        method: 'POST',
      });
      showToast('Lectura confirmada', 'success');
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'No se pudo confirmar la lectura',
        'error'
      );
    } finally {
      setReadingId(null);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/announcements/${encodeURIComponent(deleteTarget.id)}`, {
        method: 'DELETE',
      });
      setDeleteTarget(null);
      showToast('Aviso eliminado', 'info');
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'No fue posible eliminar el aviso',
        'error'
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <DataToolbar
          search={search}
          onSearchChange={setSearch}
          searchPlaceholder="Buscar avisos, comunicados o autores..."
        >
          <select
            aria-label="Filtrar prioridad"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as 'all' | AnnouncementPriority)}
            className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs"
          >
            <option value="all">Todas las prioridades</option>
            <option value="urgente">Urgentes</option>
            <option value="importante">Importantes</option>
            <option value="normal">Normales</option>
          </select>
          <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer px-2">
            <input
              type="checkbox"
              checked={onlyUnread}
              onChange={(e) => setOnlyUnread(e.target.checked)}
              className="accent-emerald-700"
            />
            Solo sin leer
          </label>
        </DataToolbar>

        {canManage && (
          <button
            type="button"
            onClick={() => setCreateOpen(true)}
            className="min-h-[38px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" /> Nuevo aviso interno
          </button>
        )}
      </div>

      {filtered.length === 0 ? (
        <div className="cmj-card p-6">
          <EmptyState
            icon={Megaphone}
            title="Sin avisos internos en esta vista"
            description="Los comunicados internos y circulares oficiales del CMJ aparecerán aquí con confirmación de lectura."
            actionLabel={canManage ? 'Publicar primer aviso' : undefined}
            onAction={canManage ? () => setCreateOpen(true) : undefined}
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {filtered.map((ann) => {
            const pMeta = PRIORITY_META[ann.priority] || PRIORITY_META.normal;
            const hasRead = ann.readByUids.includes(uid);
            const audienceLabel =
              ann.audienceType === 'mesa'
                ? 'Mesa Directiva'
                : ann.audienceType === 'comision' && ann.audienceTargetId
                  ? commissions.find((c) => c.id === ann.audienceTargetId)?.name || 'Comisión'
                  : 'Todo el CMJ';
            const canDelete = canManage || ann.authorUid === uid;

            return (
              <article
                key={ann.id}
                className="cmj-card p-5 flex flex-col gap-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className={`font-bold uppercase tracking-wide ${pMeta.cls}`}>
                    {pMeta.label} · {audienceLabel}
                  </span>
                  <span className="text-slate-500 font-mono-num">
                    {typeof ann.createdAt === 'string' ? formatRelativeTime(ann.createdAt) : ''}
                  </span>
                </div>

                <h3 className="text-sm font-bold text-slate-900 dark:text-white">{ann.title}</h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed whitespace-pre-wrap">
                  {ann.body}
                </p>

                {ann.attachments && ann.attachments.length > 0 && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    {ann.attachments.map((att) => (
                      <a
                        key={att.id}
                        href={att.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        <Download className="h-3 w-3" />
                        {att.name}
                      </a>
                    ))}
                  </div>
                )}

                <div className="mt-auto pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="text-[11px] text-slate-500 space-y-0.5">
                    <p>
                      Por <strong className="text-slate-700 dark:text-slate-300">{ann.authorName}</strong> ·{' '}
                      {ann.authorRoleLabel}
                    </p>
                    <p className="font-mono-num">
                      {ann.readByUids.length} confirmaron lectura
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {!hasRead ? (
                      <button
                        type="button"
                        disabled={readingId === ann.id}
                        onClick={() => handleConfirmRead(ann)}
                        className="min-h-[34px] inline-flex items-center gap-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer disabled:opacity-50"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" /> Confirmar lectura
                      </button>
                    ) : (
                      <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 px-2">
                        <CheckCircle2 className="h-3.5 w-3.5" /> Leído
                      </span>
                    )}

                    {canShareChat && (
                      <button
                        type="button"
                        onClick={() => onShareChat(ann)}
                        title="Compartir en Chat Interno"
                        className="min-h-[34px] inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2 py-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:border-emerald-500 cursor-pointer"
                      >
                        <MessageSquareShare className="h-3.5 w-3.5" /> Chat
                      </button>
                    )}

                    {canDelete && (
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(ann)}
                        aria-label={`Eliminar ${ann.title}`}
                        className="min-h-[34px] p-1.5 rounded-lg text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Modal nuevo aviso */}
      <ResponsiveModal
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Publicar aviso interno CMJ"
        subtitle="Genera notificación oficial y confirmación de lectura"
        maxWidthClass="sm:max-w-xl"
      >
        <form onSubmit={handleCreate} className="space-y-3.5">
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Asunto o título del comunicado *"
            className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm"
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <select
              value={priority}
              onChange={(e) => setPriority(e.target.value as AnnouncementPriority)}
              aria-label="Prioridad"
              className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
            >
              <option value="normal">Prioridad normal</option>
              <option value="importante">Importante</option>
              <option value="urgente">Urgente</option>
            </select>

            <select
              value={audienceType}
              onChange={(e) => setAudienceType(e.target.value as AnnouncementAudienceType)}
              aria-label="Audiencia"
              className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
            >
              <option value="todos">Todo el CMJ</option>
              <option value="comision">Comisión específica</option>
              <option value="mesa">Solo Mesa Directiva</option>
            </select>
          </div>

          {audienceType === 'comision' && (
            <select
              required
              value={audienceTargetId}
              onChange={(e) => setAudienceTargetId(e.target.value)}
              aria-label="Comisión destinataria"
              className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
            >
              <option value="">Selecciona la comisión...</option>
              {commissions.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          )}

          <textarea
            rows={4}
            required
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder="Redacta el comunicado interno o circular..."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-xs"
          />

          <MediaUploader
            storageFolder="announcements"
            multiple
            label="Adjuntar circulares o soportes (opcional)"
            onUploaded={(files: UploadedFileInfo[]) => {
              const mapped: PortalAttachment[] = files.map((f, idx) => ({
                id: `att_${Date.now()}_${idx}`,
                name: f.fileName,
                url: f.url,
                mimeType: f.mimeType,
                size: f.fileSize,
              }));
              setAttachments((prev) => [...prev, ...mapped].slice(0, 6));
            }}
          />

          {rooms.length > 0 && (
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Difundir también en sala de Chat Interno (opcional)
              </label>
              <select
                value={sendToChatRoomId}
                onChange={(e) => setSendToChatRoomId(e.target.value)}
                className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
              >
                <option value="">No enviar al chat</option>
                {rooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-4 py-2 text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
            >
              <Send className="h-3.5 w-3.5" />
              {saving ? 'Publicando...' : 'Publicar aviso'}
            </button>
          </div>
        </form>
      </ResponsiveModal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Eliminar aviso interno"
        description={
          deleteTarget ? `¿Confirmas eliminar "${deleteTarget.title}"?` : ''
        }
        confirmLabel="Sí, eliminar"
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
