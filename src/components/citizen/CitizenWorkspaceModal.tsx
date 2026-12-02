import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Bell,
  Inbox,
  LayoutGrid,
  LogOut,
  MessageSquarePlus,
  User,
  Vote,
  X,
} from 'lucide-react';
import {
  clearCitizenAuthTokenInMemory,
  citizenApiRequest,
} from '../../lib/citizenApiClient';
import type {
  ChatAttachment,
  ChatMessage,
  CitizenAccount,
  CitizenCase,
  CitizenNotification,
  CitizenPortalConfig,
  CitizenRecipientOption,
  PublicSection,
} from '../../types/cmj';
import { useToast } from '../ToastProvider';
import { CitizenCasesTab } from './CitizenCasesTab';
import { useCitizenAuthorizedMedia } from './citizenMediaHook';
import { CitizenNewCaseTab } from './CitizenNewCaseTab';
import { CitizenNotificationsTab } from './CitizenNotificationsTab';
import { CitizenOverviewTab } from './CitizenOverviewTab';
import { CitizenParticipationTab } from './CitizenParticipationTab';
import { CitizenProfileTab } from './CitizenProfileTab';

type WorkspaceTab = 'overview' | 'cases' | 'new' | 'participation' | 'notifications' | 'profile';

function mapInitialTab(tab: 'mensajes' | 'perfil' | 'nuevo'): WorkspaceTab {
  if (tab === 'perfil') return 'profile';
  if (tab === 'nuevo') return 'new';
  return 'cases';
}

function buildMessagesSignature(list: ChatMessage[]): string {
  return list
    .map(
      (m) =>
        `${m.id}:${m.editedAt || ''}:${m.deletedAt || ''}:${m.receiptSummary?.status || ''}:${m.receiptSummary?.seenCount || 0}`
    )
    .join('|');
}

