import React, { useMemo, useState } from 'react';
import {
  Award,
  Briefcase,
  CheckCircle2,
  Clock,
  ExternalLink,
  Printer,
  Search,
  Share2,
  Sparkles,
  UserPlus,
} from 'lucide-react';
import { ApiRequestError } from '../../../lib/apiClient';
import { enqueueOfflineCivicAction } from '../../../lib/offlineLiteStore';
import { publicActorRequest } from '../../../lib/publicActorApi';
import { formatTimeRemainingSpanish } from '../../../lib/youthKnowledgeBase';
import type {
  VolunteerRecord,
  YouthOpportunity,
  YouthOpportunityCategory,
} from '../../../types/cmj';
import { BrandLogo } from '../../BrandLogo';
import { useToast } from '../../ToastProvider';

const OPP_CATEGORY_LABELS: Record<YouthOpportunityCategory, string> = {
  beca: 'Becas y formación',
  empleo: 'Empleo joven',
  emprendimiento: 'Emprendimiento',
  sena: 'Cursos SENA',
  convocatoria: 'Convocatorias',
};

const VOLUNTEER_STATUS_LABEL: Record<VolunteerRecord['status'], string> = {
  pendiente: 'Inscripción recibida (en asignación)',
  activo: 'Voluntariado activo (horas en curso)',
  certificado: 'Servicio Social Certificado',
  rechazado: 'No habilitado',
};

export function buildWhatsAppShareUrl(text: string): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const full = origin ? `${text}\n${origin}` : text;
  return `https://wa.me/?text=${encodeURIComponent(full)}`;
}

