import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  ShieldCheck,
  Sparkles,
  UserCheck,
  Users,
} from 'lucide-react';
import {
  ApiRequestError,
  apiRequest,
  notifyAuthSync,
  setAuthTokenInMemory,
  type SessionUser,
} from '../../lib/apiClient';
import {
  citizenApiRequest,
  setCitizenAuthTokenInMemory,
} from '../../lib/citizenApiClient';
import { STRUCTURAL_COMMISSIONS } from '../../lib/seedData';
import type {
  CitizenAccount,
  CitizenPortalConfig,
  Commission,
  RegistrationPolicyPublic,
} from '../../types/cmj';
import { useToast } from '../ToastProvider';
import { PasswordInput } from '../ui/PasswordInput';

export type WizardAccountType = 'ciudadano' | 'consejero';

const SELF_REG_CARGOS = [
  'Consejero',
  'Consejero Departamental',
  'Presidente',
  'Vicepresidente',
  'Secretario',
  'Administrador técnico',
  'Delegado / Otro',
];

const STEPS = [
  { id: 1, label: 'Tipo' },
  { id: 2, label: 'Datos' },
  { id: 3, label: 'Rol' },
  { id: 4, label: 'Seguridad' },
  { id: 5, label: 'Listo' },
] as const;

function computeAgeFromIso(isoDate: string): number | null {
  if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null;
  const [y, m, d] = isoDate.split('-').map(Number);
  const now = new Date();
  let age = now.getFullYear() - y;
  const monthDiff = now.getMonth() + 1 - m;
  if (monthDiff < 0 || (monthDiff === 0 && now.getDate() < d)) age -= 1;
  return age >= 0 && age < 120 ? age : null;
}

