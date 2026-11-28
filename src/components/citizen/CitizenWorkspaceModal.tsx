import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  CheckCheck,
  FileText,
  Inbox,
  LogOut,
  MapPin,
  MessageSquarePlus,
  Paperclip,
  Send,
  ShieldCheck,
  Trash2,
  User,
  X,
} from 'lucide-react';
import {
  clearCitizenAuthTokenInMemory,
  citizenApiRequest,
} from '../../lib/citizenApiClient';
import { resolveApiUrl } from '../../lib/apiClient';
import type {
  ChatAttachment,
  ChatMessage,
  CitizenAccount,
  CitizenCase,
  CitizenPortalConfig,
  CitizenRecipientOption,
  CitizenTargetType,
} from '../../types/cmj';
import { useToast } from '../ToastProvider';
import { CaptchaWidget, type CaptchaSubmissionState } from './CaptchaWidget';

function statusBadge(status: CitizenCase['status']) {
  const map: Record<CitizenCase['status'], { label: string; cls: string }> = {
    recibido: {
      label: 'Recibido',
      cls: 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300',
    },
    en_tramite: {
      label: 'En trámite',
      cls: 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300',
    },
    respondido: {
      label: 'Respondido',
      cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300',
    },
    cerrado: {
      label: 'Cerrado',
      cls: 'bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300',
    },
  };
  return map[status] || map.recibido;
}

