import { statSync } from 'node:fs';
import type { FastifyInstance } from 'fastify';

// O script de ativação cria o diretório antes de iniciar a nova API.
// Até uma consulta de sessão pode gravar no banco ao renovar a sessão.
export function registerActivationGuard(app: FastifyInstance, marker = '/run/inimigos-do-gol-activating') {
  app.addHook('onRequest', async (request, reply) => {
    const route = request.routeOptions.url ?? '';
    if (!route.startsWith('/api/admin/') && !route.startsWith('/api/auth/')) return;
    if (statSync(marker, { throwIfNoEntry: false })) {
      return reply.code(503).header('Cache-Control', 'no-store').header('Retry-After', '5')
        .send({ message: 'Atualização em andamento. Aguarde alguns segundos e tente novamente.' });
    }
  });
}
