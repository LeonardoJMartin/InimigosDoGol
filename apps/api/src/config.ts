import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const apiDirectory = fileURLToPath(new URL('../', import.meta.url));

export function loadConfig() {
  const envFile = resolve(apiDirectory, '.env');
  if (existsSync(envFile)) process.loadEnvFile(envFile);

  const port = Number(process.env.PORT ?? 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT deve ser uma porta válida entre 1 e 65535.');
  }

  return {
    host: process.env.HOST ?? '127.0.0.1',
    port,
    databasePath: resolve(apiDirectory, process.env.DATABASE_PATH ?? '../../data/inimigos-do-gol.sqlite'),
  };
}
