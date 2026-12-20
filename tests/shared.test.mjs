// Testes das funções puras (caminhos, codificação, validação, logs).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSolutionPath, formatProblemNumber, sanitizeSlug, sanitizeDir } from '../src/shared/paths.js';
import { utf8ToBase64, base64ToUtf8, gitBlobSha } from '../src/shared/encoding.js';
import { checkTokenFormat, validateBranch, validateOwner, validateRepo, normalizeSettings } from '../src/shared/validation.js';
import { redact } from '../src/shared/logger.js';
import { DEFAULT_SETTINGS } from '../src/shared/constants.js';
import { classifyResponse } from '../src/background/github-api.js';

test('número do problema com zeros à esquerda', () => {
  assert.equal(formatProblemNumber('1'), '0001');
  assert.equal(formatProblemNumber('217'), '0217');
  assert.equal(formatProblemNumber('3000'), '3000');
  assert.equal(formatProblemNumber('10234'), '10234');
  assert.equal(formatProblemNumber('LCP 01'), 'LCP-01');
});

test('caminhos por linguagem', () => {
  const s = DEFAULT_SETTINGS;
  assert.equal(buildSolutionPath({ frontendId: '1', slug: 'two-sum', lang: 'python3' }, s).path, 'Python/0001-two-sum.py');
  assert.equal(buildSolutionPath({ frontendId: '242', slug: 'valid-anagram', lang: 'typescript' }, s).path, 'TypeScript/0242-valid-anagram.ts');
  assert.equal(buildSolutionPath({ frontendId: '1', slug: 'two-sum', lang: 'cpp' }, s).path, 'CPP/0001-two-sum.cpp');
  assert.equal(buildSolutionPath({ frontendId: '175', slug: 'combine-two-tables', lang: 'mysql' }, s).path, 'SQL/0175-combine-two-tables.sql');
  assert.equal(buildSolutionPath({ frontendId: '1', slug: 'x', lang: 'brainfuck' }, s).path, 'Brainfuck/0001-x.txt');
});

test('normalização impede path traversal e caracteres inválidos', () => {
  assert.equal(sanitizeSlug('../../Etc/Passwd'), 'etc-passwd');
  assert.equal(sanitizeSlug('Two Sum!!'), 'two-sum');
  assert.equal(sanitizeDir('../a/./b//c\\..\\d'), 'a/b/c/d');
  assert.equal(sanitizeDir('  '), '');
  const p = buildSolutionPath({ frontendId: '1', slug: 'two-sum', lang: 'python3' }, { rootDir: '../../x', folderOverrides: { python3: '../evil' } });
  assert.equal(p.path, 'x/evil/0001-two-sum.py');
});

test('base64 UTF-8 ida e volta e sha de blob do Git', async () => {
  const text = 'ção ✓ 😀\n';
  assert.equal(base64ToUtf8(utf8ToBase64(text)), text);
  assert.equal(await gitBlobSha('hello\n'), 'ce013625030ba8dba906f756967f9e9ca394464a'); // `git hash-object`
});

test('somente tokens fine-grained são aceitos', () => {
  assert.equal(checkTokenFormat('ghp_' + 'a'.repeat(36)).ok, false);
  assert.equal(checkTokenFormat('qualquer coisa').ok, false);
  assert.equal(checkTokenFormat('').ok, false);
  const ok = checkTokenFormat('  github_pat_' + 'A1_'.repeat(20) + '  ');
  assert.equal(ok.ok, true);
  assert.equal(ok.token.startsWith('github_pat_'), true);
});

test('validação de owner/repo/branch', () => {
  assert.ok(validateOwner('octo-cat'));
  assert.ok(!validateOwner('-bad'));
  assert.ok(validateRepo('leetcode-solutions'));
  assert.ok(!validateRepo('..'));
  assert.ok(!validateRepo('a/b'));
  assert.ok(validateBranch('main'));
  assert.ok(validateBranch('feature/x'));
  assert.ok(!validateBranch('a..b'));
  assert.ok(!validateBranch('a b'));
  assert.ok(!validateBranch('x.lock'));
  const r = normalizeSettings({ owner: 'me', repo: 'r.git', branch: '' }, DEFAULT_SETTINGS);
  assert.equal(r.settings.repo, 'r');
  assert.equal(r.settings.branch, 'main');
  assert.equal(r.settings.autoSync, true);
});

test('logs nunca contêm tokens', () => {
  const t = 'github_pat_11ABCDEFG0123456789_abcdefghijklmnopqrstuvwxyz';
  assert.ok(!redact(`erro com ${t}`).includes(t));
  assert.ok(!redact({ headers: { Authorization: `Bearer ${t}` } }).includes('11ABCDEFG'));
  assert.ok(!redact('ghp_' + 'x'.repeat(36)).includes('xxxxxxxx'));
});

test('classificação de respostas do GitHub', () => {
  const h = (o) => new Headers(o);
  assert.equal(classifyResponse(401, h({}), { message: 'Bad credentials' }).kind, 'auth');
  assert.equal(classifyResponse(403, h({}), { message: 'Resource not accessible by personal access token' }).kind, 'permission');
  assert.equal(classifyResponse(403, h({ 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '0' }), {}).kind, 'rate_limit');
  assert.equal(classifyResponse(429, h({ 'retry-after': '7' }), {}).retryAfterMs, 7000);
  assert.equal(classifyResponse(403, h({}), { message: 'You have exceeded a secondary rate limit' }).kind, 'rate_limit');
  assert.equal(classifyResponse(409, h({}), { message: 'x does not match y' }).kind, 'conflict');
  assert.equal(classifyResponse(422, h({}), { message: '"sha" wasn\'t supplied.' }).kind, 'conflict');
  assert.equal(classifyResponse(502, h({}), {}).retryable, true);
});
