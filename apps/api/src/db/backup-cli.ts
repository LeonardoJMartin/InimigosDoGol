import { backupDatabase, verifyDatabase } from './backup.js';
import { loadConfig } from '../config.js';

const [command, filename] = process.argv.slice(2);
if (!filename || !['backup', 'verify'].includes(command ?? '')) {
  throw new Error('Uso: backup-cli.js backup|verify CAMINHO');
}
if (command === 'backup') await backupDatabase(loadConfig().databasePath, filename);
else verifyDatabase(filename);
console.log('Banco verificado: ' + filename);
