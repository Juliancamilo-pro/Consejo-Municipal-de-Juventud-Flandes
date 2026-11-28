import React, { useCallback, useEffect, useRef, useState } from 'react';
import { RefreshCw, ShieldCheck } from 'lucide-react';
import { citizenApiRequest } from '../../lib/citizenApiClient';

export interface CaptchaChallengeData {
  mode: 'turnstile' | 'builtin';
  turnstileSiteKey?: string;
  token: string;
  question: string;
  svgDataUri: string;
  expiresInSec: number;
}

export interface CaptchaSubmissionState {
  captchaToken: string;
  captchaAnswer: string;
  turnstileResponse: string;
  honeypot: string;
}

declare global {
  interface Window {
    turnstile?: {
      render: (
        el: HTMLElement,
        opts: {
          sitekey: string;
          callback: (token: string) => void;
          'expired-callback'?: () => void;
          theme?: 'light' | 'dark' | 'auto';
        }
      ) => string;
      reset?: (widgetId: string) => void;
    };
  }
}

export function CaptchaWidget({
  refreshSignal = 0,
  onChange,
}: {
  refreshSignal?: number;
  onChange: (state: CaptchaSubmissionState) => void;
}) {
  const [challenge, setChallenge] = useState<CaptchaChallengeData | null>(null);
  const [answer, setAnswer] = useState('');
  const [turnstileToken, setTurnstileToken] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [loading, setLoading] = useState(false);
  const turnstileRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);

  const loadChallenge = useCallback(async () => {
    setLoading(true);
    setAnswer('');
    setTurnstileToken('');
    try {
      const data = await citizenApiRequest<CaptchaChallengeData>('/api/public/captcha');
      setChallenge(data);
    } catch {
      setChallenge(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadChallenge();
  }, [loadChallenge, refreshSignal]);

  useEffect(() => {
    onChange({
      captchaToken: challenge?.token || '',
      captchaAnswer: answer.trim(),
      turnstileResponse: turnstileToken,
      honeypot,
    });
  }, [challenge?.token, answer, turnstileToken, honeypot, onChange]);

  useEffect(() => {
    if (!challenge || challenge.mode !== 'turnstile' || !challenge.turnstileSiteKey) return;
    const siteKey = challenge.turnstileSiteKey;
    const mountTurnstile = () => {
      if (!turnstileRef.current || !window.turnstile) return;
      turnstileRef.current.innerHTML = '';
      widgetIdRef.current = window.turnstile.render(turnstileRef.current, {
        sitekey: siteKey,
        theme: 'auto',
        callback: (tok) => setTurnstileToken(tok),
        'expired-callback': () => setTurnstileToken(''),
      });
    };

    if (window.turnstile) {
      mountTurnstile();
      return;
    }

    const existingScript = document.querySelector('script[data-cmj-turnstile="1"]');
    if (!existingScript) {
      const script = document.createElement('script');
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      script.async = true;
      script.defer = true;
      script.dataset.cmjTurnstile = '1';
      script.onload = mountTurnstile;
      document.head.appendChild(script);
    }
  }, [challenge]);

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50/90 dark:bg-slate-950/70 p-3.5 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 dark:text-slate-200">
          <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          Verificación humana (anti-spam)
        </span>
        <button
          type="button"
          onClick={() => void loadChallenge()}
          disabled={loading}
          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer"
        >
          <RefreshCw className={`h-3 w-3 ${loading ? 'animate-spin' : ''}`} />
          Nuevo reto
        </button>
      </div>

      {/* Campo trampa oculto para bots */}
      <div className="hidden" aria-hidden="true">
        <label htmlFor="cmj_hp_website">No llenar este campo</label>
        <input
          id="cmj_hp_website"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          value={honeypot}
          onChange={(e) => setHoneypot(e.target.value)}
        />
      </div>

      {challenge?.mode === 'turnstile' && challenge.turnstileSiteKey ? (
        <div ref={turnstileRef} className="min-h-[65px]" />
      ) : (
        <div className="flex flex-wrap items-center gap-3">
          {challenge?.svgDataUri ? (
            <img
              src={challenge.svgDataUri}
              alt={challenge.question}
              className="h-11 rounded-xl border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50 select-none"
            />
          ) : (
            <div className="h-11 w-44 rounded-xl bg-slate-200 dark:bg-slate-800 animate-pulse" />
          )}
          <div className="flex-1 min-w-[140px]">
            <input
              type="text"
              inputMode="numeric"
              required
              value={answer}
              onChange={(e) => setAnswer(e.target.value.replace(/[^\d-]/g, ''))}
              placeholder="Escribe el resultado"
              aria-label={challenge?.question || 'Resultado de verificación'}
              className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-semibold"
            />
          </div>
        </div>
      )}
    </div>
  );
}
