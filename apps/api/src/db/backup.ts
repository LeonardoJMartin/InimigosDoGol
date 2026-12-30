import { chmodSync, existsSync, linkSync, mkdirSync, rmSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import Database from 'better-sqlite3';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { migrationsFolder } from './migrations.js';
import { matchDate, storedLineups, storedModel, storedRating, storedResultSchema, storedStrength,
  validatePublication, validateStoredLiveCounts, validateStoredPlan, validateStoredResult } from '../domain/validation.js';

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

function verifyHistory(db: Database.Database, version: number) {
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
  const matches = db.prepare<[], {
    id: number; date: string; season: number; status: string; selected: string; planned: string; result: string | null;
    liveCounts: string; historicalLineups: string | null;
    published: string | null; lastPublished: string | null; strength: string | null; model: string | null;
  }>(`SELECT id, date, season, status, selected, planned, result, published, model, effective_strength AS strength,
      ${version >= 5 ? 'live_counts' : "'[]'"} AS liveCounts,
      ${version >= 10 ? 'historical_lineups' : 'NULL'} AS historicalLineups,
      ${version >= 3 ? 'last_published' : 'published'} AS lastPublished FROM matches ORDER BY date, id`);
  const ratings = db.prepare<[number], { player_id: number; snapshot: string }>(
    'SELECT player_id, snapshot FROM rating_history WHERE match_id = ?');
  const lastRating = new Map<number, { rating: number; appearances: number }>();
  for (const match of matches.iterate()) {
    if (!matchDate.safeParse(match.date).success || Number(match.date.slice(0, 4)) !== match.season) {
      throw new Error('Data ou temporada inválida na partida #' + match.id + '.');
    }
    const selected = JSON.parse(match.selected);
    const confirmed = match.status === 'confirmed';
    let latest;
    try {
      if (confirmed || match.published !== null || match.lastPublished !== null) {
        latest = validatePublication(match.published && JSON.parse(match.published));
        if (match.lastPublished !== match.published) {
          latest = validatePublication(match.lastPublished && JSON.parse(match.lastPublished));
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
      if (match.result !== null && !storedResultSchema.safeParse(JSON.parse(match.result)).success) {
        throw new Error('Resultado em preparação inválido na partida #' + match.id + '.');
      }
      continue;
    }
    if (!storedModel.safeParse(match.model && JSON.parse(match.model)).success) {
      throw new Error('Modelo efetivo inválido na partida #' + match.id + '.');
    }
    if (!storedStrength.safeParse(match.strength && JSON.parse(match.strength)).success) {
      throw new Error('Força efetiva inválida na partida #' + match.id + '.');
    }
    let result;
    try {
      result = validateStoredResult(match.result && JSON.parse(match.result), selected);
    } catch (cause) {
      throw new Error('Resultado inválido na partida #' + match.id + '.', { cause });
    }
    const remaining = new Set(result.participants.map(p => p.player));
    for (const row of evaluations) {
      const previous = lastRating.get(row.player_id);
      const appearances = (previous?.appearances ?? 0) + 1;
      const parsed = storedRating.safeParse(JSON.parse(row.snapshot));
      if (!parsed.success || parsed.data.player !== row.player_id || !remaining.delete(row.player_id) ||
          parsed.data.appearances !== appearances || (previous && previous.rating !== parsed.data.before)) {
        throw new Error('Inconsistência nas avaliações da partida #' + match.id + '.');
      }
      lastRating.set(row.player_id, { rating: parsed.data.after, appearances });
    }
    if (remaining.size) throw new Error('Faltam avaliações na partida #' + match.id + '.');
  }
  // Use a mesma precisão do motor ao comparar o encerramento com o cadastro.
  const roster = db.prepare<[], { id: number; rating: number; appearances: number }>('SELECT id, rating, appearances FROM players');
  for (const { id, rating, appearances } of roster.iterate()) {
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
