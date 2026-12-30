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
    const columns = `SELECT t.name, c.name AS column_name, c.type, c.pk FROM sqlite_schema t,
      pragma_table_info(t.name) c WHERE t.type = 'table' AND t.name NOT LIKE 'sqlite_%'
      AND t.name <> '__drizzle_migrations' ORDER BY t.name, c.cid`;
    if (JSON.stringify(db.prepare(columns).all()) !== JSON.stringify(reference.prepare(columns).all()) ||
        !db.prepare('SELECT 1 FROM settings WHERE id=1').get()) {
      throw new Error('Estrutura ou configuração do banco IDG inválida.');
    }
  } finally { reference.close(); }
}

export function verifyDatabase(filename: string, options: { restore?: boolean; expectedInventory?: string } = {}) {
  if (!statSync(filename).size) throw new Error('O arquivo de backup está vazio.');
  const db = new Database(filename, { readonly: true, fileMustExist: true });
  try {
    if (db.pragma('integrity_check', { simple: true }) !== 'ok' || db.prepare('PRAGMA foreign_key_check').all().length) {
      throw new Error('O banco não passou na verificação de integridade.');
    }
    verifySchema(db);
    if (options.restore && !db.prepare(`SELECT 1 FROM administrators a JOIN user u ON u.id = a.user_id
      JOIN account c ON c.userId = u.id WHERE c.providerId = 'credential'
      AND length(trim(u.email)) > 0 AND length(c.password) > 0 LIMIT 1`).get()) {
      throw new Error('A restauração exige uma conta administrativa com e-mail e senha cadastrados.');
    }
    const inventory = db.prepare(`SELECT 'a' || (SELECT count(*) FROM administrators)
      || '-j' || (SELECT count(*) FROM players) || '-p' || (SELECT count(*) FROM matches)`).pluck().get() as string;
    if (options.expectedInventory !== undefined && options.expectedInventory !== inventory) {
      throw new Error('O inventário da cópia não corresponde ao esperado. Encontrado ' + inventory + '.');
    }
    return inventory;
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
