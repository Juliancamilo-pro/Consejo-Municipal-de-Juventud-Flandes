import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Building2,
  Calendar,
  CalendarPlus,
  CheckCircle2,
  Clock,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Film,
  FolderOpen,
  Heart,
  Image as ImageIcon,
  Inbox,
  Lightbulb,
  LogIn,
  Mail,
  MapPin,
  MessageSquare,
  Newspaper,
  Play,
  Scale,
  Search,
  Send,
  Share2,
  ShieldCheck,
  Star,
  ThumbsUp,
  User,
  UserPlus,
  Vote,
  X,
} from 'lucide-react';
import { apiRequest } from '../../lib/apiClient';
import { CitizenApiError, citizenApiRequest } from '../../lib/citizenApiClient';
import { buildActaVerificationUrl } from '../../lib/actasLogic';
import { formatBogotaDateTime, formatBytes } from '../../lib/formatters';
import { downloadIcsFile } from '../../lib/offlineLiteStore';
import { buildWhatsAppShareUrl } from './participation/OpportunitiesAndVolunteerSection';
import { AgendaItemReadonly } from '../actas/OrdenDelDia';
import type {
  ActaEngagementSummary,
  CallOrSurvey,
  CitizenAccount,
  CitizenCase,
  CitizenPortalConfig,
  CitizenRecipientOption,
  CitizenTargetType,
  Commission,
  GalleryAlbum,
  GalleryItem,
  NewsEvent,
  PortalActa,
  PortalDocument,
  PortalSettings,
  PublicCalendarEvent,
  PublicCouncilor,
  PublicDepartamentalBundle,
  PublicIdeaItem,
} from '../../types/cmj';
import { BrandLogo } from '../BrandLogo';
import { ExportSignatureBlock } from '../ExportSignatureBlock';
import { MediaPreviewModal, type PreviewMediaPayload } from '../MediaPreviewModal';
import { ExportMenu } from '../export/ExportMenu';
import { usePortalTheme } from '../theme/ThemeProvider';
import { useToast } from '../ToastProvider';
import { EmptyState, SectionReveal } from '../ui/AnimatedPrimitives';
import { ActaCommentsSection } from './ActaCommentsSection';
import { ActaEngagementBar } from './ActaEngagementBar';

