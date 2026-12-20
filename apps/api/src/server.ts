import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { openDatabase } from './db/client.js';
import { applyMigrations } from './db/migrations.js';

const config = loadConfig();
const database = openDatabase(config.databasePath);

try {
  applyMigrations(database);
} catch (error) {
  database.sqlite.close();
  throw error;
}

const app = buildApp(database, true, config.auth, config.approvedCalibrationVersion,
  config.calibrationTestDate ? () => config.calibrationTestDate! : undefined);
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
