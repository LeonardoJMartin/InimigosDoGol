import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import type { openDatabase } from './client.js';

export const migrationsFolder = fileURLToPath(new URL('../../drizzle', import.meta.url));

export function applyMigrations(database: ReturnType<typeof openDatabase>) {
  migrate(database.db, { migrationsFolder });
}
