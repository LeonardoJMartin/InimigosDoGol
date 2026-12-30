import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { expect, it } from 'vitest';
import { openDatabase } from '../src/db/client.js';
import { applyMigrations, migrationsFolder } from '../src/db/migrations.js';
import { backupDatabase, verifyConnection, verifyDatabase } from '../src/db/backup.js';
import { Management } from '../src/domain/service.js';
import { provisionAdmin } from '../src/auth.js';
import { buildApp } from '../src/app.js';
import { manualBackupStatus } from '../src/backup-routes.js';
import { settings } from '../src/db/schema.js';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { seasonData } from '../src/public-routes.js';

it.each([
  ['QA-R5', 'resultado em preparação', /resultado.*#3/i, [
    "UPDATE matches SET result='{}' WHERE id=3",
    "UPDATE matches SET result=json_remove((SELECT result FROM matches WHERE id=1), '$.composition') WHERE id=3",
    "UPDATE matches SET result=json_remove((SELECT result FROM matches WHERE id=1), '$.keepers') WHERE id=3",
  ]],
  ['QA-H1', 'referência de gols protegidos', /histórico.*#3/i, [
    `UPDATE matches SET historical_lineups=json_object('planned',json(planned),'effective',json(planned),
      'protectedGoals',json('{}')) WHERE id=3`,
  ]],
  ['QA-R3', 'modelo efetivo', /modelo.*#1/i, [
    "UPDATE matches SET model=json_remove(model, '$.weights') WHERE id=1",
    "UPDATE matches SET model=json_remove(model, '$.keeperReferences.fixed') WHERE id=1",
    "UPDATE matches SET model=json_remove(model, '$.provisionalGames') WHERE id=1",
    "UPDATE matches SET model=json_set(model, '$.expectationScale', 0) WHERE id=1",
    'UPDATE matches SET model=NULL WHERE id=1',
  ]],
  ['QA-R7', 'avaliações fora das partidas válidas', /avaliações|participações/i, [
    "UPDATE matches SET status='cancelled' WHERE id=1",
    "UPDATE matches SET status='draft' WHERE id=1",
    'UPDATE players SET appearances=0 WHERE id=1',
  ]],
  ['QA-R1', 'temporada e data', /temporada.*#1/i, [
    'UPDATE matches SET season=2028 WHERE id=1',
    "UPDATE matches SET date='2027-02-29' WHERE id=1",
  ]],
  ['QA-R2', 'placar ao vivo', /placar.*#2/i, [
    ...['goals', 'assists', 'ownGoals'].map(field =>
      `UPDATE matches SET live_counts=json_set(live_counts, '$[0].${field}', -1) WHERE id=2`),
    "UPDATE matches SET live_counts=json_set(live_counts, '$[0].player', 5) WHERE id=2",
    "UPDATE matches SET live_counts=json_insert(live_counts, '$[#]', json_extract(live_counts,'$[0]')) WHERE id=2",
    "UPDATE matches SET live_counts=json_set(live_counts, '$[0].assists', 1) WHERE id=2",
    "UPDATE matches SET live_counts=json_set(live_counts, '$[0].goals', 201) WHERE id=2",
  ]],
  ['QA-R4', 'progressão de participações', /avaliações.*#1/i, [
    "UPDATE rating_history SET snapshot=json_remove(snapshot, '$.appearances') WHERE player_id=1",
    "UPDATE rating_history SET snapshot=json_set(snapshot, '$.appearances', 2) WHERE player_id=1",
    "UPDATE rating_history SET snapshot=json_set(snapshot, '$.appearances', 1.5) WHERE player_id=1",
  ]],
  ['QA-R6', 'coerência da última publicação', /publicação.*#2/i, [
    "UPDATE matches SET planned=json_set(planned, '$.A.players[0]', 5, '$.B.players[0]', 1) WHERE id=2",
    "UPDATE matches SET last_published=json_set(last_published, '$.date', '2027-02-02') WHERE id=2",
  ]],
  ['R1', 'escalação confirmada', /escalação/i, [
    "UPDATE matches SET planned='{}' WHERE id=2",
    "UPDATE matches SET planned=json_remove(planned, '$.A.players[0]') WHERE id=2",
  ]],
  ['R2', 'publicação original e última', /publicação/i, [
    "UPDATE matches SET last_published='{}' WHERE id=2",
    "UPDATE matches SET published=json_remove(published, '$.ratings') WHERE id=2",
    "UPDATE matches SET last_published=json_remove(last_published, '$.parameters.weights') WHERE id=2",
    "UPDATE matches SET published=json_remove(published, '$.ratings[0]') WHERE id=2",
  ]],
  ['R3', 'força efetiva', /força/i, [
    'UPDATE matches SET effective_strength=NULL WHERE id=1',
    "UPDATE matches SET effective_strength=json_remove(effective_strength, '$.A.total') WHERE id=1",
    "UPDATE matches SET effective_strength=json_set(effective_strength, '$.B.keeper', -1) WHERE id=1",
  ]],
  ['R4', 'rating histórico', /avaliações/i, [
    "UPDATE rating_history SET snapshot=json_set(snapshot, '$.after', 999) WHERE player_id=1",
    "UPDATE rating_history SET snapshot=json_set(snapshot, '$.before', -1) WHERE player_id=1",
    "UPDATE rating_history SET snapshot=json_set(snapshot, '$.after', 42) WHERE player_id=1",
  ]],
] as const)('%s rejeita inconsistências de %s na restauração', async (_, _label, error, mutations) => {
  const database = openDatabase(':memory:');
  try {
    applyMigrations(database);
    await provisionAdmin(database, { origin: 'https://gestao.example.test', secret: 'test-only-backup-history-secret-1234',
      trustedOrigins: [] }, 'qa@example.test', 'test-only-password', 'QA');
    const service = new Management(database.db, undefined, () => '2027-12-31');
    const selected = Array.from({ length: 8 }, (_, i) => service.savePlayer({
      name: 'Atleta ' + i, active: true, hired: false, positions: [], nickname: '', photo: '',
    }).id);
    const team = (players: number[]) => ({ players, mode: 'rotation' as const, keeper: null });
    const planned = { format: 4 as const, A: team(selected.slice(0, 4)), B: team(selected.slice(4)) };
    const game = { date: '2027-01-01', selected, cancellation: '', planned };
    service.saveMatch({ ...game, status: 'finalized', result: { composition: planned, score: { A: 0, B: 0 },
      counts: [], goals: [], keepers: [], participants: (['A', 'B'] as const).flatMap(side =>
        planned[side].players.map(player => ({ player, role: 'line' as const, reference: side, sides: [side] }))) } });
    service.saveMatch({ ...game, status: 'confirmed', result: null });
    service.saveMatch({ ...game, date: '2028-01-01', status: 'draft', planned: { ...planned, B: team([]) }, result: null });
    service.changeLiveCount(2, { revision: 0, liveRevision: 0, actionId: crypto.randomUUID(),
      side: 'A', player: 1, field: 'goals', delta: 1 });
    const verify = () => verifyConnection(database.sqlite, { restore: true, expectedInventory: 'a1-j8-p3' });
    expect(verify()).toBe('a1-j8-p3');
    for (const statement of mutations) {
      database.sqlite.exec('SAVEPOINT defect');
      expect(database.sqlite.prepare(statement).run().changes).toBe(1);
      expect.soft(verify, statement).toThrow(error);
      database.sqlite.exec('ROLLBACK TO defect; RELEASE defect');
    }
    expect(verify()).toBe('a1-j8-p3');
    // A preparação pode ter placar ainda sem autoria e o cancelamento é recuperável.
    const incomplete = { ...service.match(1).result!, score: { A: 2, B: 1 } };
    service.saveMatch({ ...game, date: '2028-01-01', status: 'draft', result: incomplete }, 3, 0);
    service.cancelMatch(1, 0, '', []);
    // A primeira publicação pode divergir da última. Uma preparação conserva o placar.
    service.saveMatch({ ...game, date: '2027-02-02', status: 'confirmed', result: null, resetResult: true,
      resetCounts: service.match(2).liveCounts, expectedLiveRevision: 1 }, 2, 0);
    expect(verify()).toBe('a1-j8-p3');
    service.changeLiveCount(2, { revision: 1, liveRevision: 0, actionId: crypto.randomUUID(),
      side: 'A', player: 1, field: 'goals', delta: 1 });
    service.saveMatch({ ...game, date: '2027-02-02', status: 'draft', result: null,
      planned: { ...planned, B: team([]) } }, 2, 1);
    expect(verify()).toBe('a1-j8-p3');
  } finally {
    database.sqlite.close();
  }
});

