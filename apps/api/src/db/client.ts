import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import Database from 'better-sqlite3';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import * as schema from './schema.js';
import { verifyConnection } from './backup.js';

export function openDatabase(filename: string, operational = process.env.NODE_ENV === 'production') {
  if (!operational && filename !== ':memory:') mkdirSync(dirname(filename), { recursive: true });
  const sqlite = new Database(filename, { fileMustExist: operational });

  try {
    sqlite.pragma('busy_timeout = 5000');
    sqlite.pragma('foreign_keys = ON');
    if (operational) verifyConnection(sqlite, { restore: true });
    sqlite.pragma('journal_mode = WAL');
    return { sqlite, db: drizzle(sqlite, { schema }), operational };
  } catch (error) {
    sqlite.close();
    throw error;
  }
}
