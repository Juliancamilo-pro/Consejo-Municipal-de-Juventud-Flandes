import { resolveApiUrl } from './apiClient';

let inMemoryCitizenToken: string | null = null;

export function setCitizenAuthTokenInMemory(token: string | null) {
  inMemoryCitizenToken = token;
}

export function clearCitizenAuthTokenInMemory() {
  inMemoryCitizenToken = null;
}

export function getCitizenAuthTokenInMemory(): string | null {
  return inMemoryCitizenToken;
}

export class CitizenApiError extends Error {
  status: number;
  code?: string;
  email?: string;

  constructor(status: number, message: string, code?: string, email?: string) {
    super(message);
    this.status = status;
    this.code = code;
    this.email = email;
  }
}

export async function citizenApiRequest<T = unknown>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    body?: unknown;
    headers?: Record<string, string>;
  } = {}
): Promise<T> {
  const { method = 'GET', body, headers = {} } = options;
  const finalHeaders: Record<string, string> = {
    'X-Requested-With': 'CMJ-Flandes',
    ...headers,
  };

  if (typeof window !== 'undefined' && window.self !== window.top) {
    finalHeaders['X-CMJ-Context'] = 'iframe';
  }

  if (inMemoryCitizenToken) {
    finalHeaders.Authorization = `Bearer ${inMemoryCitizenToken}`;
  }

  let fetchBody: BodyInit | undefined;
  if (body !== undefined) {
    finalHeaders['Content-Type'] = 'application/json';
    fetchBody = JSON.stringify(body);
  }

  const res = await fetch(resolveApiUrl(path), {
    method,
    headers: finalHeaders,
    body: fetchBody,
    credentials: 'include',
  });

  const text = await res.text();
  let parsed: Record<string, unknown> = {};
  if (text) {
    try {
      parsed = JSON.parse(text) as Record<string, unknown>;
    } catch {
      parsed = { error: text };
    }
  }

  if (!res.ok) {
    throw new CitizenApiError(
      res.status,
      String(parsed.error || `Error ${res.status}`),
      typeof parsed.code === 'string' ? parsed.code : undefined,
      typeof parsed.email === 'string' ? parsed.email : undefined
    );
  }

  return parsed as T;
}
