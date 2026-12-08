import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import {
  ensureMinimalStructure,
  ensureServerlessPath,
  isAllowedCorsOrigin,
  STRUCTURAL_COMMISSIONS_BASE,
} from './helpers.ts';
import { registerAuthAndPublicRoutes } from './routes/authAndPublic.ts';
import { registerMediaAndUsersRoutes } from './routes/mediaAndUsers.ts';
import { registerCommissionsAndContentRoutes } from './routes/commissionsAndContent.ts';
import { registerSessionsAndActasRoutes } from './routes/sessionsAndActas.ts';
import { registerVotesAndWorkRoutes } from './routes/votesAndWork.ts';
import { registerPermissionsAndNotificationsRoutes } from './routes/permissionsAndNotifications.ts';
import { registerDocumentsAndPortalRoutes } from './routes/documentsAndPortal.ts';
import { registerDepartamentalRoutes } from './routes/departamental.ts';
import { registerCouncilorPublicProfileRoutes } from './routes/councilorPublicProfiles.ts';
import { registerRoleTermRoutes } from './routes/roleTerms.ts';
import { registerChatRoutes } from './routes/chat.ts';
import { registerCitizenRoutes } from './routes/citizenAuthAndPortal.ts';
import { registerLetterRoutes } from './routes/letters.ts';
import { registerActaEngagementRoutes } from './routes/actaEngagement.ts';
import { registerAgendaRoutes } from './routes/agenda.ts';
import { registerCivicEngagementRoutes } from './routes/civicEngagement.ts';

export { ensureMinimalStructure, ensureServerlessPath, STRUCTURAL_COMMISSIONS_BASE };

let cachedApp: express.Express | null = null;

function wrapExpressHandler(fn: unknown): unknown {
  if (Array.isArray(fn)) return fn.map(wrapExpressHandler);
  if (typeof fn !== 'function' || fn.length === 4) return fn;
  return function wrappedHandler(req: Request, res: Response, next: NextFunction) {
    try {
      const result = (fn as (r: Request, s: Response, n: NextFunction) => unknown)(req, res, next);
      if (result && typeof (result as Promise<unknown>).catch === 'function') {
        (result as Promise<unknown>).catch(next);
      }
    } catch (err) {
      next(err);
    }
  };
}

function patchAsyncExpressApp(app: express.Express) {
  const methods = ['use', 'get', 'post', 'put', 'patch', 'delete'] as const;
  for (const method of methods) {
    const orig = app[method].bind(app) as (...args: unknown[]) => express.Express;
    (app as unknown as Record<string, (...args: unknown[]) => express.Express>)[method] = (
      ...args: unknown[]
    ) => orig(...args.map(wrapExpressHandler));
  }
}

export function getApiApp(): express.Express {
  if (cachedApp) return cachedApp;

  const app = express();
  app.set('trust proxy', 1);
  patchAsyncExpressApp(app);

  app.use((req, res, next) => {
    const origin = typeof req.headers.origin === 'string' ? req.headers.origin : '';
    if (origin && isAllowedCorsOrigin(origin, req)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type, Authorization, X-Requested-With, X-CMJ-Context, X-Chat-Room-Id, X-File-Name, X-Mime-Type, X-Attachment-Kind, X-Duration-Sec, X-Width, X-Height'
      );
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use((req: Request & { _body?: boolean }, _res, next) => {
    if (req.body !== undefined) {
      if (typeof req.body === 'string') {
        try {
          req.body = JSON.parse(req.body);
        } catch {
          // Mantener texto si no es JSON
        }
      } else if (Buffer.isBuffer(req.body)) {
        try {
          req.body = JSON.parse(req.body.toString('utf8'));
        } catch {
          // Mantener buffer si no es JSON
        }
      }
      req._body = true;
    }
    next();
  });

  app.use(express.json({ limit: '15mb' }));

  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
    next();
  });

  app.use((err: { type?: string; status?: number }, _req: Request, res: Response, next: NextFunction) => {
    if (err?.type === 'entity.too.large' || err?.status === 413) {
      res.status(413).json({
        error: 'El archivo o solicitud supera el tamaño máximo permitido por el servidor (máx. 4.5 MB en Vercel).',
        code: 'PAYLOAD_TOO_LARGE',
      });
      return;
    }
    if (err instanceof SyntaxError && 'body' in err) {
      res.status(400).json({ error: 'Formato de solicitud inválido.', code: 'INVALID_JSON' });
      return;
    }
    next(err);
  });

  registerAuthAndPublicRoutes(app);
  registerMediaAndUsersRoutes(app);
  registerCommissionsAndContentRoutes(app);
  registerDocumentsAndPortalRoutes(app);
  registerSessionsAndActasRoutes(app);
  registerVotesAndWorkRoutes(app);
  registerPermissionsAndNotificationsRoutes(app);
  registerDepartamentalRoutes(app);
  registerCouncilorPublicProfileRoutes(app);
  registerRoleTermRoutes(app);
  registerChatRoutes(app);
  registerCitizenRoutes(app);
  registerLetterRoutes(app);
  registerActaEngagementRoutes(app);
  registerAgendaRoutes(app);
  registerCivicEngagementRoutes(app);

  // Fallback JSON 404 para cualquier ruta /api/* inexistente
  app.use('/api', (req: Request, res: Response) => {
    res.status(404).json({
      error: 'Ruta de API no encontrada.',
      code: 'API_NOT_FOUND',
      path: req.path,
    });
  });

  // Manejador global de errores JSON (Express 4 async/sync safety)
  app.use(
    (
      err: { status?: number; statusCode?: number; code?: string; message?: string },
      req: Request & { authUser?: { uid?: string } },
      res: Response,
      _next: NextFunction
    ) => {
      const status =
        typeof err?.status === 'number' && err.status >= 400 && err.status < 600
          ? err.status
          : typeof err?.statusCode === 'number' && err.statusCode >= 400 && err.statusCode < 600
          ? err.statusCode
          : 500;
      const code = err?.code || (status === 413 ? 'PAYLOAD_TOO_LARGE' : 'INTERNAL_SERVER_ERROR');
      console.error('[API ERROR]', {
        method: req.method,
        path: req.originalUrl || req.url,
        uid: req.authUser?.uid || 'anon',
        status,
        code,
        message: err?.message || 'Error inesperado',
      });
      if (res.headersSent) return;
      res.status(status).json({
        error:
          status >= 500
            ? 'Ocurrió un error temporal en el servidor. Intenta de nuevo en unos segundos.'
            : err?.message || 'No fue posible procesar la solicitud.',
        code,
      });
    }
  );

  cachedApp = app;
  return app;
}
