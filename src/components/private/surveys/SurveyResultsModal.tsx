import React, { useEffect, useMemo, useState } from 'react';
import { BellRing, FileSpreadsheet, Lock, Users } from 'lucide-react';
import { ApiRequestError, apiRequest } from '../../../lib/apiClient';
import { exportStyledWorkbook } from '../../../lib/excelExport';
import { buildCleanExportFileName } from '../../../lib/exportSignatures';
import { formatBogotaDateTime } from '../../../lib/formatters';
import type {
  CallOrSurvey,
  Commission,
  PublicCouncilor,
  RoleTerm,
  SurveyResponse,
} from '../../../types/cmj';
import { useToast } from '../../ToastProvider';
import { ResponsiveModal } from '../../ui/DataTableUI';

interface PendingCouncilorItem {
  uid: string;
  fullName: string;
  roleLabel: string;
}

interface SurveyResponsesPayload {
  survey: CallOrSurvey;
  responses: SurveyResponse[];
  pendingCouncilors: PendingCouncilorItem[];
  answeredCount: number;
}

const AUDIENCE_LABELS: Record<string, string> = {
  publico: 'Portal Ciudadano (Pública)',
  todos_consejeros: 'Todos los consejeros',
  comision: 'Comisión específica',
  mesa: 'Mesa Directiva',
};

