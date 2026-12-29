import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { expect, it } from 'vitest';
import { openDatabase } from '../src/db/client.js';
import { applyMigrations } from '../src/db/migrations.js';
import { backupDatabase, verifyDatabase } from '../src/db/backup.js';
import { Management } from '../src/domain/service.js';
import { provisionAdmin } from '../src/auth.js';
import { buildApp } from '../src/app.js';
import { manualBackupStatus } from '../src/backup-routes.js';
import { settings } from '../src/db/schema.js';

it('restaura em ambiente isolado uma cópia consistente do banco em uso, incluindo fotos e autenticação', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'idg-backup-'));
  const source = join(directory, 'live.sqlite');
  const copy = join(directory, 'backup.sqlite');
  const restore = join(directory, 'restore.sqlite');
  const live = openDatabase(source);
  const config = { origin: 'http://127.0.0.1:5174', secret: 'test-restore-secret-32-characters', trustedOrigins: [] };
  try {
    applyMigrations(live);
    await provisionAdmin(live, config, 'backup@example.test', 'backup-password-2027', 'Administrador');
    const management = new Management(live.db);
    const player = management.savePlayer({ name: 'Antes do backup', nickname: '', photo: 'data:image/png;base64,AA==', positions: [], active: true, hired: false });
    await backupDatabase(source, copy);
    expect(readdirSync(directory).filter((name) => name.startsWith('backup.sqlite'))).toEqual(['backup.sqlite']);
    await expect(backupDatabase(source, copy)).rejects.toThrow(/novo arquivo/);
    management.updatePlayer({ ...player, name: 'Depois do backup' }, player.id, player.revision);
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

it('considera atrasada uma confirmação externa somente após 30 dias, incluindo a ausência de confirmação', () => {
  const confirmed = '2027-01-01T12:00:00.000Z';
  expect(manualBackupStatus(null, new Date(confirmed)).overdue).toBe(true);
  expect(manualBackupStatus(confirmed, new Date('2027-01-31T12:00:00.000Z')).overdue).toBe(false);
  expect(manualBackupStatus(confirmed, new Date('2027-01-31T12:00:00.001Z')).overdue).toBe(true);
});

it('permite baixar e confirmar separadamente o backup externo autenticado, restaurando a cópia baixada', async () => {
  const directory = mkdtempSync(join(tmpdir(), 'idg-manual-restore-'));
  const filename = join(directory, 'download.sqlite');
  const database = openDatabase(':memory:');
  applyMigrations(database);
  const origin = 'https://gestao.inimigosdogol.com.br';
  const config = { origin, publicOrigins: ['https://inimigosdogol.com.br'], secret: 'manual-backup-test-secret-long-enough', trustedOrigins: [] };
  await provisionAdmin(database, config, 'backup@example.test', 'manual-backup-password-2027', 'Administrador');
  const player = new Management(database.db).savePlayer({ name: 'Atleta salvo', nickname: '', photo: 'data:image/png;base64,AA==', positions: [], active: true, hired: false });
  const app = buildApp(database, false, config);
  const host = new URL(origin).host;
  const prefix = '/api/admin/backup/';
  try {
    const login = await app.inject({ method: 'POST', url: '/api/auth/sign-in/email', headers: { host, origin }, payload: { email: 'backup@example.test', password: 'manual-backup-password-2027' } });
    expect(login.statusCode).toBe(200);
    const cookie = login.cookies.map((entry) => entry.name + '=' + entry.value).join('; ');
    const headers = { host, origin, cookie };
    expect((await app.inject({ url: prefix + 'download', headers: { host } })).statusCode).toBe(401);
    expect((await app.inject({ url: prefix + 'download', headers: { host: 'inimigosdogol.com.br', cookie } })).statusCode).toBe(403);
    expect((await app.inject({ method: 'POST', url: prefix + 'confirm', headers: { host, origin: 'https://inimigosdogol.com.br', cookie } })).statusCode).toBe(403);
    expect((await app.inject({ url: prefix + 'status', headers })).json()).toMatchObject({ lastExternalBackupAt: null, overdue: true });
    const download = await app.inject({ url: prefix + 'download', headers });
    expect(download.statusCode).toBe(200);
    expect(download.headers['cache-control']).toBe('no-store');
    expect(download.headers['content-disposition']).toMatch(/attachment; filename="inimigos-do-gol-.*\.sqlite"/);
    writeFileSync(filename, download.rawPayload);
    verifyDatabase(filename);
    expect((await app.inject({ url: prefix + 'status', headers })).json()).toMatchObject({ lastExternalBackupAt: null, overdue: true });
    const confirmation = await app.inject({ method: 'POST', url: prefix + 'confirm', headers });
    expect(confirmation.statusCode).toBe(200);
    expect(confirmation.json()).toMatchObject({ overdue: false });
    expect(database.db.select().from(settings).get()?.lastExternalBackupAt).toBe(confirmation.json().lastExternalBackupAt);
    expect((await app.inject({ url: prefix + 'status', headers })).json()).toEqual(confirmation.json());
    const restored = openDatabase(filename);
    applyMigrations(restored);
    const restoredApp = buildApp(restored, false, config);
    try {
      expect(new Management(restored.db).players()).toEqual([player]);
      const restoredLogin = await restoredApp.inject({ method: 'POST', url: '/api/auth/sign-in/email', headers: { host, origin },
        payload: { email: 'backup@example.test', password: 'manual-backup-password-2027' } });
      expect(restoredLogin.statusCode).toBe(200);
    } finally { await restoredApp.close(); }
  } finally {
    await app.close();
    rmSync(directory, { recursive: true, force: true });
  }
});
