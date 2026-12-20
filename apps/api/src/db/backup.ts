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

export async function backupDatabase(source: string, destination: string) {
  const target = resolve(destination);
  if (resolve(source) === target || existsSync(target)) throw new Error('O destino do backup deve ser um novo arquivo.');
  mkdirSync(dirname(target), { recursive: true, mode: 0o700 });
  const temporary = target + '.' + randomUUID() + '.tmp';
  const db = new Database(source, { readonly: true, fileMustExist: true });
  try {
    await db.backup(temporary);
    chmodSync(temporary, 0o600);
    verifyDatabase(temporary);
    linkSync(temporary, target);
  } finally {
    db.close();
    rmSync(temporary, { force: true });
  }
}
