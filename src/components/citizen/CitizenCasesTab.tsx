import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCheck,
  Download,
  FileText,
  Paperclip,
  Search,
  Send,
  ShieldCheck,
  X,
} from 'lucide-react';
import { formatTimeBogota } from '../../lib/formatters';
import type {
  ChatAttachment,
  ChatMessage,
  CitizenAccount,
  CitizenCase,
  CitizenPortalConfig,
} from '../../types/cmj';
import {
  CITIZEN_CASE_STATUS_META,
  downloadCitizenMediaFile,
  useCitizenAuthorizedMedia,
} from './citizenMediaHook';

const CASE_TIMELINE_STEPS: Array<{ key: CitizenCase['status']; label: string }> = [
  { key: 'recibido', label: 'Recibido' },
  { key: 'en_tramite', label: 'En trámite' },
  { key: 'respondido', label: 'Respondido' },
  { key: 'cerrado', label: 'Cerrado' },
];

function AuthorizedCitizenImage({ att }: { att: ChatAttachment }) {
  const src = useCitizenAuthorizedMedia(att.url);
  if (!src) {
    return (
      <div className="h-36 w-48 rounded-xl bg-black/10 animate-pulse" aria-label={att.fileName} />
    );
  }
  return (
    <button
      type="button"
      onClick={() => void downloadCitizenMediaFile(att.url, att.fileName)}
      title={`Descargar ${att.fileName}`}
      className="block cursor-pointer text-left"
    >
      <img
        src={src}
        alt={att.fileName}
        className="max-h-52 rounded-xl border border-black/10 object-cover"
      />
    </button>
  );
}

