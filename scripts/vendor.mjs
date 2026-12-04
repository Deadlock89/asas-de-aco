// Copia as bibliotecas necessárias (three.js e PeerJS) de node_modules para public/lib,
// para o jogo funcionar como site estático (GitHub Pages) sem servidor.
// Uso: npm run vendor
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const pub = path.join(root, 'public');
const out = path.join(pub, 'lib');
const threeDir = path.join(root, 'node_modules', 'three');

fs.rmSync(out, { recursive: true, force: true });

function copy(src, dst) {
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.copyFileSync(src, dst);
}

// three.js: o módulo principal (versão minificada) e só os "addons" usados pelo jogo, com as dependências
copy(path.join(threeDir, 'build', 'three.module.min.js'), path.join(out, 'three', 'build', 'three.module.js'));

const seen = new Set();
function addAddon(rel) {
  if (seen.has(rel)) return;
  seen.add(rel);
  const src = path.join(threeDir, 'examples', 'jsm', rel);
  copy(src, path.join(out, 'three', 'examples', 'jsm', rel));
  const code = fs.readFileSync(src, 'utf8');
  for (const m of code.matchAll(/from\s+['"](\.{1,2}\/[^'"]+)['"]/g)) {
    addAddon(path.posix.normalize(path.posix.join(path.posix.dirname(rel), m[1])));
  }
}
for (const f of fs.readdirSync(path.join(pub, 'js'))) {
  if (!f.endsWith('.js')) continue;
  const code = fs.readFileSync(path.join(pub, 'js', f), 'utf8');
  for (const m of code.matchAll(/from\s+['"]three\/addons\/([^'"]+)['"]/g)) addAddon(m[1]);
}

// PeerJS (ligações WebRTC para o multijogador online)
copy(path.join(root, 'node_modules', 'peerjs', 'dist', 'peerjs.min.js'), path.join(out, 'peerjs', 'peerjs.min.js'));

fs.writeFileSync(path.join(out, 'README.md'),
  'Ficheiros copiados automaticamente de node_modules por `npm run vendor` (three.js e PeerJS, licença MIT). Não editar à mão.\n');
console.log(`lib: three (${seen.size} addons) + peerjs`);