function formatHour(iso?: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('es-CO', { hour: '2-digit', minute: '2-digit' });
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
  const [tab, setTab] = useState<'mensajes' | 'perfil' | 'nuevo'>(initialTab);

  // Casos y mensajes
  const [cases, setCases] = useState<CitizenCase[]>([]);
  const [loadingCases, setLoadingCases] = useState(false);
  const [activeCaseId, setActiveCaseId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [legalNoticeChat, setLegalNoticeChat] = useState('');
  const [replyText, setReplyText] = useState('');
  const [sendingReply, setSendingReply] = useState(false);
  const [pendingAttachments, setPendingAttachments] = useState<ChatAttachment[]>([]);
  const [uploadingAtt, setUploadingAtt] = useState(false);

  // Nuevo mensaje desde workspace
  const [targetType, setTargetType] = useState<CitizenTargetType>('board');
  const [targetUid, setTargetUid] = useState('');
  const [category, setCategory] = useState('Propuesta juvenil');
  const [subject, setSubject] = useState('');
  const [newMessageBody, setNewMessageBody] = useState('');
  const [creatingCase, setCreatingCase] = useState(false);
  const [captchaSignal, setCaptchaSignal] = useState(0);
  const [captchaState, setCaptchaState] = useState<CaptchaSubmissionState>({
    captchaToken: '',
    captchaAnswer: '',
    turnstileResponse: '',
    honeypot: '',
  });

  // Edición perfil privado
  const [editName, setEditName] = useState(citizen.fullName);
  const [editOccupation, setEditOccupation] = useState(citizen.occupation);
  const [editNeighborhood, setEditNeighborhood] = useState(citizen.neighborhoodOrSchool);
  const [editPhone, setEditPhone] = useState(citizen.phone);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);

  // Eliminación de cuenta
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deletePassword, setDeletePassword] = useState('');
  const [deletingAcc, setDeletingAcc] = useState(false);

  const seenBufferRef = useRef<Set<string>>(new Set());
  const seenFlushTimerRef = useRef<number | null>(null);
  const msgEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setEditName(citizen.fullName);
    setEditOccupation(citizen.occupation);
    setEditNeighborhood(citizen.neighborhoodOrSchool);
    setEditPhone(citizen.phone);
  }, [citizen]);

  useEffect(() => {
    if (open) setTab(initialTab);
  }, [open, initialTab]);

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

  useEffect(() => {
    if (!open) return;
    void loadCases();
  }, [open, loadCases]);

  const activeCase = cases.find((c) => c.id === activeCaseId) || null;

  const loadCaseMessages = useCallback(async (caseId: string) => {
    try {
      const data = await citizenApiRequest<{
        messages: ChatMessage[];
        legalNoticeChat?: string;
      }>(`/api/citizen/cases/${encodeURIComponent(caseId)}/messages`);
      setMessages(data.messages || []);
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
        setMessages(poll.messages || []);
        setCases((prev) =>
          prev.map((c) =>
            c.id === activeCaseId
              ? { ...c, status: poll.status, assignedName: poll.assignedName, unreadForCitizen: 0 }
              : c
          )
        );
      } catch {
        // ignore transient errors
      }
    }, 3500);
    return () => window.clearInterval(interval);
  }, [open, activeCaseId, loadCaseMessages]);

  // IntersectionObserver para marcar mensajes del consejero como Visto
  useEffect(() => {
    if (!open || !activeCaseId || messages.length === 0) return;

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
  }, [open, activeCaseId, messages]);

  const handleCaptchaChange = useCallback((state: CaptchaSubmissionState) => {
    setCaptchaState(state);
  }, []);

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
      setMessages((prev) => [...prev, res.message]);
      setReplyText('');
      setPendingAttachments([]);
      setTimeout(() => msgEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error al enviar mensaje', 'error');
    } finally {
      setSendingReply(false);
    }
  };

  const handleCreateNewCase = async (e: React.FormEvent) => {
    e.preventDefault();
    if (targetType === 'councilor' && !targetUid) {
      showToast('Selecciona un consejero destinatario', 'error');
      return;
    }
    setCreatingCase(true);
    try {
      const res = await citizenApiRequest<{ radicado: string; case: CitizenCase }>(
        '/api/citizen/cases',
        {
          method: 'POST',
          body: {
            targetType,
            targetUid: targetType === 'councilor' ? targetUid : '',
            category,
            subject: subject.trim(),
            message: newMessageBody.trim(),
            ...captchaState,
          },
        }
      );
      showToast(`Mensaje radicado: ${res.radicado}`, 'success');
      setSubject('');
      setNewMessageBody('');
      setCaptchaSignal((n) => n + 1);
      await loadCases();
      setActiveCaseId(res.case.id);
      setTab('mensajes');
    } catch (err) {
      setCaptchaSignal((n) => n + 1);
      showToast(err instanceof Error ? err.message : 'Error al radicar mensaje', 'error');
    } finally {
      setCreatingCase(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingProfile(true);
    try {
      const res = await citizenApiRequest<{ citizen: CitizenAccount }>('/api/citizen/profile', {
        method: 'PATCH',
        body: {
          fullName: editName.trim(),
          occupation: editOccupation.trim(),
          neighborhoodOrSchool: editNeighborhood.trim(),
          phone: editPhone.trim(),
          currentPassword: currentPassword || undefined,
          newPassword: newPassword || undefined,
        },
      });
      onCitizenUpdated(res.citizen);
      setCurrentPassword('');
      setNewPassword('');
      showToast('Perfil ciudadano actualizado', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo actualizar', 'error');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleProfilePhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      showToast('La foto debe pesar máximo 2 MB', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const res = await citizenApiRequest<{ citizen: CitizenAccount }>('/api/citizen/profile', {
          method: 'PATCH',
          body: {
            photoBase64: String(reader.result || ''),
            photoMimeType: file.type,
          },
        });
        onCitizenUpdated(res.citizen);
        showToast('Foto de perfil actualizada', 'success');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Error subiendo foto', 'error');
      }
    };
    reader.readAsDataURL(file);
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeletingAcc(true);
    try {
      await citizenApiRequest('/api/citizen/account', {
        method: 'DELETE',
        body: { password: deletePassword },
      });
      clearCitizenAuthTokenInMemory();
      showToast('Tu cuenta y datos personales fueron eliminados.', 'info');
      onLogout();
      onClose();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo eliminar la cuenta', 'error');
    } finally {
      setDeletingAcc(false);
    }
  };

  const handleLogoutClick = async () => {
    await citizenApiRequest('/api/citizen/logout', { method: 'POST' }).catch(() => undefined);
    clearCitizenAuthTokenInMemory();
    onLogout();
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-stretch sm:items-center justify-center bg-slate-950/75 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-5xl h-[100dvh] sm:h-[88dvh] flex flex-col rounded-none sm:rounded-3xl border-0 sm:border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden"
      >
        <div className="h-1 w-full cmj-tricolor-hairline shrink-0" />

        {/* Header */}
        <div className="px-4 sm:px-6 py-3.5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            {citizen.photoUrl ? (
              <img
                src={resolveApiUrl(citizen.photoUrl)}
                alt={citizen.fullName}
                className="h-10 w-10 rounded-2xl object-cover border border-teal-200"
              />
            ) : (
              <div className="h-10 w-10 rounded-2xl bg-teal-700 text-white font-bold flex items-center justify-center text-sm">
                {citizen.fullName.slice(0, 2).toUpperCase()}
              </div>
            )}
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <p className="text-sm font-extrabold text-slate-900 dark:text-white truncate">
                  {citizen.fullName}
                </p>
                <span className="rounded-md bg-teal-100 dark:bg-teal-950/70 px-2 py-0.5 text-[10px] font-bold text-teal-800 dark:text-teal-300">
                  Ciudadano verificado
                </span>
              </div>
              <p className="text-[11px] text-slate-500 truncate">
                {citizen.occupation} · {citizen.neighborhoodOrSchool}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setTab('mensajes')}
              className={`min-h-[38px] inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold cursor-pointer ${
                tab === 'mensajes'
                  ? 'bg-teal-700 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Inbox className="h-3.5 w-3.5" />
              Mis mensajes ({cases.length})
            </button>
            <button
              type="button"
              onClick={() => setTab('nuevo')}
              className={`min-h-[38px] inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold cursor-pointer ${
                tab === 'nuevo'
                  ? 'bg-teal-700 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <MessageSquarePlus className="h-3.5 w-3.5" />
              Nuevo
            </button>
            <button
              type="button"
              onClick={() => setTab('perfil')}
              className={`min-h-[38px] inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold cursor-pointer ${
                tab === 'perfil'
                  ? 'bg-teal-700 text-white'
                  : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <User className="h-3.5 w-3.5" />
              Mi perfil
            </button>
            <button
              type="button"
              onClick={handleLogoutClick}
              title="Cerrar sesión"
              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-rose-50 hover:text-rose-700 cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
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

        {/* Contenido */}
        <div className="flex-1 min-h-0 overflow-hidden flex flex-col">
          {tab === 'mensajes' && (
            <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-12">
              {/* Lista de casos */}
              <div className="md:col-span-4 border-b md:border-b-0 md:border-r border-slate-200 dark:border-slate-800 overflow-y-auto p-3 space-y-2 max-h-56 md:max-h-none">
                {loadingCases && cases.length === 0 ? (
                  <p className="text-xs text-slate-500 p-3">Cargando tus radicados...</p>
                ) : cases.length === 0 ? (
                  <div className="p-4 text-center space-y-2">
                    <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                      Aún no tienes mensajes radicados.
                    </p>
                    <button
                      type="button"
                      onClick={() => setTab('nuevo')}
                      className="rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-bold text-white cursor-pointer"
                    >
                      Escribir al CMJ Flandes
                    </button>
                  </div>
                ) : (
                  cases.map((c) => {
                    const badge = statusBadge(c.status);
                    const isSelected = c.id === activeCaseId;
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => setActiveCaseId(c.id)}
                        className={`w-full text-left rounded-2xl border p-3 transition-colors cursor-pointer space-y-1.5 ${
                          isSelected
                            ? 'border-teal-500 bg-teal-50/70 dark:bg-teal-950/30'
                            : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[11px] font-extrabold text-teal-700 dark:text-teal-400">
                            {c.radicado}
                          </span>
                          <span className={`rounded-md px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}>
                            {badge.label}
                          </span>
                        </div>
                        <p className="text-xs font-bold text-slate-900 dark:text-white line-clamp-1">
                          {c.subject}
                        </p>
                        <div className="flex items-center justify-between text-[11px] text-slate-500">
                          <span className="truncate">{c.assignedName || 'Mesa Directiva'}</span>
                          {(c.unreadForCitizen || 0) > 0 && (
                            <span className="rounded-full bg-teal-700 text-white px-1.5 py-0.5 text-[10px] font-bold">
                              {c.unreadForCitizen}
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })
                )}
              </div>

              {/* Conversación activa */}
              <div className="md:col-span-8 flex flex-col min-h-0 bg-slate-50/70 dark:bg-slate-950/60">
                {!activeCase ? (
                  <div className="flex-1 flex items-center justify-center p-6 text-xs text-slate-500">
                    Selecciona un radicado para ver la conversación y las respuestas del CMJ.
                  </div>
                ) : (
                  <>
                    <div className="px-4 py-3 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-extrabold text-slate-900 dark:text-white">
                          {activeCase.radicado} · {activeCase.subject}
                        </p>
                        <p className="text-[11px] text-slate-500">
                          Atiende: <strong>{activeCase.assignedName}</strong> · Plazo ref.:{' '}
                          {activeCase.dueDate || 'Ley 1755'}
                        </p>
                      </div>
                      <span
                        className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                          statusBadge(activeCase.status).cls
                        }`}
                      >
                        {statusBadge(activeCase.status).label}
                      </span>
                    </div>

                    {(legalNoticeChat || portalConfig?.legalNoticeChat) && (
                      <div className="px-4 py-2 bg-teal-50/80 dark:bg-teal-950/30 border-b border-teal-100 dark:border-teal-900/40 text-[11px] text-teal-900 dark:text-teal-200 flex items-start gap-2">
                        <ShieldCheck className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                        <span>{legalNoticeChat || portalConfig?.legalNoticeChat}</span>
                      </div>
                    )}

                    <div className="flex-1 overflow-y-auto p-4 space-y-3">
                      {messages.map((m) => {
                        const isMine = m.senderType === 'citizen' || m.senderUid === citizen.uid;
                        const receipt = m.receiptSummary;
                        return (
                          <div
                            key={m.id}
                            data-cit-msg-id={m.id}
                            data-cit-incoming={isMine ? '0' : '1'}
                            className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                          >
                            <div
                              className={`max-w-[85%] rounded-2xl px-3.5 py-2.5 shadow-xs text-xs space-y-1.5 ${
                                isMine
                                  ? 'bg-teal-700 text-white rounded-br-sm'
                                  : 'bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100 rounded-bl-sm'
                              }`}
                            >
                              {!isMine && (
                                <p className="text-[11px] font-extrabold text-emerald-700 dark:text-emerald-400">
                                  {m.senderName} · {m.senderRoleLabel}
                                </p>
                              )}
                              {m.body && (
                                <p className="whitespace-pre-wrap leading-relaxed">{m.body}</p>
                              )}
                              {m.attachments && m.attachments.length > 0 && (
                                <div className="space-y-1.5 pt-1">
                                  {m.attachments.map((att) =>
                                    att.kind === 'image' ? (
                                      <a
                                        key={att.id}
                                        href={resolveApiUrl(att.url)}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="block"
                                      >
                                        <img
                                          src={resolveApiUrl(att.url)}
                                          alt={att.fileName}
                                          className="max-h-48 rounded-xl border border-black/10 object-cover"
                                        />
                                      </a>
                                    ) : (
                                      <a
                                        key={att.id}
                                        href={resolveApiUrl(att.url)}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="inline-flex items-center gap-1.5 rounded-xl bg-black/10 px-2.5 py-1.5 text-[11px] font-semibold underline"
                                      >
                                        <FileText className="h-3.5 w-3.5" />
                                        {att.fileName}
                                      </a>
                                    )
                                  )}
                                </div>
                              )}
                              <div
                                className={`flex items-center justify-end gap-1 text-[10px] ${
                                  isMine ? 'text-teal-100' : 'text-slate-400'
                                }`}
                              >
                                <span>{formatHour(m.createdAt)}</span>
                                {isMine && receipt && (
                                  <span
                                    title={
                                      receipt.status === 'seen'
                                        ? `Visto ${formatHour(receipt.seenAt)}`
                                        : receipt.status === 'delivered'
                                        ? `Entregado ${formatHour(receipt.deliveredAt)}`
                                        : `Enviado ${formatHour(receipt.sentAt)}`
                                    }
                                    className="inline-flex items-center"
                                  >
                                    {receipt.status === 'sent' && <Check className="h-3 w-3 opacity-80" />}
                                    {receipt.status === 'delivered' && (
                                      <CheckCheck className="h-3.5 w-3.5 opacity-90" />
                                    )}
                                    {receipt.status === 'seen' && (
                                      <CheckCheck className="h-3.5 w-3.5 text-sky-200" />
                                    )}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                      <div ref={msgEndRef} />
                    </div>

                    {activeCase.status === 'cerrado' ? (
                      <div className="p-3 bg-slate-100 dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 text-center text-xs text-slate-600 dark:text-slate-300">
                        Este caso fue cerrado ({activeCase.closedByName || 'CMJ Flandes'}). Si necesitas abrir otro tema, usa la pestaña <strong>Nuevo</strong>.
                      </div>
                    ) : (
                      <form
                        onSubmit={handleSendReply}
                        className="p-3 bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 space-y-2"
                      >
                        {pendingAttachments.length > 0 && (
                          <div className="flex flex-wrap gap-1.5">
                            {pendingAttachments.map((att) => (
                              <span
                                key={att.id}
                                className="inline-flex items-center gap-1 rounded-lg bg-teal-50 dark:bg-teal-950/50 px-2 py-1 text-[11px] font-semibold text-teal-800 dark:text-teal-300"
                              >
                                {att.fileName}
                                <button
                                  type="button"
                                  onClick={() =>
                                    setPendingAttachments((p) => p.filter((x) => x.id !== att.id))
                                  }
                                  className="cursor-pointer"
                                >
                                  <X className="h-3 w-3" />
                                </button>
                              </span>
                            ))}
                          </div>
                        )}
                        <div className="flex items-center gap-2">
                          <label className="min-h-[42px] min-w-[42px] flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer">
                            <Paperclip className="h-4 w-4" />
                            <input
                              type="file"
                              onChange={handleUploadAttachment}
                              disabled={uploadingAtt}
                              className="sr-only"
                            />
                          </label>
                          <input
                            type="text"
                            value={replyText}
                            onChange={(e) => setReplyText(e.target.value)}
                            placeholder="Escribe una respuesta o aclaración..."
                            className="flex-1 min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-xs"
                          />
                          <button
                            type="submit"
                            disabled={sendingReply || (!replyText.trim() && pendingAttachments.length === 0)}
                            className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-teal-700 hover:bg-teal-800 px-4 py-2 text-xs font-bold text-white disabled:opacity-50 cursor-pointer"
                          >
                            <Send className="h-3.5 w-3.5" />
                            Enviar
                          </button>
                        </div>
                      </form>
                    )}
                  </>
                )}
              </div>
            </div>
          )}

          {tab === 'nuevo' && (
            <form
              onSubmit={handleCreateNewCase}
              className="flex-1 overflow-y-auto p-5 sm:p-7 max-w-2xl mx-auto w-full space-y-4"
            >
              <div>
                <h4 className="text-base font-extrabold text-slate-900 dark:text-white">
                  Nuevo mensaje con seguimiento oficial
                </h4>
                <p className="text-xs text-slate-500">
                  Recibirás un número de radicado (CMJ-AAAA-####) y respuesta directa en esta cuenta y tu correo.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold mb-1.5">Dirigido a *</label>
                  <select
                    value={targetType === 'councilor' ? `uid:${targetUid}` : targetType}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === 'board' || val === 'any') {
                        setTargetType(val);
                        setTargetUid('');
                      } else if (val.startsWith('uid:')) {
                        setTargetType('councilor');
                        setTargetUid(val.slice(4));
                      }
                    }}
                    className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
                  >
                    <option value="board">Mesa Directiva (Presidente, Vicepresidencia y Secretaría)</option>
                    <option value="any">Cualquier consejero disponible</option>
                    <optgroup label="Consejero específico">
                      {recipients.map((r) => (
                        <option key={r.uid} value={`uid:${r.uid}`}>
                          {r.fullName} — {r.roleLabel} ({r.commissionName})
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1.5">Categoría *</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
                  >
                    <option>Propuesta juvenil</option>
                    <option>Solicitud de documentos o información</option>
                    <option>Consulta o concepto juvenil</option>
                    <option>Solicitud de espacio o audiencia</option>
                    <option>Veeduría o control social</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1.5">Asunto *</label>
                <input
                  type="text"
                  required
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Resumen claro de tu propuesta o consulta"
                  className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold mb-1.5">Mensaje *</label>
                <textarea
                  rows={5}
                  required
                  value={newMessageBody}
                  onChange={(e) => setNewMessageBody(e.target.value)}
                  placeholder="Describe tu solicitud, propuesta o inquietud..."
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm"
                />
              </div>

              <CaptchaWidget refreshSignal={captchaSignal} onChange={handleCaptchaChange} />

              <button
                type="submit"
                disabled={creatingCase}
                className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-teal-700 hover:bg-teal-800 px-5 py-2.5 text-sm font-bold text-white disabled:opacity-60 cursor-pointer"
              >
                <Send className="h-4 w-4" />
                {creatingCase ? 'Radicando...' : 'Radicar mensaje ciudadano'}
              </button>
            </form>
          )}

          {tab === 'perfil' && (
            <div className="flex-1 overflow-y-auto p-5 sm:p-7 max-w-3xl mx-auto w-full space-y-6">
              {/* Tarjeta privada estilo CMJ */}
              <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-5 sm:p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                <div className="flex items-center gap-4">
                  {citizen.photoUrl ? (
                    <img
                      src={resolveApiUrl(citizen.photoUrl)}
                      alt={citizen.fullName}
                      className="h-16 w-16 rounded-2xl object-cover border border-teal-300"
                    />
                  ) : (
                    <div className="h-16 w-16 rounded-2xl bg-teal-700 text-white text-lg font-extrabold flex items-center justify-center">
                      {citizen.fullName.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div>
                    <span className="inline-flex items-center gap-1 rounded-md bg-teal-100 dark:bg-teal-950 px-2 py-0.5 text-[10px] font-bold text-teal-800 dark:text-teal-300">
                      Perfil Ciudadano Privado (no público)
                    </span>
                    <h4 className="mt-1 text-base font-extrabold text-slate-900 dark:text-white">
                      {citizen.fullName}
                    </h4>
                    <p className="text-xs text-slate-500 flex items-center gap-1.5">
                      <MapPin className="h-3.5 w-3.5 text-teal-700" />
                      {citizen.neighborhoodOrSchool} · {citizen.email}
                    </p>
                  </div>
                </div>
                <label className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-bold cursor-pointer hover:bg-slate-50">
                  <Camera className="h-3.5 w-3.5" />
                  Cambiar foto
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handleProfilePhotoChange}
                    className="sr-only"
                  />
                </label>
              </div>

              <form
                onSubmit={handleSaveProfile}
                className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4"
              >
                <h5 className="text-sm font-extrabold text-slate-900 dark:text-white">
                  Editar mis datos (Habeas Data — Ley 1581 de 2012)
                </h5>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold mb-1">Nombre completo</label>
                    <input
                      type="text"
                      required
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Cargo u ocupación</label>
                    <input
                      type="text"
                      required
                      value={editOccupation}
                      onChange={(e) => setEditOccupation(e.target.value)}
                      className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">
                      Barrio / vereda o institución
                    </label>
                    <input
                      type="text"
                      required
                      value={editNeighborhood}
                      onChange={(e) => setEditNeighborhood(e.target.value)}
                      className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Teléfono</label>
                    <input
                      type="tel"
                      value={editPhone}
                      onChange={(e) => setEditPhone(e.target.value)}
                      className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
                    />
                  </div>
                </div>

                <div className="pt-2 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold mb-1">
                      Contraseña actual (solo si deseas cambiarla)
                    </label>
                    <input
                      type="password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Nueva contraseña</label>
                    <input
                      type="password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="Dejar vacío para conservar la actual"
                      className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={savingProfile}
                  className="min-h-[42px] rounded-xl bg-teal-700 hover:bg-teal-800 px-5 py-2 text-xs font-bold text-white disabled:opacity-60 cursor-pointer"
                >
                  {savingProfile ? 'Guardando...' : 'Guardar cambios de perfil'}
                </button>
              </form>

              <div className="rounded-3xl border border-rose-200 dark:border-rose-900/60 bg-rose-50/60 dark:bg-rose-950/20 p-5 space-y-3">
                <div className="flex items-start gap-3">
                  <AlertTriangle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
                  <div className="flex-1">
                    <h5 className="text-sm font-extrabold text-rose-900 dark:text-rose-200">
                      Eliminar mi cuenta ciudadana
                    </h5>
                    <p className="text-xs text-rose-800 dark:text-rose-300 mt-1">
                      En ejercicio de tu derecho de supresión (Ley 1581 de 2012), puedes eliminar tu cuenta y anonimizar tus datos personales de forma irreversible.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setDeleteOpen((v) => !v)}
                    className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 px-3.5 py-1.5 text-xs font-bold text-white cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Eliminar mi cuenta
                  </button>
                </div>

                {deleteOpen && (
                  <form onSubmit={handleDeleteAccount} className="pt-2 flex flex-wrap items-center gap-2">
                    <input
                      type="password"
                      required
                      value={deletePassword}
                      onChange={(e) => setDeletePassword(e.target.value)}
                      placeholder="Confirma tu contraseña actual"
                      className="flex-1 min-w-[200px] min-h-[40px] rounded-xl border border-rose-300 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs"
                    />
                    <button
                      type="submit"
                      disabled={deletingAcc}
                      className="min-h-[40px] rounded-xl bg-rose-700 px-4 py-1.5 text-xs font-bold text-white cursor-pointer"
                    >
                      {deletingAcc ? 'Eliminando...' : 'Confirmar eliminación'}
                    </button>
                  </form>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
