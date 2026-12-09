import React, { useCallback, useEffect, useMemo, useState } from 'react';
import type { MultiFactorResolver, User } from 'firebase/auth';
import {
  AlertTriangle,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Folder,
  FolderOpen,
  HardDrive,
  Inbox,
  Loader2,
  LogOut,
  Mail,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Send,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import {
  appendTextToGoogleDoc,
  createGoogleDoc,
  getGmailMessageDetail,
  getGoogleDocContent,
  listDriveFiles,
  listGmailMessages,
  renameDriveFile,
  sendGmailMessage,
  trashDriveFile,
  trashGmailMessage,
  WorkspaceAuthError,
  type DriveFileItem,
  type DriveFilterKind,
  type GmailMessageDetail,
  type GmailMessageSummary,
  type GoogleDocContent,
} from '../../lib/googleWorkspaceApi';
import {
  clearWorkspaceAccessToken,
  getCurrentFirebaseUser,
  getWorkspaceAccessToken,
  googleWorkspaceSignIn,
  initWorkspaceAuth,
  workspaceSignOut,
} from '../../lib/googleWorkspaceAuth';
import type { PortalActa } from '../../types/cmj';
import { MfaChallengeModal } from '../auth/MfaChallengeModal';
import { useToast } from '../ToastProvider';
import { MySecuritySection } from './MySecuritySection';

export type WorkspaceTab = 'gmail' | 'drive' | 'docs' | 'seguridad';

interface PendingWorkspaceAction {
  title: string;
  description: string;
  details: string[];
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => Promise<void>;
}

function GoogleSignInButton({
  disabled,
  onClick,
}: {
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="gsi-material-button"
    >
      <div className="gsi-material-button-state" />
      <div className="gsi-material-button-content-wrapper">
        <div className="gsi-material-button-icon">
          <svg
            version="1.1"
            xmlns="http://www.w3.org/2000/svg"
            viewBox="0 0 48 48"
            className="block w-5 h-5"
          >
            <path
              fill="#EA4335"
              d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
            />
            <path
              fill="#4285F4"
              d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
            />
            <path
              fill="#FBBC05"
              d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
            />
            <path
              fill="#34A853"
              d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
            />
            <path fill="none" d="M0 0h48v48H0z" />
          </svg>
        </div>
        <span className="gsi-material-button-contents">Conectar con Google</span>
      </div>
    </button>
  );
}

function formatDriveMimeLabel(mimeType: string): string {
  if (mimeType === 'application/vnd.google-apps.document') return 'Google Docs';
  if (mimeType === 'application/vnd.google-apps.spreadsheet') return 'Google Sheets';
  if (mimeType === 'application/vnd.google-apps.presentation') return 'Google Slides';
  if (mimeType === 'application/vnd.google-apps.folder') return 'Carpeta';
  if (mimeType === 'application/pdf') return 'PDF';
  return 'Archivo';
}

function formatDateShort(raw?: string): string {
  if (!raw) return '—';
  const parsed = Date.parse(raw);
  if (Number.isNaN(parsed)) return raw;
  return new Date(parsed).toLocaleString('es-CO', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}

function buildActaDocText(acta: PortalActa): string {
  return [
    `CONSEJO MUNICIPAL DE JUVENTUDES — FLANDES, TOLIMA`,
    `Acta ${acta.consecutive}: ${acta.title}`,
    `Fecha de sesión: ${acta.meetingDate}${acta.location ? ` · Lugar: ${acta.location}` : ''}`,
    `Elaboró: ${acta.authorName || 'Secretaría CMJ'}`,
    '',
    'ORDEN DEL DÍA:',
    acta.agenda || 'Sin puntos registrados.',
    '',
    'DESARROLLO:',
    acta.development || 'Pendiente de redacción.',
    '',
    'PROPOSICIONES Y VARIOS:',
    acta.propositions || 'Sin proposiciones registradas.',
    ...(acta.commitmentsSummary
      ? ['', 'COMPROMISOS:', acta.commitmentsSummary]
      : []),
  ].join('\n');
}

export function GoogleWorkspaceModule({
  actas = [],
  portalEmail,
  portalRoleLabel,
  initialTab,
}: {
  actas?: PortalActa[];
  portalEmail?: string;
  portalRoleLabel?: string;
  initialTab?: WorkspaceTab;
}) {
  const { showToast } = useToast();

  const [needsAuth, setNeedsAuth] = useState(true);
  const [googleUser, setGoogleUser] = useState<User | null>(() => getCurrentFirebaseUser());
  const [accessToken, setAccessToken] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  const [mfaResolver, setMfaResolver] = useState<MultiFactorResolver | null>(null);
  const [mfaModalOpen, setMfaModalOpen] = useState(false);

  const [activeTab, setActiveTab] = useState<WorkspaceTab>(initialTab || 'gmail');

  useEffect(() => {
    if (initialTab) {
      setActiveTab(initialTab);
    }
  }, [initialTab]);

  // Gmail state
  const [gmailQuery, setGmailQuery] = useState('');
  const [gmailLoading, setGmailLoading] = useState(false);
  const [gmailMessages, setGmailMessages] = useState<GmailMessageSummary[]>([]);
  const [selectedMessage, setSelectedMessage] = useState<GmailMessageDetail | null>(null);
  const [loadingMessageDetail, setLoadingMessageDetail] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);
  const [composeTo, setComposeTo] = useState('');
  const [composeSubject, setComposeSubject] = useState('');
  const [composeBody, setComposeBody] = useState('');

  // Drive state
  const [driveSearch, setDriveSearch] = useState('');
  const [driveFilter, setDriveFilter] = useState<DriveFilterKind>('all');
  const [driveLoading, setDriveLoading] = useState(false);
  const [driveFiles, setDriveFiles] = useState<DriveFileItem[]>([]);
  const [renamingFileId, setRenamingFileId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState('');

  // Docs state
  const [docsLoading, setDocsLoading] = useState(false);
  const [docsList, setDocsList] = useState<DriveFileItem[]>([]);
  const [selectedDoc, setSelectedDoc] = useState<GoogleDocContent | null>(null);
  const [loadingDocDetail, setLoadingDocDetail] = useState(false);
  const [newDocTitle, setNewDocTitle] = useState('');
  const [newDocContent, setNewDocContent] = useState('');
  const [appendText, setAppendText] = useState('');
  const [selectedActaImportId, setSelectedActaImportId] = useState('');

  // Mandatory explicit confirmation modal before any mutating or destructive action
  const [pendingAction, setPendingAction] = useState<PendingWorkspaceAction | null>(null);
  const [executingAction, setExecutingAction] = useState(false);

  const handleAuthExpired = useCallback(() => {
    clearWorkspaceAccessToken();
    setAccessToken(null);
    setNeedsAuth(true);
    showToast('Tu sesión de Google Workspace expiró. Vuelve a iniciar sesión.', 'info');
  }, [showToast]);

  useEffect(() => {
    const unsubscribe = initWorkspaceAuth(
      (user, token) => {
        setGoogleUser(user);
        setAccessToken(token);
        setNeedsAuth(false);
      },
      () => {
        setGoogleUser(getCurrentFirebaseUser());
        setAccessToken(null);
        setNeedsAuth(true);
      }
    );
    return () => unsubscribe();
  }, []);

  const ensureToken = useCallback(async (): Promise<string | null> => {
    const token = accessToken || (await getWorkspaceAccessToken());
    if (!token) {
      setNeedsAuth(true);
      return null;
    }
    return token;
  }, [accessToken]);

  const loadGmail = useCallback(
    async (tokenOverride?: string) => {
      const token = tokenOverride || (await ensureToken());
      if (!token) return;
      setGmailLoading(true);
      try {
        const items = await listGmailMessages(token, gmailQuery, 12);
        setGmailMessages(items);
      } catch (err) {
        if (err instanceof WorkspaceAuthError) {
          handleAuthExpired();
        } else {
          showToast(err instanceof Error ? err.message : 'Error al cargar Gmail.', 'error');
        }
      } finally {
        setGmailLoading(false);
      }
    },
    [ensureToken, gmailQuery, handleAuthExpired, showToast]
  );

  const loadDrive = useCallback(
    async (tokenOverride?: string) => {
      const token = tokenOverride || (await ensureToken());
      if (!token) return;
      setDriveLoading(true);
      try {
        const files = await listDriveFiles(token, {
          search: driveSearch,
          filter: driveFilter,
          pageSize: 24,
        });
        setDriveFiles(files);
      } catch (err) {
        if (err instanceof WorkspaceAuthError) {
          handleAuthExpired();
        } else {
          showToast(err instanceof Error ? err.message : 'Error al cargar Google Drive.', 'error');
        }
      } finally {
        setDriveLoading(false);
      }
    },
    [driveFilter, driveSearch, ensureToken, handleAuthExpired, showToast]
  );

  const loadDocsList = useCallback(
    async (tokenOverride?: string) => {
      const token = tokenOverride || (await ensureToken());
      if (!token) return;
      setDocsLoading(true);
      try {
        const files = await listDriveFiles(token, { filter: 'docs', pageSize: 20 });
        setDocsList(files);
      } catch (err) {
        if (err instanceof WorkspaceAuthError) {
          handleAuthExpired();
        } else {
          showToast(err instanceof Error ? err.message : 'Error al listar Google Docs.', 'error');
        }
      } finally {
        setDocsLoading(false);
      }
    },
    [ensureToken, handleAuthExpired, showToast]
  );

  useEffect(() => {
    if (!accessToken || needsAuth) return;
    if (activeTab === 'gmail') void loadGmail(accessToken);
    else if (activeTab === 'drive') void loadDrive(accessToken);
    else if (activeTab === 'docs') void loadDocsList(accessToken);
  }, [accessToken, activeTab, needsAuth, loadGmail, loadDrive, loadDocsList]);

  const handleSignIn = async () => {
    setIsLoggingIn(true);
    try {
      const outcome = await googleWorkspaceSignIn(portalEmail);
      if (outcome.status === 'authenticated') {
        setGoogleUser(outcome.user);
        setAccessToken(outcome.accessToken);
        setNeedsAuth(false);
        showToast('Cuenta de Google Workspace conectada.', 'success');
      } else if (outcome.status === 'mfa_required') {
        setMfaResolver(outcome.resolver);
        setMfaModalOpen(true);
        showToast(
          'Tu cuenta Google requiere verificación en dos pasos (2FA).',
          'info'
        );
      }
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'No se pudo completar el inicio de sesión con Google.',
        'error'
      );
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleSignOut = async () => {
    await workspaceSignOut();
    setGoogleUser(null);
    setAccessToken(null);
    setNeedsAuth(true);
    setGmailMessages([]);
    setSelectedMessage(null);
    setDriveFiles([]);
    setDocsList([]);
    setSelectedDoc(null);
    showToast('Cuenta de Google Workspace desconectada.', 'info');
  };

  const handleSelectGmailMessage = async (msg: GmailMessageSummary) => {
    const token = await ensureToken();
    if (!token) return;
    setLoadingMessageDetail(true);
    try {
      const detail = await getGmailMessageDetail(token, msg.id);
      setSelectedMessage(detail);
    } catch (err) {
      if (err instanceof WorkspaceAuthError) handleAuthExpired();
      else showToast(err instanceof Error ? err.message : 'No se pudo leer el correo.', 'error');
    } finally {
      setLoadingMessageDetail(false);
    }
  };

  const handleOpenDocDetail = async (documentId: string) => {
    const token = await ensureToken();
    if (!token) return;
    setLoadingDocDetail(true);
    try {
      const doc = await getGoogleDocContent(token, documentId);
      setSelectedDoc(doc);
      setActiveTab('docs');
    } catch (err) {
      if (err instanceof WorkspaceAuthError) handleAuthExpired();
      else showToast(err instanceof Error ? err.message : 'No se pudo abrir el documento.', 'error');
    } finally {
      setLoadingDocDetail(false);
    }
  };

  const requestSendGmailConfirmation = (e: React.FormEvent) => {
    e.preventDefault();
    if (!composeTo.trim() || !composeSubject.trim() || !composeBody.trim()) {
      showToast('Completa destinatario, asunto y mensaje antes de enviar.', 'error');
      return;
    }
    setPendingAction({
      title: 'Confirmar envío de correo en Gmail',
      description: 'Se enviará un correo electrónico desde tu cuenta conectada de Google.',
      details: [
        `Para: ${composeTo.trim()}`,
        `Asunto: ${composeSubject.trim()}`,
      ],
      confirmLabel: 'Enviar correo',
      onConfirm: async () => {
        const token = await ensureToken();
        if (!token) return;
        await sendGmailMessage(token, {
          to: composeTo.trim(),
          subject: composeSubject.trim(),
          body: composeBody.trim(),
        });
        setComposeOpen(false);
        setComposeTo('');
        setComposeSubject('');
        setComposeBody('');
        showToast('Correo enviado mediante Gmail.', 'success');
        await loadGmail(token);
      },
    });
  };

  const requestTrashGmailConfirmation = (msg: GmailMessageDetail) => {
    setPendingAction({
      title: 'Confirmar envío a la papelera',
      description: 'Este mensaje se moverá a la papelera de tu cuenta de Gmail.',
      details: [`Asunto: ${msg.subject}`, `De: ${msg.from}`],
      confirmLabel: 'Mover a papelera',
      danger: true,
      onConfirm: async () => {
        const token = await ensureToken();
        if (!token) return;
        await trashGmailMessage(token, msg.id);
        setSelectedMessage(null);
        showToast('Mensaje movido a la papelera de Gmail.', 'success');
        await loadGmail(token);
      },
    });
  };

  const requestRenameDriveConfirmation = (file: DriveFileItem) => {
    if (!renameValue.trim() || renameValue.trim() === file.name) {
      setRenamingFileId(null);
      return;
    }
    const nextName = renameValue.trim();
    setPendingAction({
      title: 'Confirmar cambio de nombre en Google Drive',
      description: 'Se actualizará el nombre del archivo en tu unidad de Google Drive.',
      details: [`Nombre actual: ${file.name}`, `Nuevo nombre: ${nextName}`],
      confirmLabel: 'Renombrar archivo',
      onConfirm: async () => {
        const token = await ensureToken();
        if (!token) return;
        await renameDriveFile(token, file.id, nextName);
        setRenamingFileId(null);
        setRenameValue('');
        showToast('Archivo renombrado en Google Drive.', 'success');
        await loadDrive(token);
      },
    });
  };

  const requestTrashDriveConfirmation = (file: DriveFileItem) => {
    setPendingAction({
      title: 'Confirmar envío a la papelera en Google Drive',
      description: 'El archivo seleccionado será enviado a la papelera de Google Drive.',
      details: [`Archivo: ${file.name}`, `Tipo: ${formatDriveMimeLabel(file.mimeType)}`],
      confirmLabel: 'Enviar a papelera',
      danger: true,
      onConfirm: async () => {
        const token = await ensureToken();
        if (!token) return;
        await trashDriveFile(token, file.id);
        showToast('Archivo enviado a la papelera de Drive.', 'success');
        await loadDrive(token);
      },
    });
  };

  const requestCreateDocConfirmation = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newDocTitle.trim()) {
      showToast('Ingresa un título para el nuevo documento de Google Docs.', 'error');
      return;
    }
    setPendingAction({
      title: 'Confirmar creación en Google Docs',
      description: 'Se creará un nuevo documento en tu cuenta de Google Docs y Drive.',
      details: [
        `Título: ${newDocTitle.trim()}`,
        `Contenido inicial: ${newDocContent.trim() ? `${newDocContent.trim().length} caracteres` : 'Documento en blanco'}`,
      ],
      confirmLabel: 'Crear Google Doc',
      onConfirm: async () => {
        const token = await ensureToken();
        if (!token) return;
        const created = await createGoogleDoc(token, {
          title: newDocTitle.trim(),
          initialContent: newDocContent,
        });
        setNewDocTitle('');
        setNewDocContent('');
        setSelectedActaImportId('');
        showToast('Documento creado en Google Docs.', 'success');
        await loadDocsList(token);
        await handleOpenDocDetail(created.documentId);
      },
    });
  };

  const requestAppendDocConfirmation = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDoc || !appendText.trim()) {
      showToast('Escribe el texto que deseas agregar al documento.', 'error');
      return;
    }
    const docId = selectedDoc.documentId;
    const docTitle = selectedDoc.title;
    const text = appendText.trim();
    setPendingAction({
      title: 'Confirmar edición de Google Doc',
      description: 'Se añadirá nuevo contenido al final del documento seleccionado.',
      details: [
        `Documento: ${docTitle}`,
        `Texto a agregar: "${text.slice(0, 120)}${text.length > 120 ? '...' : ''}"`,
      ],
      confirmLabel: 'Agregar al documento',
      onConfirm: async () => {
        const token = await ensureToken();
        if (!token) return;
        await appendTextToGoogleDoc(token, docId, text);
        setAppendText('');
        showToast('Contenido añadido al Google Doc.', 'success');
        await handleOpenDocDetail(docId);
      },
    });
  };

  const executeConfirmedAction = async () => {
    if (!pendingAction) return;
    setExecutingAction(true);
    try {
      await pendingAction.onConfirm();
      setPendingAction(null);
    } catch (err) {
      if (err instanceof WorkspaceAuthError) {
        setPendingAction(null);
        handleAuthExpired();
      } else {
        showToast(
          err instanceof Error ? err.message : 'No se pudo completar la operación.',
          'error'
        );
      }
    } finally {
      setExecutingAction(false);
    }
  };

  const handleImportActaToDocForm = (actaId: string) => {
    setSelectedActaImportId(actaId);
    const found = actas.find((a) => a.id === actaId);
    if (!found) return;
    setNewDocTitle(`Acta CMJ Flandes ${found.consecutive} — ${found.title}`);
    setNewDocContent(buildActaDocText(found));
  };

  const sortedActas = useMemo(
    () => [...actas].sort((a, b) => (b.meetingDate || '').localeCompare(a.meetingDate || '')),
    [actas]
  );

  return (
    <div className="space-y-6">
      <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <p className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            Integración institucional · Google Workspace
          </p>
          <h2 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
            Gmail, Google Drive y Google Docs
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Consulta y envía comunicaciones oficiales, revisa archivos de Drive y redacta actas o documentos en Google Docs con confirmación previa.
          </p>
        </div>

        {!needsAuth && googleUser && (
          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 px-3.5 py-2 text-xs">
              <p className="font-bold text-slate-900 dark:text-white">
                {googleUser.displayName || 'Cuenta Google conectada'}
              </p>
              <p className="text-slate-600 dark:text-slate-300">{googleUser.email}</p>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              className="min-h-[40px] inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <LogOut className="h-4 w-4" />
              Desconectar
            </button>
          </div>
        )}
      </div>

      {/* Sub-navegación de servicios Workspace y Mi seguridad */}
      <div className="flex flex-wrap items-center gap-2.5">
        {(
          [
            ['gmail', 'Gmail', Mail],
            ['drive', 'Google Drive', HardDrive],
            ['docs', 'Google Docs', FileText],
            ['seguridad', 'Mi seguridad', ShieldCheck],
          ] as const
        ).map(([tabId, label, Icon]) => (
          <button
            key={tabId}
            type="button"
            onClick={() => setActiveTab(tabId)}
            className={`min-h-[42px] inline-flex items-center gap-2 rounded-2xl px-4 py-2 text-sm font-bold transition-colors cursor-pointer whitespace-nowrap ${
              activeTab === tabId
                ? 'bg-emerald-700 text-white'
                : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            <Icon className="h-4 w-4 shrink-0" />
            {label}
          </button>
        ))}
      </div>

      {activeTab === 'seguridad' ? (
        <MySecuritySection
          portalEmail={portalEmail}
          portalRoleLabel={portalRoleLabel}
          googleUser={googleUser}
          isLoggingInGoogle={isLoggingIn}
          onConnectGoogle={() => void handleSignIn()}
          onGoogleUserRefreshed={(u) => setGoogleUser(u)}
        />
      ) : needsAuth || !accessToken ? (
        <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 sm:p-10 text-center space-y-6 max-w-2xl mx-auto">
          <div className="grid grid-cols-3 gap-3 max-w-sm mx-auto">
            <div className="rounded-2xl border border-rose-200 dark:border-rose-900/50 bg-rose-50/70 dark:bg-rose-950/30 p-3 flex flex-col items-center gap-1.5">
              <Mail className="h-5 w-5 text-rose-600 dark:text-rose-400" />
              <span className="text-xs font-bold text-slate-800 dark:text-slate-200">Gmail</span>
            </div>
            <div className="rounded-2xl border border-sky-200 dark:border-sky-900/50 bg-sky-50/70 dark:bg-sky-950/30 p-3 flex flex-col items-center gap-1.5">
              <HardDrive className="h-5 w-5 text-sky-600 dark:text-sky-400" />
              <span className="text-xs font-bold text-slate-800 dark:text-slate-200">Drive</span>
            </div>
            <div className="rounded-2xl border border-indigo-200 dark:border-indigo-900/50 bg-indigo-50/70 dark:bg-indigo-950/30 p-3 flex flex-col items-center gap-1.5">
              <FileText className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
              <span className="text-xs font-bold text-slate-800 dark:text-slate-200">Docs</span>
            </div>
          </div>

          <div className="space-y-2">
            <h3 className="font-display text-lg sm:text-xl font-extrabold text-slate-900 dark:text-white">
              Conecta tu cuenta de Google para empezar
            </h3>
            <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Todos los usuarios habilitados en el CMJ Flandes pueden conectar su cuenta de Google personal o institucional. Tu token se conserva solo en memoria durante la sesión activa y nunca se modifican archivos o correos sin tu confirmación previa.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-1">
            <GoogleSignInButton disabled={isLoggingIn} onClick={handleSignIn} />
            <button
              type="button"
              onClick={() => setActiveTab('seguridad')}
              className="min-h-[42px] inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 px-4 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <ShieldCheck className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
              Mi seguridad (2FA opcional)
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-5">

          {/* PANEL GMAIL */}
          {activeTab === 'gmail' && (
            <div className="space-y-4">
              <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void loadGmail();
                  }}
                  className="flex flex-1 items-center gap-2"
                >
                  <div className="relative flex-1 max-w-md">
                    <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={gmailQuery}
                      onChange={(e) => setGmailQuery(e.target.value)}
                      placeholder="Buscar correos en Gmail (ej. from:alcaldia o acta)..."
                      className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-10 pr-3.5 text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={gmailLoading}
                    className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${gmailLoading ? 'animate-spin' : ''}`} />
                    Actualizar
                  </button>
                </form>

                <button
                  type="button"
                  onClick={() => setComposeOpen((v) => !v)}
                  className="min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-4 text-xs font-bold text-white cursor-pointer"
                >
                  <Send className="h-3.5 w-3.5" />
                  {composeOpen ? 'Cerrar redacción' : 'Redactar correo'}
                </button>
              </div>

              {composeOpen && (
                <form
                  onSubmit={requestSendGmailConfirmation}
                  className="rounded-3xl border border-emerald-200 dark:border-emerald-900/60 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
                      Nuevo correo mediante Gmail
                    </h3>
                    <button
                      type="button"
                      onClick={() => setComposeOpen(false)}
                      className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                        Destinatario (Para)
                      </label>
                      <input
                        type="email"
                        required
                        value={composeTo}
                        onChange={(e) => setComposeTo(e.target.value)}
                        placeholder="correo@entidad.gov.co"
                        className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 text-sm text-slate-900 dark:text-white"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                        Asunto
                      </label>
                      <input
                        type="text"
                        required
                        value={composeSubject}
                        onChange={(e) => setComposeSubject(e.target.value)}
                        placeholder="Oficio / Citación CMJ Flandes"
                        className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 text-sm text-slate-900 dark:text-white"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                      Mensaje
                    </label>
                    <textarea
                      rows={5}
                      required
                      value={composeBody}
                      onChange={(e) => setComposeBody(e.target.value)}
                      placeholder="Redacta el mensaje oficial..."
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3.5 text-sm text-slate-900 dark:text-white"
                    />
                  </div>

                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setComposeOpen(false)}
                      className="min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                    >
                      Cancelar
                    </button>
                    <button
                      type="submit"
                      className="min-h-[42px] inline-flex items-center gap-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-4 text-xs font-bold text-white cursor-pointer"
                    >
                      <Send className="h-3.5 w-3.5" />
                      Revisar y enviar
                    </button>
                  </div>
                </form>
              )}

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
                <div className="lg:col-span-5 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <span className="inline-flex items-center gap-2 text-xs font-bold text-slate-700 dark:text-slate-200">
                      <Inbox className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                      Bandeja reciente ({gmailMessages.length})
                    </span>
                  </div>
                  <div className="max-h-[460px] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                    {gmailLoading ? (
                      <div className="p-8 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Consultando Gmail...
                      </div>
                    ) : gmailMessages.length === 0 ? (
                      <div className="p-8 text-center text-xs text-slate-500">
                        No se encontraron mensajes con ese criterio.
                      </div>
                    ) : (
                      gmailMessages.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => void handleSelectGmailMessage(m)}
                          className={`w-full text-left p-4 space-y-1 transition-colors cursor-pointer ${
                            selectedMessage?.id === m.id
                              ? 'bg-emerald-50/70 dark:bg-emerald-950/30'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                          }`}
                        >
                          <p className="text-xs font-bold text-slate-900 dark:text-white line-clamp-1">
                            {m.subject}
                          </p>
                          <p className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400 line-clamp-1">
                            {m.from}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 line-clamp-2">
                            {m.snippet}
                          </p>
                        </button>
                      ))
                    )}
                  </div>
                </div>

                <div className="lg:col-span-7 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 min-h-[340px]">
                  {loadingMessageDetail ? (
                    <div className="h-60 flex items-center justify-center gap-2 text-xs text-slate-500">
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Cargando contenido del correo...
                    </div>
                  ) : selectedMessage ? (
                    <div className="space-y-4">
                      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
                        <div className="space-y-1">
                          <h4 className="font-display text-lg font-extrabold text-slate-900 dark:text-white">
                            {selectedMessage.subject}
                          </h4>
                          <p className="text-xs text-slate-600 dark:text-slate-300">
                            <strong>De:</strong> {selectedMessage.from}
                          </p>
                          {selectedMessage.to && (
                            <p className="text-xs text-slate-500 dark:text-slate-400">
                              <strong>Para:</strong> {selectedMessage.to}
                            </p>
                          )}
                          <p className="text-[11px] text-slate-400">{selectedMessage.date}</p>
                        </div>
                        <button
                          type="button"
                          onClick={() => requestTrashGmailConfirmation(selectedMessage)}
                          className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 px-3 text-xs font-bold text-rose-700 dark:text-rose-300 hover:bg-rose-100 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Papelera
                        </button>
                      </div>
                      <pre className="whitespace-pre-wrap font-sans text-sm text-slate-700 dark:text-slate-200 leading-relaxed max-h-[340px] overflow-y-auto">
                        {selectedMessage.bodyText}
                      </pre>
                    </div>
                  ) : (
                    <div className="h-64 flex flex-col items-center justify-center text-center gap-2 text-slate-500 dark:text-slate-400">
                      <Mail className="h-7 w-7 opacity-60" />
                      <p className="text-sm font-semibold">
                        Selecciona un correo de la lista para leer su contenido completo.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* PANEL GOOGLE DRIVE */}
          {activeTab === 'drive' && (
            <div className="space-y-4">
              <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void loadDrive();
                  }}
                  className="flex flex-1 items-center gap-2"
                >
                  <div className="relative flex-1 max-w-md">
                    <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={driveSearch}
                      onChange={(e) => setDriveSearch(e.target.value)}
                      placeholder="Buscar archivo por nombre en Google Drive..."
                      className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-10 pr-3.5 text-sm text-slate-900 dark:text-white"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={driveLoading}
                    className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${driveLoading ? 'animate-spin' : ''}`} />
                    Buscar
                  </button>
                </form>

                <div className="flex flex-wrap items-center gap-2">
                  {(
                    [
                      ['all', 'Todos'],
                      ['docs', 'Docs'],
                      ['sheets', 'Hojas'],
                      ['pdf', 'PDF'],
                      ['folders', 'Carpetas'],
                    ] as const
                  ).map(([fid, label]) => (
                    <button
                      key={fid}
                      type="button"
                      onClick={() => setDriveFilter(fid)}
                      className={`min-h-[36px] rounded-xl px-3 text-xs font-bold cursor-pointer ${
                        driveFilter === fid
                          ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                          : 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              {driveLoading ? (
                <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Consultando archivos de Google Drive...
                </div>
              ) : driveFiles.length === 0 ? (
                <div className="rounded-3xl border border-dashed border-slate-300 dark:border-slate-700 p-10 text-center text-sm text-slate-500">
                  No se encontraron archivos en Google Drive con ese filtro.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                  {driveFiles.map((file) => {
                    const isDoc = file.mimeType === 'application/vnd.google-apps.document';
                    const isFolder = file.mimeType === 'application/vnd.google-apps.folder';
                    const isSheet = file.mimeType === 'application/vnd.google-apps.spreadsheet';
                    const isRenaming = renamingFileId === file.id;

                    return (
                      <div
                        key={file.id}
                        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col justify-between gap-3"
                      >
                        <div className="space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <span className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 px-2.5 py-1 text-[11px] font-bold text-slate-700 dark:text-slate-200">
                              {isFolder ? (
                                <Folder className="h-3.5 w-3.5 text-amber-600" />
                              ) : isSheet ? (
                                <FileSpreadsheet className="h-3.5 w-3.5 text-emerald-600" />
                              ) : (
                                <FileText className="h-3.5 w-3.5 text-sky-600" />
                              )}
                              {formatDriveMimeLabel(file.mimeType)}
                            </span>
                            {file.webViewLink && (
                              <a
                                href={file.webViewLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-xs font-bold text-sky-700 dark:text-sky-400 hover:underline"
                              >
                                Abrir
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            )}
                          </div>

                          {isRenaming ? (
                            <div className="flex items-center gap-2">
                              <input
                                type="text"
                                value={renameValue}
                                onChange={(e) => setRenameValue(e.target.value)}
                                className="flex-1 min-h-[36px] rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 text-xs text-slate-900 dark:text-white"
                              />
                              <button
                                type="button"
                                onClick={() => requestRenameDriveConfirmation(file)}
                                className="min-h-[36px] rounded-lg bg-emerald-700 px-2.5 text-xs font-bold text-white cursor-pointer"
                              >
                                Guardar
                              </button>
                              <button
                                type="button"
                                onClick={() => setRenamingFileId(null)}
                                className="min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 px-2 text-xs text-slate-500 cursor-pointer"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ) : (
                            <h4 className="font-display text-sm font-bold text-slate-900 dark:text-white line-clamp-2">
                              {file.name}
                            </h4>
                          )}

                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            Actualizado: {formatDateShort(file.modifiedTime)}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-100 dark:border-slate-800">
                          {isDoc && (
                            <button
                              type="button"
                              onClick={() => void handleOpenDocDetail(file.id)}
                              className="min-h-[34px] inline-flex items-center gap-1 rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-900/60 px-2.5 text-xs font-bold text-sky-800 dark:text-sky-200 cursor-pointer"
                            >
                              <FolderOpen className="h-3.5 w-3.5" />
                              Leer en Docs
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingFileId(file.id);
                              setRenameValue(file.name);
                            }}
                            className="min-h-[34px] inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-2.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                          >
                            <Pencil className="h-3 w-3" />
                            Renombrar
                          </button>
                          <button
                            type="button"
                            onClick={() => requestTrashDriveConfirmation(file)}
                            className="min-h-[34px] inline-flex items-center gap-1 rounded-xl border border-rose-200 dark:border-rose-900/60 px-2.5 text-xs font-semibold text-rose-700 dark:text-rose-300 hover:bg-rose-50 dark:hover:bg-rose-950/30 cursor-pointer ml-auto"
                          >
                            <Trash2 className="h-3 w-3" />
                            Papelera
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* PANEL GOOGLE DOCS */}
          {activeTab === 'docs' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
              <div className="lg:col-span-5 space-y-5">
                {/* Crear nuevo Google Doc o exportar Acta */}
                <form
                  onSubmit={requestCreateDocConfirmation}
                  className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
                >
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
                      Crear nuevo Google Doc
                    </h3>
                  </div>

                  {sortedActas.length > 0 && (
                    <div className="space-y-1.5">
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                        Opcional: prellenar desde un Acta CMJ
                      </label>
                      <select
                        value={selectedActaImportId}
                        onChange={(e) => handleImportActaToDocForm(e.target.value)}
                        className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-xs text-slate-900 dark:text-white"
                      >
                        <option value="">Documento nuevo en blanco</option>
                        {sortedActas.slice(0, 20).map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.consecutive} — {a.title} ({a.meetingDate})
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                      Título del documento
                    </label>
                    <input
                      type="text"
                      required
                      value={newDocTitle}
                      onChange={(e) => setNewDocTitle(e.target.value)}
                      placeholder="Ej. Borrador Acta Plenaria CMJ Flandes"
                      className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 text-sm text-slate-900 dark:text-white"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                      Contenido inicial
                    </label>
                    <textarea
                      rows={4}
                      value={newDocContent}
                      onChange={(e) => setNewDocContent(e.target.value)}
                      placeholder="Texto inicial del documento (opcional)..."
                      className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 text-sm text-slate-900 dark:text-white"
                    />
                  </div>

                  <button
                    type="submit"
                    className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-4 text-xs font-bold text-white cursor-pointer"
                  >
                    <Plus className="h-4 w-4" />
                    Crear documento en Google Docs
                  </button>
                </form>

                {/* Lista de Google Docs existentes */}
                <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
                  <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
                    <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
                      Mis Google Docs ({docsList.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => void loadDocsList()}
                      className="text-xs font-bold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                    >
                      Actualizar
                    </button>
                  </div>
                  <div className="max-h-[300px] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                    {docsLoading ? (
                      <div className="p-6 text-center text-xs text-slate-500">
                        Cargando documentos...
                      </div>
                    ) : docsList.length === 0 ? (
                      <div className="p-6 text-center text-xs text-slate-500">
                        No hay documentos recientes en Google Docs.
                      </div>
                    ) : (
                      docsList.map((doc) => (
                        <button
                          key={doc.id}
                          type="button"
                          onClick={() => void handleOpenDocDetail(doc.id)}
                          className={`w-full text-left p-3.5 flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                            selectedDoc?.documentId === doc.id
                              ? 'bg-emerald-50/70 dark:bg-emerald-950/30'
                              : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                          }`}
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-900 dark:text-white truncate">
                              {doc.name}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {formatDateShort(doc.modifiedTime)}
                            </p>
                          </div>
                          <FileText className="h-4 w-4 text-sky-600 shrink-0" />
                        </button>
                      ))
                    )}
                  </div>
                </div>
              </div>

              <div className="lg:col-span-7 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5 min-h-[420px]">
                {loadingDocDetail ? (
                  <div className="h-64 flex items-center justify-center gap-2 text-xs text-slate-500">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Cargando documento de Google Docs...
                  </div>
                ) : selectedDoc ? (
                  <>
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-4">
                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-wider text-sky-700 dark:text-sky-400">
                          Google Docs
                        </p>
                        <h3 className="font-display text-lg font-extrabold text-slate-900 dark:text-white">
                          {selectedDoc.title}
                        </h3>
                      </div>
                      <a
                        href={`https://docs.google.com/document/d/${encodeURIComponent(
                          selectedDoc.documentId
                        )}/edit`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 text-xs font-bold text-sky-700 dark:text-sky-400 hover:bg-slate-50 dark:hover:bg-slate-800"
                      >
                        Abrir en Google Docs
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    </div>

                    <pre className="whitespace-pre-wrap font-sans text-sm text-slate-700 dark:text-slate-200 leading-relaxed rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 max-h-[300px] overflow-y-auto">
                      {selectedDoc.plainText.trim() || '(Documento sin contenido textual aún)'}
                    </pre>

                    <form onSubmit={requestAppendDocConfirmation} className="space-y-3 pt-2 border-t border-slate-200 dark:border-slate-800">
                      <label className="block text-xs font-bold text-slate-700 dark:text-slate-300">
                        Agregar párrafo o nota al final del documento
                      </label>
                      <textarea
                        rows={3}
                        value={appendText}
                        onChange={(e) => setAppendText(e.target.value)}
                        placeholder="Escribe el texto que se insertará al final de este Google Doc..."
                        className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 text-sm text-slate-900 dark:text-white"
                      />
                      <div className="flex justify-end">
                        <button
                          type="submit"
                          className="min-h-[40px] inline-flex items-center gap-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-4 text-xs font-bold text-white cursor-pointer"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          Agregar texto con confirmación
                        </button>
                      </div>
                    </form>
                  </>
                ) : (
                  <div className="h-72 flex flex-col items-center justify-center text-center gap-2 text-slate-500 dark:text-slate-400">
                    <FileText className="h-7 w-7 opacity-60" />
                    <p className="text-sm font-semibold">
                      Selecciona un documento de la izquierda o crea uno nuevo desde aquí.
                    </p>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Modal obligatorio de confirmación antes de ejecutar acciones que envían, modifican o eliminan datos */}
      {pendingAction && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={pendingAction.title}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-md rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 shadow-2xl">
            <div className="flex items-start gap-3">
              <div
                className={`h-10 w-10 rounded-2xl flex items-center justify-center shrink-0 ${
                  pendingAction.danger
                    ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                    : 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                }`}
              >
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <h3 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
                  {pendingAction.title}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {pendingAction.description}
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/70 p-3.5 space-y-1.5">
              {pendingAction.details.map((line, i) => (
                <p key={i} className="text-xs font-medium text-slate-700 dark:text-slate-200 break-words">
                  {line}
                </p>
              ))}
            </div>

            <div className="flex items-center justify-end gap-2.5 pt-2">
              <button
                type="button"
                disabled={executingAction}
                onClick={() => setPendingAction(null)}
                className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={executingAction}
                onClick={() => void executeConfirmedAction()}
                className={`min-h-[40px] inline-flex items-center gap-2 rounded-xl px-4 text-xs font-bold text-white cursor-pointer ${
                  pendingAction.danger
                    ? 'bg-rose-600 hover:bg-rose-700'
                    : 'bg-emerald-700 hover:bg-emerald-800'
                } disabled:opacity-60`}
              >
                {executingAction && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                {pendingAction.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Modal 2FA opcional (App autenticadora TOTP) cuando una cuenta ya tiene 2FA activo */}
      <MfaChallengeModal
        open={mfaModalOpen}
        resolver={mfaResolver}
        loginHintEmail={portalEmail}
        onSuccess={(user, token) => {
          setMfaModalOpen(false);
          setMfaResolver(null);
          setGoogleUser(user);
          setAccessToken(token);
          setNeedsAuth(false);
          showToast('Verificación completada. Google Workspace conectado.', 'success');
        }}
        onClose={() => {
          setMfaModalOpen(false);
          setMfaResolver(null);
        }}
      />
    </div>
  );
}
