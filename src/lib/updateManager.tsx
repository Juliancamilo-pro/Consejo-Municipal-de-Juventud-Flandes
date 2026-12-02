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

export type SnoozePreset = '6h' | 'tomorrow' | 'on_close';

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
const DISMISSED_VERSION_KEY = 'cmj_dismissed_update_version';
const SEEN_VERSION_KEY = 'cmj_seen_version';
const LAST_CHECK_TS_KEY = 'cmj_update_last_check_ts';
const LAST_UPDATED_AT_KEY = 'cmj_last_updated_at';
const APPLIED_GUARD_KEY = 'cmj_update_applied_guard';
const CHUNK_RELOAD_TS_KEY = 'cmj_chunk_reload_ts';
const OFFLINE_QUEUE_KEY = 'cmj_offline_queue';
const BROADCAST_CHANNEL_NAME = 'cmj-app-updates';

const BASE_POLL_MS = 60 * 60 * 1000; // Máximo cada 60 minutos
const MAX_POLL_BACKOFF_MS = 4 * 60 * 60 * 1000; // Hasta 4 horas con fallos
const PASSIVE_CHECK_THROTTLE_MS = 30 * 60 * 1000; // Mínimo 30 min para focus/visibility/online
const MIN_SNOOZE_MS = 6 * 60 * 60 * 1000; // Posponer mínimo 6 horas
const ANTI_LOOP_COOLDOWN_MS = 15 * 60 * 1000; // 15 min de protección tras actualizar
const IDLE_AUTO_APPLY_MS = 4 * 60 * 1000; // 4 min de inactividad total antes de auto-aplicar SW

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
  return /ChunkLoadError|Loading (?:CSS )?chunk [\d]+ failed|Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Failed to load module script|Unable to preload CSS|MIME type/i.test(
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

interface AppliedGuard {
  version: string;
  buildId: string;
  ts: number;
}

function readAppliedGuard(): AppliedGuard | null {
  try {
    const raw = localStorage.getItem(APPLIED_GUARD_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<AppliedGuard>;
    if (typeof parsed.version === 'string' && typeof parsed.ts === 'number') {
      return {
        version: parsed.version,
        buildId: typeof parsed.buildId === 'string' ? parsed.buildId : parsed.version,
        ts: parsed.ts,
      };
    }
    return null;
  } catch {
    return null;
  }
}

function writeAppliedGuard(guard: AppliedGuard): void {
  try {
    localStorage.setItem(APPLIED_GUARD_KEY, JSON.stringify(guard));
  } catch {
    // ignore
  }
}

function readLastCheckTs(): number {
  try {
    const raw = localStorage.getItem(LAST_CHECK_TS_KEY);
    return raw ? parseInt(raw, 10) || 0 : 0;
  } catch {
    return 0;
  }
}

function writeLastCheckTs(ts: number): void {
  try {
    localStorage.setItem(LAST_CHECK_TS_KEY, String(ts));
  } catch {
    // ignore
  }
}

function isTextInputElement(target: EventTarget | null): boolean {
  if (!target || !(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  if (tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (tag === 'INPUT') {
    const type = (target as HTMLInputElement).type?.toLowerCase() || 'text';
    return !['button', 'submit', 'reset', 'checkbox', 'radio', 'file', 'hidden'].includes(type);
  }
  return false;
}

interface UpdateContextValue {
  version: string;
  buildId: string;
  releaseDate: string;
  lastUpdatedAt: string | null;
  status: AppUpdateStatus;
  urgency: UpdateUrgency;
  updateAvailable: boolean;
  shouldShowUpdateChip: boolean;
  shouldShowHeaderIndicator: boolean;
  targetUpdateVersion: string;
  progressPct: number;
  serverVersionInfo: AppVersionInfo | null;
  changelog: ChangelogRelease[];
  changelogOpen: boolean;
  hasUnsavedWork: boolean;
  isBusy: boolean;
  snoozedUntil: number;
  snoozedOnClose: boolean;
  dismissedVersion: string | null;
  isOnline: boolean;
  justReconnected: boolean;
  pendingOfflineQueueCount: number;
  checkForUpdates: (manual?: boolean) => Promise<boolean>;
  applyUpdate: () => Promise<void>;
  snoozeUpdate: (preset?: SnoozePreset) => void;
  dismissUpdateForVersion: () => void;
  revealUpdateChipFromHeader: () => void;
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
  shouldShowUpdateChip: false,
  shouldShowHeaderIndicator: false,
  targetUpdateVersion: currentVersion,
  progressPct: 0,
  serverVersionInfo: null,
  changelog: CHANGELOG_RELEASES,
  changelogOpen: false,
  hasUnsavedWork: false,
  isBusy: false,
  snoozedUntil: 0,
  snoozedOnClose: false,
  dismissedVersion: null,
  isOnline: true,
  justReconnected: false,
  pendingOfflineQueueCount: 0,
  checkForUpdates: async () => false,
  applyUpdate: async () => {},
  snoozeUpdate: () => {},
  dismissUpdateForVersion: () => {},
  revealUpdateChipFromHeader: () => {},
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
  const [isTypingInInput, setIsTypingInInput] = useState(false);
  const isBusy = hasUnsavedWork || isBusyActivity || isTypingInInput;

  const [registration, setRegistration] = useState<ServiceWorkerRegistration | null>(null);
  const [status, setStatus] = useState<AppUpdateStatus>('idle');
  const [progressPct, setProgressPct] = useState<number>(0);
  const [serverVersionInfo, setServerVersionInfo] = useState<AppVersionInfo | null>(null);
  const [serverUpdateDetected, setServerUpdateDetected] = useState(false);
  const [forceShowFromHeader, setForceShowFromHeader] = useState(false);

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

  const [dismissedVersion, setDismissedVersion] = useState<string | null>(() => {
    try {
      return localStorage.getItem(DISMISSED_VERSION_KEY);
    } catch {
      return null;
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

  const lastPassiveCheckRef = useRef<number>(readLastCheckTs());
  const consecutiveFailuresRef = useRef<number>(0);
  const bcRef = useRef<BroadcastChannel | null>(null);
  const flushingQueueRef = useRef(false);
  const lastInteractionRef = useRef<number>(Date.now());
  const autoApplyTriggeredRef = useRef(false);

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
    setOfflineReady(false);
  }, [offlineReady, setOfflineReady]);

  // Rastrear foco en campos de texto / formularios para no interrumpir nunca al usuario
  useEffect(() => {
    const onFocusIn = (e: FocusEvent) => {
      lastInteractionRef.current = Date.now();
      if (isTextInputElement(e.target)) {
        setIsTypingInInput(true);
      }
    };
    const onFocusOut = () => {
      window.setTimeout(() => {
        setIsTypingInInput(isTextInputElement(document.activeElement));
      }, 60);
    };
    const onActivity = () => {
      lastInteractionRef.current = Date.now();
    };

    document.addEventListener('focusin', onFocusIn);
    document.addEventListener('focusout', onFocusOut);
    window.addEventListener('pointerdown', onActivity, { passive: true });
    window.addEventListener('keydown', onActivity, { passive: true });
    return () => {
      document.removeEventListener('focusin', onFocusIn);
      document.removeEventListener('focusout', onFocusOut);
      window.removeEventListener('pointerdown', onActivity);
      window.removeEventListener('keydown', onActivity);
    };
  }, []);

  // Mostrar novedades automáticamente una sola vez al subir de versión (nunca si está ocupado)
  useEffect(() => {
    try {
      const prevSeen = localStorage.getItem(SEEN_VERSION_KEY);
      if (prevSeen && compareSemver(prevSeen, currentVersion) < 0) {
        localStorage.setItem(SEEN_VERSION_KEY, currentVersion);
        const nowIso = new Date().toISOString();
        localStorage.setItem(LAST_UPDATED_AT_KEY, nowIso);
        setLastUpdatedAt(nowIso);
        // Solo abrir novedades si no hay trabajo activo al iniciar
        if (!hasUnsavedWork && !isBusyActivity) {
          setChangelogOpen(true);
          bcRef.current?.postMessage({ type: 'CHANGELOG_SEEN', version: currentVersion });
        }
      } else if (prevSeen !== currentVersion) {
        localStorage.setItem(SEEN_VERSION_KEY, currentVersion);
      }
    } catch {
      // ignore
    }
    // Solo al montar la app para esta versión
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // BroadcastChannel entre pestañas para sincronizar snooze, descarte, changelog y recargas
  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const ch = new BroadcastChannel(BROADCAST_CHANNEL_NAME);
    bcRef.current = ch;
    ch.onmessage = (event) => {
      const data = event.data as {
        type?: string;
        until?: number;
        version?: string;
      };
      if (!data?.type) return;
      if (data.type === 'SNOOZE_UNTIL' && typeof data.until === 'number') {
        setSnoozedUntil(data.until);
        try {
          localStorage.setItem(SNOOZE_STORAGE_KEY, String(data.until));
        } catch {
          // ignore
        }
      } else if (data.type === 'DISMISS_VERSION' && typeof data.version === 'string') {
        setDismissedVersion(data.version);
        try {
          localStorage.setItem(DISMISSED_VERSION_KEY, data.version);
        } catch {
          // ignore
        }
      } else if (data.type === 'CHANGELOG_SEEN' && typeof data.version === 'string') {
        try {
          localStorage.setItem(SEEN_VERSION_KEY, data.version);
        } catch {
          // ignore
        }
        setChangelogOpen(false);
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

  const triggerChunkRecovery = useCallback(
    (reason: string) => {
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
        'Módulo actualizado disponible',
        'info',
        'Recargando vista actualizada...'
      );
      window.setTimeout(async () => {
        try {
          if ('serviceWorker' in navigator) {
            const regs = await navigator.serviceWorker.getRegistrations();
            await Promise.all(regs.map((r) => r.unregister().catch(() => false)));
          }
          if ('caches' in window) {
            const names = await caches.keys();
            await Promise.all(
              names
                .filter((name) => name.includes('workbox') || name.includes('precache'))
                .map((name) => caches.delete(name).catch(() => false))
            );
          }
        } catch {
          // ignore
        }
        window.location.reload();
      }, 650);
    },
    [showToast]
  );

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
      showToast(
        'Guardado en cola local sin conexión',
        'info',
        `Se enviará al volver internet: ${action.label}`
      );
    },
    [showToast]
  );

  // Calcular si needRefresh está bloqueado por anti-loop reciente tras recarga
  const isAppliedRecently = useMemo(() => {
    const guard = readAppliedGuard();
    if (!guard) return false;
    if (Date.now() - guard.ts > ANTI_LOOP_COOLDOWN_MS) return false;
    const serverVer = serverVersionInfo?.version || currentVersion;
    return compareSemver(serverVer, guard.version) <= 0;
  }, [serverVersionInfo]);

  const checkForUpdates = useCallback(
    async (manual = false): Promise<boolean> => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        if (manual) showToast('Sin conexión a internet para verificar actualizaciones', 'info');
        return false;
      }

      if (!manual) {
        const conn = (navigator as unknown as { connection?: { saveData?: boolean } }).connection;
        if (document.visibilityState === 'hidden' || conn?.saveData) {
          return false;
        }
        // Respetar snooze en chequeos pasivos
        if (snoozedOnClose || snoozedUntil > Date.now()) {
          return false;
        }
      }

      const now = Date.now();
      lastPassiveCheckRef.current = now;
      writeLastCheckTs(now);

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

        const guard = readAppliedGuard();
        const antiLoopActive = Boolean(
          guard &&
            Date.now() - guard.ts < ANTI_LOOP_COOLDOWN_MS &&
            compareSemver(info.version, guard.version) <= 0
        );

        if (registration && !antiLoopActive) {
          await registration.update().catch(() => undefined);
        }

        const swWaiting = needRefresh && !antiLoopActive;
        const hasUpdate = newerVersion || belowMin || swWaiting;

        if (hasUpdate && (!antiLoopActive || manual)) {
          setServerUpdateDetected(newerVersion || belowMin);
          setStatus('ready');
          setProgressPct(100);
          if (manual) {
            setSnoozedUntil(0);
            setSnoozedOnClose(false);
            setDismissedVersion(null);
            setForceShowFromHeader(true);
            try {
              localStorage.removeItem(SNOOZE_STORAGE_KEY);
              localStorage.removeItem(DISMISSED_VERSION_KEY);
              sessionStorage.removeItem(SNOOZE_SESSION_KEY);
            } catch {
              // ignore
            }
          }
          return true;
        }

        setServerUpdateDetected(false);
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
    [needRefresh, registration, showToast, snoozedOnClose, snoozedUntil]
  );

  // Versión efectiva que se está anunciando (para no repetir aviso por la misma versión)
  const targetUpdateVersion = useMemo(() => {
    if (serverVersionInfo?.version && compareSemver(currentVersion, serverVersionInfo.version) < 0) {
      return serverVersionInfo.version;
    }
    if (needRefresh && serverVersionInfo?.buildId) {
      return `${serverVersionInfo.version}-${serverVersionInfo.buildId}`;
    }
    if (needRefresh) {
      return `${currentVersion}-sw`;
    }
    return serverVersionInfo?.version || currentVersion;
  }, [needRefresh, serverVersionInfo]);

  const effectiveNeedRefresh = needRefresh && !isAppliedRecently;
  const updateAvailable = effectiveNeedRefresh || serverUpdateDetected;

  const isSnoozed = snoozedOnClose || snoozedUntil > Date.now();
  const isDismissedForVersion = Boolean(dismissedVersion && dismissedVersion === targetUpdateVersion);

  useEffect(() => {
    const onOnline = () => {
      setIsOnline(true);
      setJustReconnected(true);
      window.setTimeout(() => setJustReconnected(false), 3800);
      void flushOfflineQueue();
      const now = Date.now();
      if (now - lastPassiveCheckRef.current >= PASSIVE_CHECK_THROTTLE_MS) {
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

  // Polling máximo cada 60 min + listeners focus/visibility throttled a > 30 min
  useEffect(() => {
    const sinceLast = Date.now() - lastPassiveCheckRef.current;
    const initialDelay = sinceLast >= PASSIVE_CHECK_THROTTLE_MS ? 8000 : PASSIVE_CHECK_THROTTLE_MS - sinceLast;
    const initialTimer = window.setTimeout(() => {
      if (Date.now() - lastPassiveCheckRef.current >= PASSIVE_CHECK_THROTTLE_MS) {
        void checkForUpdates(false);
      }
    }, initialDelay);

    let pollTimer: number | undefined;
    const scheduleNextPoll = () => {
      const factor = Math.pow(2, consecutiveFailuresRef.current);
      const delay = Math.min(MAX_POLL_BACKOFF_MS, BASE_POLL_MS * factor);
      pollTimer = window.setTimeout(async () => {
        if (Date.now() - lastPassiveCheckRef.current >= PASSIVE_CHECK_THROTTLE_MS) {
          await checkForUpdates(false);
        }
        scheduleNextPoll();
      }, delay);
    };
    scheduleNextPoll();

    const onPassiveTrigger = () => {
      if (document.visibilityState === 'hidden') return;
      const now = Date.now();
      if (now - lastPassiveCheckRef.current < PASSIVE_CHECK_THROTTLE_MS) return;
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

  // Sincronizar estado ready solo si needRefresh no está bloqueado por loop ni descartado
  useEffect(() => {
    if (effectiveNeedRefresh && !isDismissedForVersion && status === 'idle') {
      setStatus('ready');
      setProgressPct(100);
    }
  }, [effectiveNeedRefresh, isDismissedForVersion, status]);

  // Expiración del temporizador de snooze (mínimo 6h)
  useEffect(() => {
    if (!snoozedUntil) return;
    const remaining = snoozedUntil - Date.now();
    if (remaining <= 0) {
      setSnoozedUntil(0);
      try {
        localStorage.removeItem(SNOOZE_STORAGE_KEY);
      } catch {
        // ignore
      }
      return;
    }
    const timer = window.setTimeout(() => {
      setSnoozedUntil(0);
      try {
        localStorage.removeItem(SNOOZE_STORAGE_KEY);
      } catch {
        // ignore
      }
    }, remaining + 100);
    return () => window.clearTimeout(timer);
  }, [snoozedUntil]);

  const applyUpdate = useCallback(async () => {
    flushAllDrafts();
    setStatus('applying');
    setProgressPct(65);
    setForceShowFromHeader(false);

    const appliedVer = serverVersionInfo?.version || currentVersion;
    const appliedBuild = serverVersionInfo?.buildId || currentBuildId;

    try {
      const nowIso = new Date().toISOString();
      localStorage.setItem(LAST_UPDATED_AT_KEY, nowIso);
      setLastUpdatedAt(nowIso);
      writeAppliedGuard({
        version: appliedVer,
        buildId: appliedBuild,
        ts: Date.now(),
      });
      localStorage.removeItem(SNOOZE_STORAGE_KEY);
      sessionStorage.removeItem(SNOOZE_SESSION_KEY);
      if (targetUpdateVersion) {
        localStorage.setItem(DISMISSED_VERSION_KEY, targetUpdateVersion);
      }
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
      showToast('No se pudo aplicar automáticamente. Recarga la página manualmente.', 'error');
    }
  }, [
    needRefresh,
    serverVersionInfo,
    showToast,
    targetUpdateVersion,
    updateServiceWorker,
  ]);

  // Auto-aplicar SOLO cuando el usuario no esté haciendo nada (idle / pestaña oculta), nunca en mitad de una tarea
  useEffect(() => {
    if (
      !updateAvailable ||
      !effectiveNeedRefresh ||
      isBusy ||
      isAppliedRecently ||
      autoApplyTriggeredRef.current ||
      status === 'applying' ||
      status === 'reloading'
    ) {
      return;
    }

    const tryAutoApplyWhenSafe = () => {
      if (autoApplyTriggeredRef.current) return;
      if (isTextInputElement(document.activeElement)) return;
      autoApplyTriggeredRef.current = true;
      void applyUpdate();
    };

    const onVisibilityForIdle = () => {
      if (document.visibilityState === 'hidden' && !isDismissedForVersion && !isSnoozed) {
        tryAutoApplyWhenSafe();
      }
    };

    const idleInterval = window.setInterval(() => {
      if (
        !isDismissedForVersion &&
        !isSnoozed &&
        Date.now() - lastInteractionRef.current >= IDLE_AUTO_APPLY_MS
      ) {
        tryAutoApplyWhenSafe();
      }
    }, 60_000);

    document.addEventListener('visibilitychange', onVisibilityForIdle);
    return () => {
      window.clearInterval(idleInterval);
      document.removeEventListener('visibilitychange', onVisibilityForIdle);
    };
  }, [
    applyUpdate,
    effectiveNeedRefresh,
    isAppliedRecently,
    isBusy,
    isDismissedForVersion,
    isSnoozed,
    status,
    updateAvailable,
  ]);

  const snoozeUpdate = useCallback((preset: SnoozePreset = '6h') => {
    setForceShowFromHeader(false);
    if (preset === 'on_close') {
      setSnoozedOnClose(true);
      try {
        sessionStorage.setItem(SNOOZE_SESSION_KEY, '1');
      } catch {
        // ignore
      }
      return;
    }

    let until = Date.now() + MIN_SNOOZE_MS;
    if (preset === 'tomorrow') {
      const d = new Date();
      d.setHours(24, 8, 0, 0);
      until = Math.max(until, d.getTime());
    }

    setSnoozedUntil(until);
    try {
      localStorage.setItem(SNOOZE_STORAGE_KEY, String(until));
    } catch {
      // ignore
    }
    bcRef.current?.postMessage({ type: 'SNOOZE_UNTIL', until });
  }, []);

  const dismissUpdateForVersion = useCallback(() => {
    setForceShowFromHeader(false);
    setDismissedVersion(targetUpdateVersion);
    try {
      localStorage.setItem(DISMISSED_VERSION_KEY, targetUpdateVersion);
    } catch {
      // ignore
    }
    bcRef.current?.postMessage({ type: 'DISMISS_VERSION', version: targetUpdateVersion });
  }, [targetUpdateVersion]);

  const revealUpdateChipFromHeader = useCallback(() => {
    setForceShowFromHeader(true);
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

  const canSurfaceNotice =
    updateAvailable &&
    !isAppliedRecently &&
    (forceShowFromHeader || (!isSnoozed && !isDismissedForVersion));

  // Si el usuario está escribiendo, grabando, editando un acta o llenando un formulario:
  // nunca mostrar modal/chip grande; solo un punto/ícono discreto en el header.
  const shouldShowHeaderIndicator = Boolean(canSurfaceNotice && isBusy && !forceShowFromHeader);
  const shouldShowUpdateChip = Boolean(canSurfaceNotice && (!isBusy || forceShowFromHeader));

  const value = useMemo<UpdateContextValue>(
    () => ({
      version: currentVersion,
      buildId: currentBuildId,
      releaseDate: APP_RELEASE_DATE,
      lastUpdatedAt,
      status,
      urgency,
      updateAvailable,
      shouldShowUpdateChip,
      shouldShowHeaderIndicator,
      targetUpdateVersion,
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
      dismissedVersion,
      isOnline,
      justReconnected,
      pendingOfflineQueueCount,
      checkForUpdates,
      applyUpdate,
      snoozeUpdate,
      dismissUpdateForVersion,
      revealUpdateChipFromHeader,
      openChangelog: () => setChangelogOpen(true),
      dismissChangelog: () => {
        setChangelogOpen(false);
        try {
          localStorage.setItem(SEEN_VERSION_KEY, currentVersion);
        } catch {
          // ignore
        }
      },
      enqueueOfflineAction,
    }),
    [
      lastUpdatedAt,
      status,
      urgency,
      updateAvailable,
      shouldShowUpdateChip,
      shouldShowHeaderIndicator,
      targetUpdateVersion,
      progressPct,
      serverVersionInfo,
      changelogOpen,
      hasUnsavedWork,
      isBusy,
      snoozedUntil,
      snoozedOnClose,
      dismissedVersion,
      isOnline,
      justReconnected,
      pendingOfflineQueueCount,
      checkForUpdates,
      applyUpdate,
      snoozeUpdate,
      dismissUpdateForVersion,
      revealUpdateChipFromHeader,
      enqueueOfflineAction,
    ]
  );

  return <UpdateContext.Provider value={value}>{children}</UpdateContext.Provider>;
}
