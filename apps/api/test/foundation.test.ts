import { existsSync, mkdtempSync, readFileSync, rmSync, rmdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { provisionAdmin } from '../src/auth.js';
import { openDatabase } from '../src/db/client.js';
import { applyMigrations } from '../src/db/migrations.js';
import { settings } from '../src/db/schema.js';

describe('Fundação do SQLite', () => {
  it.each(['ausente', 'vazio', 'sem administrador'])('recusa banco %s em produção', (state) => {
    const directory = mkdtempSync(join(tmpdir(), 'idg-operational-'));
    const path = join(directory, 'production.sqlite');
    let unexpected: ReturnType<typeof openDatabase> | undefined;
    try {
      if (state === 'vazio') writeFileSync(path, '');
      if (state === 'sem administrador') {
        const setup = openDatabase(path, false);
        try { applyMigrations(setup); } finally { setup.sqlite.close(); }
      }
      const attempt = () => { unexpected = openDatabase(path, true); };
      if (state === 'sem administrador') expect(attempt).toThrow(/administrativa/);
      else expect(attempt).toThrow();
      if (state === 'ausente') expect(existsSync(path)).toBe(false);
      if (state === 'vazio') expect(readFileSync(path)).toHaveLength(0);
    } finally {
      // Uma regressão pode abrir o arquivo. Libere-o antes da limpeza no Windows.
      unexpected?.sqlite.close();
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it('sinaliza a perda do administrador na verificação de saúde em produção', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'idg-operational-'));
    const path = join(directory, 'production.sqlite');
    try {
      const setup = openDatabase(path, false);
      try {
        applyMigrations(setup);
        await provisionAdmin(setup, { origin: 'https://gestao.example.test', secret: 'test-only-administrator-secret-1234',
          trustedOrigins: [] }, 'qa@example.test', 'test-only-password', 'QA');
      } finally { setup.sqlite.close(); }
      const operational = openDatabase(path, true);
      const app = buildApp(operational);
      try {
        expect((await app.inject('/api/health')).statusCode).toBe(200);
        operational.sqlite.exec('DELETE FROM administrators');
        expect((await app.inject('/api/health')).statusCode).toBe(503);
      } finally { await app.close(); }
    } finally { rmSync(directory, { recursive: true, force: true }); }
  });

  it('migra cancelamentos comprovados sem atribuir funções históricas a rascunhos nem zerar o placar aberto', () => {
    const { sqlite } = openDatabase(':memory:');
    try {
      const folder = new URL('../drizzle/', import.meta.url);
      const journal = JSON.parse(readFileSync(new URL('meta/_journal.json', folder), 'utf8'));
      for (const { tag } of journal.entries.slice(0, 10)) sqlite.exec(readFileSync(new URL(tag + '.sql', folder), 'utf8'));
      sqlite.exec(`
        INSERT INTO seasons VALUES (2027);
        INSERT INTO players(name,nickname,photo,positions,hired,active) VALUES ('Teste','','','[]',0,1);
        INSERT INTO matches(date,season,status,selected,planned,result,cancellation,live_revision) VALUES
        ('2027-01-01',2027,'cancelled','[1]','{"format":5}','{"composition":{"format":4}}','',3),
        ('2027-01-02',2027,'cancelled','[1]','{"format":5}','{"composition":{"format":4}}','',0),
        ('2027-01-03',2027,'confirmed','[1]','{}',NULL,'',4);
        UPDATE matches SET revision = 1 WHERE status = 'cancelled';
        INSERT INTO opening_cohorts VALUES (1,1,'[1]');
      `);
      sqlite.exec(readFileSync(new URL('0010_historical_lineups.sql', folder), 'utf8'));
      expect(sqlite.prepare('SELECT historical_lineups, history_review, live_revision FROM matches ORDER BY id').all()).toEqual([
        { historical_lineups: '{"planned":{"format":5},"effective":{"format":4}}', history_review: 0, live_revision: 0 },
        { historical_lineups: null, history_review: 1, live_revision: 0 },
        { historical_lineups: null, history_review: 0, live_revision: 4 },
      ]);
      expect(sqlite.pragma('foreign_key_check')).toEqual([]);
    } finally { sqlite.close(); }
  });

  it('migra as referências de estreia e desvincula apenas resultados cancelados na versão 0009', () => {
    const { sqlite } = openDatabase(':memory:');
    try {
      const folder = new URL('../drizzle/', import.meta.url);
      const journal = JSON.parse(readFileSync(new URL('meta/_journal.json', folder), 'utf8'));
      for (const { tag } of journal.entries.slice(0, 9)) sqlite.exec(readFileSync(new URL(tag + '.sql', folder), 'utf8'));
      sqlite.exec(`
        INSERT INTO seasons VALUES (2027);
        INSERT INTO players(name,nickname,photo,positions,hired,active) VALUES ('Teste','','','[]',0,1);
        INSERT INTO matches(date,season,status,selected,planned,result,cancellation) VALUES
        ('2027-01-01',2027,'finalized','[1]','{}','{}',''),
        ('2027-01-02',2027,'cancelled','[1]','{}','{"liveSource":{},"score":{"A":1,"B":0}}',''),
        ('2027-01-03',2027,'draft','[1]','{}','{"liveSource":{}}','');
        INSERT INTO rating_history VALUES (1,1,'{"openingActiveIds":[1,3]}');
      `);
      sqlite.exec(readFileSync(new URL('0009_live_actions_and_openings.sql', folder), 'utf8'));
      expect(sqlite.prepare('SELECT * FROM opening_cohorts').all()).toEqual([{ match_id: 1, player_id: 1, active_ids: '[1,3]' }]);
      expect(sqlite.prepare('SELECT result, revision, live_revision FROM matches WHERE id=2').get())
        .toEqual({ result: '{"score":{"A":1,"B":0}}', revision: 1, live_revision: 0 });
      expect(sqlite.prepare('SELECT result FROM matches WHERE id=3').get()).toEqual({ result: '{"liveSource":{}}' });
      expect(sqlite.pragma('foreign_key_check')).toEqual([]);
    } finally { sqlite.close(); }
  });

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
  it('preserva os erros do corpo da requisição e oculta detalhes internos', async () => {
    const database = openDatabase(':memory:');
    applyMigrations(database);
    const app = buildApp(database);
    app.get('/erro-interno', () => { throw new Error('detalhe privado'); });
    try {
      for (const [type, payload, expected] of [
        ['application/json', '{', 400], ['application/xml', '<a/>', 415],
        ['application/json', 'x'.repeat(1024 * 1024 + 1), 413],
      ] as const) {
        const res = await app.inject({ method: 'POST', url: '/api/auth/sign-in/email',
          headers: { host: '127.0.0.1:5174', 'content-type': type }, payload });
        expect.soft(res.statusCode, type + ' HTTP ' + expected).toBe(expected);
        expect(res.json()).toEqual({ message: expect.any(String) });
      }
      const internal = await app.inject('/erro-interno');
      expect(internal.statusCode).toBe(500);
      expect(internal.body).not.toContain('detalhe privado');
    } finally { await app.close(); }
  });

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
