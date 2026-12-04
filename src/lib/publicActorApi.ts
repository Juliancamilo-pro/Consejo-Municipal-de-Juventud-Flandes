import { ApiRequestError, getAuthTokenInMemory } from './apiClient';
import { getCitizenAuthTokenInMemory } from './citizenApiClient';
import { executeJsonHttpRequest } from './httpCore';

/**
 * Cliente unificado para endpoints públicos con interacción autenticada
 * (corazones de consejeros, corazones/vistas/comentarios de actas).
 * Envía el token Bearer de Consejero o de Ciudadano junto con las cookies de sesión.
 */
export async function publicActorRequest<T = unknown>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
    body?: unknown;
    headers?: Record<string, string>;
  } = {}
): Promise<T> {
  const { method = 'GET', body, headers = {} } = options;
  const bearerToken = getAuthTokenInMemory() || getCitizenAuthTokenInMemory();

  let res: Response;
  let rawText = '';
  try {
    ({ res, rawText } = await executeJsonHttpRequest(path, {
      method,
      body,
      bearerToken,
      extraHeaders: headers,
    }));
  } catch {
    throw new ApiRequestError(
      0,
      'No se pudo conectar con el servidor. Verifica tu conexión a internet.',
      undefined,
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
    throw new ApiRequestError(
      res.status,
      String(parsed.error || `Error ${res.status}`),
      typeof parsed.hint === 'string' ? parsed.hint : undefined,
      typeof parsed.code === 'string' ? parsed.code : undefined
    );
  }

  return parsed as T;
}
