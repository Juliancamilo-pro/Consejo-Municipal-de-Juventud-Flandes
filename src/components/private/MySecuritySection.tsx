import React, { useCallback, useEffect, useState } from 'react';
import type { MultiFactorInfo, TotpSecret, User } from 'firebase/auth';
import QRCode from 'qrcode';
import {
  AlertTriangle,
  CheckCircle2,
  Copy,
  KeyRound,
  Loader2,
  MailCheck,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import {
  CONFIGURED_WORKSPACE_DOMAIN,
  finishTotpMfaEnrollment,
  getEnrolledMfaFactors,
  refreshFirebaseSessionWithGoogle,
  sendCurrentUserVerificationEmail,
  startTotpMfaEnrollment,
  unenrollMfaFactor,
} from '../../lib/googleWorkspaceAuth';
import { useToast } from '../ToastProvider';

interface MySecuritySectionProps {
  portalEmail?: string;
  portalRoleLabel?: string;
  googleUser: User | null;
  isLoggingInGoogle: boolean;
  onConnectGoogle: () => void;
  onGoogleUserRefreshed?: (user: User) => void;
}

export function MySecuritySection({
  portalEmail,
  portalRoleLabel,
  googleUser,
  isLoggingInGoogle,
  onConnectGoogle,
  onGoogleUserRefreshed,
}: MySecuritySectionProps) {
  const { showToast } = useToast();

  const [factors, setFactors] = useState<MultiFactorInfo[]>(() =>
    getEnrolledMfaFactors(googleUser)
  );
  const [sendingEmailVerify, setSendingEmailVerify] = useState(false);
  const [refreshingSession, setRefreshingSession] = useState(false);

  // TOTP enrollment state (opcional, desactivado por defecto)
  const [totpOpen, setTotpOpen] = useState(false);
  const [totpLoading, setTotpLoading] = useState(false);
  const [totpSecret, setTotpSecret] = useState<TotpSecret | null>(null);
  const [totpSecretKey, setTotpSecretKey] = useState('');
  const [totpQrDataUrl, setTotpQrDataUrl] = useState('');
  const [totpLabel, setTotpLabel] = useState('App Autenticadora CMJ');
  const [totpCode, setTotpCode] = useState('');
  const [totpSubmitting, setTotpSubmitting] = useState(false);

  // Unenroll confirmation modal
  const [pendingUnenroll, setPendingUnenroll] = useState<MultiFactorInfo | null>(null);
  const [unenrolling, setUnenrolling] = useState(false);

  const [securityError, setSecurityError] = useState<string | null>(null);

  const syncFactors = useCallback(() => {
    setFactors(getEnrolledMfaFactors(googleUser));
  }, [googleUser]);

  useEffect(() => {
    syncFactors();
  }, [syncFactors]);

  const handleRefreshUser = async (reauthenticate = false) => {
    if (!googleUser) return;
    setSecurityError(null);
    setRefreshingSession(true);
    try {
      let updatedUser = googleUser;
      if (reauthenticate) {
        updatedUser = await refreshFirebaseSessionWithGoogle(googleUser);
      } else {
        await googleUser.reload();
      }
      onGoogleUserRefreshed?.(updatedUser);
      setFactors(getEnrolledMfaFactors(updatedUser));
      showToast('Estado de seguridad actualizado.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo actualizar la sesión.';
      setSecurityError(msg);
      showToast(msg, 'error');
    } finally {
      setRefreshingSession(false);
    }
  };

  const handleSendVerificationEmail = async () => {
    if (!googleUser) return;
    setSecurityError(null);
    setSendingEmailVerify(true);
    try {
      await sendCurrentUserVerificationEmail(googleUser);
      showToast(
        `Correo de verificación enviado a ${googleUser.email || 'tu cuenta'}. Revisa tu bandeja y luego pulsa "Actualizar estado".`,
        'success'
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo enviar el correo de verificación.';
      setSecurityError(msg);
      showToast(msg, 'error');
    } finally {
      setSendingEmailVerify(false);
    }
  };

  const handleStartTotp = async () => {
    if (!googleUser) return;
    setSecurityError(null);
    setTotpOpen(true);
    setTotpLoading(true);
    setTotpCode('');
    try {
      const { secret, secretKey, otpauthUrl } = await startTotpMfaEnrollment(googleUser);
      const qrUrl = await QRCode.toDataURL(otpauthUrl, {
        width: 220,
        margin: 1,
        color: {
          dark: '#0f172a',
          light: '#ffffff',
        },
      });
      setTotpSecret(secret);
      setTotpSecretKey(secretKey);
      setTotpQrDataUrl(qrUrl);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo iniciar la configuración TOTP.';
      setSecurityError(msg);
      setTotpOpen(false);
      showToast(msg, 'error');
    } finally {
      setTotpLoading(false);
    }
  };

  const handleConfirmTotp = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!googleUser || !totpSecret) return;
    const clean = totpCode.replace(/\D/g, '').slice(0, 6);
    if (clean.length !== 6) {
      setSecurityError('Digita los 6 dígitos generados por tu aplicación autenticadora.');
      return;
    }
    setSecurityError(null);
    setTotpSubmitting(true);
    try {
      await finishTotpMfaEnrollment({
        user: googleUser,
        secret: totpSecret,
        code: clean,
        displayName: totpLabel,
      });
      setTotpOpen(false);
      setTotpSecret(null);
      setTotpSecretKey('');
      setTotpQrDataUrl('');
      setTotpCode('');
      syncFactors();
      showToast('App autenticadora (TOTP) activada en tu cuenta.', 'success');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo validar el código TOTP.';
      setSecurityError(msg);
      showToast(msg, 'error');
    } finally {
      setTotpSubmitting(false);
    }
  };

  const handleConfirmUnenroll = async () => {
    if (!googleUser || !pendingUnenroll) return;
    setUnenrolling(true);
    setSecurityError(null);
    try {
      await unenrollMfaFactor(googleUser, pendingUnenroll);
      setPendingUnenroll(null);
      syncFactors();
      showToast('Verificación en dos pasos desactivada en tu cuenta.', 'info');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'No se pudo desactivar el segundo factor.';
      setSecurityError(msg);
      showToast(msg, 'error');
    } finally {
      setUnenrolling(false);
    }
  };

  const copySecretKey = async () => {
    if (!totpSecretKey) return;
    try {
      await navigator.clipboard.writeText(totpSecretKey);
      showToast('Clave secreta copiada al portapapeles.', 'success');
    } catch {
      showToast('Copia manualmente el código secreto mostrado.', 'info');
    }
  };

  return (
    <div className="space-y-5">
      <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              Mi seguridad · Cuenta Google (2FA opcional)
            </p>
            <h3 className="font-display text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white">
              Estado de cuenta Google y verificación opcional
            </h3>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              La verificación en dos pasos viene desactivada por defecto. Cada consejero decide voluntariamente si desea activar o retirar una app autenticadora (Google Authenticator / Authy) para su cuenta vinculada.
            </p>
          </div>

          {googleUser && (
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                disabled={refreshingSession}
                onClick={() => void handleRefreshUser(false)}
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${refreshingSession ? 'animate-spin' : ''}`} />
                Actualizar estado
              </button>
              <button
                type="button"
                disabled={refreshingSession}
                onClick={() => void handleRefreshUser(true)}
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50 dark:bg-emerald-950/30 px-3 text-xs font-bold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 cursor-pointer"
              >
                <KeyRound className="h-3.5 w-3.5" />
                Reautenticar Google
              </button>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3.5 space-y-1">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Usuario en Portal CMJ
            </p>
            <p className="font-bold text-slate-900 dark:text-white truncate">
              {portalEmail || 'Sesión activa'}
            </p>
            {portalRoleLabel && (
              <p className="text-emerald-700 dark:text-emerald-400 font-semibold">
                {portalRoleLabel}
              </p>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3.5 space-y-1">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Cuenta Google Conectada
            </p>
            {googleUser ? (
              <>
                <p className="font-bold text-slate-900 dark:text-white truncate">
                  {googleUser.email || googleUser.displayName}
                </p>
                <p
                  className={`font-semibold inline-flex items-center gap-1 ${
                    googleUser.emailVerified
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-amber-700 dark:text-amber-400'
                  }`}
                >
                  {googleUser.emailVerified ? (
                    <>
                      <CheckCircle2 className="h-3.5 w-3.5" /> Correo verificado
                    </>
                  ) : (
                    <>
                      <ShieldAlert className="h-3.5 w-3.5" /> Correo pendiente de verificar
                    </>
                  )}
                </p>
              </>
            ) : (
              <p className="text-slate-600 dark:text-slate-400">
                Aún no has conectado Google en esta sesión.
              </p>
            )}
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-3.5 space-y-1">
            <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
              Política de Dominio Google
            </p>
            <p className="font-bold text-slate-900 dark:text-white">
              {CONFIGURED_WORKSPACE_DOMAIN
                ? `Restringido a @${CONFIGURED_WORKSPACE_DOMAIN}`
                : 'Cualquier cuenta Google autorizada'}
            </p>
            <p className="text-slate-500 dark:text-slate-400">
              {CONFIGURED_WORKSPACE_DOMAIN
                ? 'Validación corporativa activa.'
                : 'Compatible con Gmail personal e institucional.'}
            </p>
          </div>
        </div>

        {securityError && (
          <div className="rounded-2xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/40 p-3.5 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
            <p className="leading-relaxed font-medium">{securityError}</p>
          </div>
        )}

        {!googleUser ? (
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/50 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-sm font-bold text-slate-900 dark:text-white">
                Conecta tu cuenta Google para trabajar con Gmail, Drive y Docs
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Ingresas directamente con tu cuenta de Google. Si en algún momento decides activar una app autenticadora opcional, podrás hacerlo aquí.
              </p>
            </div>
            <button
              type="button"
              disabled={isLoggingInGoogle}
              onClick={onConnectGoogle}
              className="min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 px-4 text-xs font-bold text-white cursor-pointer shrink-0"
            >
              {isLoggingInGoogle && <Loader2 className="h-4 w-4 animate-spin" />}
              Conectar cuenta de Google
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {!googleUser.emailVerified && (
              <div className="rounded-2xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                <div className="space-y-0.5 text-amber-950 dark:text-amber-200">
                  <p className="font-bold">Correo pendiente de verificar en Firebase</p>
                  <p className="opacity-90">
                    Si deseas activar opcionalmente la app autenticadora más adelante, confirma primero tu correo {googleUser.email}.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={sendingEmailVerify}
                  onClick={() => void handleSendVerificationEmail()}
                  className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 disabled:opacity-60 px-3.5 text-xs font-bold text-white cursor-pointer shrink-0"
                >
                  {sendingEmailVerify ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <MailCheck className="h-3.5 w-3.5" />
                  )}
                  Enviar correo de verificación
                </button>
              </div>
            )}

            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h4 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
                    Verificación en dos pasos opcional ({factors.length > 0 ? 'Activada por ti' : 'Desactivada'})
                  </h4>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Viene desactivada por defecto. Actívala solo si tú decides proteger tu cuenta con una aplicación autenticadora.
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={!googleUser.emailVerified || totpLoading}
                    onClick={() => void handleStartTotp()}
                    className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-emerald-700 dark:border-emerald-600 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 disabled:opacity-50 px-3.5 text-xs font-bold cursor-pointer"
                  >
                    {totpLoading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <KeyRound className="h-3.5 w-3.5" />
                    )}
                    Activar App Autenticadora (Opcional)
                  </button>
                </div>
              </div>

              {factors.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-5 text-xs text-slate-500 dark:text-slate-400">
                  Verificación en dos pasos desactivada. Tu acceso funciona únicamente con tu cuenta Google sin códigos adicionales.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {factors.map((f) => (
                    <div
                      key={f.uid}
                      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-start gap-3 min-w-0">
                        <div className="h-9 w-9 rounded-xl bg-emerald-100 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 flex items-center justify-center shrink-0">
                          <ShieldCheck className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {f.displayName || 'App autenticadora TOTP'}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono-num truncate">
                            Código temporal de 6 dígitos
                          </p>
                          {f.enrollmentTime && (
                            <p className="text-[10px] text-slate-400 mt-0.5">
                              Activada el {new Date(f.enrollmentTime).toLocaleDateString('es-CO')}
                            </p>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => setPendingUnenroll(f)}
                        className="min-h-[34px] inline-flex items-center gap-1 rounded-xl border border-rose-200 dark:border-rose-900/60 px-2.5 text-xs font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer shrink-0"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Desactivar
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Asistente opcional de inscripción TOTP */}
      {totpOpen && googleUser && (
        <form
          onSubmit={handleConfirmTotp}
          className="rounded-3xl border border-emerald-200 dark:border-emerald-900/60 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h4 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
                Configurar App Autenticadora (Google Authenticator / Authy)
              </h4>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Escanea el código QR o copia la clave secreta en tu app y luego ingresa el código de 6 dígitos generado.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setTotpOpen(false)}
              className="text-xs font-bold text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              Cerrar
            </button>
          </div>

          {totpLoading ? (
            <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" />
              Generando clave secreta TOTP...
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-center">
              <div className="md:col-span-4 flex flex-col items-center gap-2 rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-4">
                {totpQrDataUrl && (
                  <img
                    src={totpQrDataUrl}
                    alt="Código QR para app autenticadora CMJ Flandes"
                    className="w-44 h-44 rounded-xl border border-slate-200 bg-white p-1.5"
                  />
                )}
                {totpSecretKey && (
                  <div className="w-full space-y-1 text-center">
                    <p className="text-[10px] font-bold uppercase text-slate-500">
                      Clave manual
                    </p>
                    <div className="flex items-center gap-1.5 justify-center">
                      <code className="text-[11px] font-mono-num font-bold text-slate-800 dark:text-slate-200 break-all">
                        {totpSecretKey}
                      </code>
                      <button
                        type="button"
                        onClick={() => void copySecretKey()}
                        title="Copiar clave"
                        className="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 cursor-pointer shrink-0"
                      >
                        <Copy className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="md:col-span-8 space-y-4">
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Nombre del dispositivo o app
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={40}
                    value={totpLabel}
                    onChange={(e) => setTotpLabel(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 text-sm text-slate-900 dark:text-white"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                    Código de verificación de 6 dígitos
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    value={totpCode}
                    onChange={(e) => setTotpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                    placeholder="000000"
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-4 text-center text-base font-extrabold tracking-[0.35em] font-mono-num text-slate-900 dark:text-white"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setTotpOpen(false)}
                    className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                  >
                    Cancelar
                  </button>
                  <button
                    type="submit"
                    disabled={totpSubmitting}
                    className="min-h-[40px] inline-flex items-center gap-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 disabled:opacity-60 px-4 text-xs font-bold text-white cursor-pointer"
                  >
                    {totpSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    Activar App Autenticadora
                  </button>
                </div>
              </div>
            </div>
          )}
        </form>
      )}

      {/* Modal de confirmación para desactivar verificación opcional */}
      {pendingUnenroll && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Confirmar desactivación"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="h-10 w-10 rounded-2xl bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300 flex items-center justify-center shrink-0">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <h3 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
                  ¿Desactivar verificación en dos pasos?
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  Se desactivará{' '}
                  <strong>{pendingUnenroll.displayName || 'App autenticadora'}</strong>{' '}
                  de tu cuenta. Puedes volver a activarla cuando lo prefieras desde Mi seguridad.
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={unenrolling}
                onClick={() => setPendingUnenroll(null)}
                className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={unenrolling}
                onClick={() => void handleConfirmUnenroll()}
                className="min-h-[40px] inline-flex items-center gap-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-60 px-4 text-xs font-bold text-white cursor-pointer"
              >
                {unenrolling && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Sí, desactivar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
