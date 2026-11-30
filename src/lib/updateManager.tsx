import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { apiRequest } from './apiClient';
import {
  APP_DEFAULT_URGENCY,
  APP_RELEASE_DATE,
  APP_VERSION,
  CHANGELOG_RELEASES,
  getLatestChangelog,
} from './changelog';
import {
  flushAllDrafts,
  useBusyActivityFlag,
  useUnsavedChangesFlag,
} from './unsavedChanges';
import type { AppVersionInfo, ChangelogRelease, UpdateUrgency } from '../types/cmj';
import { useToast } from '../components/ToastProvider';

export type AppUpdateStatus =
  | 'idle'
  | 'checking'
  | 'downloading'
  | 'ready'
  | 'applying'
  | 'reloading'
  | 'error';

export type SnoozePreset = '5m' | '1h' | 'tomorrow' | 'on_close';

export interface OfflineQueuedAction {
  id: string;
  endpoint: string;
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  label: string;
  createdAt: number;
}

const SNOOZE_STORAGE_KEY = 'cmj_update_snooze_until';
const SNOOZE_SESSION_KEY = 'cmj_update_snooze_session';
const SEEN_VERSION_KEY = 'cmj_seen_version';
const LAST_UPDATED_AT_KEY = 'cmj_last_updated_at';
const CHUNK_RELOAD_TS_KEY = 'cmj_chunk_reload_ts';
const OFFLINE_QUEUE_KEY = 'cmj_offline_queue';
const BROADCAST_CHANNEL_NAME = 'cmj-app-updates';

const BASE_POLL_MS = 10 * 60 * 1000;
const PASSIVE_CHECK_THROTTLE_MS = 3 * 60 * 1000;

function compareSemver(a: string, b: string): number {
  const pa = a.split('.').map((n) => parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length, 3); i++) {
    const va = pa[i] || 0;
    const vb = pb[i] || 0;
    if (va < vb) return -1;
    if (va > vb) return 1;
  }
  return 0;
}

function isChunkErrorText(text: string): boolean {
  return /ChunkLoadError|Loading chunk [\d]+ failed|Failed to fetch dynamically imported module|Importing a module script failed/i.test(
    text
  );
}

