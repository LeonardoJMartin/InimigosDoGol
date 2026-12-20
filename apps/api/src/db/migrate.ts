import { loadConfig } from '../config.js';
import { openDatabase } from './client.js';
import { applyMigrations } from './migrations.js';

const database = openDatabase(loadConfig().databasePath);
try {
  applyMigrations(database);
  console.log('Migrações aplicadas.');
} finally {
  database.sqlite.close();
}
