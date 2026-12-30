import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { openDatabase } from './db/client.js';
import { applyMigrations } from './db/migrations.js';
import { Management } from './domain/service.js';

const config = loadConfig();
const database = openDatabase(config.databasePath, config.operational);
const today = config.calibrationTestDate ? () => config.calibrationTestDate! : undefined;

try {
  applyMigrations(database);
  new Management(database.db, config.approvedCalibrationVersion, today).prepareHistory();
} catch (error) {
  database.sqlite.close();
  throw error;
}

const app = buildApp(database, true, config.auth, config.approvedCalibrationVersion, today);
try {
  await app.listen({ host: config.host, port: config.port });
} catch (error) {
  await app.close();
  throw error;
}

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    void app.close().catch((error: unknown) => {
      app.log.error(error);
      process.exitCode = 1;
    });
  });
}