export function SurveyResultsModal({
  survey,
  canRemind,
  canExport,
  actorName,
  roleTerms,
  publicCouncilors,
  commissions,
  onClose,
}: {
  survey: CallOrSurvey | null;
  canRemind: boolean;
  canExport: boolean;
  actorName: string;
  roleTerms: RoleTerm[];
  publicCouncilors: PublicCouncilor[];
  commissions: Commission[];
  onClose: () => void;
}) {
  const { showToast } = useToast();
  const [loading, setLoading] = useState(false);
  const [responses, setResponses] = useState<SurveyResponse[]>([]);
  const [pendingCouncilors, setPendingCouncilors] = useState<PendingCouncilorItem[]>([]);
  const [lastRemindedAt, setLastRemindedAt] = useState('');
  const [reminding, setReminding] = useState(false);
  const [exporting, setExporting] = useState(false);

  useEffect(() => {
    if (!survey) {
      setResponses([]);
      setPendingCouncilors([]);
      setLastRemindedAt('');
      return;
    }
    let cancelled = false;
    setLoading(true);
    setLastRemindedAt(survey.lastRemindedAt || '');
    apiRequest<SurveyResponsesPayload>(
      `/api/surveys/${encodeURIComponent(survey.id)}/responses`,
      { skipRefresh: true }
    )
      .then((res) => {
        if (cancelled) return;
        setResponses(res.responses || []);
        setPendingCouncilors(res.pendingCouncilors || []);
        if (res.survey?.lastRemindedAt) setLastRemindedAt(res.survey.lastRemindedAt);
      })
      .catch((err) => {
        if (!cancelled) {
          setResponses([]);
          setPendingCouncilors([]);
          showToast(
            err instanceof ApiRequestError
              ? err.message
              : 'No se pudieron cargar las respuestas',
            'error'
          );
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [survey, showToast]);

  const enrichedPending = useMemo(() => {
    const map = new Map(publicCouncilors.map((c) => [c.uid, c.commissionName]));
    return pendingCouncilors.map((p) => ({
      ...p,
      commissionName: map.get(p.uid) || '',
    }));
  }, [pendingCouncilors, publicCouncilors]);

  const handleRemind = async () => {
    if (!survey) return;
    setReminding(true);
    try {
      const res = await apiRequest<{ ok: boolean; remindedCount: number; lastRemindedAt: string }>(
        `/api/surveys/${encodeURIComponent(survey.id)}/remind`,
        { method: 'POST' }
      );
      if (res.lastRemindedAt) setLastRemindedAt(res.lastRemindedAt);
      showToast(
        res.remindedCount > 0
          ? `Recordatorio enviado a ${res.remindedCount} consejero(s)`
          : 'No hay consejeros pendientes por notificar',
        'success'
      );
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'No fue posible enviar el recordatorio',
        'error'
      );
    } finally {
      setReminding(false);
    }
  };

  const handleExport = async () => {
    if (!survey) return;
    setExporting(true);
    try {
      const questions = survey.questions || [];
      await exportStyledWorkbook({
        fileName: buildCleanExportFileName('Encuesta-Respuestas', 'xlsx', survey.title.slice(0, 22)),
        reportTitle: `Resultados — ${survey.title}`,
        moduleName: 'Convocatorias y Encuestas',
        generatedBy: actorName,
        signatures: {
          scope: 'cmj',
          roleTerms,
          publicCouncilors,
          commissions,
        },
        sheets: [
          {
            name: 'Respuestas',
            title: survey.title,
            kpis: [
              { label: 'Total respuestas', value: responses.length },
              { label: 'Pendientes internos', value: enrichedPending.length },
            ],
            columns: [
              { key: 'participante', header: 'Participante', type: 'text', minWidth: 22, maxWidth: 32 },
              { key: 'correo', header: 'Correo', type: 'text', minWidth: 22, maxWidth: 32 },
              { key: 'opcion', header: 'Respuesta Principal', type: 'text', minWidth: 22, maxWidth: 38, wrap: true },
              ...questions.map((q, idx) => ({
                key: `q_${idx}`,
                header: `P${idx + 1}: ${q.prompt.slice(0, 26)}`,
                type: 'text' as const,
                minWidth: 18,
                maxWidth: 36,
                wrap: true,
              })),
              { key: 'comentario', header: 'Comentario', type: 'text', minWidth: 28, maxWidth: 46, wrap: true },
              { key: 'fecha', header: 'Fecha', type: 'date', minWidth: 14, maxWidth: 18 },
            ],
            rows: responses.map((r) => {
              const row: Record<string, string | number | boolean> = {
                participante: r.respondentName,
                correo: r.respondentEmail || '—',
                opcion: r.selectedOption,
                comentario: r.comment || '—',
                fecha: typeof r.createdAt === 'string' ? r.createdAt : '',
              };
              questions.forEach((q, idx) => {
                const v = r.answers?.[q.id];
                row[`q_${idx}`] = Array.isArray(v)
                  ? v.join(', ')
                  : v !== undefined && v !== null
                    ? String(v)
                    : '—';
              });
              return row;
            }),
          },
        ],
      });
      showToast('Respuestas exportadas a Excel', 'success');
    } catch {
      showToast('No se pudo exportar el archivo Excel', 'error');
    } finally {
      setExporting(false);
    }
  };

  if (!survey) return null;
  const questions = survey.questions || [];
  const audienceLabel =
    survey.audienceType === 'comision' && survey.audienceTargetId
      ? `Comisión · ${commissions.find((c) => c.id === survey.audienceTargetId)?.name || survey.audienceTargetId}`
      : AUDIENCE_LABELS[survey.audienceType || 'publico'] || 'Portal Ciudadano';

  return (
    <ResponsiveModal
      open={Boolean(survey)}
      onClose={onClose}
      title={survey.title}
      subtitle={`${audienceLabel}${survey.anonymous ? ' · Anónima' : ''} · ${responses.length} respuesta(s)`}
      maxWidthClass="sm:max-w-3xl"
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800 text-xs">
          <div className="flex flex-wrap items-center gap-3 text-slate-500 dark:text-slate-400">
            <span className="font-semibold text-slate-700 dark:text-slate-200">
              Cierre: {survey.deadline}
            </span>
            {survey.anonymous && (
              <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-400 font-semibold">
                <Lock className="h-3.5 w-3.5" /> Identidad protegida
              </span>
            )}
            {lastRemindedAt && (
              <span>Último recordatorio: {formatBogotaDateTime(lastRemindedAt)}</span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canRemind &&
              survey.status === 'abierta' &&
              survey.audienceType &&
              survey.audienceType !== 'publico' && (
                <button
                  type="button"
                  disabled={reminding}
                  onClick={handleRemind}
                  className="min-h-[34px] inline-flex items-center gap-1.5 rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 px-3 py-1 text-xs font-semibold text-amber-800 dark:text-amber-300 cursor-pointer disabled:opacity-50"
                >
                  <BellRing className="h-3.5 w-3.5" />
                  {reminding ? 'Enviando...' : 'Enviar recordatorio'}
                </button>
              )}
            {responses.length > 0 && canExport && (
              <button
                type="button"
                disabled={exporting}
                onClick={handleExport}
                className="min-h-[34px] inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 dark:border-emerald-800 bg-emerald-50/70 dark:bg-emerald-950/30 px-3 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300 cursor-pointer disabled:opacity-50"
              >
                <FileSpreadsheet className="h-3.5 w-3.5" />
                {exporting ? 'Generando...' : 'Exportar (.xlsx)'}
              </button>
            )}
          </div>
        </div>

        {loading ? (
          <p className="text-xs text-slate-500 py-6 text-center">Cargando analítica y respuestas...</p>
        ) : (
          <div className="space-y-4">
            {/* Desglose por preguntas estructuradas o por opciones legacy */}
            {questions.length > 0 && responses.length > 0 && (
              <div className="space-y-3">
                {questions.map((q, idx) => {
                  const ansValues = responses.map((r) => r.answers?.[q.id]);
                  return (
                    <div
                      key={q.id}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/60 p-3.5 space-y-2"
                    >
                      <p className="text-xs font-bold text-slate-900 dark:text-white">
                        {idx + 1}. {q.prompt}
                      </p>

                      {(q.type === 'single_choice' || q.type === 'multiple_choice') && (
                        <div className="space-y-1.5">
                          {(q.options || []).map((opt) => {
                            const count = ansValues.filter((val) =>
                              Array.isArray(val) ? val.includes(opt) : val === opt
                            ).length;
                            const pct = responses.length
                              ? Math.round((count / responses.length) * 100)
                              : 0;
                            return (
                              <div key={opt} className="space-y-1 text-xs">
                                <div className="flex justify-between gap-2">
                                  <span className="text-slate-700 dark:text-slate-200">{opt}</span>
                                  <span className="font-mono-num font-bold text-emerald-700 dark:text-emerald-400">
                                    {count} ({pct}%)
                                  </span>
                                </div>
                                <div className="h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                                  <div
                                    className="h-full bg-emerald-600 rounded-full"
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}

                      {q.type === 'rating' && (() => {
                        const nums = ansValues
                          .map((v) => Number(v))
                          .filter((n) => Number.isFinite(n) && n >= 1 && n <= 5);
                        const avg = nums.length
                          ? (nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(1)
                          : '—';
                        return (
                          <div className="flex items-center gap-3 text-xs">
                            <span className="font-mono-num font-bold text-amber-600 dark:text-amber-400">
                              Promedio: {avg} / 5.0
                            </span>
                            <span className="text-slate-500 font-mono-num">
                              ({nums.length} calificaciones)
                            </span>
                          </div>
                        );
                      })()}

                      {q.type === 'text' && (
                        <div className="space-y-1 max-h-28 overflow-y-auto">
                          {ansValues
                            .map((v) => (typeof v === 'string' ? v.trim() : ''))
                            .filter(Boolean)
                            .map((txt, tIdx) => (
                              <p
                                key={tIdx}
                                className="text-xs text-slate-600 dark:text-slate-300 border-l-2 border-emerald-500 pl-2"
                              >
                                {txt}
                              </p>
                            ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {questions.length === 0 && (survey.options || []).length > 0 && responses.length > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {(survey.options || []).map((opt) => {
                  const count = responses.filter((r) => r.selectedOption === opt).length;
                  const pct = responses.length ? Math.round((count / responses.length) * 100) : 0;
                  return (
                    <div
                      key={opt}
                      className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3 py-2 flex items-center justify-between text-xs"
                    >
                      <span className="font-semibold truncate">{opt}</span>
                      <span className="font-mono-num font-bold text-emerald-700 dark:text-emerald-400 shrink-0 ml-2">
                        {count} ({pct}%)
                      </span>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Pendientes internos */}
            {survey.audienceType && survey.audienceType !== 'publico' && (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-2">
                <p className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Users className="h-3.5 w-3.5 text-amber-600" />
                  Pendientes por responder ({enrichedPending.length})
                </p>
                {enrichedPending.length === 0 ? (
                  <p className="text-xs text-emerald-700 dark:text-emerald-400">
                    Todos los consejeros convocados ya registraron su respuesta.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-36 overflow-y-auto text-xs">
                    {enrichedPending.map((p) => (
                      <div
                        key={p.uid}
                        className="rounded-lg border border-slate-200/80 dark:border-slate-800 px-2.5 py-1.5 flex items-center justify-between gap-2"
                      >
                        <span className="font-semibold truncate">{p.fullName}</span>
                        <span className="text-[11px] text-slate-500 shrink-0">
                          {p.roleLabel}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Detalle individual */}
            {responses.length === 0 ? (
              <p className="text-xs text-slate-500 py-4 text-center">
                Aún no se han recibido respuestas en esta consulta.
              </p>
            ) : (
              <div className="divide-y divide-slate-200 dark:divide-slate-800 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 px-4 max-h-64 overflow-y-auto">
                {responses.map((r) => (
                  <div key={r.id} className="py-2.5 text-xs space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-slate-900 dark:text-white">
                        {r.respondentName}
                        {r.respondentEmail && (
                          <span className="font-normal text-slate-500 ml-1">({r.respondentEmail})</span>
                        )}
                      </span>
                      <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                        {r.selectedOption}
                      </span>
                    </div>
                    {r.comment && (
                      <p className="text-slate-600 dark:text-slate-300">{r.comment}</p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </ResponsiveModal>
  );
}
