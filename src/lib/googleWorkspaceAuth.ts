import {
  getMultiFactorResolver,
  GoogleAuthProvider,
  multiFactor,
  onAuthStateChanged,
  reauthenticateWithPopup,
  sendEmailVerification,
  signInWithPopup,
  TotpMultiFactorGenerator,
  type MultiFactorError,
  type MultiFactorInfo,
  type MultiFactorResolver,
  type TotpSecret,
  type User,
} from 'firebase/auth';
import { firebaseAuth, syncFirebaseUserSecurityRecord } from './firebase';

export const WORKSPACE_SCOPES = [
  'https://mail.google.com/',
  'https://www.googleapis.com/auth/gmail.addons.current.action.compose',
  'https://www.googleapis.com/auth/gmail.addons.current.message.action',
  'https://www.googleapis.com/auth/gmail.addons.current.message.metadata',
  'https://www.googleapis.com/auth/gmail.addons.current.message.readonly',
  'https://www.googleapis.com/auth/gmail.compose',
  'https://www.googleapis.com/auth/gmail.insert',
  'https://www.googleapis.com/auth/gmail.labels',
  'https://www.googleapis.com/auth/gmail.metadata',
  'https://www.googleapis.com/auth/gmail.modify',
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.send',
  'https://www.googleapis.com/auth/gmail.settings.basic',
  'https://www.googleapis.com/auth/gmail.settings.sharing',
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/drive.activity',
  'https://www.googleapis.com/auth/drive.activity.readonly',
  'https://www.googleapis.com/auth/drive.appdata',
  'https://www.googleapis.com/auth/drive.apps.readonly',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.install',
  'https://www.googleapis.com/auth/drive.meet.readonly',
  'https://www.googleapis.com/auth/drive.metadata',
  'https://www.googleapis.com/auth/drive.metadata.readonly',
  'https://www.googleapis.com/auth/drive.photos.readonly',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/drive.scripts',
  'https://www.googleapis.com/auth/documents',
  'https://www.googleapis.com/auth/documents.readonly',
] as const;

/**
 * Dominio Google Workspace opcional (por ejemplo: cmjflandes.gov.co).
 * Cuando está vacío, cualquier usuario ya creado en el portal puede conectar su
 * cuenta Google personal o institucional sin bloqueos.
 */
export const CONFIGURED_WORKSPACE_DOMAIN = (
  (import.meta.env.VITE_GOOGLE_WORKSPACE_DOMAIN as string | undefined) || ''
)
  .trim()
  .toLowerCase();

function createGoogleWorkspaceProvider(loginHintEmail?: string): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  for (const scope of WORKSPACE_SCOPES) {
    provider.addScope(scope);
  }
  const params: Record<string, string> = {
    prompt: 'select_account',
  };
  if (CONFIGURED_WORKSPACE_DOMAIN) {
    params.hd = CONFIGURED_WORKSPACE_DOMAIN;
  }
  if (loginHintEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(loginHintEmail.trim())) {
    params.login_hint = loginHintEmail.trim().toLowerCase();
  }
  provider.setCustomParameters(params);
  return provider;
}

let isSigningIn = false;
// El token OAuth se almacena exclusivamente en memoria (nunca en localStorage ni sessionStorage)
let cachedAccessToken: string | null = null;

export function getFirebaseAuthErrorCode(err: unknown): string {
  if (err && typeof err === 'object' && 'code' in err && typeof err.code === 'string') {
    return err.code;
  }
  if (err instanceof Error) {
    const match = err.message.match(/\b(auth\/[a-z0-9-]+)\b/i);
    if (match?.[1]) return match[1].toLowerCase();
  }
  return '';
}

