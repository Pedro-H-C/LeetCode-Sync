// Testes de sincronização com um GitHub simulado (sem rede).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createFakeGitHub, memoryStore } from './helpers/fake-github.mjs';
import { GitHubClient } from '../src/background/github-api.js';
import { syncSolution } from '../src/background/sync-service.js';
import { SyncQueue } from '../src/background/sync-queue.js';
import { KEYS } from '../src/shared/storage.js';
import { DEFAULT_SETTINGS } from '../src/shared/constants.js';

const TOKEN = 'github_pat_TEST';
const settings = { ...DEFAULT_SETTINGS, owner: 'me', repo: 'leetcode-solutions', branch: 'main' };

const PY_CODE = 'class Solution:\n    def twoSum(self, nums: List[int], target: int) -> List[int]:\n        seen = {}\n        for i, n in enumerate(nums):\n            if target - n in seen:\n                return [seen[target - n], i]\n            seen[n] = i\n';
const JS_CODE = 'var containsDuplicate = function(nums) {\n  return new Set(nums).size !== nums.length; // ✓ unicode\n};';

const pyPayload = (over = {}) => ({
  submissionId: '1001', accepted: true, statusCode: 10, slug: 'two-sum', title: 'Two Sum',
  frontendId: '1', lang: 'python3', langLabel: 'Python3', code: PY_CODE, runtime: '50 ms', memory: '17 MB', ...over
});
const jsPayload = (over = {}) => ({
  submissionId: '2002', accepted: true, statusCode: 10, slug: 'contains-duplicate', title: 'Contains Duplicate',
  frontendId: '217', lang: 'javascript', langLabel: 'JavaScript', code: JS_CODE, ...over
});

function makeQueue(gh, store, { s = settings, token = TOKEN, now } = {}) {
  let clock = 1_000_000;
  const scheduled = [];
  const reports = [];
  const queue = new SyncQueue({
    store,
    getSettings: async () => s,
    getToken: async () => token,
    makeClient: (t) => new GitHubClient(t, { fetchImpl: gh.fetchImpl }),
    schedule: async (w) => { scheduled.push(w); },
    report: async (op) => { reports.push(op); },
    now: now || (() => clock)
  });
  return { queue, scheduled, reports, advance: (ms) => { clock += ms; } };
}

test('1. Accepted em Python: cria Python/0001-two-sum.py com o código exato', async () => {
  const gh = createFakeGitHub();
  const client = new GitHubClient(TOKEN, { fetchImpl: gh.fetchImpl });
  const res = await syncSolution(client, settings, pyPayload());
  assert.equal(res.status, 'success');
  assert.equal(res.action, 'created');
  assert.equal(res.path, 'Python/0001-two-sum.py');
  assert.equal(gh.state.files.get('Python/0001-two-sum.py'), PY_CODE, 'conteúdo idêntico ao Accepted');
  assert.ok(gh.state.files.has('Python/README.md'));
  assert.ok(gh.state.files.has('README.md'));
  assert.match(gh.state.commits[0].message, /^Add 1\. Two Sum \(Python\)/);
  assert.ok(gh.state.requests.includes('GET /repos/me/leetcode-solutions/branches/main'), 'verifica a branch antes de enviar');
});

test('2. Accepted em JavaScript (com unicode): cria JavaScript/0217-contains-duplicate.js', async () => {
  const gh = createFakeGitHub();
  const client = new GitHubClient(TOKEN, { fetchImpl: gh.fetchImpl });
  const res = await syncSolution(client, settings, jsPayload());
  assert.equal(res.path, 'JavaScript/0217-contains-duplicate.js');
  assert.equal(gh.state.files.get(res.path), JS_CODE);
});

test('3. Wrong Answer nunca é enviado (guarda no service worker)', async () => {
  const gh = createFakeGitHub();
  const client = new GitHubClient(TOKEN, { fetchImpl: gh.fetchImpl });
  await assert.rejects(syncSolution(client, settings, pyPayload({ accepted: false, statusCode: 11 })), (e) => e.status === 'not_accepted');
  await assert.rejects(syncSolution(client, settings, pyPayload({ accepted: true, statusCode: 11 })), (e) => e.status === 'not_accepted');
  assert.equal(gh.state.requests.length, 0, 'nenhuma chamada ao GitHub');
});

test('4a. Submissão repetida (mesmo id) é ignorada sem novo commit', async () => {
  const gh = createFakeGitHub();
  const store = memoryStore();
  const { queue } = makeQueue(gh, store);
  await queue.enqueue(pyPayload());
  await queue.process();
  assert.equal(gh.state.commits.filter((c) => c.path.endsWith('.py')).length, 1);
  const r = await queue.enqueue(pyPayload());
  assert.equal(r.status, 'duplicate');
  await queue.process();
  assert.equal(gh.state.commits.filter((c) => c.path.endsWith('.py')).length, 1);
});

