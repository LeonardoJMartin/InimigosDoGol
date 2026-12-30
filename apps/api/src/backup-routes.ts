import { createReadStream, mkdtempSync, rmSync, type ReadStream } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { BackupStatus } from '@idg/shared';
import { backupConnection } from './db/backup.js';
import type { openDatabase } from './db/client.js';
import { settings } from './db/schema.js';
import { externalBackupDate } from './domain/validation.js';

const intervalDays = 30;
export function manualBackupStatus(value: string | null, now = new Date()): BackupStatus {
  const lastExternalBackupAt = externalBackupDate.safeParse(value).data ?? null;
  return { lastExternalBackupAt, intervalDays,
    overdue: !lastExternalBackupAt || now.getTime() - Date.parse(lastExternalBackupAt) > intervalDays * 86400000 };
}

export function registerBackupRoutes(app: FastifyInstance, database: ReturnType<typeof openDatabase>) {
  app.get('/api/admin/backup/status', () => {
    const configuration = database.db.select().from(settings).where(eq(settings.id, 1)).get();
    if (!configuration) throw new Error('Configuração inicial ausente.');
    return manualBackupStatus(configuration.lastExternalBackupAt);
  });
  app.post('/api/admin/backup/confirm', () => {
    const now = new Date();
    const update = database.db.update(settings).set({ lastExternalBackupAt: now.toISOString() }).where(eq(settings.id, 1)).run();
    if (update.changes !== 1) throw new Error('Configuração inicial ausente.');
    return manualBackupStatus(now.toISOString(), now);
  });
  app.get('/api/admin/backup/download', { exposeHeadRoute: false }, async (request, reply) => {
    const directory = mkdtempSync(join(tmpdir(), 'idg-manual-backup-'));
    const filename = 'inimigos-do-gol-' + new Date().toISOString().replace(/[:.]/g, '-') + '.sqlite';
    const path = join(directory, filename);
    function cleanup() {
      try { rmSync(directory, { recursive: true, force: true }); }
      catch (error) { request.log.error(error, 'Falha ao remover backup temporário.'); }
    }
    let stream: ReadStream | undefined;
    let disconnected = false;
    reply.raw.once('close', () => {
      disconnected = true;
      stream?.destroy();
    });
    try {
      const inventory = await backupConnection(database.sqlite, path);
      const download = filename.replace('.sqlite', '-' + inventory + '.sqlite');
      if (disconnected || reply.raw.destroyed || request.raw.aborted) {
        cleanup();
        return reply.hijack();
      }
      stream = createReadStream(path);
      stream.once('close', cleanup);
      return reply.type('application/octet-stream').header('Content-Disposition', 'attachment; filename="' + download + '"')
        .header('X-Content-Type-Options', 'nosniff').send(stream);
    } catch (error) {
      cleanup();
      request.log.error(error);
      if (disconnected || reply.raw.destroyed || request.raw.aborted) return reply.hijack();
      return reply.code(500).send({ message: 'Não foi possível gerar a cópia de segurança.' });
    }
  });
}