export function PublicMediaAndCivic({
  settings,
  commissions,
  councilors = [],
  newsEvents,
  galleryItems,
  galleryAlbums = [],
  documents,
  actas = [],
  actaEngagementMap = {},
  publicDepartamental = { proposals: [], oversight: [], reports: [] },
  publicIdeas = [],
  publicCalendarEvents = [],
  preselectedCouncilor = null,
  onClearPreselectedCouncilor,
  callsSurveys,
  initialVerifyActaCode = '',
  isAuthenticated,
  canInteract = false,
  onOpenAuth,
  onEnterPrivatePortal,
  citizenAccount = null,
  portalConfig = null,
  citizenRecipients = [],
  onOpenCitizenAuth,
  onOpenCitizenWorkspace,
}: {
  settings: PortalSettings;
  commissions: Commission[];
  councilors?: PublicCouncilor[];
  newsEvents: NewsEvent[];
  galleryItems: GalleryItem[];
  galleryAlbums?: GalleryAlbum[];
  documents: PortalDocument[];
  actas?: PortalActa[];
  actaEngagementMap?: Record<string, ActaEngagementSummary>;
  publicDepartamental?: PublicDepartamentalBundle;
  publicIdeas?: PublicIdeaItem[];
  publicCalendarEvents?: PublicCalendarEvent[];
  preselectedCouncilor?: PublicCouncilor | null;
  onClearPreselectedCouncilor?: () => void;
  callsSurveys: CallOrSurvey[];
  initialVerifyActaCode?: string;
  isAuthenticated: boolean;
  canInteract?: boolean;
  onOpenAuth?: () => void;
  onEnterPrivatePortal: () => void;
  citizenAccount?: CitizenAccount | null;
  portalConfig?: Partial<CitizenPortalConfig> | null;
  citizenRecipients?: CitizenRecipientOption[];
  onOpenCitizenAuth?: (mode: 'login' | 'register') => void;
  onOpenCitizenWorkspace?: (tab: 'mensajes' | 'perfil' | 'nuevo') => void;
}) {
  const { showToast } = useToast();
  const { resolvedTheme } = usePortalTheme();
  const [previewMedia, setPreviewMedia] = useState<PreviewMediaPayload | null>(null);
  const [lightboxItems, setLightboxItems] = useState<PreviewMediaPayload[] | undefined>(undefined);
  const [selectedNews, setSelectedNews] = useState<NewsEvent | null>(null);
  const [selectedPublicActa, setSelectedPublicActa] = useState<PortalActa | null>(null);
  const [localEngagementMap, setLocalEngagementMap] = useState<Record<string, ActaEngagementSummary>>({});

  // Filtros de galería
  const [mediaFilter, setMediaFilter] = useState<'all' | 'image' | 'video'>('all');
  const [albumFilter, setAlbumFilter] = useState<string>('todos');
  const [galCommFilter, setGalCommFilter] = useState<string>('todas');

  // Filtros de documentos y actas
  const [transparencyTab, setTransparencyTab] = useState<'documentos' | 'actas' | 'departamental'>(
    initialVerifyActaCode ? 'actas' : 'documentos'
  );
  const [docSearch, setDocSearch] = useState('');
  const [docCategory, setDocCategory] = useState('todas');

  // Verificador público de actas
  const [verifyCodeInput, setVerifyCodeInput] = useState(initialVerifyActaCode);
  const [verifyingActa, setVerifyingActa] = useState(false);
  const [verifyModalOpen, setVerifyModalOpen] = useState(Boolean(initialVerifyActaCode));
  const [verifyResult, setVerifyResult] = useState<{
    checked: boolean;
    verified: boolean;
    tampered?: boolean;
    acta?: {
      id: string;
      consecutive: string;
      title: string;
      meetingDate: string;
      location: string;
      status: string;
      verificationHash: string;
      isCorrection?: boolean;
      isPublic?: boolean;
      scannedPdfUrl?: string;
      signatures: {
        name: string;
        roleLabel: string;
        signedAt: string;
        hash: string;
        status?: 'firmado' | 'rechazado';
        observation?: string;
      }[];
      signatureProgress?: {
        completedCount: number;
        requiredCount: number;
        isFullySigned: boolean;
        slots: Array<{
          key: string;
          roleLabel: string;
          signatureTitle: string;
          assignedHolderName: string;
          status: 'firmado' | 'pendiente' | 'rechazado';
          signedByName: string;
          signedAt: string;
          hash: string;
          observation?: string;
        }>;
      };
    };
    error?: string;
  } | null>(null);

  // Respuesta a encuesta/convocatoria
  const [activeSurvey, setActiveSurvey] = useState<CallOrSurvey | null>(null);
  const [selectedOption, setSelectedOption] = useState('');
  const [questionAnswers, setQuestionAnswers] = useState<
    Record<string, string | string[] | number>
  >({});
  const [respondentName, setRespondentName] = useState('');
  const [respondentEmail, setRespondentEmail] = useState('');
  const [surveyComment, setSurveyComment] = useState('');
  const [submittingSurvey, setSubmittingSurvey] = useState(false);

  // Buzón ciudadano
  const [senderName, setSenderName] = useState('');
  const [senderEmail, setSenderEmail] = useState('');
  const [targetType, setTargetType] = useState<CitizenTargetType>('board');
  const [targetUid, setTargetUid] = useState('');
  const [subject, setSubject] = useState('');
  const [category, setCategory] = useState('Propuesta juvenil');
  const [messageText, setMessageText] = useState('');
  const [sendingMsg, setSendingMsg] = useState(false);
  const [showMailboxLegal, setShowMailboxLegal] = useState(false);
  const [calendarFilter, setCalendarFilter] = useState<'todos' | 'sesion' | 'agenda'>('todos');

  useEffect(() => {
    if (!preselectedCouncilor) return;
    setTargetType('councilor');
    setTargetUid(preselectedCouncilor.uid || preselectedCouncilor.id);
  }, [preselectedCouncilor]);

  const filteredCalendarEvents = useMemo(() => {
    if (calendarFilter === 'todos') return publicCalendarEvents;
    if (calendarFilter === 'sesion') {
      return publicCalendarEvents.filter(
        (ev) => ev.source === 'sesion' || ev.eventType === 'plenaria' || ev.eventType === 'comision'
      );
    }
    return publicCalendarEvents.filter((ev) => ev.source === 'agenda');
  }, [publicCalendarEvents, calendarFilter]);

  useEffect(() => {
    if (!selectedPublicActa && !selectedNews && !activeSurvey) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (activeSurvey) setActiveSurvey(null);
      else if (selectedNews) setSelectedNews(null);
      else if (selectedPublicActa) setSelectedPublicActa(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedPublicActa, selectedNews, activeSurvey]);

  const publishedNews = useMemo(() => {
    const list = newsEvents.filter((n) => n.status === 'publicado');
    if (resolvedTheme.themeId === 'default') return list;
    return [...list].sort((a, b) => {
      const aMatch = (a.themeTags || []).includes(resolvedTheme.themeId) ? 1 : 0;
      const bMatch = (b.themeTags || []).includes(resolvedTheme.themeId) ? 1 : 0;
      return bMatch - aMatch;
    });
  }, [newsEvents, resolvedTheme.themeId]);

  const publishedAlbums = useMemo(
    () => galleryAlbums.filter((a) => a.status === 'publicado'),
    [galleryAlbums]
  );

  const publicGallery = useMemo(() => {
    const list = galleryItems
      .filter((g) => g.status === 'publicado')
      .filter((g) => mediaFilter === 'all' || g.mediaType === mediaFilter)
      .filter((g) => albumFilter === 'todos' || (g.albumId || '') === albumFilter)
      .filter((g) => galCommFilter === 'todas' || (g.commissionId || '') === galCommFilter);
    if (resolvedTheme.themeId === 'default') return list;
    return [...list].sort((a, b) => {
      const aMatch = (a.themeTags || []).includes(resolvedTheme.themeId) ? 1 : 0;
      const bMatch = (b.themeTags || []).includes(resolvedTheme.themeId) ? 1 : 0;
      return bMatch - aMatch;
    });
  }, [galleryItems, mediaFilter, albumFilter, galCommFilter, resolvedTheme.themeId]);

  const galleryLightboxPayloads = useMemo<PreviewMediaPayload[]>(
    () =>
      publicGallery.map((g) => ({
        title: g.title,
        subtitle: g.description || g.eventDate || undefined,
        url: g.url,
        thumbnailUrl: g.thumbnailUrl,
        videoSource: g.videoSource,
        mimeType: g.mimeType,
        mediaType: g.mediaType,
      })),
    [publicGallery]
  );

  const publicDocuments = useMemo(() => {
    const q = docSearch.trim().toLowerCase();
    return documents
      .filter((d) => d.visibility === 'publico')
      .filter((d) => docCategory === 'todas' || d.category === docCategory)
      .filter(
        (d) =>
          !q ||
          d.title.toLowerCase().includes(q) ||
          d.category.toLowerCase().includes(q) ||
          d.fileName.toLowerCase().includes(q)
      );
  }, [documents, docSearch, docCategory]);

  const isActaVisiblePublicly = (a: PortalActa) => {
    if (a.publicVisibility === 'publicado') return true;
    if (a.publicVisibility === 'programado' && a.publicPublishAt) {
      const ms = Date.parse(a.publicPublishAt);
      return !Number.isNaN(ms) && ms <= Date.now();
    }
    return false;
  };

  const publicActas = useMemo(() => {
    const q = docSearch.trim().toLowerCase();
    return actas
      .filter((a) => isActaVisiblePublicly(a))
      .filter(
        (a) =>
          !q ||
          a.consecutive.toLowerCase().includes(q) ||
          a.title.toLowerCase().includes(q) ||
          a.propositions.toLowerCase().includes(q)
      );
  }, [actas, docSearch]);

  const correctionByParentId = useMemo(() => {
    const map = new Map<string, PortalActa>();
    for (const candidate of actas) {
      if (candidate.parentActaId && isActaVisiblePublicly(candidate)) {
        map.set(candidate.parentActaId, candidate);
      }
    }
    return map;
  }, [actas]);

  const getActaSummary = (actaId: string): ActaEngagementSummary =>
    localEngagementMap[actaId] ||
    actaEngagementMap[actaId] || {
      actaId,
      views: 0,
      hearts: 0,
      commentsCount: 0,
      viewerHasHearted: false,
      canInteract: Boolean(canInteract),
      allowComments: true,
    };

  const docCategories = useMemo(
    () =>
      Array.from(new Set(documents.filter((d) => d.visibility === 'publico').map((d) => d.category))),
    [documents]
  );

  const filteredDeptProposals = useMemo(() => {
    const q = docSearch.trim().toLowerCase();
    return (publicDepartamental.proposals || []).filter(
      (p) =>
        !q ||
        p.title.toLowerCase().includes(q) ||
        p.targetEntity.toLowerCase().includes(q) ||
        p.thematicAxis.toLowerCase().includes(q) ||
        p.summary.toLowerCase().includes(q)
    );
  }, [publicDepartamental.proposals, docSearch]);

  const filteredDeptOversight = useMemo(() => {
    const q = docSearch.trim().toLowerCase();
    return (publicDepartamental.oversight || []).filter(
      (o) =>
        !q ||
        o.title.toLowerCase().includes(q) ||
        o.watchedEntity.toLowerCase().includes(q) ||
        o.policyOrPlan.toLowerCase().includes(q) ||
        o.findings.toLowerCase().includes(q)
    );
  }, [publicDepartamental.oversight, docSearch]);

  const filteredDeptReports = useMemo(() => {
    const q = docSearch.trim().toLowerCase();
    return (publicDepartamental.reports || []).filter(
      (r) =>
        !q ||
        r.title.toLowerCase().includes(q) ||
        r.reportPeriod.toLowerCase().includes(q) ||
        r.departamentalSpace.toLowerCase().includes(q) ||
        r.summary.toLowerCase().includes(q)
    );
  }, [publicDepartamental.reports, docSearch]);

  const publicDeptTotal =
    filteredDeptProposals.length + filteredDeptOversight.length + filteredDeptReports.length;

  const runActaVerification = async (rawCode: string) => {
    const code = rawCode.trim();
    if (!code) {
      showToast('Ingresa el código SHA-256 o consecutivo del acta', 'info');
      return;
    }
    setVerifyingActa(true);
    try {
      const res = await apiRequest<{
        verified: boolean;
        tampered?: boolean;
        acta?: {
          id: string;
          consecutive: string;
          title: string;
          meetingDate: string;
          location: string;
          status: string;
          verificationHash: string;
          isCorrection?: boolean;
          isPublic?: boolean;
          scannedPdfUrl?: string;
          signatures: {
            name: string;
            roleLabel: string;
            signedAt: string;
            hash: string;
            status?: 'firmado' | 'rechazado';
            observation?: string;
          }[];
          signatureProgress?: {
            completedCount: number;
            requiredCount: number;
            isFullySigned: boolean;
            slots: Array<{
              key: string;
              roleLabel: string;
              signatureTitle: string;
              assignedHolderName: string;
              status: 'firmado' | 'pendiente' | 'rechazado';
              signedByName: string;
              signedAt: string;
              hash: string;
              observation?: string;
            }>;
          };
        };
        error?: string;
      }>(`/api/public/actas/verify?code=${encodeURIComponent(code)}`, {
        skipRefresh: true,
      });
      setVerifyResult({
        checked: true,
        verified: Boolean(res.verified),
        tampered: Boolean(res.tampered),
        acta: res.acta,
        error: res.error,
      });
    } catch {
      setVerifyResult({
        checked: true,
        verified: false,
        error: 'No se encontró ninguna acta oficial verificable con ese código o consecutivo.',
      });
    } finally {
      setVerifyingActa(false);
    }
  };

  useEffect(() => {
    if (!initialVerifyActaCode) return;
    setTransparencyTab('actas');
    setVerifyCodeInput(initialVerifyActaCode);
    setVerifyModalOpen(true);
    void runActaVerification(initialVerifyActaCode);
  }, [initialVerifyActaCode]);

  const handleVerifyActaCode = async (e: React.FormEvent) => {
    e.preventDefault();
    await runActaVerification(verifyCodeInput);
  };


  const handleSubmitSurvey = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeSurvey) return;
    if (!respondentName.trim()) {
      showToast('Completa tu nombre para registrar tu participación', 'error');
      return;
    }

    const questions = activeSurvey.questions || [];
    if (questions.length > 0) {
      for (const q of questions) {
        if (!q.required) continue;
        const val = questionAnswers[q.id];
        const empty =
          val === undefined ||
          val === null ||
          val === '' ||
          (Array.isArray(val) && val.length === 0);
        if (empty) {
          showToast(`Responde la pregunta obligatoria: "${q.prompt}"`, 'error');
          return;
        }
      }
    } else if (!selectedOption && (activeSurvey.options?.length ?? 0) > 0) {
      showToast('Selecciona una opción para participar', 'error');
      return;
    }

    const firstVal = Object.values(questionAnswers)[0];
    const fallbackSelectedOption =
      selectedOption ||
      (Array.isArray(firstVal)
        ? firstVal.join(', ')
        : firstVal !== undefined && firstVal !== ''
        ? String(firstVal)
        : 'Inscripción / Participación');

    setSubmittingSurvey(true);
    try {
      await apiRequest('/api/public/survey-response', {
        method: 'POST',
        body: {
          surveyId: activeSurvey.id,
          selectedOption: fallbackSelectedOption,
          answers: questions.length > 0 ? questionAnswers : undefined,
          respondentName: respondentName.trim(),
          respondentEmail: respondentEmail.trim(),
          comment: surveyComment.trim(),
        },
      });
      showToast('Participación registrada', 'success', 'Gracias por aportar al CMJ Flandes.');
      setActiveSurvey(null);
      setSelectedOption('');
      setQuestionAnswers({});
      setRespondentName('');
      setRespondentEmail('');
      setSurveyComment('');
    } catch {
      showToast('No se pudo enviar tu participación', 'error');
    } finally {
      setSubmittingSurvey(false);
    }
  };

  const handleSendContact = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!subject.trim() || !messageText.trim()) {
      showToast('Completa el asunto y tu mensaje', 'error');
      return;
    }
    if (!citizenAccount && (!senderName.trim() || !senderEmail.trim())) {
      showToast('Ingresa tu nombre y correo electrónico', 'error');
      return;
    }
    if (targetType === 'councilor' && !targetUid) {
      showToast('Selecciona el consejero destinatario', 'error');
      return;
    }

    setSendingMsg(true);
    try {
      if (citizenAccount) {
        const res = await citizenApiRequest<{
          radicado?: string;
          case?: CitizenCase;
          citizenCase?: CitizenCase;
        }>('/api/citizen/cases', {
          method: 'POST',
          body: {
            targetType,
            targetUid: targetType === 'councilor' ? targetUid : '',
            category,
            subject: subject.trim(),
            message: messageText.trim(),
          },
        });
        const radicado =
          res.radicado || res.case?.radicado || res.citizenCase?.radicado || 'CMJ';
        showToast(
          `Radicado ${radicado} generado`,
          'success',
          'Tu mensaje llegó directo al Chat CMJ del destinatario elegido.'
        );
        setSubject('');
        setMessageText('');
        onOpenCitizenWorkspace?.('mensajes');
      } else {
        await apiRequest('/api/public/contact-message', {
          method: 'POST',
          body: {
            senderName: senderName.trim(),
            senderEmail: senderEmail.trim(),
            subject: subject.trim(),
            category,
            message: messageText.trim(),
            targetType,
            targetUid: targetType === 'councilor' ? targetUid : '',
          },
        });
        showToast(
          'Mensaje enviado al buzón público',
          'success',
          'Si deseas seguimiento y respuesta directa, crea tu cuenta de ciudadano.'
        );
        setSenderName('');
        setSenderEmail('');
        setSubject('');
        setMessageText('');
      }
    } catch (err) {
      const msg =
        err instanceof CitizenApiError || err instanceof Error
          ? err.message
          : 'No se pudo enviar el mensaje.';
      showToast(msg, 'error');
    } finally {
      setSendingMsg(false);
    }
  };

  return (
    <>
      {/* Noticias y Eventos */}
      <SectionReveal
        id="noticias"
        className="py-16 border-t border-slate-200/80 dark:border-slate-800/80"
      >
        <div className="mx-auto max-w-[1360px] px-4 sm:px-6 lg:px-8 space-y-6">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              Actualidad Juvenil
            </span>
            <h2 className="font-display mt-1.5 text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white text-balance">
              Noticias y Agenda de Eventos
            </h2>
          </div>

          {publishedNews.length === 0 ? (
            <EmptyState
              title="Aún no hay noticias ni eventos publicados"
              description="Las noticias, jornadas territoriales y convocatorias aprobadas por la Mesa Directiva aparecerán en este espacio."
              actionLabel={isAuthenticated ? 'Publicar noticia o evento' : undefined}
              onAction={isAuthenticated ? onEnterPrivatePortal : undefined}
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {publishedNews.map((item) => {
                const commName =
                  commissions.find((c) => c.id === item.commissionId)?.name || 'CMJ Flandes';
                const isThemeFeatured =
                  resolvedTheme.themeId !== 'default' &&
                  (item.themeTags || []).includes(resolvedTheme.themeId);
                return (
                  <article
                    key={item.id}
                    onClick={() => setSelectedNews(item)}
                    className={`rounded-3xl border bg-white dark:bg-slate-900 overflow-hidden flex flex-col transition-colors cursor-pointer ${
                      isThemeFeatured
                        ? 'border-[var(--cmj-accent)] shadow-sm'
                        : 'border-slate-200 dark:border-slate-800 hover:border-[var(--cmj-accent)]'
                    }`}
                  >
                    <div className="aspect-video bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      {item.coverUrl ? (
                        <img
                          src={item.coverUrl}
                          alt={item.title}
                          loading="lazy"
                          referrerPolicy="no-referrer"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="h-full w-full bg-gradient-to-br from-emerald-600/15 to-blue-600/15 flex items-center justify-center text-[var(--cmj-accent)]">
                          <Newspaper className="h-8 w-8 opacity-60" />
                        </div>
                      )}
                    </div>
                    <div className="p-5 flex-1 flex flex-col gap-2">
                      <div className="flex items-center justify-between gap-2 text-[11px] font-semibold">
                        <span className="uppercase tracking-wider text-[var(--cmj-accent)]">
                          {isThemeFeatured
                            ? `Especial · ${resolvedTheme.name}`
                            : item.type === 'evento'
                            ? 'Evento'
                            : 'Noticia'}
                        </span>
                        {item.eventDate && (
                          <span className="inline-flex items-center gap-1 text-slate-500 font-mono-num">
                            <Calendar className="h-3 w-3" /> {item.eventDate}
                          </span>
                        )}
                      </div>
                      <h3 className="text-base font-bold text-slate-900 dark:text-white line-clamp-2 text-balance">
                        {item.title}
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-3 flex-1">
                        {item.summary}
                      </p>
                      <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-[11px] text-slate-500">
                        <span className="truncate">{commName}</span>
                        <span className="font-semibold text-[var(--cmj-accent)] shrink-0">
                          Leer más →
                        </span>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      </SectionReveal>

      {/* Galería Multimedia Masonry + Álbumes */}
      <SectionReveal
        id="galeria"
        className="py-16 border-t border-slate-200/80 dark:border-slate-800/80"
      >
        <div className="mx-auto max-w-[1360px] px-4 sm:px-6 lg:px-8 space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                Memoria Visual
              </span>
              <h2 className="font-display mt-1.5 text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white text-balance">
                Galería de Fotos y Videos
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {publishedAlbums.length > 0 && (
                <select
                  value={albumFilter}
                  onChange={(e) => setAlbumFilter(e.target.value)}
                  aria-label="Filtrar por álbum"
                  className="cmj-input sm:w-auto"
                >
                  <option value="todos">Todos los álbumes</option>
                  {publishedAlbums.map((al) => (
                    <option key={al.id} value={al.id}>
                      Álbum: {al.title}
                    </option>
                  ))}
                </select>
              )}
              <select
                value={galCommFilter}
                onChange={(e) => setGalCommFilter(e.target.value)}
                aria-label="Filtrar por comisión"
                className="cmj-input sm:w-auto"
              >
                <option value="todas">Todas las comisiones</option>
                {commissions.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
              <div className="inline-flex min-h-[44px] items-center rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1">
                {(['all', 'image', 'video'] as const).map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setMediaFilter(t)}
                    className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                      mediaFilter === t
                        ? 'bg-emerald-700 text-white'
                        : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {t === 'all' ? 'Todo' : t === 'image' ? 'Fotos' : 'Videos'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {publishedAlbums.length > 0 && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setAlbumFilter('todos')}
                className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold border cursor-pointer ${
                  albumFilter === 'todos'
                    ? 'border-emerald-600 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                }`}
              >
                <FolderOpen className="h-3.5 w-3.5" /> Todo ({galleryItems.filter((g) => g.status === 'publicado').length})
              </button>
              {publishedAlbums.map((al) => {
                const count = galleryItems.filter(
                  (g) => g.status === 'publicado' && g.albumId === al.id
                ).length;
                return (
                  <button
                    key={al.id}
                    type="button"
                    onClick={() => setAlbumFilter(al.id)}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold border cursor-pointer ${
                      albumFilter === al.id
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                        : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    <FolderOpen className="h-3.5 w-3.5" /> {al.title} ({count})
                  </button>
                );
              })}
            </div>
          )}

          {publicGallery.length === 0 ? (
            <EmptyState
              title="Galería sin registros publicados"
              description="Sube fotografías optimizadas en WebP, videos MP4 o enlaces de YouTube y Vimeo desde el portal privado."
              actionLabel={isAuthenticated ? 'Subir multimedia' : undefined}
              onAction={isAuthenticated ? onEnterPrivatePortal : undefined}
            />
          ) : (
            <div className="columns-1 sm:columns-2 lg:columns-3 gap-4 space-y-4">
              {publicGallery.map((g, idx) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => {
                    setLightboxItems(galleryLightboxPayloads);
                    setPreviewMedia(galleryLightboxPayloads[idx]);
                  }}
                  className="group relative break-inside-avoid w-full rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-900 text-left cursor-pointer block"
                >
                  {g.mediaType === 'image' ? (
                    <img
                      src={g.thumbnailUrl || g.url}
                      alt={g.title}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="w-full h-auto object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                  ) : g.thumbnailUrl ? (
                    <img
                      src={g.thumbnailUrl}
                      alt={g.title}
                      loading="lazy"
                      referrerPolicy="no-referrer"
                      className="w-full aspect-video object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                  ) : (
                    <div className="aspect-video w-full flex items-center justify-center bg-slate-900 text-emerald-400">
                      <Film className="h-9 w-9" />
                    </div>
                  )}

                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/15 to-transparent flex flex-col justify-between p-3.5">
                    <span className="self-end text-[10px] font-semibold text-white/95 inline-flex items-center gap-1 drop-shadow">
                      {g.mediaType === 'video' ? (
                        <>
                          <Play className="h-3 w-3" /> Video
                        </>
                      ) : (
                        <>
                          <ImageIcon className="h-3 w-3" /> Foto
                        </>
                      )}
                    </span>
                    <div>
                      <p className="text-xs font-semibold text-white line-clamp-2">{g.title}</p>
                      {g.eventDate && (
                        <p className="text-[10px] text-white/75 font-mono-num mt-0.5">{g.eventDate}</p>
                      )}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </SectionReveal>

      {/* Documentos, Actas y Transparencia */}
      <SectionReveal
        id="documentos"
        className="py-16 border-t border-slate-200/80 dark:border-slate-800/80"
      >
        <div className="mx-auto max-w-[1360px] px-4 sm:px-6 lg:px-8 space-y-6">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                Archivo Público
              </span>
              <h2 className="font-display mt-1.5 text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white text-balance">
                Documentos, Actas y Transparencia
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="inline-flex min-h-[44px] flex-wrap items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1.5">
                <button
                  type="button"
                  onClick={() => setTransparencyTab('documentos')}
                  className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                    transparencyTab === 'documentos'
                      ? 'bg-emerald-700 text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Documentos ({publicDocuments.length})
                </button>
                <button
                  type="button"
                  onClick={() => setTransparencyTab('actas')}
                  className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                    transparencyTab === 'actas'
                      ? 'bg-emerald-700 text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  Actas Oficiales ({publicActas.length})
                </button>
                <button
                  type="button"
                  onClick={() => setTransparencyTab('departamental')}
                  className={`min-h-[36px] inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                    transparencyTab === 'departamental'
                      ? 'bg-purple-700 text-white'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <Building2 className="h-3.5 w-3.5" />
                  Gestión Departamental ({publicDeptTotal})
                </button>
              </div>
              <div className="relative w-full sm:w-64">
                <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={docSearch}
                  onChange={(e) => setDocSearch(e.target.value)}
                  placeholder="Buscar acta, informe o documento..."
                  className="cmj-input cmj-input-with-icon"
                />
              </div>
              {transparencyTab === 'documentos' && (
                <select
                  value={docCategory}
                  onChange={(e) => setDocCategory(e.target.value)}
                  aria-label="Categoría de documento"
                  className="cmj-input w-full sm:w-auto"
                >
                  <option value="todas">Todas las categorías</option>
                  {docCategories.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              )}
            </div>
          </div>

          {transparencyTab === 'departamental' ? (
            publicDeptTotal === 0 ? (
              <EmptyState
                title="No hay publicaciones departamentales visibles aún"
                description="Las propuestas ante autoridades, acciones de veeduría juvenil e informes de interlocución aprobados por la Presidencia del CMJ aparecerán aquí."
              />
            ) : (
              <div className="space-y-6">
                {filteredDeptProposals.length > 0 && (
                  <div className="space-y-3">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-purple-700 dark:text-purple-400">
                      Propuestas de Planes y Programas Juveniles ({filteredDeptProposals.length})
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {filteredDeptProposals.map((p) => (
                        <div
                          key={p.id}
                          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col gap-2.5"
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="font-bold uppercase text-purple-700 dark:text-purple-400 truncate">
                              {p.thematicAxis}
                            </span>
                            <span className="font-semibold text-emerald-700 dark:text-emerald-400 shrink-0">
                              Aprobado Presidencia
                            </span>
                          </div>
                          <h4 className="text-sm font-bold text-slate-900 dark:text-white line-clamp-2">
                            {p.title}
                          </h4>
                          <p className="text-[11px] font-medium text-slate-500">
                            Entidad: {p.targetEntity} · Por {p.authorName}
                          </p>
                          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-4 flex-1">
                            {p.summary}
                          </p>
                          {p.attachmentUrl && (
                            <a
                              href={p.attachmentUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="mt-auto inline-flex items-center gap-1.5 text-xs font-semibold text-purple-700 dark:text-purple-400 hover:underline pt-2 border-t border-slate-100 dark:border-slate-800"
                            >
                              <Download className="h-3.5 w-3.5" />
                              {p.attachmentName || 'Descargar documento'}
                            </a>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {filteredDeptOversight.length > 0 && (
                  <div className="space-y-3">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-purple-700 dark:text-purple-400">
                      Veeduría y Control Social ({filteredDeptOversight.length})
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {filteredDeptOversight.map((o) => (
                        <div
                          key={o.id}
                          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col gap-2.5"
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="font-bold uppercase text-purple-700 dark:text-purple-400 truncate">
                              {o.watchedEntity}
                            </span>
                            <span className="font-semibold text-emerald-700 dark:text-emerald-400 shrink-0">
                              Aprobado Presidencia
                            </span>
                          </div>
                          <h4 className="text-sm font-bold text-slate-900 dark:text-white line-clamp-2">
                            {o.title}
                          </h4>
                          <p className="text-[11px] font-medium text-slate-500">
                            Política / Plan: {o.policyOrPlan}
                          </p>
                          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-4 flex-1">
                            {o.findings}
                          </p>
                          {o.evidenceUrl && (
                            <a
                              href={o.evidenceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="mt-auto inline-flex items-center gap-1.5 text-xs font-semibold text-purple-700 dark:text-purple-400 hover:underline pt-2 border-t border-slate-100 dark:border-slate-800"
                            >
                              <Download className="h-3.5 w-3.5" />
                              {o.evidenceName || 'Ver evidencia'}
                            </a>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {filteredDeptReports.length > 0 && (
                  <div className="space-y-3">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-purple-700 dark:text-purple-400">
                      Informes de Interlocución Departamental ({filteredDeptReports.length})
                    </h3>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                      {filteredDeptReports.map((r) => (
                        <div
                          key={r.id}
                          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col gap-2.5"
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="font-mono-num font-bold text-purple-700 dark:text-purple-400">
                              {r.reportPeriod}
                            </span>
                            <span className="font-semibold text-emerald-700 dark:text-emerald-400 shrink-0">
                              {r.sessionDate}
                            </span>
                          </div>
                          <h4 className="text-sm font-bold text-slate-900 dark:text-white line-clamp-2">
                            {r.title}
                          </h4>
                          <p className="text-[11px] font-medium text-slate-500 truncate">
                            {r.departamentalSpace} · {r.authorName}
                          </p>
                          <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-4 flex-1">
                            {r.summary}
                          </p>
                          {r.attachmentUrl && (
                            <a
                              href={r.attachmentUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="mt-auto inline-flex items-center gap-1.5 text-xs font-semibold text-purple-700 dark:text-purple-400 hover:underline pt-2 border-t border-slate-100 dark:border-slate-800"
                            >
                              <Download className="h-3.5 w-3.5" />
                              {r.attachmentName || 'Descargar informe'}
                            </a>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )
          ) : transparencyTab === 'actas' ? (
            <div className="space-y-5">
              {/* Verificador de Autenticidad de Actas */}
              <div
                id="verificador-actas-cmj"
                className="rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20 p-4 sm:p-5 space-y-3"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-5 w-5 text-emerald-700 dark:text-emerald-400 shrink-0" />
                    <div>
                      <h3 className="text-sm font-extrabold text-slate-900 dark:text-white">
                        Verificador de Autenticidad de Actas CMJ
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-300">
                        Valida si un documento impreso o digital es auténtico consultando su consecutivo o código SHA-256.
                      </p>
                    </div>
                  </div>
                </div>

                <form onSubmit={handleVerifyActaCode} className="flex flex-col sm:flex-row gap-3">
                  <input
                    type="text"
                    value={verifyCodeInput}
                    onChange={(e) => setVerifyCodeInput(e.target.value)}
                    placeholder="Ej: ACTA-2026-001 o código SHA-256..."
                    aria-label="Código o consecutivo de acta a verificar"
                    className="cmj-input flex-1 font-mono-num"
                  />
                  <button
                    type="submit"
                    disabled={verifyingActa}
                    className="cmj-btn-primary whitespace-nowrap shrink-0"
                  >
                    <Search className="h-4 w-4" />
                    {verifyingActa ? 'Verificando...' : 'Verificar autenticidad'}
                  </button>
                </form>

                {verifyResult?.checked && (
                  <div
                    className={`rounded-xl border p-4 text-xs space-y-3 ${
                      verifyResult.verified && verifyResult.acta && !verifyResult.tampered
                        ? 'border-emerald-300 dark:border-emerald-800 bg-white dark:bg-slate-900'
                        : verifyResult.verified && verifyResult.tampered
                          ? 'border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30'
                          : 'border-rose-300 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/30'
                    }`}
                  >
                    {verifyResult.verified && verifyResult.acta ? (
                      <>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          {verifyResult.tampered ? (
                            <span className="inline-flex items-center gap-1.5 font-extrabold text-amber-800 dark:text-amber-300">
                              <AlertTriangle className="h-4 w-4" /> ALERTA: CONTENIDO MODIFICADO POSTERIOR A LA FIRMA
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1.5 font-extrabold text-emerald-700 dark:text-emerald-400">
                              <CheckCircle2 className="h-4 w-4" /> DOCUMENTO ÍNTEGRO Y AUTÉNTICO VERIFICADO
                            </span>
                          )}
                          <span className="font-mono-num text-[11px] font-bold text-slate-700 dark:text-slate-200">
                            {verifyResult.acta.consecutive} · {verifyResult.acta.status.toUpperCase()}
                          </span>
                        </div>
                        <p className="font-bold text-sm text-slate-900 dark:text-white">
                          {verifyResult.acta.title}
                        </p>
                        <p className="font-mono-num text-[11px] text-slate-500 dark:text-slate-400">
                          {verifyResult.acta.meetingDate} · {verifyResult.acta.location} · SHA-256:{' '}
                          {verifyResult.acta.verificationHash}
                        </p>
                        {verifyResult.acta.signatureProgress && (
                          <div className="space-y-2 pt-1">
                            <div className="flex items-center justify-between text-[11px] font-bold text-slate-700 dark:text-slate-200">
                              <span>
                                Firmas institucionales:{' '}
                                {verifyResult.acta.signatureProgress.completedCount} de{' '}
                                {verifyResult.acta.signatureProgress.requiredCount} completadas
                              </span>
                              {verifyResult.acta.signatureProgress.isFullySigned && (
                                <span className="text-emerald-700 dark:text-emerald-400">
                                  Firmada completamente
                                </span>
                              )}
                            </div>
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                              {verifyResult.acta.signatureProgress.slots.map((slot) => (
                                <div
                                  key={slot.key}
                                  className={`rounded-lg border px-2.5 py-2 text-[11px] ${
                                    slot.status === 'firmado'
                                      ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-950/30'
                                      : slot.status === 'rechazado'
                                        ? 'border-rose-200 dark:border-rose-800 bg-rose-50/50 dark:bg-rose-950/30'
                                        : 'border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/40'
                                  }`}
                                >
                                  <p className="font-bold text-slate-900 dark:text-white">{slot.roleLabel}</p>
                                  {slot.status === 'firmado' ? (
                                    <>
                                      <p className="text-emerald-800 dark:text-emerald-300 font-semibold truncate">
                                        {slot.signedByName}
                                      </p>
                                      <p className="font-mono-num text-[10px] text-slate-500">
                                        {formatBogotaDateTime(slot.signedAt)} · {slot.hash}
                                      </p>
                                    </>
                                  ) : slot.status === 'rechazado' ? (
                                    <p className="text-rose-700 dark:text-rose-300">
                                      Observado: {slot.observation || 'Sin detalle'}
                                    </p>
                                  ) : (
                                    <p className="text-slate-500">Pendiente de firma</p>
                                  )}
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                        {verifyResult.acta.scannedPdfUrl && (
                          <a
                            href={verifyResult.acta.scannedPdfUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline pt-1"
                          >
                            <ExternalLink className="h-3.5 w-3.5" /> Abrir acta oficial (PDF)
                          </a>
                        )}
                      </>
                    ) : (
                      <div className="flex items-center gap-2 font-semibold text-rose-700 dark:text-rose-300">
                        <AlertTriangle className="h-4 w-4 shrink-0" />
                        <span>
                          {verifyResult.error ||
                            'No verificado: el código ingresado no corresponde a un acta oficial vigente del CMJ Flandes.'}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {publicActas.length === 0 ? (
                <EmptyState
                  title="No hay actas oficiales publicadas aún"
                  description="Las actas aprobadas y firmadas por la Mesa Directiva del CMJ Flandes se publican aquí con su código de verificación."
                />
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {publicActas.map((a) => {
                    const summary = getActaSummary(a.id);
                    const newerVersion = correctionByParentId.get(a.id);
                    return (
                      <div
                        key={a.id}
                        className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col gap-3"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono-num text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                            {a.consecutive}
                          </span>
                          <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                            <ShieldCheck className="h-3.5 w-3.5" /> {a.status}
                          </span>
                        </div>
                        <h3 className="text-sm font-bold text-slate-900 dark:text-white line-clamp-2 text-balance">
                          {a.title}
                        </h3>
                        <p className="font-mono-num text-[11px] text-slate-500 dark:text-slate-400">
                          {a.meetingDate} · {a.location} · {a.signatures.length} firma(s)
                          {a.structuredData?.publishedFormatMode === 'original' && ' · Formato original'}
                        </p>
                        {a.verificationHash && (
                          <p className="font-mono-num text-[10px] text-slate-400 truncate">
                            Sello: {a.verificationHash}
                          </p>
                        )}
                        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono-num text-slate-500 dark:text-slate-400">
                          <span className="inline-flex items-center gap-1">
                            <Eye className="h-3 w-3" /> {summary.views}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span
                            className={`inline-flex items-center gap-1 ${
                              summary.viewerHasHearted ? 'font-bold text-rose-600 dark:text-rose-400' : ''
                            }`}
                          >
                            <Heart
                              className={`h-3 w-3 ${
                                summary.viewerHasHearted ? 'fill-rose-500 text-rose-500' : ''
                              }`}
                            />{' '}
                            {summary.hearts}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="inline-flex items-center gap-1">
                            <MessageSquare className="h-3 w-3" /> {summary.commentsCount}
                          </span>
                        </div>
                        {newerVersion && (
                          <button
                            type="button"
                            onClick={() => setSelectedPublicActa(newerVersion)}
                            className="text-left text-[11px] font-semibold text-blue-700 dark:text-cyan-400 hover:underline cursor-pointer"
                          >
                            Ver versión vigente ({newerVersion.consecutive}) →
                          </button>
                        )}
                        <div className="mt-auto flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedPublicActa(a)}
                            className="flex-1 min-h-[36px] rounded-xl bg-slate-100 dark:bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-emerald-700 hover:text-white transition-colors cursor-pointer"
                          >
                            Consultar acta y firmas →
                          </button>
                          {a.scannedPdfUrl ? (
                            <a
                              href={a.scannedPdfUrl}
                              download={a.scannedPdfName || `${a.consecutive}.pdf`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 px-3 py-2 text-xs font-semibold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 shrink-0 whitespace-nowrap"
                            >
                              <Download className="h-3.5 w-3.5" /> Descargar PDF
                            </a>
                          ) : (
                            <button
                              type="button"
                              onClick={async () => {
                                const { downloadActaPdf } = await import('../../lib/actaDocxExport');
                                await downloadActaPdf({
                                  acta: a,
                                  commissionName: a.commissionId
                                    ? commissions.find((c) => c.id === a.commissionId)?.name
                                    : undefined,
                                  attendanceList: [],
                                  votes: [],
                                  publicCouncilors: councilors,
                                  commissions,
                                });
                              }}
                              className="min-h-[36px] inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/40 px-3 py-2 text-xs font-semibold text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 cursor-pointer shrink-0 whitespace-nowrap"
                            >
                              <Download className="h-3.5 w-3.5" /> Descargar PDF
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : publicDocuments.length === 0 ? (
            <EmptyState
              title="Aún no hay documentos públicos disponibles"
              description="Actas, reglamentos, informes de gestión y oficios publicados por Presidencia y Secretaría aparecerán en este archivo."
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {publicDocuments.map((d) => (
                <div
                  key={d.id}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col gap-3"
                >
                  <div className="flex items-start gap-3">
                    <div className="h-10 w-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                      <FileText className="h-5 w-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                        {d.category} · {d.version}
                      </span>
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white line-clamp-2 mt-0.5">
                        {d.title}
                      </h3>
                      <p className="text-[11px] text-slate-500 mt-1 truncate">
                        {d.fileName} {d.fileSize ? `· ${formatBytes(d.fileSize)}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="mt-auto pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setLightboxItems(undefined);
                        setPreviewMedia({
                          title: d.title,
                          subtitle: `${d.category} · ${d.version}`,
                          url: d.fileUrl,
                          fileName: d.fileName,
                          mimeType: d.mimeType,
                          mediaType: d.mimeType.includes('pdf') ? 'pdf' : 'document',
                        });
                      }}
                      className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                    >
                      Vista previa
                    </button>
                    <a
                      href={d.fileUrl}
                      download={d.fileName || true}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-100 dark:bg-slate-800 px-3 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-slate-700"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Descargar
                    </a>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </SectionReveal>

      {/* Convocatorias y Encuestas */}
      <SectionReveal
        id="convocatorias"
        className="py-16 border-t border-slate-200/80 dark:border-slate-800/80"
      >
        <div className="mx-auto max-w-[1360px] px-4 sm:px-6 lg:px-8 space-y-6">
          <div>
            <span className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              Incidencia Directa
            </span>
            <h2 className="font-display mt-1.5 text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white text-balance">
              Convocatorias y Encuestas Juveniles
            </h2>
          </div>

          {callsSurveys.length === 0 ? (
            <EmptyState
              title="No hay convocatorias ni encuestas activas en este momento"
              description="Cuando el CMJ Flandes lance consultas ciudadanas o inscripciones de voluntariado juvenil, podrás participar directamente desde aquí."
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {callsSurveys.map((cs) => (
                <div
                  key={cs.id}
                  className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col gap-3"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                      {cs.kind === 'encuesta' ? 'Encuesta' : 'Convocatoria'}
                    </span>
                    <span
                      className={`font-mono-num text-[11px] font-semibold ${
                        cs.status === 'abierta'
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {cs.status === 'abierta' ? 'Abierta' : 'Cerrada'} · Cierra {cs.deadline}
                    </span>
                  </div>
                  <h3 className="text-lg font-bold text-slate-900 dark:text-white text-balance">
                    {cs.title}
                  </h3>
                  <p className="text-sm text-slate-600 dark:text-slate-300 flex-1">
                    {cs.description}
                  </p>
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between">
                    <span className="text-xs text-slate-500 font-mono-num">
                      {cs.responseCount} participaciones
                    </span>
                    {cs.status === 'abierta' && (
                      <button
                        type="button"
                        onClick={() => {
                          setActiveSurvey(cs);
                          setSelectedOption(cs.options?.[0] || '');
                          setQuestionAnswers({});
                        }}
                        className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--cmj-accent)] px-4 py-2 text-xs font-semibold text-[var(--cmj-accent-contrast)] hover:bg-[var(--cmj-accent-strong)] cursor-pointer"
                      >
                        <Vote className="h-3.5 w-3.5" />
                        Participar
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}

          {publicIdeas.length > 0 && (
            <div className="pt-6 border-t border-slate-200/80 dark:border-slate-800/80 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
                <div>
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                    <Lightbulb className="h-3.5 w-3.5" /> Banco de Iniciativas Juveniles
                  </span>
                  <h3 className="mt-1 text-xl font-bold text-slate-900 dark:text-white text-balance">
                    Ideas Aprobadas y en Ejecución
                  </h3>
                </div>
                <span className="font-mono-num text-xs font-semibold text-slate-500">
                  {publicIdeas.length} iniciativa(s) visibles
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {publicIdeas.map((idea) => {
                  const commName =
                    commissions.find((c) => c.id === idea.commissionId)?.name || 'CMJ Flandes';
                  const statusText =
                    idea.status === 'completada'
                      ? 'Completada'
                      : idea.status === 'en_ejecucion'
                      ? 'En ejecución'
                      : 'Aprobada';
                  return (
                    <div
                      key={idea.id}
                      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col gap-2.5"
                    >
                      <div className="flex items-center justify-between gap-2 text-[11px]">
                        <span className="font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400 truncate">
                          {idea.category}
                        </span>
                        <span className="font-semibold text-sky-700 dark:text-sky-400 shrink-0">
                          {statusText}
                        </span>
                      </div>
                      <h4 className="text-sm font-bold text-slate-900 dark:text-white line-clamp-2">
                        {idea.title}
                      </h4>
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-3 flex-1">
                        {idea.description}
                      </p>
                      <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2 text-[11px] text-slate-500">
                        <span className="truncate">{commName}</span>
                        <span className="inline-flex items-center gap-1 font-mono-num font-bold text-emerald-700 dark:text-emerald-400 shrink-0">
                          <ThumbsUp className="h-3 w-3" /> {idea.upvotesCount}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </SectionReveal>

      {/* Calendario Público de Sesiones y Actividades */}
      <SectionReveal
        id="calendario"
        className="py-16 border-t border-slate-200/80 dark:border-slate-800/80"
      >
        <div className="mx-auto max-w-[1360px] px-4 sm:px-6 lg:px-8 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                Programación Institucional
              </span>
              <h2 className="font-display mt-1.5 text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white text-balance">
                Calendario de Sesiones y Agenda Juvenil
              </h2>
              <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
                Consulta fechas de plenarias, comisiones y actividades públicas, y agrégalas a tu calendario.
              </p>
            </div>

            <div
              role="group"
              aria-label="Filtrar eventos del calendario"
              className="inline-flex items-center gap-1.5 p-1.5 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shrink-0 self-start sm:self-auto"
            >
              {(
                [
                  { id: 'todos', label: 'Todos' },
                  { id: 'sesion', label: 'Sesiones' },
                  { id: 'agenda', label: 'Actividades' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setCalendarFilter(tab.id)}
                  className={`min-h-[36px] rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    calendarFilter === tab.id
                      ? 'bg-[var(--cmj-accent)] text-[var(--cmj-accent-contrast)]'
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {filteredCalendarEvents.length === 0 ? (
            <EmptyState
              title="No hay eventos programados en esta categoría"
              description="Cuando el Consejo Municipal de Juventudes publique nuevas sesiones o jornadas comunitarias aparecerán aquí."
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {filteredCalendarEvents.slice(0, 12).map((ev) => {
                const typeLabel =
                  ev.eventType === 'plenaria' || ev.eventType === 'sesion'
                    ? 'Sesión Plenaria'
                    : ev.eventType === 'comision'
                    ? 'Comisión'
                    : ev.eventType === 'cierre'
                    ? 'Fecha límite'
                    : 'Actividad';

                return (
                  <div
                    key={ev.id}
                    className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 flex flex-col gap-3"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                        {typeLabel}
                      </span>
                      <span className="font-mono-num font-semibold text-slate-500 dark:text-slate-400">
                        {ev.dateIso}
                      </span>
                    </div>

                    <h3 className="font-display text-base font-bold text-slate-900 dark:text-white leading-snug text-balance">
                      {ev.title}
                    </h3>

                    {ev.description && (
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-2 flex-1">
                        {ev.description}
                      </p>
                    )}

                    <div className="space-y-1.5 pt-2 border-t border-slate-100 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300">
                      <p className="flex items-center gap-2 font-mono-num">
                        <Clock className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <span>
                          {ev.startTime}
                          {ev.endTime ? ` – ${ev.endTime}` : ''}
                        </span>
                      </p>
                      <p className="flex items-center gap-2">
                        <MapPin className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                        <span className="truncate">{ev.location || 'Flandes, Tolima'}</span>
                      </p>
                      {ev.commissionName && (
                        <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
                          {ev.commissionName}
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        downloadIcsFile({
                          id: ev.id,
                          title: `${ev.title} — CMJ Flandes`,
                          dateIso: ev.dateIso,
                          startTime: ev.startTime,
                          endTime: ev.endTime,
                          location: ev.location,
                          description: ev.description,
                        });
                        showToast('Archivo de calendario (.ics) descargado', 'success');
                      }}
                      className="mt-1 min-h-[40px] w-full inline-flex items-center justify-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 px-3 py-2 text-xs font-semibold text-slate-800 dark:text-slate-100 hover:border-emerald-500 hover:text-emerald-700 dark:hover:text-emerald-300 transition-colors cursor-pointer"
                    >
                      <CalendarPlus className="h-3.5 w-3.5 shrink-0" />
                      <span>Agregar a mi calendario</span>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </SectionReveal>

      {/* Contacto y Buzón */}
      <SectionReveal
        id="contacto"
        className="py-16 border-t border-slate-200/80 dark:border-slate-800/80"
      >
        <div className="mx-auto max-w-[1360px] px-4 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
          <div className="lg:col-span-5 space-y-5">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                Canal Ciudadano Directo
              </span>
              <h2 className="font-display mt-1.5 text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white text-balance">
                Buzón de Propuestas y Contacto
              </h2>
              <p className="mt-2.5 text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                ¿Tienes una iniciativa juvenil, solicitud de audiencia o inquietud en tu barrio o colegio? Dirige tu mensaje a la Mesa Directiva o directamente al consejero de tu elección.
              </p>
            </div>

            {/* Tarjeta de Acceso / Cuenta Ciudadana */}
            <div className="rounded-3xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 p-5 space-y-3">
              {citizenAccount ? (
                <>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                        Cuenta ciudadana activa
                      </p>
                      <p className="text-sm font-extrabold text-slate-900 dark:text-white truncate mt-0.5">
                        {citizenAccount.fullName}
                      </p>
                      <p className="text-xs text-slate-600 dark:text-slate-300 truncate">
                        {citizenAccount.occupation} · {citizenAccount.neighborhoodOrSchool}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-3 pt-1">
                    <button
                      type="button"
                      onClick={() => onOpenCitizenWorkspace?.('mensajes')}
                      className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl bg-[var(--cmj-accent)] px-3.5 py-2 text-xs font-semibold text-[var(--cmj-accent-contrast)] hover:bg-[var(--cmj-accent-strong)] cursor-pointer"
                    >
                      <Inbox className="h-3.5 w-3.5" />
                      Mis mensajes y radicados
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenCitizenWorkspace?.('perfil')}
                      className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-800 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <User className="h-3.5 w-3.5" />
                      Mi perfil privado
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 leading-relaxed">
                    Para recibir respuesta directa del consejero que elijas, chatear en seguimiento y obtener tu número de radicado oficial, crea tu cuenta de ciudadano.
                  </p>
                  <div className="flex flex-wrap gap-3">
                    <button
                      type="button"
                      onClick={() => onOpenCitizenAuth?.('register')}
                      className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl bg-[var(--cmj-accent)] px-4 py-2 text-xs font-bold text-[var(--cmj-accent-contrast)] hover:bg-[var(--cmj-accent-strong)] cursor-pointer shadow-xs"
                    >
                      <UserPlus className="h-4 w-4" />
                      Crear cuenta de ciudadano
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenCitizenAuth?.('login')}
                      className="min-h-[42px] inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2 text-xs font-bold text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <LogIn className="h-4 w-4" />
                      Iniciar sesión
                    </button>
                  </div>
                </>
              )}
            </div>

            <div className="space-y-3 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
              {settings.contactEmail && (
                <a
                  href={`mailto:${settings.contactEmail}`}
                  className="flex items-center gap-3 text-sm text-slate-700 dark:text-slate-200 hover:text-emerald-700 dark:hover:text-emerald-400"
                >
                  <Mail className="h-4 w-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                  <span>{settings.contactEmail}</span>
                </a>
              )}
              {settings.contactAddress && (
                <div className="flex items-center gap-3 text-sm text-slate-700 dark:text-slate-200">
                  <MapPin className="h-4 w-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                  <span>{settings.contactAddress}</span>
                </div>
              )}
              <div className="flex items-center gap-3 text-sm text-slate-700 dark:text-slate-200">
                <MessageSquare className="h-4 w-4 text-emerald-700 dark:text-emerald-400 shrink-0" />
                <span>Tiempos de respuesta según Ley 1755 de 2015</span>
              </div>

              {portalConfig?.legalNoticeMailbox && (
                <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => setShowMailboxLegal((v) => !v)}
                    className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer"
                  >
                    <Scale className="h-3.5 w-3.5" />
                    {showMailboxLegal ? 'Ocultar aviso legal y plazos' : 'Ver aviso legal, plazos y canales de urgencia'}
                  </button>
                  {showMailboxLegal && (
                    <p className="mt-2 text-[11px] leading-relaxed text-slate-600 dark:text-slate-300 whitespace-pre-wrap rounded-xl bg-slate-50 dark:bg-slate-950 p-3 border border-slate-200 dark:border-slate-800">
                      {portalConfig.legalNoticeMailbox}
                    </p>
                  )}
                </div>
              )}
            </div>
          </div>

          <div className="lg:col-span-7">
            <form
              onSubmit={handleSendContact}
              className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 space-y-5"
            >
              {!citizenAccount && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-2xl border border-amber-200 dark:border-amber-900/50 bg-amber-50/70 dark:bg-amber-950/30 px-4 py-3 text-xs text-amber-900 dark:text-amber-200">
                  <span>
                    Modo buzón abierto (sin hilo de respuesta). <strong>Crea tu cuenta de ciudadano</strong> para recibir radicado y respuesta directa.
                  </span>
                  <button
                    type="button"
                    onClick={() => onOpenCitizenAuth?.('register')}
                    className="shrink-0 font-bold text-emerald-700 dark:text-emerald-400 hover:underline cursor-pointer text-left"
                  >
                    Crear cuenta →
                  </button>
                </div>
              )}

              {preselectedCouncilor && (
                <div className="flex items-center justify-between gap-2 rounded-2xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 px-4 py-2.5 text-xs text-emerald-900 dark:text-emerald-200">
                  <span>
                    Contacto directo seleccionado: <strong>{preselectedCouncilor.fullName}</strong> ({preselectedCouncilor.roleLabel})
                  </span>
                  {onClearPreselectedCouncilor && (
                    <button
                      type="button"
                      onClick={() => {
                        onClearPreselectedCouncilor();
                        setTargetType('board');
                        setTargetUid('');
                      }}
                      className="font-semibold hover:underline cursor-pointer shrink-0"
                    >
                      Cambiar
                    </button>
                  )}
                </div>
              )}

              <div>
                <label className="cmj-label">
                  Dirigido a
                </label>
                <select
                  value={targetType === 'councilor' && targetUid ? `c:${targetUid}` : targetType}
                  onChange={(e) => {
                    const val = e.target.value;
                    if (val === 'board' || val === 'any') {
                      setTargetType(val);
                      setTargetUid('');
                      onClearPreselectedCouncilor?.();
                    } else if (val.startsWith('c:')) {
                      setTargetType('councilor');
                      setTargetUid(val.slice(2));
                    }
                  }}
                  className="cmj-input"
                >
                  <option value="board">
                    Mesa Directiva (Presidente, Vicepresidente y Secretario)
                  </option>
                  <option value="any">Cualquier consejero disponible</option>
                  {citizenRecipients.length > 0 && (
                    <optgroup label="Consejeros activos (llega directo a su Chat CMJ)">
                      {citizenRecipients.map((r) => (
                        <option key={r.uid} value={`c:${r.uid}`}>
                          {r.fullName} — {r.roleLabel} ({r.commissionName})
                        </option>
                      ))}
                    </optgroup>
                  )}
                  {preselectedCouncilor &&
                    !citizenRecipients.some((r) => r.uid === (preselectedCouncilor.uid || preselectedCouncilor.id)) && (
                      <option value={`c:${preselectedCouncilor.uid || preselectedCouncilor.id}`}>
                        {preselectedCouncilor.fullName} — {preselectedCouncilor.roleLabel}
                      </option>
                    )}
                </select>
              </div>

              {!citizenAccount && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="cmj-label">
                      Nombre completo
                    </label>
                    <input
                      type="text"
                      required
                      value={senderName}
                      onChange={(e) => setSenderName(e.target.value)}
                      placeholder="Tu nombre"
                      className="cmj-input"
                    />
                  </div>
                  <div>
                    <label className="cmj-label">
                      Correo electrónico
                    </label>
                    <input
                      type="email"
                      required
                      value={senderEmail}
                      onChange={(e) => setSenderEmail(e.target.value)}
                      placeholder="correo@ejemplo.com"
                      className="cmj-input"
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="cmj-label">
                    Categoría
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="cmj-input"
                  >
                    <option>Propuesta juvenil</option>
                    <option>Solicitud de espacio o audiencia</option>
                    <option>Solicitud de documentos o información</option>
                    <option>Consulta o concepto</option>
                    <option>Veeduría o alerta comunitaria</option>
                    <option>Consulta general</option>
                  </select>
                </div>
                <div>
                  <label className="cmj-label">
                    Asunto
                  </label>
                  <input
                    type="text"
                    required
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder="Resumen breve del mensaje"
                    className="cmj-input"
                  />
                </div>
              </div>

              <div>
                <label className="cmj-label">
                  Mensaje
                </label>
                <textarea
                  rows={4}
                  required
                  value={messageText}
                  onChange={(e) => setMessageText(e.target.value)}
                  placeholder="Cuéntanos tu idea, barrio o institución educativa..."
                  className="cmj-textarea"
                />
              </div>

              <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
                Tus datos se tratarán conforme a la Política de Protección de Datos Personales (Ley 1581 de 2012) exclusivamente para gestionar y responder tu solicitud ciudadana.
              </p>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={sendingMsg}
                  className="cmj-btn-primary w-full sm:w-auto"
                >
                  <Send className="h-4 w-4" />
                  {sendingMsg
                    ? 'Enviando...'
                    : citizenAccount
                    ? 'Radicar y abrir seguimiento'
                    : 'Enviar al buzón abierto'}
                </button>
              </div>
            </form>
          </div>
        </div>
      </SectionReveal>

      {/* Modal Acta Pública */}
      {selectedPublicActa && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={selectedPublicActa.title}
          className="fixed inset-0 z-50 flex items-stretch sm:items-center justify-center bg-slate-950/75 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => setSelectedPublicActa(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-3xl h-[100dvh] sm:h-auto sm:max-h-[90dvh] overflow-y-auto rounded-none sm:rounded-3xl border-0 sm:border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-8 pb-safe-bottom shadow-2xl space-y-5"
          >
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 border-b border-slate-200 dark:border-slate-800 pb-4">
              <div className="flex flex-wrap items-center gap-3 min-w-0">
                <BrandLogo variant="acta" size="sm" />
                <div className="min-w-0">
                  <span className="font-mono-num text-xs font-bold text-emerald-700 dark:text-emerald-400">
                    {selectedPublicActa.consecutive} · {selectedPublicActa.status.toUpperCase()}
                  </span>
                  <h3 className="text-lg font-extrabold text-slate-900 dark:text-white">
                    {selectedPublicActa.title}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {selectedPublicActa.meetingDate} · {selectedPublicActa.location} · Quórum{' '}
                    {selectedPublicActa.quorumCount}/{selectedPublicActa.quorumRequired}
                    {selectedPublicActa.structuredData?.publishedFormatMode === 'original' &&
                      ' · Formato original'}
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <ExportMenu
                  compact
                  label="PDF / Word / Imprimir"
                  formats={['pdf', 'docx', 'print']}
                  allowWatermarkToggle={false}
                  allowColumnPicker={false}
                  getOptions={() => ({
                    fileType: 'Acta-Publica',
                    fileDetail: selectedPublicActa.consecutive,
                    reportTitle: `${selectedPublicActa.consecutive} — ${selectedPublicActa.title}`,
                    moduleName: 'Portal Público · Actas',
                  })}
                  customHandlers={{
                    pdf: async () => {
                      const { downloadActaPdf } = await import('../../lib/actaDocxExport');
                      await downloadActaPdf({
                        acta: selectedPublicActa,
                        commissionName: selectedPublicActa.commissionId
                          ? commissions.find((c) => c.id === selectedPublicActa.commissionId)?.name
                          : undefined,
                        attendanceList: [],
                        votes: [],
                        publicCouncilors: councilors,
                        commissions,
                      });
                    },
                    docx: async () => {
                      const { downloadActaDocx } = await import('../../lib/actaDocxExport');
                      await downloadActaDocx({
                        acta: selectedPublicActa,
                        commissionName: selectedPublicActa.commissionId
                          ? commissions.find((c) => c.id === selectedPublicActa.commissionId)?.name
                          : undefined,
                        attendanceList: [],
                        votes: [],
                        publicCouncilors: councilors,
                        commissions,
                      });
                    },
                  }}
                />
                {selectedPublicActa.scannedPdfUrl && (
                  <a
                    href={selectedPublicActa.scannedPdfUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="no-print min-h-[40px] inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:border-emerald-500"
                  >
                    <ExternalLink className="h-3.5 w-3.5" /> PDF escaneado
                  </a>
                )}
                <button
                  type="button"
                  onClick={() => setSelectedPublicActa(null)}
                  aria-label="Cerrar acta"
                  className="no-print min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {selectedPublicActa.redactSensitive && (
              <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/80 dark:bg-amber-950/30 px-3.5 py-2.5 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                <span>
                  Versión pública con reserva legal: algunos detalles sensibles del desarrollo han sido ocultados por disposición de la Mesa Directiva del CMJ.
                </span>
              </div>
            )}

            <div className="space-y-4 text-xs leading-relaxed">
              <div className="cmj-print-keep">
                <h4 className="font-bold uppercase text-emerald-700 dark:text-emerald-400 mb-2">
                  Orden del Día
                </h4>
                <AgendaItemReadonly
                  agendaItems={selectedPublicActa.structuredData?.agendaItems}
                  agendaText={selectedPublicActa.agenda}
                  agendaApproved={selectedPublicActa.structuredData?.agendaApproved}
                  agendaVoteNote={selectedPublicActa.structuredData?.agendaVoteNote}
                />
              </div>
              <div className="cmj-print-keep">
                <h4 className="font-bold uppercase text-emerald-700 dark:text-emerald-400 mb-1">
                  Desarrollo
                </h4>
                <p className="cmj-print-prose whitespace-pre-wrap text-slate-700 dark:text-slate-200">
                  {selectedPublicActa.development || 'Sin registrar.'}
                </p>
              </div>
              <div className="cmj-print-keep">
                <h4 className="font-bold uppercase text-emerald-700 dark:text-emerald-400 mb-1">
                  Proposiciones y Acuerdos
                </h4>
                <p className="cmj-print-prose whitespace-pre-wrap text-slate-700 dark:text-slate-200">
                  {selectedPublicActa.propositions || 'Sin registrar.'}
                </p>
              </div>
              <div className="cmj-print-keep">
                <h4 className="font-bold uppercase text-emerald-700 dark:text-emerald-400 mb-1">
                  Compromisos
                </h4>
                <p className="cmj-print-prose whitespace-pre-wrap text-slate-700 dark:text-slate-200">
                  {selectedPublicActa.commitmentsSummary || 'Sin registrar.'}
                </p>
              </div>
            </div>

            {selectedPublicActa.signatures.length > 0 && (
              <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-2">
                <p className="text-xs font-bold uppercase text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4" /> Firmas y Verificación
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {selectedPublicActa.signatures.map((sig) => (
                    <div
                      key={sig.uid}
                      className="rounded-xl border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/40 dark:bg-emerald-950/20 px-3 py-2 text-xs"
                    >
                      <p className="font-bold">{sig.name}</p>
                      <p className="text-emerald-700 dark:text-emerald-400">{sig.roleLabel}</p>
                      <p className="font-mono-num text-[10px] text-slate-500">Sello: {sig.hash}</p>
                    </div>
                  ))}
                </div>
                {selectedPublicActa.verificationHash && (
                  <p className="font-mono-num text-[10px] text-slate-500">
                    Código de integridad: {selectedPublicActa.verificationHash} ·{' '}
                    <a
                      href={buildActaVerificationUrl(selectedPublicActa.verificationHash)}
                      className="text-emerald-700 dark:text-emerald-400 font-semibold hover:underline"
                    >
                      Verificar autenticidad en línea
                    </a>
                  </p>
                )}
              </div>
            )}

            <ExportSignatureBlock
              scope={selectedPublicActa.commissionId ? 'commission' : 'cmj'}
              commissionId={selectedPublicActa.commissionId}
              publicCouncilors={councilors}
              commissions={commissions}
              signatures={selectedPublicActa.signatures || []}
              requiredSignatoryRoles={selectedPublicActa.requiredSignatoryRoles}
              title="Firmas Institucionales Autógrafas"
            />

            <div className="flex justify-end">
              <a
                href={buildWhatsAppShareUrl(
                  `Acta oficial ${selectedPublicActa.consecutive} · ${selectedPublicActa.title} — CMJ Flandes`
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Share2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                Compartir acta por WhatsApp
              </a>
            </div>

            <ActaEngagementBar
              actaId={selectedPublicActa.id}
              actaTitle={selectedPublicActa.title}
              initialSummary={getActaSummary(selectedPublicActa.id)}
              canInteract={Boolean(canInteract)}
              onOpenCitizenAuth={onOpenCitizenAuth}
              onOpenAuth={onOpenAuth}
              onFocusComments={() => {
                document
                  .getElementById('acta-comments-section')
                  ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
              }}
              onSummaryChange={(nextSummary) =>
                setLocalEngagementMap((prev) => ({
                  ...prev,
                  [selectedPublicActa.id]: nextSummary,
                }))
              }
            />

            <ActaCommentsSection
              actaId={selectedPublicActa.id}
              allowComments={
                localEngagementMap[selectedPublicActa.id]?.allowComments ??
                actaEngagementMap[selectedPublicActa.id]?.allowComments ??
                selectedPublicActa.allowComments ??
                true
              }
              canInteract={Boolean(canInteract)}
              onOpenCitizenAuth={onOpenCitizenAuth}
              onOpenAuth={onOpenAuth}
              onCountChange={(delta) => {
                const cur = getActaSummary(selectedPublicActa.id);
                setLocalEngagementMap((prev) => ({
                  ...prev,
                  [selectedPublicActa.id]: {
                    ...cur,
                    commentsCount: Math.max(0, cur.commentsCount + delta),
                  },
                }));
              }}
            />
          </div>
        </div>
      )}

      {/* Modal dedicado para enlaces QR /verificar/<hash> */}
      {verifyModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Verificación oficial de acta CMJ Flandes"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 backdrop-blur-sm p-4"
          onClick={() => setVerifyModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
              <div className="flex items-center gap-2.5">
                <BrandLogo variant="acta" size="sm" />
                <div>
                  <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                    Verificación Pública de Acta Oficial
                  </h3>
                  <p className="font-mono-num text-[11px] text-slate-500">
                    Código consultado: {verifyCodeInput}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setVerifyModalOpen(false)}
                aria-label="Cerrar verificación"
                className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {verifyingActa ? (
              <p className="text-xs text-slate-500 py-6 text-center">
                Verificando integridad criptográfica SHA-256 y firmas institucionales...
              </p>
            ) : verifyResult?.verified && verifyResult.acta ? (
              <div className="space-y-4 text-xs">
                <div
                  className={`rounded-2xl border p-3.5 flex flex-wrap items-center justify-between gap-2 ${
                    verifyResult.tampered
                      ? 'border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200'
                      : 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 text-emerald-900 dark:text-emerald-200'
                  }`}
                >
                  <span className="inline-flex items-center gap-1.5 font-extrabold">
                    {verifyResult.tampered ? (
                      <>
                        <AlertTriangle className="h-4 w-4" /> DOCUMENTO ALTERADO POSTERIOR A FIRMA
                      </>
                    ) : (
                      <>
                        <CheckCircle2 className="h-4 w-4" /> DOCUMENTO ÍNTEGRO Y AUTÉNTICO
                      </>
                    )}
                  </span>
                  <span className="font-mono-num font-bold">{verifyResult.acta.consecutive}</span>
                </div>

                <div>
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    {verifyResult.acta.title}
                  </p>
                  <p className="text-slate-500 font-mono-num mt-0.5">
                    Fecha: {verifyResult.acta.meetingDate} · Lugar: {verifyResult.acta.location} · Estado:{' '}
                    {verifyResult.acta.status.toUpperCase()}
                  </p>
                  <p className="text-[11px] font-mono-num text-slate-500 mt-1">
                    SHA-256: {verifyResult.acta.verificationHash}
                  </p>
                </div>

                {verifyResult.acta.signatureProgress && (
                  <div className="space-y-2">
                    <p className="font-bold text-slate-800 dark:text-slate-200">
                      Firmas registradas ({verifyResult.acta.signatureProgress.completedCount} de{' '}
                      {verifyResult.acta.signatureProgress.requiredCount})
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                      {verifyResult.acta.signatureProgress.slots.map((slot) => (
                        <div
                          key={slot.key}
                          className={`rounded-xl border p-2.5 ${
                            slot.status === 'firmado'
                              ? 'border-emerald-200 dark:border-emerald-800 bg-emerald-50/40 dark:bg-emerald-950/20'
                              : 'border-dashed border-slate-300 dark:border-slate-700'
                          }`}
                        >
                          <p className="font-bold text-slate-900 dark:text-white">{slot.roleLabel}</p>
                          <p className="text-slate-700 dark:text-slate-300 truncate">
                            {slot.status === 'firmado' ? slot.signedByName : 'Pendiente'}
                          </p>
                          {slot.status === 'firmado' && (
                            <p className="font-mono-num text-[10px] text-slate-500">
                              {formatBogotaDateTime(slot.signedAt)}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
                  {verifyResult.acta.scannedPdfUrl && (
                    <a
                      href={verifyResult.acta.scannedPdfUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800"
                    >
                      <ExternalLink className="h-3.5 w-3.5" /> Abrir acta oficial (PDF)
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={() => setVerifyModalOpen(false)}
                    className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold cursor-pointer"
                  >
                    Cerrar
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-3 text-xs">
                <p className="text-rose-700 dark:text-rose-300 font-semibold flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0" />
                  {verifyResult?.error ||
                    'No se encontró un acta oficial verificable para ese código.'}
                </p>
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => setVerifyModalOpen(false)}
                    className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold cursor-pointer"
                  >
                    Cerrar
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Modal detalle de noticia */}
      {selectedNews && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={selectedNews.title}
          className="fixed inset-0 z-50 flex items-stretch sm:items-center justify-center bg-slate-950/75 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => setSelectedNews(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-2xl h-[100dvh] sm:h-auto sm:max-h-[90dvh] overflow-y-auto rounded-none sm:rounded-3xl border-0 sm:border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-8 pb-safe-bottom shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <span className="text-xs font-bold uppercase text-emerald-700 dark:text-emerald-400">
                  {selectedNews.type === 'evento' ? 'Evento' : 'Noticia'}
                </span>
                <h3 className="mt-1 text-xl font-bold text-slate-900 dark:text-white text-balance">
                  {selectedNews.title}
                </h3>
                <p className="mt-1 text-xs text-slate-500">
                  Por {selectedNews.authorName} {selectedNews.eventDate ? `· ${selectedNews.eventDate}` : ''}{' '}
                  {selectedNews.location ? `· ${selectedNews.location}` : ''}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedNews(null)}
                aria-label="Cerrar noticia"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {selectedNews.coverUrl && (
              <img
                src={selectedNews.coverUrl}
                alt={selectedNews.title}
                referrerPolicy="no-referrer"
                className="w-full aspect-video object-cover rounded-2xl"
              />
            )}
            <p className="text-sm text-slate-700 dark:text-slate-200 whitespace-pre-wrap leading-relaxed">
              {selectedNews.content}
            </p>
            <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex justify-end">
              <a
                href={buildWhatsAppShareUrl(
                  `${selectedNews.title} · CMJ Flandes${
                    selectedNews.eventDate ? ` (${selectedNews.eventDate})` : ''
                  }`
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-4 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <Share2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                Compartir por WhatsApp
              </a>
            </div>
          </div>
        </div>
      )}

      {/* Modal participar encuesta */}
      {activeSurvey && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={activeSurvey.title}
          className="fixed inset-0 z-50 flex items-stretch sm:items-center justify-center bg-slate-950/75 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => setActiveSurvey(null)}
        >
          <form
            onSubmit={handleSubmitSurvey}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-lg h-[100dvh] sm:h-auto sm:max-h-[90dvh] overflow-y-auto rounded-none sm:rounded-3xl border-0 sm:border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 pb-safe-bottom shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="text-xs font-bold uppercase text-emerald-700 dark:text-emerald-400">
                  {activeSurvey.kind}
                </span>
                <h3 className="mt-1 text-base font-bold text-slate-900 dark:text-white">
                  {activeSurvey.title}
                </h3>
                {activeSurvey.description && (
                  <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                    {activeSurvey.description}
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setActiveSurvey(null)}
                aria-label="Cerrar encuesta"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {activeSurvey.questions && activeSurvey.questions.length > 0 ? (
              <div className="space-y-4">
                {activeSurvey.questions.map((q, qIdx) => {
                  const currentVal = questionAnswers[q.id];
                  return (
                    <div
                      key={q.id}
                      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-3.5 space-y-2.5"
                    >
                      <p className="text-xs font-bold text-slate-900 dark:text-white">
                        {qIdx + 1}. {q.prompt}
                        {q.required && <span className="text-rose-600 ml-1">*</span>}
                      </p>

                      {q.type === 'single_choice' && (
                        <div className="space-y-1.5">
                          {(q.options || []).map((opt) => (
                            <label
                              key={opt}
                              className={`flex items-center gap-2.5 rounded-xl border p-2.5 text-xs cursor-pointer ${
                                currentVal === opt
                                  ? 'border-emerald-600 bg-emerald-50/70 dark:bg-emerald-950/40 font-semibold'
                                  : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                              }`}
                            >
                              <input
                                type="radio"
                                name={`q-${q.id}`}
                                checked={currentVal === opt}
                                onChange={() =>
                                  setQuestionAnswers((prev) => ({ ...prev, [q.id]: opt }))
                                }
                              />
                              <span>{opt}</span>
                            </label>
                          ))}
                        </div>
                      )}

                      {q.type === 'multiple_choice' && (
                        <div className="space-y-1.5">
                          {(q.options || []).map((opt) => {
                            const selectedList = Array.isArray(currentVal) ? currentVal : [];
                            const checked = selectedList.includes(opt);
                            return (
                              <label
                                key={opt}
                                className={`flex items-center gap-2.5 rounded-xl border p-2.5 text-xs cursor-pointer ${
                                  checked
                                    ? 'border-emerald-600 bg-emerald-50/70 dark:bg-emerald-950/40 font-semibold'
                                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900'
                                }`}
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={() => {
                                    const next = checked
                                      ? selectedList.filter((item) => item !== opt)
                                      : [...selectedList, opt];
                                    setQuestionAnswers((prev) => ({ ...prev, [q.id]: next }));
                                  }}
                                />
                                <span>{opt}</span>
                              </label>
                            );
                          })}
                        </div>
                      )}

                      {q.type === 'rating' && (
                        <div className="flex items-center gap-2">
                          {[1, 2, 3, 4, 5].map((num) => {
                            const active = Number(currentVal) >= num;
                            return (
                              <button
                                key={num}
                                type="button"
                                onClick={() =>
                                  setQuestionAnswers((prev) => ({ ...prev, [q.id]: num }))
                                }
                                className={`min-h-[38px] flex-1 inline-flex items-center justify-center gap-1 rounded-xl border text-xs font-bold cursor-pointer ${
                                  Number(currentVal) === num
                                    ? 'border-amber-500 bg-amber-500 text-white'
                                    : active
                                    ? 'border-amber-300 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
                                    : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-300'
                                }`}
                              >
                                <Star className="h-3.5 w-3.5" />
                                <span className="font-mono-num">{num}</span>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {q.type === 'text' && (
                        <textarea
                          rows={2}
                          value={typeof currentVal === 'string' ? currentVal : ''}
                          onChange={(e) =>
                            setQuestionAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))
                          }
                          placeholder="Escribe tu respuesta..."
                          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
                        />
                      )}
                    </div>
                  );
                })}
              </div>
            ) : (
              activeSurvey.options &&
              activeSurvey.options.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Elige una opción:
                  </p>
                  {activeSurvey.options.map((opt) => (
                    <label
                      key={opt}
                      className={`flex items-center gap-2.5 rounded-xl border p-3 text-xs cursor-pointer ${
                        selectedOption === opt
                          ? 'border-emerald-600 bg-emerald-50/70 dark:bg-emerald-950/40 font-semibold'
                          : 'border-slate-200 dark:border-slate-800'
                      }`}
                    >
                      <input
                        type="radio"
                        name="surveyOpt"
                        checked={selectedOption === opt}
                        onChange={() => setSelectedOption(opt)}
                      />
                      <span>{opt}</span>
                    </label>
                  ))}
                </div>
              )
            )}

            <div className="space-y-4">
              <div>
                <label className="cmj-label">
                  {activeSurvey.anonymous ? 'Alias o iniciales (encuesta anónima) *' : 'Tu nombre completo *'}
                </label>
                <input
                  type="text"
                  required
                  value={respondentName}
                  onChange={(e) => setRespondentName(e.target.value)}
                  placeholder={
                    activeSurvey.anonymous
                      ? 'Ej: J.G. / Juventud Flandes'
                      : 'Nombres y apellidos'
                  }
                  className="cmj-input"
                />
              </div>
              {!activeSurvey.anonymous && (
                <div>
                  <label className="cmj-label">Correo electrónico (opcional)</label>
                  <input
                    type="email"
                    value={respondentEmail}
                    onChange={(e) => setRespondentEmail(e.target.value)}
                    placeholder="correo@ejemplo.com"
                    className="cmj-input"
                  />
                </div>
              )}
              <div>
                <label className="cmj-label">Comentario o barrio (opcional)</label>
                <textarea
                  rows={2}
                  value={surveyComment}
                  onChange={(e) => setSurveyComment(e.target.value)}
                  placeholder="Cuéntanos desde qué barrio o colegio participas..."
                  className="cmj-textarea !min-h-[90px]"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submittingSurvey}
              className="cmj-btn-primary w-full"
            >
              {submittingSurvey ? 'Enviando...' : 'Enviar participación'}
            </button>
          </form>
        </div>
      )}

      <MediaPreviewModal
        item={previewMedia}
        items={lightboxItems}
        onSelectIndex={(idx) => {
          if (lightboxItems?.[idx]) setPreviewMedia(lightboxItems[idx]);
        }}
        onClose={() => {
          setPreviewMedia(null);
          setLightboxItems(undefined);
        }}
      />
    </>
  );
}
