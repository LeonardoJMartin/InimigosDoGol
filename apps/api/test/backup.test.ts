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
  ['3AE-R3', 'motivo do cancelamento', /cancelamento.*#1/i, [
    "UPDATE matches SET cancellation=x'4142' WHERE id=1",
    "UPDATE matches SET cancellation=printf('%0501d', 1) WHERE id=1",
  ]],
  ['3AE-R5a', 'cadastro na primeira publicação', /publicação.*#2/i, [
    "UPDATE matches SET published=json_set(published,'$.composition.A.players[0]',999,'$.ratings[0].id',999) WHERE id=2",
  ]],
  ['3AE-R5b', 'média de linha na última publicação', /publicação.*#2/i, [
    `UPDATE matches SET last_published=json_set(last_published,'$.strength.A.line',100,
      '$.strength.A.total',85,'$.strength.difference',37.5) WHERE id=2`,
    `UPDATE matches SET published=json_set(published,'$.strength.A.keeper',60,
      '$.strength.A.total',52.5,'$.strength.difference',5) WHERE id=2`,
  ]],
  ['3AE-R6', 'chave de criação', /chave.*#2/i, [
    "UPDATE matches SET request_key='ilegivel' WHERE id=2",
    "UPDATE matches SET request_key=x'4142' WHERE id=2",
  ]],
  ['3AE-R7', 'confirmação de backup externo', /backup externo/i, [
    "UPDATE settings SET last_external_backup_at='invalido'",
    "UPDATE settings SET last_external_backup_at='2027-02-29T00:00:00.000Z'",
    "UPDATE settings SET last_external_backup_at=x'4142'",
  ]],
  ['B129-R01', 'rating sem participação', /rating.*#1/i, [
    'UPDATE players SET active=0, rating=999 WHERE id=1',
    'UPDATE players SET rating=-1 WHERE id=1',
    "UPDATE players SET rating='inválido' WHERE id=1",
    'UPDATE players SET keeper_rating=101 WHERE id=1',
  ]],
  ['B129-R04', 'vínculos do resultado em preparação', /resultado.*#3/i, [
    ...['composition.A.players[0]', 'participants[0].player', 'counts[0].player', 'keepers[0].player',
      'goals[0].author', 'goals[0].assist', 'goals[0].concededBy'].map(field =>
      `UPDATE matches SET result=json_set(result, '$.${field}', 900) WHERE id=3`),
    "UPDATE matches SET result=json_set(result,'$.composition.A.keeper',900,'$.composition.A.mode','fixed') WHERE id=3",
  ]],
  ['B129-R05', 'campos do cadastro', /cadastro.*#1/i, [
    "UPDATE players SET name=x'4161' WHERE id=1",
    "UPDATE players SET name='   ' WHERE id=1",
    "UPDATE players SET nickname=x'4142' WHERE id=1",
    "UPDATE players SET photo='foto inválida' WHERE id=1",
    'UPDATE players SET active=2 WHERE id=1',
    'UPDATE players SET hired=-1 WHERE id=1',
  ]],
  ['B129-R06', 'parâmetros do modelo vigente', /modelo.*#1/i, [
    "UPDATE matches SET model=json_set(model,'$.weights.line',0.1) WHERE id=1",
    "UPDATE matches SET model=json_set(model,'$.provisionalGames',1) WHERE id=1",
    "UPDATE matches SET model=json_set(model,'$.keeperCalibration.priorMinutes',1) WHERE id=1",
    "UPDATE matches SET model=json_remove(model,'$.weights.result') WHERE id=1",
  ]],
  ['R339-B', 'aritmética da publicação', /publicação.*#2/i, [
    "UPDATE matches SET last_published=json_set(last_published,'$.strength.A.total',99) WHERE id=2",
    "UPDATE matches SET published=json_set(published,'$.strength.B.total',99) WHERE id=2",
    "UPDATE matches SET last_published=json_set(last_published,'$.strength.difference',1) WHERE id=2",
  ]],
  ['R339-C', 'revisão cadastral', /revisão.*jogador.*#1/i, [
    'UPDATE players SET revision=-1 WHERE id=1',
    'UPDATE players SET revision=1.5 WHERE id=1',
  ]],
  ['R339-D', 'estimativa anual sem estreia', /estimativa.*#1/i, [
    'UPDATE newcomer_estimates SET rating=999 WHERE player_id=1',
    'UPDATE newcomer_estimates SET rating=-1 WHERE player_id=1',
    "UPDATE newcomer_estimates SET rating='inválido' WHERE player_id=1",
    'UPDATE newcomer_estimates SET year=2026 WHERE player_id=1',
    'UPDATE newcomer_estimates SET year=2027.5 WHERE player_id=1',
    'UPDATE newcomer_estimates SET year=10000 WHERE player_id=1',
  ]],
  ['REV-2', 'posições do cadastro', /posições.*#1/i, [
    ...[['zagueiro'], ['ala', 'ala'], ['ala', 'fixo', 'pivô']].map(positions =>
      `UPDATE players SET positions='${JSON.stringify(positions)}' WHERE id=1`),
  ]],
  ['REV-3', 'amostra de estreia', /amostra.*#1/i, [
    ...[{}, [1, 1], [9], [0], ['1']].map(ids =>
      `UPDATE rating_history SET snapshot=json_set(snapshot, '$.openingActiveIds',json('${JSON.stringify(ids)}')) WHERE player_id=1`),
    "UPDATE matches SET opening_roster='[99]' WHERE id=1",
    "UPDATE opening_cohorts SET active_ids='[1,1]' WHERE match_id=1 AND player_id=1",
  ]],
  ['REV-5a', 'situação desconhecida', /situação.*#2/i, [
    "UPDATE matches SET status='confirmada' WHERE id=2",
  ]],
  ['REV-5b', 'revisão inválida', /revisão.*#2/i, [
    'UPDATE matches SET live_revision=-1 WHERE id=2',
    'UPDATE matches SET revision=1.5 WHERE id=2',
  ]],
  ['REV-5c', 'vínculos da seleção', /seleção.*#2/i, [
    `UPDATE matches SET selected=json_set(selected,'$[0]',99), planned=json_set(planned,'$.A.players[0]',99),
      last_published=json_set(last_published,'$.composition.A.players[0]',99,'$.ratings[0].id',99) WHERE id=2`,
    'DELETE FROM match_players WHERE match_id=2 AND player_id=1',
  ]],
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
] as const)('%s rejeita inconsistências de %s na restauração', async (scenario, _label, error, mutations) => {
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
    if (!scenario.startsWith('REV-5')) service.changeLiveCount(2, { revision: 0, liveRevision: 0, actionId: crypto.randomUUID(),
      side: 'A', player: 1, field: 'goals', delta: 1 });
    if (scenario === 'REV-3') database.sqlite.exec('UPDATE matches SET opening_review=1 WHERE id=1');
    if (scenario === '3AE-R3') service.cancelMatch(1, 0, 'Chuva', []);
    if (scenario === '3AE-R6') database.sqlite.prepare('UPDATE matches SET request_key=? WHERE id=2').run(crypto.randomUUID());
    if (scenario === 'R339-D' || scenario === 'B129-R01') service.cancelMatch(1, 0, '', []);
    if (scenario === 'B129-R04') {
      const draft = { ...service.match(1).result!,
        keepers: [{ player: 0, side: 'A', full: false, minutes: null }],
        goals: [{ side: 'A', author: 0, assist: null, own: false, concededBy: null }],
        counts: [{ side: 'A', player: 1, goals: 0, assists: 0, ownGoals: 0 }] };
      database.sqlite.prepare('UPDATE matches SET result=? WHERE id=3').run(JSON.stringify(draft));
    }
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
    if (scenario === 'R339-D' || scenario === 'B129-R01' || scenario === 'B129-R04' || scenario === '3AE-R3') return;
    const incomplete = { ...service.match(1).result!, score: { A: 2, B: 1 } };
    service.saveMatch({ ...game, date: '2028-01-01', status: 'draft', result: incomplete }, 3, 0);
    service.cancelMatch(1, 0, '', []);
    // A primeira publicação pode divergir da última. Uma preparação conserva o placar.
    service.saveMatch({ ...game, date: '2027-02-02', status: 'confirmed', result: null, resetResult: true,
      resetCounts: service.match(2).liveCounts, expectedLiveRevision: service.match(2).liveRevision }, 2, 0);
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

it.each(['direta', 'em etapas'] as const)('R339-A REV-6 migra a publicação da 0002 e reabre a escalação na operação (%s)', async (path) => {
  const directory = mkdtempSync(join(tmpdir(), 'idg-0002-'));
  const file = join(directory, 'old.sqlite');
  const source = openDatabase(':memory:');
  const old = openDatabase(file);
  try {
    applyMigrations(source);
    const service = new Management(source.db);
    const selected = Array.from({ length: 8 }, (_, i) => service.savePlayer({
      name: 'Atleta ' + i, nickname: '', photo: '', active: true, hired: false, positions: [],
    }).id);
    const team = (players: number[]) => ({ players, mode: 'rotation' as const, keeper: null });
    const planned = { format: 4 as const, A: team(selected.slice(0, 4)), B: team(selected.slice(4)) };
    const game = service.saveMatch({ date: '2027-01-01', status: 'confirmed', cancellation: '', selected, planned, result: null });
    const { sqlite } = old;
    sqlite.exec('CREATE TABLE __drizzle_migrations(id SERIAL PRIMARY KEY, hash text NOT NULL, created_at numeric)');
    for (const migration of readMigrationFiles({ migrationsFolder }).slice(0, 3)) {
      for (const statement of migration.sql) sqlite.exec(statement);
      sqlite.prepare('INSERT INTO __drizzle_migrations(hash,created_at) VALUES(?,?)').run(migration.hash, migration.folderMillis);
    }
    await provisionAdmin(old, { origin: 'https://gestao.example.test', secret: 'test-only-backup-history-secret-1234',
      trustedOrigins: [] }, 'qa@example.test', 'test-only-password', 'QA');
    sqlite.exec('INSERT INTO seasons VALUES(2027)');
    for (const player of service.players()) {
      sqlite.prepare("INSERT INTO players(name,nickname,photo,positions,active,hired) VALUES(?,'','','[]',1,0)").run(player.name);
    }
    sqlite.prepare(`INSERT INTO matches(date,season,status,selected,planned,cancellation,published)
      VALUES(?,2027,'confirmed',?,?,'',?)`).run(game.date, JSON.stringify(selected), JSON.stringify(planned), JSON.stringify(game.published));
    for (const id of selected) sqlite.prepare('INSERT INTO match_players VALUES(1,?)').run(id);
    expect(verifyConnection(sqlite, { restore: true })).toBe('a1-j8-p1');
    if (path === 'em etapas') {
      for (const migration of readMigrationFiles({ migrationsFolder }).slice(3, 13)) {
        for (const statement of migration.sql) sqlite.exec(statement);
        sqlite.prepare('INSERT INTO __drizzle_migrations(hash,created_at) VALUES(?,?)').run(migration.hash, migration.folderMillis);
        expect.soft(() => verifyConnection(sqlite, { restore: true }), migration.folderMillis.toString()).not.toThrow();
        expect(sqlite.prepare('SELECT last_published FROM matches').pluck().get()).toBeNull();
      }
      sqlite.exec("UPDATE matches SET date='2027-01-03'");
      expect(() => verifyConnection(sqlite)).toThrow(/publicação/i);
      sqlite.exec("UPDATE matches SET date='2027-01-01'");
    }
    applyMigrations(old);
    const migrated = new Management(old.db, undefined, () => game.date);
    migrated.prepareHistory();
    expect(migrated.liveMatches()).toHaveLength(1);
    expect.soft(seasonData(migrated).matches).toHaveLength(1);
    expect(migrated.match(1).lastPublished).toEqual(game.published);
    sqlite.exec('SAVEPOINT missing; UPDATE matches SET last_published=NULL');
    expect(() => verifyConnection(sqlite)).toThrow(/publicação/i);
    sqlite.exec('ROLLBACK TO missing; RELEASE missing');
    const reopened = openDatabase(file, true);
    try {
      const current = new Management(reopened.db);
      const later = current.saveMatch({ date: '2027-01-02', status: 'confirmed', cancellation: '', selected, planned, result: null }, 1, 0);
      applyMigrations(reopened);
      expect(current.match(1).lastPublished?.date).toBe('2027-01-02');
      expect(later.published).toEqual(game.published);
      expect(verifyConnection(reopened.sqlite, { restore: true })).toBe('a1-j8-p1');
    } finally { reopened.sqlite.close(); }
  } finally {
    source.sqlite.close();
    old.sqlite.close();
    rmSync(directory, { recursive: true, force: true });
  }
});

it.each(['R339-E goleiro integral ausente', 'R339-F amostra de estreia divergente'])('%s na restauração', async (scenario) => {
  const database = openDatabase(':memory:');
  const { sqlite } = database;
  try {
    applyMigrations(database);
    await provisionAdmin(database, { origin: 'https://gestao.example.test', secret: 'test-only-backup-history-secret-1234',
      trustedOrigins: [] }, 'qa@example.test', 'test-only-password', 'QA');
    const service = new Management(database.db, undefined, () => '2027-12-31');
    const ids = Array.from({ length: 9 }, (_, i) => service.savePlayer({
      name: 'Atleta ' + i, active: true, hired: false, positions: [], nickname: '', photo: '',
    }).id);
    const play = (debut = false) => {
      const planned = { format: 4 as const,
        A: { players: debut ? [1, 2, 3, 4, 9] : [1, 2, 3, 4], mode: 'fixed' as const, keeper: 1 },
        B: { players: [5, 6, 7, 8], mode: 'rotation' as const, keeper: null } };
      return service.saveMatch({ date: '2027-01-05', status: 'finalized', planned, selected: ids.slice(0, debut ? 9 : 8), cancellation: '',
        result: { composition: planned, score: { A: 2, B: 0 }, goals: [], keepers: [],
          counts: [{ player: 2, side: 'A', goals: 2, assists: 0, ownGoals: 0 }],
          participants: (['A', 'B'] as const).flatMap(side => planned[side].players.map(player =>
            ({ player, reference: side, sides: [side], role: 'line' as const }))) } });
    };
    const verify = () => verifyConnection(sqlite, { restore: true });
    const keeper = scenario.startsWith('R339-E');
    if (!keeper) for (let i = 0; i < 10; i++) play();
    const original = play(!keeper);
    expect(verify()).toBe(keeper ? 'a1-j9-p1' : 'a1-j9-p11');
    if (keeper) {
      expect(original.result!.keepers).toEqual([{ side: 'A', player: 1, full: true, minutes: 60 }]);
    } else {
      expect(original.ratings.find(row => row.player === 9)?.openingActiveIds).toEqual(ids);
      sqlite.exec("SAVEPOINT reordered; UPDATE opening_cohorts SET active_ids='[9,8,7,6,5,4,3,2,1]' WHERE player_id=9");
      expect(verify()).toBe('a1-j9-p11');
      sqlite.exec('ROLLBACK TO reordered; RELEASE reordered');
    }
    sqlite.exec('SAVEPOINT inconsistent');
    const change = keeper ? "UPDATE matches SET result=json_set(result,'$.keepers',json('[]')) WHERE id=1"
      : "UPDATE opening_cohorts SET active_ids='[5,6,7,8]' WHERE match_id=11 AND player_id=9";
    expect(sqlite.prepare(change).run().changes).toBe(1);
    expect.soft(verify).toThrow(keeper ? /resultado.*#1/i : /amostra.*#11.*#9/i);
    sqlite.exec('ROLLBACK TO inconsistent; RELEASE inconsistent');
    play();
    expect(service.match(original.id).ratings).toEqual(original.ratings);
    expect(verify()).toBe(keeper ? 'a1-j9-p2' : 'a1-j9-p12');
  } finally { sqlite.close(); }
});

it('REV-4 confere o rating com o resultado efetivo sem reescrever a cópia', () => {
  const database = openDatabase(':memory:');
  try {
    applyMigrations(database);
    const service = new Management(database.db, undefined, () => '2027-12-31');
    const selected = Array.from({ length: 8 }, (_, i) => service.savePlayer({
      name: 'Atleta ' + i, nickname: '', photo: '', active: true, hired: false, positions: [],
    }).id);
    const team = (players: number[]) => ({ players, mode: 'rotation' as const, keeper: null });
    const planned = { format: 4 as const, A: team(selected.slice(0, 4)), B: team(selected.slice(4)) };
    const game = { date: '2027-01-01', selected, status: 'finalized' as const, cancellation: '', planned,
      result: { score: { A: 1, B: 0 }, counts: [{ side: 'A' as const, player: 1, goals: 1, assists: 0, ownGoals: 0 }],
        goals: [], keepers: [], composition: planned,
        participants: (['A', 'B'] as const).flatMap(side => planned[side].players.map(player =>
          ({ player, role: 'line' as const, reference: side, sides: [side] }))) } };
    const saved = service.saveMatch(game);
    const verify = () => verifyConnection(database.sqlite);
    expect(verify()).toBe('a0-j8-p1');
    database.sqlite.exec(`UPDATE matches SET result=json_set(result,'$.score.A',0,'$.score.B',1,
      '$.counts[0].side','B','$.counts[0].player',5)`);
    const altered = service.match(saved.id);
    expect(altered.result?.score).toEqual({ A: 0, B: 1 });
    expect.soft(verify).toThrow(/avaliações.*#1/i);
    expect(service.match(saved.id)).toEqual(altered);
    const corrected = service.saveMatch({ ...game, result: altered.result }, saved.id, saved.revision);
    expect(corrected.ratings[0]!.after).not.toBe(saved.ratings[0]!.after);
    for (let i = 0; i < 11; i++) {
      const fixed = { ...planned, A: { ...planned.A, mode: 'fixed' as const, keeper: 1 } };
      service.saveMatch({ ...game, planned: fixed, result: { ...game.result, composition: fixed } });
    }
    expect(verify()).toBe('a0-j8-p12');
    database.sqlite.exec("UPDATE matches SET result=json_set(result,'$.counts[0].player',2) WHERE id=12");
    expect.soft(verify).toThrow(/avaliações.*#12/i);
  } finally { database.sqlite.close(); }
});

it('REV-4 preserva a precisão do goleiro avaliado em minutos pelo modelo 1.2.1', () => {
  const database = openDatabase(':memory:');
  try {
    applyMigrations(database);
    const service = new Management(database.db, undefined, () => '2027-12-31');
    const selected = Array.from({ length: 8 }, (_, i) => service.savePlayer({
      name: 'Atleta ' + i, nickname: '', photo: '', active: true, hired: false, positions: [],
    }).id);
    const team = (players: number[]) => ({ players, mode: 'fixed' as const, keeper: players[0]! });
    const planned = { format: 4 as const, A: team(selected.slice(0, 4)), B: team(selected.slice(4)) };
    for (let i = 0; i < 6; i++) {
      const score = { A: i, B: i * 3 % 7 };
      const sides = ['A', 'B'] as const;
      service.saveMatch({ date: '2027-01-01', selected, status: 'finalized', cancellation: '', planned,
        result: { score, goals: [], keepers: [], composition: planned,
          counts: sides.map(side => ({ side, player: planned[side].players[1]!, goals: score[side], assists: 0, ownGoals: 0 })),
          participants: sides.flatMap(side => planned[side].players.map(player =>
            ({ player, role: 'line' as const, reference: side, sides: [side] }))) } });
    }
    // Valores obtidos com o cálculo em minutos de 34846a3 e o equivalente em jogos.
    const keeper = service.match(6).ratings.find(row => row.player === 5)!;
    expect(keeper.performance).toBeCloseTo(21.033656453957832, 12);
    const write = database.sqlite.prepare('UPDATE rating_history SET snapshot=? WHERE match_id=6 AND player_id=5');
    write.run(JSON.stringify({ ...keeper, performance: 21.033656453957835 }));
    expect(() => verifyConnection(database.sqlite)).not.toThrow();
    expect(verifyConnection(database.sqlite)).toBe('a0-j8-p6');
    expect(service.match(6).ratings.find(row => row.player === 5)!.performance).toBe(21.033656453957835);
  } finally { database.sqlite.close(); }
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
    sql(`UPDATE matches SET model=NULL, result = json_set(json_remove(result, '$.counts'),
      '$.keepers', json('[{"player":5,"side":"B","full":false,"minutes":30}]'),
      '$.goals', json('[{"side":"A","author":6,"assist":null,"own":true,"concededBy":5}]'))`);
    // A cópia válida deve conter também as avaliações do novo gol contra e do período parcial.
    service.prepareHistory();
    expect(verify()).toBe('a1-j8-p1');
    sql('UPDATE matches SET model=NULL, result = (SELECT result FROM original)');
    service.prepareHistory();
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

it.each(['invalido', '2027-02-29T00:00:00.000Z'])('3AE-R7 trata %s como confirmação desconhecida', value => {
  expect(manualBackupStatus(value, new Date('2035-02-10'))).toEqual({
    lastExternalBackupAt: null, intervalDays: 30, overdue: true,
  });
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
