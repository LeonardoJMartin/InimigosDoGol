import { readdirSync, readlinkSync, realpathSync } from 'node:fs';
import { isAbsolute, join, relative, sep } from 'node:path';

const artifactPath = process.argv[2];
if (!artifactPath) throw new Error('Informe o diretório do pacote da API.');

const root = realpathSync(artifactPath);
let links = 0;

function verifyLinks(directory) {
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isSymbolicLink()) {
      const target = realpathSync(path);
      const targetRelative = relative(root, target);
      if (targetRelative === '..' || targetRelative.startsWith(`..${sep}`) || isAbsolute(targetRelative)) {
        throw new Error(`Link fora do pacote: ${relative(root, path)} -> ${target}`);
      }
      if (process.platform !== 'win32' && isAbsolute(readlinkSync(path))) {
        throw new Error(`Link absoluto não portável: ${relative(root, path)}`);
      }
      links += 1;
    } else if (entry.isDirectory()) {
      verifyLinks(path);
    }
  }
}

verifyLinks(root);
console.log(`Pacote verificado: ${links} links resolvidos dentro do diretório.`);
