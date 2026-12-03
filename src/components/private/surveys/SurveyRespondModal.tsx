import React, { useEffect, useState } from 'react';
import { Send, Star } from 'lucide-react';
import { ApiRequestError, apiRequest } from '../../../lib/apiClient';
import type { CallOrSurvey } from '../../../types/cmj';
import { useToast } from '../../ToastProvider';
import { ResponsiveModal } from '../../ui/DataTableUI';

export function SurveyRespondModal({
  survey,
  onClose,
}: {
  survey: CallOrSurvey | null;
  onClose: () => void;
}) {
  const { showToast } = useToast();
  const [selectedOption, setSelectedOption] = useState('');
  const [answers, setAnswers] = useState<Record<string, string | string[] | number>>({});
  const [comment, setComment] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!survey) return;
    setSelectedOption((survey.options || [])[0] || '');
    setAnswers({});
    setComment('');
  }, [survey]);

  if (!survey) return null;
  const questions = survey.questions || [];
  const hasQuestions = questions.length > 0;
  const legacyOptions = survey.options || [];

  const toggleMulti = (qId: string, opt: string) => {
    setAnswers((prev) => {
      const current = Array.isArray(prev[qId]) ? (prev[qId] as string[]) : [];
      const next = current.includes(opt)
        ? current.filter((item) => item !== opt)
        : [...current, opt];
      return { ...prev, [qId]: next };
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (hasQuestions) {
      for (const q of questions) {
        if (!q.required) continue;
        const val = answers[q.id];
        if (q.type === 'multiple_choice' && (!Array.isArray(val) || val.length === 0)) {
          showToast(`Responde la pregunta obligatoria: "${q.prompt}"`, 'error');
          return;
        }
        if (q.type === 'rating' && (!Number.isFinite(Number(val)) || Number(val) < 1)) {
          showToast(`Asigna una calificación en "${q.prompt}"`, 'error');
          return;
        }
        if ((q.type === 'single_choice' || q.type === 'text') && !String(val || '').trim()) {
          showToast(`Responde la pregunta obligatoria: "${q.prompt}"`, 'error');
          return;
        }
      }
    } else if (legacyOptions.length > 0 && !selectedOption) {
      showToast('Selecciona una opción para enviar tu respuesta', 'error');
      return;
    }

    setSubmitting(true);
    try {
      await apiRequest(`/api/surveys/${encodeURIComponent(survey.id)}/respond-internal`, {
        method: 'POST',
        body: hasQuestions
          ? {
              answers,
              comment: comment.trim(),
            }
          : {
              selectedOption: selectedOption || 'Participación confirmada',
              comment: comment.trim(),
            },
      });
      showToast('Tu respuesta quedó registrada en el CMJ', 'success');
      onClose();
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'No fue posible registrar tu respuesta',
        'error'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <ResponsiveModal
      open={Boolean(survey)}
      onClose={onClose}
      title={survey.title}
      subtitle={`${survey.kind === 'encuesta' ? 'Encuesta' : 'Convocatoria'}${survey.anonymous ? ' · Anónima' : ''} · Cierra ${survey.deadline}`}
      maxWidthClass="sm:max-w-xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          {survey.description}
        </p>

        {hasQuestions ? (
          <div className="space-y-4">
            {questions.map((q, idx) => (
              <div
                key={q.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3.5 space-y-2.5"
              >
                <p className="text-xs font-bold text-slate-900 dark:text-white">
                  {idx + 1}. {q.prompt}
                  {q.required && <span className="text-rose-500 ml-1">*</span>}
                </p>

                {q.type === 'single_choice' && (
                  <div className="space-y-1.5">
                    {(q.options || []).map((opt) => (
                      <label
                        key={opt}
                        className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer"
                      >
                        <input
                          type="radio"
                          name={`q_${q.id}`}
                          checked={answers[q.id] === opt}
                          onChange={() => setAnswers((prev) => ({ ...prev, [q.id]: opt }))}
                          className="accent-emerald-700"
                        />
                        <span>{opt}</span>
                      </label>
                    ))}
                  </div>
                )}

                {q.type === 'multiple_choice' && (
                  <div className="space-y-1.5">
                    {(q.options || []).map((opt) => {
                      const selected = Array.isArray(answers[q.id])
                        ? (answers[q.id] as string[]).includes(opt)
                        : false;
                      return (
                        <label
                          key={opt}
                          className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={selected}
                            onChange={() => toggleMulti(q.id, opt)}
                            className="accent-emerald-700"
                          />
                          <span>{opt}</span>
                        </label>
                      );
                    })}
                  </div>
                )}

                {q.type === 'rating' && (
                  <div className="flex items-center gap-1.5">
                    {[1, 2, 3, 4, 5].map((n) => {
                      const active = Number(answers[q.id] || 0) >= n;
                      return (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setAnswers((prev) => ({ ...prev, [q.id]: n }))}
                          className={`min-h-[36px] min-w-[36px] inline-flex items-center justify-center gap-1 rounded-lg border text-xs font-mono-num font-bold cursor-pointer ${
                            active
                              ? 'border-amber-400 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
                              : 'border-slate-200 dark:border-slate-700 text-slate-500'
                          }`}
                        >
                          <Star className={`h-3.5 w-3.5 ${active ? 'fill-current' : ''}`} />
                          {n}
                        </button>
                      );
                    })}
                  </div>
                )}

                {q.type === 'text' && (
                  <textarea
                    rows={2}
                    value={typeof answers[q.id] === 'string' ? (answers[q.id] as string) : ''}
                    onChange={(e) => setAnswers((prev) => ({ ...prev, [q.id]: e.target.value }))}
                    placeholder="Escribe tu respuesta..."
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
                  />
                )}
              </div>
            ))}
          </div>
        ) : legacyOptions.length > 0 ? (
          <div className="space-y-1.5 rounded-xl border border-slate-200 dark:border-slate-800 p-3.5">
            {legacyOptions.map((opt) => (
              <label
                key={opt}
                className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer py-1"
              >
                <input
                  type="radio"
                  name="legacy-survey-opt"
                  checked={selectedOption === opt}
                  onChange={() => setSelectedOption(opt)}
                  className="accent-emerald-700"
                />
                <span>{opt}</span>
              </label>
            ))}
          </div>
        ) : null}

        <div className="space-y-1">
          <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            Observación adicional (opcional)
          </label>
          <textarea
            rows={2}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Aportes o comentarios complementarios..."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
          />
        </div>

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-semibold cursor-pointer"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-4 py-2 text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
          >
            <Send className="h-3.5 w-3.5" />
            {submitting ? 'Enviando...' : 'Enviar respuesta'}
          </button>
        </div>
      </form>
    </ResponsiveModal>
  );
}
