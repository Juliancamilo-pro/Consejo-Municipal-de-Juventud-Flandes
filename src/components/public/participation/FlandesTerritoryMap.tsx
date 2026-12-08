import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Compass,
  Filter,
  MapPin,
  Maximize2,
  Plus,
  Search,
  ThumbsUp,
  Trees,
  Waves,
  X,
} from 'lucide-react';
import { ApiRequestError } from '../../../lib/apiClient';
import { enqueueOfflineCivicAction } from '../../../lib/offlineLiteStore';
import { publicActorRequest } from '../../../lib/publicActorApi';
import {
  FLANDES_MACRO_ZONES,
  FLANDES_SECTORS,
  type FlandesMacroZone,
  type FlandesSectorDef,
} from '../../../lib/youthKnowledgeBase';
import type {
  TerritoryReport,
  TerritoryReportCategory,
  TerritoryReportStatus,
} from '../../../types/cmj';
import { useToast } from '../../ToastProvider';
import { GoogleFlandesMapView } from './GoogleFlandesMapView';

const CATEGORY_LABELS: Record<TerritoryReportCategory, string> = {
  iluminacion: 'Iluminación y vías',
  seguridad: 'Seguridad y convivencia',
  deporte: 'Deporte y canchas',
  ambiente: 'Ambiente y río Magdalena',
  cultura: 'Cultura y espacios',
  educacion: 'Educación y conectividad',
};

const STATUS_LABELS: Record<TerritoryReportStatus, string> = {
  recibido: 'Recibido',
  en_gestion: 'En gestión CMJ',
  resuelto: 'Resuelto',
};

const STATUS_CLASS: Record<TerritoryReportStatus, string> = {
  recibido:
    'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300',
  en_gestion:
    'border-sky-300 bg-sky-50 text-sky-800 dark:border-sky-800 dark:bg-sky-950/50 dark:text-sky-300',
  resuelto:
    'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300',
};

type ZoneListTab = 'todos' | 'rio' | 'urbano' | 'rural';

interface SvgMacroRegion {
  macroZone: FlandesMacroZone;
  title: string;
  subtitle: string;
  x: number;
  y: number;
  width: number;
  height: number;
  zoneType: 'rio' | 'urbano' | 'rural';
}

const SVG_MACRO_REGIONS: SvgMacroRegion[] = [
  {
    macroZone: 'fluvial',
    title: 'Corredor Fluvial Río Magdalena',
    subtitle: 'Malecón turístico y zona ribereña',
    x: 24,
    y: 74,
    width: 304,
    height: 76,
    zoneType: 'rio',
  },
  {
    macroZone: 'urbano_centro',
    title: 'Centro y Puente Férreo',
    subtitle: 'Parque Principal, Obrero, Las Quintas, Casa Nueva',
    x: 352,
    y: 74,
    width: 304,
    height: 76,
    zoneType: 'urbano',
  },
  {
    macroZone: 'urbano_norte',
    title: 'Barrios Norte y Oriente',
    subtitle: 'Aeropuerto, Santofimio, Libertador, Pakistán y +6',
    x: 24,
    y: 168,
    width: 304,
    height: 82,
    zoneType: 'urbano',
  },
  {
    macroZone: 'urbano_sur',
    title: 'Barrios Sur y Occidente',
    subtitle: 'Villa Esperanza, Gaitán, Alto de la Cruz, Acacias y +7',
    x: 352,
    y: 168,
    width: 304,
    height: 82,
    zoneType: 'urbano',
  },
  {
    macroZone: 'rural',
    title: 'Zona Rural · Las 7 Veredas Oficiales de Flandes',
    subtitle: 'Topacio · El Colegio · Paradero I · Paradero II · Camalá · Puerta Blanca · El Paraíso',
    x: 24,
    y: 268,
    width: 632,
    height: 86,
    zoneType: 'rural',
  },
];

