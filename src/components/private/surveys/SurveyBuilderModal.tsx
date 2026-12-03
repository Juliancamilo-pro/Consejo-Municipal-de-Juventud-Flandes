import React, { useEffect, useState } from 'react';
import { ArrowDown, ArrowUp, Plus, Save, Trash2 } from 'lucide-react';
import { ApiRequestError, apiRequest } from '../../../lib/apiClient';
import { useUnsavedChangesGuard } from '../../../lib/unsavedChanges';
import type {
  CallOrSurvey,
  Commission,
  RoleLabel,
  SurveyAudienceType,
  SurveyQuestion,
  SurveyQuestionType,
} from '../../../types/cmj';
import { useToast } from '../../ToastProvider';
import { ResponsiveModal } from '../../ui/DataTableUI';
import { recordAudit } from '../auditHelper';

interface QuestionDraft {
  id: string;
  prompt: string;
  type: SurveyQuestionType;
  required: boolean;
  optionsText: string;
}

const QUESTION_TYPE_LABELS: Record<SurveyQuestionType, string> = {
  single_choice: 'Selección única',
  multiple_choice: 'Selección múltiple',
  rating: 'Calificación (1 a 5)',
  text: 'Respuesta abierta',
};

function makeDraftId() {
  return `q_${Math.random().toString(36).slice(2, 9)}`;
}

function defaultDeadline(): string {
  return new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10);
}

