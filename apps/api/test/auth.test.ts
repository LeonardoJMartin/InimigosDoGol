import { describe, expect, it } from 'vitest';
import { openDatabase } from '../src/db/client.js';
import { applyMigrations } from '../src/db/migrations.js';
import { provisionAdmin } from '../src/auth.js';
import { buildApp } from '../src/app.js';
import { administrators } from '../src/db/schema.js';

describe('Senha administrativa', () => {
  it('rejeita 7 caracteres, aceita 8 e permite o login', async () => {
    const database = openDatabase(':memory:');
    applyMigrations(database);
    const origin = 'http://127.0.0.1:5174';
    const config = { origin, secret: 'integration-secret-with-more-than-32-characters', trustedOrigins: [] };
    const app = buildApp(database, false, config);
    try {
      const email = 'admin@example.test';
      await expect(provisionAdmin(database, config, email, 'Test123')).rejects.toThrow();
      expect(database.db.select().from(administrators).all()).toHaveLength(0);
      await provisionAdmin(database, config, email, 'Test1234');
      expect(database.db.select().from(administrators).all()).toHaveLength(1);
      const login = await app.inject({ method: 'POST', url: '/api/auth/sign-in/email',
        headers: { host: new URL(origin).host, origin }, payload: { email, password: 'Test1234' } });
      expect(login.statusCode).toBe(200);
      expect(login.headers['set-cookie']).toBeDefined();
    } finally {
      await app.close();
    }
  });
});
