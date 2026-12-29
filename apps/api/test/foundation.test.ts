import { mkdtempSync, rmSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { openDatabase } from '../src/db/client.js';
import { applyMigrations } from '../src/db/migrations.js';
import { settings } from '../src/db/schema.js';

describe('Fundação do SQLite', () => {
  it('cria e reabre o banco persistente com integridade e migração idempotente', () => {
    const directory = mkdtempSync(join(tmpdir(), 'idg-db-'));
    const filename = join(directory, 'nested', 'test.sqlite');
    try {
      const initial = openDatabase(filename);
      try {
        expect(initial.sqlite.pragma('journal_mode', { simple: true })).toBe('wal');
        expect(initial.sqlite.pragma('foreign_keys', { simple: true })).toBe(1);
        expect(initial.sqlite.pragma('busy_timeout', { simple: true })).toBe(5000);
        applyMigrations(initial);
        expect(initial.db.select().from(settings).all()).toEqual([{ id: 1, trophiesPublic: false, lastExternalBackupAt: null }]);
        expect(() => initial.db.insert(settings).values({ id: 2 }).run()).toThrow();
        initial.db.update(settings).set({ trophiesPublic: true }).run();
      } finally {
        initial.sqlite.close();
      }
      const reopened = openDatabase(filename);
      try {
        applyMigrations(reopened);
        expect(reopened.db.select().from(settings).all()).toEqual([{ id: 1, trophiesPublic: true, lastExternalBackupAt: null }]);
      } finally {
        reopened.sqlite.close();
      }
    } finally {
      rmSync(directory, { recursive: true, force: true });
    }
  });
});

describe('API Fastify', () => {
  it('bloqueia a gestão e as sessões até a ativação terminar, mantendo a consulta pública', async () => {
    const marker = mkdtempSync(join(tmpdir(), 'idg-activation-'));
    const database = openDatabase(':memory:');
    applyMigrations(database);
    const app = buildApp(database, false, undefined, undefined, undefined, marker);
    const headers = { host: '127.0.0.1:5174' };
    try {
      for (const url of ['/api/admin/players', '/api/%61dmin/players', '/api/admin/live/1', '/api/auth/sign-in/email']) {
        const response = await app.inject({ method: 'POST', url, headers, payload: {} });
        expect(response.statusCode).toBe(503);
        expect(response.headers['retry-after']).toBe('5');
      }
      expect((await app.inject({ url: '/api/auth/get-session', headers })).statusCode).toBe(503);
      expect((await app.inject({ url: '/api/health' })).statusCode).toBe(200);
      expect((await app.inject({ url: '/api/public/season', headers: { host: '127.0.0.1:5173' } })).statusCode).toBe(200);
      rmdirSync(marker);
      expect((await app.inject({ url: '/api/admin/players', headers })).statusCode).toBe(401);
    } finally {
      await app.close();
      rmSync(marker, { force: true, recursive: true });
    }
  });

  it('responde ao health check após aplicar as migrações', async () => {
    const database = openDatabase(':memory:');
    applyMigrations(database);
    const app = buildApp(database);
    try {
      const response = await app.inject({ method: 'GET', url: '/api/health' });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ status: 'ok' });
      expect((await app.inject({ method: 'POST', url: '/api/health' })).statusCode).toBe(404);
      expect((await app.inject({ method: 'GET', url: '/api/trofeus' })).statusCode).toBe(404);
    } finally {
      await app.close();
    }
  });

  it('retorna indisponibilidade sem divulgar detalhes quando o banco não foi migrado', async () => {
    const app = buildApp(openDatabase(':memory:'));
    try {
      const response = await app.inject({ method: 'GET', url: '/api/health' });
      expect(response.statusCode).toBe(503);
      expect(response.json()).toEqual({ status: 'unavailable' });
    } finally {
      await app.close();
    }
  });
});
