import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  Bot,
  MessageCircleQuestion,
  Send,
  Sparkles,
  Trash2,
  WifiOff,
  X,
} from 'lucide-react';
import { publicActorRequest } from '../../lib/publicActorApi';
import { soundSystem } from '../../lib/soundSystem';
import {
  ASSISTANT_SUGGESTION_GROUPS,
  detectSuggestedRoutesForQuestion,
  matchOfflineYouthAssistantFaq,
} from '../../lib/youthKnowledgeBase';
import type { PublicSection, YouthAssistantResponse } from '../../types/cmj';

const HISTORY_STORAGE_KEY = 'cmj_flandes_joven_history_v3';

interface AssistantRouteChip {
  section: PublicSection;
  label: string;
}

interface ChatBubble {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  source?: 'gemini' | 'offline_faq';
  routes?: AssistantRouteChip[];
}

const WELCOME_MESSAGE: ChatBubble = {
  id: 'welcome',
  role: 'assistant',
  text: '¡Hola! Soy **Flandes Joven**, tu orientador del CMJ Flandes.\n• Pregúntame cómo funciona el CMJ (Leyes 1622 y 1885), cómo proponer ideas para tu barrio, dónde ver becas/SENA, servicio social o cómo verificar actas y radicados.',
  source: 'offline_faq',
  routes: [
    { section: 'participacion', label: 'Ir a Participación Juvenil' },
    { section: 'oportunidades', label: 'Ver Oportunidades' },
  ],
};

function loadSavedHistory(): ChatBubble[] {
  try {
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [WELCOME_MESSAGE];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) return [WELCOME_MESSAGE];
    const valid: ChatBubble[] = parsed
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .map((item, idx): ChatBubble | null => {
        const rawText =
          typeof item.text === 'string'
            ? item.text
            : typeof item.content === 'string'
            ? item.content
            : '';
        if (!rawText.trim()) return null;
        const role = item.role === 'user' ? 'user' : 'assistant';
        const routes = Array.isArray(item.routes)
          ? item.routes.filter(
              (r): r is AssistantRouteChip =>
                Boolean(
                  r &&
                    typeof r === 'object' &&
                    typeof (r as AssistantRouteChip).section === 'string' &&
                    typeof (r as AssistantRouteChip).label === 'string'
                )
            )
          : undefined;
        return {
          id: typeof item.id === 'string' && item.id ? item.id : `hist_${idx}_${Date.now()}`,
          role,
          text: rawText,
          source: item.source === 'gemini' || item.source === 'offline_faq' ? item.source : undefined,
          routes,
        };
      })
      .filter((item): item is ChatBubble => item !== null);
    return valid.length > 0 ? valid.slice(-30) : [WELCOME_MESSAGE];
  } catch {
    return [WELCOME_MESSAGE];
  }
}

