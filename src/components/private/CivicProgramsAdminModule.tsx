import React, { useCallback, useEffect, useState } from 'react';
import {
  Award,
  Briefcase,
  CheckCircle2,
  MapPin,
  Plus,
  RefreshCw,
  Trash2,
  Users,
  XCircle,
} from 'lucide-react';
import { apiRequest, triggerPortalRefresh } from '../../lib/apiClient';
import type {
  TerritoryReport,
  TerritoryReportStatus,
  VolunteerRecord,
  VolunteerStatus,
  YouthCollective,
  YouthCollectiveStatus,
  YouthOpportunity,
  YouthOpportunityCategory,
} from '../../types/cmj';
import { useToast } from '../ToastProvider';

type CivicAdminTab = 'oportunidades' | 'colectivos' | 'mapa' | 'voluntariado';

export function CivicProgramsAdminModule() {
  const { showToast } = useToast();
  const [tab, setTab] = useState<CivicAdminTab>('oportunidades');
  const [loading, setLoading] = useState(true);

  const [opportunities, setOpportunities] = useState<YouthOpportunity[]>([]);
  const [collectives, setCollectives] = useState<YouthCollective[]>([]);
  const [reports, setReports] = useState<TerritoryReport[]>([]);
  const [volunteers, setVolunteers] = useState<VolunteerRecord[]>([]);

  // Formulario nueva oportunidad
  const [oppTitle, setOppTitle] = useState('');
  const [oppOrg, setOppOrg] = useState('');
  const [oppCat, setOppCat] = useState<YouthOpportunityCategory>('beca');
  const [oppAge, setOppAge] = useState('14 a 28 años');
  const [oppDeadline, setOppDeadline] = useState('2026-12-30');
  const [oppLocation, setOppLocation] = useState('Flandes, Tolima');
  const [oppDescription, setOppDescription] = useState('');
  const [oppRequirements, setOppRequirements] = useState('');
  const [oppApplyUrl, setOppApplyUrl] = useState('');
  const [creatingOpp, setCreatingOpp] = useState(false);

  // Notas rápidas por reporte territorial / voluntario
  const [reportNotes, setReportNotes] = useState<Record<string, string>>({});
  const [volunteerHours, setVolunteerHours] = useState<Record<string, number>>({});
  const [volunteerNotes, setVolunteerNotes] = useState<Record<string, string>>({});

  const loadBundle = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{
        opportunities: YouthOpportunity[];
        collectives: YouthCollective[];
        territoryReports: TerritoryReport[];
        volunteers: VolunteerRecord[];
      }>('/api/civic/admin-bundle');
      setOpportunities(res.opportunities || []);
      setCollectives(res.collectives || []);
      setReports(res.territoryReports || []);
      setVolunteers(res.volunteers || []);

      const nextNotes: Record<string, string> = {};
      for (const r of res.territoryReports || []) {
        nextNotes[r.id] = r.responseNote || '';
      }
      setReportNotes(nextNotes);

      const nextHours: Record<string, number> = {};
      const nextVolNotes: Record<string, string> = {};
      for (const v of res.volunteers || []) {
        nextHours[v.id] = v.hoursCompleted || 0;
        nextVolNotes[v.id] = v.notes || '';
      }
      setVolunteerHours(nextHours);
      setVolunteerNotes(nextVolNotes);
    } catch (err) {
      showToast(
        err instanceof Error ? err.message : 'No se pudo cargar la gestión territorial y juvenil.',
        'error'
      );
    } finally {
      setLoading(false);
    }
  }, [showToast]);

  useEffect(() => {
    void loadBundle();
  }, [loadBundle]);

  const handleCreateOpportunity = async (e: React.FormEvent) => {
    e.preventDefault();
    setCreatingOpp(true);
    try {
      await apiRequest('/api/civic/opportunities', {
        method: 'POST',
        body: {
          title: oppTitle.trim(),
          organization: oppOrg.trim(),
          category: oppCat,
          ageRange: oppAge.trim(),
          deadlineIso: oppDeadline.trim(),
          location: oppLocation.trim(),
          description: oppDescription.trim(),
          requirements: oppRequirements.trim(),
          applyUrl: oppApplyUrl.trim(),
        },
      });
      setOppTitle('');
      setOppOrg('');
      setOppDescription('');
      setOppRequirements('');
      setOppApplyUrl('');
      showToast('Oportunidad publicada en la cartelera ciudadana.', 'success');
      await loadBundle();
      triggerPortalRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error al publicar oportunidad.', 'error');
    } finally {
      setCreatingOpp(false);
    }
  };

  const handleToggleOpportunity = async (opp: YouthOpportunity) => {
    try {
      await apiRequest(`/api/civic/opportunities/${encodeURIComponent(opp.id)}`, {
        method: 'PATCH',
        body: { active: !opp.active },
      });
      showToast(!opp.active ? 'Oportunidad activada.' : 'Oportunidad pausada.', 'success');
      await loadBundle();
      triggerPortalRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo actualizar.', 'error');
    }
  };

  const handleDeleteOpportunity = async (id: string) => {
    try {
      await apiRequest(`/api/civic/opportunities/${encodeURIComponent(id)}`, { method: 'DELETE' });
      showToast('Oportunidad eliminada.', 'info');
      await loadBundle();
      triggerPortalRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo eliminar.', 'error');
    }
  };

  const handleCollectiveStatus = async (id: string, status: YouthCollectiveStatus) => {
    try {
      await apiRequest(`/api/civic/collectives/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: { status },
      });
      showToast(
        status === 'verificado'
          ? 'Colectivo verificado en el directorio público.'
          : 'Colectivo actualizado.',
        'success'
      );
      await loadBundle();
      triggerPortalRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error al moderar colectivo.', 'error');
    }
  };

  const handleDeleteCollective = async (id: string) => {
    try {
      await apiRequest(`/api/civic/collectives/${encodeURIComponent(id)}`, { method: 'DELETE' });
      showToast('Colectivo eliminado.', 'info');
      await loadBundle();
      triggerPortalRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo eliminar el colectivo.', 'error');
    }
  };

  const handleUpdateReport = async (id: string, status: TerritoryReportStatus) => {
    try {
      await apiRequest(`/api/civic/territory-reports/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: { status, responseNote: reportNotes[id] || '' },
      });
      showToast('Reporte territorial actualizado en el mapa de Flandes.', 'success');
      await loadBundle();
      triggerPortalRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Error al actualizar reporte.', 'error');
    }
  };

  const handleUpdateVolunteer = async (id: string, status: VolunteerStatus) => {
    try {
      await apiRequest(`/api/civic/volunteers/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        body: {
          status,
          hoursCompleted: Number(volunteerHours[id] || 0),
          notes: volunteerNotes[id] || '',
        },
      });
      showToast(
        status === 'certificado'
          ? 'Servicio Social certificado con constancia oficial.'
          : 'Registro de voluntariado actualizado.',
        'success'
      );
      await loadBundle();
      triggerPortalRefresh();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo actualizar voluntario.', 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-2xl font-extrabold text-slate-900 dark:text-white">
            Participación Juvenil, Territorio y Oportunidades
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-300">
            Administra convocatorias de la cartelera, colectivos juveniles, reportes del mapa de Flandes y certificación de horas de servicio social.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadBundle()}
          className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 text-xs font-bold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer shrink-0"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          Actualizar
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        {(
          [
            { id: 'oportunidades', label: `Oportunidades (${opportunities.length})`, icon: Briefcase },
            { id: 'colectivos', label: `Colectivos (${collectives.length})`, icon: Users },
            { id: 'mapa', label: `Mapa Flandes (${reports.length})`, icon: MapPin },
            { id: 'voluntariado', label: `Servicio Social (${volunteers.length})`, icon: Award },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`min-h-[40px] inline-flex items-center gap-2 rounded-xl px-4 text-xs font-bold cursor-pointer transition-colors ${
                active
                  ? 'bg-emerald-700 text-white'
                  : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              <Icon className="h-4 w-4" />
              {item.label}
            </button>
          );
        })}
      </div>

      {tab === 'oportunidades' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleCreateOpportunity}
            className="lg:col-span-5 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
          >
            <h3 className="font-display text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Plus className="h-4 w-4 text-emerald-700" />
              Nueva oportunidad juvenil
            </h3>
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-semibold mb-1">Título</label>
                <input
                  type="text"
                  required
                  value={oppTitle}
                  onChange={(e) => setOppTitle(e.target.value)}
                  placeholder="Ej. Beca Talento Tolima 2026"
                  className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Entidad</label>
                  <input
                    type="text"
                    required
                    value={oppOrg}
                    onChange={(e) => setOppOrg(e.target.value)}
                    placeholder="SENA / Gobernación"
                    className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Categoría</label>
                  <select
                    value={oppCat}
                    onChange={(e) => setOppCat(e.target.value as YouthOpportunityCategory)}
                    className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                  >
                    <option value="beca">Beca</option>
                    <option value="sena">SENA</option>
                    <option value="empleo">Empleo</option>
                    <option value="emprendimiento">Emprendimiento</option>
                    <option value="convocatoria">Convocatoria</option>
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold mb-1">Cierre</label>
                  <input
                    type="date"
                    required
                    value={oppDeadline}
                    onChange={(e) => setOppDeadline(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold mb-1">Edad objetivo</label>
                  <input
                    type="text"
                    value={oppAge}
                    onChange={(e) => setOppAge(e.target.value)}
                    className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Lugar o modalidad</label>
                <input
                  type="text"
                  value={oppLocation}
                  onChange={(e) => setOppLocation(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Descripción</label>
                <textarea
                  rows={3}
                  required
                  value={oppDescription}
                  onChange={(e) => setOppDescription(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Requisitos (opcional)</label>
                <input
                  type="text"
                  value={oppRequirements}
                  onChange={(e) => setOppRequirements(e.target.value)}
                  className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold mb-1">Enlace oficial (https://)</label>
                <input
                  type="url"
                  value={oppApplyUrl}
                  onChange={(e) => setOppApplyUrl(e.target.value)}
                  placeholder="https://..."
                  className="w-full min-h-[42px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm"
                />
              </div>
            </div>
            <button
              type="submit"
              disabled={creatingOpp}
              className="w-full min-h-[44px] rounded-xl bg-emerald-700 hover:bg-emerald-800 text-xs font-bold text-white cursor-pointer"
            >
              {creatingOpp ? 'Publicando...' : 'Publicar en Cartelera'}
            </button>
          </form>

          <div className="lg:col-span-7 space-y-3">
            {opportunities.map((opp) => (
              <div
                key={opp.id}
                className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-[11px] font-bold">
                    <span className="text-emerald-700 dark:text-emerald-400 uppercase">
                      {opp.category}
                    </span>
                    <span className="text-slate-400">· Cierra {opp.deadlineIso}</span>
                    {!opp.active && <span className="text-rose-600">· Pausada</span>}
                  </div>
                  <p className="font-bold text-sm text-slate-900 dark:text-white">{opp.title}</p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">{opp.organization}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleToggleOpportunity(opp)}
                    className="min-h-[36px] rounded-xl border border-slate-200 dark:border-slate-700 px-3 text-xs font-semibold cursor-pointer"
                  >
                    {opp.active ? 'Pausar' : 'Activar'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDeleteOpportunity(opp.id)}
                    aria-label="Eliminar oportunidad"
                    className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'colectivos' && (
        <div className="space-y-3">
          {collectives.map((col) => (
            <div
              key={col.id}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold">
                  <span className="uppercase text-emerald-700 dark:text-emerald-400">
                    {col.category}
                  </span>
                  <span className="text-slate-400">· {col.neighborhood}</span>
                  <span className="text-slate-400">· Líder: {col.leaderName}</span>
                  <span
                    className={`rounded-md px-2 py-0.5 ${
                      col.status === 'verificado'
                        ? 'bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                        : col.status === 'rechazado'
                        ? 'bg-rose-50 text-rose-700'
                        : 'bg-amber-50 text-amber-800'
                    }`}
                  >
                    {col.status}
                  </span>
                </div>
                <p className="font-bold text-sm text-slate-900 dark:text-white">{col.name}</p>
                <p className="text-xs text-slate-600 dark:text-slate-300">{col.description}</p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => void handleCollectiveStatus(col.id, 'verificado')}
                  className="min-h-[36px] inline-flex items-center gap-1 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-3 text-xs font-bold text-white cursor-pointer"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Verificar
                </button>
                <button
                  type="button"
                  onClick={() => void handleCollectiveStatus(col.id, 'rechazado')}
                  className="min-h-[36px] inline-flex items-center gap-1 rounded-xl border border-slate-200 dark:border-slate-700 px-3 text-xs font-semibold cursor-pointer"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  Ocultar
                </button>
                <button
                  type="button"
                  onClick={() => void handleDeleteCollective(col.id)}
                  aria-label="Eliminar colectivo"
                  className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-xl border border-rose-200 text-rose-600 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'mapa' && (
        <div className="space-y-4">
          {reports.map((rep) => (
            <div
              key={rep.id}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-bold text-emerald-700 dark:text-emerald-400">
                  {rep.sectorName} · {rep.category} · {rep.supportsCount} apoyos
                </span>
                <span className="font-mono-num font-bold uppercase text-slate-600 dark:text-slate-300">
                  Estado: {rep.status}
                </span>
              </div>
              <div>
                <h4 className="font-bold text-sm text-slate-900 dark:text-white">{rep.title}</h4>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-0.5">
                  {rep.description} (Reportó: {rep.authorName})
                </p>
              </div>
              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="text"
                  value={reportNotes[rep.id] ?? ''}
                  onChange={(e) =>
                    setReportNotes((prev) => ({ ...prev, [rep.id]: e.target.value }))
                  }
                  placeholder="Nota pública de seguimiento o gestión realizada..."
                  className="flex-1 min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-xs"
                />
                <div className="flex flex-wrap gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleUpdateReport(rep.id, 'en_gestion')}
                    className="min-h-[40px] rounded-xl bg-sky-700 hover:bg-sky-800 px-3 text-xs font-bold text-white cursor-pointer"
                  >
                    En gestión
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleUpdateReport(rep.id, 'resuelto')}
                    className="min-h-[40px] rounded-xl bg-emerald-700 hover:bg-emerald-800 px-3 text-xs font-bold text-white cursor-pointer"
                  >
                    Marcar resuelto
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {tab === 'voluntariado' && (
        <div className="space-y-4">
          {volunteers.map((vol) => (
            <div
              key={vol.id}
              className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-mono-num font-extrabold text-emerald-700 dark:text-emerald-400">
                  {vol.verificationCode}
                </span>
                <span className="font-bold uppercase text-slate-600 dark:text-slate-300">
                  {vol.status} · {vol.hoursCompleted}h
                </span>
              </div>
              <div>
                <h4 className="font-bold text-sm text-slate-900 dark:text-white">
                  {vol.youthName}
                </h4>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {vol.neighborhood} · {vol.schoolOrEntity || 'Comunidad'} · {vol.activityArea}
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                <div className="sm:col-span-2">
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                    Horas
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={400}
                    value={volunteerHours[vol.id] ?? 0}
                    onChange={(e) =>
                      setVolunteerHours((prev) => ({
                        ...prev,
                        [vol.id]: Math.max(0, Number(e.target.value) || 0),
                      }))
                    }
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-xs font-mono-num"
                  />
                </div>
                <div className="sm:col-span-6">
                  <label className="block text-[10px] font-bold text-slate-500 uppercase mb-1">
                    Observaciones
                  </label>
                  <input
                    type="text"
                    value={volunteerNotes[vol.id] ?? ''}
                    onChange={(e) =>
                      setVolunteerNotes((prev) => ({ ...prev, [vol.id]: e.target.value }))
                    }
                    placeholder="Actividades realizadas o colegio..."
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 text-xs"
                  />
                </div>
                <div className="sm:col-span-4 flex flex-wrap gap-1.5 sm:justify-end pt-4 sm:pt-0">
                  <button
                    type="button"
                    onClick={() => void handleUpdateVolunteer(vol.id, 'activo')}
                    className="min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 px-3 text-xs font-bold cursor-pointer"
                  >
                    Guardar horas
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleUpdateVolunteer(vol.id, 'certificado')}
                    className="min-h-[40px] rounded-xl bg-emerald-700 hover:bg-emerald-800 px-3 text-xs font-bold text-white cursor-pointer"
                  >
                    Certificar
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
export default CivicProgramsAdminModule;