test('4b. Nova submissão com o mesmo código não gera commit (unchanged)', async () => {
  const gh = createFakeGitHub();
  const store = memoryStore();
  const { queue } = makeQueue(gh, store);
  await queue.enqueue(pyPayload());
  await queue.process();
  const before = gh.state.commits.length;
  await queue.enqueue(pyPayload({ submissionId: '1002' }));
  await queue.process();
  assert.equal(gh.state.commits.length, before);
  assert.equal(store.data[KEYS.LAST_OPERATION].status, 'unchanged');
});

test('4c. Duas chegadas simultâneas do mesmo id viram um único job', async () => {
  const gh = createFakeGitHub();
  const store = memoryStore();
  const { queue } = makeQueue(gh, store);
  await Promise.all([queue.enqueue(pyPayload()), queue.enqueue(pyPayload())]);
  assert.equal(store.data[KEYS.QUEUE].length, 1);
});

test('5a. Arquivo já existente com outro código: atualiza usando o sha', async () => {
  const gh = createFakeGitHub();
  gh.state.files.set('Python/0001-two-sum.py', 'old code\n');
  const client = new GitHubClient(TOKEN, { fetchImpl: gh.fetchImpl });
  const res = await syncSolution(client, settings, pyPayload());
  assert.equal(res.action, 'updated');
  assert.equal(gh.state.files.get('Python/0001-two-sum.py'), PY_CODE);
  assert.match(gh.state.commits[0].message, /^Update /);
  assert.equal(gh.state.commits.length, 1, 'README não é criado em updates');
});

test('5b. Arquivo existente e sobrescrita desativada: não altera', async () => {
  const gh = createFakeGitHub();
  gh.state.files.set('Python/0001-two-sum.py', 'old code\n');
  const client = new GitHubClient(TOKEN, { fetchImpl: gh.fetchImpl });
  const res = await syncSolution(client, { ...settings, overwrite: false }, pyPayload());
  assert.equal(res.status, 'skipped_exists');
  assert.equal(gh.state.files.get('Python/0001-two-sum.py'), 'old code\n');
  assert.equal(gh.state.commits.length, 0);
});

test('5c. Conflito (arquivo mudou entre GET e PUT): relê o sha e conclui', async () => {
  const gh = createFakeGitHub();
  gh.state.files.set('Python/0001-two-sum.py', 'v1\n');
  gh.state.failNext.push({ type: 'status', status: 409, body: { message: 'is at abc but expected def' }, match: (m) => m === 'PUT' });
  const client = new GitHubClient(TOKEN, { fetchImpl: gh.fetchImpl });
  const res = await syncSolution(client, settings, pyPayload());
  assert.equal(res.action, 'updated');
  assert.equal(gh.state.files.get('Python/0001-two-sum.py'), PY_CODE);
});

test('6. Token inválido (simulado): erro de autenticação e job fica bloqueado na fila', async () => {
  const gh = createFakeGitHub();
  const store = memoryStore();
  const { queue } = makeQueue(gh, store, { token: 'github_pat_WRONG' });
  await queue.enqueue(pyPayload());
  await queue.process();
  assert.equal(store.data[KEYS.LAST_OPERATION].status, 'auth_error');
  assert.equal(store.data[KEYS.QUEUE][0].state, 'blocked');
  assert.ok(!JSON.stringify(store.data).includes('github_pat_WRONG'), 'token não vai para o storage de status');
});

test('7. Repositório inexistente: repo_not_found', async () => {
  const gh = createFakeGitHub();
  const client = new GitHubClient(TOKEN, { fetchImpl: gh.fetchImpl });
  await assert.rejects(syncSolution(client, { ...settings, repo: 'nao-existe' }, pyPayload()), (e) => e.status === 'repo_not_found');
});

test('7b. Branch inexistente: branch_not_found', async () => {
  const gh = createFakeGitHub();
  const client = new GitHubClient(TOKEN, { fetchImpl: gh.fetchImpl });
  await assert.rejects(syncSolution(client, { ...settings, branch: 'dev' }, pyPayload()), (e) => e.status === 'branch_not_found');
});

test('7c. Repositório vazio: primeiro envio cria a branch padrão', async () => {
  const gh = createFakeGitHub({ empty: true });
  const client = new GitHubClient(TOKEN, { fetchImpl: gh.fetchImpl });
  const res = await syncSolution(client, settings, pyPayload());
  assert.equal(res.action, 'created');
  assert.deepEqual(gh.state.branches, ['main']);
});