export function OpportunitiesAndVolunteerSection({
  opportunities,
  volunteerVerifiedCount,
}: {
  opportunities: YouthOpportunity[];
  volunteerVerifiedCount: number;
}) {
  const { showToast } = useToast();
  const [activePanel, setActivePanel] = useState<'oportunidades' | 'voluntariado'>('oportunidades');
  const [catFilter, setCatFilter] = useState<'todos' | YouthOpportunityCategory>('todos');

  // Formulario de voluntariado
  const [youthName, setYouthName] = useState('');
  const [neighborhood, setNeighborhood] = useState('');
  const [schoolOrEntity, setSchoolOrEntity] = useState('');
  const [activityArea, setActivityArea] = useState('Logística comunitaria y sesiones');
  const [notes, setNotes] = useState('');
  const [submittingVol, setSubmittingVol] = useState(false);
  const [createdVolunteer, setCreatedVolunteer] = useState<VolunteerRecord | null>(null);

  // Verificador por código
  const [lookupCode, setLookupCode] = useState('');
  const [lookingUp, setLookingUp] = useState(false);
  const [verifiedVolunteer, setVerifiedVolunteer] = useState<VolunteerRecord | null>(null);
  const [lookupError, setLookupError] = useState('');

  const visibleOpportunities = useMemo(() => {
    return opportunities.filter(
      (opp) => opp.active && (catFilter === 'todos' || opp.category === catFilter)
    );
  }, [opportunities, catFilter]);

  const handleRegisterVolunteer = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      youthName: youthName.trim(),
      neighborhood: neighborhood.trim(),
      schoolOrEntity: schoolOrEntity.trim(),
      activityArea,
      notes: notes.trim(),
    };
    if (payload.youthName.length < 3 || payload.neighborhood.length < 2) {
      showToast('Escribe tu nombre completo y tu barrio o vereda en Flandes.', 'error');
      return;
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      enqueueOfflineCivicAction({
        kind: 'volunteer',
        endpoint: '/api/public/volunteers',
        payload,
        label: `Inscripción voluntariado: ${payload.youthName}`,
      });
      showToast(
        'Sin conexión: tu inscripción de voluntariado quedó en cola y recibirá su código al reconectar.',
        'info'
      );
      return;
    }

    setSubmittingVol(true);
    try {
      const res = await publicActorRequest<{ record?: VolunteerRecord }>(
        '/api/public/volunteers',
        { method: 'POST', body: payload }
      );
      if (res.record) {
        setCreatedVolunteer(res.record);
        setLookupCode(res.record.verificationCode);
        setVerifiedVolunteer(res.record);
      }
      setYouthName('');
      setNeighborhood('');
      setSchoolOrEntity('');
      setNotes('');
      showToast('Inscripción de voluntariado registrada. Guarda tu código único.', 'success');
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 0) {
        enqueueOfflineCivicAction({
          kind: 'volunteer',
          endpoint: '/api/public/volunteers',
          payload,
          label: `Inscripción voluntariado: ${payload.youthName}`,
        });
        showToast('Guardado en cola offline para envío automático.', 'info');
      } else {
        showToast(err instanceof Error ? err.message : 'No se pudo completar el registro.', 'error');
      }
    } finally {
      setSubmittingVol(false);
    }
  };

  const handleLookupCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = lookupCode.trim().toUpperCase();
    if (!clean) {
      showToast('Ingresa tu código CMJ-VOL-XXXX-XXXXXX.', 'info');
      return;
    }
    setLookingUp(true);
    setLookupError('');
    try {
      const res = await publicActorRequest<{ found: boolean; record?: VolunteerRecord }>(
        `/api/public/volunteers/verify?code=${encodeURIComponent(clean)}`
      );
      if (res.found && res.record) {
        setVerifiedVolunteer(res.record);
      } else {
        setVerifiedVolunteer(null);
        setLookupError('No encontramos un registro con ese código en el sistema.');
      }
    } catch (err) {
      setVerifiedVolunteer(null);
      setLookupError(err instanceof Error ? err.message : 'Error al consultar el código.');
    } finally {
      setLookingUp(false);
    }
  };

  return (
    <section
      id="oportunidades"
      className="py-12 sm:py-16 border-t border-slate-200/70 dark:border-slate-800/70 bg-slate-50/60 dark:bg-slate-950/30"
    >
      <div className="mx-auto max-w-[1360px] px-4 sm:px-6 lg:px-8 space-y-6">
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              <Briefcase className="h-4 w-4" />
              <span>Ruta de Oportunidades y Servicio Social · Flandes</span>
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
              Becas, empleo juvenil, SENA y horas sociales con el CMJ
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              Encuentra convocatorias vigentes para jóvenes de 14 a 28 años o inscríbete para realizar y certificar horas de voluntariado social en Flandes.
            </p>
          </div>

          <div className="inline-flex flex-wrap gap-1.5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setActivePanel('oportunidades')}
              className={`min-h-[40px] rounded-xl px-4 text-xs font-bold transition-colors cursor-pointer ${
                activePanel === 'oportunidades'
                  ? 'bg-emerald-700 text-white'
                  : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              Cartelera ({opportunities.filter((o) => o.active).length})
            </button>
            <button
              type="button"
              onClick={() => setActivePanel('voluntariado')}
              className={`min-h-[40px] rounded-xl px-4 text-xs font-bold transition-colors cursor-pointer ${
                activePanel === 'voluntariado'
                  ? 'bg-emerald-700 text-white'
                  : 'text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              Voluntariado y Servicio Social ({volunteerVerifiedCount})
            </button>
          </div>
        </div>

        {activePanel === 'oportunidades' ? (
          <div className="space-y-5">
            <div className="flex flex-wrap gap-2.5">
              {(
                [
                  ['todos', 'Todas'],
                  ['beca', 'Becas'],
                  ['sena', 'SENA'],
                  ['empleo', 'Empleo'],
                  ['emprendimiento', 'Emprendimiento'],
                  ['convocatoria', 'Convocatorias'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setCatFilter(id)}
                  className={`min-h-[36px] rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                    catFilter === id
                      ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                      : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {visibleOpportunities.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                No hay convocatorias activas en esta categoría en este momento.
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {visibleOpportunities.map((opp) => {
                  const deadline = formatTimeRemainingSpanish(opp.deadlineIso);
                  const shareText = `Oportunidad juvenil en Flandes (${opp.organization}): ${opp.title} · Edad: ${opp.ageRange}`;
                  return (
                    <article
                      key={opp.id}
                      className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-4"
                    >
                      <div className="space-y-2.5">
                        <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
                          <span className="text-emerald-700 dark:text-emerald-400">
                            {OPP_CATEGORY_LABELS[opp.category]}
                          </span>
                          <span
                            className={`inline-flex items-center gap-1 ${
                              deadline.expired
                                ? 'text-rose-600 dark:text-rose-400'
                                : 'text-amber-700 dark:text-amber-400'
                            }`}
                          >
                            <Clock className="h-3.5 w-3.5" />
                            {deadline.label}
                          </span>
                        </div>

                        <h3 className="font-display text-lg font-extrabold text-slate-900 dark:text-white leading-snug">
                          {opp.title}
                        </h3>
                        <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                          {opp.organization} · {opp.location} · {opp.ageRange}
                        </p>
                        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                          {opp.description}
                        </p>
                        {opp.requirements && (
                          <p className="rounded-xl border border-slate-200/80 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 px-3 py-2 text-xs text-slate-600 dark:text-slate-300">
                            <strong>Requisitos:</strong> {opp.requirements}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
                        <a
                          href={buildWhatsAppShareUrl(shareText)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          <Share2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                          WhatsApp
                        </a>

                        {opp.applyUrl ? (
                          <a
                            href={opp.applyUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-3.5 text-xs font-bold text-white"
                          >
                            Postularme
                            <ExternalLink className="h-3.5 w-3.5" />
                          </a>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setActivePanel('voluntariado')}
                            className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-3.5 text-xs font-bold text-white cursor-pointer"
                          >
                            Consultar en CMJ
                          </button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Registro de voluntariado */}
            <form
              onSubmit={handleRegisterVolunteer}
              className="lg:col-span-6 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4"
            >
              <div className="space-y-1">
                <h3 className="font-display text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                  <UserPlus className="h-5 w-5 text-emerald-700 dark:text-emerald-400" />
                  Inscripción al Voluntariado y Servicio Social CMJ
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Apoya jornadas ambientales, deportivas o de comunicación juvenil en Flandes y obtén seguimiento de tus horas.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Nombre completo del joven
                  </label>
                  <input
                    type="text"
                    required
                    value={youthName}
                    onChange={(e) => setYouthName(e.target.value)}
                    placeholder="Ej. Valentina Rojas"
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Barrio o vereda en Flandes
                  </label>
                  <input
                    type="text"
                    required
                    value={neighborhood}
                    onChange={(e) => setNeighborhood(e.target.value)}
                    placeholder="Ej. Las Quintas / Vereda Topacio"
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Institución educativa o universidad
                  </label>
                  <input
                    type="text"
                    value={schoolOrEntity}
                    onChange={(e) => setSchoolOrEntity(e.target.value)}
                    placeholder="Ej. I.E. Jorge Eliécer Gaitán"
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Área en la que deseas apoyar
                  </label>
                  <select
                    value={activityArea}
                    onChange={(e) => setActivityArea(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                  >
                    <option value="Logística comunitaria y sesiones">
                      Logística comunitaria y sesiones
                    </option>
                    <option value="Jornadas ambientales río Magdalena">
                      Jornadas ambientales río Magdalena
                    </option>
                    <option value="Deporte, recreación y escuelas">
                      Deporte, recreación y escuelas
                    </option>
                    <option value="Comunicaciones, diseño y redes">
                      Comunicaciones, diseño y redes
                    </option>
                    <option value="Apoyo educativo y tecnología">
                      Apoyo educativo y tecnología
                    </option>
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Disponibilidad de horarios o habilidades
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Ej. Tardes entre semana o sábados en la mañana..."
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </div>

              <button
                type="submit"
                disabled={submittingVol}
                className="w-full min-h-[44px] rounded-xl bg-emerald-700 hover:bg-emerald-800 text-sm font-bold text-white cursor-pointer"
              >
                {submittingVol ? 'Registrando...' : 'Generar mi código de voluntariado'}
              </button>

              {createdVolunteer && (
                <div className="rounded-2xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 p-4 text-xs text-emerald-900 dark:text-emerald-200 space-y-1">
                  <p className="font-bold flex items-center gap-1.5">
                    <Sparkles className="h-4 w-4" />
                    ¡Registro exitoso! Guarda este código de seguimiento:
                  </p>
                  <p className="font-mono-num text-base font-extrabold text-emerald-800 dark:text-emerald-300">
                    {createdVolunteer.verificationCode}
                  </p>
                </div>
              )}
            </form>

            {/* Consulta y Constancia imprimible */}
            <div className="lg:col-span-6 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-5">
              <div className="space-y-1">
                <h3 className="font-display text-lg font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                  <Award className="h-5 w-5 text-amber-600 dark:text-amber-400" />
                  Consultar horas y Constancia de Servicio Social
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Digita tu código (ej. <span className="font-mono-num font-bold">CMJ-VOL-2026-FL01</span>) para verificar horas registradas e imprimir constancia oficial.
                </p>
              </div>

              <form onSubmit={handleLookupCode} className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={lookupCode}
                  onChange={(e) => setLookupCode(e.target.value.toUpperCase())}
                  placeholder="CMJ-VOL-2026-XXXXXX"
                  className="flex-1 min-h-[44px] font-mono-num rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm uppercase"
                />
                <button
                  type="submit"
                  disabled={lookingUp}
                  className="min-h-[44px] inline-flex items-center justify-center gap-1.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 px-4 text-xs font-bold cursor-pointer shrink-0"
                >
                  <Search className="h-4 w-4" />
                  {lookingUp ? 'Buscando...' : 'Verificar'}
                </button>
              </form>

              {lookupError && (
                <p className="rounded-xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/30 px-3.5 py-2.5 text-xs font-semibold text-rose-700 dark:text-rose-300">
                  {lookupError}
                </p>
              )}

              {verifiedVolunteer && (
                <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 p-5 space-y-4">
                  <div className="flex items-start justify-between gap-3 border-b border-slate-200 dark:border-slate-800 pb-3">
                    <div className="flex items-center gap-2.5">
                      <BrandLogo variant="acta" size="sm" />
                      <div>
                        <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
                          Constancia Juvenil · CMJ Flandes
                        </p>
                        <h4 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
                          {verifiedVolunteer.youthName}
                        </h4>
                      </div>
                    </div>
                    <span className="font-mono-num text-xs font-bold text-slate-600 dark:text-slate-300">
                      {verifiedVolunteer.verificationCode}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-3 text-xs">
                    <div>
                      <p className="text-slate-500 dark:text-slate-400">Estado actual</p>
                      <p className="font-bold text-slate-900 dark:text-white inline-flex items-center gap-1">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                        {VOLUNTEER_STATUS_LABEL[verifiedVolunteer.status]}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500 dark:text-slate-400">Horas acumuladas</p>
                      <p className="font-mono-num text-lg font-extrabold text-emerald-700 dark:text-emerald-400">
                        {verifiedVolunteer.hoursCompleted} horas
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500 dark:text-slate-400">Institución / Sector</p>
                      <p className="font-semibold text-slate-800 dark:text-slate-200">
                        {verifiedVolunteer.schoolOrEntity || verifiedVolunteer.neighborhood}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500 dark:text-slate-400">Línea de apoyo</p>
                      <p className="font-semibold text-slate-800 dark:text-slate-200">
                        {verifiedVolunteer.activityArea}
                      </p>
                    </div>
                  </div>

                  {verifiedVolunteer.certifiedByName && (
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 border-t border-slate-200 dark:border-slate-800 pt-2">
                      Avalado por: <strong>{verifiedVolunteer.certifiedByName}</strong> (CMJ Flandes)
                    </p>
                  )}

                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => window.print()}
                      className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 text-xs font-bold text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                    >
                      <Printer className="h-3.5 w-3.5" />
                      Imprimir constancia
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
