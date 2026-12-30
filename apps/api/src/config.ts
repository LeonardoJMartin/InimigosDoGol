import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes } from 'node:crypto';
import type { AuthConfig } from './auth.js';

const apiDirectory = fileURLToPath(new URL('../', import.meta.url));

export function loadConfig() {
  const envFile = resolve(apiDirectory, '.env');
  if (existsSync(envFile)) process.loadEnvFile(envFile);

  const port = Number(process.env.PORT ?? 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('PORT deve ser uma porta válida entre 1 e 65535.');
  }
  const origin = process.env.ADMIN_ORIGIN ?? 'http://127.0.0.1:5174';
  const local = new URL(origin).hostname === '127.0.0.1' && new URL(origin).protocol === 'http:';
  const secret = process.env.BETTER_AUTH_SECRET ?? (local ? randomBytes(32).toString('hex') : '');
  if (secret.length < 32 || (!local && !origin.startsWith('https://'))) {
    throw new Error('Configure ADMIN_ORIGIN HTTPS e BETTER_AUTH_SECRET com pelo menos 32 caracteres.');
  }
  const publicOrigin = process.env.PUBLIC_ORIGIN ?? (local ? 'http://127.0.0.1:5173' : 'https://inimigosdogol.com.br');
  if ((!local && !publicOrigin.startsWith('https://')) || new URL(publicOrigin).origin !== publicOrigin ||
      new URL(origin).origin !== origin || new URL(publicOrigin).host === new URL(origin).host) {
    throw new Error('Configure origens distintas para o site público e a gestão.');
  }
  const testing = local && process.env.NODE_ENV === 'test';
  const auth: AuthConfig = { origin, secret, trustedOrigins: local ? ['http://127.0.0.1:5174', 'http://127.0.0.1:4174', 'http://127.0.0.1:4184'] : [],
    publicOrigins: local ? [publicOrigin, 'http://127.0.0.1:4173', 'http://127.0.0.1:4183'] : [publicOrigin] };
  if (testing) {
    for (const [port, origins] of [[process.env.TEST_ADMIN_DEV_PORT, auth.trustedOrigins],
      [process.env.TEST_PUBLIC_DEV_PORT, auth.publicOrigins!]] as const) {
      if (port && /^\d{1,5}$/.test(port) && Number(port) > 0 && Number(port) <= 65535) {
        origins.push('http://127.0.0.1:' + Number(port));
      }
    }
  }

  return {
    host: process.env.HOST ?? '127.0.0.1',
    port,
    databasePath: resolve(apiDirectory, process.env.DATABASE_PATH ?? '../../data/inimigos-do-gol.sqlite'),
    operational: !local || process.env.NODE_ENV === 'production',
    auth,
    approvedCalibrationVersion: process.env.CALIBRATION_APPROVED_MODEL_VERSION,
    calibrationTestDate: testing ? process.env.CALIBRATION_TEST_DATE : undefined,
  };
}