export function getFriendlyFirebaseAuthError(err: unknown): string {
  const code = getFirebaseAuthErrorCode(err);
  switch (code) {
    case 'auth/multi-factor-auth-required':
      return 'Tu cuenta tiene activada la verificación en dos pasos (2FA). Ingresa el código de seguridad para completar el acceso.';
    case 'auth/popup-closed-by-user':
      return 'Cerraste la ventana de Google antes de completar el inicio de sesión.';
    case 'auth/cancelled-popup-request':
      return 'Ya hay una ventana de autenticación en curso. Completa o cierra la ventana anterior.';
    case 'auth/popup-blocked':
      return 'El navegador bloqueó la ventana emergente de Google. Permite las ventanas emergentes para este sitio e intenta de nuevo.';
    case 'auth/account-exists-with-different-credential':
      return 'Este correo ya existe con otro método de acceso. Inicia sesión con tu método anterior o vincula Google desde "Mi seguridad".';
    case 'auth/network-request-failed':
      return 'Sin conexión o red inestable al contactar a Google. Verifica tu internet e intenta nuevamente.';
    case 'auth/unauthorized-domain':
      return 'Este dominio aún no está autorizado en Firebase Authentication (Consola Firebase > Authentication > Settings > Authorized domains).';
    case 'auth/invalid-verification-code':
      return 'El código de verificación de 6 dígitos es incorrecto. Verifica e intenta nuevamente.';
    case 'auth/code-expired':
      return 'El código de verificación expiró. Solicita un nuevo código para continuar.';
    case 'auth/missing-verification-code':
      return 'Ingresa el código de 6 dígitos para continuar.';
    case 'auth/unverified-email':
      return 'Tu correo en Google aún no está verificado. Haz clic en "Enviar correo de verificación" antes de activar 2FA.';
    case 'auth/requires-recent-login':
      return 'Por seguridad, confirma nuevamente tu sesión con Google antes de cambiar factores de autenticación.';
    case 'auth/operation-not-allowed':
      return 'La aplicación autenticadora (TOTP) no está habilitada todavía en Firebase Authentication.';
    case 'auth/too-many-requests':
      return 'Demasiados intentos en poco tiempo. Espera unos minutos antes de volver a intentarlo.';
    case 'auth/user-disabled':
      return 'Esta cuenta fue deshabilitada por administración en Firebase Authentication.';
    case 'auth/maximum-second-factor-count-exceeded':
      return 'Ya alcanzaste el número máximo de factores de verificación permitidos en esta cuenta.';
    case 'auth/second-factor-already-in-use':
      return 'Esa aplicación autenticadora ya está inscrita como segundo factor en tu cuenta.';
    default:
      if (err instanceof Error && err.message.trim()) {
        return err.message;
      }
      return 'No se pudo completar la autenticación con Google. Intenta de nuevo.';
  }
}

export function validateWorkspaceDomain(user: User): { ok: boolean; message?: string } {
  if (!CONFIGURED_WORKSPACE_DOMAIN) return { ok: true };
  const email = (user.email || '').trim().toLowerCase();
  const domain = email.split('@')[1] || '';
  if (domain === CONFIGURED_WORKSPACE_DOMAIN) {
    return { ok: true };
  }
  return {
    ok: false,
    message: `Acceso restringido al dominio institucional @${CONFIGURED_WORKSPACE_DOMAIN}. Ingresaste con ${email || 'un correo no autorizado'}.`,
  };
}

export type GoogleSignInOutcome =
  | {
      status: 'authenticated';
      user: User;
      accessToken: string;
    }
  | {
      status: 'mfa_required';
      resolver: MultiFactorResolver;
      hints: MultiFactorInfo[];
    };

async function syncSecurityBestEffort(user: User): Promise<void> {
  try {
    const enrolled = multiFactor(user).enrolledFactors || [];
    await syncFirebaseUserSecurityRecord({
      uid: user.uid,
      email: user.email || '',
      displayName: user.displayName,
      emailVerified: user.emailVerified,
      mfaCount: enrolled.length,
      providerIds: user.providerData.map((p) => p.providerId),
    });
  } catch {
    // No bloquear sesión por errores de escritura en metadatos
  }
}

export const initWorkspaceAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
) => {
  return onAuthStateChanged(firebaseAuth, (user: User | null) => {
    if (user) {
      if (cachedAccessToken) {
        onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        onAuthFailure?.();
      }
    } else {
      cachedAccessToken = null;
      onAuthFailure?.();
    }
  });
};

export const googleWorkspaceSignIn = async (
  loginHintEmail?: string
): Promise<GoogleSignInOutcome> => {
  const provider = createGoogleWorkspaceProvider(loginHintEmail);
  try {
    isSigningIn = true;
    const result = await signInWithPopup(firebaseAuth, provider);
    const domainCheck = validateWorkspaceDomain(result.user);
    if (!domainCheck.ok) {
      await firebaseAuth.signOut();
      cachedAccessToken = null;
      throw new Error(domainCheck.message);
    }
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('No se recibió el token de acceso de Google Workspace.');
    }
    cachedAccessToken = credential.accessToken;
    void syncSecurityBestEffort(result.user);
    return { status: 'authenticated', user: result.user, accessToken: cachedAccessToken };
  } catch (err) {
    const code = getFirebaseAuthErrorCode(err);
    if (code === 'auth/multi-factor-auth-required') {
      const resolver = getMultiFactorResolver(firebaseAuth, err as MultiFactorError);
      return {
        status: 'mfa_required',
        resolver,
        hints: resolver.hints,
      };
    }
    throw new Error(getFriendlyFirebaseAuthError(err));
  } finally {
    isSigningIn = false;
  }
};

