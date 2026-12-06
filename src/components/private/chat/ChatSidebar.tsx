import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  Bell,
  BellOff,
  Clock,
  Eraser,
  FolderKanban,
  Globe2,
  Inbox,
  Loader2,
  Mail,
  MessageSquarePlus,
  MoreVertical,
  Pin,
  PinOff,
  Search,
  Shield,
  Users,
  UsersRound,
  X,
} from 'lucide-react';
import { apiRequest } from '../../../lib/apiClient';
import { formatRelativeTime } from '../../../lib/formatters';
import type { ChatRoom, ChatSearchHit, CitizenCaseStatus } from '../../../types/cmj';
import { AvatarBadge } from '../../public/AvatarBadge';
import { useAuthorizedMediaUrl } from './chatMediaCache';

function GroupRoomAvatar({ room }: { room: ChatRoom }) {
  const { src } = useAuthorizedMediaUrl(room.type === 'group' ? room.photoUrl : undefined);
  if (room.type === 'group' && src) {
    return (
      <img
        src={src}
        alt={room.name}
        className="h-11 w-11 rounded-2xl object-cover shrink-0 border border-[var(--cmj-border)]"
      />
    );
  }
  return (
    <div
      className="h-11 w-11 rounded-2xl flex items-center justify-center shrink-0 text-white shadow-xs"
      style={{
        backgroundColor:
          room.type === 'general'
            ? '#047857'
            : room.type === 'board'
            ? '#003893'
            : room.type === 'citizen'
            ? '#0f766e'
            : room.type === 'group'
            ? '#0d9488'
            : room.accentColor || '#059669',
      }}
    >
      {room.type === 'general' ? (
        <Globe2 className="h-5 w-5" />
      ) : room.type === 'board' ? (
        <Shield className="h-5 w-5" />
      ) : room.type === 'citizen' ? (
        <Inbox className="h-5 w-5" />
      ) : room.type === 'group' ? (
        <UsersRound className="h-5 w-5" />
      ) : (
        <FolderKanban className="h-5 w-5" />
      )}
    </div>
  );
}

type RoomFilterTab = 'todos' | 'no_leidos' | 'grupos' | 'privados' | 'ciudadanos' | 'archivados';

const CASE_STATUS_LABEL: Record<CitizenCaseStatus, { label: string; cls: string }> = {
  recibido: {
    label: 'Recibido',
    cls: 'bg-sky-100 text-sky-800 dark:bg-sky-950/70 dark:text-sky-300',
  },
  en_tramite: {
    label: 'En trámite',
    cls: 'bg-amber-100 text-amber-800 dark:bg-amber-950/70 dark:text-amber-300',
  },
  respondido: {
    label: 'Respondido',
    cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300',
  },
  cerrado: {
    label: 'Cerrado',
    cls: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
  },
};

