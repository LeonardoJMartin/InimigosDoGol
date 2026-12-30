import { createInterface } from 'node:readline/promises';
import { loadConfig } from './config.js';
import { openDatabase } from './db/client.js';
import { applyMigrations } from './db/migrations.js';
import { provisionAdmin } from './auth.js';

const config = loadConfig();
const email = process.env.ADMIN_EMAIL;
const password = process.env.ADMIN_PASSWORD;
if (!email || !password) throw new Error('Configure ADMIN_EMAIL e ADMIN_PASSWORD no ambiente.');
let name = process.env.ADMIN_NAME;
if (!name?.trim() && process.stdin.isTTY) {
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  try {
    name = await terminal.question('Nome da pessoa administradora: ');
  } finally {
    terminal.close();
  }
}
if (!name?.trim()) throw new Error('Informe o nome da pessoa administradora ou configure ADMIN_NAME no ambiente.');
// O provisionamento explícito pode criar a primeira base em produção.
const database = openDatabase(config.databasePath, false);
try {
  applyMigrations(database);
  await provisionAdmin(database, config.auth, email, password, name);
  console.log('Administrador configurado.');
} finally {
  database.sqlite.close();
}
