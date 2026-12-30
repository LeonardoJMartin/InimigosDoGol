import { chmodSync, existsSync, linkSync, mkdirSync, rmSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import Database from 'better-sqlite3';
import { readMigrationFiles } from 'drizzle-orm/migrator';
import { migrationsFolder } from './migrations.js';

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
  // Compare os IDs nas duas direções. A contagem sozinha não detecta uma substituição.
  if (db.prepare(`SELECT 1 FROM matches m WHERE m.status = 'finalized' AND (
    json_type(m.result, '$.participants') IS NOT 'array' OR json_array_length(m.result, '$.participants') = 0
    OR json_type(m.result, '$.composition') IS NOT 'object' OR json_type(m.result, '$.score') IS NOT 'object'
    OR json_type(m.result, '$.composition.A.players') IS NOT 'array' OR json_type(m.result, '$.composition.B.players') IS NOT 'array'
    OR json_type(m.result, '$.score.A') IS NOT 'integer' OR json_type(m.result, '$.score.B') IS NOT 'integer'
    OR json_type(m.result, '$.goals') IS NOT 'array'
    OR (SELECT count(*) FROM rating_history h WHERE h.match_id = m.id) <> json_array_length(m.result, '$.participants')
    OR (SELECT count(DISTINCT json_extract(p.value, '$.player')) FROM json_each(m.result, '$.participants') p
      JOIN rating_history h ON h.match_id = m.id AND h.player_id = json_extract(p.value, '$.player')
      WHERE json_type(p.value, '$.player') = 'integer' AND json_extract(h.snapshot, '$.player') = h.player_id
        AND json_type(h.snapshot, '$.before') IN ('real','integer') AND json_type(h.snapshot, '$.after') IN ('real','integer')
    ) <> json_array_length(m.result, '$.participants')
  ) LIMIT 1`).get()) throw new Error('Resultado e avaliações dos participantes não correspondem.');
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
