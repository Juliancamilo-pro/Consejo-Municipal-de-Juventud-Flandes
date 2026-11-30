import { useEffect, useState } from 'react';
import { resolveApiUrl } from '../../lib/apiClient';
import { getCitizenAuthTokenInMemory } from '../../lib/citizenApiClient';
import type { CitizenCase } from '../../types/cmj';

export const CITIZEN_CASE_STATUS_META: Record<
  CitizenCase['status'],
  { label: string; textCls: string; dotCls: string; step: number }
> = {
  recibido: {
    label: 'Recibido',
    textCls: 'text-sky-700 dark:text-sky-400',
    dotCls: 'bg-sky-600',
    step: 1,
  },
  en_tramite: {
    label: 'En trámite',
    textCls: 'text-amber-700 dark:text-amber-400',
    dotCls: 'bg-amber-500',
    step: 2,
  },
  respondido: {
    label: 'Respondido',
    textCls: 'text-emerald-700 dark:text-emerald-400',
    dotCls: 'bg-emerald-600',
    step: 3,
  },
  cerrado: {
    label: 'Cerrado',
    textCls: 'text-slate-600 dark:text-slate-400',
    dotCls: 'bg-slate-500',
    step: 4,
  },
};

export function useCitizenAuthorizedMedia(rawUrl?: string): string {
  const [resolved, setResolved] = useState<string>('');

  useEffect(() => {
    const clean = (rawUrl || '').trim();
    if (!clean) {
      setResolved('');
      return;
    }

    const fullUrl = resolveApiUrl(clean);
    if (!clean.startsWith('/api/citizen/')) {
      setResolved(fullUrl);
      return;
    }

    const token = getCitizenAuthTokenInMemory();
    let cancelled = false;
    let objectUrl = '';

    (async () => {
      try {
        const res = await fetch(fullUrl, {
          credentials: 'include',
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        });
        if (!res.ok) {
          if (!cancelled) setResolved(fullUrl);
          return;
        }
        const blob = await res.blob();
        objectUrl = URL.createObjectURL(blob);
        if (!cancelled) {
          setResolved(objectUrl);
        } else {
          URL.revokeObjectURL(objectUrl);
        }
      } catch {
        if (!cancelled) setResolved(fullUrl);
      }
    })();

    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [rawUrl]);

  return resolved;
}

export async function downloadCitizenMediaFile(rawUrl: string, fileName: string): Promise<void> {
  const fullUrl = resolveApiUrl(rawUrl);
  const token = getCitizenAuthTokenInMemory();
  const res = await fetch(fullUrl, {
    credentials: 'include',
    headers: token ? { Authorization: `Bearer ${token}` } : undefined,
  });
  if (!res.ok) throw new Error('No se pudo descargar el archivo');
  const blob = await res.blob();
  const objUrl = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = objUrl;
  a.download = fileName || 'archivo';
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(objUrl), 1000);
}
