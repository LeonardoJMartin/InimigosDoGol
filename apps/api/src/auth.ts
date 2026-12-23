import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { fromNodeHeaders } from 'better-auth/node';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { eq } from 'drizzle-orm';
import type { openDatabase } from './db/client.js';
import * as schema from './db/schema.js';

export interface AuthConfig { origin: string; secret: string; trustedOrigins: string[]; publicOrigins?: string[] }

export function createAuth(database: ReturnType<typeof openDatabase>, config: AuthConfig, bootstrap = false) {
  return betterAuth({
    database: drizzleAdapter(database.db, { provider: 'sqlite', schema }),
    baseURL: config.origin,
    secret: config.secret,
    trustedOrigins: config.trustedOrigins,
    emailAndPassword: { enabled: true, disableSignUp: !bootstrap, autoSignIn: false, minPasswordLength: 8 },
    advanced: { useSecureCookies: config.origin.startsWith('https:'), crossSubDomainCookies: { enabled: false } },
    rateLimit: { enabled: true, window: 60, max: 60, customRules: { '/sign-in/email': { window: 60, max: 5 } } },
  });
}

export async function provisionAdmin(database: ReturnType<typeof openDatabase>, config: AuthConfig, email: string, password: string, name: string) {
  const displayName = name.trim();
  if (!displayName) throw new Error('Informe o nome da pessoa administradora.');
  const normalizedEmail = email.trim().toLowerCase();
  const existing = database.db.select().from(schema.user).where(eq(schema.user.email, normalizedEmail)).get();
  if (existing) throw new Error('Já existe uma conta com esse e-mail.');
  const auth = createAuth(database, config, true);
  const { user } = await auth.api.signUpEmail({ body: { name: displayName, email: normalizedEmail, password } });
  try {
    database.db.insert(schema.administrators).values({ userId: user.id }).run();
  } catch (error) {
    database.db.delete(schema.user).where(eq(schema.user.id, user.id)).run();
    throw error;
  }
}

export function registerAuth(app: FastifyInstance, database: ReturnType<typeof openDatabase>, config: AuthConfig) {
  const auth = createAuth(database, config);
  const origins = new Set([config.origin, ...config.trustedOrigins]);
  const hosts = new Set([...origins].map((origin) => new URL(origin).host));
  function allowed(request: FastifyRequest) {
    return hosts.has(request.headers.host ?? '') &&
      (!request.headers.origin || origins.has(request.headers.origin)) &&
      request.headers['sec-fetch-site'] !== 'cross-site';
  }

  app.addHook('preHandler', async (request, reply) => {
    const route = request.routeOptions.url ?? '';
    if (!route.startsWith('/api/admin/') && !route.startsWith('/api/auth/')) return;
    if (!allowed(request)) return reply.code(403).send({ message: 'Origem administrativa não autorizada.' });
    if (route.startsWith('/api/admin/')) {
      const session = await auth.api.getSession({ headers: fromNodeHeaders(request.headers) });
      if (!session) return reply.code(401).send({ message: 'Entre para acessar a gestão.' });
      if (!database.db.select().from(schema.administrators).where(eq(schema.administrators.userId, session.user.id)).get()) {
        return reply.code(403).send({ message: 'Acesso administrativo não autorizado.' });
      }
    }
    reply.header('Cache-Control', 'no-store');
  });

  app.route({
    method: ['GET', 'POST'], url: '/api/auth/*',
    async handler(request, reply) {
      const path = request.url.split('?')[0];
      if (!['/api/auth/sign-in/email', '/api/auth/sign-out', '/api/auth/get-session'].includes(path ?? '')) {
        return reply.code(404).send({ message: 'Operação indisponível.' });
      }
      const url = new URL(request.url, config.origin);
      const headers = fromNodeHeaders(request.headers);
      const response = await auth.handler(new Request(url, { method: request.method, headers,
        ...(request.body ? { body: JSON.stringify(request.body) } : {}) }));
      reply.code(response.status);
      response.headers.forEach((value, key) => { if (key !== 'set-cookie') reply.header(key, value); });
      const cookies = response.headers.getSetCookie();
      if (cookies.length) reply.header('set-cookie', cookies);
      return reply.send(response.body ? await response.text() : null);
    },
  });
}
