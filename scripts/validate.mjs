// Verificações estáticas antes de empacotar: manifest, permissões, arquivos,
// sintaxe e ausência de segredos no código.
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const errors = [];
const ok = (msg) => console.log(`  ✓ ${msg}`);
const fail = (msg) => { errors.push(msg); console.log(`  ✕ ${msg}`); };

const manifest = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'));
console.log('Manifest');
manifest.manifest_version === 3 ? ok('manifest_version 3') : fail('manifest_version deve ser 3');

const allowedPerms = new Set(['storage', 'alarms']);
const extra = (manifest.permissions || []).filter((p) => !allowedPerms.has(p));
extra.length ? fail(`permissões extras: ${extra}`) : ok(`permissões: ${manifest.permissions.join(', ')}`);

const hosts = manifest.host_permissions || [];
const badHosts = hosts.filter((h) => h !== 'https://api.github.com/*');
badHosts.length ? fail(`host_permissions inesperadas: ${badHosts}`) : ok(`host_permissions: ${hosts.join(', ')}`);

const text = JSON.stringify(manifest);
/<all_urls>|\*:\/\/\*\/\*|http:\/\//.test(text) ? fail('manifest contém padrão amplo de URL') : ok('sem <all_urls> nem http://');
manifest.optional_permissions || manifest.optional_host_permissions ? fail('optional permissions inesperadas') : ok('sem permissões opcionais');
for (const cs of manifest.content_scripts) {
  cs.matches.every((m) => m === 'https://leetcode.com/*') ? ok(`content script em ${cs.matches} (${cs.world || 'ISOLATED'})`) : fail(`content script com matches amplos: ${cs.matches}`);
}

console.log('Arquivos referenciados');
const refs = [
  manifest.background.service_worker, manifest.action.default_popup, manifest.options_ui.page,
  ...Object.values(manifest.icons), ...Object.values(manifest.action.default_icon),
  ...manifest.content_scripts.flatMap((c) => c.js)
];
for (const r of refs) existsSync(join(root, r)) ? ok(r) : fail(`arquivo ausente: ${r}`);

function walk(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    if (f === 'node_modules' || f === 'dist' || f.startsWith('.')) return [];
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}
const files = walk(join(root, 'src'));

console.log('Sintaxe');
for (const f of files.filter((p) => extname(p) === '.js')) {
  try {
    execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' });
  } catch (e) {
    fail(`erro de sintaxe em ${f}: ${e.stderr}`);
  }
}
ok(`${files.filter((p) => extname(p) === '.js').length} arquivos JS verificados`);

console.log('Segurança do código-fonte');
const secretRe = /(github_pat_[A-Za-z0-9_]{30,}|gh[pousr]_[A-Za-z0-9]{30,})/;
const dangerous = /\beval\s*\(|new Function\s*\(|\.innerHTML\s*=|insertAdjacentHTML|document\.write/;
const remote = /<script[^>]+src=["']https?:|import\s+[^'"]*['"]https?:/;
for (const f of files) {
  const content = readFileSync(f, 'utf8');
  if (secretRe.test(content)) fail(`possível token em ${f}`);
  if (dangerous.test(content)) fail(`construção perigosa em ${f}`);
  if (remote.test(content)) fail(`código remoto em ${f}`);
  if (/console\.(log|info|warn|error)\([^)]*token/i.test(content)) fail(`possível log de token em ${f}`);
}
ok('sem tokens, eval, innerHTML ou scripts remotos');

if (errors.length) {
  console.log(`\n${errors.length} problema(s) encontrado(s).`);
  process.exit(1);
}
console.log('\nTudo certo.');
