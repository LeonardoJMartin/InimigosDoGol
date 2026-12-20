import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { expect, it } from 'vitest';
import { openDatabase } from '../src/db/client.js';
import { applyMigrations } from '../src/db/migrations.js';
import { backupDatabase, verifyDatabase } from '../src/db/backup.js';
import { Management } from '../src/domain/service.js';
import { provisionAdmin } from '../src/auth.js';
import { buildApp } from '../src/app.js';

it('restaura em ambiente isolado uma cópia consistente do banco em uso, incluindo fotos e autenticação', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'idg-backup-'));
  const source = join(directory, 'live.sqlite');
  const copy = join(directory, 'backup.sqlite');
  const restore = join(directory, 'restore.sqlite');
  const live = openDatabase(source);
  const config = { origin: 'http://127.0.0.1:5174', secret: 'test-restore-secret-32-characters', trustedOrigins: [] };
  try {
    applyMigrations(live);
    await provisionAdmin(live, config, 'backup@example.test', 'backup-password-2027');
    const management = new Management(live.db);
    const player = management.savePlayer({ name: 'Antes do backup', nickname: '', photo: 'data:image/png;base64,AA==', positions: [], active: true, hired: false });
    await backupDatabase(source, copy);
    await expect(backupDatabase(source, copy)).rejects.toThrow(/novo arquivo/);
    management.savePlayer({ ...player, name: 'Depois do backup' }, player.id);
    await backupDatabase(copy, restore);
    verifyDatabase(restore);
    const restored = openDatabase(restore);
    applyMigrations(restored);
    const app = buildApp(restored, false, config);
    try {
      expect(new Management(restored.db).players()).toEqual([player]);
      const login = await app.inject({ method: 'POST', url: '/api/auth/sign-in/email', headers: { host: '127.0.0.1:5174', origin: config.origin },
        payload: { email: 'backup@example.test', password: 'backup-password-2027' } });
      expect(login.statusCode).toBe(200);
      expect((await app.inject({ url: '/api/health' })).statusCode).toBe(200);
    } finally { await app.close(); }
    expect(management.players()[0]?.name).toBe('Depois do backup');
  } finally {
    live.sqlite.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
