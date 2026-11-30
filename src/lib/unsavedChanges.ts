import { useEffect, useState } from 'react';

const dirtyKeys = new Set<string>();
const busyActivityKeys = new Set<string>();
const listeners = new Set<() => void>();
const busyListeners = new Set<() => void>();
const draftFlushers = new Map<string, () => void>();

function notifyListeners() {
  listeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // ignore
    }
  });
}

function notifyBusyListeners() {
  busyListeners.forEach((listener) => {
    try {
      listener();
    } catch {
      // ignore
    }
  });
}

export function setUnsavedChangesFlag(key: string, isDirty: boolean): void {
  const normalized = key.trim();
  if (!normalized) return;
  const alreadyHas = dirtyKeys.has(normalized);
  if (isDirty && !alreadyHas) {
    dirtyKeys.add(normalized);
    notifyListeners();
  } else if (!isDirty && alreadyHas) {
    dirtyKeys.delete(normalized);
    notifyListeners();
  }
}

export function hasUnsavedChanges(): boolean {
  return dirtyKeys.size > 0;
}

export function getUnsavedKeys(): string[] {
  return Array.from(dirtyKeys);
}

export function subscribeUnsavedChanges(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useUnsavedChangesFlag(): boolean {
  const [dirty, setDirty] = useState<boolean>(() => hasUnsavedChanges());
  useEffect(() => {
    setDirty(hasUnsavedChanges());
    return subscribeUnsavedChanges(() => {
      setDirty(hasUnsavedChanges());
    });
  }, []);
  return dirty;
}

export function useUnsavedChangesGuard(key: string, isDirty: boolean): void {
  useEffect(() => {
    setUnsavedChangesFlag(key, isDirty);
    return () => {
      setUnsavedChangesFlag(key, false);
    };
  }, [key, isDirty]);
}

/**
 * Marca operaciones críticas en curso (sesión abierta, votación activa, grabación de voz o carga de archivos)
 * para evitar recargas automáticas silenciosas que interrumpan al usuario.
 */
export function setBusyActivityFlag(key: string, busy: boolean): void {
  const normalized = key.trim();
  if (!normalized) return;
  const alreadyHas = busyActivityKeys.has(normalized);
  if (busy && !alreadyHas) {
    busyActivityKeys.add(normalized);
    notifyBusyListeners();
  } else if (!busy && alreadyHas) {
    busyActivityKeys.delete(normalized);
    notifyBusyListeners();
  }
}

export function isBusyActivity(): boolean {
  return busyActivityKeys.size > 0;
}

export function getBusyActivityKeys(): string[] {
  return Array.from(busyActivityKeys);
}

export function subscribeBusyActivity(listener: () => void): () => void {
  busyListeners.add(listener);
  return () => {
    busyListeners.delete(listener);
  };
}

export function useBusyActivityFlag(): boolean {
  const [busy, setBusy] = useState<boolean>(() => isBusyActivity());
  useEffect(() => {
    setBusy(isBusyActivity());
    return subscribeBusyActivity(() => {
      setBusy(isBusyActivity());
    });
  }, []);
  return busy;
}

export function useBusyActivityGuard(key: string, busy: boolean): void {
  useEffect(() => {
    setBusyActivityFlag(key, busy);
    return () => {
      setBusyActivityFlag(key, false);
    };
  }, [key, busy]);
}

/**
 * Persistencia segura de borradores en localStorage antes de aplicar actualizaciones de la app.
 */
export function saveWorkDraft(key: string, value: unknown): void {
  try {
    localStorage.setItem(
      `cmj_draft_${key}`,
      JSON.stringify({ v: value, ts: Date.now() })
    );
  } catch {
    // ignore storage quota errors
  }
}

export function readWorkDraft<T = string>(
  key: string,
  maxAgeMs = 24 * 60 * 60 * 1000
): T | null {
  try {
    const raw = localStorage.getItem(`cmj_draft_${key}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { v?: T; ts?: number };
    if (typeof parsed.ts === 'number' && Date.now() - parsed.ts > maxAgeMs) {
      localStorage.removeItem(`cmj_draft_${key}`);
      return null;
    }
    return parsed.v ?? null;
  } catch {
    return null;
  }
}

export function clearWorkDraft(key: string): void {
  try {
    localStorage.removeItem(`cmj_draft_${key}`);
  } catch {
    // ignore
  }
}

export function registerDraftFlusher(key: string, flusher: () => void): () => void {
  draftFlushers.set(key, flusher);
  return () => {
    draftFlushers.delete(key);
  };
}

export function flushAllDrafts(): void {
  draftFlushers.forEach((flusher) => {
    try {
      flusher();
    } catch {
      // ignore flusher errors
    }
  });
}
