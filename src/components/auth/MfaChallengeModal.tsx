import React, { useEffect, useMemo, useState } from 'react';
import type { MultiFactorInfo, MultiFactorResolver, User } from 'firebase/auth';
import { AlertCircle, KeyRound, Loader2, ShieldCheck, X } from 'lucide-react';
import { completeMfaTotpSignIn } from '../../lib/googleWorkspaceAuth';

interface MfaChallengeModalProps {
  open: boolean;
  resolver: MultiFactorResolver | null;
  loginHintEmail?: string;
  onSuccess: (user: User, accessToken: string) => void;
  onClose: () => void;
}

export function MfaChallengeModal({
  open,
  resolver,
  loginHintEmail,
  onSuccess,
  onClose,
}: MfaChallengeModalProps) {
  const totpHints: MultiFactorInfo[] = useMemo(
    () => (resolver?.hints || []).filter((h) => h.factorId === 'totp'),
    [resolver]
  );
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [verifying, setVerifying] = useState(false);
  const [code, setCode] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const selectedHint = totpHints[selectedIndex] || totpHints[0] || null;

  useEffect(() => {
    if (!open) {
      setCode('');
      setErrorMsg(null);
      setSelectedIndex(0);
    }
  }, [open]);

  const handleVerifySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resolver || !selectedHint) {
      setErrorMsg('No se encontró una aplicación autenticadora activa para esta cuenta.');
      return;
    }
    const cleanCode = code.replace(/\D/g, '').slice(0, 6);
    if (cleanCode.length !== 6) {
      setErrorMsg('Ingresa los 6 dígitos generados por tu aplicación autenticadora.');
      return;
    }

    setErrorMsg(null);
    setVerifying(true);
    try {
      const res = await completeMfaTotpSignIn({
        resolver,
        hintUid: selectedHint.uid,
        code: cleanCode,
        loginHintEmail,
      });
      onSuccess(res.user, res.accessToken);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'El código ingresado es inválido o ha expirado.'
      );
    } finally {
      setVerifying(false);
    }
  };

  if (!open || !resolver) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Verificación con aplicación autenticadora"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs"
    >
      <div className="w-full max-w-md rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5 shadow-2xl">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="h-10 w-10 rounded-2xl bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
                Verificación en dos pasos
              </h3>
              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed mt-0.5">
                Esta cuenta tiene activada de forma voluntaria una aplicación autenticadora. Digita el código de 6 dígitos para continuar.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar verificación"
            className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {totpHints.length > 1 && (
          <div className="space-y-1.5">
            <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
              Selecciona tu aplicación autenticadora
            </label>
            <div className="grid grid-cols-1 gap-2">
              {totpHints.map((hint, idx) => {
                const active = idx === selectedIndex;
                return (
                  <button
                    key={hint.uid}
                    type="button"
                    onClick={() => {
                      setSelectedIndex(idx);
                      setCode('');
                      setErrorMsg(null);
                    }}
                    className={`w-full text-left rounded-xl border px-3.5 py-2.5 text-xs font-semibold flex items-center gap-2 cursor-pointer ${
                      active
                        ? 'border-emerald-600 bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200'
                        : 'border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                    }`}
                  >
                    <KeyRound className="h-4 w-4 shrink-0" />
                    <span>{hint.displayName || 'App autenticadora (TOTP)'}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {errorMsg && (
          <div className="rounded-2xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
            <span className="leading-relaxed font-medium">{errorMsg}</span>
          </div>
        )}

        {selectedHint ? (
          <>
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4 text-xs text-slate-700 dark:text-slate-300">
              <p className="font-bold text-slate-900 dark:text-white">
                {selectedHint.displayName || 'Google Authenticator / Authy'}
              </p>
              <p className="mt-1 leading-relaxed">
                Abre tu aplicación autenticadora e ingresa el código vigente de 6 dígitos.
              </p>
            </div>

            <form onSubmit={handleVerifySubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                  Código de 6 dígitos
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  required
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                  placeholder="000000"
                  className="w-full min-h-[48px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-4 text-center text-lg font-extrabold tracking-[0.4em] font-mono-num text-slate-900 dark:text-white"
                />
              </div>

              <div className="flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  disabled={verifying}
                  onClick={onClose}
                  className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={verifying}
                  className="flex-1 min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 px-4 text-xs font-bold text-white cursor-pointer"
                >
                  {verifying && <Loader2 className="h-4 w-4 animate-spin" />}
                  {verifying ? 'Verificando código...' : 'Confirmar e ingresar'}
                </button>
              </div>
            </form>
          </>
        ) : (
          <div className="space-y-4">
            <div className="rounded-2xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/40 p-4 text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
              Tu cuenta tiene configurado un segundo factor externo que no usa aplicación autenticadora. Puedes administrarlo desde tu cuenta de Google o usar una app autenticadora desde Mi seguridad.
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Cerrar
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
