import React, { useMemo, useState } from 'react';
import { Lightbulb, Plus, ThumbsUp, X } from 'lucide-react';
import { ApiRequestError } from '../../../lib/apiClient';
import { enqueueOfflineCivicAction } from '../../../lib/offlineLiteStore';
import { publicActorRequest } from '../../../lib/publicActorApi';
import type { Commission, IdeaStatus, PublicIdeaItem } from '../../../types/cmj';
import { useToast } from '../../ToastProvider';

const IDEA_STATUS_LABELS: Record<IdeaStatus, string> = {
  nueva: 'Nueva propuesta',
  en_revision: 'En revisión CMJ',
  aprobada: 'Aprobada en agenda',
  en_ejecucion: 'En ejecución',
  completada: 'Ejecutada',
  descartada: 'Archivada',
};

const IDEA_STATUS_CLASS: Record<IdeaStatus, string> = {
  nueva: 'border-slate-300 bg-slate-100 text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200',
  en_revision: 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300',
  aprobada: 'border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-300',
  en_ejecucion: 'border-indigo-300 bg-indigo-50 text-indigo-800 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-300',
  completada: 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300',
  descartada: 'border-slate-300 bg-slate-100 text-slate-500',
};

export function PublicIdeasBankSection({
  ideas,
  commissions,
  onCreated,
}: {
  ideas: PublicIdeaItem[];
  commissions: Commission[];
  onCreated?: () => void;
}) {
  const { showToast } = useToast();
  const [statusFilter, setStatusFilter] = useState<'todas' | IdeaStatus>('todas');
  const [modalOpen, setModalOpen] = useState(false);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('Educación y TIC');
  const [commissionId, setCommissionId] = useState(commissions[0]?.id || '');
  const [authorName, setAuthorName] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [localIdeas, setLocalIdeas] = useState<PublicIdeaItem[]>([]);
  const [supportedIds, setSupportedIds] = useState<Record<string, boolean>>({});
  const [supportDelta, setSupportDelta] = useState<Record<string, number>>({});

  const mergedIdeas = useMemo(() => {
    const map = new Map<string, PublicIdeaItem>();
    for (const item of localIdeas) map.set(item.id, item);
    for (const item of ideas) if (!map.has(item.id)) map.set(item.id, item);
    return Array.from(map.values()).filter(
      (i) => statusFilter === 'todas' || i.status === statusFilter
    );
  }, [ideas, localIdeas, statusFilter]);

  const handleSupportIdea = async (idea: PublicIdeaItem) => {
    if (supportedIds[idea.id]) return;
    setSupportedIds((prev) => ({ ...prev, [idea.id]: true }));
    setSupportDelta((prev) => ({ ...prev, [idea.id]: (prev[idea.id] || 0) + 1 }));
    try {
      await publicActorRequest(`/api/public/ideas/${encodeURIComponent(idea.id)}/support`, {
        method: 'POST',
      });
      showToast('Respaldo ciudadano sumado a esta iniciativa.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo apoyar la idea.', 'error');
    }
  };

  const handleCreateIdea = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      title: title.trim(),
      description: description.trim(),
      category,
      commissionId: commissionId || undefined,
      authorName: authorName.trim() || 'Joven ciudadano',
    };
    if (payload.title.length < 4 || payload.description.length < 12) {
      showToast('Escribe un título claro y una descripción mínima de 12 caracteres.', 'error');
      return;
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      enqueueOfflineCivicAction({
        kind: 'idea',
        endpoint: '/api/public/ideas',
        payload,
        label: `Idea juvenil: ${payload.title}`,
      });
      setModalOpen(false);
      setTitle('');
      setDescription('');
      showToast('Sin conexión: tu propuesta quedó en cola para enviarse automáticamente.', 'info');
      return;
    }

    setSubmitting(true);
    try {
      const res = await publicActorRequest<{ idea?: PublicIdeaItem }>('/api/public/ideas', {
        method: 'POST',
        body: payload,
      });
      if (res.idea) {
        setLocalIdeas((prev) => [res.idea!, ...prev]);
      }
      setModalOpen(false);
      setTitle('');
      setDescription('');
      showToast('¡Tu propuesta entró al Banco de Ideas Juveniles del CMJ!', 'success');
      onCreated?.();
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 0) {
        enqueueOfflineCivicAction({
          kind: 'idea',
          endpoint: '/api/public/ideas',
          payload,
          label: `Idea juvenil: ${payload.title}`,
        });
        setModalOpen(false);
        showToast('Guardada en cola offline hasta recuperar conexión.', 'info');
      } else {
        showToast(err instanceof Error ? err.message : 'No se pudo enviar la propuesta.', 'error');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 p-5 sm:p-7 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-amber-600 dark:text-amber-400">
            <Lightbulb className="h-4 w-4" />
            <span>Banco de Ideas Juveniles · Del Barrio a la Plenaria</span>
          </p>
          <h3 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
            Propón proyectos y vota las mejores ideas para Flandes
          </h3>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Las propuestas con mayor respaldo ciudadano pasan a revisión de comisiones y pueden convertirse en metas del CMJ.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-amber-600 hover:bg-amber-700 px-4 text-xs font-bold text-white cursor-pointer shrink-0"
        >
          <Plus className="h-4 w-4" />
          Proponer una idea
        </button>
      </div>

      <div className="flex flex-wrap gap-2.5">
        {(
          [
            ['todas', 'Todas'],
            ['nueva', 'Nuevas'],
            ['en_revision', 'En revisión'],
            ['aprobada', 'Aprobadas'],
            ['en_ejecucion', 'En ejecución'],
            ['completada', 'Ejecutadas'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setStatusFilter(id)}
            className={`min-h-[36px] rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              statusFilter === id
                ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                : 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {mergedIdeas.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center text-sm text-slate-500 dark:text-slate-400">
          No hay ideas registradas en este estado. ¡Sé la primera persona en proponer una!
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {mergedIdeas.map((idea) => {
            const totalVotes = (idea.upvotesCount || 0) + (supportDelta[idea.id] || 0);
            const voted = Boolean(supportedIds[idea.id]);
            return (
              <article
                key={idea.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[11px]">
                    <span className="font-semibold text-slate-500 dark:text-slate-400 truncate">
                      {idea.category}
                    </span>
                    <span
                      className={`rounded-lg border px-2 py-0.5 font-bold shrink-0 ${
                        IDEA_STATUS_CLASS[idea.status]
                      }`}
                    >
                      {IDEA_STATUS_LABELS[idea.status]}
                    </span>
                  </div>
                  <h4 className="font-display text-base font-bold text-slate-900 dark:text-white">
                    {idea.title}
                  </h4>
                  <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-3">
                    {idea.description}
                  </p>
                </div>

                <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/80 dark:border-slate-800 text-xs">
                  <span className="text-slate-500 dark:text-slate-400 truncate">
                    Por {idea.authorName}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleSupportIdea(idea)}
                    disabled={voted}
                    className={`min-h-[36px] inline-flex items-center gap-1.5 rounded-xl border px-3 py-1 font-bold transition-colors cursor-pointer shrink-0 ${
                      voted
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                        : 'border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200'
                    }`}
                  >
                    <ThumbsUp className="h-3.5 w-3.5" />
                    <span>{voted ? 'Apoyada' : '+1 Apoyo'}</span>
                    <span className="font-mono-num">({totalVotes})</span>
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Proponer una idea al Banco de Ideas Juveniles"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-lg rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-extrabold text-slate-900 dark:text-white">
                Proponer idea juvenil para Flandes
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Cerrar"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateIdea} className="space-y-3.5">
              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Título de la propuesta
                </label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ej. Festival juvenil del río Magdalena y emprendimiento"
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Temática
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                  >
                    <option value="Educación y TIC">Educación y TIC</option>
                    <option value="Empleo y Emprendimiento">Empleo y Emprendimiento</option>
                    <option value="Deporte y Recreación">Deporte y Recreación</option>
                    <option value="Cultura y Turismo">Cultura y Turismo</option>
                    <option value="Salud Mental y Bienestar">Salud Mental y Bienestar</option>
                    <option value="Medio Ambiente">Medio Ambiente</option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Comisión sugerida
                  </label>
                  <select
                    value={commissionId}
                    onChange={(e) => setCommissionId(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                  >
                    <option value="">Cualquier comisión</option>
                    {commissions.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  ¿En qué consiste y a quién beneficia?
                </label>
                <textarea
                  rows={3}
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Explica dónde se haría, qué jóvenes participan y qué resultado busca..."
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Tu nombre (opcional)
                </label>
                <input
                  type="text"
                  value={authorName}
                  onChange={(e) => setAuthorName(e.target.value)}
                  placeholder="Ej. Andrés Morales · Colegio Flandes"
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                />
              </div>

              <div className="flex flex-wrap justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 text-xs font-semibold cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[44px] rounded-xl bg-amber-600 hover:bg-amber-700 px-5 text-xs font-bold text-white cursor-pointer"
                >
                  {submitting ? 'Enviando...' : 'Publicar idea'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