function renderBoldSegments(line?: string): React.ReactNode[] {
  const safeLine = typeof line === 'string' ? line : String(line ?? '');
  const parts = safeLine.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-extrabold">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

function FormattedAssistantText({ text }: { text?: string | null }) {
  const safeText = typeof text === 'string' ? text : String(text ?? '');
  const lines = safeText
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  return (
    <div className="space-y-1.5 text-xs sm:text-[13px] leading-relaxed">
      {lines.map((line, i) => {
        const isBullet = line.startsWith('• ') || line.startsWith('- ');
        const cleanLine = isBullet ? line.slice(2).trim() : line;
        if (isBullet) {
          return (
            <div key={i} className="flex items-start gap-2">
              <span
                aria-hidden="true"
                className="mt-1.5 h-1.5 w-1.5 rounded-full bg-[var(--cmj-accent)] shrink-0"
              />
              <span className="flex-1">{renderBoldSegments(cleanLine)}</span>
            </div>
          );
        }
        return <p key={i}>{renderBoldSegments(cleanLine)}</p>;
      })}
    </div>
  );
}

export function YouthAssistantDrawer({
  onNavigate,
}: {
  onNavigate: (sec: PublicSection) => void;
}) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [activeGroupId, setActiveGroupId] = useState<string>(
    ASSISTANT_SUGGESTION_GROUPS[0]?.id || 'participacion'
  );
  const [messages, setMessages] = useState<ChatBubble[]>(() => loadSavedHistory());
  const feedEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(messages.slice(-30)));
    } catch {
      // ignore storage quota errors
    }
  }, [messages]);

  useEffect(() => {
    if (!open) return;
    feedEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, loading, open]);

  const handleOpen = () => {
    soundSystem.play('assistantOpen');
    setOpen(true);
  };

  const handleClose = () => {
    soundSystem.play('modalClose');
    setOpen(false);
  };

  const handleClear = () => {
    soundSystem.play('click');
    setMessages([WELCOME_MESSAGE]);
    try {
      localStorage.removeItem(HISTORY_STORAGE_KEY);
    } catch {
      // ignore
    }
  };

  const askQuestion = async (rawQuestion: string) => {
    const q = rawQuestion.trim();
    if (!q || loading) return;

    soundSystem.play('chatSend');
    const userMsg: ChatBubble = {
      id: `u_${Date.now()}`,
      role: 'user',
      text: q,
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');

    const pushOfflineReply = () => {
      const offline = matchOfflineYouthAssistantFaq(q);
      const routes = detectSuggestedRoutesForQuestion(q, offline.answer);
      const finalRoutes: AssistantRouteChip[] =
        routes.length > 0
          ? routes
          : offline.suggestedSection
          ? [{ section: offline.suggestedSection, label: offline.suggestedLabel || 'Ir a sección' }]
          : [];
      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          text: offline.answer,
          source: 'offline_faq',
          routes: finalRoutes,
        },
      ]);
      soundSystem.play('assistantReply');
    };

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      pushOfflineReply();
      return;
    }

    setLoading(true);
    try {
      const res = await publicActorRequest<YouthAssistantResponse>('/api/public/assistant', {
        method: 'POST',
        body: { question: q },
      });
      const answerText = typeof res?.answer === 'string' ? res.answer.trim() : '';
      if (!answerText) {
        pushOfflineReply();
        return;
      }
      const detectedRoutes = detectSuggestedRoutesForQuestion(q, answerText);
      const finalRoutes: AssistantRouteChip[] = res.suggestedSection
        ? [
            { section: res.suggestedSection, label: res.suggestedLabel || 'Ir a sección' },
            ...detectedRoutes.filter((r) => r.section !== res.suggestedSection),
          ].slice(0, 2)
        : detectedRoutes;

      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          text: answerText,
          source: res.source || 'gemini',
          routes: finalRoutes,
        },
      ]);
      soundSystem.play('assistantReply');
    } catch {
      pushOfflineReply();
    } finally {
      setLoading(false);
    }
  };

  const activeGroup =
    ASSISTANT_SUGGESTION_GROUPS.find((g) => g.id === activeGroupId) ||
    ASSISTANT_SUGGESTION_GROUPS[0];

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        aria-label="Abrir asistente Flandes Joven"
        className="group fixed bottom-20 lg:bottom-6 right-4 z-40 min-h-[48px] inline-flex items-center gap-2 rounded-full bg-[var(--cmj-accent)] hover:bg-[var(--cmj-accent-strong)] text-[var(--cmj-accent-contrast)] px-4 py-2.5 text-xs font-bold shadow-xl transition-all hover:scale-[1.04] active:scale-95 cursor-pointer"
      >
        <span className="relative flex h-5 w-5 items-center justify-center">
          <span
            aria-hidden="true"
            className="absolute inset-0 rounded-full bg-current opacity-25 animate-ping"
          />
          <MessageCircleQuestion className="relative h-4 w-4 shrink-0" />
        </span>
        <span className="hidden sm:inline">Asistente Flandes Joven</span>
        <span className="sm:hidden">Ayuda CMJ</span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Asistente Flandes Joven CMJ"
          onClick={handleClose}
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-end sm:p-4 bg-slate-950/55 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-md h-[86dvh] sm:h-[640px] rounded-t-3xl sm:rounded-3xl border border-[var(--cmj-border)] bg-[var(--cmj-surface)] flex flex-col overflow-hidden shadow-2xl"
          >
            {/* Header */}
            <div className="px-4 py-3.5 border-b border-[var(--cmj-border)] flex items-center justify-between gap-2 bg-[var(--cmj-accent)] text-[var(--cmj-accent-contrast)]">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="h-9 w-9 rounded-2xl bg-[var(--cmj-accent-contrast)]/15 flex items-center justify-center shrink-0">
                  <Bot className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-display text-sm font-extrabold truncate">
                    Flandes Joven · Guía CMJ
                  </h3>
                  <p className="text-[11px] opacity-85 truncate">
                    Orientación juvenil e historial guardado
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {messages.length > 1 && (
                  <button
                    type="button"
                    onClick={handleClear}
                    title="Limpiar conversación"
                    aria-label="Limpiar conversación"
                    className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl hover:bg-[var(--cmj-accent-contrast)]/15 cursor-pointer transition-colors"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleClose}
                  aria-label="Cerrar asistente"
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl hover:bg-[var(--cmj-accent-contrast)]/15 cursor-pointer transition-colors"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Categorías y preguntas sugeridas */}
            <div className="px-3.5 py-2.5 border-b border-[var(--cmj-border)] bg-[var(--cmj-surface-muted)]/70 space-y-2">
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {ASSISTANT_SUGGESTION_GROUPS.map((grp) => {
                  const active = grp.id === activeGroup?.id;
                  return (
                    <button
                      key={grp.id}
                      type="button"
                      onClick={() => {
                        soundSystem.play('click');
                        setActiveGroupId(grp.id);
                      }}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold shrink-0 cursor-pointer transition-colors ${
                        active
                          ? 'bg-[var(--cmj-accent)] text-[var(--cmj-accent-contrast)]'
                          : 'bg-[var(--cmj-surface)] border border-[var(--cmj-border)] text-[var(--cmj-text-muted)] hover:text-[var(--cmj-text)]'
                      }`}
                    >
                      {grp.label}
                    </button>
                  );
                })}
              </div>
              {activeGroup && (
                <div className="flex gap-1.5 overflow-x-auto no-scrollbar pb-0.5">
                  {activeGroup.questions.map((q) => (
                    <button
                      key={q}
                      type="button"
                      disabled={loading}
                      onClick={() => void askQuestion(q)}
                      className="rounded-xl border border-[var(--cmj-border)] bg-[var(--cmj-surface)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--cmj-text)] hover:border-[var(--cmj-accent)] shrink-0 cursor-pointer transition-colors disabled:opacity-50"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Historial de conversación */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`cmj-msg-enter flex flex-col ${
                    msg.role === 'user' ? 'items-end' : 'items-start'
                  }`}
                >
                  <div
                    className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 space-y-2 ${
                      msg.role === 'user'
                        ? 'rounded-br-[4px] bg-[var(--cmj-accent)] text-[var(--cmj-accent-contrast)] text-xs sm:text-sm font-medium shadow-xs'
                        : 'rounded-bl-[4px] border border-[var(--cmj-border)] bg-[var(--cmj-surface-muted)]/75 text-[var(--cmj-text)]'
                    }`}
                  >
                    {msg.role === 'assistant' && msg.source && (
                      <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--cmj-text-muted)]">
                        {msg.source === 'gemini' ? (
                          <>
                            <Sparkles className="h-3 w-3 text-[var(--cmj-accent)]" />
                            <span>IA en línea · Flandes Joven</span>
                          </>
                        ) : (
                          <>
                            <WifiOff className="h-3 w-3 text-amber-600 dark:text-amber-400" />
                            <span>Guía rápida CMJ</span>
                          </>
                        )}
                      </div>
                    )}

                    {msg.role === 'assistant' ? (
                      <FormattedAssistantText text={msg.text} />
                    ) : (
                      <p>{msg.text}</p>
                    )}

                    {msg.routes && msg.routes.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {msg.routes.map((rt) => (
                          <button
                            key={rt.section}
                            type="button"
                            onClick={() => {
                              soundSystem.play('tabSwitch');
                              setOpen(false);
                              onNavigate(rt.section);
                            }}
                            className="inline-flex items-center gap-1 rounded-lg border border-[var(--cmj-accent)]/35 bg-[var(--cmj-surface)] px-2.5 py-1 text-[11px] font-bold text-[var(--cmj-accent)] hover:bg-[var(--cmj-accent)] hover:text-[var(--cmj-accent-contrast)] transition-colors cursor-pointer"
                          >
                            <span>{rt.label}</span>
                            <ArrowRight className="h-3 w-3" />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              ))}

              {loading && (
                <div className="cmj-msg-enter flex items-start">
                  <div className="rounded-2xl rounded-bl-[4px] border border-[var(--cmj-border)] bg-[var(--cmj-surface-muted)]/80 px-3.5 py-2.5 flex items-center gap-2 text-xs text-[var(--cmj-text-muted)]">
                    <span className="inline-flex items-center gap-1" aria-hidden="true">
                      <span className="h-1.5 w-1.5 rounded-full bg-[var(--cmj-accent)] cmj-typing-dot" />
                      <span className="h-1.5 w-1.5 rounded-full bg-[var(--cmj-accent)] cmj-typing-dot [animation-delay:0.18s]" />
                      <span className="h-1.5 w-1.5 rounded-full bg-[var(--cmj-accent)] cmj-typing-dot [animation-delay:0.36s]" />
                    </span>
                    <span>Consultando guía CMJ Flandes...</span>
                  </div>
                </div>
              )}
              <div ref={feedEndRef} />
            </div>

            {/* Formulario */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void askQuestion(input);
              }}
              className="p-3 pb-safe-bottom border-t border-[var(--cmj-border)] flex items-center gap-2 bg-[var(--cmj-surface)]"
            >
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Escribe tu pregunta sobre el CMJ..."
                className="cmj-input flex-1 text-sm"
              />
              <button
                type="submit"
                disabled={loading || !input.trim()}
                aria-label="Enviar pregunta"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-[var(--cmj-accent)] hover:bg-[var(--cmj-accent-strong)] disabled:opacity-50 text-[var(--cmj-accent-contrast)] cursor-pointer transition-all active:scale-95"
              >
                <Send className="h-4 w-4" />
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