export function CitizenWorkspaceModal({
  open,
  citizen,
  recipients,
  portalConfig,
  initialTab = 'mensajes',
  onClose,
  onCitizenUpdated,
  onLogout,
}: {
  open: boolean;
  citizen: CitizenAccount;
  recipients: CitizenRecipientOption[];
  portalConfig?: Partial<CitizenPortalConfig> | null;
  initialTab?: 'mensajes' | 'perfil' | 'nuevo';
  onClose: () => void;
  onCitizenUpdated: (c: CitizenAccount) => void;
  onLogout: () => void;
}) {
  const { showToast } = useToast();
  const [tab, setTab] = useState<WorkspaceTab>(() => mapInitialTab(initialTab));
  const avatarSrc = useCitizenAuthorizedMedia(citizen.photoUrl);

  const [cases, setCases] = useState<CitizenCase[]>([]);
  const [loadingCases, setLoadingCases] = useState(false);
  const [activeCaseId, setActiveCaseId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [legalNoticeChat, setLegalNoticeChat] = useState('');
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [pendingAttachments, setPendingAttachments] = useState<ChatAttachment[]>([]);
  const [uploadingAtt, setUploadingAtt] = useState(false);
  const [notifications, setNotifications] = useState<CitizenNotification[]>([]);

  const seenBufferRef = useRef<Set<string>>(new Set());
  const seenFlushTimerRef = useRef<number | null>(null);
  const msgEndRef = useRef<HTMLDivElement | null>(null);
  const messagesSigRef = useRef('');

  useEffect(() => {
    if (open) setTab(mapInitialTab(initialTab));
  }, [open, initialTab]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const loadCases = useCallback(async () => {
    setLoadingCases(true);
    try {
      const data = await citizenApiRequest<{ cases: CitizenCase[] }>('/api/citizen/cases');
      setCases(data.cases || []);
      setActiveCaseId((prev) => prev || data.cases?.[0]?.id || null);
    } catch {
      // keep existing
    } finally {
      setLoadingCases(false);
    }
  }, []);

  const loadNotifications = useCallback(async () => {
    try {
      const data = await citizenApiRequest<{ notifications: CitizenNotification[] }>(
        '/api/citizen/notifications'
      );
      setNotifications(data.notifications || []);
    } catch {
      // ignore transient notification errors
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    void loadCases();
    void loadNotifications();
  }, [open, loadCases, loadNotifications]);

  const loadCaseMessages = useCallback(async (caseId: string) => {
    try {
      const data = await citizenApiRequest<{
        messages: ChatMessage[];
        legalNoticeChat?: string;
      }>(`/api/citizen/cases/${encodeURIComponent(caseId)}/messages`);
      const next = data.messages || [];
      messagesSigRef.current = buildMessagesSignature(next);
      setMessages(next);
      if (data.legalNoticeChat) setLegalNoticeChat(data.legalNoticeChat);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (!open || !activeCaseId) return;
    void loadCaseMessages(activeCaseId);
    const interval = window.setInterval(async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const poll = await citizenApiRequest<{
          messages: ChatMessage[];
          status: CitizenCase['status'];
          assignedName: string;
        }>(`/api/citizen/cases/${encodeURIComponent(activeCaseId)}/poll`);
        const nextMsgs = poll.messages || [];
        const nextSig = buildMessagesSignature(nextMsgs);
        if (nextSig !== messagesSigRef.current) {
          messagesSigRef.current = nextSig;
          setMessages(nextMsgs);
        }
        setCases((prev) => {
          const target = prev.find((c) => c.id === activeCaseId);
          if (
            target &&
            target.status === poll.status &&
            target.assignedName === poll.assignedName &&
            (target.unreadForCitizen || 0) === 0
          ) {
            return prev;
          }
          return prev.map((c) =>
            c.id === activeCaseId
              ? { ...c, status: poll.status, assignedName: poll.assignedName, unreadForCitizen: 0 }
              : c
          );
        });
      } catch {
        // ignore transient poll errors
      }
    }, 3500);
    return () => window.clearInterval(interval);
  }, [open, activeCaseId, loadCaseMessages]);

  // IntersectionObserver con firma estabilizada para no re-observar en polls sin cambios
  const seenObserverSig = messages
    .filter((m) => !(m.senderType === 'citizen' || m.senderUid === citizen.uid))
    .map((m) => m.id)
    .join(',');

  useEffect(() => {
    if (!open || !activeCaseId || tab !== 'cases' || !seenObserverSig) return;

    const flushSeen = () => {
      const ids = Array.from(seenBufferRef.current);
      if (ids.length === 0) return;
      seenBufferRef.current.clear();
      void citizenApiRequest(`/api/citizen/cases/${encodeURIComponent(activeCaseId)}/seen`, {
        method: 'POST',
        body: { messageIds: ids },
      });
    };

    const observer = new IntersectionObserver(
      (entries) => {
        if (document.visibilityState !== 'visible') return;
        let added = false;
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const msgId = (entry.target as HTMLElement).dataset.citMsgId;
          const isIncoming = (entry.target as HTMLElement).dataset.citIncoming === '1';
          if (msgId && isIncoming) {
            seenBufferRef.current.add(msgId);
            added = true;
          }
        }
        if (added) {
          if (seenFlushTimerRef.current) window.clearTimeout(seenFlushTimerRef.current);
          seenFlushTimerRef.current = window.setTimeout(flushSeen, 350);
        }
      },
      { threshold: 0.4 }
    );

    const nodes = document.querySelectorAll('[data-cit-msg-id]');
    nodes.forEach((el) => observer.observe(el));

    return () => {
      observer.disconnect();
      if (seenFlushTimerRef.current) window.clearTimeout(seenFlushTimerRef.current);
    };
  }, [open, activeCaseId, tab, seenObserverSig]);

  if (!open) return null;

  const handleUploadAttachment = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !activeCaseId) return;
    if (file.size > 8 * 1024 * 1024) {
      showToast('El archivo no debe superar los 8 MB', 'error');
      return;
    }
    setUploadingAtt(true);
    try {
      const base64Data = await new Promise<string>((resolve, reject) => {
        const r = new FileReader();
        r.onload = () => resolve(String(r.result || ''));
        r.onerror = reject;
        r.readAsDataURL(file);
      });
      const uploaded = await citizenApiRequest<ChatAttachment>(
        `/api/citizen/cases/${encodeURIComponent(activeCaseId)}/media/upload`,
        {
          method: 'POST',
          body: {
            fileName: file.name,
            mimeType: file.type || 'application/octet-stream',
            base64Data,
          },
        }
      );
      setPendingAttachments((prev) => [...prev, uploaded]);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo adjuntar el archivo', 'error');
    } finally {
      setUploadingAtt(false);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCaseId || (!replyText.trim() && pendingAttachments.length === 0)) return;
    setSendingReply(true);
    try {
      const res = await citizenApiRequest<{ message: ChatMessage }>(
        `/api/citizen/cases/${encodeURIComponent(activeCaseId)}/messages`,
        {
          method: 'POST',
          body: {
            body: replyText.trim(),
            attachments: pendingAttachments,
          },
        }
      );
      setMessages((prev) => {
        const next = [...prev, res.message];
        messagesSigRef.current = buildMessagesSignature(next);
        return next;
      });
      setReplyText('');
      setPendingAttachments([]);
      window.setTimeout(() => msgEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error al enviar mensaje', 'error');
    } finally {
      setSendingReply(false);
    }
  };

  const handleMarkAllNotificationsRead = async () => {
    try {
      await citizenApiRequest('/api/citizen/notifications/read-all', { method: 'POST' });
      setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    } catch {
      showToast('No fue posible actualizar las notificaciones.', 'error');
    }
  };

  const handleOpenCaseByRelatedId = (relatedId?: string) => {
    if (!relatedId) return;
    const match = cases.find((c) => c.id === relatedId || c.roomId === relatedId);
    if (match) {
      setActiveCaseId(match.id);
      setTab('cases');
    }
  };

  const handleJumpToPublicSection = (sec: PublicSection) => {
    onClose();
    window.setTimeout(() => {
      document.getElementById(sec)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 80);
  };

  const handleLogoutClick = async () => {
    await citizenApiRequest('/api/citizen/logout', { method: 'POST' }).catch(() => undefined);
    clearCitizenAuthTokenInMemory();
    onLogout();
    onClose();
  };

  const unreadNotifs = notifications.filter((n) => !n.read).length;

  const navItems: Array<{
    id: WorkspaceTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    badge?: number;
  }> = [
    { id: 'overview', label: 'Resumen', icon: LayoutGrid },
    { id: 'cases', label: 'Mis Casos', icon: Inbox, badge: cases.length || undefined },
    { id: 'new', label: 'Nuevo', icon: MessageSquarePlus },
    { id: 'participation', label: 'Participación', icon: Vote },
    { id: 'notifications', label: 'Avisos', icon: Bell, badge: unreadNotifs || undefined },
    { id: 'profile', label: 'Mi Perfil', icon: User },
  ];

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Espacio privado del ciudadano"
      className="fixed inset-0 z-50 flex items-stretch sm:items-center justify-center bg-slate-950/75 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-5xl h-[100dvh] sm:h-[90dvh] flex flex-col rounded-none sm:rounded-3xl border-0 sm:border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden"
      >
        <div className="h-1 w-full cmj-tricolor-hairline shrink-0" />

        {/* Header */}
        <div className="px-4 sm:px-6 py-3 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            {avatarSrc ? (
              <img
                src={avatarSrc}
                alt={citizen.fullName}
                className="h-10 w-10 rounded-2xl object-cover border border-slate-200 dark:border-slate-700 shrink-0"
              />
            ) : (
              <div className="h-10 w-10 rounded-2xl bg-[var(--cmj-accent)] text-[var(--cmj-accent-contrast)] font-bold flex items-center justify-center text-sm shrink-0">
                {citizen.fullName.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <p className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                  {citizen.fullName}
                </p>
                <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--cmj-accent)] shrink-0">
                  Canal Ciudadano
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {citizen.occupation} · {citizen.neighborhoodOrSchool}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={handleLogoutClick}
              title="Cerrar sesión"
              className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-rose-950/40 cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">Salir</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar"
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Navegación de pestañas */}
        <div
          role="tablist"
          aria-label="Secciones del canal ciudadano"
          className="px-4 sm:px-6 py-2 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 flex items-center gap-1.5 overflow-x-auto shrink-0"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                role="tab"
                aria-selected={active}
                type="button"
                onClick={() => setTab(item.id)}
                className={`min-h-[36px] inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-[var(--cmj-accent)] text-[var(--cmj-accent-contrast)] shadow-xs'
                    : 'text-slate-600 dark:text-slate-300 hover:bg-slate-200/60 dark:hover:bg-slate-800'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{item.label}</span>
                {item.badge !== undefined && (
                  <span
                    className={`font-mono-num text-[10px] font-bold ${
                      active ? 'opacity-85' : 'text-[var(--cmj-accent)]'
                    }`}
                  >
                    ({item.badge})
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Contenido */}
        <div className="flex-1 min-h-0 overflow-hidden flex flex-col">
          {tab === 'overview' && (
            <CitizenOverviewTab
              citizen={citizen}
              cases={cases}
              notifications={notifications}
              onOpenCase={(id) => {
                setActiveCaseId(id);
                setTab('cases');
              }}
              onNewMessage={() => setTab('new')}
              onOpenNotifications={() => setTab('notifications')}
              onJumpToPublicSection={handleJumpToPublicSection}
            />
          )}

          {tab === 'cases' && (
            <CitizenCasesTab
              citizen={citizen}
              cases={cases}
              loadingCases={loadingCases}
              activeCaseId={activeCaseId}
              messages={messages}
              legalNoticeChat={legalNoticeChat}
              portalConfig={portalConfig}
              replyText={replyText}
              pendingAttachments={pendingAttachments}
              uploadingAtt={uploadingAtt}
              sendingReply={sendingReply}
              msgEndRef={msgEndRef}
              onSelectCase={(id) => setActiveCaseId(id)}
              onNewMessage={() => setTab('new')}
              onReplyTextChange={setReplyText}
              onUploadAttachment={handleUploadAttachment}
              onRemovePendingAttachment={(id) =>
                setPendingAttachments((p) => p.filter((x) => x.id !== id))
              }
              onSendReply={handleSendReply}
            />
          )}

          {tab === 'new' && (
            <CitizenNewCaseTab
              recipients={recipients}
              onCaseCreated={async (createdId) => {
                await loadCases();
                if (createdId) setActiveCaseId(createdId);
                setTab('cases');
              }}
            />
          )}

          {tab === 'participation' && (
            <CitizenParticipationTab onJumpToSection={handleJumpToPublicSection} />
          )}

          {tab === 'notifications' && (
            <CitizenNotificationsTab
              notifications={notifications}
              cases={cases}
              onMarkAllRead={handleMarkAllNotificationsRead}
              onOpenCaseByRoomOrId={handleOpenCaseByRelatedId}
            />
          )}

          {tab === 'profile' && (
            <CitizenProfileTab
              citizen={citizen}
              onCitizenUpdated={onCitizenUpdated}
              onAccountDeleted={() => {
                onLogout();
                onClose();
              }}
            />
          )}
        </div>
      </div>
    </div>
  );
}