export function FlandesTerritoryMap({
  reports,
  darkMode = false,
  onCreated,
}: {
  reports: TerritoryReport[];
  darkMode?: boolean;
  onCreated?: () => void;
}) {
  const { showToast } = useToast();
  const [selectedSectorId, setSelectedSectorId] = useState<string>('todos');
  const [selectedMacroZone, setSelectedMacroZone] = useState<FlandesMacroZone | 'todos'>('todos');
  const [zoneTab, setZoneTab] = useState<ZoneListTab>('todos');
  const [categoryFilter, setCategoryFilter] = useState<'todos' | TerritoryReportCategory>('todos');
  const [mapVisualMode, setMapVisualMode] = useState<'google' | 'zonas'>('google');

  const [expandedOpen, setExpandedOpen] = useState(false);
  const [expandedSearch, setExpandedSearch] = useState('');
  const [expandedTab, setExpandedTab] = useState<ZoneListTab>('todos');
  const [expandedShowGoogleMap, setExpandedShowGoogleMap] = useState(true);

  const [modalOpen, setModalOpen] = useState(false);
  const [formSectorId, setFormSectorId] = useState<string>('centro');
  const [formCategory, setFormCategory] = useState<TerritoryReportCategory>('deporte');
  const [formTitle, setFormTitle] = useState('');
  const [formDescription, setFormDescription] = useState('');
  const [formAuthor, setFormAuthor] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const [localReports, setLocalReports] = useState<TerritoryReport[]>([]);
  const [supportedIds, setSupportedIds] = useState<Record<string, boolean>>({});
  const [supportDelta, setSupportDelta] = useState<Record<string, number>>({});

  const allReports = useMemo(() => {
    const map = new Map<string, TerritoryReport>();
    for (const r of reports) map.set(r.id, r);
    for (const r of localReports) if (!map.has(r.id)) map.set(r.id, r);
    return Array.from(map.values());
  }, [reports, localReports]);

  const countsBySector = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const r of allReports) {
      counts[r.sectorId] = (counts[r.sectorId] || 0) + 1;
    }
    return counts;
  }, [allReports]);

  const countsByMacroZone = useMemo(() => {
    const counts: Record<FlandesMacroZone, number> = {
      fluvial: 0,
      urbano_centro: 0,
      urbano_norte: 0,
      urbano_sur: 0,
      rural: 0,
    };
    const sectorMacroMap = new Map(FLANDES_SECTORS.map((s) => [s.id, s.macroZone]));
    for (const r of allReports) {
      const mz = sectorMacroMap.get(r.sectorId);
      if (mz) counts[mz] += 1;
    }
    return counts;
  }, [allReports]);

  const activeSectorObj = useMemo(
    () => FLANDES_SECTORS.find((s) => s.id === selectedSectorId) || null,
    [selectedSectorId]
  );

  const filteredReports = useMemo(() => {
    const sectorMacroMap = new Map(FLANDES_SECTORS.map((s) => [s.id, s.macroZone]));
    return allReports.filter((r) => {
      if (selectedSectorId !== 'todos') {
        if (r.sectorId !== selectedSectorId) return false;
      } else if (selectedMacroZone !== 'todos') {
        if (sectorMacroMap.get(r.sectorId) !== selectedMacroZone) return false;
      }
      if (categoryFilter !== 'todos' && r.category !== categoryFilter) return false;
      return true;
    });
  }, [allReports, selectedSectorId, selectedMacroZone, categoryFilter]);

  const sectorsInInlineList = useMemo(() => {
    return FLANDES_SECTORS.filter((sec) => {
      if (selectedMacroZone !== 'todos' && sec.macroZone !== selectedMacroZone) return false;
      if (zoneTab !== 'todos' && sec.zoneType !== zoneTab) return false;
      return true;
    });
  }, [selectedMacroZone, zoneTab]);

  const expandedMacroGroups = useMemo(() => {
    const q = expandedSearch
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

    return FLANDES_MACRO_ZONES.map((group) => {
      if (expandedTab !== 'todos' && group.zoneType !== expandedTab) {
        return { ...group, sectors: [] as FlandesSectorDef[] };
      }
      const matching = FLANDES_SECTORS.filter((sec) => {
        if (sec.macroZone !== group.id) return false;
        if (!q) return true;
        const haystack = `${sec.name} ${sec.summary}`
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '');
        return haystack.includes(q);
      });
      return { ...group, sectors: matching };
    }).filter((g) => g.sectors.length > 0);
  }, [expandedSearch, expandedTab]);

  const sectorStats = useMemo(() => {
    const urbanoCount = FLANDES_SECTORS.filter((s) => s.zoneType === 'urbano').length;
    const ruralCount = FLANDES_SECTORS.filter((s) => s.zoneType === 'rural').length;
    const rioCount = FLANDES_SECTORS.filter((s) => s.zoneType === 'rio').length;
    return {
      total: FLANDES_SECTORS.length,
      urbanoCount,
      ruralCount,
      rioCount,
    };
  }, []);

  const handleSelectMacroRegion = (macroZone: FlandesMacroZone) => {
    if (selectedMacroZone === macroZone && selectedSectorId === 'todos') {
      setSelectedMacroZone('todos');
      setZoneTab('todos');
    } else {
      setSelectedMacroZone(macroZone);
      setSelectedSectorId('todos');
      if (macroZone === 'fluvial') setZoneTab('rio');
      else if (macroZone === 'rural') setZoneTab('rural');
      else setZoneTab('urbano');
    }
  };

  const handleSelectSector = (sec: FlandesSectorDef) => {
    if (selectedSectorId === sec.id) {
      setSelectedSectorId('todos');
    } else {
      setSelectedSectorId(sec.id);
      setSelectedMacroZone(sec.macroZone);
    }
  };

  const handleClearFilters = () => {
    setSelectedSectorId('todos');
    setSelectedMacroZone('todos');
    setZoneTab('todos');
  };

  const handleOpenCreateForSector = (sectorId?: string) => {
    const fallback = FLANDES_SECTORS.find((s) => s.id === 'centro')?.id || FLANDES_SECTORS[0].id;
    setFormSectorId(sectorId && sectorId !== 'todos' ? sectorId : fallback);
    setExpandedOpen(false);
    setModalOpen(true);
  };

  const handleSupport = async (report: TerritoryReport) => {
    if (supportedIds[report.id]) return;
    setSupportedIds((prev) => ({ ...prev, [report.id]: true }));
    setSupportDelta((prev) => ({ ...prev, [report.id]: (prev[report.id] || 0) + 1 }));
    try {
      await publicActorRequest(`/api/public/territory-reports/${encodeURIComponent(report.id)}/support`, {
        method: 'POST',
      });
      showToast('Apoyo ciudadano registrado en el mapa de Flandes.', 'success');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo registrar apoyo.', 'error');
    }
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    const sector = FLANDES_SECTORS.find((s) => s.id === formSectorId);
    if (!sector) return;

    const payload = {
      sectorId: sector.id,
      sectorName: sector.name,
      category: formCategory,
      title: formTitle.trim(),
      description: formDescription.trim(),
      authorName: formAuthor.trim() || 'Joven de Flandes',
    };

    if (payload.title.length < 4 || payload.description.length < 10) {
      showToast('Describe la iniciativa o necesidad con al menos 10 caracteres.', 'error');
      return;
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      enqueueOfflineCivicAction({
        kind: 'territory_report',
        endpoint: '/api/public/territory-reports',
        payload,
        label: `Reporte territorial: ${payload.title}`,
      });
      setModalOpen(false);
      setFormTitle('');
      setFormDescription('');
      showToast(
        'Sin conexión: tu reporte territorial quedó en cola y se publicará al reconectarte.',
        'info'
      );
      return;
    }

    setSubmitting(true);
    try {
      const res = await publicActorRequest<{ report?: TerritoryReport }>(
        '/api/public/territory-reports',
        { method: 'POST', body: payload }
      );
      if (res.report) {
        setLocalReports((prev) => [res.report!, ...prev]);
      }
      setModalOpen(false);
      setFormTitle('');
      setFormDescription('');
      setSelectedSectorId(sector.id);
      setSelectedMacroZone(sector.macroZone);
      showToast('Iniciativa territorial registrada en el mapa de Flandes.', 'success');
      onCreated?.();
    } catch (err) {
      if (err instanceof ApiRequestError && err.status === 0) {
        enqueueOfflineCivicAction({
          kind: 'territory_report',
          endpoint: '/api/public/territory-reports',
          payload,
          label: `Reporte territorial: ${payload.title}`,
        });
        setModalOpen(false);
        showToast('Guardado en cola sin conexión para envío automático.', 'info');
      } else {
        showToast(err instanceof Error ? err.message : 'No se pudo enviar el reporte.', 'error');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section id="mapa" className="py-12 sm:py-16 border-t border-slate-200/70 dark:border-slate-800/70">
      <div className="mx-auto max-w-[1360px] px-4 sm:px-6 lg:px-8 space-y-8">
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="space-y-2 max-w-2xl">
            <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-sky-700 dark:text-sky-400">
              <MapPin className="h-4 w-4" />
              <span>Territorio Flandes, Tolima · {sectorStats.total} zonas mapeadas</span>
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white">
              Mapa interactivo de barrios, corredor fluvial y veredas
            </h2>
            <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300">
              Explora las macro-zonas de Flandes, haz clic en{' '}
              <strong className="text-slate-900 dark:text-white">Ampliar</strong> para ver los{' '}
              {sectorStats.urbanoCount} barrios urbanos y las {sectorStats.ruralCount} veredas oficiales, o registra un reporte territorial.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setExpandedOpen(true)}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-sky-300 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/50 hover:bg-sky-100 dark:hover:bg-sky-900/60 px-4 py-2.5 text-sm font-bold text-sky-800 dark:text-sky-200 transition-colors cursor-pointer"
            >
              <Maximize2 className="h-4 w-4" />
              Ampliar mapa ({sectorStats.total} zonas)
            </button>
            <button
              type="button"
              onClick={() => handleOpenCreateForSector(selectedSectorId)}
              className="min-h-[44px] inline-flex items-center gap-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-4 py-2.5 text-sm font-bold text-white transition-colors cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Reportar en mi barrio o vereda
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Mapa interactivo Google Maps + Selector de macro-zonas */}
          <div className="lg:col-span-6 rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 p-4 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="inline-flex rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950/60 p-1">
                <button
                  type="button"
                  onClick={() => setMapVisualMode('google')}
                  className={`min-h-[32px] rounded-lg px-3 py-1 text-xs font-bold transition-colors cursor-pointer ${
                    mapVisualMode === 'google'
                      ? 'bg-emerald-700 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Google Maps
                </button>
                <button
                  type="button"
                  onClick={() => setMapVisualMode('zonas')}
                  className={`min-h-[32px] rounded-lg px-3 py-1 text-xs font-bold transition-colors cursor-pointer ${
                    mapVisualMode === 'zonas'
                      ? 'bg-emerald-700 text-white'
                      : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  Macro-zonas
                </button>
              </div>
              <div className="flex items-center gap-2.5">
                {(selectedSectorId !== 'todos' || selectedMacroZone !== 'todos') && (
                  <button
                    type="button"
                    onClick={handleClearFilters}
                    className="min-h-[34px] rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                  >
                    Ver todas las zonas
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setExpandedOpen(true)}
                  aria-label="Ampliar vista completa de barrios y veredas de Flandes"
                  className="min-h-[34px] inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700 cursor-pointer"
                >
                  <Maximize2 className="h-3.5 w-3.5" />
                  Ampliar
                </button>
              </div>
            </div>

            {mapVisualMode === 'google' ? (
              <GoogleFlandesMapView
                activeSector={activeSectorObj}
                totalReports={allReports.length}
                activeSectorReportsCount={activeSectorObj ? countsBySector[activeSectorObj.id] || 0 : 0}
                darkMode={darkMode}
                heightClassName="h-[340px] sm:h-[380px]"
                gestureHandling="cooperative"
                onReportForSector={handleOpenCreateForSector}
              />
            ) : (
            <div className="w-full overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/80">
              <svg
                viewBox="0 0 680 374"
                className="w-full h-auto select-none block"
                role="img"
                aria-label="Mapa esquemático por zonas de Flandes, Tolima"
              >
                {/* Franja río Magdalena */}
                <path
                  d="M0,34 Q170,12 340,34 T680,24 L680,0 L0,0 Z"
                  className="fill-sky-500/20 dark:fill-sky-400/20"
                />
                <path
                  d="M0,42 Q170,22 340,42 T680,32"
                  fill="none"
                  className="stroke-sky-600/60 dark:stroke-sky-400/70"
                  strokeWidth="2.5"
                />
                <text
                  x="24"
                  y="24"
                  fontSize="11.5"
                  fontWeight="700"
                  className="fill-sky-800 dark:fill-sky-300"
                >
                  Río Magdalena · Límite Norte con Girardot
                </text>
                <text
                  x="656"
                  y="24"
                  textAnchor="end"
                  fontSize="10.5"
                  fontWeight="600"
                  className="fill-slate-500 dark:fill-slate-400"
                >
                  Norte ↑
                </text>

                {SVG_MACRO_REGIONS.map((reg) => {
                  const isActive = selectedMacroZone === reg.macroZone;
                  const sectorCount = FLANDES_SECTORS.filter(
                    (s) => s.macroZone === reg.macroZone
                  ).length;
                  const reportsInRegion = countsByMacroZone[reg.macroZone] || 0;

                  const rectClasses = isActive
                    ? reg.zoneType === 'rio'
                      ? 'fill-sky-700 dark:fill-sky-600 stroke-sky-800 dark:stroke-sky-300'
                      : reg.zoneType === 'rural'
                      ? 'fill-amber-600 dark:fill-amber-600 stroke-amber-800 dark:stroke-amber-300'
                      : 'fill-emerald-700 dark:fill-emerald-600 stroke-emerald-900 dark:stroke-emerald-300'
                    : reg.zoneType === 'rio'
                    ? 'fill-sky-50 dark:fill-sky-950/60 stroke-sky-500/70 dark:stroke-sky-500/60 hover:fill-sky-100 dark:hover:fill-sky-900/60'
                    : reg.zoneType === 'rural'
                    ? 'fill-amber-50 dark:fill-amber-950/50 stroke-amber-500/70 dark:stroke-amber-500/60 hover:fill-amber-100 dark:hover:fill-amber-900/50'
                    : 'fill-white dark:fill-slate-900/95 stroke-emerald-600/60 dark:stroke-emerald-500/50 hover:fill-emerald-50 dark:hover:fill-emerald-950/40';

                  const titleClass = isActive
                    ? 'fill-white'
                    : 'fill-slate-900 dark:fill-slate-100';
                  const subClass = isActive
                    ? 'fill-white/90'
                    : 'fill-slate-600 dark:fill-slate-300';
                  const badgeBg = isActive
                    ? 'fill-white/20'
                    : reg.zoneType === 'rio'
                    ? 'fill-sky-500/15 dark:fill-sky-400/20'
                    : reg.zoneType === 'rural'
                    ? 'fill-amber-500/15 dark:fill-amber-400/20'
                    : 'fill-emerald-500/15 dark:fill-emerald-400/20';
                  const badgeText = isActive
                    ? 'fill-white'
                    : reg.zoneType === 'rio'
                    ? 'fill-sky-800 dark:fill-sky-300'
                    : reg.zoneType === 'rural'
                    ? 'fill-amber-800 dark:fill-amber-300'
                    : 'fill-emerald-800 dark:fill-emerald-300';

                  return (
                    <g
                      key={reg.macroZone}
                      onClick={() => handleSelectMacroRegion(reg.macroZone)}
                      className="cursor-pointer"
                    >
                      <rect
                        x={reg.x}
                        y={reg.y}
                        width={reg.width}
                        height={reg.height}
                        rx={14}
                        strokeWidth={isActive ? 2.4 : 1.5}
                        className={`transition-colors ${rectClasses}`}
                      />
                      <text
                        x={reg.x + 14}
                        y={reg.y + 24}
                        fontSize="13"
                        fontWeight="800"
                        className={titleClass}
                      >
                        {reg.title}
                      </text>
                      <text
                        x={reg.x + 14}
                        y={reg.y + 42}
                        fontSize="10.5"
                        fontWeight="500"
                        className={subClass}
                      >
                        {reg.subtitle}
                      </text>

                      <rect
                        x={reg.x + 14}
                        y={reg.y + reg.height - 26}
                        width={96}
                        height={18}
                        rx={6}
                        className={badgeBg}
                      />
                      <text
                        x={reg.x + 22}
                        y={reg.y + reg.height - 13}
                        fontSize="10"
                        fontWeight="700"
                        className={badgeText}
                      >
                        {sectorCount} {sectorCount === 1 ? 'zona' : 'zonas'}
                      </text>

                      <rect
                        x={reg.x + 118}
                        y={reg.y + reg.height - 26}
                        width={96}
                        height={18}
                        rx={6}
                        className={badgeBg}
                      />
                      <text
                        x={reg.x + 126}
                        y={reg.y + reg.height - 13}
                        fontSize="10"
                        fontWeight="700"
                        className={badgeText}
                      >
                        {reportsInRegion} {reportsInRegion === 1 ? 'aporte' : 'aportes'}
                      </text>
                    </g>
                  );
                })}
              </svg>
            </div>
            )}

            {/* Pestañas y listado de barrios/veredas dentro de la vista */}
            <div className="space-y-3 pt-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  {(
                    [
                      ['todos', `Todas (${sectorStats.total})`],
                      ['urbano', `Barrios (${sectorStats.urbanoCount})`],
                      ['rural', `7 Veredas`],
                      ['rio', `Río Magdalena`],
                    ] as const
                  ).map(([tabId, label]) => (
                    <button
                      key={tabId}
                      type="button"
                      onClick={() => {
                        setZoneTab(tabId);
                        setSelectedMacroZone('todos');
                      }}
                      className={`min-h-[36px] rounded-xl px-3 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                        zoneTab === tabId && selectedMacroZone === 'todos'
                          ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                          : 'border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <span className="text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                  {sectorsInInlineList.length} visibles
                </span>
              </div>

              <div className="max-h-44 overflow-y-auto pr-1 flex flex-wrap gap-2">
                {sectorsInInlineList.map((sec) => {
                  const selected = selectedSectorId === sec.id;
                  const count = countsBySector[sec.id] || 0;
                  return (
                    <button
                      key={sec.id}
                      type="button"
                      onClick={() => handleSelectSector(sec)}
                      className={`min-h-[34px] inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                        selected
                          ? 'border-emerald-700 bg-emerald-700 text-white'
                          : sec.zoneType === 'rural'
                          ? 'border-amber-200 dark:border-amber-900/70 bg-amber-50/70 dark:bg-amber-950/30 text-amber-900 dark:text-amber-200 hover:border-amber-400'
                          : sec.zoneType === 'rio'
                          ? 'border-sky-200 dark:border-sky-900/70 bg-sky-50/70 dark:bg-sky-950/30 text-sky-900 dark:text-sky-200 hover:border-sky-400'
                          : 'border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-emerald-500'
                      }`}
                    >
                      <span>{sec.shortName}</span>
                      {count > 0 && (
                        <span
                          className={`font-mono-num rounded-md px-1.5 py-0.5 text-[10px] font-bold ${
                            selected
                              ? 'bg-white/20 text-white'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          {count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            {activeSectorObj ? (
              <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900/70 bg-emerald-50/60 dark:bg-emerald-950/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="space-y-1">
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    {activeSectorObj.name}
                  </p>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    {activeSectorObj.summary}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => handleOpenCreateForSector(activeSectorObj.id)}
                  className="min-h-[38px] shrink-0 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-3.5 py-2 text-xs font-bold text-white cursor-pointer"
                >
                  Aportar aquí
                </button>
              </div>
            ) : (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Haz clic en una macro-zona del mapa o elige cualquiera de los barrios y 7 veredas de Flandes para filtrar iniciativas.
              </p>
            )}
          </div>

          {/* Listado y filtros de iniciativas */}
          <div className="lg:col-span-6 space-y-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 dark:text-slate-400 mr-1">
                <Filter className="h-3.5 w-3.5" />
                Tema:
              </span>
              {(
                [
                  ['todos', 'Todos'],
                  ['iluminacion', 'Iluminación'],
                  ['deporte', 'Deporte'],
                  ['ambiente', 'Ambiente'],
                  ['cultura', 'Cultura'],
                  ['educacion', 'Educación'],
                  ['seguridad', 'Seguridad'],
                ] as const
              ).map(([catId, label]) => (
                <button
                  key={catId}
                  type="button"
                  onClick={() => setCategoryFilter(catId)}
                  className={`min-h-[38px] rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors cursor-pointer ${
                    categoryFilter === catId
                      ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                      : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="space-y-3 max-h-[560px] overflow-y-auto pr-1">
              {filteredReports.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center space-y-3">
                  <p className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                    Aún no hay reportes registrados con este filtro.
                  </p>
                  <button
                    type="button"
                    onClick={() => handleOpenCreateForSector(selectedSectorId)}
                    className="min-h-[40px] inline-flex items-center gap-2 rounded-xl bg-emerald-700 px-4 py-2 text-xs font-bold text-white hover:bg-emerald-800 cursor-pointer"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Registrar primer reporte
                  </button>
                </div>
              ) : (
                filteredReports.map((rep) => {
                  const totalSupports = rep.supportsCount + (supportDelta[rep.id] || 0);
                  const voted = Boolean(supportedIds[rep.id]);
                  return (
                    <article
                      key={rep.id}
                      className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900/90 p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                          <span className="text-emerald-700 dark:text-emerald-400">
                            {rep.sectorName}
                          </span>
                          <span className="text-slate-300 dark:text-slate-700">·</span>
                          <span className="text-slate-500 dark:text-slate-400">
                            {CATEGORY_LABELS[rep.category]}
                          </span>
                        </div>
                        <span
                          className={`rounded-lg border px-2.5 py-0.5 text-[11px] font-bold ${
                            STATUS_CLASS[rep.status]
                          }`}
                        >
                          {STATUS_LABELS[rep.status]}
                        </span>
                      </div>

                      <h4 className="font-display text-base font-bold text-slate-900 dark:text-white">
                        {rep.title}
                      </h4>
                      <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                        {rep.description}
                      </p>

                      {rep.responseNote && (
                        <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/60 bg-emerald-50/70 dark:bg-emerald-950/30 px-3 py-2 text-xs text-emerald-900 dark:text-emerald-200 flex items-start gap-2">
                          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                          <span>
                            <strong>Seguimiento CMJ:</strong> {rep.responseNote}
                          </span>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs">
                        <span className="text-slate-500 dark:text-slate-400">
                          Reportado por {rep.authorName}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleSupport(rep)}
                          disabled={voted}
                          className={`min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                            voted
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                              : 'border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200'
                          }`}
                        >
                          <ThumbsUp className="h-3.5 w-3.5" />
                          <span>{voted ? 'Apoyado' : 'Apoyar'}</span>
                          <span className="font-mono-num">({totalSupports})</span>
                        </button>
                      </div>
                    </article>
                  );
                })
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Modal de mapa ampliado con todas las zonas de Flandes (barrios, corredor fluvial y 7 veredas) */}
      {expandedOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Mapa territorial completo de todas las zonas de Flandes, Tolima"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-3 sm:p-6 backdrop-blur-xs"
        >
          <div className="w-full max-w-6xl max-h-[90vh] flex flex-col rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-200 dark:border-slate-800 px-5 sm:px-7 py-5">
              <div className="space-y-1">
                <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-sky-700 dark:text-sky-400">
                  <Compass className="h-4 w-4" />
                  <span>División Territorial Completa · Flandes, Tolima</span>
                </p>
                <h3 className="font-display text-xl sm:text-2xl font-extrabold text-slate-900 dark:text-white">
                  Todas las zonas de Flandes ({sectorStats.total} sectores)
                </h3>
                <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300">
                  {sectorStats.rioCount} corredor fluvial · {sectorStats.urbanoCount} barrios urbanos · {sectorStats.ruralCount} veredas rurales oficiales.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setExpandedOpen(false)}
                aria-label="Cerrar mapa ampliado"
                className="min-h-[42px] min-w-[42px] self-start sm:self-center flex items-center justify-center rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="border-b border-slate-200 dark:border-slate-800 px-5 sm:px-7 py-4 flex flex-col md:flex-row md:items-center justify-between gap-3 bg-slate-50/70 dark:bg-slate-950/40">
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    ['todos', `Todas (${sectorStats.total})`],
                    ['urbano', `Barrios urbanos (${sectorStats.urbanoCount})`],
                    ['rural', `7 Veredas rurales`],
                    ['rio', `Río Magdalena`],
                  ] as const
                ).map(([tabId, label]) => (
                  <button
                    key={tabId}
                    type="button"
                    onClick={() => setExpandedTab(tabId)}
                    className={`min-h-[38px] rounded-xl px-3.5 py-1.5 text-xs font-bold transition-colors cursor-pointer ${
                      expandedTab === tabId
                        ? 'bg-emerald-700 text-white'
                        : 'border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2.5 w-full md:w-auto">
                <button
                  type="button"
                  onClick={() => setExpandedShowGoogleMap((v) => !v)}
                  className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 text-xs font-bold text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
                >
                  <MapPin className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
                  {expandedShowGoogleMap ? 'Ocultar mapa' : 'Ver Google Maps'}
                </button>
                <div className="relative flex-1 md:w-64">
                  <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={expandedSearch}
                    onChange={(e) => setExpandedSearch(e.target.value)}
                    placeholder="Buscar barrio o vereda..."
                    className="w-full min-h-[40px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 pl-10 pr-3.5 text-sm text-slate-900 dark:text-white"
                  />
                </div>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-5 sm:p-7 space-y-7">
              {expandedShowGoogleMap && (
                <GoogleFlandesMapView
                  activeSector={activeSectorObj}
                  totalReports={allReports.length}
                  activeSectorReportsCount={activeSectorObj ? countsBySector[activeSectorObj.id] || 0 : 0}
                  darkMode={darkMode}
                  heightClassName="h-[300px] sm:h-[340px]"
                  gestureHandling="greedy"
                  onReportForSector={handleOpenCreateForSector}
                />
              )}

              {expandedMacroGroups.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-sm text-slate-600 dark:text-slate-300">
                  No encontramos barrios o veredas con el criterio "{expandedSearch}".
                </div>
              ) : (
                expandedMacroGroups.map((group) => (
                  <section key={group.id} className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200/80 dark:border-slate-800 pb-2">
                      <div className="flex items-center gap-2.5">
                        {group.zoneType === 'rio' ? (
                          <Waves className="h-4 w-4 text-sky-600 dark:text-sky-400" />
                        ) : group.zoneType === 'rural' ? (
                          <Trees className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                        ) : (
                          <MapPin className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
                        )}
                        <div>
                          <h4 className="font-display text-base font-extrabold text-slate-900 dark:text-white">
                            {group.title}
                          </h4>
                          <p className="text-xs text-slate-500 dark:text-slate-400">
                            {group.subtitle}
                          </p>
                        </div>
                      </div>
                      <span className="font-mono-num rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2.5 py-1 text-xs font-bold text-slate-700 dark:text-slate-200">
                        {group.sectors.length} {group.sectors.length === 1 ? 'sector' : 'sectores'}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                      {group.sectors.map((sec) => {
                        const isSelected = selectedSectorId === sec.id;
                        const count = countsBySector[sec.id] || 0;
                        return (
                          <div
                            key={sec.id}
                            className={`rounded-2xl border p-4 flex flex-col justify-between gap-3 transition-colors ${
                              isSelected
                                ? 'border-emerald-600 bg-emerald-50/70 dark:bg-emerald-950/30'
                                : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950/50'
                            }`}
                          >
                            <div className="space-y-1.5">
                              <div className="flex items-start justify-between gap-2">
                                <h5 className="font-display text-sm font-bold text-slate-900 dark:text-white leading-snug">
                                  {sec.name}
                                </h5>
                                <span
                                  className={`shrink-0 font-mono-num rounded-lg px-2 py-0.5 text-[11px] font-bold ${
                                    sec.zoneType === 'rural'
                                      ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/60 dark:text-amber-300'
                                      : sec.zoneType === 'rio'
                                      ? 'bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300'
                                      : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                                  }`}
                                >
                                  {count} {count === 1 ? 'aporte' : 'aportes'}
                                </span>
                              </div>
                              <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
                                {sec.summary}
                              </p>
                            </div>

                            <div className="flex flex-wrap items-center gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedSectorId(sec.id);
                                  setSelectedMacroZone(sec.macroZone);
                                  setExpandedOpen(false);
                                }}
                                className="min-h-[36px] flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 px-3 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                              >
                                Filtrar reportes
                              </button>
                              <button
                                type="button"
                                onClick={() => handleOpenCreateForSector(sec.id)}
                                className="min-h-[36px] inline-flex items-center justify-center gap-1 rounded-xl bg-emerald-700 hover:bg-emerald-800 px-3 text-xs font-bold text-white cursor-pointer"
                              >
                                <Plus className="h-3.5 w-3.5" />
                                Reportar
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modal para reportar en barrio/vereda */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Reportar necesidad o iniciativa juvenil en Flandes"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
        >
          <div className="w-full max-w-lg rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5 shadow-2xl">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 className="font-display text-lg font-extrabold text-slate-900 dark:text-white">
                  Nuevo reporte territorial juvenil
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Tus reportes son públicos (sin exponer teléfonos ni documentos personales).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="Cerrar ventana"
                className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitReport} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Barrio o vereda
                  </label>
                  <select
                    value={formSectorId}
                    onChange={(e) => setFormSectorId(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-white"
                  >
                    {FLANDES_MACRO_ZONES.map((group) => (
                      <optgroup key={group.id} label={group.title}>
                        {FLANDES_SECTORS.filter((s) => s.macroZone === group.id).map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Categoría
                  </label>
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value as TerritoryReportCategory)}
                    className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 text-sm text-slate-900 dark:text-white"
                  >
                    {Object.entries(CATEGORY_LABELS).map(([id, label]) => (
                      <option key={id} value={id}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Título breve del reporte o iniciativa
                </label>
                <input
                  type="text"
                  required
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="Ej. Arreglo de luminarias en la cancha de Las Quintas"
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm text-slate-900 dark:text-white"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Descripción y beneficio para los jóvenes
                </label>
                <textarea
                  rows={3}
                  required
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  placeholder="Cuéntanos qué sucede en este sector o qué actividad juvenil propones..."
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Tu nombre o colectivo (opcional)
                </label>
                <input
                  type="text"
                  value={formAuthor}
                  onChange={(e) => setFormAuthor(e.target.value)}
                  placeholder="Ej. Laura Gómez / Jóvenes del Topacio"
                  className="w-full min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 text-sm text-slate-900 dark:text-white"
                />
              </div>

              <div className="flex flex-wrap justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[44px] rounded-xl border border-slate-200 dark:border-slate-700 px-4 text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="min-h-[44px] rounded-xl bg-emerald-700 hover:bg-emerald-800 px-5 text-xs font-bold text-white cursor-pointer"
                >
                  {submitting ? 'Guardando...' : 'Publicar en el mapa'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
