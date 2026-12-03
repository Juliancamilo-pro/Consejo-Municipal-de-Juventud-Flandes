export function getApiBaseUrl(): string {
  const env = (import.meta as unknown as { env?: Record<string, string | undefined> }).env || {};
  const raw = (env.VITE_API_URL || env.NEXT_PUBLIC_API_URL || '').trim();
  if (!raw || raw === '/' || raw === 'MY_API_URL' || raw === 'MY_APP_URL') {
    return '';
  }
  if (!raw.startsWith('https://') && !raw.startsWith('http://')) {
    return '';
  }
  return raw.replace(/\/+$/, '');
}

export function resolveApiUrl(pathOrUrl: string): string {
  if (!pathOrUrl) return pathOrUrl;
  if (pathOrUrl.startsWith('https://') || pathOrUrl.startsWith('http://')) {
    return pathOrUrl;
  }
  const base = getApiBaseUrl();
  if (!base) return pathOrUrl;
  return pathOrUrl.startsWith('/') ? `${base}${pathOrUrl}` : `${base}/${pathOrUrl}`;
}

export function getWindowContextHeader(): 'iframe' | 'top' {
  try {
    return window.self !== window.top ? 'iframe' : 'top';
  } catch {
    return 'iframe';
  }
}

export interface HttpExecuteResult {
  res: Response;
  rawText: string;
  contentType: string;
}

export async function executeJsonHttpRequest(
  pathOrUrl: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    body?: unknown;
    bearerToken?: string | null;
    extraHeaders?: Record<string, string>;
    cache?: RequestCache;
    signal?: AbortSignal;
  } = {}
): Promise<HttpExecuteResult> {
  const method = options.method || 'GET';
  const targetUrl = resolveApiUrl(pathOrUrl);
  const headers: Record<string, string> = {
    'X-Requested-With': 'CMJ-Flandes',
    'X-CMJ-Context': getWindowContextHeader(),
    ...(options.extraHeaders || {}),
  };

  if (options.bearerToken) {
    headers.Authorization = `Bearer ${options.bearerToken}`;
  }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }

  const res = await fetch(targetUrl, {
    method,
    headers,
    credentials: 'include',
    cache: options.cache || 'no-store',
    signal: options.signal,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const rawText = await res.text().catch(() => '');
  return { res, rawText, contentType };
}
