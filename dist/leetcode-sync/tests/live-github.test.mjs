// Testes que falam com o GitHub DE VERDADE (precisam de internet).
// Não usam nenhuma credencial real: o token é propositalmente falso.
// Execute com: npm run test:live
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GitHubClient } from '../src/background/github-api.js';
import { syncSolution } from '../src/background/sync-service.js';
import { DEFAULT_SETTINGS } from '../src/shared/constants.js';

const FAKE_TOKEN = 'github_pat_' + '0'.repeat(22) + '_' + 'x'.repeat(59);
const payload = {
  submissionId: '1', accepted: true, statusCode: 10, slug: 'two-sum', title: 'Two Sum',
  frontendId: '1', lang: 'python3', code: 'print(1)\n'
};

test('LIVE: token inválido em api.github.com => auth_error (HTTP 401)', async () => {
  const client = new GitHubClient(FAKE_TOKEN);
  await assert.rejects(
    syncSolution(client, { ...DEFAULT_SETTINGS, owner: 'octocat', repo: 'Hello-World' }, payload),
    (e) => e.status === 'auth_error' && !e.message.includes(FAKE_TOKEN)
  );
});

test('LIVE: conexão recusada => network_error (retentável)', async () => {
  // Redireciona a chamada para uma porta local fechada: falha de rede real.
  const refused = (url, init) => fetch(String(url).replace('https://api.github.com', 'http://127.0.0.1:9'), init);
  const client = new GitHubClient(FAKE_TOKEN, { fetchImpl: refused });
  await assert.rejects(
    syncSolution(client, { ...DEFAULT_SETTINGS, owner: 'octocat', repo: 'Hello-World' }, payload),
    (e) => e.status === 'network_error' && e.retryable === true
  );
});
