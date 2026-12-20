import { sql } from 'drizzle-orm';
import { check, integer, sqliteTable } from 'drizzle-orm/sqlite-core';

export const settings = sqliteTable('settings', {
  id: integer('id').primaryKey(),
  trophiesPublic: integer('trophies_public', { mode: 'boolean' }).notNull().default(false),
}, (table) => [
  check('settings_singleton', sql`${table.id} = 1`),
  check('settings_trophies_public_boolean', sql`${table.trophiesPublic} IN (0, 1)`),
]);
