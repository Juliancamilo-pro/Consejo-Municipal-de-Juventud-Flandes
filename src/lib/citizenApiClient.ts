import { executeJsonHttpRequest } from './httpCore';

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

  let res: Response;
  let rawText = '';
  try {
    ({ res, rawText } = await executeJsonHttpRequest(path, {
      method,
      body,
      bearerToken: inMemoryCitizenToken,
      extraHeaders: headers,
    }));
  } catch {
    throw new CitizenApiError(
      0,
      'No se pudo conectar con el servidor. Verifica tu conexión a internet.',
      'NETWORK_ERROR'
    );
  }

  let parsed: Record<string, unknown> = {};
  if (rawText) {
    try {
      parsed = JSON.parse(rawText) as Record<string, unknown>;
    } catch {
      parsed = { error: rawText };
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
