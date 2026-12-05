import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertCircle,
  KeyRound,
  Loader2,
  Lock,
  Mail,
  ShieldCheck,
  X,
} from 'lucide-react';
import {
  ApiRequestError,
  apiRequest,
  notifyAuthSync,
  setAuthTokenInMemory,
  type SessionUser,
} from '../lib/apiClient';
import type { Commission } from '../types/cmj';
import { BrandLogo } from './BrandLogo';
import { useToast } from './ToastProvider';
import { RegistrationWizard } from './auth/RegistrationWizard';
import { PasswordInput } from './ui/PasswordInput';

type AuthTab = 'login' | 'register' | 'activate' | 'help';

export function AuthModal({
  open,
  initialTab = 'login',
  currentUser,
  commissions = [],
  onClose,
  onAuthenticated,
  onSessionInitialSecret,
}: {
  open: boolean;
  initialTab?: 'login' | 'change_password';
  currentUser: SessionUser | null;
  commissions?: Commission[];
  onClose: () => void;
  onAuthenticated: (user: SessionUser) => void;
  onSessionInitialSecret?: (secret: string) => void;
}) {
  const { showToast } = useToast();
  const [tab, setTab] = useState<AuthTab>(
    initialTab === 'change_password' ? 'activate' : 'login'
  );
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [inviteCode, setInviteCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorHint, setErrorHint] = useState<string | null>(null);
  const [suggestActivate, setSuggestActivate] = useState(false);

  // Recuperación por correo (6 dígitos)
  const [recoveryStep, setRecoveryStep] = useState<'request' | 'verify'>('request');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [recoveryInfo, setRecoveryInfo] = useState<string | null>(null);
  const [recoveryPreviewCode, setRecoveryPreviewCode] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setTab(initialTab === 'change_password' ? 'activate' : 'login');
      setErrorMsg(null);
      setErrorHint(null);
      setSuggestActivate(false);
      setRecoveryStep('request');
      setRecoveryInfo(null);
      setRecoveryPreviewCode(null);
    }
  }, [open, initialTab]);

  const clearFeedback = () => {
    setErrorMsg(null);
    setErrorHint(null);
    setSuggestActivate(false);
    setRecoveryInfo(null);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();

    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail || !password) {
      setErrorMsg('Ingresa tu correo electrónico y contraseña.');
      return;
    }

    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: SessionUser }>('/api/auth/login', {
        method: 'POST',
        body: { email: normalizedEmail, password },
        skipRefresh: true,
      });

      setAuthTokenInMemory(res.token);
      notifyAuthSync('login');
      onSessionInitialSecret?.(password);
      onAuthenticated(res.user);
      showToast('Bienvenido al portal privado del CMJ Flandes', 'success');
      onClose();
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setErrorMsg(err.message);
        setErrorHint(err.hint || null);
        if (err.code === 'NEEDS_ACTIVATION_OR_WRONG_INITIAL' || err.status === 401) {
          setSuggestActivate(true);
        }
      } else {
        setErrorMsg('No fue posible iniciar sesión. Verifica tu conexión.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleActivateOrChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();

    if (!inviteCode.trim()) {
      setErrorMsg('Escribe el código de invitación institucional del CMJ.');
      return;
    }
    if (newPassword.length < 6) {
      setErrorMsg('La nueva contraseña debe tener al menos 6 caracteres.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg('La confirmación no coincide con la nueva contraseña.');
      return;
    }
    if (!currentUser && !email.trim()) {
      setErrorMsg('Ingresa tu correo electrónico registrado.');
      return;
    }

    setLoading(true);
    try {
      const res = await apiRequest<{ token: string; user: SessionUser }>('/api/auth/activate', {
        method: 'POST',
        body: {
          email: currentUser ? currentUser.email : email.trim().toLowerCase(),
          inviteCode: inviteCode.trim(),
          newPassword,
        },
        skipRefresh: true,
      });

      setAuthTokenInMemory(res.token);
      notifyAuthSync('login');
      onAuthenticated(res.user);
      showToast(
        currentUser ? 'Contraseña actualizada correctamente' : 'Cuenta activada e ingreso exitoso',
        'success'
      );
      setInviteCode('');
      setNewPassword('');
      setConfirmPassword('');
      onClose();
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setErrorMsg(err.message);
        setErrorHint(err.hint || null);
      } else {
        setErrorMsg('No fue posible completar el cambio de contraseña.');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleRequestResetCode = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    const cleanEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setErrorMsg('Ingresa tu correo electrónico registrado.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest<{ ok: boolean; message: string; previewCode?: string }>(
        '/api/auth/forgot-password',
        {
          method: 'POST',
          body: { email: cleanEmail },
          skipRefresh: true,
        }
      );
      setRecoveryStep('verify');
      setRecoveryInfo(res.message);
      setRecoveryPreviewCode(res.previewCode || null);
      showToast('Solicitud procesada. Revisa tu código de 6 dígitos.', 'success');
    } catch (err) {
      setErrorMsg(
        err instanceof ApiRequestError
          ? err.message
          : 'No se pudo enviar el código de recuperación.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleResetPasswordWithCode = async (e: React.FormEvent) => {
    e.preventDefault();
    clearFeedback();
    const cleanEmail = email.trim().toLowerCase();
    if (!/^\d{6}$/.test(recoveryCode.trim())) {
      setErrorMsg('Ingresa el código de 6 dígitos enviado a tu correo.');
      return;
    }
    if (newPassword.length < 8) {
      setErrorMsg('La nueva contraseña debe tener al menos 8 caracteres.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setErrorMsg('La confirmación no coincide con la nueva contraseña.');
      return;
    }
    setLoading(true);
    try {
      const res = await apiRequest<{ ok: boolean; token: string; user: SessionUser }>(
        '/api/auth/reset-password',
        {
          method: 'POST',
          body: {
            email: cleanEmail,
            code: recoveryCode.trim(),
            newPassword,
            confirmPassword,
          },
          skipRefresh: true,
        }
      );
      setAuthTokenInMemory(res.token);
      notifyAuthSync('login');
      onAuthenticated(res.user);
      showToast('Contraseña restablecida. Ya ingresaste al portal privado.', 'success');
      setRecoveryCode('');
      setNewPassword('');
      setConfirmPassword('');
      setRecoveryStep('request');
      setRecoveryPreviewCode(null);
      onClose();
    } catch (err) {
      setErrorMsg(
        err instanceof ApiRequestError
          ? err.message
          : 'No se pudo restablecer la contraseña.'
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-stretch sm:items-center justify-center bg-slate-950/70 backdrop-blur-sm p-0 sm:p-4 overflow-y-auto"
          onClick={onClose}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 12 }}
            transition={{ duration: 0.2 }}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-lg h-[100dvh] sm:h-auto sm:max-h-[92dvh] overflow-y-auto rounded-none sm:rounded-3xl border-0 sm:border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-7 pb-safe-bottom shadow-2xl my-0 sm:my-auto"
          >
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3 min-w-0">
                <BrandLogo variant="acta" size="sm" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    Portal Privado · CMJ Flandes
                  </p>
                  <h2 className="mt-0.5 text-xl font-bold text-slate-900 dark:text-white text-balance">
                    {tab === 'login'
                      ? 'Iniciar sesión'
                      : tab === 'register'
                      ? 'Registrarme como consejero'
                      : tab === 'activate'
                      ? currentUser
                        ? 'Cambiar mi contraseña'
                        : 'Activar / Cambiar clave'
                      : 'Recuperar acceso'}
                  </h2>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Cerrar ventana"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-1 rounded-xl bg-slate-100 dark:bg-slate-800/80 p-1">
              <button
                type="button"
                onClick={() => {
                  setTab('login');
                  clearFeedback();
                }}
                className={`rounded-lg py-2 px-1.5 text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  tab === 'login'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Iniciar sesión
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab('register');
                  clearFeedback();
                }}
                className={`rounded-lg py-2 px-1.5 text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  tab === 'register'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                Registrarme
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab('activate');
                  clearFeedback();
                }}
                className={`rounded-lg py-2 px-1.5 text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer truncate ${
                  tab === 'activate'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {currentUser ? 'Cambiar clave' : 'Activar clave'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setTab('help');
                  clearFeedback();
                }}
                className={`rounded-lg py-2 px-1.5 text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer truncate ${
                  tab === 'help'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                ¿Olvidaste clave?
              </button>
            </div>

            {errorMsg && (
              <div className="mt-4 rounded-2xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 p-3.5 text-xs text-rose-700 dark:text-rose-300 space-y-2">
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="font-semibold leading-relaxed">{errorMsg}</p>
                    {errorHint && <p className="text-[11px] opacity-95 leading-relaxed">{errorHint}</p>}
                  </div>
                </div>

                {suggestActivate && (
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setTab('activate');
                        clearFeedback();
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-blue-600 text-white px-3 py-1.5 text-[11px] font-semibold hover:bg-blue-700 cursor-pointer"
                    >
                      <KeyRound className="h-3.5 w-3.5" />
                      Usar código de invitación para asignar clave nueva
                    </button>
                  </div>
                )}
              </div>
            )}

            {tab === 'login' && (
              <form onSubmit={handleLogin} className="mt-5 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Correo electrónico registrado
                  </label>
                  <div className="relative">
                    <Mail className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="consejero@correo.com"
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-10 pr-4 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Contraseña
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setTab('activate');
                        clearFeedback();
                      }}
                      className="text-[11px] font-medium text-blue-600 dark:text-cyan-400 hover:underline cursor-pointer"
                    >
                      Cambiar con código institucional
                    </button>
                  </div>
                  <PasswordInput
                    required
                    autoComplete="current-password"
                    value={password}
                    onChange={setPassword}
                    placeholder="Ingresa tu contraseña"
                    ariaLabel="Contraseña"
                    leftIcon={<Lock className="h-4 w-4" />}
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--cmj-accent)] py-2.5 text-sm font-semibold text-[var(--cmj-accent-contrast)] hover:bg-[var(--cmj-accent-strong)] disabled:opacity-60 transition-colors cursor-pointer"
                >
                  {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                  {loading ? 'Validando acceso...' : 'Ingresar al portal privado'}
                </button>

                <p className="text-center text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                  Ingreso directo solo con correo y contraseña, sin verificación en dos pasos ni códigos SMS.
                </p>
              </form>
            )}

            {tab === 'register' && (
              <div className="mt-5">
                <RegistrationWizard
                  defaultAccountType="consejero"
                  commissions={commissions}
                  onCouncilorRegistered={(registeredEmail) => {
                    setEmail(registeredEmail);
                  }}
                  onCouncilorAuthenticated={(user) => {
                    onAuthenticated(user);
                    onClose();
                  }}
                  onSwitchToLogin={(registeredEmail) => {
                    if (registeredEmail) setEmail(registeredEmail);
                    setTab('login');
                    clearFeedback();
                  }}
                />
              </div>
            )}

            {tab === 'activate' && (
              <form onSubmit={handleActivateOrChangePassword} className="mt-5 space-y-3.5">
                {!currentUser && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                      Correo del consejero
                    </label>
                    <div className="relative">
                      <Mail className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="correo@ejemplo.com"
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-10 pr-4 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Código de invitación del CMJ
                  </label>
                  <PasswordInput
                    required
                    value={inviteCode}
                    onChange={setInviteCode}
                    placeholder="Escribe el código institucional"
                    ariaLabel="Código de invitación del CMJ"
                    leftIcon={<ShieldCheck className="h-4 w-4" />}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Nueva contraseña personal
                  </label>
                  <PasswordInput
                    required
                    minLength={6}
                    showStrength
                    value={newPassword}
                    onChange={setNewPassword}
                    placeholder="Mínimo 6 caracteres"
                    ariaLabel="Nueva contraseña personal"
                    leftIcon={<KeyRound className="h-4 w-4" />}
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                    Confirmar nueva contraseña
                  </label>
                  <PasswordInput
                    required
                    minLength={6}
                    value={confirmPassword}
                    onChange={setConfirmPassword}
                    placeholder="Repite tu contraseña"
                    ariaLabel="Confirmar nueva contraseña"
                    leftIcon={<KeyRound className="h-4 w-4" />}
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--cmj-accent)] py-2.5 text-sm font-semibold text-[var(--cmj-accent-contrast)] hover:bg-[var(--cmj-accent-strong)] disabled:opacity-60 transition-colors cursor-pointer"
                >
                  {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                  {loading
                    ? 'Guardando contraseña...'
                    : currentUser
                    ? 'Actualizar contraseña'
                    : 'Activar clave e ingresar'}
                </button>
              </form>
            )}

            {tab === 'help' && (
              <div className="mt-5 space-y-4">
                {recoveryInfo && (
                  <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 p-3.5 text-xs text-emerald-900 dark:text-emerald-200 space-y-1">
                    <p className="font-semibold">{recoveryInfo}</p>
                    {recoveryPreviewCode && (
                      <p className="text-[11px]">
                        Código de prueba (SMTP sin configurar):{' '}
                        <strong className="font-mono-num tracking-widest">{recoveryPreviewCode}</strong>
                      </p>
                    )}
                  </div>
                )}

                {recoveryStep === 'request' ? (
                  <form onSubmit={handleRequestResetCode} className="space-y-3.5">
                    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 p-3.5 text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                      <p className="font-bold text-slate-900 dark:text-white">
                        Recuperación de clave por correo electrónico
                      </p>
                      <p className="mt-1">
                        Ingresa tu correo de consejero y te enviaremos un código temporal de 6 dígitos válido por 20 minutos.
                      </p>
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                        Correo registrado
                      </label>
                      <div className="relative">
                        <Mail className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="email"
                          required
                          value={email}
                          onChange={(e) => setEmail(e.target.value)}
                          placeholder="consejero@correo.com"
                          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-10 pr-4 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                        />
                      </div>
                    </div>
                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--cmj-accent)] py-2.5 text-sm font-semibold text-[var(--cmj-accent-contrast)] hover:bg-[var(--cmj-accent-strong)] disabled:opacity-60 cursor-pointer"
                    >
                      {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />}
                      Enviar código de recuperación
                    </button>
                  </form>
                ) : (
                  <form onSubmit={handleResetPasswordWithCode} className="space-y-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Código de 6 dígitos
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={6}
                        value={recoveryCode}
                        onChange={(e) => setRecoveryCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                        placeholder="000000"
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-4 py-2.5 text-center text-base font-bold tracking-[0.35em] font-mono-num"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Nueva contraseña personal
                      </label>
                      <PasswordInput
                        required
                        minLength={8}
                        showStrength
                        value={newPassword}
                        onChange={setNewPassword}
                        placeholder="Mínimo 8 caracteres"
                        ariaLabel="Nueva contraseña personal"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                        Confirmar contraseña
                      </label>
                      <PasswordInput
                        required
                        minLength={8}
                        value={confirmPassword}
                        onChange={setConfirmPassword}
                        placeholder="Repite tu contraseña"
                        ariaLabel="Confirmar nueva contraseña"
                      />
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setRecoveryStep('request');
                          clearFeedback();
                        }}
                        className="min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 text-xs font-semibold cursor-pointer"
                      >
                        Reenviar
                      </button>
                      <button
                        type="submit"
                        disabled={loading}
                        className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--cmj-accent)] py-2.5 text-sm font-semibold text-[var(--cmj-accent-contrast)] hover:bg-[var(--cmj-accent-strong)] disabled:opacity-60 cursor-pointer"
                      >
                        {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <KeyRound className="h-4 w-4" />}
                        Guardar clave e ingresar
                      </button>
                    </div>
                  </form>
                )}

                <button
                  type="button"
                  onClick={() => {
                    setTab('activate');
                    clearFeedback();
                  }}
                  className="w-full text-center text-xs font-semibold text-blue-600 dark:text-cyan-400 hover:underline py-1 cursor-pointer"
                >
                  ¿Tu cuenta fue creada por Secretaría y tienes código institucional? Usa "Activar clave"
                </button>
              </div>
            )}
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
