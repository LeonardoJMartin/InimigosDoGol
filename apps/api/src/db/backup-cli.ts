import { backupDatabase, verifyDatabase } from './backup.js';
import { loadConfig } from '../config.js';

const [command, filename, expectedInventory, ...extra] = process.argv.slice(2);
if (!filename || !['backup', 'verify', 'verify-restore'].includes(command ?? '') || extra.length ||
    (expectedInventory !== undefined && command !== 'verify-restore')) {
  throw new Error('Uso: backup-cli.js backup|verify CAMINHO ou verify-restore CAMINHO [aN-jN-pN]');
}
const inventory = command === 'backup' ? await backupDatabase(loadConfig().databasePath, filename)
  : verifyDatabase(filename, { restore: command === 'verify-restore', expectedInventory });
console.log('Banco verificado: ' + filename + ' · Inventário: ' + inventory);
