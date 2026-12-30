import Fastify from 'fastify';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { hasAdministrator } from './db/backup.js';
import { registerAuth, type AuthConfig } from './auth.js';
import { registerActivationGuard } from './activation.js';
import { Management } from './domain/service.js';
import { registerAdminRoutes } from './admin-routes.js';
import { registerPublicRoutes } from './public-routes.js';
import { registerBackupRoutes } from './backup-routes.js';
import type { HealthResponse } from '@idg/shared';
import type { openDatabase } from './db/client.js';
import { settings } from './db/schema.js';

export function buildApp(database: ReturnType<typeof openDatabase>, logger = false, authConfig: AuthConfig = { origin: 'http://127.0.0.1:5174', secret: randomBytes(32).toString('hex'), trustedOrigins: [] }, approvedCalibrationVersion?: string, calibrationDate?: () => string, activationMarker?: string) {
  const app = Fastify({ logger });
  registerActivationGuard(app, activationMarker);

  app.get<{ Reply: HealthResponse }>('/api/health', {
    schema: {
      response: {
        200: { type: 'object', properties: { status: { const: 'ok' } }, required: ['status'] },
        503: { type: 'object', properties: { status: { const: 'unavailable' } }, required: ['status'] },
      },
    },
  }, async (request, reply) => {
    try {
      if (database.operational && (!existsSync(database.sqlite.name) || !hasAdministrator(database.sqlite))) {
        throw new Error('Arquivo ou conta de gestão indisponível.');
      }
      if (!database.db.select({ id: settings.id }).from(settings).limit(1).get()) {
        throw new Error('Configuração inicial ausente.');
      }
      return reply.send({ status: 'ok' });
    } catch (error) {
      request.log.error({ err: error }, 'Banco indisponível');
      return reply.code(503).send({ status: 'unavailable' });
    }
  });

  registerAuth(app, database, authConfig);
  const management = new Management(database.db, approvedCalibrationVersion, calibrationDate);
  registerAdminRoutes(app, management);
  registerBackupRoutes(app, database);
  registerPublicRoutes(app, management, authConfig.publicOrigins ??
    ['http://127.0.0.1:5173', 'http://127.0.0.1:4173', 'http://127.0.0.1:4183']);
  app.addHook('onClose', async () => database.sqlite.close());
  return app;
}
