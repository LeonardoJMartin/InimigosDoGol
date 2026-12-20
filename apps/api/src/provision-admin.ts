import { loadConfig } from './config.js';
import { openDatabase } from './db/client.js';
import { applyMigrations } from './db/migrations.js';
import { provisionAdmin } from './auth.js';

const config = loadConfig();
const email = process.env.ADMIN_EMAIL;
const password = process.env.ADMIN_PASSWORD;
if (!email || !password) throw new Error('Configure ADMIN_EMAIL e ADMIN_PASSWORD no ambiente.');
const database = openDatabase(config.databasePath);
try {
  applyMigrations(database);
  await provisionAdmin(database, config.auth, email, password);
  console.log('Administrador configurado.');
} finally {
  database.sqlite.close();
}