export function RegistrationWizard({
  defaultAccountType = 'ciudadano',
  commissions = [],
  portalConfig,
  onCitizenAuthenticated,
  onCitizenVerifyNeeded,
  onCouncilorRegistered,
  onCouncilorAuthenticated,
  onSwitchToLogin,
}: {
  defaultAccountType?: WizardAccountType;
  commissions?: Commission[];
  portalConfig?: Partial<CitizenPortalConfig> | null;
  onCitizenAuthenticated?: (citizen: CitizenAccount) => void;
  onCitizenVerifyNeeded?: (email: string, previewCode?: string) => void;
  onCouncilorRegistered?: (email: string) => void;
  onCouncilorAuthenticated?: (user: SessionUser) => void;
  onSwitchToLogin?: (email?: string) => void;
}) {
  const { showToast } = useToast();
  const availableCommissions = commissions.length > 0 ? commissions : STRUCTURAL_COMMISSIONS;

  const [step, setStep] = useState<1 | 2 | 3 | 4 | 5>(1);
  const [accountType, setAccountType] = useState<WizardAccountType>(defaultAccountType);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorHint, setErrorHint] = useState<string | null>(null);
  const [registerConfig, setRegisterConfig] = useState<RegistrationPolicyPublic>({
    requireInviteCode: false,
    hasExpired: false,
    maxUsesReached: false,
    remainingUses: null,
  });
  const [loadingRegConfig, setLoadingRegConfig] = useState(false);

  // Paso 2 — Datos personales
  const [fullName, setFullName] = useState('');
  const [documentNumber, setDocumentNumber] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [neighborhood, setNeighborhood] = useState('');
  const [birthDate, setBirthDate] = useState('');

  // Paso 3 — Consejero
  const [cargo, setCargo] = useState('Consejero');
  const [isCoordinator, setIsCoordinator] = useState<'no' | 'si'>('no');
  const [commissionId, setCommissionId] = useState('');

  // Paso 3 — Ciudadano
  const [occupation, setOccupation] = useState('');
  const [photoBase64, setPhotoBase64] = useState('');
  const [photoMimeType, setPhotoMimeType] = useState('');
  const [photoPreview, setPhotoPreview] = useState('');
  const [manualMinor, setManualMinor] = useState(false);
  const [guardianName, setGuardianName] = useState('');
  const [guardianPhoneOrId, setGuardianPhoneOrId] = useState('');
  const [guardianAuthorized, setGuardianAuthorized] = useState(false);

  // Paso 4 — Seguridad y Ley 1581
  const [citizenPassword, setCitizenPassword] = useState('');
  const [citizenConfirmPwd, setCitizenConfirmPwd] = useState('');
  const [councilorPassword, setCouncilorPassword] = useState('');
  const [councilorConfirmPwd, setCouncilorConfirmPwd] = useState('');
  const [activationCode, setActivationCode] = useState('');
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [acceptedDataPolicy, setAcceptedDataPolicy] = useState(false);
  const [showLegalDetails, setShowLegalDetails] = useState(false);

  // Paso 5 — Confirmación
  const [successMessage, setSuccessMessage] = useState('');

  useEffect(() => {
    if (accountType !== 'consejero') return;
    let cancelled = false;
    setLoadingRegConfig(true);
    apiRequest<RegistrationPolicyPublic>('/api/auth/register-config', { method: 'GET', skipRefresh: true })
      .then((cfg) => {
        if (!cancelled && cfg) setRegisterConfig(cfg);
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setLoadingRegConfig(false);
      });
    return () => {
      cancelled = true;
    };
  }, [accountType]);

  const computedAge = useMemo(() => computeAgeFromIso(birthDate), [birthDate]);
  const isMinor = manualMinor || (computedAge !== null && computedAge < 18);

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

  const validateStep = (current: 1 | 2 | 3 | 4): boolean => {
    setErrorMsg(null);
    setErrorHint(null);

    if (current === 2) {
      if (fullName.trim().length < 3) {
        setErrorMsg('Ingresa tu nombre completo (mínimo 3 caracteres).');
        return false;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim().toLowerCase())) {
        setErrorMsg('Ingresa un correo electrónico válido.');
        return false;
      }
      if (neighborhood.trim().length < 2) {
        setErrorMsg('Indica tu barrio, vereda o institución en Flandes.');
        return false;
      }
      if (accountType === 'consejero' && documentNumber.trim().length < 5) {
        setErrorMsg('Ingresa tu número de documento de identidad (Cédula o TI).');
        return false;
      }
    }

    if (current === 3) {
      if (accountType === 'consejero') {
        if (isCoordinator === 'si' && !commissionId) {
          setErrorMsg(
            'Como indicaste que eres coordinador(a), debes seleccionar la comisión correspondiente.'
          );
          return false;
        }
      } else {
        if (occupation.trim().length < 2) {
          setErrorMsg('Indica tu ocupación o rol juvenil (ej. Estudiante, deportista, líder).');
          return false;
        }
        if (isMinor && (!guardianName.trim() || !guardianPhoneOrId.trim() || !guardianAuthorized)) {
          setErrorMsg(
            'Para menores de 18 años es obligatorio registrar y autorizar al padre, madre o acudiente.'
          );
          return false;
        }
      }
    }

    if (current === 4) {
      if (accountType === 'ciudadano') {
        if (citizenPassword.length < 8) {
          setErrorMsg('La contraseña debe tener al menos 8 caracteres.');
          return false;
        }
        if (citizenPassword !== citizenConfirmPwd) {
          setErrorMsg('Las contraseñas no coinciden.');
          return false;
        }
        if (!acceptedTerms || !acceptedDataPolicy) {
          setErrorMsg(
            'Debes aceptar los términos de uso y la autorización de datos personales (Ley 1581).'
          );
          return false;
        }
      } else {
        if (councilorPassword.length < 8) {
          setErrorMsg('Define una contraseña personal de al menos 8 caracteres.');
          return false;
        }
        if (councilorPassword !== councilorConfirmPwd) {
          setErrorMsg('Las contraseñas no coinciden.');
          return false;
        }
        if (registerConfig.requireInviteCode) {
          if (registerConfig.hasExpired || registerConfig.maxUsesReached) {
            setErrorMsg(
              registerConfig.hasExpired
                ? 'El código de invitación institucional está vencido. Solicita a la Mesa Directiva renovarlo.'
                : 'El código de invitación alcanzó su máximo de usos permitidos.'
            );
            return false;
          }
          if (!activationCode.trim()) {
            setErrorMsg('Ingresa el código de invitación institucional del CMJ.');
            return false;
          }
        }
        if (!acceptedDataPolicy) {
          setErrorMsg('Debes autorizar el tratamiento de datos conforme a la Ley 1581 de 2012.');
          return false;
        }
      }
    }

    return true;
  };

  const handleNext = () => {
    if (step === 1 || step === 2 || step === 3) {
      if (!validateStep(step)) return;
      setStep((prev) => (prev + 1) as 1 | 2 | 3 | 4 | 5);
    }
  };

  const handleBack = () => {
    setErrorMsg(null);
    setErrorHint(null);
    if (step > 1) setStep((prev) => (prev - 1) as 1 | 2 | 3 | 4 | 5);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validateStep(4)) return;

    const cleanEmail = email.trim().toLowerCase();
    const cleanName = fullName.trim();
    setSubmitting(true);

    try {
      if (accountType === 'consejero') {
        const res = await apiRequest<{
          ok: boolean;
          token?: string;
          user?: SessionUser;
          email: string;
          message: string;
        }>('/api/auth/register', {
          method: 'POST',
          body: {
            fullName: cleanName,
            email: cleanEmail,
            phone: phone.trim(),
            documentNumber: documentNumber.trim(),
            neighborhood: neighborhood.trim(),
            birthDate: birthDate.trim(),
            cargo,
            commissionId: commissionId || '',
            isCoordinator: isCoordinator === 'si',
            password: councilorPassword,
            confirmPassword: councilorConfirmPwd,
            activationCode: activationCode.trim(),
          },
          skipRefresh: true,
        });

        if (res.token) {
          setAuthTokenInMemory(res.token);
          notifyAuthSync('login');
        }

        setSuccessMessage(
          res.message ||
            'Tu cuenta institucional quedó creada y activa. Tu perfil aparecerá como "Sin verificar" hasta que la Mesa Directiva lo confirme.'
        );
        onCouncilorRegistered?.(cleanEmail);
        showToast('Cuenta de consejero creada correctamente', 'success');
        if (res.user && onCouncilorAuthenticated) {
          onCouncilorAuthenticated(res.user);
          return;
        }
        setStep(5);
      } else {
        const res = await citizenApiRequest<{
          ok: boolean;
          requiresVerification?: boolean;
          email?: string;
          token?: string;
          citizen?: CitizenAccount;
          message?: string;
          previewCode?: string;
        }>('/api/citizen/register', {
          method: 'POST',
          body: {
            fullName: cleanName,
            email: cleanEmail,
            password: citizenPassword,
            confirmPassword: citizenConfirmPwd,
            occupation: occupation.trim(),
            neighborhoodOrSchool: neighborhood.trim(),
            phone: phone.trim(),
            photoBase64: photoBase64 || undefined,
            photoMimeType: photoMimeType || undefined,
            isMinor,
            guardianName: guardianName.trim(),
            guardianPhoneOrId: guardianPhoneOrId.trim(),
            guardianAuthorized,
            acceptedTerms,
            acceptedDataPolicy,
          },
        });

        if (!res.requiresVerification && res.citizen) {
          if (res.token) setCitizenAuthTokenInMemory(res.token);
          setSuccessMessage(res.message || '¡Bienvenido(a)! Tu cuenta ciudadana ya está activa.');
          setStep(5);
          showToast('Cuenta ciudadana creada', 'success');
          onCitizenAuthenticated?.(res.citizen);
          return;
        }

        showToast('Revisa tu correo para verificar el código de 6 dígitos.', 'success');
        if (onCitizenVerifyNeeded) {
          onCitizenVerifyNeeded(res.email || cleanEmail, res.previewCode);
        } else {
          setSuccessMessage(
            'Registro recibido. Verifica el código enviado a tu correo electrónico para activar tu cuenta.'
          );
          setStep(5);
        }
      }
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setErrorMsg(err.message);
        setErrorHint(err.hint || null);
      } else {
        setErrorMsg(
          err instanceof Error
            ? err.message
            : 'No fue posible completar el registro. Verifica tu conexión.'
        );
      }
    } finally {
      setSubmitting(false);
    }
  };

  const reduceMotion = useReducedMotion();

  return (
    <div className="space-y-4">
      {/* Barra visual de progreso en 5 pasos */}
      <div className="rounded-2xl border border-slate-200/90 dark:border-slate-800 bg-slate-50/90 dark:bg-slate-950/60 p-3.5">
        <div className="flex items-center justify-between gap-1">
          {STEPS.map((st, idx) => {
            const done = step > st.id;
            const current = step === st.id;
            return (
              <React.Fragment key={st.id}>
                <div className="flex flex-col items-center gap-1 min-w-0">
                  <div
                    className={`h-7 w-7 rounded-full flex items-center justify-center text-[11px] font-extrabold transition-all duration-200 ${
                      done
                        ? 'bg-emerald-600 text-white shadow-xs'
                        : current
                        ? 'bg-[var(--cmj-accent)] text-[var(--cmj-accent-contrast)] ring-3 ring-[var(--cmj-ring)]'
                        : 'bg-slate-200 dark:bg-slate-800 text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {done ? '✓' : st.id}
                  </div>
                  <span
                    className={`text-[11px] font-bold text-center ${
                      current
                        ? 'text-slate-900 dark:text-white'
                        : 'text-slate-500 dark:text-slate-400'
                    }`}
                  >
                    {st.label}
                  </span>
                </div>
                {idx < STEPS.length - 1 && (
                  <div
                    className={`h-0.5 flex-1 rounded-full -mt-4 transition-colors duration-200 ${
                      step > st.id ? 'bg-emerald-500' : 'bg-slate-200 dark:bg-slate-800'
                    }`}
                  />
                )}
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {errorMsg && (
        <div className="rounded-2xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 p-3 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2">
          <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <p className="font-semibold leading-relaxed">{errorMsg}</p>
            {errorHint && <p className="text-[11px] opacity-90">{errorHint}</p>}
          </div>
        </div>
      )}

      <AnimatePresence mode="wait">
        <motion.div
          key={`reg-step-${step}-${accountType}`}
          initial={reduceMotion ? false : { opacity: 0, x: 8 }}
          animate={{ opacity: 1, x: 0 }}
          exit={reduceMotion ? undefined : { opacity: 0, x: -8 }}
          transition={{ duration: 0.16, ease: 'easeOut' }}
          className="space-y-4"
        >

      {/* PASO 1: TIPO DE CUENTA */}
      {step === 1 && (
        <div className="space-y-3">
          <div className="space-y-0.5">
            <p className="text-xs font-bold uppercase tracking-wider text-[var(--cmj-accent)]">
              Paso 1 de 5 · Tipo de cuenta
            </p>
            <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
              ¿Cómo deseas vincularte al portal de Flandes?
            </h4>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setAccountType('ciudadano')}
              className={`min-h-[112px] rounded-2xl border p-4 text-left transition-all cursor-pointer flex flex-col justify-between gap-2 ${
                accountType === 'ciudadano'
                  ? 'border-emerald-600 bg-emerald-50/70 dark:bg-emerald-950/30 ring-2 ring-emerald-500/20'
                  : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="h-9 w-9 rounded-xl bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 flex items-center justify-center">
                  <Users className="h-4 w-4" />
                </span>
                {accountType === 'ciudadano' && (
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                )}
              </div>
              <div>
                <p className="text-xs font-extrabold text-slate-900 dark:text-white">
                  Ciudadano(a) de Flandes
                </p>
                <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                  Envía propuestas, radica PQRS, participa en encuestas y haz veeduría juvenil.
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setAccountType('consejero')}
              className={`min-h-[112px] rounded-2xl border p-4 text-left transition-all cursor-pointer flex flex-col justify-between gap-2 ${
                accountType === 'consejero'
                  ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/30 ring-2 ring-blue-500/20'
                  : 'border-slate-200 dark:border-slate-800 hover:border-slate-300 dark:hover:border-slate-700'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="h-9 w-9 rounded-xl bg-blue-100 dark:bg-blue-900/60 text-blue-700 dark:text-cyan-300 flex items-center justify-center">
                  <UserCheck className="h-4 w-4" />
                </span>
                {accountType === 'consejero' && (
                  <CheckCircle2 className="h-4 w-4 text-blue-600" />
                )}
              </div>
              <div>
                <p className="text-xs font-extrabold text-slate-900 dark:text-white">
                  Consejero(a) o Equipo CMJ
                </p>
                <p className="mt-0.5 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
                  Acceso al portal interno de sesiones, votaciones y comisiones del CMJ.
                </p>
              </div>
            </button>
          </div>
        </div>
      )}

      {/* PASO 2: DATOS PERSONALES */}
      {step === 2 && (
        <div className="space-y-3">
          <div className="space-y-0.5">
            <p className="text-xs font-bold uppercase tracking-wider text-[var(--cmj-accent)]">
              Paso 2 de 5 · Tus datos básicos
            </p>
            <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
              Identificación y ubicación en Flandes
            </h4>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="cmj-label">Nombre completo *</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Nombres y apellidos"
                className="cmj-input"
              />
            </div>
            <div>
              <label className="cmj-label">
                Documento de identidad {accountType === 'consejero' ? '*' : '(opcional)'}
              </label>
              <input
                type="text"
                value={documentNumber}
                onChange={(e) => setDocumentNumber(e.target.value)}
                placeholder="Cédula o Tarjeta de Identidad"
                className="cmj-input"
              />
            </div>
            <div>
              <label className="cmj-label">Correo electrónico *</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nombre@correo.com"
                className="cmj-input"
              />
            </div>
            <div>
              <label className="cmj-label">Celular / WhatsApp</label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="300 000 0000"
                className="cmj-input"
              />
            </div>
            <div>
              <label className="cmj-label">
                Barrio, vereda o institución *
              </label>
              <input
                type="text"
                required
                value={neighborhood}
                onChange={(e) => setNeighborhood(e.target.value)}
                placeholder="Ej: Barrio La Paz / Vereda Topacio"
                className="cmj-input"
              />
            </div>
            <div>
              <label className="cmj-label">Fecha de nacimiento</label>
              <input
                type="date"
                value={birthDate}
                onChange={(e) => setBirthDate(e.target.value)}
                className="cmj-input"
              />
              {computedAge !== null && (
                <p className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
                  Edad estimada: <strong>{computedAge} años</strong>
                  {computedAge < 18 && accountType === 'ciudadano'
                    ? ' (se solicitará autorización de acudiente)'
                    : ''}
                </p>
              )}
            </div>
          </div>
        </div>
      )}

      {/* PASO 3: CARGO Y COORDINACIÓN (CONSEJERO) / PARTICIPACIÓN (CIUDADANO) */}
      {step === 3 && accountType === 'consejero' && (
        <div className="space-y-3.5">
          <div className="space-y-0.5">
            <p className="text-xs font-bold uppercase tracking-wider text-[var(--cmj-accent)]">
              Paso 3 de 5 · Cargo y Comisión
            </p>
            <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
              Tu participación dentro del CMJ Flandes
            </h4>
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">Cargo declarado *</label>
            <select
              value={cargo}
              onChange={(e) => setCargo(e.target.value)}
              className="cmj-input min-h-[44px]"
            >
              {SELF_REG_CARGOS.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5 space-y-2.5">
            <label className="block text-xs font-bold text-slate-800 dark:text-slate-100">
              ¿Eres coordinador(a) de una comisión?
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setIsCoordinator('no')}
                className={`min-h-[44px] rounded-xl border px-3 py-2 text-xs font-bold transition-colors cursor-pointer ${
                  isCoordinator === 'no'
                    ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-cyan-300'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                }`}
              >
                NO, soy integrante
              </button>
              <button
                type="button"
                onClick={() => setIsCoordinator('si')}
                className={`min-h-[44px] rounded-xl border px-3 py-2 text-xs font-bold transition-colors cursor-pointer ${
                  isCoordinator === 'si'
                    ? 'border-amber-500 bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300'
                    : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                }`}
              >
                SÍ, soy coordinador(a)
              </button>
            </div>

            {isCoordinator === 'si' && (
              <p className="text-[11px] font-medium text-amber-800 dark:text-amber-300 leading-relaxed">
                Tu declaración quedará registrada como <strong>pendiente de aprobación por Mesa Directiva</strong>; recibirás permisos de coordinación en cuanto sea aprobada.
              </p>
            )}
          </div>

          <div>
            <label className="block text-xs font-semibold mb-1">
              Comisión {isCoordinator === 'si' ? '(obligatoria para coordinación) *' : '(opcional)'}
            </label>
            <select
              value={commissionId}
              required={isCoordinator === 'si'}
              onChange={(e) => setCommissionId(e.target.value)}
              className="cmj-input min-h-[44px]"
            >
              <option value="">
                {isCoordinator === 'si'
                  ? 'Selecciona la comisión que coordinas...'
                  : 'Sin comisión asignada por ahora'}
              </option>
              {availableCommissions.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </div>
      )}

      {step === 3 && accountType === 'ciudadano' && (
        <div className="space-y-3.5">
          <div className="space-y-0.5">
            <p className="text-xs font-bold uppercase tracking-wider text-[var(--cmj-accent)]">
              Paso 3 de 5 · Perfil ciudadano
            </p>
            <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
              Cuéntanos sobre tu vinculación juvenil
            </h4>
          </div>

          <div className="flex items-center gap-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5">
            {photoPreview ? (
              <img
                src={photoPreview}
                alt="Vista previa de perfil"
                className="h-14 w-14 rounded-2xl object-cover border border-emerald-300"
              />
            ) : (
              <div className="h-14 w-14 rounded-2xl bg-emerald-100 dark:bg-emerald-950 flex items-center justify-center text-emerald-700 dark:text-emerald-400">
                <Camera className="h-5 w-5" />
              </div>
            )}
            <div className="flex-1 min-w-0">
              <p className="text-xs font-bold text-slate-800 dark:text-slate-200">
                Foto de perfil (opcional y privada)
              </p>
              <label className="mt-1.5 inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1 text-[11px] font-semibold cursor-pointer hover:bg-slate-50">
                <Camera className="h-3.5 w-3.5" />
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

          <div>
            <label className="cmj-label">Ocupación o liderazgo *</label>
            <input
              type="text"
              required
              value={occupation}
              onChange={(e) => setOccupation(e.target.value)}
              placeholder="Ej: Estudiante, deportista, artista, emprendedor juvenil..."
              className="cmj-input"
            />
          </div>

          <label className="flex items-center gap-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-3 min-h-[44px] cursor-pointer">
            <input
              type="checkbox"
              checked={isMinor}
              onChange={(e) => setManualMinor(e.target.checked)}
              className="h-4 w-4 accent-emerald-700"
            />
            <span className="text-xs font-semibold text-slate-700 dark:text-slate-200">
              Soy menor de 18 años {computedAge !== null && computedAge < 18 ? '(detectado automáticamente)' : ''}
            </span>
          </label>

          {isMinor && (
            <div className="rounded-2xl border border-teal-200 dark:border-teal-900/60 bg-teal-50/50 dark:bg-teal-950/20 p-4 space-y-3">
              <p className="text-xs font-bold text-teal-800 dark:text-teal-300">
                Autorización parental obligatoria (Ley 1581 de 2012)
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="cmj-label">Nombre del acudiente *</label>
                  <input
                    type="text"
                    required={isMinor}
                    value={guardianName}
                    onChange={(e) => setGuardianName(e.target.value)}
                    placeholder="Nombre completo"
                    className="cmj-input"
                  />
                </div>
                <div>
                  <label className="cmj-label">Teléfono o cédula del acudiente *</label>
                  <input
                    type="text"
                    required={isMinor}
                    value={guardianPhoneOrId}
                    onChange={(e) => setGuardianPhoneOrId(e.target.value)}
                    placeholder="Teléfono o documento"
                    className="cmj-input"
                  />
                </div>
              </div>
              <label className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={guardianAuthorized}
                  onChange={(e) => setGuardianAuthorized(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-teal-700"
                />
                <span>
                  Declaro contar con autorización de mi acudiente para participar en el CMJ Flandes.
                </span>
              </label>
            </div>
          )}
        </div>
      )}

      {/* PASO 4: SEGURIDAD Y LEY 1581 */}
      {step === 4 && (
        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="space-y-0.5">
            <p className="text-xs font-bold uppercase tracking-wider text-[var(--cmj-accent)]">
              Paso 4 de 5 · Seguridad y Habeas Data
            </p>
            <h4 className="text-sm font-extrabold text-slate-900 dark:text-white">
              Protege tu cuenta y confirma la política de datos
            </h4>
          </div>

          {accountType === 'ciudadano' ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Contraseña personal *</label>
                <PasswordInput
                  required
                  showStrength
                  value={citizenPassword}
                  onChange={setCitizenPassword}
                  placeholder="Mín. 8 chars, Mayús, minús, número"
                  ariaLabel="Contraseña personal"
                  autoComplete="new-password"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Confirmar contraseña *</label>
                <PasswordInput
                  required
                  value={citizenConfirmPwd}
                  onChange={setCitizenConfirmPwd}
                  placeholder="Repite tu contraseña"
                  ariaLabel="Confirmar contraseña"
                  autoComplete="new-password"
                />
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Tu contraseña personal *</label>
                  <PasswordInput
                    required
                    minLength={8}
                    showStrength
                    value={councilorPassword}
                    onChange={setCouncilorPassword}
                    placeholder="Mín. 8 chars, Mayús, minús, número"
                    ariaLabel="Tu contraseña personal"
                    autoComplete="new-password"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Confirmar contraseña *</label>
                  <PasswordInput
                    required
                    minLength={8}
                    value={councilorConfirmPwd}
                    onChange={setCouncilorConfirmPwd}
                    placeholder="Repite tu contraseña"
                    ariaLabel="Confirmar contraseña"
                    autoComplete="new-password"
                  />
                </div>
              </div>

              {loadingRegConfig ? (
                <div className="flex items-center gap-2 text-xs text-slate-500 py-1">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Verificando requisitos de registro...
                </div>
              ) : registerConfig.requireInviteCode ? (
                <div className="rounded-2xl border border-blue-200 dark:border-blue-900/60 bg-blue-50/70 dark:bg-blue-950/30 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <label className="block text-xs font-semibold text-blue-900 dark:text-blue-200">
                      Código de invitación institucional *
                    </label>
                    {registerConfig.remainingUses !== null && (
                      <span className="text-[11px] font-medium text-blue-700 dark:text-cyan-300">
                        {registerConfig.remainingUses} cupo(s) disponible(s)
                      </span>
                    )}
                  </div>
                  {(registerConfig.hasExpired || registerConfig.maxUsesReached) ? (
                    <p className="text-xs font-semibold text-rose-600 dark:text-rose-400">
                      {registerConfig.hasExpired
                        ? 'El código institucional venció temporalmente. Pide a Secretaría renovarlo.'
                        : 'El código alcanzó su límite máximo de usos. Pide a Secretaría ampliar los cupos.'}
                    </p>
                  ) : (
                    <PasswordInput
                      required
                      value={activationCode}
                      onChange={setActivationCode}
                      placeholder="Código entregado por Secretaría / Mesa"
                      ariaLabel="Código de invitación institucional"
                      leftIcon={<ShieldCheck className="h-3.5 w-3.5" />}
                    />
                  )}
                </div>
              ) : (
                <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/60 dark:bg-emerald-950/30 px-3 py-2 text-[11px] text-emerald-800 dark:text-emerald-300">
                  Registro abierto con tu contraseña personal. Tu cuenta ingresará con rol base <strong>Consejero</strong> y quedará marcada como pendiente de verificación por la Mesa Directiva.
                </div>
              )}
            </div>
          )}

          <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 p-3.5 space-y-2.5">
            <button
              type="button"
              onClick={() => setShowLegalDetails((v) => !v)}
              className="w-full flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
            >
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-emerald-600" />
                Autorización de datos personales (Ley 1581 de 2012)
              </span>
              {showLegalDetails ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>
            {showLegalDetails && (
              <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed border-t border-slate-200 dark:border-slate-800 pt-2">
                {portalConfig?.dataPolicyText ||
                  'Tus datos serán tratados únicamente para la participación juvenil y gestión institucional del Consejo Municipal de Juventudes de Flandes, Tolima, conforme a la Ley 1581 de 2012.'}
              </p>
            )}

            {accountType === 'ciudadano' && (
              <label className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={acceptedTerms}
                  onChange={(e) => setAcceptedTerms(e.target.checked)}
                  className="mt-0.5 h-4 w-4 accent-emerald-700"
                />
                <span>
                  Acepto los términos de uso, convivencia y participación del CMJ Flandes.
                </span>
              </label>
            )}

            <label className="flex items-start gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={acceptedDataPolicy}
                onChange={(e) => setAcceptedDataPolicy(e.target.checked)}
                className="mt-0.5 h-4 w-4 accent-emerald-700"
              />
              <span>
                Autorizo el tratamiento de mis datos personales según la <strong>Ley 1581 de 2012</strong>.
              </span>
            </label>
          </div>

          <div className="flex items-center justify-between gap-3 pt-1">
            <button
              type="button"
              onClick={handleBack}
              className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" /> Atrás
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--cmj-accent)] hover:bg-[var(--cmj-accent-strong)] px-5 py-2.5 text-sm font-bold text-[var(--cmj-accent-contrast)] disabled:opacity-60 cursor-pointer"
            >
              {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              {submitting ? 'Creando cuenta...' : 'Finalizar registro'}
            </button>
          </div>
        </form>
      )}

      {/* PASO 5: CONFIRMACIÓN Y BIENVENIDA */}
      {step === 5 && (
        <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/30 p-5 text-center space-y-3">
          <CheckCircle2 className="h-11 w-11 text-emerald-600 mx-auto" />
          <div className="space-y-1">
            <p className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              Paso 5 de 5 · ¡Registro completado!
            </p>
            <h4 className="text-base font-extrabold text-emerald-950 dark:text-white">
              ¡Bienvenido(a) al CMJ Flandes, {fullName.split(' ')[0]}!
            </h4>
            <p className="text-xs text-emerald-900/90 dark:text-emerald-200 leading-relaxed">
              {successMessage}
            </p>
            {accountType === 'consejero' && isCoordinator === 'si' && (
              <p className="text-[11px] font-semibold text-amber-800 dark:text-amber-300 pt-1">
                Tu solicitud de coordinación de comisión quedó en bandeja de la Mesa Directiva.
              </p>
            )}
          </div>
          {onSwitchToLogin && (
            <button
              type="button"
              onClick={() => onSwitchToLogin(email.trim().toLowerCase())}
              className="w-full min-h-[44px] rounded-xl bg-emerald-700 hover:bg-emerald-800 px-4 py-2.5 text-xs font-bold text-white cursor-pointer"
            >
              Iniciar sesión ahora
            </button>
          )}
        </div>
      )}

      {/* Controles inferiores pasos 1-3 */}
      {step < 4 && (
        <div className="flex items-center justify-between gap-3 pt-1">
          {step > 1 ? (
            <button
              type="button"
              onClick={handleBack}
              className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <ArrowLeft className="h-4 w-4" /> Atrás
            </button>
          ) : (
            <div />
          )}
          <button
            type="button"
            onClick={handleNext}
            className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-[var(--cmj-accent)] hover:bg-[var(--cmj-accent-strong)] px-5 py-2 text-xs font-bold text-[var(--cmj-accent-contrast)] cursor-pointer"
          >
            Continuar <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      )}
        </motion.div>
      </AnimatePresence>
    </div>
  );
}
export default RegistrationWizard;