function readOfflineQueue(): OfflineQueuedAction[] {
  try {
    const raw = localStorage.getItem(OFFLINE_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeOfflineQueue(list: OfflineQueuedAction[]): void {
  try {
    if (list.length === 0) {
      localStorage.removeItem(OFFLINE_QUEUE_KEY);
    } else {
      localStorage.setItem(OFFLINE_QUEUE_KEY, JSON.stringify(list.slice(0, 20)));
    }
  } catch {
    // ignore
  }
}

interface UpdateContextValue {
  version: string;
  buildId: string;
  releaseDate: string;
  lastUpdatedAt: string | null;
  status: AppUpdateStatus;
  urgency: UpdateUrgency;
  updateAvailable: boolean;
  progressPct: number;
  serverVersionInfo: AppVersionInfo | null;
  changelog: ChangelogRelease[];
  changelogOpen: boolean;
  hasUnsavedWork: boolean;
  isBusy: boolean;
  snoozedUntil: number;
  snoozedOnClose: boolean;
  isOnline: boolean;
  justReconnected: boolean;
  pendingOfflineQueueCount: number;
  checkForUpdates: (manual?: boolean) => Promise<boolean>;
  applyUpdate: () => Promise<void>;
  snoozeUpdate: (preset: SnoozePreset) => void;
  openChangelog: () => void;
  dismissChangelog: () => void;
  enqueueOfflineAction: (action: Omit<OfflineQueuedAction, 'id' | 'createdAt'>) => void;
}

const currentVersion =
  typeof __APP_VERSION__ !== 'undefined' && __APP_VERSION__ ? __APP_VERSION__ : APP_VERSION;
const currentBuildId =
  typeof __BUILD_ID__ !== 'undefined' && __BUILD_ID__ ? __BUILD_ID__ : currentVersion;

const UpdateContext = createContext<UpdateContextValue>({
  version: currentVersion,
  buildId: currentBuildId,
  releaseDate: APP_RELEASE_DATE,
  lastUpdatedAt: null,
  status: 'idle',
  urgency: APP_DEFAULT_URGENCY,
  updateAvailable: false,
  progressPct: 0,
  serverVersionInfo: null,
  changelog: CHANGELOG_RELEASES,
  changelogOpen: false,
  hasUnsavedWork: false,
  isBusy: false,
  snoozedUntil: 0,
  snoozedOnClose: false,
  isOnline: true,
  justReconnected: false,
  pendingOfflineQueueCount: 0,
  checkForUpdates: async () => false,
  applyUpdate: async () => {},
  snoozeUpdate: () => {},
  openChangelog: () => {},
  dismissChangelog: () => {},
  enqueueOfflineAction: () => {},
});

export function useAppUpdate(): UpdateContextValue {
  return useContext(UpdateContext);
}

export function UpdateProvider({ children }: { children: React.ReactNode }) {
  const { showToast } = useToast();
  const hasUnsavedWork = useUnsavedChangesFlag();
  const isBusyActivity = useBusyActivityFlag();
  const isBusy = hasUnsavedWork || isBusyActivity;

  const [registration, setRegistration] = useState<ServiceWorkerRegistration | null>(null);
  const [status, setStatus] = useState<AppUpdateStatus>('idle');
  const [progressPct, setProgressPct] = useState<number>(0);
  const [serverVersionInfo, setServerVersionInfo] = useState<AppVersionInfo | null>(null);
  const [serverUpdateDetected, setServerUpdateDetected] = useState(false);

  const [snoozedUntil, setSnoozedUntil] = useState<number>(() => {
    try {
      const raw = localStorage.getItem(SNOOZE_STORAGE_KEY);
      const val = raw ? parseInt(raw, 10) : 0;
      return val > Date.now() ? val : 0;
    } catch {
      return 0;
    }
  });
  const [snoozedOnClose, setSnoozedOnClose] = useState<boolean>(() => {
    try {
      return sessionStorage.getItem(SNOOZE_SESSION_KEY) === '1';
    } catch {
      return false;
    }
  });

  const [changelogOpen, setChangelogOpen] = useState(false);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string | null>(() => {
    try {
      return localStorage.getItem(LAST_UPDATED_AT_KEY);
    } catch {
      return null;
    }
  });

  const [isOnline, setIsOnline] = useState<boolean>(
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [justReconnected, setJustReconnected] = useState(false);
  const [pendingOfflineQueueCount, setPendingOfflineQueueCount] = useState<number>(
    () => readOfflineQueue().length
  );

  const lastPassiveCheckRef = useRef<number>(0);
  const consecutiveFailuresRef = useRef<number>(0);
  const bcRef = useRef<BroadcastChannel | null>(null);
  const flushingQueueRef = useRef(false);

  const {
    offlineReady: [offlineReady, setOfflineReady],
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW(_swUrl, reg) {
      if (reg) setRegistration(reg);
    },
    onRegisterError() {
      // Silencioso en entornos sin soporte SW
    },
  });

  useEffect(() => {
    if (!offlineReady) return;
    showToast('Portal listo para consulta sin conexión', 'success');
    setOfflineReady(false);
  }, [offlineReady, setOfflineReady, showToast]);

  // Mostrar novedades automáticamente una vez al subir de versión
  useEffect(() => {
    try {
      const prevSeen = localStorage.getItem(SEEN_VERSION_KEY);
      if (prevSeen && compareSemver(prevSeen, currentVersion) < 0) {
        const nowIso = new Date().toISOString();
        localStorage.setItem(LAST_UPDATED_AT_KEY, nowIso);
        setLastUpdatedAt(nowIso);
        setChangelogOpen(true);
      }
      localStorage.setItem(SEEN_VERSION_KEY, currentVersion);
    } catch {
      // ignore
    }
  }, []);

  // BroadcastChannel entre pestañas
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const ch = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
    bcRef.current = ch;
    ch.onmessage = (event) => {
      const data = event.data as { type?: string; until?: number };
      if (!data?.type) return;
      if (data.type === 'SNOOZE_UNTIL' && typeof data.until === 'number') {
        setSnoozedUntil(data.until);
      } else if (data.type === 'RELOAD_FOR_UPDATE') {
        flushAllDrafts();
        setStatus('reloading');
        window.location.reload();
      }
    };
    return () => {
      ch.close();
      bcRef.current = null;
    };
  }, []);

  const triggerChunkRecovery = useCallback((reason: string) => {
    if (!isChunkErrorText(reason)) return;
    try {
      const lastTs = parseInt(sessionStorage.getItem(CHUNK_RELOAD_TS_KEY) || '0', 10);
      if (Date.now() - lastTs < 60_000) return;
      sessionStorage.setItem(CHUNK_RELOAD_TS_KEY, String(Date.now()));
    } catch {
      // ignore
    }
    flushAllDrafts();
    showToast(
      'Se detectó una actualización recién publicada',
      'info',
      'Recargando módulo actualizado automáticamente...'
    );
    window.setTimeout(() => {
      window.location.reload();
    }, 800);
  }, [showToast]);

  // Captura global de errores de chunks obsoletos tras un despliegue
  useEffect(() => {
    const onPreloadError = (e: Event) => {
      e.preventDefault?.();
      triggerChunkRecovery('Failed to fetch dynamically imported module');
    };
    const onWindowError = (e: ErrorEvent) => {
      const msg = e.message || e.error?.message || '';
      if (isChunkErrorText(msg)) {
        triggerChunkRecovery(msg);
      }
    };
    const onRejection = (e: PromiseRejectionEvent) => {
      const msg = String(e.reason?.message || e.reason || '');
      if (isChunkErrorText(msg)) {
        triggerChunkRecovery(msg);
      }
    };

    window.addEventListener('vite:preloadError', onPreloadError);
    window.addEventListener('error', onWindowError);
    window.addEventListener('unhandledrejection', onRejection);
    return () => {
      window.removeEventListener('vite:preloadError', onPreloadError);
      window.removeEventListener('error', onWindowError);
      window.removeEventListener('unhandledrejection', onRejection);
    };
  }, [triggerChunkRecovery]);

  // Cola offline y detección de reconexión
  const flushOfflineQueue = useCallback(async () => {
    if (flushingQueueRef.current || !navigator.onLine) return;
    const queue = readOfflineQueue();
    if (queue.length === 0) return;
    flushingQueueRef.current = true;
    const remaining: OfflineQueuedAction[] = [];
    let syncedCount = 0;

    for (const item of queue) {
      try {
        await apiRequest(item.endpoint, {
          method: item.method,
          body: item.body,
          skipRefresh: true,
        });
        syncedCount++;
      } catch {
        remaining.push(item);
      }
    }

    writeOfflineQueue(remaining);
    setPendingOfflineQueueCount(remaining.length);
    flushingQueueRef.current = false;

    if (syncedCount > 0) {
      showToast(
        `${syncedCount} acción(es) pendiente(s) sincronizada(s)`,
        'success',
        remaining.length > 0 ? `${remaining.length} aún en espera.` : undefined
      );
    }
  }, [showToast]);

  const enqueueOfflineAction = useCallback(
    (action: Omit<OfflineQueuedAction, 'id' | 'createdAt'>) => {
      const prev = readOfflineQueue();
      const next: OfflineQueuedAction[] = [
        ...prev,
        {
          ...action,
          id: `oq-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          createdAt: Date.now(),
        },
      ];
      writeOfflineQueue(next);
      setPendingOfflineQueueCount(next.length);
      showToast('Guardado en cola local sin conexión', 'info', `Se enviará al volver internet: ${action.label}`);
    },
    [showToast]
  );

  const checkForUpdates = useCallback(
    async (manual = false): Promise<boolean> => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        if (manual) showToast('Sin conexión a internet para verificar actualizaciones', 'info');
        return false;
      }
      const conn = (navigator as unknown as { connection?: { saveData?: boolean } }).connection;
      if (!manual && (document.visibilityState === 'hidden' || conn?.saveData)) {
        return false;
      }

      if (manual) {
        setStatus('checking');
        setProgressPct(25);
      }

      try {
        const res = await fetch('/api/version', { cache: 'no-store' });
        if (!res.ok) throw new Error('HTTP version error');
        const info = (await res.json()) as AppVersionInfo;
        setServerVersionInfo(info);
        consecutiveFailuresRef.current = 0;

        const newerVersion = compareSemver(currentVersion, info.version) < 0;
        const belowMin = Boolean(
          info.minSupportedVersion && compareSemver(currentVersion, info.minSupportedVersion) < 0
        );
        const hasUpdate = newerVersion || belowMin || needRefresh;

        if (registration) {
          await registration.update().catch(() => undefined);
        }

        if (hasUpdate) {
          setServerUpdateDetected(true);
          setStatus('ready');
          setProgressPct(100);
          if (manual) {
            setSnoozedUntil(0);
            setSnoozedOnClose(false);
            try {
              localStorage.removeItem(SNOOZE_STORAGE_KEY);
              sessionStorage.removeItem(SNOOZE_SESSION_KEY);
            } catch {
              // ignore
            }
          }
          return true;
        }

        if (manual) {
          setStatus('idle');
          setProgressPct(0);
          showToast(`Estás usando la versión más reciente (v${currentVersion})`, 'success');
        }
        return false;
      } catch {
        consecutiveFailuresRef.current = Math.min(4, consecutiveFailuresRef.current + 1);
        if (manual) {
          setStatus('error');
          showToast('No fue posible verificar actualizaciones en este momento', 'error');
        }
        return false;
      }
    },
    [needRefresh, registration, showToast]
  );

  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      setJustReconnected(true);
      window.setTimeout(() => setJustReconnected(false), 3800);
      void flushOfflineQueue();
      const now = Date.now();
      if (now - lastPassiveCheckRef.current >= PASSIVE_CHECK_THROTTLE_MS) {
        lastPassiveCheckRef.current = now;
        void checkForUpdates(false);
      }
    };
    const onOffline = () => {
      setIsOnline(false);
      setJustReconnected(false);
    };

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [checkForUpdates, flushOfflineQueue]);

  // Polling con backoff exponencial + listeners de foco/visibilidad (pausado si pestaña oculta o saveData)
  useEffect(() => {
    const initialTimer = window.setTimeout(() => {
      void checkForUpdates(false);
    }, 4500);

    let pollTimer: number | undefined;
    const scheduleNextPoll = () => {
      const factor = Math.pow(2, consecutiveFailuresRef.current);
      const delay = Math.min(30 * 60 * 1000, BASE_POLL_MS * factor);
      pollTimer = window.setTimeout(async () => {
        await checkForUpdates(false);
        scheduleNextPoll();
      }, delay);
    };
    scheduleNextPoll();

    const onPassiveTrigger = () => {
      if (document.visibilityState === 'hidden') return;
      const now = Date.now();
      if (now - lastPassiveCheckRef.current < PASSIVE_CHECK_THROTTLE_MS) return;
      lastPassiveCheckRef.current = now;
      void checkForUpdates(false);
    };

    document.addEventListener('visibilitychange', onPassiveTrigger);
    window.addEventListener('focus', onPassiveTrigger);
    return () => {
      window.clearTimeout(initialTimer);
      if (pollTimer) window.clearTimeout(pollTimer);
      document.removeEventListener('visibilitychange', onPassiveTrigger);
      window.removeEventListener('focus', onPassiveTrigger);
    };
  }, [checkForUpdates]);

  // Sincronizar estado ready cuando el SW detecta nueva compilación
  useEffect(() => {
    if (needRefresh && status !== 'applying' && status !== 'reloading') {
      setStatus('ready');
      setProgressPct(100);
    }
  }, [needRefresh, status]);

  // Expiración del temporizador de snooze
  useEffect(() => {
    if (!snoozedUntil) return;
    const remaining = snoozedUntil - Date.now();
    if (remaining <= 0) {
      setSnoozedUntil(0);
      return;
    }
    const timer = window.setTimeout(() => setSnoozedUntil(0), remaining + 100);
    return () => window.clearTimeout(timer);
  }, [snoozedUntil]);

  const applyUpdate = useCallback(async () => {
    flushAllDrafts();
    setStatus('applying');
    setProgressPct(65);

    try {
      const nowIso = new Date().toISOString();
      localStorage.setItem(LAST_UPDATED_AT_KEY, nowIso);
      setLastUpdatedAt(nowIso);
      localStorage.removeItem(SNOOZE_STORAGE_KEY);
      sessionStorage.removeItem(SNOOZE_SESSION_KEY);
    } catch {
      // ignore
    }

    try {
      if (needRefresh) {
        await updateServiceWorker(true);
      }
      setProgressPct(100);
      setStatus('reloading');
      bcRef.current?.postMessage({ type: 'RELOAD_FOR_UPDATE' });
      window.setTimeout(() => {
        window.location.reload();
      }, 350);
    } catch {
      setStatus('error');
      showToast('No se pudo aplicar automáticamente. Recarga manualmente.', 'error');
    }
  }, [needRefresh, showToast, updateServiceWorker]);

  const snoozeUpdate = useCallback((preset: SnoozePreset) => {
    if (preset === 'on_close') {
      setSnoozedOnClose(true);
      try {
        sessionStorage.setItem(SNOOZE_SESSION_KEY, '1');
      } catch {
        // ignore
      }
      return;
    }

    let until = Date.now() + 5 * 60 * 1000;
    if (preset === '1h') {
      until = Date.now() + 60 * 60 * 1000;
    } else if (preset === 'tomorrow') {
      const d = new Date();
      d.setHours(24, 8, 0, 0);
      until = d.getTime();
    }

    setSnoozedUntil(until);
    try {
      localStorage.setItem(SNOOZE_STORAGE_KEY, String(until));
    } catch {
      // ignore
    }
    bcRef.current?.postMessage({ type: 'SNOOZE_UNTIL', until });
  }, []);

  const urgency = useMemo<UpdateUrgency>(() => {
    if (
      serverVersionInfo?.minSupportedVersion &&
      compareSemver(currentVersion, serverVersionInfo.minSupportedVersion) < 0
    ) {
      return 'critical';
    }
    return serverVersionInfo?.urgency || getLatestChangelog().urgency || APP_DEFAULT_URGENCY;
  }, [serverVersionInfo]);

  const updateAvailable = needRefresh || serverUpdateDetected;

  const value = useMemo<UpdateContextValue>(
    () => ({
      version: currentVersion,
      buildId: currentBuildId,
      releaseDate: APP_RELEASE_DATE,
      lastUpdatedAt,
      status,
      urgency,
      updateAvailable,
      progressPct,
      serverVersionInfo,
      changelog: serverVersionInfo?.changelog?.length
        ? serverVersionInfo.changelog
        : CHANGELOG_RELEASES,
      changelogOpen,
      hasUnsavedWork,
      isBusy,
      snoozedUntil,
      snoozedOnClose,
      isOnline,
      justReconnected,
      pendingOfflineQueueCount,
      checkForUpdates,
      applyUpdate,
      snoozeUpdate,
      openChangelog: () => setChangelogOpen(true),
      dismissChangelog: () => setChangelogOpen(false),
      enqueueOfflineAction,
    }),
    [
      lastUpdatedAt,
      status,
      urgency,
      updateAvailable,
      progressPct,
      serverVersionInfo,
      changelogOpen,
      hasUnsavedWork,
      isBusy,
      snoozedUntil,
      snoozedOnClose,
      isOnline,
      justReconnected,
      pendingOfflineQueueCount,
      checkForUpdates,
      applyUpdate,
      snoozeUpdate,
      enqueueOfflineAction,
    ]
  );

  return <UpdateContext.Provider value={value}>{children}</UpdateContext.Provider>;
}
