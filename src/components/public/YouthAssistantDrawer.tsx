import React, { useState } from 'react';
import {
  ArrowRight,
  Bot,
  MessageCircleQuestion,
  Send,
  Sparkles,
  WifiOff,
  X,
} from 'lucide-react';
import { publicActorRequest } from '../../lib/publicActorApi';
import { matchOfflineYouthAssistantFaq } from '../../lib/youthKnowledgeBase';
import type { PublicSection, YouthAssistantResponse } from '../../types/cmj';

interface ChatBubble {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  source?: 'gemini' | 'offline_faq';
  suggestedSection?: PublicSection;
  suggestedLabel?: string;
}

const SUGGESTED_QUESTIONS = [
  '¿Qué hace y qué NO hace el CMJ?',
  '¿Cómo propongo una idea para mi barrio?',
  '¿Hay becas o cursos SENA vigentes?',
  '¿Cómo certifico horas de servicio social?',
];

export function YouthAssistantDrawer({
  onNavigate,
}: {
  onNavigate: (sec: PublicSection) => void;
}) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [messages, setMessages] = useState<ChatBubble[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: '¡Hola! Soy Flandes Joven, el orientador del CMJ Flandes. Pregúntame cómo participar, dónde consultar becas y servicio social, o cómo funciona el CMJ.',
      source: 'offline_faq',
    },
  ]);

  const askQuestion = async (rawQuestion: string) => {
    const q = rawQuestion.trim();
    if (!q || loading) return;

    const userMsg: ChatBubble = {
      id: `u_${Date.now()}`,
      role: 'user',
      text: q,
    };
    setMessages((prev) => [...prev, userMsg]);
    setInput('');

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      const offline = matchOfflineYouthAssistantFaq(q);
      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          text: offline.answer,
          source: 'offline_faq',
          suggestedSection: offline.suggestedSection,
          suggestedLabel: offline.suggestedLabel,
        },
      ]);
      return;
    }

    setLoading(true);
    try {
      const res = await publicActorRequest<YouthAssistantResponse>('/api/public/assistant', {
        method: 'POST',
        body: { question: q },
      });
      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          text: res.answer,
          source: res.source || 'gemini',
          suggestedSection: res.suggestedSection,
          suggestedLabel: res.suggestedLabel,
        },
      ]);
    } catch {
      const fallback = matchOfflineYouthAssistantFaq(q);
      setMessages((prev) => [
        ...prev,
        {
          id: `a_${Date.now()}`,
          role: 'assistant',
          text: fallback.answer,
          source: 'offline_faq',
          suggestedSection: fallback.suggestedSection,
          suggestedLabel: fallback.suggestedLabel,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Abrir asistente Flandes Joven"
        className="fixed bottom-20 lg:bottom-6 right-4 z-40 min-h-[48px] inline-flex items-center gap-2 rounded-full bg-emerald-700 hover:bg-emerald-800 text-white px-4 py-2.5 text-xs font-bold shadow-lg transition-transform hover:scale-[1.03] cursor-pointer"
      >
        <MessageCircleQuestion className="h-4 w-4 shrink-0" />
        <span className="hidden sm:inline">Asistente Flandes Joven</span>
        <span className="sm:hidden">Ayuda CMJ</span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Asistente Flandes Joven CMJ"
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-end sm:p-4 bg-slate-950/50 backdrop-blur-xs"
        >
          <div className="w-full sm:max-w-md h-[85vh] sm:h-[600px] rounded-t-3xl sm:rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 flex flex-col overflow-hidden shadow-2xl">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2 bg-emerald-700 text-white">
              <div className="flex items-center gap-2.5">
                <Bot className="h-5 w-5 shrink-0" />
                <div>
                  <h3 className="font-display text-sm font-extrabold">Flandes Joven · Guía CMJ</h3>
                  <p className="text-[11px] text-emerald-100">
                    Orientación juvenil y rutas del portal
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Cerrar asistente"
                className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl hover:bg-white/15 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="px-4 py-2.5 border-b border-slate-100 dark:border-slate-800 flex flex-wrap gap-1.5 bg-slate-50 dark:bg-slate-950/60">
              {SUGGESTED_QUESTIONS.map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => void askQuestion(q)}
                  className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-slate-700 dark:text-slate-200 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer"
                >
                  {q}
                </button>
              ))}
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${
                    msg.role === 'user' ? 'items-end' : 'items-start'
                  }`}
                >
                  <div
                    className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-sm leading-relaxed space-y-2 ${
                      msg.role === 'user'
                        ? 'bg-emerald-700 text-white'
                        : 'border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 text-slate-800 dark:text-slate-100'
                    }`}
                  >
                    {msg.role === 'assistant' && msg.source && (
                      <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider opacity-80">
                        {msg.source === 'gemini' ? (
                          <>
                            <Sparkles className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                            <span>Respuesta IA · CMJ Flandes</span>
                          </>
                        ) : (
                          <>
                            <WifiOff className="h-3 w-3 text-amber-600 dark:text-amber-400" />
                            <span>Modo Offline · Guía guardada</span>
                          </>
                        )}
                      </div>
                    )}
                    <p>{msg.text}</p>
                    {msg.suggestedSection && (
                      <button
                        type="button"
                        onClick={() => {
                          setOpen(false);
                          onNavigate(msg.suggestedSection!);
                        }}
                        className="inline-flex items-center gap-1 text-xs font-bold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                      >
                        {msg.suggestedLabel || 'Ir a sección'}
                        <ArrowRight className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                </div>
              ))}
              {loading && (
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Consultando guía CMJ Flandes...
                </p>
              )}
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void askQuestion(input);
              }}
              className="p-3 border-t border-slate-200 dark:border-slate-800 flex items-center gap-2 bg-white dark:bg-slate-900"
            >
              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Escribe tu pregunta juvenil..."
                className="flex-1 min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 text-sm"
              />
              <button
                type="submit"
                disabled={loading || !input.trim()}
                aria-label="Enviar pregunta"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white cursor-pointer"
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
