import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AdvancedMarker,
  APILoadingStatus,
  APIProvider,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useAdvancedMarkerRef,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { Compass, MapPin, Plus, RotateCcw } from 'lucide-react';
import type { FlandesSectorDef } from '../../../lib/youthKnowledgeBase';

const GOOGLE_MAPS_API_KEY = (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined) || '';

interface LatLngPoint {
  lat: number;
  lng: number;
}

const FLANDES_CENTER: LatLngPoint = {
  lat: 4.2903,
  lng: -74.815,
};

function isInsideFlandesArea(pos: LatLngPoint): boolean {
  return pos.lat >= 4.18 && pos.lat <= 4.38 && pos.lng >= -74.94 && pos.lng <= -74.72;
}

interface InnerMapProps {
  activeSector: FlandesSectorDef | null;
  totalReports: number;
  activeSectorReportsCount: number;
  darkMode: boolean;
  heightClassName: string;
  gestureHandling: 'cooperative' | 'greedy';
  onReportForSector: (sectorId?: string) => void;
}

function FlandesGoogleMapCanvas({
  activeSector,
  totalReports,
  activeSectorReportsCount,
  darkMode,
  heightClassName,
  gestureHandling,
  onReportForSector,
}: InnerMapProps) {
  const map = useMap();
  const geocodingLib = useMapsLibrary('geocoding');
  const apiStatus = useApiLoadingStatus();
  const [markerRef, marker] = useAdvancedMarkerRef();

  const [infoOpen, setInfoOpen] = useState(true);
  const [markerPosition, setMarkerPosition] = useState<LatLngPoint>(FLANDES_CENTER);
  const [isExactGeocode, setIsExactGeocode] = useState(false);
  const [resolvingLocation, setResolvingLocation] = useState(false);

  const sessionGeocodeCacheRef = useRef<Record<string, { pos: LatLngPoint; exact: boolean }>>({});
  const lastRequestedKeyRef = useRef<string | null>(null);
  const requestIdRef = useRef(0);

  useEffect(() => {
    if (apiStatus === APILoadingStatus.AUTH_FAILURE) {
      window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
    }
  }, [apiStatus]);

  useEffect(() => {
    if (!activeSector) {
      lastRequestedKeyRef.current = '__flandes_center__';
      setMarkerPosition(FLANDES_CENTER);
      setIsExactGeocode(false);
      setResolvingLocation(false);
      setInfoOpen(true);
      if (map) {
        map.panTo(FLANDES_CENTER);
        map.setZoom(14);
      }
      return;
    }

    const sectorId = activeSector.id;
    const cached = sessionGeocodeCacheRef.current[sectorId];
    if (cached) {
      setMarkerPosition(cached.pos);
      setIsExactGeocode(cached.exact);
      setInfoOpen(true);
      if (map) {
        map.panTo(cached.pos);
        map.setZoom(cached.exact ? 15 : 14);
      }
      return;
    }

    if (!geocodingLib) return;

    const requestKey = `${sectorId}:${activeSector.name}`;
    if (lastRequestedKeyRef.current === requestKey) return;
    lastRequestedKeyRef.current = requestKey;
    const reqId = ++requestIdRef.current;

    setResolvingLocation(true);
    const geocoder = new geocodingLib.Geocoder();

    geocoder
      .geocode({
        address: `${activeSector.name}, Flandes, Tolima, Colombia`,
        region: 'CO',
      })
      .then((res: { results?: Array<{ geometry?: { location?: { lat: () => number; lng: () => number } } }> }) => {
        if (reqId !== requestIdRef.current) return;
        const loc = res.results?.[0]?.geometry?.location;
        if (loc) {
          const candidate = { lat: loc.lat(), lng: loc.lng() };
          if (isInsideFlandesArea(candidate)) {
            sessionGeocodeCacheRef.current[sectorId] = { pos: candidate, exact: true };
            setMarkerPosition(candidate);
            setIsExactGeocode(true);
            setInfoOpen(true);
            if (map) {
              map.panTo(candidate);
              map.setZoom(15);
            }
            return;
          }
        }
        sessionGeocodeCacheRef.current[sectorId] = { pos: FLANDES_CENTER, exact: false };
        setMarkerPosition(FLANDES_CENTER);
        setIsExactGeocode(false);
        setInfoOpen(true);
        if (map) {
          map.panTo(FLANDES_CENTER);
          map.setZoom(14);
        }
      })
      .catch((err: unknown) => {
        if (reqId !== requestIdRef.current) return;
        const msg = err instanceof Error ? err.message : String(err);
        if (
          msg.includes('OVER_QUERY_LIMIT') ||
          msg.includes('RESOURCE_EXHAUSTED') ||
          msg.includes('QuotaExceededError')
        ) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        sessionGeocodeCacheRef.current[sectorId] = { pos: FLANDES_CENTER, exact: false };
        setMarkerPosition(FLANDES_CENTER);
        setIsExactGeocode(false);
      })
      .finally(() => {
        if (reqId === requestIdRef.current) {
          setResolvingLocation(false);
        }
      });
  }, [activeSector, geocodingLib, map]);

  const handleRecenter = useCallback(() => {
    if (!map) return;
    map.panTo(markerPosition);
    map.setZoom(activeSector && isExactGeocode ? 15 : 14);
    setInfoOpen(true);
  }, [activeSector, isExactGeocode, map, markerPosition]);

  const pinPalette = useMemo(() => {
    if (!activeSector) {
      return { background: '#047857', borderColor: '#064e3b', glyphColor: '#ffffff' };
    }
    if (activeSector.zoneType === 'rio') {
      return { background: '#0284c7', borderColor: '#075985', glyphColor: '#ffffff' };
    }
    if (activeSector.zoneType === 'rural') {
      return { background: '#d97706', borderColor: '#92400e', glyphColor: '#ffffff' };
    }
    return { background: '#047857', borderColor: '#064e3b', glyphColor: '#ffffff' };
  }, [activeSector]);

  if (apiStatus === APILoadingStatus.FAILED || apiStatus === APILoadingStatus.AUTH_FAILURE) {
    return (
      <div
        className={`${heightClassName} rounded-2xl border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/30 p-6 flex flex-col items-center justify-center text-center gap-2`}
      >
        <MapPin className="h-7 w-7 text-amber-700 dark:text-amber-400" />
        <p className="text-sm font-bold text-slate-900 dark:text-white">
          No se pudo cargar Google Maps en este momento
        </p>
        <p className="text-xs text-slate-600 dark:text-slate-300 max-w-md">
          Puedes seguir filtrando por barrios y veredas con la vista de zonas o el botón Ampliar.
        </p>
      </div>
    );
  }

  return (
    <div className="relative w-full overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-950">
      <div className={`w-full ${heightClassName}`}>
        <GoogleMap
          mapId="DEMO_MAP_ID"
          defaultCenter={FLANDES_CENTER}
          defaultZoom={14}
          colorScheme={darkMode ? 'DARK' : 'LIGHT'}
          gestureHandling={gestureHandling}
          mapTypeControl={false}
          streetViewControl={false}
          fullscreenControl={false}
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          style={{ width: '100%', height: '100%' }}
        >
          <AdvancedMarker
            ref={markerRef}
            position={markerPosition}
            title={activeSector ? activeSector.name : 'Flandes, Tolima — Municipio'}
            onClick={() => setInfoOpen(true)}
          >
            <Pin
              background={pinPalette.background}
              borderColor={pinPalette.borderColor}
              glyphColor={pinPalette.glyphColor}
              scale={1.15}
            />
          </AdvancedMarker>

          {infoOpen && marker && (
            <InfoWindow
              anchor={marker}
              maxWidth={270}
              onCloseClick={() => setInfoOpen(false)}
            >
              <div className="p-1 space-y-2 text-slate-900">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                    {activeSector
                      ? activeSector.zoneType === 'rural'
                        ? 'Zona rural · Flandes'
                        : activeSector.zoneType === 'rio'
                        ? 'Corredor fluvial'
                        : 'Barrio urbano · Flandes'
                      : 'Flandes, Tolima'}
                  </p>
                  <h4 className="text-sm font-extrabold leading-snug text-slate-900">
                    {activeSector ? activeSector.name : 'Consejo Municipal de Juventudes'}
                  </h4>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  {activeSector
                    ? activeSector.summary
                    : 'Selecciona un barrio o vereda debajo del mapa para enfocar la zona y consultar sus aportes.'}
                </p>
                {activeSector && !isExactGeocode && !resolvingLocation && (
                  <p className="text-[11px] text-slate-500">
                    Ubicado sobre la referencia municipal de Flandes.
                  </p>
                )}
                <div className="flex items-center justify-between gap-2 pt-1 border-t border-slate-200">
                  <span className="text-[11px] font-bold text-slate-700">
                    {activeSector ? activeSectorReportsCount : totalReports}{' '}
                    {(activeSector ? activeSectorReportsCount : totalReports) === 1
                      ? 'aporte'
                      : 'aportes'}
                  </span>
                  <button
                    type="button"
                    onClick={() => onReportForSector(activeSector?.id)}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 hover:bg-emerald-800 px-2.5 py-1 text-[11px] font-bold text-white cursor-pointer"
                  >
                    <Plus className="h-3 w-3" />
                    Reportar
                  </button>
                </div>
              </div>
            </InfoWindow>
          )}
        </GoogleMap>
      </div>

      <div className="absolute top-3 left-3 z-10 flex flex-wrap items-center gap-2 pointer-events-none">
        <span className="pointer-events-auto inline-flex items-center gap-1.5 rounded-xl bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-bold text-slate-800 dark:text-slate-100 shadow-sm">
          <Compass className="h-3.5 w-3.5 text-emerald-700 dark:text-emerald-400" />
          <span>
            {resolvingLocation
              ? 'Ubicando sector...'
              : activeSector
              ? activeSector.shortName
              : 'Flandes, Tolima'}
          </span>
        </span>
        <button
          type="button"
          onClick={handleRecenter}
          title="Centrar mapa"
          className="pointer-events-auto min-h-[32px] inline-flex items-center gap-1 rounded-xl bg-white/95 dark:bg-slate-900/95 border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 shadow-sm cursor-pointer"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          Centrar
        </button>
      </div>
    </div>
  );
}

