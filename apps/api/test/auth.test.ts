import { describe, expect, it } from 'vitest';
import { openDatabase } from '../src/db/client.js';
import { applyMigrations } from '../src/db/migrations.js';
import { provisionAdmin } from '../src/auth.js';
import { buildApp } from '../src/app.js';
import { administrators } from '../src/db/schema.js';

describe('Contas administrativas', () => {
  it('exige nome e senha de pelo menos 8 caracteres e retorna o nome no login', async () => {
    const database = openDatabase(':memory:');
    applyMigrations(database);
    const origin = 'http://127.0.0.1:5174';
    const config = { origin, secret: 'integration-secret-with-more-than-32-characters', trustedOrigins: [] };
    const app = buildApp(database, false, config);
    try {
      const email = 'admin@example.test';
      await expect(provisionAdmin(database, config, email, 'Test1234', '  ')).rejects.toThrow('Informe o nome');
      await expect(provisionAdmin(database, config, email, 'Test123', 'Mariana Silva')).rejects.toThrow();
      expect(database.db.select().from(administrators).all()).toHaveLength(0);
      await provisionAdmin(database, config, email, 'Test1234', '  Mariana Silva  ');
      expect(database.db.select().from(administrators).all()).toHaveLength(1);
      const login = await app.inject({ method: 'POST', url: '/api/auth/sign-in/email',
        headers: { host: new URL(origin).host, origin }, payload: { email, password: 'Test1234' } });
      expect(login.statusCode).toBe(200);
      expect(login.json().user.name).toBe('Mariana Silva');
      expect(login.headers['set-cookie']).toBeDefined();
    } finally {
      await app.close();
    }
  });

  it('adiciona duas contas com acesso próprio e preserva a conta original', async () => {
    const database = openDatabase(':memory:');
    applyMigrations(database);
    const origin = 'http://127.0.0.1:5174';
    const config = { origin, secret: 'integration-secret-with-more-than-32-characters', trustedOrigins: [] };
    const app = buildApp(database, false, config);
    try {
      const accounts = [
        { email: 'original@example.test', password: 'Original1234', name: 'Ana Lima' },
        { email: 'bruno@example.test', password: 'Bruno1234', name: 'Bruno Lima' },
        { email: 'camila@example.test', password: 'Camila1234', name: 'Camila Silva' },
      ];
      for (const { email, password, name } of accounts) {
        await provisionAdmin(database, config, email, password, name);
      }
      await expect(provisionAdmin(database, config, ' BRUNO@example.test ', 'OutraSenha1234', 'Outro Nome'))
        .rejects.toThrow('Já existe uma conta com esse e-mail.');
      expect(database.db.select().from(administrators).all()).toHaveLength(3);

      const headers = { host: new URL(origin).host, origin };
      for (const { email, password, name } of accounts) {
        const login = await app.inject({ method: 'POST', url: '/api/auth/sign-in/email', headers, payload: { email, password } });
        expect(login.statusCode).toBe(200);
        expect(login.json().user.name).toBe(name);
        const cookie = login.cookies.map(({ name, value }) => `${name}=${value}`).join('; ');
        const admin = await app.inject({ url: '/api/admin/players', headers: { ...headers, cookie } });
        expect(admin.statusCode).toBe(200);
      }
    } finally {
      await app.close();
    }
  });
});
