import React, { useMemo, useState } from 'react';
import {
  CheckSquare,
  Edit3,
  Eye,
  FileSpreadsheet,
  Lock,
  Mail,
  MessageSquareShare,
  Plus,
  Trash2,
} from 'lucide-react';
import { ApiRequestError, apiRequest } from '../../lib/apiClient';
import { exportStyledWorkbook } from '../../lib/excelExport';
import { buildCleanExportFileName } from '../../lib/exportSignatures';
import type {
  AccessTier,
  CallOrSurvey,
  Commission,
  ContactMessage,
  InternalAnnouncement,
  PublicCouncilor,
  RoleLabel,
  RoleTerm,
} from '../../types/cmj';
import { useToast } from '../ToastProvider';
import { EmptyState } from '../ui/AnimatedPrimitives';
import { ConfirmDialog, DataToolbar, PaginationBar } from '../ui/DataTableUI';
import { PermissionDeniedBanner, usePermissions } from './PermissionGate';
import { ShareToChatModal, type ShareToChatTarget } from './shared/ShareToChatModal';
import { InternalAnnouncementsTab } from './surveys/InternalAnnouncementsTab';
import { SurveyBuilderModal } from './surveys/SurveyBuilderModal';
import { SurveyRespondModal } from './surveys/SurveyRespondModal';
import { SurveyResultsModal } from './surveys/SurveyResultsModal';

type ModuleTab = 'encuestas' | 'avisos' | 'buzon';

const AUDIENCE_TEXT: Record<string, string> = {
  publico: 'Pública',
  todos_consejeros: 'Todo el CMJ',
  comision: 'Comisión',
  mesa: 'Mesa Directiva',
};

