import React, { useMemo, useState } from 'react';
import {
  BellOff,
  FolderKanban,
  Globe2,
  Inbox,
  MessageSquarePlus,
  Search,
  Shield,
  Users,
} from 'lucide-react';
import type { ChatRoom, CitizenCaseStatus } from '../../../types/cmj';
import { AvatarBadge } from '../../public/AvatarBadge';

type RoomFilterTab = 'todos' | 'grupos' | 'privados' | 'ciudadanos';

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

function formatRelativeTime(iso: string): string {
  if (!iso) return '';
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return '';
  const date = new Date(ms);
  const now = new Date();
  if (date.toDateString() === now.toDateString()) {
    return new Intl.DateTimeFormat('es-CO', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(date);
  }
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return 'Ayer';
  return new Intl.DateTimeFormat('es-CO', { day: '2-digit', month: 'short' }).format(date);
}

export function ChatSidebar({
  rooms,
  selectedRoomId,
  onSelectRoom,
  onOpenNewChat,
  isLeadership = false,
  onOpenCitizenAdmin,
}: {
  rooms: ChatRoom[];
  selectedRoomId: string | null;
  onSelectRoom: (roomId: string) => void;
  onOpenNewChat: () => void;
  isLeadership?: boolean;
  onOpenCitizenAdmin?: () => void;
}) {
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<RoomFilterTab>('todos');
  const [citizenStatusFilter, setCitizenStatusFilter] = useState<'todos' | CitizenCaseStatus>('todos');
  const [citizenCategoryFilter, setCitizenCategoryFilter] = useState<string>('todas');

  const citizenUnread = useMemo(
    () =>
      rooms
        .filter((r) => r.type === 'citizen' && !r.muted)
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
      <div className="p-3.5 border-b border-[var(--cmj-border)] space-y-2.5 shrink-0">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-extrabold text-[var(--cmj-text)] truncate">
            Conversaciones CMJ
          </h2>
          <div className="flex items-center gap-1.5 shrink-0">
            {isLeadership && onOpenCitizenAdmin && (
              <button
                type="button"
                onClick={onOpenCitizenAdmin}
                title="Aprobar y moderar cuentas ciudadanas"
                className="min-h-[36px] px-2.5 rounded-xl border border-teal-300 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/40 text-teal-800 dark:text-teal-300 hover:bg-teal-100 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
              >
                <Users className="h-3.5 w-3.5" />
                <span className="hidden xl:inline">Ciudadanía</span>
              </button>
            )}
            <button
              type="button"
              onClick={onOpenNewChat}
              className="min-h-[36px] px-3 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer shrink-0 whitespace-nowrap"
            >
              <MessageSquarePlus className="h-3.5 w-3.5" />
              Nuevo chat
            </button>
          </div>
        </div>

        {/* Buscador */}
        <div className="relative">
          <Search className="h-3.5 w-3.5 text-[var(--cmj-text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              tab === 'ciudadanos'
                ? 'Buscar radicado, ciudadano o asunto...'
                : 'Buscar sala, radicado o consejero...'
            }
            aria-label="Buscar conversación"
            className="w-full rounded-xl border border-[var(--cmj-border)] bg-[var(--cmj-surface-muted)] pl-8 pr-3 py-2 text-xs text-[var(--cmj-text)] placeholder:text-[var(--cmj-text-muted)] focus:outline-none focus:ring-2 focus:ring-emerald-600"
          />
        </div>

        {/* Segmented Control (4 pestañas) */}
        <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-[var(--cmj-surface-muted)]">
          {(
            [
              { id: 'todos', label: 'Todos' },
              { id: 'grupos', label: 'Grupos' },
              { id: 'privados', label: 'Privados' },
              { id: 'ciudadanos', label: 'Ciudadanos', badge: citizenUnread },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`py-1.5 px-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer whitespace-nowrap inline-flex items-center justify-center gap-1 ${
                tab === t.id
                  ? 'bg-[var(--cmj-surface)] text-[var(--cmj-text)] shadow-sm'
                  : 'text-[var(--cmj-text-muted)] hover:text-[var(--cmj-text)]'
              }`}
            >
              <span className="truncate">{t.label}</span>
              {'badge' in t && t.badge > 0 && (
                <span className="min-w-[16px] h-[16px] rounded-full bg-teal-600 text-white px-1 text-[9px] font-bold font-mono-num flex items-center justify-center">
                  {t.badge > 99 ? '99+' : t.badge}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* Filtros de casos ciudadanos */}
        {tab === 'ciudadanos' && (
          <div className="grid grid-cols-2 gap-1.5">
            <select
              value={citizenStatusFilter}
              onChange={(e) =>
                setCitizenStatusFilter(e.target.value as 'todos' | CitizenCaseStatus)
              }
              aria-label="Filtrar por estado"
              className="rounded-lg border border-[var(--cmj-border)] bg-[var(--cmj-surface-muted)] px-2 py-1.5 text-[11px] text-[var(--cmj-text)]"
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
              className="rounded-lg border border-[var(--cmj-border)] bg-[var(--cmj-surface-muted)] px-2 py-1.5 text-[11px] text-[var(--cmj-text)]"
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

      {/* Lista de salas */}
      <div className="flex-1 overflow-y-auto p-2 space-y-1">
        {filteredRooms.length === 0 ? (
          <div className="px-4 py-8 text-center space-y-2">
            <p className="text-xs font-semibold text-[var(--cmj-text-muted)]">
              {tab === 'ciudadanos'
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
            return (
              <button
                key={room.id}
                type="button"
                onClick={() => onSelectRoom(room.id)}
                className={`w-full flex items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors cursor-pointer min-h-[58px] ${
                  active
                    ? 'bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/70'
                    : 'hover:bg-[var(--cmj-surface-muted)] border border-transparent'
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
                    size="sm"
                  />
                ) : (
                  <div
                    className="h-9 w-9 rounded-2xl flex items-center justify-center shrink-0 text-white shadow-sm"
                    style={{
                      backgroundColor:
                        room.type === 'general'
                          ? '#047857'
                          : room.type === 'board'
                          ? '#003893'
                          : room.type === 'citizen'
                          ? '#0f766e'
                          : room.accentColor || '#059669',
                    }}
                  >
                    {room.type === 'general' ? (
                      <Globe2 className="h-4 w-4" />
                    ) : room.type === 'board' ? (
                      <Shield className="h-4 w-4" />
                    ) : room.type === 'citizen' ? (
                      <Inbox className="h-4 w-4" />
                    ) : (
                      <FolderKanban className="h-4 w-4" />
                    )}
                  </div>
                )}

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="text-xs font-bold text-[var(--cmj-text)] truncate">
                      {room.type === 'citizen' && cCase
                        ? cCase.citizenName
                        : room.name}
                    </span>
                    <span className="text-[10px] text-[var(--cmj-text-muted)] font-mono-num shrink-0">
                      {formatRelativeTime(room.lastMessageAt)}
                    </span>
                  </div>

                  {room.type === 'citizen' && cCase && (
                    <div className="flex flex-wrap items-center gap-1 mt-0.5">
                      <span className="rounded px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide bg-teal-100 text-teal-800 dark:bg-teal-950/70 dark:text-teal-300">
                        Ciudadano
                      </span>
                      <span className="font-mono-num text-[10px] font-semibold text-[var(--cmj-text-muted)]">
                        {cCase.radicado}
                      </span>
                      {statusMeta && (
                        <span className={`rounded px-1.5 py-0.5 text-[9px] font-bold ${statusMeta.cls}`}>
                          {statusMeta.label}
                        </span>
                      )}
                    </div>
                  )}

                  <div className="flex items-center justify-between gap-1.5 mt-0.5">
                    <p className="text-[11px] text-[var(--cmj-text-muted)] truncate">
                      {room.type === 'citizen' && cCase && !room.lastMessagePreview
                        ? cCase.subject
                        : room.lastMessagePreview
                        ? room.type !== 'direct' && room.lastMessageSenderName
                          ? `${room.lastMessageSenderName.split(' ')[0]}: ${room.lastMessagePreview}`
                          : room.lastMessagePreview
                        : room.type === 'direct'
                        ? room.otherMember?.roleLabel || 'Mensaje directo'
                        : `${room.memberCount} integrantes`}
                    </p>
                    <div className="flex items-center gap-1 shrink-0">
                      {room.muted && (
                        <BellOff
                          className="h-3 w-3 text-[var(--cmj-text-muted)]"
                          aria-label="Silenciada"
                        />
                      )}
                      {room.unreadCount > 0 && (
                        <span
                          className={`min-w-[18px] h-[18px] rounded-full px-1 text-[10px] font-bold font-mono-num flex items-center justify-center ${
                            room.muted
                              ? 'bg-slate-400 text-white'
                              : room.type === 'citizen'
                              ? 'bg-teal-700 text-white'
                              : 'bg-emerald-700 text-white'
                          }`}
                        >
                          {room.unreadCount > 99 ? '99+' : room.unreadCount}
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </button>
            );
          })
        )}
      </div>
    </aside>
  );
}
