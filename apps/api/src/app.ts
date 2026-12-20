import Fastify from 'fastify';
import type { HealthResponse } from '@idg/shared';
import type { openDatabase } from './db/client.js';
import { settings } from './db/schema.js';

export function buildApp(database: ReturnType<typeof openDatabase>, logger = false) {
  const app = Fastify({ logger });

  app.get<{ Reply: HealthResponse }>('/api/health', {
    schema: {
      response: {
        200: { type: 'object', properties: { status: { const: 'ok' } }, required: ['status'] },
        503: { type: 'object', properties: { status: { const: 'unavailable' } }, required: ['status'] },
      },
    },
  }, async (request, reply) => {
    try {
      if (!database.db.select({ id: settings.id }).from(settings).limit(1).get()) {
        throw new Error('Configuração inicial ausente.');
      }
      return reply.send({ status: 'ok' });
    } catch (error) {
      request.log.error({ err: error }, 'Banco indisponível');
      return reply.code(503).send({ status: 'unavailable' });
    }
  });

  app.addHook('onClose', async () => database.sqlite.close());
  return app;
}