export function GoogleFlandesMapView({
  activeSector,
  totalReports,
  activeSectorReportsCount,
  darkMode = false,
  heightClassName = 'h-[360px] sm:h-[400px]',
  gestureHandling = 'cooperative',
  onReportForSector,
}: {
  activeSector: FlandesSectorDef | null;
  totalReports: number;
  activeSectorReportsCount: number;
  darkMode?: boolean;
  heightClassName?: string;
  gestureHandling?: 'cooperative' | 'greedy';
  onReportForSector: (sectorId?: string) => void;
}) {
  if (!GOOGLE_MAPS_API_KEY) {
    return (
      <div
        className={`${heightClassName} rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 p-6 flex flex-col items-center justify-center text-center gap-2`}
      >
        <MapPin className="h-7 w-7 text-sky-700 dark:text-sky-400" />
        <p className="text-sm font-bold text-slate-900 dark:text-white">
          Google Maps requiere la clave del entorno
        </p>
        <p className="text-xs text-slate-600 dark:text-slate-300 max-w-md">
          Configura la variable del servidor para activar la vista satelital y callejera. Mientras tanto puedes explorar todas las zonas por macro-sectores.
        </p>
      </div>
    );
  }

  return (
    <APIProvider
      apiKey={GOOGLE_MAPS_API_KEY}
      libraries={['marker', 'geocoding']}
      language="es"
      region="CO"
    >
      <FlandesGoogleMapCanvas
        activeSector={activeSector}
        totalReports={totalReports}
        activeSectorReportsCount={activeSectorReportsCount}
        darkMode={darkMode}
        heightClassName={heightClassName}
        gestureHandling={gestureHandling}
        onReportForSector={onReportForSector}
      />
    </APIProvider>
  );
}
