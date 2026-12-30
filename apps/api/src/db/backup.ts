import { chmodSync, existsSync, linkSync, mkdirSync, rmSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import Database from 'better-sqlite3';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { migrationsFolder } from './migrations.js';
import { storedRating, storedStrength, validatePublication, validateStoredPlan, validateStoredResult } from '../domain/validation.js';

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
    id: number; status: string; selected: string; planned: string; result: string | null;
    published: string | null; lastPublished: string | null; strength: string | null;
  }>(`SELECT id, status, selected, planned, result, published, effective_strength AS strength,
      ${version >= 3 ? 'last_published' : 'published'} AS lastPublished FROM matches ORDER BY date, id`);
  const ratings = db.prepare<[number], { player_id: number; snapshot: string }>(
    'SELECT player_id, snapshot FROM rating_history WHERE match_id = ?');
  const lastRating = new Map<number, number>();
  for (const match of matches.iterate()) {
    const selected = JSON.parse(match.selected);
    const confirmed = match.status === 'confirmed';
    let publicationVersion;
    try {
      if (confirmed || match.published !== null || match.lastPublished !== null) {
        publicationVersion = validatePublication(match.published && JSON.parse(match.published));
        if (match.lastPublished !== match.published) {
          publicationVersion = validatePublication(match.lastPublished && JSON.parse(match.lastPublished));
        }
      }
    } catch (cause) {
      throw new Error('Publicação inválida na partida #' + match.id + '.', { cause });
    }
    try {
      validateStoredPlan(JSON.parse(match.planned), selected, confirmed, publicationVersion);
    } catch (cause) {
      throw new Error('Escalação inválida na partida #' + match.id + '.', { cause });
    }
    if (match.status !== 'finalized') continue;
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
    for (const row of ratings.all(match.id)) {
      const parsed = storedRating.safeParse(JSON.parse(row.snapshot));
      if (!parsed.success || parsed.data.player !== row.player_id || !remaining.delete(row.player_id) ||
          (lastRating.has(row.player_id) && lastRating.get(row.player_id) !== parsed.data.before)) {
        throw new Error('Inconsistência nas avaliações da partida #' + match.id + '.');
      }
      lastRating.set(row.player_id, parsed.data.after);
    }
    if (remaining.size) throw new Error('Faltam avaliações na partida #' + match.id + '.');
  }
  // Use a mesma precisão do motor ao comparar o encerramento com o cadastro.
  for (const { id, rating } of db.prepare<[], { id: number; rating: number }>('SELECT id, rating FROM players').iterate()) {
    if (lastRating.has(id) && lastRating.get(id) !== rating) {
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
