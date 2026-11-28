import React, { useCallback, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  MailCheck,
  ShieldCheck,
  UserPlus,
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
import { CaptchaWidget, type CaptchaSubmissionState } from './CaptchaWidget';

type AuthMode = 'login' | 'register' | 'verify' | 'forgot';

function passwordStrengthScore(pwd: string): { label: string; color: string; pct: number } {
  if (!pwd) return { label: 'Sin clave', color: 'bg-slate-200', pct: 0 };
  let score = 0;
  if (pwd.length >= 8) score += 1;
  if (/[a-z]/.test(pwd)) score += 1;
  if (/[A-Z]/.test(pwd)) score += 1;
  if (/\d/.test(pwd)) score += 1;
  if (/[^A-Za-z0-9]/.test(pwd)) score += 1;

  if (score <= 2) return { label: 'Débil', color: 'bg-rose-500', pct: 33 };
  if (score <= 3) return { label: 'Media', color: 'bg-amber-500', pct: 66 };
  return { label: 'Segura', color: 'bg-emerald-600', pct: 100 };
}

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
  const [showPwd, setShowPwd] = useState(false);
  const [showLegalDetails, setShowLegalDetails] = useState(false);
  const [captchaSignal, setCaptchaSignal] = useState(0);
  const [captchaState, setCaptchaState] = useState<CaptchaSubmissionState>({
    captchaToken: '',
    captchaAnswer: '',
    turnstileResponse: '',
    honeypot: '',
  });

  // Login
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginStatusNote, setLoginStatusNote] = useState('');

  // Registro
  const [fullName, setFullName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');
  const [occupation, setOccupation] = useState('');
  const [neighborhoodOrSchool, setNeighborhoodOrSchool] = useState('');
  const [phone, setPhone] = useState('');
  const [photoBase64, setPhotoBase64] = useState('');
  const [photoMimeType, setPhotoMimeType] = useState('');
  const [photoPreview, setPhotoPreview] = useState('');
  const [isMinor, setIsMinor] = useState(false);
  const [guardianName, setGuardianName] = useState('');
  const [guardianPhoneOrId, setGuardianPhoneOrId] = useState('');
  const [guardianAuthorized, setGuardianAuthorized] = useState(false);
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [acceptedDataPolicy, setAcceptedDataPolicy] = useState(false);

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

  React.useEffect(() => {
    if (open) {
      setMode(initialMode);
      setLoginStatusNote('');
      setVerifyDoneMsg('');
    }
  }, [open, initialMode]);

  const handleCaptchaChange = useCallback((state: CaptchaSubmissionState) => {
    setCaptchaState(state);
  }, []);

  if (!open) return null;

  const strength = passwordStrengthScore(regPassword);

  const handlePhotoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      showToast('Usa una imagen JPG, PNG o WebP', 'error');
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      showToast('La foto debe pesar máximo 2 MB', 'error');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result || '');
      setPhotoBase64(res);
      setPhotoMimeType(file.type);
      setPhotoPreview(res);
    };
    reader.readAsDataURL(file);
  };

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

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    if (regPassword !== regConfirmPassword) {
      showToast('Las contraseñas no coinciden.', 'error');
      return;
    }
    if (!acceptedTerms || !acceptedDataPolicy) {
      showToast('Debes aceptar los términos y la autorización de datos (Ley 1581).', 'error');
      return;
    }
    if (isMinor && (!guardianName.trim() || !guardianPhoneOrId.trim() || !guardianAuthorized)) {
      showToast(
        'Para menores de edad es obligatorio ingresar y autorizar los datos del acudiente.',
        'error'
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await citizenApiRequest<{
        ok: boolean;
        email: string;
        previewCode?: string;
        previewNote?: string;
      }>('/api/citizen/register', {
        method: 'POST',
        body: {
          fullName: fullName.trim(),
          email: regEmail.trim(),
          password: regPassword,
          confirmPassword: regConfirmPassword,
          occupation: occupation.trim(),
          neighborhoodOrSchool: neighborhoodOrSchool.trim(),
          phone: phone.trim(),
          photoBase64: photoBase64 || undefined,
          photoMimeType: photoMimeType || undefined,
          isMinor,
          guardianName: guardianName.trim(),
          guardianPhoneOrId: guardianPhoneOrId.trim(),
          guardianAuthorized,
          acceptedTerms,
          acceptedDataPolicy,
          ...captchaState,
        },
      });
      setVerifyEmail(res.email || regEmail.trim());
      setPreviewVerifyCode(res.previewCode || '');
      setVerifyDoneMsg('');
      setMode('verify');
      showToast('Revisa tu correo para verificar el código de 6 dígitos.', 'success');
    } catch (err) {
      setCaptchaSignal((n) => n + 1);
      showToast(
        err instanceof Error ? err.message : 'No fue posible completar tu registro.',
        'error'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await citizenApiRequest<{ ok: boolean; message: string }>(
        '/api/citizen/verify-email',
        {
          method: 'POST',
          body: { email: verifyEmail.trim(), code: verifyCode.trim() },
        }
      );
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
                <p className="text-[11px] font-bold uppercase tracking-wider text-teal-700 dark:text-teal-400">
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
                <div className="relative">
                  <input
                    type={showPwd ? 'text' : 'password'}
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="Tu contraseña"
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 pr-11 py-2 text-sm"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPwd((v) => !v)}
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showPwd ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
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
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 hover:bg-teal-800 px-5 py-2.5 text-sm font-bold text-white disabled:opacity-60 cursor-pointer"
              >
                <Lock className="h-4 w-4" />
                {submitting ? 'Verificando...' : 'Ingresar a mi cuenta ciudadana'}
              </button>
            </form>
          )}

          {mode === 'register' && (
            <form onSubmit={handleRegister} className="space-y-4">
              {/* Foto opcional */}
              <div className="flex items-center gap-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5">
                {photoPreview ? (
                  <img
                    src={photoPreview}
                    alt="Vista previa"
                    className="h-14 w-14 rounded-2xl object-cover border border-teal-300"
                  />
                ) : (
                  <div className="h-14 w-14 rounded-2xl bg-teal-100 dark:bg-teal-950 flex items-center justify-center text-teal-700 dark:text-teal-400">
                    <Camera className="h-5 w-5" />
                  </div>
                )}
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                    Foto de perfil (opcional y privada)
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Solo visible para ti, la Mesa Directiva y el consejero que atienda tu caso.
                  </p>
                  <label className="mt-1.5 inline-flex items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1 text-[11px] font-semibold cursor-pointer hover:bg-slate-50">
                    <Camera className="h-3 w-3" />
                    {photoPreview ? 'Cambiar foto' : 'Subir foto'}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handlePhotoSelect}
                      className="sr-only"
                    />
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold mb-1">Nombre completo *</label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Nombres y apellidos"
                    className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Correo electrónico *</label>
                  <input
                    type="email"
                    required
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    placeholder="nombre@correo.com"
                    className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold mb-1">Cargo u ocupación *</label>
                  <input
                    type="text"
                    required
                    value={occupation}
                    onChange={(e) => setOccupation(e.target.value)}
                    placeholder="Ej: Estudiante, líder juvenil, deportista..."
                    className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Barrio / vereda o institución *
                  </label>
                  <input
                    type="text"
                    required
                    value={neighborhoodOrSchool}
                    onChange={(e) => setNeighborhoodOrSchool(e.target.value)}
                    placeholder="Ej: Barrio La Paz / I.E. Jorge Eliécer Gaitán"
                    className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold mb-1">Teléfono / WhatsApp (opcional)</label>
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="300 000 0000"
                    className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
                <div className="flex items-end pb-1">
                  <label className="flex items-center gap-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2.5 w-full cursor-pointer">
                    <input
                      type="checkbox"
                      checked={isMinor}
                      onChange={(e) => setIsMinor(e.target.checked)}
                      className="h-4 w-4 accent-teal-700"
                    />
                    <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
                      Soy menor de 18 años
                    </span>
                  </label>
                </div>
              </div>

              {isMinor && (
                <div className="rounded-2xl border border-teal-200 dark:border-teal-900/60 bg-teal-50/50 dark:bg-teal-950/20 p-3.5 space-y-3">
                  <p className="text-xs font-bold text-teal-800 dark:text-teal-300">
                    Autorización parental obligatoria (Ley 1581 de 2012 — Niños, Niñas y Adolescentes)
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <input
                      type="text"
                      required={isMinor}
                      value={guardianName}
                      onChange={(e) => setGuardianName(e.target.value)}
                      placeholder="Nombre del padre, madre o acudiente *"
                      className="w-full min-h-[40px] rounded-xl border border-teal-200 dark:border-teal-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
                    />
                    <input
                      type="text"
                      required={isMinor}
                      value={guardianPhoneOrId}
                      onChange={(e) => setGuardianPhoneOrId(e.target.value)}
                      placeholder="Teléfono o contacto del acudiente *"
                      className="w-full min-h-[40px] rounded-xl border border-teal-200 dark:border-teal-800 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
                    />
                  </div>
                  <label className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                    <input
                      type="checkbox"
                      required={isMinor}
                      checked={guardianAuthorized}
                      onChange={(e) => setGuardianAuthorized(e.target.checked)}
                      className="mt-0.5 h-4 w-4 accent-teal-700"
                    />
                    <span>
                      Declaro contar con la autorización expresa de mi padre, madre o acudiente legal para participar en el Canal Ciudadano del CMJ Flandes.
                    </span>
                  </label>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-xs font-semibold mb-1">Contraseña *</label>
                  <input
                    type={showPwd ? 'text' : 'password'}
                    required
                    value={regPassword}
                    onChange={(e) => setRegPassword(e.target.value)}
                    placeholder="Mín. 8 chars, Mayús, minús y número"
                    className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                  {regPassword && (
                    <div className="mt-1.5 flex items-center gap-2">
                      <div className="h-1.5 flex-1 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full transition-all ${strength.color}`}
                          style={{ width: `${strength.pct}%` }}
                        />
                      </div>
                      <span className="text-[10px] font-bold text-slate-500">{strength.label}</span>
                    </div>
                  )}
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Confirmar contraseña *</label>
                  <input
                    type={showPwd ? 'text' : 'password'}
                    required
                    value={regConfirmPassword}
                    onChange={(e) => setRegConfirmPassword(e.target.value)}
                    placeholder="Repite tu contraseña"
                    className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <CaptchaWidget refreshSignal={captchaSignal} onChange={handleCaptchaChange} />

              {/* Avisos legales obligatorios */}
              <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 p-3.5 space-y-2.5">
                <button
                  type="button"
                  onClick={() => setShowLegalDetails((v) => !v)}
                  className="w-full flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <ShieldCheck className="h-4 w-4 text-emerald-600" />
                    Alcance institucional y política de datos (Ley 1581 / Ley 1622)
                  </span>
                  {showLegalDetails ? (
                    <ChevronUp className="h-4 w-4" />
                  ) : (
                    <ChevronDown className="h-4 w-4" />
                  )}
                </button>
                {showLegalDetails && (
                  <div className="space-y-2 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed border-t border-slate-200 dark:border-slate-800 pt-2">
                    <p>
                      {portalConfig?.legalNoticeRegister ||
                        'El CMJ Flandes es un mecanismo autónomo de participación juvenil (Ley 1622 de 2013 y Ley 1885 de 2018). No presta asesoría jurídica, médica ni psicológica. Emergencias: línea 123.'}
                    </p>
                    <p>
                      {portalConfig?.dataPolicyText ||
                        'Autorizo el tratamiento de mis datos personales exclusivamente para gestionar mi cuenta y solicitudes ciudadanas conforme a la Ley 1581 de 2012.'}
                    </p>
                  </div>
                )}

                <label className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={acceptedTerms}
                    onChange={(e) => setAcceptedTerms(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-teal-700"
                  />
                  <span>
                    Acepto los términos de uso del Canal Ciudadano, normas de respeto y límites de alcance del CMJ Flandes.
                  </span>
                </label>

                <label className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={acceptedDataPolicy}
                    onChange={(e) => setAcceptedDataPolicy(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-teal-700"
                  />
                  <span>
                    Autorizo el tratamiento de mis datos personales conforme a la <strong>Ley 1581 de 2012</strong> (Habeas Data).
                  </span>
                </label>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 hover:bg-teal-800 px-5 py-2.5 text-sm font-bold text-white disabled:opacity-60 cursor-pointer"
              >
                <UserPlus className="h-4 w-4" />
                {submitting ? 'Registrando...' : 'Crear cuenta de ciudadano'}
              </button>
            </form>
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
                    Enviamos un código de 6 dígitos a <strong>{verifyEmail || 'tu correo'}</strong>. Confírmalo para pasar tu solicitud a aprobación de la Mesa Directiva.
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
                    className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 hover:bg-teal-800 px-5 py-2.5 text-sm font-bold text-white disabled:opacity-60 cursor-pointer"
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
                  <input
                    type="password"
                    required
                    value={resetNewPwd}
                    onChange={(e) => setResetNewPwd(e.target.value)}
                    placeholder="Nueva contraseña (mín. 8 chars, Mayús, minús, número)"
                    className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                  <input
                    type="password"
                    required
                    value={resetConfirmPwd}
                    onChange={(e) => setResetConfirmPwd(e.target.value)}
                    placeholder="Confirmar nueva contraseña"
                    className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
                  />
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full min-h-[44px] rounded-xl bg-teal-700 hover:bg-teal-800 px-5 py-2.5 text-sm font-bold text-white disabled:opacity-60 cursor-pointer"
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