it('preserva a divulgação 1.0.0 anterior ao limite de diferença de um reserva', () => {
  const database = openDatabase(':memory:');
  try {
    applyMigrations(database);
    const service = new Management(database.db, undefined, () => '2027-12-31');
    const selected = Array.from({ length: 10 }, (_, i) => service.savePlayer({
      name: 'Atleta ' + i, active: true, hired: false, positions: [], nickname: '', photo: '',
    }).id);
    const team = (players: number[]) => ({ players, mode: 'rotation' as const, keeper: null });
    const planned = { format: 4 as const, A: team(selected.slice(0, 5)), B: team(selected.slice(5)) };
    const game = service.saveMatch({ date: '2027-01-01', selected, cancellation: '', planned, status: 'confirmed', result: null });
    const old = { format: 4 as const, A: team(selected.slice(0, 6)), B: team(selected.slice(6)) };
    const publication = { ...game.published!, composition: old, version: '1.0.0',
      parameters: { ...game.published!.parameters, version: '1.0.0' } };
    database.sqlite.prepare('UPDATE matches SET planned=?, published=?, last_published=?')
      .run(JSON.stringify(old), JSON.stringify(publication), JSON.stringify(publication));
    expect(verifyConnection(database.sqlite)).toBe('a0-j10-p1');
    expect(service.match(game.id).published).toEqual(publication);
  } finally { database.sqlite.close(); }
});

