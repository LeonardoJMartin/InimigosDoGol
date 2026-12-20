import { chmodSync, existsSync, linkSync, mkdirSync, rmSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import Database from 'better-sqlite3';

export function verifyDatabase(filename: string) {
  const db = new Database(filename, { readonly: true, fileMustExist: true });
  try {
    if (db.pragma('integrity_check', { simple: true }) !== 'ok' || db.prepare('PRAGMA foreign_key_check').all().length) {
      throw new Error('O banco não passou na verificação de integridade.');
    }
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
    verifyDatabase(temporary);
    linkSync(temporary, target);
  } finally {
    for (const suffix of ['', '-wal', '-shm', '-journal']) rmSync(temporary + suffix, { force: true });
  }
}

export async function backupDatabase(source: string, destination: string) {
  if (resolve(source) === resolve(destination)) throw new Error('O destino do backup deve ser um novo arquivo.');
  const db = new Database(source, { readonly: true, fileMustExist: true });
  try {
    await backupConnection(db, destination);
  } finally {
    db.close();
  }
}