test('8. Falha de conexão: nova tentativa agendada com backoff e depois sucesso', async () => {
  const gh = createFakeGitHub();
  const store = memoryStore();
  const { queue, scheduled, advance } = makeQueue(gh, store);
  gh.state.failNext.push({ type: 'network' });
  await queue.enqueue(pyPayload());
  await queue.process();
  assert.equal(store.data[KEYS.LAST_OPERATION].status, 'queued_retry');
  assert.equal(store.data[KEYS.QUEUE][0].state, 'pending');
  assert.equal(scheduled.at(-1), 1_000_000 + 30_000);
  advance(30_000);
  await queue.process();
  assert.equal(store.data[KEYS.LAST_OPERATION].status, 'success');
  assert.equal(store.data[KEYS.QUEUE].length, 0);
});

test('8b. Rate limit: respeita x-ratelimit-reset', async () => {
  const gh = createFakeGitHub();
  const store = memoryStore();
  const { queue } = makeQueue(gh, store);
  const resetSec = Math.floor(Date.now() / 1000) + 600;
  gh.state.failNext.push({ type: 'status', status: 403, body: { message: 'API rate limit exceeded' }, headers: { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': String(resetSec) } });
  await queue.enqueue(pyPayload());
  await queue.process();
  const op = store.data[KEYS.LAST_OPERATION];
  assert.equal(op.status, 'rate_limited');
  const waitMs = store.data[KEYS.QUEUE][0].nextAttemptAt - 1_000_000;
  assert.ok(waitMs > 500_000, `espera até o reset (${waitMs} ms)`);
});

test('8c. Timeout de rede é tratado como erro temporário', async () => {
  const hang = (url, init) => new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))));
  const client = new GitHubClient(TOKEN, { fetchImpl: hang, timeoutMs: 50 });
  await assert.rejects(syncSolution(client, settings, pyPayload()), (e) => e.status === 'network_error' && e.retryable);
});

test('10a. Reinício do Chrome durante a sincronização (antes do PUT): retoma e envia uma vez', async () => {
  const gh = createFakeGitHub();
  const store = memoryStore();
  // Estado salvo de um service worker que morreu no meio do job.
  store.data[KEYS.QUEUE] = [{ id: '1001', payload: pyPayload(), trigger: 'auto', tabId: null, attempts: 1, state: 'processing', nextAttemptAt: 0, createdAt: 0 }];
  const { queue } = makeQueue(gh, store); // novo service worker
  await queue.recover();
  await queue.process();
  assert.equal(store.data[KEYS.QUEUE].length, 0);
  assert.equal(gh.state.commits.filter((c) => c.path.endsWith('.py')).length, 1);
});

test('10b. Reinício depois do PUT mas antes de marcar como concluído: não duplica commit', async () => {
  const gh = createFakeGitHub();
  gh.state.files.set('Python/0001-two-sum.py', PY_CODE); // o PUT já tinha acontecido
  const store = memoryStore();
  store.data[KEYS.QUEUE] = [{ id: '1001', payload: pyPayload(), trigger: 'auto', tabId: null, attempts: 1, state: 'processing', nextAttemptAt: 0, createdAt: 0 }];
  const { queue } = makeQueue(gh, store);
  await queue.recover();
  await queue.process();
  assert.equal(gh.state.commits.length, 0);
  assert.equal(store.data[KEYS.LAST_OPERATION].status, 'unchanged');
});

test('Repositório não configurado: job fica bloqueado e é liberado ao configurar', async () => {
  const gh = createFakeGitHub();
  const store = memoryStore();
  let s = { ...DEFAULT_SETTINGS };
  const queue = new SyncQueue({
    store, getSettings: async () => s, getToken: async () => TOKEN,
    makeClient: (t) => new GitHubClient(t, { fetchImpl: gh.fetchImpl }), now: () => 1
  });
  await queue.enqueue(pyPayload());
  await queue.process();
  assert.equal(store.data[KEYS.LAST_OPERATION].status, 'not_configured');
  assert.equal(store.data[KEYS.QUEUE][0].state, 'blocked');
  s = settings;
  assert.equal(await queue.unblock(), 1);
  await queue.process();
  assert.equal(store.data[KEYS.LAST_OPERATION].status, 'success');
});

test('Pasta personalizada e diretório raiz', async () => {
  const gh = createFakeGitHub();
  const client = new GitHubClient(TOKEN, { fetchImpl: gh.fetchImpl });
  const res = await syncSolution(client, { ...settings, rootDir: 'leetcode-solutions', folderOverrides: { python3: 'py' } }, pyPayload());
  assert.equal(res.path, 'leetcode-solutions/py/0001-two-sum.py');
  assert.ok(gh.state.files.has('leetcode-solutions/README.md'));
});
