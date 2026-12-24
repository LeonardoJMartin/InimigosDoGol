import { randomUUID } from 'node:crypto';
import { existsSync, rmSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { defineConfig, devices } from '@playwright/test';
import { localOrigin, ports } from './e2e/origins';

const apiTarget = localOrigin(ports.api);
const proxyEnv = { API_PROXY_TARGET: apiTarget };
const directory = join(tmpdir(), 'idg-e2e-' + randomUUID());
const databasePath = join(directory, 'test.sqlite');
// No encerramento do runner os servidores já liberaram o SQLite.
process.once('exit', () => {
  if (!existsSync(directory)) return;
  try {
    for (const suffix of ['', '-shm', '-wal', '-journal']) rmSync(databasePath + suffix, { force: true });
    rmdirSync(directory);
  } catch (error) { console.warn('Falha ao limpar o banco temporário de teste.', error); }
});

export default defineConfig({
  testDir: './e2e',
  forbidOnly: !!process.env.CI,
  reporter: 'list',
  use: { trace: 'retain-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
  webServer: [
    { command: 'pnpm --filter @idg/api admin:provision && pnpm --filter @idg/api start', url: `${apiTarget}/api/health`, env: {
      HOST: '127.0.0.1', PORT: String(ports.api), DATABASE_PATH: databasePath,
      ADMIN_ORIGIN: localOrigin(ports.admin), PUBLIC_ORIGIN: localOrigin(ports.public),
      TEST_ADMIN_DEV_PORT: String(ports.adminDev), TEST_PUBLIC_DEV_PORT: String(ports.publicDev),
      ADMIN_NAME: 'Mariana Silva', ADMIN_EMAIL: 'qa@example.test', ADMIN_PASSWORD: 'local-e2e-password-2027',
      BETTER_AUTH_SECRET: 'local-e2e-signing-secret-only-for-tests', CALIBRATION_APPROVED_MODEL_VERSION: '1.2.1',
      NODE_ENV: 'test', CALIBRATION_TEST_DATE: '2030-01-01',
    } },
    { command: 'pnpm --filter @idg/web preview:public --port ' + ports.public, url: localOrigin(ports.public), env: proxyEnv },
    { command: 'pnpm --filter @idg/web preview:admin --port ' + ports.admin, url: localOrigin(ports.admin), env: proxyEnv },
    { command: 'pnpm --filter @idg/web dev:public --port ' + ports.publicDev, url: localOrigin(ports.publicDev), env: proxyEnv },
    { command: 'pnpm --filter @idg/web dev:admin --port ' + ports.adminDev, url: localOrigin(ports.adminDev), env: proxyEnv },
  ],
});
