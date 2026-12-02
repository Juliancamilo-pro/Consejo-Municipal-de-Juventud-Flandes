import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  KeyRound,
  Lock,
  MailCheck,
  X,
} from 'lucide-react';
import {
  CitizenApiError,
  citizenApiRequest,
  setCitizenAuthTokenInMemory,
} from '../../lib/citizenApiClient';
import type { CitizenAccount, CitizenPortalConfig } from '../../types/cmj';
import { BrandLogo } from '../BrandLogo';
import { useToast } from '../ToastProvider';
import { RegistrationWizard } from '../auth/RegistrationWizard';
import { PasswordInput } from '../ui/PasswordInput';

type AuthMode = 'login' | 'register' | 'verify' | 'forgot';

export function CitizenAuthModal({
  open,
  initialMode = 'login',
  portalConfig,
  onClose,
  onAuthenticated,
}: {
  open: boolean;
  initialMode?: 'login' | 'register';
  portalConfig?: Partial<CitizenPortalConfig> | null;
  onClose: () => void;
  onAuthenticated: (citizen: CitizenAccount) => void;
}) {
  const { showToast } = useToast();
  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [submitting, setSubmitting] = useState(false);

  // Login
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginStatusNote, setLoginStatusNote] = useState('');

  // Verificación de correo
  const [verifyEmail, setVerifyEmail] = useState('');
  const [verifyCode, setVerifyCode] = useState('');
  const [previewVerifyCode, setPreviewVerifyCode] = useState('');
  const [verifyDoneMsg, setVerifyDoneMsg] = useState('');

  // Recuperación de contraseña
  const [forgotStep, setForgotStep] = useState<'request' | 'reset'>('request');
  const [forgotEmail, setForgotEmail] = useState('');
  const [resetCode, setResetCode] = useState('');
  const [resetNewPwd, setResetNewPwd] = useState('');
  const [resetConfirmPwd, setResetConfirmPwd] = useState('');
  const [previewResetCode, setPreviewResetCode] = useState('');

  const doResetPasswordsMatch = !resetConfirmPwd || resetNewPwd === resetConfirmPwd;

  React.useEffect(() => {
    if (open) {
      setMode(initialMode);
      setLoginStatusNote('');
      setVerifyDoneMsg('');
    }
  }, [open, initialMode]);

  if (!open) return null;

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setLoginStatusNote('');
    try {
      const data = await citizenApiRequest<{ token: string; citizen: CitizenAccount }>(
        '/api/citizen/login',
        {
          method: 'POST',
          body: {
            email: loginEmail.trim(),
            password: loginPassword,
          },
        }
      );
      if (data.token) setCitizenAuthTokenInMemory(data.token);
      showToast(`¡Bienvenido(a), ${data.citizen.fullName}!`, 'success');
      onAuthenticated(data.citizen);
      onClose();
    } catch (err) {
      if (err instanceof CitizenApiError) {
        if (err.code === 'CITIZEN_EMAIL_UNVERIFIED' && err.email) {
          setVerifyEmail(err.email);
          setMode('verify');
          showToast(err.message, 'info');
        } else {
          setLoginStatusNote(err.message);
          showToast(err.message, 'error');
        }
      } else {
        showToast('No fue posible iniciar sesión.', 'error');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await citizenApiRequest<{
        ok: boolean;
        message: string;
        token?: string;
        citizen?: CitizenAccount;
      }>('/api/citizen/verify-email', {
        method: 'POST',
        body: { email: verifyEmail.trim(), code: verifyCode.trim() },
      });
      if (res.citizen) {
        if (res.token) setCitizenAuthTokenInMemory(res.token);
        showToast(res.message || '¡Bienvenido! Tu cuenta ya está activa.', 'success');
        onAuthenticated(res.citizen);
        onClose();
        return;
      }
      setVerifyDoneMsg(res.message);
      showToast('Correo verificado correctamente', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Código inválido.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResendVerification = async () => {
    if (!verifyEmail.trim()) return;
    setSubmitting(true);
    try {
      const res = await citizenApiRequest<{ previewCode?: string }>(
        '/api/citizen/resend-verification',
        {
          method: 'POST',
          body: { email: verifyEmail.trim() },
        }
      );
      if (res.previewCode) setPreviewVerifyCode(res.previewCode);
      showToast('Se envió un nuevo código de 6 dígitos a tu correo.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error reenviando código.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRequestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await citizenApiRequest<{ message: string; previewCode?: string }>(
        '/api/citizen/forgot-password',
        {
          method: 'POST',
          body: { email: forgotEmail.trim() },
        }
      );
      if (res.previewCode) setPreviewResetCode(res.previewCode);
      setForgotStep('reset');
      showToast(res.message, 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No fue posible enviar el código.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (resetNewPwd !== resetConfirmPwd) {
      showToast('Las contraseñas no coinciden.', 'error');
      return;
    }
    setSubmitting(true);
    try {
      const res = await citizenApiRequest<{ message: string }>('/api/citizen/reset-password', {
        method: 'POST',
        body: {
          email: forgotEmail.trim(),
          code: resetCode.trim(),
          newPassword: resetNewPwd,
          confirmPassword: resetConfirmPwd,
        },
      });
      showToast(res.message, 'success');
      setLoginEmail(forgotEmail.trim());
      setMode('login');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo cambiar la clave.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-stretch sm:items-center justify-center bg-slate-950/75 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-xl h-[100dvh] sm:h-auto sm:max-h-[92dvh] overflow-y-auto rounded-none sm:rounded-3xl border-0 sm:border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl"
      >
        <div className="h-1 w-full cmj-tricolor-hairline" />

        <div className="p-5 sm:p-7 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <BrandLogo size="sm" />
              <div>
                <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--cmj-accent)]">
                  Canal Ciudadano CMJ Flandes
                </p>
                <h3 className="text-lg font-extrabold text-slate-900 dark:text-white">
                  {mode === 'login'
                    ? 'Iniciar sesión como ciudadano'
                    : mode === 'register'
                    ? 'Crear cuenta de ciudadano'
                    : mode === 'verify'
                    ? 'Verifica tu correo electrónico'
                    : 'Recuperar contraseña'}
                </h3>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Cerrar ventana ciudadana"
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          <div className="flex gap-1.5 rounded-2xl bg-slate-100 dark:bg-slate-800/80 p-1">
            <button
              type="button"
              onClick={() => setMode('login')}
              className={`flex-1 min-h-[38px] rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                mode === 'login'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Iniciar sesión
            </button>
            <button
              type="button"
              onClick={() => setMode('register')}
              className={`flex-1 min-h-[38px] rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                mode === 'register'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              Crear cuenta
            </button>
          </div>

          {mode === 'login' && (
            <form onSubmit={handleLogin} className="space-y-4">
              {loginStatusNote && (
                <div className="rounded-2xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 p-3.5 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{loginStatusNote}</span>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Correo electrónico
                </label>
                <input
                  type="email"
                  required
                  value={loginEmail}
                  onChange={(e) => setLoginEmail(e.target.value)}
                  placeholder="tucorreo@ejemplo.com"
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Contraseña
                </label>
                <PasswordInput
                  required
                  value={loginPassword}
                  onChange={setLoginPassword}
                  placeholder="Tu contraseña"
                  ariaLabel="Contraseña"
                  autoComplete="current-password"
                />
              </div>

              <div className="flex items-center justify-between text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setForgotEmail(loginEmail);
                    setForgotStep('request');
                    setMode('forgot');
                  }}
                  className="font-semibold text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                >
                  ¿Olvidaste tu contraseña?
                </button>
                {portalConfig?.requireEmailVerification && (
                  <button
                    type="button"
                    onClick={() => {
                      setVerifyEmail(loginEmail);
                      setMode('verify');
                    }}
                    className="text-slate-500 hover:text-slate-700 dark:hover:text-slate-300 cursor-pointer"
                  >
                    Tengo un código de verificación
                  </button>
                )}
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--cmj-accent)] hover:bg-[var(--cmj-accent-strong)] px-5 py-2.5 text-sm font-bold text-[var(--cmj-accent-contrast)] disabled:opacity-60 cursor-pointer"
              >
                <Lock className="h-4 w-4" />
                {submitting ? 'Verificando...' : 'Ingresar a mi cuenta ciudadana'}
              </button>
            </form>
          )}

          {mode === 'register' && (
            <RegistrationWizard
              defaultAccountType="ciudadano"
              portalConfig={portalConfig}
              onCitizenAuthenticated={(citizen) => {
                onAuthenticated(citizen);
                onClose();
              }}
              onCitizenVerifyNeeded={(targetEmail, previewCode) => {
                setVerifyEmail(targetEmail);
                setPreviewVerifyCode(previewCode || '');
                setVerifyDoneMsg('');
                setMode('verify');
              }}
              onSwitchToLogin={(targetEmail) => {
                if (targetEmail) setLoginEmail(targetEmail);
                setMode('login');
              }}
            />
          )}

          {mode === 'verify' && (
            <div className="space-y-4">
              {verifyDoneMsg ? (
                <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 p-5 text-center space-y-3">
                  <CheckCircle2 className="h-10 w-10 text-emerald-600 mx-auto" />
                  <h4 className="text-sm font-extrabold text-emerald-900 dark:text-emerald-200">
                    ¡Correo verificado!
                  </h4>
                  <p className="text-xs text-emerald-800 dark:text-emerald-300 leading-relaxed">
                    {verifyDoneMsg}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setLoginEmail(verifyEmail);
                      setMode('login');
                    }}
                    className="min-h-[40px] rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800 cursor-pointer"
                  >
                    Ir a Iniciar sesión
                  </button>
                </div>
              ) : (
                <form onSubmit={handleVerifyCode} className="space-y-4">
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                    Enviamos un código de 6 dígitos a <strong>{verifyEmail || 'tu correo'}</strong>. Confírmalo para activar tu cuenta ciudadana de inmediato.
                  </p>
                  {previewVerifyCode && (
                    <div className="rounded-2xl border border-teal-300 dark:border-teal-800 bg-teal-50 dark:bg-teal-950/40 p-3 text-xs text-teal-900 dark:text-teal-200">
                      Modo prueba sin SMTP configurado — Tu código de verificación es:{' '}
                      <strong className="font-mono text-sm tracking-widest">
                        {previewVerifyCode}
                      </strong>
                    </div>
                  )}
                  <div>
                    <label className="block text-xs font-semibold mb-1">Correo electrónico</label>
                    <input
                      type="email"
                      required
                      value={verifyEmail}
                      onChange={(e) => setVerifyEmail(e.target.value)}
                      className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Código de 6 dígitos</label>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={6}
                      required
                      value={verifyCode}
                      onChange={(e) => setVerifyCode(e.target.value.replace(/\D/g, ''))}
                      placeholder="123456"
                      className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-center font-mono text-lg tracking-[0.25em] font-bold"
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={handleResendVerification}
                      disabled={submitting}
                      className="text-xs font-semibold text-teal-700 dark:text-teal-400 hover:underline cursor-pointer"
                    >
                      Reenviar código
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="min-h-[42px] inline-flex items-center gap-2 rounded-xl bg-teal-700 px-5 py-2 text-xs font-bold text-white hover:bg-teal-800 disabled:opacity-60 cursor-pointer"
                    >
                      <MailCheck className="h-4 w-4" />
                      {submitting ? 'Verificando...' : 'Confirmar correo'}
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {mode === 'forgot' && (
            <div className="space-y-4">
              {forgotStep === 'request' ? (
                <form onSubmit={handleRequestReset} className="space-y-4">
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Ingresa tu correo electrónico ciudadano y te enviaremos un código de 6 dígitos para crear una nueva contraseña.
                  </p>
                  <input
                    type="email"
                    required
                    value={forgotEmail}
                    onChange={(e) => setForgotEmail(e.target.value)}
                    placeholder="tucorreo@ejemplo.com"
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm"
                  />
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--cmj-accent)] hover:bg-[var(--cmj-accent-strong)] px-5 py-2.5 text-sm font-bold text-[var(--cmj-accent-contrast)] disabled:opacity-60 cursor-pointer"
                  >
                    <KeyRound className="h-4 w-4" />
                    {submitting ? 'Enviando...' : 'Enviar código de recuperación'}
                  </button>
                </form>
              ) : (
                <form onSubmit={handleResetPassword} className="space-y-3.5">
                  {previewResetCode && (
                    <div className="rounded-2xl border border-teal-300 bg-teal-50 dark:bg-teal-950/40 p-3 text-xs">
                      Modo prueba — Código de recuperación:{' '}
                      <strong className="font-mono text-sm">{previewResetCode}</strong>
                    </div>
                  )}
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={resetCode}
                    onChange={(e) => setResetCode(e.target.value.replace(/\D/g, ''))}
                    placeholder="Código de 6 dígitos"
                    className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-center font-mono text-base font-bold"
                  />
                  <PasswordInput
                    required
                    showStrength
                    value={resetNewPwd}
                    onChange={setResetNewPwd}
                    placeholder="Nueva contraseña (mín. 8 chars, Mayús, minús, número)"
                    ariaLabel="Nueva contraseña"
                    autoComplete="new-password"
                  />
                  <PasswordInput
                    required
                    value={resetConfirmPwd}
                    onChange={setResetConfirmPwd}
                    placeholder="Confirmar nueva contraseña"
                    ariaLabel="Confirmar nueva contraseña"
                    autoComplete="new-password"
                  />
                  {!doResetPasswordsMatch && (
                    <p className="text-[11px] font-medium text-rose-600 dark:text-rose-400">
                      Las contraseñas no coinciden.
                    </p>
                  )}
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full min-h-[44px] rounded-xl bg-[var(--cmj-accent)] hover:bg-[var(--cmj-accent-strong)] px-5 py-2.5 text-sm font-bold text-[var(--cmj-accent-contrast)] disabled:opacity-60 cursor-pointer"
                  >
                    {submitting ? 'Guardando...' : 'Actualizar contraseña'}
                  </button>
                </form>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