export function SurveyBuilderModal({
  open,
  editingSurvey,
  commissions,
  uid,
  actorName,
  actorRoleLabel,
  onClose,
}: {
  open: boolean;
  editingSurvey: CallOrSurvey | null;
  commissions: Commission[];
  uid: string;
  actorName: string;
  actorRoleLabel: RoleLabel;
  onClose: () => void;
}) {
  const { showToast } = useToast();
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<'encuesta' | 'convocatoria'>('encuesta');
  const [description, setDescription] = useState('');
  const [deadline, setDeadline] = useState(defaultDeadline);
  const [status, setStatus] = useState<'abierta' | 'cerrada'>('abierta');
  const [audienceType, setAudienceType] = useState<SurveyAudienceType>('publico');
  const [audienceTargetId, setAudienceTargetId] = useState('');
  const [anonymous, setAnonymous] = useState(false);
  const [simpleOptionsText, setSimpleOptionsText] = useState('A favor\nEn contra\nPor definir');
  const [questions, setQuestions] = useState<QuestionDraft[]>([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    if (editingSurvey) {
      setTitle(editingSurvey.title);
      setKind(editingSurvey.kind);
      setDescription(editingSurvey.description);
      setDeadline(editingSurvey.deadline || defaultDeadline());
      setStatus(editingSurvey.status);
      setAudienceType(editingSurvey.audienceType || 'publico');
      setAudienceTargetId(editingSurvey.audienceTargetId || '');
      setAnonymous(Boolean(editingSurvey.anonymous));
      setSimpleOptionsText((editingSurvey.options || []).join('\n'));
      setQuestions(
        (editingSurvey.questions || []).map((q) => ({
          id: q.id,
          prompt: q.prompt,
          type: q.type,
          required: q.required,
          optionsText: (q.options || []).join('\n'),
        }))
      );
    } else {
      setTitle('');
      setKind('encuesta');
      setDescription('');
      setDeadline(defaultDeadline());
      setStatus('abierta');
      setAudienceType('publico');
      setAudienceTargetId('');
      setAnonymous(false);
      setSimpleOptionsText('De acuerdo\nParcialmente de acuerdo\nEn desacuerdo');
      setQuestions([]);
    }
  }, [open, editingSurvey]);

  const isDirty = open && (Boolean(title.trim()) || Boolean(description.trim()) || questions.length > 0);
  useUnsavedChangesGuard('survey_builder_modal', isDirty && !saving);

  const addQuestion = () => {
    setQuestions((prev) => [
      ...prev,
      {
        id: makeDraftId(),
        prompt: '',
        type: 'single_choice',
        required: true,
        optionsText: 'Opción 1\nOpción 2',
      },
    ]);
  };

  const updateQuestion = (index: number, patch: Partial<QuestionDraft>) => {
    setQuestions((prev) => prev.map((q, i) => (i === index ? { ...q, ...patch } : q)));
  };

  const removeQuestion = (index: number) => {
    setQuestions((prev) => prev.filter((_, i) => i !== index));
  };

  const moveQuestion = (index: number, dir: -1 | 1) => {
    setQuestions((prev) => {
      const nextIndex = index + dir;
      if (nextIndex < 0 || nextIndex >= prev.length) return prev;
      const copy = [...prev];
      const [item] = copy.splice(index, 1);
      copy.splice(nextIndex, 0, item);
      return copy;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !description.trim()) {
      showToast('Completa el título y la descripción', 'error');
      return;
    }
    if (audienceType === 'comision' && !audienceTargetId) {
      showToast('Selecciona la comisión destinataria', 'error');
      return;
    }

    const parsedQuestions: SurveyQuestion[] = [];
    for (const q of questions) {
      const prompt = q.prompt.trim();
      if (!prompt) continue;
      const needsOpts = q.type === 'single_choice' || q.type === 'multiple_choice';
      const opts = needsOpts
        ? q.optionsText
            .split('\n')
            .map((s) => s.trim())
            .filter(Boolean)
            .slice(0, 12)
        : undefined;
      if (needsOpts && (!opts || opts.length < 2)) {
        showToast(`La pregunta "${prompt}" requiere al menos 2 opciones.`, 'error');
        return;
      }
      parsedQuestions.push({
        id: q.id,
        prompt,
        type: q.type,
        required: q.required,
        options: opts,
      });
    }

    const fallbackOptions = simpleOptionsText
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 12);

    const firstChoice = parsedQuestions.find(
      (q) => q.type === 'single_choice' || q.type === 'multiple_choice'
    );
    const resolvedOptions =
      parsedQuestions.length > 0 ? firstChoice?.options || [] : fallbackOptions;

    setSaving(true);
    try {
      const payload = {
        title: title.trim(),
        kind,
        description: description.trim(),
        deadline: deadline || defaultDeadline(),
        audienceType,
        audienceTargetId: audienceType === 'comision' ? audienceTargetId : '',
        anonymous,
        questions: parsedQuestions,
        options: resolvedOptions,
        ...(editingSurvey ? { status } : {}),
      };

      if (editingSurvey) {
        await apiRequest(`/api/calls-surveys/${encodeURIComponent(editingSurvey.id)}`, {
          method: 'PATCH',
          body: payload,
        });
        await recordAudit({
          uid,
          actorName,
          actorRoleLabel,
          action: `Editó ${kind}`,
          module: 'Convocatorias y Encuestas',
          targetTitle: title.trim(),
        });
        showToast('Publicación actualizada correctamente', 'success');
      } else {
        await apiRequest('/api/calls-surveys', {
          method: 'POST',
          body: payload,
        });
        await recordAudit({
          uid,
          actorName,
          actorRoleLabel,
          action: `Publicó ${kind} (${audienceType})`,
          module: 'Convocatorias y Encuestas',
          targetTitle: title.trim(),
        });
        showToast('Consulta o convocatoria creada', 'success');
      }
      onClose();
    } catch (err) {
      showToast(
        err instanceof ApiRequestError ? err.message : 'No fue posible guardar la consulta',
        'error'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <ResponsiveModal
      open={open}
      onClose={onClose}
      title={editingSurvey ? 'Editar encuesta o convocatoria' : 'Nueva encuesta o convocatoria'}
      subtitle="Configura audiencia, privacidad y cuestionario estructurado"
      maxWidthClass="sm:max-w-2xl"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="sm:col-span-2 space-y-1">
            <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              Título *
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ej: Prioridades agenda juvenil Q3 o Consulta Mesa Directiva"
              className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              Tipo
            </label>
            <select
              value={kind}
              onChange={(e) => setKind(e.target.value as 'encuesta' | 'convocatoria')}
              className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
            >
              <option value="encuesta">Encuesta</option>
              <option value="convocatoria">Convocatoria</option>
            </select>
          </div>
        </div>

        <div className="space-y-1">
          <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
            Descripción y propósito *
          </label>
          <textarea
            rows={2}
            required
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Explica el objetivo, criterios de participación o enlace de referencia..."
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              Audiencia
            </label>
            <select
              value={audienceType}
              onChange={(e) => setAudienceType(e.target.value as SurveyAudienceType)}
              className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
            >
              <option value="publico">Pública (Portal Ciudadano)</option>
              <option value="todos_consejeros">Interna · Todos los consejeros</option>
              <option value="comision">Interna · Comisión específica</option>
              <option value="mesa">Interna · Mesa Directiva</option>
            </select>
          </div>

          {audienceType === 'comision' ? (
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Comisión destinataria
              </label>
              <select
                value={audienceTargetId}
                onChange={(e) => setAudienceTargetId(e.target.value)}
                required
                className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
              >
                <option value="">Selecciona comisión...</option>
                {commissions.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            editingSurvey && (
              <div className="space-y-1">
                <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                  Estado
                </label>
                <select
                  value={status}
                  onChange={(e) => setStatus(e.target.value as 'abierta' | 'cerrada')}
                  className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
                >
                  <option value="abierta">Abierta</option>
                  <option value="cerrada">Cerrada</option>
                </select>
              </div>
            )
          )}

          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
              Fecha límite
            </label>
            <input
              type="date"
              required
              value={deadline}
              onChange={(e) => setDeadline(e.target.value)}
              className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
            />
          </div>
        </div>

        <label className="flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={anonymous}
            onChange={(e) => setAnonymous(e.target.checked)}
            className="accent-emerald-700"
          />
          <span>Recolección anónima (oculta nombre y correo en el tablero de resultados)</span>
        </label>

        {/* Constructor dinámico de preguntas */}
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-3.5 space-y-3 bg-slate-50/70 dark:bg-slate-950/60">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-bold text-slate-900 dark:text-white">
                Cuestionario multipregunta ({questions.length})
              </p>
              <p className="text-[11px] text-slate-500">
                Opcional: si agregas preguntas personalizadas reemplazarán las opciones simples.
              </p>
            </div>
            <button
              type="button"
              onClick={addQuestion}
              className="min-h-[34px] inline-flex items-center gap-1 rounded-lg border border-emerald-300 dark:border-emerald-800 bg-white dark:bg-slate-900 px-3 py-1 text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-50 cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" /> Agregar pregunta
            </button>
          </div>

          {questions.length === 0 ? (
            <div className="space-y-1">
              <label className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                Opciones rápidas de votación/respuesta (una por línea)
              </label>
              <textarea
                rows={3}
                value={simpleOptionsText}
                onChange={(e) => setSimpleOptionsText(e.target.value)}
                placeholder="Opción A&#10;Opción B"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-xs"
              />
            </div>
          ) : (
            <div className="space-y-3 max-h-64 overflow-y-auto pr-1">
              {questions.map((q, idx) => (
                <div
                  key={q.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono-num text-[11px] font-bold text-slate-500">
                      Pregunta {idx + 1}
                    </span>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => moveQuestion(idx, -1)}
                        aria-label="Subir pregunta"
                        className="p-1 rounded border border-slate-200 dark:border-slate-700 text-slate-500 disabled:opacity-40 cursor-pointer"
                      >
                        <ArrowUp className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === questions.length - 1}
                        onClick={() => moveQuestion(idx, 1)}
                        aria-label="Bajar pregunta"
                        className="p-1 rounded border border-slate-200 dark:border-slate-700 text-slate-500 disabled:opacity-40 cursor-pointer"
                      >
                        <ArrowDown className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => removeQuestion(idx)}
                        aria-label="Eliminar pregunta"
                        className="p-1 rounded text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/40 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      type="text"
                      value={q.prompt}
                      onChange={(e) => updateQuestion(idx, { prompt: e.target.value })}
                      placeholder="Texto de la pregunta..."
                      className="sm:col-span-2 min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                    />
                    <select
                      value={q.type}
                      onChange={(e) =>
                        updateQuestion(idx, { type: e.target.value as SurveyQuestionType })
                      }
                      className="min-h-[36px] rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                    >
                      {Object.entries(QUESTION_TYPE_LABELS).map(([k, label]) => (
                        <option key={k} value={k}>
                          {label}
                        </option>
                      ))}
                    </select>
                  </div>

                  {(q.type === 'single_choice' || q.type === 'multiple_choice') && (
                    <textarea
                      rows={2}
                      value={q.optionsText}
                      onChange={(e) => updateQuestion(idx, { optionsText: e.target.value })}
                      placeholder="Opciones separadas por línea..."
                      className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs"
                    />
                  )}

                  <label className="inline-flex items-center gap-1.5 text-[11px] text-slate-600 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={q.required}
                      onChange={(e) => updateQuestion(idx, { required: e.target.checked })}
                      className="accent-emerald-700"
                    />
                    Obligatoria
                  </label>
                </div>
              ))}
            </div>
          )}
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
            disabled={saving}
            className="min-h-[40px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-4 py-2 text-xs font-semibold text-white cursor-pointer disabled:opacity-60"
          >
            <Save className="h-3.5 w-3.5" />
            {saving ? 'Guardando...' : editingSurvey ? 'Guardar cambios' : 'Publicar consulta'}
          </button>
        </div>
      </form>
    </ResponsiveModal>
  );
}
