import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { Heart, Lock, UserCheck, X } from 'lucide-react';
import { ApiRequestError } from '../../lib/apiClient';
import { publicActorRequest } from '../../lib/publicActorApi';
import type { HeartToggleResponse } from '../../types/cmj';
import { useToast } from '../ToastProvider';

const HEART_PARTICLES = [
  { id: 1, x: -16, y: -22, delay: 0 },
  { id: 2, x: 14, y: -24, delay: 0.05 },
  { id: 3, x: -6, y: -30, delay: 0.09 },
  { id: 4, x: 20, y: -14, delay: 0.12 },
];

export interface ActaHeartResponse {
  ok: boolean;
  actaId: string;
  hearted: boolean;
  count: number;
}

export function HeartButton({
  targetType,
  targetId,
  targetName,
  count,
  hearted,
  isSelf = false,
  canInteract = true,
  variant = 'compact',
  onToggleResult,
  onOpenCitizenAuth,
  onOpenAuth,
  onRequireAuth,
}: {
  targetType: 'councilor' | 'acta';
  targetId: string;
  targetName: string;
  count: number;
  hearted: boolean;
  isSelf?: boolean;
  canInteract?: boolean;
  variant?: 'compact' | 'full';
  onToggleResult?: (res: { targetId: string; hearted: boolean; count: number }) => void;
  onOpenCitizenAuth?: (mode: 'login' | 'register') => void;
  onOpenAuth?: () => void;
  onRequireAuth?: () => void;
}) {
  const { showToast } = useToast();
  const prefersReducedMotion = useReducedMotion();
  const [optimisticHearted, setOptimisticHearted] = useState(hearted);
  const [optimisticCount, setOptimisticCount] = useState(count);
  const [submitting, setSubmitting] = useState(false);
  const [burstKey, setBurstKey] = useState(0);
  const [showAuthPrompt, setShowAuthPrompt] = useState(false);

  useEffect(() => {
    if (!submitting) {
      setOptimisticHearted(hearted);
      setOptimisticCount(count);
    }
  }, [hearted, count, submitting]);

  const promptAuth = () => {
    if (onOpenCitizenAuth || onOpenAuth) {
      setShowAuthPrompt(true);
    } else if (onRequireAuth) {
      onRequireAuth();
    } else {
      showToast(
        'Inicia sesión con tu cuenta de Ciudadano o Consejero para dar tu corazón de apoyo.',
        'info'
      );
    }
  };

  const handleToggle = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (submitting) return;
    if (isSelf) {
      showToast('No puedes enviarte un corazón de apoyo a ti mismo.', 'info');
      return;
    }
    if (!canInteract) {
      promptAuth();
      return;
    }

    const prevHearted = optimisticHearted;
    const prevCount = optimisticCount;
    const nextHearted = !prevHearted;
    const nextCount = Math.max(0, prevCount + (nextHearted ? 1 : -1));

    setOptimisticHearted(nextHearted);
    setOptimisticCount(nextCount);
    if (nextHearted && !prefersReducedMotion) {
      setBurstKey((k) => k + 1);
    }
    setSubmitting(true);

    try {
      const endpoint =
        targetType === 'acta'
          ? `/api/public/actas/${encodeURIComponent(targetId)}/heart`
          : `/api/public/councilors/${encodeURIComponent(targetId)}/heart`;

      const res = await publicActorRequest<{ ok: boolean; hearted: boolean; count: number }>(
        endpoint,
        { method: 'POST' }
      );
      setOptimisticHearted(res.hearted);
      setOptimisticCount(res.count);
      setShowAuthPrompt(false);
      onToggleResult?.({ targetId, hearted: res.hearted, count: res.count });
    } catch (err) {
      setOptimisticHearted(prevHearted);
      setOptimisticCount(prevCount);
      if (err instanceof ApiRequestError && (err.status === 401 || err.code === 'AUTH_REQUIRED')) {
        promptAuth();
      } else {
        const msg =
          err instanceof ApiRequestError ? err.message : 'No se pudo registrar tu apoyo.';
        showToast(msg, 'error');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const authPromptPopover = showAuthPrompt && (
    <div
      onClick={(e) => e.stopPropagation()}
      className="absolute left-0 top-full mt-2 z-30 w-64 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 shadow-xl space-y-2.5 text-left"
    >
      <div className="flex items-start justify-between gap-2">
        <p className="text-[11px] font-semibold text-slate-700 dark:text-slate-200 leading-snug">
          Inicia sesión con tu cuenta para apoyar con tu corazón:
        </p>
        <button
          type="button"
          onClick={() => setShowAuthPrompt(false)}
          aria-label="Cerrar aviso"
          className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>
      <div className="flex flex-col gap-1.5">
        {onOpenCitizenAuth && (
          <button
            type="button"
            onClick={() => {
              setShowAuthPrompt(false);
              onOpenCitizenAuth('login');
            }}
            className="min-h-[36px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-3 py-1.5 text-[11px] font-bold text-white cursor-pointer"
          >
            <UserCheck className="h-3.5 w-3.5" />
            Ingresar como Ciudadano
          </button>
        )}
        {onOpenAuth && (
          <button
            type="button"
            onClick={() => {
              setShowAuthPrompt(false);
              onOpenAuth();
            }}
            className="min-h-[36px] inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 px-3 py-1.5 text-[11px] font-semibold text-slate-800 dark:text-slate-100 cursor-pointer"
          >
            <Lock className="h-3.5 w-3.5" />
            Acceso Consejeros
          </button>
        )}
      </div>
    </div>
  );

  if (variant === 'full') {
    return (
      <div className="relative inline-flex items-center">
        <button
          type="button"
          onClick={handleToggle}
          disabled={submitting || isSelf}
          aria-pressed={optimisticHearted}
          aria-label={
            isSelf
              ? `Apoyo ciudadano recibido: ${optimisticCount}`
              : optimisticHearted
                ? `Quitar corazón de apoyo a ${targetName}. Total actual: ${optimisticCount}`
                : `Enviar corazón de apoyo a ${targetName}. Total actual: ${optimisticCount}`
          }
          title={
            isSelf
              ? 'Tu perfil público'
              : optimisticHearted
                ? 'Quitar tu corazón'
                : 'Apoyar con corazón'
          }
          className={`relative min-h-[40px] inline-flex items-center gap-2 rounded-2xl px-4 py-2 text-xs font-bold transition-all cursor-pointer disabled:opacity-65 disabled:cursor-not-allowed ${
            optimisticHearted
              ? 'bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-300 dark:border-rose-700/80 shadow-sm'
              : 'bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:border-rose-300 dark:hover:border-rose-700 hover:text-rose-600 dark:hover:text-rose-300'
          }`}
        >
          <motion.span
            animate={
              optimisticHearted && !prefersReducedMotion
                ? { scale: [1, 1.28, 0.95, 1.08, 1] }
                : { scale: 1 }
            }
            transition={{ duration: 0.42, ease: [0.22, 1, 0.36, 1] }}
            className="inline-flex items-center justify-center"
          >
            <Heart
              className={`h-4 w-4 transition-colors ${
                optimisticHearted ? 'fill-rose-500 text-rose-500' : 'text-current'
              }`}
            />
          </motion.span>
          <span>
            {isSelf
              ? 'Tu perfil'
              : optimisticHearted
                ? 'Ya diste tu corazón'
                : 'Apoyar con corazón'}
          </span>
          <span
            className={`font-mono-num rounded-lg px-2 py-0.5 text-[11px] font-extrabold ${
              optimisticHearted
                ? 'bg-rose-500/15 text-rose-700 dark:text-rose-200'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
            }`}
          >
            {optimisticCount}
          </span>
        </button>

        <AnimatePresence>
          {burstKey > 0 && !prefersReducedMotion && (
            <div key={burstKey} aria-hidden="true" className="pointer-events-none absolute left-5 top-1">
              {HEART_PARTICLES.map((p) => (
                <motion.span
                  key={p.id}
                  initial={{ opacity: 0.95, x: 0, y: 0, scale: 0.6 }}
                  animate={{ opacity: 0, x: p.x, y: p.y, scale: 1.1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.65, delay: p.delay, ease: 'easeOut' }}
                  className="absolute text-rose-500"
                >
                  <Heart className="h-3 w-3 fill-rose-500" />
                </motion.span>
              ))}
            </div>
          )}
        </AnimatePresence>

        {authPromptPopover}
      </div>
    );
  }

  return (
    <div className="relative inline-flex items-center">
      <button
        type="button"
        onClick={handleToggle}
        disabled={submitting || isSelf}
        aria-pressed={optimisticHearted}
        aria-label={
          isSelf
            ? `Apoyos ciudadanos: ${optimisticCount}`
            : optimisticHearted
              ? `Ya diste tu corazón a ${targetName} (${optimisticCount})`
              : `Dar corazón de apoyo a ${targetName} (${optimisticCount})`
        }
        title={
          isSelf
            ? 'Tu perfil'
            : optimisticHearted
              ? 'Ya diste tu corazón (clic para quitar)'
              : 'Enviar corazón de apoyo'
        }
        className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition-all cursor-pointer disabled:opacity-65 disabled:cursor-not-allowed ${
          optimisticHearted
            ? 'bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800/80'
            : 'bg-slate-100/90 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border border-slate-200/80 dark:border-slate-700/80 hover:border-rose-300 dark:hover:border-rose-700 hover:text-rose-600 dark:hover:text-rose-300'
        }`}
      >
        <motion.span
          animate={
            optimisticHearted && !prefersReducedMotion
              ? { scale: [1, 1.32, 0.92, 1] }
              : { scale: 1 }
          }
          transition={{ duration: 0.38 }}
          className="inline-flex items-center justify-center"
        >
          <Heart
            className={`h-3.5 w-3.5 ${
              optimisticHearted ? 'fill-rose-500 text-rose-500' : 'text-current'
            }`}
          />
        </motion.span>
        <span className="font-mono-num font-bold">{optimisticCount}</span>
      </button>

      <AnimatePresence>
        {burstKey > 0 && !prefersReducedMotion && (
          <div key={burstKey} aria-hidden="true" className="pointer-events-none absolute left-3 top-0">
            {HEART_PARTICLES.map((p) => (
              <motion.span
                key={p.id}
                initial={{ opacity: 0.95, x: 0, y: 0, scale: 0.55 }}
                animate={{ opacity: 0, x: p.x, y: p.y, scale: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.6, delay: p.delay, ease: 'easeOut' }}
                className="absolute text-rose-500"
              >
                <Heart className="h-2.5 w-2.5 fill-rose-500" />
              </motion.span>
            ))}
          </div>
        )}
      </AnimatePresence>

      {authPromptPopover}
    </div>
  );
}

export function HeartSupportButton({
  councilorUid,
  councilorName,
  count,
  hearted,
  isSelf = false,
  canInteract = true,
  variant = 'compact',
  onToggleResult,
  onOpenCitizenAuth,
  onOpenAuth,
  onRequireAuth,
}: {
  councilorUid: string;
  councilorName: string;
  count: number;
  hearted: boolean;
  isSelf?: boolean;
  canInteract?: boolean;
  variant?: 'compact' | 'full';
  onToggleResult?: (res: HeartToggleResponse) => void;
  onOpenCitizenAuth?: (mode: 'login' | 'register') => void;
  onOpenAuth?: () => void;
  onRequireAuth?: () => void;
}) {
  return (
    <HeartButton
      targetType="councilor"
      targetId={councilorUid}
      targetName={councilorName}
      count={count}
      hearted={hearted}
      isSelf={isSelf}
      canInteract={canInteract}
      variant={variant}
      onOpenCitizenAuth={onOpenCitizenAuth}
      onOpenAuth={onOpenAuth}
      onRequireAuth={onRequireAuth}
      onToggleResult={(res) =>
        onToggleResult?.({
          ok: true,
          councilorUid: res.targetId,
          hearted: res.hearted,
          count: res.count,
        })
      }
    />
  );
}