export function ChatSidebar({
  rooms,
  selectedRoomId,
  draftsByRoom = {},
  onSelectRoom,
  onJumpToRoomMessage,
  onOpenNewChat,
  onOpenNewGroup,
  onTogglePinRoom,
  onToggleArchiveRoom,
  onToggleMuteRoom,
  onMarkRoomUnread,
  onClearRoomChat,
  isLeadership = false,
  onOpenCitizenAdmin,
}: {
  rooms: ChatRoom[];
  selectedRoomId: string | null;
  draftsByRoom?: Record<string, string>;
  onSelectRoom: (roomId: string) => void;
  onJumpToRoomMessage?: (roomId: string, messageId: string) => void;
  onOpenNewChat: () => void;
  onOpenNewGroup?: () => void;
  onTogglePinRoom?: (room: ChatRoom) => void;
  onToggleArchiveRoom?: (room: ChatRoom) => void;
  onToggleMuteRoom?: (room: ChatRoom) => void;
  onMarkRoomUnread?: (room: ChatRoom) => void;
  onClearRoomChat?: (room: ChatRoom) => void;
  isLeadership?: boolean;
  onOpenCitizenAdmin?: () => void;
}) {
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<RoomFilterTab>('todos');
  const [citizenStatusFilter, setCitizenStatusFilter] = useState<'todos' | CitizenCaseStatus>('todos');
  const [citizenCategoryFilter, setCitizenCategoryFilter] = useState<string>('todas');
  const [menuRoomId, setMenuRoomId] = useState<string | null>(null);

  // Búsqueda global entre mensajes de todas las salas
  const [globalHits, setGlobalHits] = useState<ChatSearchHit[]>([]);
  const [searchingGlobal, setSearchingGlobal] = useState(false);

  const menuContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!menuRoomId) return;
    const onDown = (e: MouseEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setMenuRoomId(null);
      }
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [menuRoomId]);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setGlobalHits([]);
      setSearchingGlobal(false);
      return;
    }
    const timer = window.setTimeout(() => {
      setSearchingGlobal(true);
      apiRequest<{ hits: ChatSearchHit[] }>(
        `/api/chat/search?q=${encodeURIComponent(q)}`,
        { skipRefresh: true }
      )
        .then((res) => setGlobalHits(res.hits || []))
        .catch(() => setGlobalHits([]))
        .finally(() => setSearchingGlobal(false));
    }, 300);
    return () => window.clearTimeout(timer);
  }, [query]);

  const unreadRoomsCount = useMemo(
    () =>
      rooms.filter(
        (r) => !r.archivedAt && ((r.unreadCount || 0) > 0 || Boolean(r.markedUnread))
      ).length,
    [rooms]
  );

  const archivedCount = useMemo(
    () => rooms.filter((r) => Boolean(r.archivedAt)).length,
    [rooms]
  );

  const citizenUnread = useMemo(
    () =>
      rooms
        .filter((r) => r.type === 'citizen' && !r.muted && !r.archivedAt)
        .reduce((sum, r) => sum + (r.unreadCount || 0), 0),
    [rooms]
  );

  const citizenCategories = useMemo(() => {
    const set = new Set<string>();
    rooms.forEach((r) => {
      if (r.type === 'citizen' && r.citizenCase?.category) {
        set.add(r.citizenCase.category);
      }
    });
    return Array.from(set);
  }, [rooms]);

  const filteredRooms = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rooms.filter((r) => {
      const isArchived = Boolean(r.archivedAt);
      if (tab === 'archivados') {
        if (!isArchived) return false;
      } else {
        if (isArchived && !q) return false;
      }

      if (tab === 'no_leidos') {
        if (!((r.unreadCount || 0) > 0 || Boolean(r.markedUnread))) return false;
      }
      if (tab === 'grupos' && (r.type === 'direct' || r.type === 'citizen')) return false;
      if (tab === 'privados' && r.type !== 'direct') return false;
      if (tab === 'ciudadanos') {
        if (r.type !== 'citizen') return false;
        if (citizenStatusFilter !== 'todos' && r.citizenCase?.status !== citizenStatusFilter) {
          return false;
        }
        if (
          citizenCategoryFilter !== 'todas' &&
          (r.citizenCase?.category || '') !== citizenCategoryFilter
        ) {
          return false;
        }
      }
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        (r.lastMessagePreview || '').toLowerCase().includes(q) ||
        (r.citizenCase?.radicado || '').toLowerCase().includes(q) ||
        (r.citizenCase?.citizenName || '').toLowerCase().includes(q) ||
        (r.citizenCase?.subject || '').toLowerCase().includes(q)
      );
    });
  }, [rooms, query, tab, citizenStatusFilter, citizenCategoryFilter]);

  return (
    <aside className="flex flex-col h-full bg-[var(--cmj-surface)] border-r border-[var(--cmj-border)]">
      {/* Header Sidebar */}
      <div className="p-3.5 sm:p-4 border-b border-[var(--cmj-border)] space-y-3 shrink-0 bg-[var(--cmj-surface)]/95 backdrop-blur-sm">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h2 className="text-sm font-extrabold tracking-tight text-[var(--cmj-text)] truncate">
              Chat CMJ
            </h2>
            <p className="text-[11px] text-[var(--cmj-text-muted)] font-mono-num truncate">
              {rooms.filter((r) => !r.archivedAt).length} conversaciones activas
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {isLeadership && onOpenCitizenAdmin && (
              <button
                type="button"
                onClick={onOpenCitizenAdmin}
                title="Cuentas ciudadanas y avisos legales"
                className="min-h-[38px] px-2.5 rounded-xl border border-teal-300/80 dark:border-teal-800/80 bg-teal-50/80 dark:bg-teal-950/40 text-teal-800 dark:text-teal-300 hover:bg-teal-100 dark:hover:bg-teal-950/60 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap transition-colors"
              >
                <Users className="h-3.5 w-3.5" />
                <span className="hidden xl:inline">Ciudadanía</span>
              </button>
            )}
            {onOpenNewGroup && (
              <button
                type="button"
                onClick={onOpenNewGroup}
                title="Crear grupo o unirse con código"
                aria-label="Crear grupo o unirse con código"
                className="min-h-[38px] px-2.5 rounded-xl border border-[var(--cmj-border)] bg-[var(--cmj-surface-muted)] hover:bg-slate-200/80 dark:hover:bg-slate-800 text-[var(--cmj-text)] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap transition-colors"
              >
                <UsersRound className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                <span className="hidden sm:inline">Grupo</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenNewChat}
              className="min-h-[38px] px-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap transition-colors"
            >
              <MessageSquarePlus className="h-3.5 w-3.5" />
              Chat
            </button>
          </div>
        </div>

        {/* Buscador global */}
        <div className="relative">
          <Search className="h-4 w-4 text-[var(--cmj-text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              tab === 'ciudadanos'
                ? 'Buscar radicado, ciudadano o mensaje...'
                : 'Buscar salas, consejeros o mensajes...'
            }
            aria-label="Buscar conversación o mensajes"
            className="w-full min-h-[42px] rounded-xl border border-[var(--cmj-border)] bg-[var(--cmj-surface-muted)] pl-9 pr-9 py-2 text-xs text-[var(--cmj-text)] placeholder:text-[var(--cmj-text-muted)] focus:outline-none focus:ring-2 focus:ring-emerald-600/40 focus:border-emerald-600 transition-colors"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              aria-label="Limpiar búsqueda"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 h-8 w-8 rounded-lg flex items-center justify-center text-[var(--cmj-text-muted)] hover:text-[var(--cmj-text)] hover:bg-[var(--cmj-surface)] cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {/* Filtros por pestaña con scroll horizontal suave */}
        <div className="flex items-center gap-1 overflow-x-auto pb-0.5 no-scrollbar">
          {(
            [
              { id: 'todos', label: 'Todos', badge: 0 },
              { id: 'no_leidos', label: 'No leídos', badge: unreadRoomsCount },
              { id: 'grupos', label: 'Grupos', badge: 0 },
              { id: 'privados', label: 'Privados', badge: 0 },
              { id: 'ciudadanos', label: 'Ciudadanos', badge: citizenUnread },
              { id: 'archivados', label: 'Archivados', badge: archivedCount },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`shrink-0 min-h-[32px] py-1 px-2.5 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap inline-flex items-center gap-1.5 ${
                tab === t.id
                  ? 'bg-emerald-700 text-white'
                  : 'bg-[var(--cmj-surface-muted)] text-[var(--cmj-text-muted)] hover:text-[var(--cmj-text)] hover:bg-slate-200/70 dark:hover:bg-slate-800'
              }`}
            >
              <span>{t.label}</span>
              {t.badge > 0 && (
                <span
                  className={`min-w-[17px] h-[17px] rounded-full px-1 text-[9px] font-bold font-mono-num flex items-center justify-center ${
                    tab === t.id
                      ? 'bg-white text-emerald-800'
                      : t.id === 'ciudadanos'
                      ? 'bg-teal-600 text-white'
                      : 'bg-emerald-700 text-white'
                  }`}
                >
                  {t.badge > 99 ? '99+' : t.badge}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* Filtros de casos ciudadanos */}
        {tab === 'ciudadanos' && (
          <div className="grid grid-cols-2 gap-2">
            <select
              value={citizenStatusFilter}
              onChange={(e) =>
                setCitizenStatusFilter(e.target.value as 'todos' | CitizenCaseStatus)
              }
              aria-label="Filtrar por estado"
              className="min-h-[38px] rounded-xl border border-[var(--cmj-border)] bg-[var(--cmj-surface-muted)] px-2.5 py-1.5 text-xs text-[var(--cmj-text)]"
            >
              <option value="todos">Estado: Todos</option>
              <option value="recibido">Recibido</option>
              <option value="en_tramite">En trámite</option>
              <option value="respondido">Respondido</option>
              <option value="cerrado">Cerrado</option>
            </select>
            <select
              value={citizenCategoryFilter}
              onChange={(e) => setCitizenCategoryFilter(e.target.value)}
              aria-label="Filtrar por categoría"
              className="min-h-[38px] rounded-xl border border-[var(--cmj-border)] bg-[var(--cmj-surface-muted)] px-2.5 py-1.5 text-xs text-[var(--cmj-text)]"
            >
              <option value="todas">Categoría: Todas</option>
              {citizenCategories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>

      {/* Lista de salas + resultados globales */}
      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        {filteredRooms.length === 0 && globalHits.length === 0 && !searchingGlobal ? (
          <div className="px-4 py-8 text-center space-y-2">
            <p className="text-xs font-semibold text-[var(--cmj-text-muted)]">
              {tab === 'archivados'
                ? 'No tienes conversaciones archivadas.'
                : tab === 'no_leidos'
                ? 'No tienes conversaciones pendientes por leer.'
                : tab === 'ciudadanos'
                ? 'No hay mensajes ciudadanos con ese filtro.'
                : 'No hay conversaciones en esta vista.'}
            </p>
            {tab === 'privados' && (
              <button
                type="button"
                onClick={onOpenNewChat}
                className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
              >
                Iniciar un chat 1 a 1
              </button>
            )}
          </div>
        ) : (
          filteredRooms.map((room) => {
            const active = room.id === selectedRoomId;
            const cCase = room.citizenCase;
            const statusMeta = cCase ? CASE_STATUS_LABEL[cCase.status] : null;
            const draftText = (draftsByRoom[room.id] || '').trim();
            const isMenuOpen = menuRoomId === room.id;
            const hasUnread = room.unreadCount > 0 || Boolean(room.markedUnread);

            return (
              <div key={room.id} className="relative group/row">
                <button
                  type="button"
                  onClick={() => onSelectRoom(room.id)}
                  className={`w-full flex items-center gap-3 rounded-xl px-3 py-2.5 pr-10 text-left transition-colors cursor-pointer min-h-[64px] border ${
                    active
                      ? 'bg-emerald-50/90 dark:bg-emerald-950/45 border-emerald-200/80 dark:border-emerald-800/60'
                      : 'hover:bg-[var(--cmj-surface-muted)]/85 border-transparent'
                  }`}
                >
                  {/* Avatar o Ícono de Sala */}
                  {room.type === 'direct' && room.otherMember ? (
                    <AvatarBadge
                      name={room.otherMember.fullName}
                      photoUrl={room.otherMember.photoUrl}
                      thumbUrl={room.otherMember.thumbUrl}
                      accentColor={room.otherMember.accentColor}
                      statusIndicator={room.otherMember.online ? 'active' : 'inactive'}
                      size="md"
                    />
                  ) : (
                    <GroupRoomAvatar room={room} />
                  )}

                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-bold text-[var(--cmj-text)] truncate inline-flex items-center gap-1">
                        {room.pinnedAt && (
                          <Pin className="h-3 w-3 text-amber-500 shrink-0" aria-label="Fijado" />
                        )}
                        <span className="truncate">
                          {room.type === 'citizen' && cCase ? cCase.citizenName : room.name}
                        </span>
                      </span>
                      <span
                        className={`text-[10px] font-mono-num shrink-0 ${
                          room.unreadCount > 0 && !room.muted
                            ? 'font-bold text-emerald-700 dark:text-emerald-400'
                            : 'text-[var(--cmj-text-muted)]'
                        }`}
                      >
                        {formatRelativeTime(room.lastMessageAt)}
                      </span>
                    </div>

                    {room.type === 'citizen' && cCase && (
                      <div className="flex flex-wrap items-center gap-1.5 mt-0.5 text-[10px] leading-tight">
                        <span className="font-semibold text-teal-700 dark:text-teal-400">
                          Ciudadano
                        </span>
                        <span aria-hidden="true" className="text-[var(--cmj-text-muted)]">·</span>
                        <span className="font-mono-num font-semibold text-[var(--cmj-text-muted)]">
                          {cCase.radicado}
                        </span>
                        {statusMeta && (
                          <>
                            <span aria-hidden="true" className="text-[var(--cmj-text-muted)]">·</span>
                            <span className="font-semibold text-[var(--cmj-text)]">
                              {statusMeta.label}
                            </span>
                          </>
                        )}
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2 mt-0.5">
                      <p
                        className={`text-xs truncate ${
                          hasUnread
                            ? 'font-semibold text-[var(--cmj-text)]'
                            : 'text-[var(--cmj-text-muted)]'
                        }`}
                      >
                        {draftText ? (
                          <span>
                            <span className="font-bold text-rose-600 dark:text-rose-400">
                              Borrador:{' '}
                            </span>
                            {draftText}
                          </span>
                        ) : room.type === 'citizen' && cCase && !room.lastMessagePreview ? (
                          cCase.subject
                        ) : room.lastMessagePreview ? (
                          room.type !== 'direct' && room.lastMessageSenderName ? (
                            `${room.lastMessageSenderName.split(' ')[0]}: ${room.lastMessagePreview}`
                          ) : (
                            room.lastMessagePreview
                          )
                        ) : room.type === 'direct' ? (
                          room.otherMember?.roleLabel || 'Mensaje directo'
                        ) : (
                          `${room.memberCount} integrantes`
                        )}
                      </p>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {Boolean(room.disappearingSec && room.disappearingSec > 0) && (
                          <Clock
                            className="h-3 w-3 text-emerald-600 dark:text-emerald-400"
                            aria-label="Mensajes temporales"
                          />
                        )}
                        {room.muted && (
                          <BellOff
                            className="h-3 w-3 text-[var(--cmj-text-muted)]"
                            aria-label="Silenciada"
                          />
                        )}
                        {room.unreadCount > 0 ? (
                          <span
                            className={`min-w-[19px] h-[19px] rounded-full px-1.5 text-[10px] font-bold font-mono-num flex items-center justify-center ${
                              room.muted
                                ? 'bg-slate-400 text-white'
                                : room.type === 'citizen'
                                ? 'bg-teal-700 text-white'
                                : 'bg-emerald-700 text-white'
                            }`}
                          >
                            {room.unreadCount > 99 ? '99+' : room.unreadCount}
                          </span>
                        ) : room.markedUnread ? (
                          <span
                            className="h-2.5 w-2.5 rounded-full bg-emerald-600"
                            aria-label="Marcado como no leído"
                          />
                        ) : null}
                      </div>
                    </div>
                  </div>
                </button>

                {/* Botón de acciones rápidas por sala */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setMenuRoomId((prev) => (prev === room.id ? null : room.id));
                  }}
                  aria-label={`Opciones de ${room.name}`}
                  className={`absolute right-1.5 top-1/2 -translate-y-1/2 h-9 w-9 rounded-lg flex items-center justify-center cursor-pointer transition-opacity ${
                    isMenuOpen
                      ? 'opacity-100 bg-emerald-700 text-white'
                      : 'opacity-80 sm:opacity-0 sm:group-hover/row:opacity-100 focus-visible:opacity-100 hover:bg-slate-200/80 dark:hover:bg-slate-700 text-[var(--cmj-text-muted)]'
                  }`}
                >
                  <MoreVertical className="h-4 w-4" />
                </button>

                {isMenuOpen && (
                  <div
                    ref={menuContainerRef}
                    className="absolute right-2 top-12 z-40 w-48 rounded-xl border border-[var(--cmj-border)] bg-[var(--cmj-surface)] shadow-xl p-1 space-y-0.5 text-xs"
                  >
                    {onTogglePinRoom && (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuRoomId(null);
                          onTogglePinRoom(room);
                        }}
                        className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 hover:bg-[var(--cmj-surface-muted)] cursor-pointer text-left font-medium"
                      >
                        {room.pinnedAt ? (
                          <PinOff className="h-3.5 w-3.5 text-amber-600" />
                        ) : (
                          <Pin className="h-3.5 w-3.5 text-amber-600" />
                        )}
                        {room.pinnedAt ? 'Desfijar chat' : 'Fijar arriba'}
                      </button>
                    )}
                    {onToggleArchiveRoom && (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuRoomId(null);
                          onToggleArchiveRoom(room);
                        }}
                        className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 hover:bg-[var(--cmj-surface-muted)] cursor-pointer text-left font-medium"
                      >
                        {room.archivedAt ? (
                          <ArchiveRestore className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Archive className="h-3.5 w-3.5 text-[var(--cmj-text-muted)]" />
                        )}
                        {room.archivedAt ? 'Desarchivar' : 'Archivar chat'}
                      </button>
                    )}
                    {onMarkRoomUnread && (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuRoomId(null);
                          onMarkRoomUnread(room);
                        }}
                        className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 hover:bg-[var(--cmj-surface-muted)] cursor-pointer text-left font-medium"
                      >
                        <Mail className="h-3.5 w-3.5 text-sky-600" />
                        {room.markedUnread ? 'Quitar no leído' : 'Marcar no leído'}
                      </button>
                    )}
                    {onToggleMuteRoom && (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuRoomId(null);
                          onToggleMuteRoom(room);
                        }}
                        className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 hover:bg-[var(--cmj-surface-muted)] cursor-pointer text-left font-medium"
                      >
                        {room.muted ? (
                          <Bell className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <BellOff className="h-3.5 w-3.5 text-amber-600" />
                        )}
                        {room.muted ? 'Activar notificaciones' : 'Silenciar sala'}
                      </button>
                    )}
                    {onClearRoomChat && (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuRoomId(null);
                          onClearRoomChat(room);
                        }}
                        className="w-full flex items-center gap-2 rounded-lg px-2.5 py-2 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-rose-600 cursor-pointer text-left font-medium"
                      >
                        <Eraser className="h-3.5 w-3.5" />
                        Vaciar mensajes
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}

        {/* Resultados de búsqueda global entre mensajes */}
        {query.trim().length >= 2 && (
          <div className="pt-2 mt-2 border-t border-[var(--cmj-border)] space-y-1">
            <p className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-[var(--cmj-text-muted)] flex items-center justify-between">
              <span>Mensajes encontrados</span>
              {searchingGlobal && <Loader2 className="h-3 w-3 animate-spin text-emerald-600" />}
            </p>
            {!searchingGlobal && globalHits.length === 0 ? (
              <p className="px-2 py-2 text-[11px] text-[var(--cmj-text-muted)]">
                Sin coincidencias en mensajes de tus salas.
              </p>
            ) : (
              globalHits.map((hit) => (
                <button
                  key={hit.message.id}
                  type="button"
                  onClick={() => {
                    if (onJumpToRoomMessage) {
                      onJumpToRoomMessage(hit.roomId, hit.message.id);
                    } else {
                      onSelectRoom(hit.roomId);
                    }
                  }}
                  className="w-full rounded-xl px-2.5 py-2 text-left hover:bg-[var(--cmj-surface-muted)] cursor-pointer space-y-0.5 border border-transparent hover:border-[var(--cmj-border)]"
                >
                  <div className="flex items-center justify-between gap-2 text-[10px]">
                    <span className="font-bold text-emerald-700 dark:text-emerald-400 truncate">
                      {hit.roomName}
                    </span>
                    <span className="font-mono-num text-[var(--cmj-text-muted)] shrink-0">
                      {formatRelativeTime(hit.message.createdAt)}
                    </span>
                  </div>
                  <p className="text-[11px] font-semibold text-[var(--cmj-text)] truncate">
                    {hit.message.senderName}
                  </p>
                  <p className="text-[11px] text-[var(--cmj-text-muted)] line-clamp-2">
                    {hit.message.body}
                  </p>
                </button>
              ))
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
