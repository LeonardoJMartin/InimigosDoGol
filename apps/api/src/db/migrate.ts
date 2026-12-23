import { loadConfig } from '../config.js';
import { openDatabase } from './client.js';
import { applyMigrations } from './migrations.js';
import { Management } from '../domain/service.js';

const config = loadConfig();
const database = openDatabase(config.databasePath);
try {
  applyMigrations(database);
  const today = config.calibrationTestDate ? () => config.calibrationTestDate! : undefined;
  const restored = new Management(database.db, config.approvedCalibrationVersion, today).restoreFutureResultsToDraft();
  if (restored) console.log('Resultados com data futura devolvidos à preparação: ' + restored);
  console.log('Migrações aplicadas.');
} finally {
  database.sqlite.close();
}
