import React, { useMemo, useState } from 'react';
import { CheckCircle2, MapPin, Plus, Users, X } from 'lucide-react';
import { ApiRequestError } from '../../../lib/apiClient';
import { enqueueOfflineCivicAction } from '../../../lib/offlineLiteStore';
import { publicActorRequest } from '../../../lib/publicActorApi';
import { FLANDES_SECTORS } from '../../../lib/youthKnowledgeBase';
import type { YouthCollective, YouthCollectiveCategory } from '../../../types/cmj';
import { useToast } from '../../ToastProvider';

const COLLECTIVE_CATEGORY_LABELS: Record<YouthCollectiveCategory, string> = {
  deportivo: 'Club deportivo',
  cultural: 'Arte y cultura',
  ambiental: 'Ambientalista',
  estudiantil: 'Estudiantil / Personería',
  emprendimiento: 'Emprendimiento',
};

export function YouthCollectivesSection({
  collectives,
  onCreated,
}: {
  collectives: YouthCollective[];
  onCreated?: () => void;
}) {
  const { showToast } = useToast();
  const [catFilter, setCatFilter] = useState<'todos' | YouthCollectiveCategory>('todos');
  const [modalOpen, setModalOpen] = useState(false);

  const [name, setName] = useState('');
  const [category, setCategory] = useState<YouthCollectiveCategory>('cultural');
  const [neighborhood, setNeighborhood] = useState('');
  const [description, setDescription] = useState('');
  const [memberCount, setMemberCount] = useState(8);
  const [contactChannel, setContactChannel] = useState('');
  const [leaderName, setLeaderName] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const filtered = useMemo(() => {
    return collectives.filter((c) => catFilter === 'todos' || c.category === catFilter);
  }, [collectives, catFilter]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      name: name.trim(),
      category,
      neighborhood: neighborhood.trim(),
      description: description.trim(),
      memberCount,
      contactChannel: contactChannel.trim(),
      leaderName: leaderName.trim(),
    };
    if (payload.name.length < 3 || payload.description.length < 10 || !payload.leaderName) {
      showToast('Completa nombre, líder, barrio y descripción de tu colectivo.', 'error');
      return;
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      enqueueOfflineCivicAction({
        kind: 'collective',
        endpoint: '/api/public/collectives',
        payload,
        label: `Inscripción colectivo: ${payload.name}`,
      });
      setModalOpen(false);
      showToast(
        'Sin conexión: la inscripción de tu colectivo quedó en cola para enviarse automáticamente.',
        'info'
      );
      return;
    }

    setSubmitting(true);
    try {
      await publicActorRequest('/api/public/collectives', {
        method: 'POST',
        body: payload,
      });
      setModalOpen(false);
      setName('');
      setNeighborhood('');
      setDescription('');
      setContactChannel('');
      setLeaderName('');
      showToast(
        'Colectivo enviado al CMJ. Aparecerá en el directorio tras revisión institucional.',
        'success'
      );
      onCreated?.();
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 0) {
        enqueueOfflineCivicAction({
          kind: 'collective',
          endpoint: '/api/public/collectives',
          payload,
          label: `Inscripción colectivo: ${payload.name}`,
        });
        setModalOpen(false);
        showToast('Guardado en cola offline para envío al recuperar red.', 'info');
      } else {
        showToast(err instanceof Error ? err.message : 'No se pudo inscribir el colectivo.', 'error');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 p-5 sm:p-7 space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
            <Users className="h-4 w-4" />
            <span>Tejido Social Juvenil de Flandes</span>
          </p>
          <h3 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
            Directorio de Colectivos y Organizaciones Juveniles
          </h3>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Clubes deportivos, grupos culturales, ambientales y estudiantiles que construyen comunidad en Flandes.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-emerald-700 text-emerald-800 dark:border-emerald-500 dark:text-emerald-300 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 px-4 text-xs font-bold cursor-pointer shrink-0"
        >
          <Plus className="h-4 w-4" />
          Inscribir mi colectivo
        </button>
      </div>

      <div className="flex flex-wrap gap-2.5">
        {(
          [
            ['todos', 'Todos'],
            ['deportivo', 'Deportivos'],
            ['cultural', 'Culturales'],
            ['ambiental', 'Ambientales'],
            ['estudiantil', 'Estudiantiles'],
            ['emprendimiento', 'Emprendimiento'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setCatFilter(id)}
            className={`min-h-[36px] rounded-xl px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
              catFilter === id
                ? 'bg-emerald-700 text-white'
                : 'border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-6 text-center text-sm text-slate-500 dark:text-slate-400">
          No hay colectivos verificados en esta categoría todavía. ¡Inscribe el tuyo!
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((col) => (
            <article
              key={col.id}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 p-4 flex flex-col justify-between gap-3"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
                  <span className="text-emerald-700 dark:text-emerald-400">
                    {COLLECTIVE_CATEGORY_LABELS[col.category]}
                  </span>
                  <span className="inline-flex items-center gap-1 text-slate-600 dark:text-slate-300">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    Verificado CMJ
                  </span>
                </div>
                <h4 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
                  {col.name}
                </h4>
                <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                  {col.description}
                </p>
              </div>

              <div className="pt-2 border-t border-slate-200/80 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400 space-y-1">
                <p className="inline-flex items-center gap-1.5 text-slate-700 dark:text-slate-200 font-medium">
                  <MapPin className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                  {col.neighborhood} · {col.memberCount} integrantes
                </p>
                {col.contactChannel && (
                  <p className="truncate font-semibold text-emerald-700 dark:text-emerald-400">
                    Canal: {col.contactChannel}
                  </p>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Inscribir colectivo u organización juvenil"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-lg rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-lg font-extrabold text-slate-900 dark:text-white">
                Inscribir colectivo juvenil en Flandes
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

            <form onSubmit={handleSubmit} className="space-y-3.5">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Nombre del colectivo o club
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ej. Colectivo EcoMagdalena"
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Línea de acción
                  </label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as YouthCollectiveCategory)}
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                  >
                    {Object.entries(COLLECTIVE_CATEGORY_LABELS).map(([k, v]) => (
                      <option key={k} value={k}>
                        {v}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2 space-y-1">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Barrio o vereda base
                  </label>
                  <input
                    type="text"
                    required
                    list="flandes-collectives-sectors"
                    value={neighborhood}
                    onChange={(e) => setNeighborhood(e.target.value)}
                    placeholder="Ej. Barrio Centro / Vereda Topacio"
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                  />
                  <datalist id="flandes-collectives-sectors">
                    {FLANDES_SECTORS.map((s) => (
                      <option key={s.id} value={s.name} />
                    ))}
                  </datalist>
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Integrantes
                  </label>
                  <input
                    type="number"
                    min={2}
                    max={500}
                    value={memberCount}
                    onChange={(e) => setMemberCount(Math.max(2, Number(e.target.value) || 2))}
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Líder o representante
                  </label>
                  <input
                    type="text"
                    required
                    value={leaderName}
                    onChange={(e) => setLeaderName(e.target.value)}
                    placeholder="Nombre del enlace juvenil"
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Red social pública (sin teléfono)
                  </label>
                  <input
                    type="text"
                    value={contactChannel}
                    onChange={(e) => setContactChannel(e.target.value)}
                    placeholder="Ej. @colectivoflandes"
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Qué hacen en Flandes
                </label>
                <textarea
                  rows={3}
                  required
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Describe las actividades que realizan con jóvenes del municipio..."
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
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
                  className="min-h-[44px] rounded-xl bg-emerald-700 hover:bg-emerald-800 px-5 text-xs font-bold text-white cursor-pointer"
                >
                  {submitting ? 'Enviando...' : 'Enviar inscripción'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
