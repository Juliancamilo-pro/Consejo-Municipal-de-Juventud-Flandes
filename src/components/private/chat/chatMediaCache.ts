import { useEffect, useState } from 'react';
import {
  getAuthTokenInMemory,
  getWindowContextHeader,
  resolveApiUrl,
} from '../../../lib/apiClient';
import type { ChatAttachment } from '../../../types/cmj';

const mediaBlobUrlCache = new Map<string, string>();
const mediaInFlightCache = new Map<string, Promise<string>>();

export async function fetchAuthorizedMediaBlobUrl(url: string): Promise<string> {
  if (!url) return '';
  if (url.startsWith('blob:') || url.startsWith('data:')) return url;

  const cached = mediaBlobUrlCache.get(url);
  if (cached) return cached;

  const existingPromise = mediaInFlightCache.get(url);
  if (existingPromise) return existingPromise;

  const promise = (async () => {
    const token = getAuthTokenInMemory();
    const headers: Record<string, string> = {
      'X-Requested-With': 'CMJ-Flandes',
      'X-CMJ-Context': getWindowContextHeader(),
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    const res = await fetch(resolveApiUrl(url), {
      method: 'GET',
      headers,
      credentials: 'include',
    });
    if (!res.ok) {
      throw new Error(`No se pudo cargar el archivo (${res.status}).`);
    }
    const blob = await res.blob();
    const objectUrl = URL.createObjectURL(blob);
    mediaBlobUrlCache.set(url, objectUrl);
    return objectUrl;
  })();

  mediaInFlightCache.set(url, promise);
  try {
    return await promise;
  } finally {
    mediaInFlightCache.delete(url);
  }
}

export async function fetchEphemeralMediaBlobUrl(
  url: string
): Promise<{ objectUrl: string; blob: Blob }> {
  if (!url) throw new Error('URL multimedia inválida.');
  const token = getAuthTokenInMemory();
  const headers: Record<string, string> = {
    'X-Requested-With': 'CMJ-Flandes',
    'X-CMJ-Context': getWindowContextHeader(),
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  const res = await fetch(resolveApiUrl(url), {
    method: 'GET',
    headers,
    credentials: 'include',
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error(`No se pudo cargar el contenido protegido (${res.status}).`);
  }
  const blob = await res.blob();
  const objectUrl = URL.createObjectURL(blob);
  return { objectUrl, blob };
}

export function useAuthorizedMediaUrl(url: string | undefined): {
  src: string;
  loading: boolean;
  error: boolean;
} {
  const [src, setSrc] = useState<string>(() => {
    if (!url) return '';
    if (url.startsWith('blob:') || url.startsWith('data:')) return url;
    return mediaBlobUrlCache.get(url) || '';
  });
  const [loading, setLoading] = useState<boolean>(() => Boolean(url && !src));
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!url) {
      setSrc('');
      setLoading(false);
      setError(false);
      return;
    }
    if (url.startsWith('blob:') || url.startsWith('data:')) {
      setSrc(url);
      setLoading(false);
      setError(false);
      return;
    }
    const cached = mediaBlobUrlCache.get(url);
    if (cached) {
      setSrc(cached);
      setLoading(false);
      setError(false);
      return;
    }

    let active = true;
    setLoading(true);
    setError(false);
    fetchAuthorizedMediaBlobUrl(url)
      .then((objectUrl) => {
        if (!active) return;
        setSrc(objectUrl);
        setLoading(false);
      })
      .catch(() => {
        if (!active) return;
        setError(true);
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [url]);

  return { src, loading, error };
}

export async function downloadAuthorizedMedia(url: string, fileName: string): Promise<void> {
  const objectUrl = await fetchAuthorizedMediaBlobUrl(url);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = fileName || 'archivo';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}

export interface UploadChatMediaOptions {
  roomId: string;
  blob: Blob;
  fileName: string;
  mimeType: string;
  kind?: string;
  durationSec?: number;
  width?: number;
  height?: number;
  onProgress?: (percent: number) => void;
  registerAbort?: (abortFn: () => void) => void;
}

export function uploadChatMediaWithProgress(opts: UploadChatMediaOptions): Promise<ChatAttachment> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', resolveApiUrl('/api/chat/media/upload'), true);
    xhr.withCredentials = true;

    const token = getAuthTokenInMemory();
    if (token) {
      xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    }
    xhr.setRequestHeader('Content-Type', 'application/octet-stream');
    xhr.setRequestHeader('X-Requested-With', 'CMJ-Flandes');
    xhr.setRequestHeader('X-CMJ-Context', getWindowContextHeader());
    xhr.setRequestHeader('X-Chat-Room-Id', opts.roomId);
    xhr.setRequestHeader('X-File-Name', encodeURIComponent(opts.fileName));
    xhr.setRequestHeader('X-Mime-Type', opts.mimeType || 'application/octet-stream');
    if (opts.kind) xhr.setRequestHeader('X-Attachment-Kind', opts.kind);
    if (opts.durationSec && Number.isFinite(opts.durationSec)) {
      xhr.setRequestHeader('X-Duration-Sec', String(Math.round(opts.durationSec)));
    }
    if (opts.width && Number.isFinite(opts.width)) {
      xhr.setRequestHeader('X-Width', String(Math.round(opts.width)));
    }
    if (opts.height && Number.isFinite(opts.height)) {
      xhr.setRequestHeader('X-Height', String(Math.round(opts.height)));
    }

    opts.registerAbort?.(() => xhr.abort());

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && e.total > 0) {
        opts.onProgress?.(Math.min(99, Math.round((e.loaded / e.total) * 100)));
      }
    };

    xhr.onload = () => {
      opts.onProgress?.(100);
      if (xhr.status === 413) {
        reject(
          new Error(
            'El archivo supera el límite de transferencia permitido (4.5 MB en este despliegue). Comprime o recorta el archivo.'
          )
        );
        return;
      }
      let parsed: Record<string, unknown> = {};
      try {
        parsed = JSON.parse(xhr.responseText || '{}');
      } catch {
        // non-JSON
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        resolve(parsed as unknown as ChatAttachment);
        return;
      }
      reject(new Error(String(parsed.error || `Error al subir archivo (${xhr.status}).`)));
    };

    xhr.onerror = () => {
      reject(new Error('Error de red al subir el archivo. Verifica tu conexión.'));
    };

    xhr.onabort = () => {
      reject(new Error('Subida cancelada.'));
    };

    xhr.send(opts.blob);
  });
}
