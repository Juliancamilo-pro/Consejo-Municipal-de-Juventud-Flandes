import express from 'express';
import { registerCitizenAuthRoutes } from './citizen/citizenAuthRoutes.ts';
import { registerCitizenCasesRoutes } from './citizen/citizenCasesRoutes.ts';
import { registerCitizenAdminRoutes } from './citizen/citizenAdminRoutes.ts';

export { type CitizenAuthedRequest } from './citizen/citizenHelpers.ts';

export function registerCitizenRoutes(app: express.Express) {
  registerCitizenAuthRoutes(app);
  registerCitizenCasesRoutes(app);
  registerCitizenAdminRoutes(app);
}