export function CitizenCasesTab({
  citizen,
  cases,
  loadingCases,
  activeCaseId,
  messages,
  legalNoticeChat,
  portalConfig,
  replyText,
  pendingAttachments,
  uploadingAtt,
  sendingReply,
  msgEndRef,
  onSelectCase,
  onNewMessage,
  onReplyTextChange,
  onUploadAttachment,
  onRemovePendingAttachment,
  onSendReply,
}: {
  citizen: CitizenAccount;
  cases: CitizenCase[];
  loadingCases: boolean;
  activeCaseId: string | null;
  messages: ChatMessage[];
  legalNoticeChat: string;
  portalConfig?: Partial<CitizenPortalConfig> | null;
  replyText: string;
  pendingAttachments: ChatAttachment[];
  uploadingAtt: boolean;
  sendingReply: boolean;
  msgEndRef: React.RefObject<HTMLDivElement | null>;
  onSelectCase: (caseId: string) => void;
  onNewMessage: () => void;
  onReplyTextChange: (val: string) => void;
  onUploadAttachment: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onRemovePendingAttachment: (id: string) => void;
  onSendReply: (e: React.FormEvent) => void;
}) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'todos' | CitizenCase['status']>('todos');
  const [mobileShowThread, setMobileShowThread] = useState(false);

  const filteredCases = useMemo(() => {
    const q = search.trim().toLowerCase();
    return cases.filter((c) => {
      if (statusFilter !== 'todos' && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.radicado.toLowerCase().includes(q) ||
        c.subject.toLowerCase().includes(q) ||
        c.category.toLowerCase().includes(q) ||
        (c.assignedName || '').toLowerCase().includes(q)
      );
    });
  }, [cases, search, statusFilter]);

  const activeCase = cases.find((c) => c.id === activeCaseId) || null;
  const currentStep = activeCase ? CITIZEN_CASE_STATUS_META[activeCase.status].step : 0;

  return (
    <div className="flex-1 min-h-0 grid grid-cols-1 md:grid-cols-12">
      {/* Lista de radicados */}
      <div
        className={`${
          mobileShowThread && activeCase ? 'hidden md:flex' : 'flex'
        } md:col-span-4 border-b md:border-b-0 md:border-r border-slate-200 dark:border-slate-800 flex-col min-h-0`}
      >
        <div className="p-3 border-b border-slate-100 dark:border-slate-800 space-y-2 shrink-0">
          <div className="relative">
            <Search className="h-3.5 w-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar radicado o asunto..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-8 pr-3 py-1.5 text-xs"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as 'todos' | CitizenCase['status'])}
            aria-label="Filtrar radicados por estado"
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs"
          >
            <option value="todos">Todos los estados ({cases.length})</option>
            <option value="recibido">Recibido</option>
            <option value="en_tramite">En trámite</option>
            <option value="respondido">Respondido</option>
            <option value="cerrado">Cerrado</option>
          </select>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {loadingCases && cases.length === 0 ? (
            <p className="text-xs text-slate-500 p-3">Cargando tus radicados...</p>
          ) : filteredCases.length === 0 ? (
            <div className="p-5 text-center space-y-2.5">
              <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">
                {cases.length === 0
                  ? 'Aún no tienes mensajes radicados.'
                  : 'Ningún radicado coincide con tu búsqueda.'}
              </p>
              {cases.length === 0 && (
                <button
                  type="button"
                  onClick={onNewMessage}
                  className="rounded-xl bg-teal-700 px-3.5 py-2 text-xs font-bold text-white cursor-pointer"
                >
                  Escribir al CMJ Flandes
                </button>
              )}
            </div>
          ) : (
            filteredCases.map((c) => {
              const meta = CITIZEN_CASE_STATUS_META[c.status] || CITIZEN_CASE_STATUS_META.recibido;
              const isSelected = c.id === activeCaseId;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => {
                    onSelectCase(c.id);
                    setMobileShowThread(true);
                  }}
                  className={`w-full text-left rounded-2xl border p-3 transition-colors cursor-pointer space-y-1.5 ${
                    isSelected
                      ? 'border-teal-500 bg-teal-50/70 dark:bg-teal-950/30'
                      : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono-num text-[11px] font-extrabold text-teal-700 dark:text-teal-400">
                      {c.radicado}
                    </span>
                    <span className={`text-[10px] font-bold uppercase tracking-wider ${meta.textCls}`}>
                      {meta.label}
                    </span>
                  </div>
                  <p className="text-xs font-bold text-slate-900 dark:text-white line-clamp-1">
                    {c.subject}
                  </p>
                  <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                    <span className="truncate">{c.assignedName || 'Mesa Directiva'}</span>
                    {(c.unreadForCitizen || 0) > 0 && (
                      <span className="font-mono-num rounded-full bg-teal-700 text-white px-1.5 py-0.5 text-[10px] font-bold">
                        {c.unreadForCitizen}
                      </span>
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>

      {/* Conversación activa */}
      <div
        className={`${
          !mobileShowThread && activeCase ? 'hidden md:flex' : 'flex'
        } md:col-span-8 flex-col min-h-0 bg-slate-50/70 dark:bg-slate-950/60`}
      >
        {!activeCase ? (
          <div className="flex-1 flex items-center justify-center p-6 text-xs text-slate-500">
            Selecciona un radicado para ver la conversación y las respuestas del CMJ.
          </div>
        ) : (
          <>
            <div className="px-4 py-3 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <button
                    type="button"
                    onClick={() => setMobileShowThread(false)}
                    aria-label="Volver a la lista de casos"
                    className="md:hidden min-h-[34px] min-w-[34px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 cursor-pointer"
                  >
                    <ArrowLeft className="h-4 w-4" />
                  </button>
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-slate-900 dark:text-white truncate">
                      <span className="font-mono-num text-teal-700 dark:text-teal-400">
                        {activeCase.radicado}
                      </span>{' '}
                      · {activeCase.subject}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Atiende: <strong>{activeCase.assignedName}</strong> · Plazo ref.:{' '}
                      <span className="font-mono-num">{activeCase.dueDate || 'Ley 1755'}</span>
                    </p>
                  </div>
                </div>
                <span
                  className={`text-[11px] font-bold uppercase tracking-wider shrink-0 ${
                    CITIZEN_CASE_STATUS_META[activeCase.status].textCls
                  }`}
                >
                  {CITIZEN_CASE_STATUS_META[activeCase.status].label}
                </span>
              </div>

              {/* Barra de progreso de 4 pasos */}
              <div className="grid grid-cols-4 gap-1.5 pt-1">
                {CASE_TIMELINE_STEPS.map((step, index) => {
                  const stepNumber = index + 1;
                  const completed = currentStep >= stepNumber;
                  return (
                    <div key={step.key} className="space-y-1">
                      <div
                        className={`h-1.5 rounded-full transition-colors ${
                          completed ? 'bg-teal-600 dark:bg-teal-400' : 'bg-slate-200 dark:bg-slate-800'
                        }`}
                      />
                      <p
                        className={`text-[10px] font-semibold truncate ${
                          completed
                            ? 'text-teal-700 dark:text-teal-400'
                            : 'text-slate-400 dark:text-slate-500'
                        }`}
                      >
                        {step.label}
                      </p>
                    </div>
                  );
                })}
              </div>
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
                      {m.deletedAt ? (
                        <p className="italic opacity-75">Mensaje eliminado</p>
                      ) : (
                        <>
                          {m.body && <p className="whitespace-pre-wrap leading-relaxed">{m.body}</p>}
                          {m.attachments && m.attachments.length > 0 && (
                            <div className="space-y-1.5 pt-1">
                              {m.attachments.map((att) =>
                                att.kind === 'image' ? (
                                  <AuthorizedCitizenImage key={att.id} att={att} />
                                ) : (
                                  <button
                                    key={att.id}
                                    type="button"
                                    onClick={() => void downloadCitizenMediaFile(att.url, att.fileName)}
                                    className="inline-flex items-center gap-1.5 rounded-xl bg-black/10 hover:bg-black/15 px-2.5 py-1.5 text-[11px] font-semibold cursor-pointer"
                                  >
                                    <FileText className="h-3.5 w-3.5 shrink-0" />
                                    <span className="truncate max-w-[180px]">{att.fileName}</span>
                                    <Download className="h-3 w-3 shrink-0" />
                                  </button>
                                )
                              )}
                            </div>
                          )}
                        </>
                      )}
                      <div
                        className={`flex items-center justify-end gap-1 text-[10px] font-mono-num ${
                          isMine ? 'text-teal-100' : 'text-slate-400'
                        }`}
                      >
                        <span>{formatTimeBogota(m.createdAt)}</span>
                        {isMine && receipt && (
                          <span
                            title={
                              receipt.status === 'seen'
                                ? `Visto ${formatTimeBogota(receipt.seenAt)}`
                                : receipt.status === 'delivered'
                                  ? `Entregado ${formatTimeBogota(receipt.deliveredAt)}`
                                  : `Enviado ${formatTimeBogota(receipt.sentAt)}`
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
                Este caso fue cerrado ({activeCase.closedByName || 'CMJ Flandes'}). Si necesitas abrir otro tema, usa la pestaña{' '}
                <button
                  type="button"
                  onClick={onNewMessage}
                  className="font-bold text-teal-700 dark:text-teal-400 underline cursor-pointer"
                >
                  Nuevo mensaje
                </button>
                .
              </div>
            ) : (
              <form
                onSubmit={onSendReply}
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
                          onClick={() => onRemovePendingAttachment(att.id)}
                          aria-label={`Quitar ${att.fileName}`}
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
                      onChange={onUploadAttachment}
                      disabled={uploadingAtt}
                      accept="image/jpeg,image/png,image/webp,image/gif,application/pdf,.doc,.docx,.txt"
                      className="sr-only"
                    />
                  </label>
                  <input
                    type="text"
                    value={replyText}
                    onChange={(e) => onReplyTextChange(e.target.value)}
                    placeholder="Escribe una respuesta o aclaración..."
                    className="flex-1 min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-xs"
                  />
                  <button
                    type="submit"
                    disabled={sendingReply || (!replyText.trim() && pendingAttachments.length === 0)}
                    className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-teal-700 hover:bg-teal-800 px-4 py-2 text-xs font-bold text-white disabled:opacity-50 cursor-pointer whitespace-nowrap"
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
  );
}