export function SurveysAndMessagesModule({
  uid,
  actorName,
  actorRoleLabel,
  accessTier: _accessTier,
  callsSurveys,
  contactMessages,
  publicCouncilors = [],
  roleTerms = [],
  commissions = [],
  internalAnnouncements = [],
}: {
  uid: string;
  actorName: string;
  actorRoleLabel: RoleLabel;
  accessTier: AccessTier;
  callsSurveys: CallOrSurvey[];
  contactMessages: ContactMessage[];
  publicCouncilors?: PublicCouncilor[];
  roleTerms?: RoleTerm[];
  commissions?: Commission[];
  internalAnnouncements?: InternalAnnouncement[];
}) {
  const { showToast } = useToast();
  const { can } = usePermissions();
  const canManageSurveys = can('encuestas.crear');
  const canViewResponses = can('encuestas.ver_respuestas');
  const canExportSurveys = can('encuestas.exportar');
  const canViewInbox = can('buzon.ver');
  const canManageInbox = can('buzon.responder');
  const canShareChat = can('chat.usar');

  const [tab, setTab] = useState<ModuleTab>('encuestas');
  const [surveySearch, setSurveySearch] = useState('');
  const [surveyStatusFilter, setSurveyStatusFilter] = useState<'all' | 'abierta' | 'cerrada'>('all');
  const [surveyAudienceFilter, setSurveyAudienceFilter] = useState<'all' | 'publico' | 'interno'>('all');
  const [surveyPage, setSurveyPage] = useState(1);

  const [msgSearch, setMsgSearch] = useState('');
  const [msgStatusFilter, setMsgStatusFilter] = useState<'all' | 'nuevo' | 'en_proceso' | 'respondido'>('all');
  const [msgPage, setMsgPage] = useState(1);

  const [builderOpen, setBuilderOpen] = useState(false);
  const [editingSurvey, setEditingSurvey] = useState<CallOrSurvey | null>(null);
  const [respondingSurveyId, setRespondingSurveyId] = useState<string | null>(null);
  const [viewingSurveyId, setViewingSurveyId] = useState<string | null>(null);
  const [shareTarget, setShareTarget] = useState<ShareToChatTarget | null>(null);

  const [deleteSurveyTarget, setDeleteSurveyTarget] = useState<CallOrSurvey | null>(null);
  const [deleteMsgTarget, setDeleteMsgTarget] = useState<ContactMessage | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [exporting, setExporting] = useState(false);

  const pageSize = 8;

  const respondingSurvey = useMemo(
    () => callsSurveys.find((s) => s.id === respondingSurveyId) || null,
    [callsSurveys, respondingSurveyId]
  );

  const viewingSurvey = useMemo(
    () => callsSurveys.find((s) => s.id === viewingSurveyId) || null,
    [callsSurveys, viewingSurveyId]
  );

  const unreadAnnouncementsCount = useMemo(
    () => internalAnnouncements.filter((a) => !a.readByUids.includes(uid)).length,
    [internalAnnouncements, uid]
  );

  const newMessagesCount = useMemo(
    () => contactMessages.filter((m) => m.status === 'nuevo').length,
    [contactMessages]
  );

  const openSurveysCount = useMemo(
    () => callsSurveys.filter((cs) => cs.status === 'abierta').length,
    [callsSurveys]
  );

  const filteredSurveys = useMemo(() => {
    const q = surveySearch.trim().toLowerCase();
    return callsSurveys
      .filter((cs) => surveyStatusFilter === 'all' || cs.status === surveyStatusFilter)
      .filter((cs) => {
        const isPublic = !cs.audienceType || cs.audienceType === 'publico';
        if (surveyAudienceFilter === 'publico') return isPublic;
        if (surveyAudienceFilter === 'interno') return !isPublic;
        return true;
      })
      .filter(
        (cs) =>
          !q ||
          cs.title.toLowerCase().includes(q) ||
          cs.description.toLowerCase().includes(q) ||
          cs.kind.toLowerCase().includes(q)
      );
  }, [callsSurveys, surveySearch, surveyStatusFilter, surveyAudienceFilter]);

  const safeSurveyPage = Math.min(surveyPage, Math.max(1, Math.ceil(filteredSurveys.length / pageSize)));
  const pagedSurveys = filteredSurveys.slice(
    (safeSurveyPage - 1) * pageSize,
    safeSurveyPage * pageSize
  );

  const filteredMessages = useMemo(() => {
    const q = msgSearch.trim().toLowerCase();
    return contactMessages
      .filter((m) => msgStatusFilter === 'all' || m.status === msgStatusFilter)
      .filter(
        (m) =>
          !q ||
          m.subject.toLowerCase().includes(q) ||
          m.senderName.toLowerCase().includes(q) ||
          m.senderEmail.toLowerCase().includes(q) ||
          m.message.toLowerCase().includes(q)
      );
  }, [contactMessages, msgSearch, msgStatusFilter]);

  const safeMsgPage = Math.min(msgPage, Math.max(1, Math.ceil(filteredMessages.length / pageSize)));
  const pagedMessages = filteredMessages.slice(
    (safeMsgPage - 1) * pageSize,
    safeMsgPage * pageSize
  );

  const handleExportAll = async () => {
    setExporting(true);
    try {
      await exportStyledWorkbook({
        fileName: buildCleanExportFileName('Participacion-Mensajes', 'xlsx'),
        reportTitle: 'Participación Juvenil, Avisos y Mensajes Ciudadanos',
        moduleName: 'Encuestas, Avisos y Buzón',
        generatedBy: actorName,
        includeSummarySheet: true,
        signatures: {
          scope: 'cmj',
          roleTerms,
          publicCouncilors,
          commissions,
        },
        sheets: [
          {
            name: 'Consultas y Convocatorias',
            title: 'Listado de Encuestas y Convocatorias',
            columns: [
              { key: 'titulo', header: 'Título', type: 'text', minWidth: 26, maxWidth: 42, wrap: true },
              { key: 'tipo', header: 'Tipo', type: 'text', minWidth: 14, maxWidth: 18, align: 'center' },
              { key: 'audiencia', header: 'Audiencia', type: 'text', minWidth: 16, maxWidth: 22 },
              { key: 'estado', header: 'Estado', type: 'text', minWidth: 12, maxWidth: 16, align: 'center' },
              { key: 'cierre', header: 'Fecha Cierre', type: 'date', minWidth: 14, maxWidth: 16 },
              { key: 'respuestas', header: 'Respuestas', type: 'integer', minWidth: 12, maxWidth: 14 },
            ],
            rows: filteredSurveys.map((cs) => ({
              titulo: cs.title,
              tipo: cs.kind === 'encuesta' ? 'Encuesta' : 'Convocatoria',
              audiencia: AUDIENCE_TEXT[cs.audienceType || 'publico'] || 'Pública',
              estado: cs.status === 'abierta' ? 'Abierta' : 'Cerrada',
              cierre: cs.deadline || '',
              respuestas: cs.responseCount,
            })),
          },
          {
            name: 'Avisos Internos',
            title: 'Comunicados Internos CMJ',
            columns: [
              { key: 'titulo', header: 'Título', type: 'text', minWidth: 26, maxWidth: 40, wrap: true },
              { key: 'prioridad', header: 'Prioridad', type: 'text', minWidth: 12, maxWidth: 16 },
              { key: 'autor', header: 'Autor', type: 'text', minWidth: 18, maxWidth: 26 },
              { key: 'lecturas', header: 'Confirmaron Lectura', type: 'integer', minWidth: 16, maxWidth: 20 },
            ],
            rows: internalAnnouncements.map((a) => ({
              titulo: a.title,
              prioridad: a.priority,
              autor: a.authorName,
              lecturas: a.readByUids.length,
            })),
          },
          {
            name: 'Mensajes Ciudadanos',
            title: 'Buzón de Mensajes y Solicitudes Juveniles',
            columns: [
              { key: 'asunto', header: 'Asunto', type: 'text', minWidth: 22, maxWidth: 34, wrap: true },
              { key: 'remitente', header: 'Remitente', type: 'text', minWidth: 18, maxWidth: 26 },
              { key: 'correo', header: 'Correo', type: 'text', minWidth: 22, maxWidth: 32 },
              { key: 'categoria', header: 'Categoría', type: 'text', minWidth: 14, maxWidth: 20 },
              { key: 'estado', header: 'Estado', type: 'text', minWidth: 14, maxWidth: 16, align: 'center' },
              { key: 'mensaje', header: 'Mensaje', type: 'text', minWidth: 32, maxWidth: 52, wrap: true },
            ],
            rows: filteredMessages.map((m) => ({
              asunto: m.subject,
              remitente: m.senderName,
              correo: m.senderEmail,
              categoria: m.category || 'General',
              estado:
                m.status === 'respondido'
                  ? 'Respondido'
                  : m.status === 'en_proceso'
                    ? 'En proceso'
                    : 'Nuevo',
              mensaje: m.message,
            })),
          },
        ],
      });
      showToast('Reporte de participación exportado a Excel', 'success');
    } catch {
      showToast('No se pudo generar el archivo Excel', 'error');
    } finally {
      setExporting(false);
    }
  };

  const handleConfirmDeleteSurvey = async () => {
    if (!deleteSurveyTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/calls-surveys/${encodeURIComponent(deleteSurveyTarget.id)}`, {
        method: 'DELETE',
      });
      setDeleteSurveyTarget(null);
      showToast('Publicación eliminada', 'info');
    } catch (err) {
      showToast(err instanceof ApiRequestError ? err.message : 'No se pudo eliminar', 'error');
    } finally {
      setDeleting(false);
    }
  };

  const handleConfirmDeleteMsg = async () => {
    if (!deleteMsgTarget) return;
    setDeleting(true);
    try {
      await apiRequest(`/api/contact-messages/${encodeURIComponent(deleteMsgTarget.id)}`, {
        method: 'DELETE',
      });
      setDeleteMsgTarget(null);
      showToast('Mensaje eliminado', 'info');
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'No se pudo eliminar el mensaje',
        'error'
      );
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="cmj-card p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-xl font-bold text-slate-900 dark:text-white">
              Encuestas, Avisos Internos y Buzón Ciudadano
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Consultas públicas e internas con recordatorios, comunicados oficiales con confirmación de lectura y atención ciudadana.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {canExportSurveys && (
              <button
                type="button"
                disabled={exporting}
                onClick={handleExportAll}
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 px-3 py-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-100 cursor-pointer whitespace-nowrap"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                {exporting ? 'Generando...' : 'Exportar Excel'}
              </button>
            )}
            {tab === 'encuestas' && canManageSurveys && (
              <button
                type="button"
                onClick={() => {
                  setEditingSurvey(null);
                  setBuilderOpen(true);
                }}
                className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
              >
                <Plus className="h-4 w-4" /> Nueva encuesta / convocatoria
              </button>
            )}
          </div>
        </div>

        {/* KPIs rápidos */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5">
            <p className="text-[11px] font-semibold text-slate-500">Consultas abiertas</p>
            <p className="text-xl font-extrabold font-mono-num text-emerald-700 dark:text-emerald-400 mt-0.5">
              {openSurveysCount}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5">
            <p className="text-[11px] font-semibold text-slate-500">Avisos sin leer</p>
            <p className="text-xl font-extrabold font-mono-num text-amber-600 dark:text-amber-400 mt-0.5">
              {unreadAnnouncementsCount}
            </p>
          </div>
          <div className="col-span-2 sm:col-span-1 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5">
            <p className="text-[11px] font-semibold text-slate-500">Mensajes nuevos</p>
            <p className="text-xl font-extrabold font-mono-num text-slate-900 dark:text-white mt-0.5">
              {newMessagesCount}
            </p>
          </div>
        </div>

        {/* Pestañas */}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setTab('encuestas')}
            className={`min-h-[38px] rounded-xl px-3.5 py-1.5 text-xs font-semibold cursor-pointer ${
              tab === 'encuestas'
                ? 'bg-emerald-700 text-white'
                : 'border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300'
            }`}
          >
            Convocatorias y Encuestas ({callsSurveys.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('avisos')}
            className={`min-h-[38px] rounded-xl px-3.5 py-1.5 text-xs font-semibold cursor-pointer ${
              tab === 'avisos'
                ? 'bg-emerald-700 text-white'
                : 'border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300'
            }`}
          >
            Avisos Internos ({internalAnnouncements.length}
            {unreadAnnouncementsCount > 0 ? ` · ${unreadAnnouncementsCount} sin leer` : ''})
          </button>
          <button
            type="button"
            onClick={() => setTab('buzon')}
            className={`min-h-[38px] rounded-xl px-3.5 py-1.5 text-xs font-semibold cursor-pointer ${
              tab === 'buzon'
                ? 'bg-emerald-700 text-white'
                : 'border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-700 dark:text-slate-300'
            }`}
          >
            Buzón Ciudadano ({contactMessages.length}
            {newMessagesCount > 0 ? ` · ${newMessagesCount} nuevos` : ''})
          </button>
        </div>
      </div>

      {/* TAB 1: CONVOCATORIAS Y ENCUESTAS */}
      {tab === 'encuestas' && (
        <div className="cmj-card p-6 space-y-4">
          {!canManageSurveys && (
            <PermissionDeniedBanner
              permission="encuestas.crear"
              compact
              customText="Puedes responder consultas internas y ver resultados permitidos."
            />
          )}

          <DataToolbar
            search={surveySearch}
            onSearchChange={(val) => {
              setSurveySearch(val);
              setSurveyPage(1);
            }}
            searchPlaceholder="Buscar encuesta o convocatoria..."
          >
            <select
              aria-label="Filtrar audiencia"
              value={surveyAudienceFilter}
              onChange={(e) => {
                setSurveyAudienceFilter(e.target.value as 'all' | 'publico' | 'interno');
                setSurveyPage(1);
              }}
              className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs"
            >
              <option value="all">Todas las audiencias</option>
              <option value="publico">Públicas</option>
              <option value="interno">Internas CMJ</option>
            </select>
            <select
              aria-label="Filtrar estado"
              value={surveyStatusFilter}
              onChange={(e) => {
                setSurveyStatusFilter(e.target.value as 'all' | 'abierta' | 'cerrada');
                setSurveyPage(1);
              }}
              className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs"
            >
              <option value="all">Todos los estados</option>
              <option value="abierta">Abiertas</option>
              <option value="cerrada">Cerradas</option>
            </select>
          </DataToolbar>

          {pagedSurveys.length === 0 ? (
            <EmptyState
              icon={CheckSquare}
              title="No hay consultas con ese filtro"
              description="Crea encuestas multipregunta públicas o consultas dirigidas internamente a consejeros, comisiones o Mesa Directiva."
              actionLabel={canManageSurveys ? 'Crear encuesta / convocatoria' : undefined}
              onAction={
                canManageSurveys
                  ? () => {
                      setEditingSurvey(null);
                      setBuilderOpen(true);
                    }
                  : undefined
              }
            />
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {pagedSurveys.map((cs) => {
                const audienceLabel =
                  cs.audienceType === 'comision' && cs.audienceTargetId
                    ? `Comisión · ${commissions.find((c) => c.id === cs.audienceTargetId)?.name || 'Comisión'}`
                    : AUDIENCE_TEXT[cs.audienceType || 'publico'] || 'Pública';
                const qCount = cs.questions?.length || 0;

                return (
                  <article
                    key={cs.id}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 flex flex-col gap-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                      <span className="font-bold uppercase text-emerald-700 dark:text-emerald-400">
                        {cs.kind} · {cs.status} · {audienceLabel}
                      </span>
                      <span className="font-mono-num text-slate-500">Cierra {cs.deadline}</span>
                    </div>

                    <div className="space-y-1">
                      <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                        {cs.anonymous && <Lock className="h-3.5 w-3.5 text-slate-400 shrink-0" />}
                        <span className="truncate">{cs.title}</span>
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2">
                        {cs.description}
                      </p>
                    </div>

                    <div className="mt-auto pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-mono-num text-[11px] text-slate-500">
                        {cs.responseCount} respuestas
                        {qCount > 0 ? ` · ${qCount} preguntas` : ''}
                      </span>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {cs.status === 'abierta' && cs.audienceType && cs.audienceType !== 'publico' && (
                          <button
                            type="button"
                            onClick={() => setRespondingSurveyId(cs.id)}
                            className="min-h-[34px] inline-flex items-center gap-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 px-2.5 py-1 text-[11px] font-semibold text-white cursor-pointer"
                          >
                            <CheckSquare className="h-3.5 w-3.5" /> Responder
                          </button>
                        )}
                        {canViewResponses && (
                          <button
                            type="button"
                            onClick={() => setViewingSurveyId(cs.id)}
                            className="min-h-[34px] inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-[11px] font-semibold cursor-pointer hover:border-emerald-500"
                          >
                            <Eye className="h-3.5 w-3.5" /> Resultados
                          </button>
                        )}
                        {canShareChat && (
                          <button
                            type="button"
                            onClick={() =>
                              setShareTarget({
                                entityType: 'encuesta',
                                entityId: cs.id,
                                title: cs.title,
                                summary: `${cs.kind} (${audienceLabel}) · Cierra ${cs.deadline}`,
                                linkModule: 'encuestas',
                              })
                            }
                            aria-label={`Compartir ${cs.title} en Chat`}
                            className="min-h-[34px] rounded-lg border border-slate-200 dark:border-slate-700 p-1.5 text-slate-600 dark:text-slate-300 hover:border-emerald-500 cursor-pointer"
                          >
                            <MessageSquareShare className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {canManageSurveys && (
                          <>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingSurvey(cs);
                                setBuilderOpen(true);
                              }}
                              aria-label={`Editar ${cs.title}`}
                              className="min-h-[34px] rounded-lg border border-slate-200 dark:border-slate-700 p-1.5 hover:border-blue-500 cursor-pointer"
                            >
                              <Edit3 className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                apiRequest(`/api/calls-surveys/${encodeURIComponent(cs.id)}`, {
                                  method: 'PATCH',
                                  body: {
                                    status: cs.status === 'abierta' ? 'cerrada' : 'abierta',
                                  },
                                }).catch((err) =>
                                  showToast(
                                    err instanceof ApiRequestError
                                      ? err.message
                                      : 'No se pudo actualizar',
                                    'error'
                                  )
                                )
                              }
                              className="min-h-[34px] rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-[11px] font-semibold cursor-pointer"
                            >
                              {cs.status === 'abierta' ? 'Cerrar' : 'Reabrir'}
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteSurveyTarget(cs)}
                              aria-label={`Eliminar ${cs.title}`}
                              className="min-h-[34px] rounded-lg p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          <PaginationBar
            totalItems={filteredSurveys.length}
            page={safeSurveyPage}
            pageSize={pageSize}
            onPageChange={setSurveyPage}
          />
        </div>
      )}

      {/* TAB 2: AVISOS INTERNOS */}
      {tab === 'avisos' && (
        <InternalAnnouncementsTab
          uid={uid}
          commissions={commissions}
          announcements={internalAnnouncements}
          canManage={canManageSurveys || ['Presidente', 'Vicepresidente', 'Secretario'].includes(actorRoleLabel)}
          canShareChat={canShareChat}
          onShareChat={(ann) =>
            setShareTarget({
              entityType: 'aviso',
              entityId: ann.id,
              title: ann.title,
              summary: ann.body.slice(0, 200),
              linkModule: 'encuestas',
            })
          }
        />
      )}

      {/* TAB 3: BUZÓN CIUDADANO */}
      {tab === 'buzon' && (
        <div className="cmj-card p-6 space-y-4">
          {!canViewInbox ? (
            <PermissionDeniedBanner permission="buzon.ver" />
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  <Mail className="h-4 w-4 text-emerald-700" /> Mensajes Ciudadanos ({filteredMessages.length})
                </h3>
                {!canManageInbox && (
                  <PermissionDeniedBanner
                    permission="buzon.responder"
                    compact
                    customText="Solo lectura del buzón"
                  />
                )}
              </div>

              <DataToolbar
                search={msgSearch}
                onSearchChange={(val) => {
                  setMsgSearch(val);
                  setMsgPage(1);
                }}
                searchPlaceholder="Buscar por asunto, remitente o texto..."
              >
                <select
                  aria-label="Filtrar estado del mensaje"
                  value={msgStatusFilter}
                  onChange={(e) => {
                    setMsgStatusFilter(
                      e.target.value as 'all' | 'nuevo' | 'en_proceso' | 'respondido'
                    );
                    setMsgPage(1);
                  }}
                  className="min-h-[38px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs"
                >
                  <option value="all">Todos</option>
                  <option value="nuevo">Nuevos</option>
                  <option value="en_proceso">En proceso</option>
                  <option value="respondido">Respondidos</option>
                </select>
              </DataToolbar>

              {pagedMessages.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center">
                  No hay mensajes ciudadanos con ese filtro.
                </p>
              ) : (
                <div className="space-y-3">
                  {pagedMessages.map((m) => (
                    <div
                      key={m.id}
                      className="rounded-2xl border border-slate-200 dark:border-slate-800 p-4 space-y-2"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-slate-900 dark:text-white">
                            {m.subject}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {m.senderName} ({m.senderEmail}) · {m.category || 'General'}
                          </p>
                        </div>
                        {canManageInbox ? (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <select
                              aria-label={`Estado de ${m.subject}`}
                              value={m.status}
                              onChange={(e) =>
                                apiRequest(`/api/contact-messages/${encodeURIComponent(m.id)}`, {
                                  method: 'PATCH',
                                  body: { status: e.target.value },
                                }).catch((err) =>
                                  showToast(
                                    err instanceof ApiRequestError
                                      ? err.message
                                      : 'No se pudo actualizar el mensaje',
                                    'error'
                                  )
                                )
                              }
                              className="min-h-[34px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1 text-[11px]"
                            >
                              <option value="nuevo">Nuevo</option>
                              <option value="en_proceso">En proceso</option>
                              <option value="respondido">Respondido</option>
                            </select>
                            <button
                              type="button"
                              onClick={() => setDeleteMsgTarget(m)}
                              aria-label={`Eliminar mensaje ${m.subject}`}
                              className="min-h-[34px] rounded-lg p-1.5 text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : (
                          <span className="rounded-lg bg-slate-100 dark:bg-slate-800 px-2 py-1 text-[11px] font-semibold capitalize shrink-0">
                            {m.status.replace('_', ' ')}
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-600 dark:text-slate-300">{m.message}</p>
                    </div>
                  ))}
                </div>
              )}

              <PaginationBar
                totalItems={filteredMessages.length}
                page={safeMsgPage}
                pageSize={pageSize}
                onPageChange={setMsgPage}
              />
            </>
          )}
        </div>
      )}

      <SurveyBuilderModal
        open={builderOpen}
        editingSurvey={editingSurvey}
        commissions={commissions}
        uid={uid}
        actorName={actorName}
        actorRoleLabel={actorRoleLabel}
        onClose={() => setBuilderOpen(false)}
      />

      <SurveyRespondModal
        survey={respondingSurvey}
        onClose={() => setRespondingSurveyId(null)}
      />

      <SurveyResultsModal
        survey={viewingSurvey}
        canRemind={canManageSurveys}
        canExport={canExportSurveys}
        actorName={actorName}
        roleTerms={roleTerms}
        publicCouncilors={publicCouncilors}
        commissions={commissions}
        onClose={() => setViewingSurveyId(null)}
      />

      <ShareToChatModal target={shareTarget} onClose={() => setShareTarget(null)} />

      <ConfirmDialog
        open={Boolean(deleteSurveyTarget)}
        title="Eliminar consulta o convocatoria"
        description={
          deleteSurveyTarget
            ? `¿Seguro deseas eliminar "${deleteSurveyTarget.title}" y todas sus respuestas?`
            : ''
        }
        confirmLabel="Sí, eliminar"
        loading={deleting}
        onConfirm={handleConfirmDeleteSurvey}
        onCancel={() => setDeleteSurveyTarget(null)}
      />

      <ConfirmDialog
        open={Boolean(deleteMsgTarget)}
        title="Eliminar mensaje ciudadano"
        description={
          deleteMsgTarget
            ? `¿Deseas eliminar el mensaje "${deleteMsgTarget.subject}" de ${deleteMsgTarget.senderName}?`
            : ''
        }
        confirmLabel="Sí, eliminar"
        loading={deleting}
        onConfirm={handleConfirmDeleteMsg}
        onCancel={() => setDeleteMsgTarget(null)}
      />
    </div>
  );
}
export default SurveysAndMessagesModule;