async function finishMfaSignInWithAssertion(
  resolver: MultiFactorResolver,
  assertion: ReturnType<typeof TotpMultiFactorGenerator.assertionForSignIn>,
  loginHintEmail?: string
): Promise<{ user: User; accessToken: string }> {
  try {
    isSigningIn = true;
    const credentialResult = await resolver.resolveSignIn(assertion);
    const user = credentialResult.user;
    const domainCheck = validateWorkspaceDomain(user);
    if (!domainCheck.ok) {
      await firebaseAuth.signOut();
      cachedAccessToken = null;
      throw new Error(domainCheck.message);
    }

    let oauthToken = GoogleAuthProvider.credentialFromResult(credentialResult)?.accessToken || null;
    if (!oauthToken) {
      // Después de resolver 2FA, reautenticamos una vez el token OAuth de Google para Gmail/Drive/Docs
      const provider = createGoogleWorkspaceProvider(user.email || loginHintEmail);
      const reauthResult = await reauthenticateWithPopup(user, provider);
      oauthToken = GoogleAuthProvider.credentialFromResult(reauthResult)?.accessToken || null;
    }

    if (!oauthToken) {
      throw new Error(
        'Se completó la verificación 2FA, pero no se obtuvo permiso OAuth de Gmail/Drive/Docs. Intenta reconectar Google.'
      );
    }

    cachedAccessToken = oauthToken;
    void syncSecurityBestEffort(user);
    return { user, accessToken: oauthToken };
  } catch (err) {
    throw new Error(getFriendlyFirebaseAuthError(err));
  } finally {
    isSigningIn = false;
  }
}

export async function completeMfaTotpSignIn(params: {
  resolver: MultiFactorResolver;
  hintUid: string;
  code: string;
  loginHintEmail?: string;
}): Promise<{ user: User; accessToken: string }> {
  const assertion = TotpMultiFactorGenerator.assertionForSignIn(
    params.hintUid,
    params.code.trim()
  );
  return finishMfaSignInWithAssertion(params.resolver, assertion, params.loginHintEmail);
}

export function getCurrentFirebaseUser(): User | null {
  return firebaseAuth.currentUser;
}

export function getEnrolledMfaFactors(user: User | null): MultiFactorInfo[] {
  if (!user) return [];
  try {
    return multiFactor(user).enrolledFactors || [];
  } catch {
    return [];
  }
}

export async function sendCurrentUserVerificationEmail(user: User): Promise<void> {
  try {
    await sendEmailVerification(user);
  } catch (err) {
    throw new Error(getFriendlyFirebaseAuthError(err));
  }
}

export async function refreshFirebaseSessionWithGoogle(user: User): Promise<User> {
  try {
    isSigningIn = true;
    const provider = createGoogleWorkspaceProvider(user.email || undefined);
    const res = await reauthenticateWithPopup(user, provider);
    const token = GoogleAuthProvider.credentialFromResult(res)?.accessToken;
    if (token) cachedAccessToken = token;
    await res.user.reload();
    return res.user;
  } catch (err) {
    throw new Error(getFriendlyFirebaseAuthError(err));
  } finally {
    isSigningIn = false;
  }
}

export async function startTotpMfaEnrollment(user: User): Promise<{
  secret: TotpSecret;
  secretKey: string;
  otpauthUrl: string;
}> {
  try {
    const session = await multiFactor(user).getSession();
    const secret = await TotpMultiFactorGenerator.generateSecret(session);
    const accountLabel = user.email || 'consejero@cmjflandes.gov.co';
    const otpauthUrl = secret.generateQrCodeUrl(accountLabel, 'CMJ Flandes');
    return {
      secret,
      secretKey: secret.secretKey,
      otpauthUrl,
    };
  } catch (err) {
    throw new Error(getFriendlyFirebaseAuthError(err));
  }
}

export async function finishTotpMfaEnrollment(params: {
  user: User;
  secret: TotpSecret;
  code: string;
  displayName?: string;
}): Promise<void> {
  try {
    const assertion = TotpMultiFactorGenerator.assertionForEnrollment(
      params.secret,
      params.code.trim()
    );
    await multiFactor(params.user).enroll(
      assertion,
      params.displayName?.trim() || 'App Autenticadora CMJ'
    );
    await params.user.reload();
    void syncSecurityBestEffort(params.user);
  } catch (err) {
    throw new Error(getFriendlyFirebaseAuthError(err));
  }
}

export async function unenrollMfaFactor(user: User, factor: MultiFactorInfo): Promise<void> {
  try {
    await multiFactor(user).unenroll(factor);
    await user.reload();
    void syncSecurityBestEffort(user);
  } catch (err) {
    throw new Error(getFriendlyFirebaseAuthError(err));
  }
}

export const getWorkspaceAccessToken = async (): Promise<string | null> => {
  return cachedAccessToken;
};

export const clearWorkspaceAccessToken = () => {
  cachedAccessToken = null;
};

export const workspaceSignOut = async () => {
  cachedAccessToken = null;
  await firebaseAuth.signOut();
};
