import { chmodSync, existsSync, linkSync, mkdirSync, rmSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import Database from 'better-sqlite3';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import type { RatingSnapshot } from '@idg/shared';
import { model, type RatingState, RatingTimeline } from '../domain/rating.js';
import { migrationsFolder } from './migrations.js';
import { externalBackupDate, matchDate, matchRevision, matchSchema, playerSchema, storedEstimate, storedLineups, storedModel, storedRating, storedResultSchema, storedStrength,
  storedPlayerFields, storedPlayerRatings, validateDraftPlayers, validatePublication, validateStoredLiveCounts,
  validateStoredPlan, validateStoredResult } from '../domain/validation.js';

function verifySchema(db: Database.Database) {
  if (!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='__drizzle_migrations'").get()) {
    throw new Error('O arquivo não é um banco do Inimigos do Gol.');
  }
  const versions = db.prepare('SELECT created_at FROM __drizzle_migrations ORDER BY created_at').pluck().all();
  const migrations = readMigrationFiles({ migrationsFolder });
  if (versions.length < 2 || versions.some((version, i) => version !== migrations[i]?.folderMillis)) {
    throw new Error('Histórico de migrações incompleto ou incompatível.');
  }
  // Compare com a versão da cópia, antes de qualquer migração de restauração.
  const reference = new Database(':memory:');
  try {
    for (const migration of migrations.slice(0, versions.length)) {
      for (const statement of migration.sql) reference.exec(statement);
    }
    const columns = `SELECT t.name, c.name AS column_name, c.type, c.pk, c."notnull" FROM sqlite_schema t,
      pragma_table_info(t.name) c WHERE t.type = 'table' AND t.name NOT LIKE 'sqlite_%'
      AND t.name <> '__drizzle_migrations' ORDER BY t.name, c.cid`;
    const indexes = `SELECT t.name, i.name AS idx, i."unique", i.partial, c.seqno, c.name AS col, c.coll
      FROM sqlite_schema t, pragma_index_list(t.name) i, pragma_index_xinfo(i.name) c
      WHERE t.type = 'table' AND t.name <> '__drizzle_migrations' AND c.key = 1
      ORDER BY t.name, i.name, c.seqno`;
    const references = `SELECT t.name, f."from", f."table", f."to", f.on_update, f.on_delete
      FROM sqlite_schema t, pragma_foreign_key_list(t.name) f WHERE t.type = 'table'
      ORDER BY t.name, f."from", f."table", f."to"`;
    if ([columns, indexes, references].some(query =>
      JSON.stringify(db.prepare(query).all()) !== JSON.stringify(reference.prepare(query).all())) ||
        !db.prepare('SELECT 1 FROM settings WHERE id=1').get()) {
      throw new Error('Estrutura ou configuração do banco IDG inválida.');
    }
  } finally { reference.close(); }
  return versions.length - 1;
}

function sameEvaluation(actual: RatingSnapshot, expected: RatingSnapshot) {
  // A versão 1.2.1 já ponderou os goleiros em minutos e em frações de jogo.
  // Tolere apenas ruído numérico na reprodução, sem arredondar o histórico.
  const same = (a: number | null | undefined, b: number | null | undefined) =>
    a === b || (typeof a === 'number' && typeof b === 'number' && Math.abs(a - b) <= 1e-12);
  return actual.version === expected.version && same(actual.after, expected.after) &&
    same(actual.performance, expected.performance) && actual.keeperMinutes === expected.keeperMinutes &&
    same(actual.keeperBefore, expected.keeperBefore) && same(actual.keeperAfter, expected.keeperAfter) &&
    same(actual.keeperExpectedGoals, expected.keeperExpectedGoals) &&
    (['fixed', 'hired', 'rotation'] as const).every(mode => same(actual.keeperByMode?.[mode], expected.keeperByMode?.[mode]));
}

function verifyHistory(db: Database.Database, version: number) {
  if (version >= 4 && !externalBackupDate.safeParse(db.prepare('SELECT last_external_backup_at FROM settings WHERE id=1').pluck().get()).success) {
    throw new Error('Data de confirmação do backup externo inválida.');
  }
  // As consultas são montadas apenas com nomes fixos, conforme a versão da cópia.
  const arrays = ['selected'];
  const objects = ['planned', 'result', 'published', 'effective_strength', 'model'];
  if (version >= 3) objects.push('last_published');
  if (version >= 5) arrays.push('live_counts');
  if (version >= 10) objects.push('historical_lineups');
  if (version >= 12) arrays.push('opening_roster');
  function checkJson(table: string, lists: string[], records: string[]) {
    const invalid = [...lists, ...records].map(name =>
      `(${name} IS NOT NULL AND CASE WHEN json_valid(${name}) THEN json_type(${name}) <> '${lists.includes(name) ? 'array' : 'object'}' ELSE 1 END)`);
    if (db.prepare(`SELECT 1 FROM ${table} WHERE ${invalid.join(' OR ')} LIMIT 1`).get()) {
      throw new Error('JSON inválido na tabela ' + table + '.');
    }
  }
  checkJson('players', ['positions'], []);
  checkJson('matches', arrays, objects);
  checkJson('rating_history', [], ['snapshot']);
  if (version >= 9) checkJson('opening_cohorts', ['active_ids'], []);

  const roster: { id: number; rating: number; appearances: number }[] = [];
  const players = db.prepare<[], {
    id: number; name: string; nickname: string; photo: string; active: number; hired: number; positions: string;
    rating: number; keeper_rating: number | null; appearances: number; revision: number;
  }>(
    `SELECT id, name, nickname, photo, active, hired, positions, rating, keeper_rating, appearances,
      ${version >= 8 ? 'revision' : '0'} AS revision FROM players`);
  // Verifique uma foto por vez, sem carregar todas as imagens na memória.
  for (const player of players.iterate()) {
    const { id, positions, revision, rating, appearances } = player;
    if (!storedPlayerRatings.safeParse(player).success) {
      throw new Error('Rating inválido para o jogador #' + id + '.');
    }
    if (!storedPlayerFields.safeParse(player).success) {
      throw new Error('Cadastro inválido do jogador #' + id + '.');
    }
    if (!matchRevision.safeParse(revision).success) {
      throw new Error('Revisão inválida no cadastro do jogador #' + id + '.');
    }
    if (!playerSchema.shape.positions.safeParse(JSON.parse(positions)).success) {
      throw new Error('Posições inválidas no cadastro do jogador #' + id + '.');
    }
    roster.push({ id, rating, appearances });
  }
  const registered = new Set(roster.map(player => player.id));
  if (version >= 12) {
    const estimates = db.prepare<[], { player_id: number; year: number; rating: number }>(
      'SELECT player_id, year, rating FROM newcomer_estimates');
    for (const estimate of estimates.iterate()) {
      if (!storedEstimate.safeParse(estimate).success) {
        throw new Error('Estimativa anual inválida para o jogador #' + estimate.player_id + '.');
      }
    }
  }
  function checkSample(ids: unknown, matchId: number): asserts ids is number[] {
    if (!Array.isArray(ids) || new Set(ids).size !== ids.length ||
        ids.some(id => !Number.isSafeInteger(id) || id <= 0 || !registered.has(id))) {
      throw new Error('Amostra de estreia inválida na partida #' + matchId + '.');
    }
  }
  if (version >= 9) {
    const samples = db.prepare<[], { match_id: number; active_ids: string }>('SELECT match_id, active_ids FROM opening_cohorts');
    for (const row of samples.iterate()) checkSample(JSON.parse(row.active_ids), row.match_id);
  }
  // A 0010 atribui a data da partida às amostras de resultados finalizados da 0009.
  const sampleDate = version === 9 ? '(SELECT date FROM matches WHERE id=opening_cohorts.match_id)' : 'source_date';
  const datedSample = version >= 9 ? db.prepare<[number, number, string], string>(
    `SELECT active_ids FROM opening_cohorts WHERE match_id=? AND player_id=? AND ${sampleDate}=?`).pluck() : undefined;
  const links = db.prepare<[number], { player_id: number }>('SELECT player_id FROM match_players WHERE match_id = ?');
  const matches = db.prepare<[], {
    id: number; date: string; season: number; status: string; selected: string; planned: string; result: string | null;
    revision: number; liveRevision: number; openingRoster: string | null; cancellation: string; requestKey: string | null;
    liveCounts: string; historicalLineups: string | null;
    published: string | null; lastPublished: string | null; strength: string | null; model: string | null;
  }>(`SELECT id, date, season, status, selected, planned, result, published, model, effective_strength AS strength, cancellation,
      ${version >= 2 ? 'request_key' : 'NULL'} AS requestKey,
      ${version >= 5 ? 'live_counts' : "'[]'"} AS liveCounts,
      ${version >= 6 ? 'revision' : '0'} AS revision,
      ${version >= 9 ? 'live_revision' : '0'} AS liveRevision,
      ${version >= 12 ? 'opening_roster' : 'NULL'} AS openingRoster,
      ${version >= 10 ? 'historical_lineups' : 'NULL'} AS historicalLineups,
      ${version >= 3 ? 'last_published' : 'published'} AS lastPublished FROM matches ORDER BY date, id`);
  const ratings = db.prepare<[number], { player_id: number; snapshot: string }>(
    'SELECT player_id, snapshot FROM rating_history WHERE match_id = ?');
  const lastRating = new Map<number, RatingState>();
  const timeline = new RatingTimeline();
  for (const match of matches.iterate()) {
    if (!matchSchema.shape.cancellation.safeParse(match.cancellation).success) {
      throw new Error('Motivo de cancelamento inválido na partida #' + match.id + '.');
    }
    if (match.requestKey !== null && !matchSchema.shape.requestKey.safeParse(match.requestKey).success) {
      throw new Error('Chave de criação inválida na partida #' + match.id + '.');
    }
    if (!matchDate.safeParse(match.date).success || Number(match.date.slice(0, 4)) !== match.season) {
      throw new Error('Data ou temporada inválida na partida #' + match.id + '.');
    }
    if (!matchSchema.shape.status.safeParse(match.status).success) {
      throw new Error('Situação inválida na partida #' + match.id + '.');
    }
    if (!matchRevision.safeParse(match.revision).success || !matchRevision.safeParse(match.liveRevision).success) {
      throw new Error('Revisão inválida na partida #' + match.id + '.');
    }
    const openingRoster = match.openingRoster === null ? null : JSON.parse(match.openingRoster);
    if (openingRoster !== null) checkSample(openingRoster, match.id);
    const selected: number[] = JSON.parse(match.selected);
    const linked = new Set(links.all(match.id).map(row => row.player_id));
    if (selected.length !== linked.size || selected.some(id => !registered.has(id) || !linked.has(id))) {
      throw new Error('Seleção divergente dos jogadores vinculados à partida #' + match.id + '.');
    }
    const confirmed = match.status === 'confirmed';
    let latest;
    try {
      if (confirmed || match.published !== null || match.lastPublished !== null) {
        latest = validatePublication(match.published && JSON.parse(match.published), registered);
        // A 0013 preenche a coluna criada vazia pela 0003. Até lá, confira a
        // divulgação herdada contra a data e a escalação confirmada abaixo.
        const inherited = version < 13 && match.lastPublished === null;
        if (!inherited && match.lastPublished !== match.published) {
          latest = validatePublication(match.lastPublished && JSON.parse(match.lastPublished), registered);
        }
      }
    } catch (cause) {
      throw new Error('Publicação inválida na partida #' + match.id + '.', { cause });
    }
    let planned;
    try {
      planned = validateStoredPlan(JSON.parse(match.planned), selected, confirmed, latest?.version);
    } catch (cause) {
      throw new Error('Escalação inválida na partida #' + match.id + '.', { cause });
    }
    if (confirmed && (latest?.date !== match.date || !isDeepStrictEqual(latest.composition, planned))) {
      throw new Error('Última publicação divergente da escalação confirmada na partida #' + match.id + '.');
    }
    try {
      validateStoredLiveCounts(JSON.parse(match.liveCounts), planned, match.status);
    } catch (cause) {
      throw new Error('Placar ao vivo inválido na partida #' + match.id + '.', { cause });
    }
    if (match.historicalLineups !== null && !storedLineups.safeParse(JSON.parse(match.historicalLineups)).success) {
      throw new Error('Histórico de escalações inválido na partida #' + match.id + '.');
    }
    const evaluations = ratings.all(match.id);
    if (match.status !== 'finalized') {
      if (evaluations.length) throw new Error('Avaliações em partida não finalizada #' + match.id + '.');
      // O editor precisa da estrutura, mas permite placar e autoria ainda incompletos.
      try {
        if (match.result !== null) validateDraftPlayers(storedResultSchema.parse(JSON.parse(match.result)), selected);
      } catch (cause) {
        throw new Error('Resultado em preparação inválido na partida #' + match.id + '.', { cause });
      }
      continue;
    }
    const parameters = match.model && JSON.parse(match.model);
    const effectiveModel = storedModel.safeParse(parameters);
    // A explicação mudou durante a versão 1.2.1. Os parâmetros do cálculo devem coincidir.
    if (!effectiveModel.success || (effectiveModel.data.version === model.version &&
        Object.entries(model).some(([key, value]) => key !== 'explanation' && !isDeepStrictEqual(parameters[key], value)))) {
      throw new Error('Modelo efetivo inválido na partida #' + match.id + '.');
    }
    const effectiveStrength = storedStrength.safeParse(match.strength && JSON.parse(match.strength));
    if (!effectiveStrength.success) {
      throw new Error('Força efetiva inválida na partida #' + match.id + '.');
    }
    let result;
    try {
      result = validateStoredResult(match.result && JSON.parse(match.result), selected);
    } catch (cause) {
      throw new Error('Resultado inválido na partida #' + match.id + '.', { cause });
    }
    const remaining = new Map(result.participants.map(p => [p.player, p.role]));
    const recorded = new Map<number, RatingSnapshot>();
    for (const row of evaluations) {
      const previous = lastRating.get(row.player_id);
      const appearances = (previous?.appearances ?? 0) + 1;
      const snapshot = JSON.parse(row.snapshot);
      const role = remaining.get(row.player_id);
      // A amostra individual da data prevalece sobre a lista geral, como na gestão.
      const individual = !previous || snapshot.openingActiveIds !== undefined
        ? datedSample?.get(match.id, row.player_id, match.date) : undefined;
      const sample = individual === undefined ? openingRoster : JSON.parse(individual);
      if (snapshot.openingActiveIds !== undefined) {
        checkSample(snapshot.openingActiveIds, match.id);
        if (sample !== null && !isDeepStrictEqual(new Set(sample), new Set(snapshot.openingActiveIds))) {
          throw new Error('Amostra de estreia divergente na partida #' + match.id + ' para o jogador #' + row.player_id + '.');
        }
      }
      const parsed = storedRating.safeParse(snapshot);
      if (!parsed.success || parsed.data.player !== row.player_id || !remaining.delete(row.player_id) ||
          parsed.data.appearances !== appearances || (previous && previous.rating !== parsed.data.before)) {
        throw new Error('Inconsistência nas avaliações da partida #' + match.id + '.');
      }
      if (!previous && role) {
        // Cópias antigas podem ter a amostra apenas na avaliação. Nunca use os ativos de hoje.
        const cohort = sample ?? snapshot.openingActiveIds;
        if (effectiveModel.data.version === model.version && (cohort || timeline.count < model.calibrationGames)) {
          const expected = timeline.openingRatings(lastRating, cohort ?? [])[role];
          if (Math.abs(parsed.data.before - expected) > 1e-12) {
            throw new Error('Nota de estreia divergente na partida #' + match.id + ' para o jogador #' + row.player_id + '.');
          }
        }
        lastRating.set(row.player_id, { rating: parsed.data.before, appearances: 0, keeperRating: null });
      }
      recorded.set(row.player_id, snapshot);
    }
    if (remaining.size) throw new Error('Faltam avaliações na partida #' + match.id + '.');
    // O modelo atual não pode reproduzir parâmetros de versões anteriores.
    if (effectiveModel.data.version === model.version) {
      const { teams, snapshots } = timeline.calculate(result, lastRating);
      if (!isDeepStrictEqual(teams, effectiveStrength.data)) {
        throw new Error('Força efetiva divergente da escalação na partida #' + match.id + '.');
      }
      for (const expected of snapshots) {
        const actual = recorded.get(expected.player)!;
        if (!sameEvaluation(actual, expected)) {
          throw new Error('Avaliações divergentes do resultado da partida #' + match.id + ' para o jogador #' + expected.player + '.');
        }
      }
    }
    timeline.record(result, recorded.values());
    for (const snapshot of recorded.values()) {
      lastRating.set(snapshot.player, { rating: snapshot.after, appearances: snapshot.appearances,
        keeperRating: snapshot.keeperAfter, keeperByMode: snapshot.keeperByMode });
    }
  }
  // Use a mesma precisão do motor ao comparar o encerramento com o cadastro.
  for (const { id, rating, appearances } of roster) {
    const last = lastRating.get(id);
    if (appearances !== (last?.appearances ?? 0)) {
      throw new Error('Participações divergentes do histórico do jogador #' + id + '.');
    }
    if (last && last.rating !== rating) {
      throw new Error('As avaliações não correspondem ao rating atual do jogador #' + id + '.');
    }
  }
}

export function hasAdministrator(db: Database.Database) {
  return !!db.prepare(`SELECT 1 FROM administrators a JOIN user u ON u.id = a.user_id
    JOIN account c ON c.userId = u.id WHERE c.providerId = 'credential'
    AND length(trim(u.email)) > 0 AND length(c.password) > 0 LIMIT 1`).get();
}

export function verifyConnection(db: Database.Database, options: { restore?: boolean; expectedInventory?: string } = {}) {
  return db.transaction(() => {
    if (db.pragma('integrity_check', { simple: true }) !== 'ok' || db.prepare('PRAGMA foreign_key_check').all().length) {
      throw new Error('O banco não passou na verificação de integridade.');
    }
    verifyHistory(db, verifySchema(db));
    if (options.restore && !hasAdministrator(db)) {
      throw new Error('A restauração exige uma conta administrativa com e-mail e senha cadastrados.');
    }
    const inventory = db.prepare(`SELECT 'a' || (SELECT count(*) FROM administrators)
      || '-j' || (SELECT count(*) FROM players) || '-p' || (SELECT count(*) FROM matches)`).pluck().get() as string;
    if (options.expectedInventory !== undefined && options.expectedInventory !== inventory) {
      throw new Error('O inventário da cópia não corresponde ao esperado. Encontrado ' + inventory + '.');
    }
    return inventory;
  })();
}

export function verifyDatabase(filename: string, options: { restore?: boolean; expectedInventory?: string } = {}) {
  if (!statSync(filename).size) throw new Error('O arquivo de backup está vazio.');
  const db = new Database(filename, { readonly: true, fileMustExist: true });
  try {
    return verifyConnection(db, options);
  } finally { db.close(); }
}

export async function backupConnection(db: Database.Database, destination: string) {
  const target = resolve(destination);
  if (existsSync(target)) throw new Error('O destino do backup deve ser um novo arquivo.');
  mkdirSync(dirname(target), { recursive: true, mode: 0o700 });
  const temporary = target + '.' + randomUUID() + '.tmp';
  try {
    await db.backup(temporary);
    chmodSync(temporary, 0o600);
    // A cópia usa journal DELETE para ser transportável como um único arquivo.
    const copy = new Database(temporary, { fileMustExist: true });
    try {
      if (copy.pragma('journal_mode = DELETE', { simple: true }) !== 'delete') {
        throw new Error('Não foi possível preparar a cópia para transporte.');
      }
    } finally { copy.close(); }
    const inventory = verifyDatabase(temporary);
    linkSync(temporary, target);
    return inventory;
  } finally {
    for (const suffix of ['', '-wal', '-shm', '-journal']) rmSync(temporary + suffix, { force: true });
  }
}

export async function backupDatabase(source: string, destination: string) {
  if (resolve(source) === resolve(destination)) throw new Error('O destino do backup deve ser um novo arquivo.');
  const db = new Database(source, { readonly: true, fileMustExist: true });
  try {
    return await backupConnection(db, destination);
  } finally {
    db.close();
  }
}