it('confere índices, JSON e avaliações de cada participante antes da restauração', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'idg-verify-history-'));
  const file = join(directory, 'copy.sqlite');
  const database = openDatabase(file);
  try {
    applyMigrations(database);
    await provisionAdmin(database, { origin: 'https://gestao.example.test', secret: 'test-only-backup-history-secret-1234',
      trustedOrigins: [] }, 'qa@example.test', 'test-only-password', 'QA');
    const service = new Management(database.db, undefined, () => '2027-12-31');
    const selected = Array.from({ length: 8 }, (_, i) => service.savePlayer({
      name: 'Atleta ' + i, active: true, hired: false, positions: [], nickname: '', photo: '',
    }).id);
    const team = (players: number[]) => ({ players, mode: 'rotation' as const, keeper: null });
    const planned = { format: 4 as const, A: team(selected.slice(0, 4)), B: team(selected.slice(4)) };
    service.saveMatch({ date: '2027-01-01', selected, status: 'finalized', cancellation: '', planned,
      result: { score: { A: 1, B: 0 }, counts: [{ side: 'A', player: 1, goals: 1, assists: 0, ownGoals: 0 }],
        goals: [], keepers: [], composition: planned,
        participants: (['A', 'B'] as const).flatMap(side => planned[side].players.map(player =>
          ({ player, role: 'line' as const, reference: side, sides: [side] }))) } });
    const verify = () => verifyDatabase(file, { restore: true, expectedInventory: 'a1-j8-p1' });
    expect(verify()).toBe('a1-j8-p1');
    service.prepareHistory();
    expect(seasonData(service).players.every(p => p.history.length === 1)).toBe(true);
    const sql = (statement: string) => database.sqlite.exec(statement);
    sql('DROP INDEX matches_request_key_unique');
    expect.soft(verify, 'índice obrigatório ausente').toThrow(/Estrutura/);
    sql('CREATE UNIQUE INDEX matches_request_key_unique ON matches(request_key)');
    sql('CREATE TEMP TABLE original AS SELECT result FROM matches');
    for (const [label, expression] of [
      ['goleiros ausentes', "json_remove(result, '$.keepers')"],
      ['contadores em formato de objeto', "json_set(result, '$.counts', json('{}'))"],
      ['placar divergente dos contadores', "json_set(result, '$.score.A', 9)"],
      ['placar divergente dos eventos', "json_remove(result, '$.counts')"],
      ['contador fora do time', "json_set(result, '$.counts[0].player', 8)"],
    ]) {
      sql('UPDATE matches SET result = ' + expression);
      expect.soft(verify, label).toThrow(/resultado/i);
      sql('UPDATE matches SET result = (SELECT result FROM original)');
    }
    // Um período parcial legado com gol contra e atribuição válida continua restaurável.
    sql(`UPDATE matches SET result = json_set(json_remove(result, '$.counts'),
      '$.keepers', json('[{"player":5,"side":"B","full":false,"minutes":30}]'),
      '$.goals', json('[{"side":"A","author":6,"assist":null,"own":true,"concededBy":5}]'))`);
    expect(verify()).toBe('a1-j8-p1');
    sql('UPDATE matches SET result = (SELECT result FROM original)');
    sql("UPDATE matches SET result = '{'");
    expect.soft(verify, 'resultado com JSON inválido').toThrow(/JSON/);
    sql('UPDATE matches SET result = (SELECT result FROM original)');
    sql("UPDATE rating_history SET snapshot = json_set(snapshot, '$.player', 2) WHERE player_id = 1");
    expect.soft(verify, 'avaliação atribuída a outro jogador').toThrow(/avaliações/);
    sql('DELETE FROM rating_history');
    expect.soft(verify, 'histórico de avaliações ausente').toThrow(/avaliações/);
    let unexpected: ReturnType<typeof openDatabase> | undefined;
    try {
      expect(() => { unexpected = openDatabase(file, true); }).toThrow(/avaliações/);
    } finally { unexpected?.sqlite.close(); }
  } finally {
    database.sqlite.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

it('rejeita arquivo vazio, SQLite alheio, versão desconhecida e estrutura incompleta antes de migrar', () => {
  const directory = mkdtempSync(join(tmpdir(), 'idg-verify-'));
  const file = join(directory, 'copy.sqlite');
  try {
    writeFileSync(file, '');
    expect(() => verifyDatabase(file)).toThrow(/vazio/);
    const db = openDatabase(file);
    try {
      db.sqlite.exec('CREATE TABLE another(id INTEGER PRIMARY KEY)');
      expect(() => verifyDatabase(file)).toThrow(/Inimigos do Gol/);
      db.sqlite.exec('DROP TABLE another');
      applyMigrations(db);
      expect(verifyDatabase(file)).toBe('a0-j0-p0');
      expect(() => verifyDatabase(file, { restore: true })).toThrow(/administrativa/);
      db.sqlite.exec('DELETE FROM settings');
      expect(() => verifyDatabase(file)).toThrow(/configuração/);
      db.sqlite.exec('INSERT INTO settings(id) VALUES(1); DROP TABLE player_creations');
      expect(() => verifyDatabase(file)).toThrow(/Estrutura/);
      db.sqlite.exec('UPDATE __drizzle_migrations SET created_at = 0');
      expect(() => verifyDatabase(file)).toThrow(/migrações/);
    } finally { db.sqlite.close(); }
  } finally { rmSync(directory, { recursive: true, force: true }); }
});

it('verifica cópia 0010 sem antecipar a migração para a nova versão', () => {
  const directory = mkdtempSync(join(tmpdir(), 'idg-legacy-'));
  const file = join(directory, 'old.sqlite');
  const db = openDatabase(file);
  try {
    db.sqlite.exec('CREATE TABLE __drizzle_migrations(id SERIAL PRIMARY KEY, hash text NOT NULL, created_at numeric)');
    for (const migration of readMigrationFiles({ migrationsFolder }).slice(0, 11)) {
      for (const statement of migration.sql) db.sqlite.exec(statement);
      db.sqlite.prepare('INSERT INTO __drizzle_migrations(hash,created_at) VALUES(?,?)').run(migration.hash, migration.folderMillis);
    }
    expect(verifyDatabase(file)).toBe('a0-j0-p0');
    expect(db.sqlite.prepare('SELECT count(*) FROM __drizzle_migrations').pluck().get()).toBe(11);
    applyMigrations(db);
    expect(verifyDatabase(file)).toBe('a0-j0-p0');
  } finally { db.sqlite.close(); rmSync(directory, { recursive: true, force: true }); }
});

it('restaura em ambiente isolado uma cópia consistente do banco em uso, incluindo fotos e autenticação', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'idg-backup-'));
  const source = join(directory, 'live.sqlite');
  const copy = join(directory, 'backup.sqlite');
  const restore = join(directory, 'restore.sqlite');
  const live = openDatabase(source);
  const config = { origin: 'http://127.0.0.1:5174', secret: 'test-restore-secret-32-characters', trustedOrigins: [] };
  try {
    applyMigrations(live);
    await provisionAdmin(live, config, 'backup@example.test', 'backup-password-2027', 'Administrador');
    const management = new Management(live.db);
    const player = management.savePlayer({ name: 'Antes do backup', nickname: '', photo: 'data:image/png;base64,AA==', positions: [], active: true, hired: false });
    expect(await backupDatabase(source, copy)).toBe('a1-j1-p0');
    expect(verifyDatabase(copy, { restore: true, expectedInventory: 'a1-j1-p0' })).toBe('a1-j1-p0');
    expect(() => verifyDatabase(copy, { restore: true, expectedInventory: 'a1-j2-p0' })).toThrow(/inventário/);
    expect(readdirSync(directory).filter((name) => name.startsWith('backup.sqlite'))).toEqual(['backup.sqlite']);
    await expect(backupDatabase(source, copy)).rejects.toThrow(/novo arquivo/);
    management.updatePlayer({ ...player, name: 'Depois do backup' }, player.id, player.revision);
    await backupDatabase(copy, restore);
    verifyDatabase(restore);
    const restored = openDatabase(restore);
    applyMigrations(restored);
    const app = buildApp(restored, false, config);
    try {
      expect(new Management(restored.db).players()).toEqual([player]);
      const login = await app.inject({ method: 'POST', url: '/api/auth/sign-in/email', headers: { host: '127.0.0.1:5174', origin: config.origin },
        payload: { email: 'backup@example.test', password: 'backup-password-2027' } });
      expect(login.statusCode).toBe(200);
      expect((await app.inject({ url: '/api/health' })).statusCode).toBe(200);
    } finally { await app.close(); }
    expect(management.players()[0]?.name).toBe('Depois do backup');
  } finally {
    live.sqlite.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

it('considera atrasada uma confirmação externa somente após 30 dias, incluindo a ausência de confirmação', () => {
  const confirmed = '2027-01-01T12:00:00.000Z';
  expect(manualBackupStatus(null, new Date(confirmed)).overdue).toBe(true);
  expect(manualBackupStatus(confirmed, new Date('2027-01-31T12:00:00.000Z')).overdue).toBe(false);
  expect(manualBackupStatus(confirmed, new Date('2027-01-31T12:00:00.001Z')).overdue).toBe(true);
});

it('permite baixar e confirmar separadamente o backup externo autenticado, restaurando a cópia baixada', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'idg-manual-restore-'));
  const filename = join(directory, 'download.sqlite');
  const database = openDatabase(':memory:');
  applyMigrations(database);
  const origin = 'https://gestao.inimigosdogol.com.br';
  const config = { origin, publicOrigins: ['https://inimigosdogol.com.br'], secret: 'manual-backup-test-secret-long-enough', trustedOrigins: [] };
  await provisionAdmin(database, config, 'backup@example.test', 'manual-backup-password-2027', 'Administrador');
  const player = new Management(database.db).savePlayer({ name: 'Atleta salvo', nickname: '', photo: 'data:image/png;base64,AA==', positions: [], active: true, hired: false });
  const app = buildApp(database, false, config);
  const host = new URL(origin).host;
  const prefix = '/api/admin/backup/';
  try {
    const login = await app.inject({ method: 'POST', url: '/api/auth/sign-in/email', headers: { host, origin }, payload: { email: 'backup@example.test', password: 'manual-backup-password-2027' } });
    expect(login.statusCode).toBe(200);
    const cookie = login.cookies.map((entry) => entry.name + '=' + entry.value).join('; ');
    const headers = { host, origin, cookie };
    expect((await app.inject({ url: prefix + 'download', headers: { host } })).statusCode).toBe(401);
    expect((await app.inject({ url: prefix + 'download', headers: { host: 'inimigosdogol.com.br', cookie } })).statusCode).toBe(403);
    expect((await app.inject({ method: 'POST', url: prefix + 'confirm', headers: { host, origin: 'https://inimigosdogol.com.br', cookie } })).statusCode).toBe(403);
    expect((await app.inject({ url: prefix + 'status', headers })).json()).toMatchObject({ lastExternalBackupAt: null, overdue: true });
    const download = await app.inject({ url: prefix + 'download', headers });
    expect(download.statusCode).toBe(200);
    expect(download.headers['cache-control']).toBe('no-store');
    expect(download.headers['content-disposition']).toMatch(/attachment; filename="inimigos-do-gol-.*-a1-j1-p0\.sqlite"/);
    writeFileSync(filename, download.rawPayload);
    verifyDatabase(filename);
    expect((await app.inject({ url: prefix + 'status', headers })).json()).toMatchObject({ lastExternalBackupAt: null, overdue: true });
    const confirmation = await app.inject({ method: 'POST', url: prefix + 'confirm', headers });
    expect(confirmation.statusCode).toBe(200);
    expect(confirmation.json()).toMatchObject({ overdue: false });
    expect(database.db.select().from(settings).get()?.lastExternalBackupAt).toBe(confirmation.json().lastExternalBackupAt);
    expect((await app.inject({ url: prefix + 'status', headers })).json()).toEqual(confirmation.json());
    const restored = openDatabase(filename);
    applyMigrations(restored);
    const restoredApp = buildApp(restored, false, config);
    try {
      expect(new Management(restored.db).players()).toEqual([player]);
      const restoredLogin = await restoredApp.inject({ method: 'POST', url: '/api/auth/sign-in/email', headers: { host, origin },
        payload: { email: 'backup@example.test', password: 'manual-backup-password-2027' } });
      expect(restoredLogin.statusCode).toBe(200);
    } finally { await restoredApp.close(); }
  } finally {
    await app.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
