import { defineConfig, devices } from '@playwright/test';

const apiTarget = 'http://127.0.0.1:3100';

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
    { command: 'pnpm --filter @idg/api start', url: `${apiTarget}/api/health`, env: { HOST: '127.0.0.1', PORT: '3100', DATABASE_PATH: '../../data/e2e.sqlite' } },
    { command: 'pnpm --filter @idg/web preview:public', url: 'http://127.0.0.1:4173', env: { API_PROXY_TARGET: apiTarget } },
    { command: 'pnpm --filter @idg/web preview:admin', url: 'http://127.0.0.1:4174', env: { API_PROXY_TARGET: apiTarget } },
    { command: 'pnpm --filter @idg/web dev:public --port 4183', url: 'http://127.0.0.1:4183', env: { API_PROXY_TARGET: apiTarget } },
    { command: 'pnpm --filter @idg/web dev:admin --port 4184', url: 'http://127.0.0.1:4184', env: { API_PROXY_TARGET: apiTarget } },
  ],
});
