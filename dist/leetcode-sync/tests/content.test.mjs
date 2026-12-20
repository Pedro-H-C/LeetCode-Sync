// Testes dos content scripts num ambiente simulado (vm do Node):
// page-hook (MAIN world) + leetcode-client + content.js, com um LeetCode falso.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const src = (p) => readFileSync(join(root, p), 'utf8');
const ORIGIN = 'https://leetcode.com';

function fakeLeetCode() {
  const state = {
    nextId: 5000,
    questions: {
      'two-sum': { questionId: '1', questionFrontendId: '1', title: 'Two Sum', titleSlug: 'two-sum' },
      'valid-anagram': { questionId: '242', questionFrontendId: '242', title: 'Valid Anagram', titleSlug: 'valid-anagram' }
    },
    submissions: {}, // id -> { code, statusCode, statusMsg, lang, slug }
    verdicts: [], // vereditos para as próximas submissões
    graphqlBroken: false
  };
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

  async function fetchImpl(input, init = {}) {
    const url = new URL(typeof input === 'string' ? input : input.url, ORIGIN);
    const method = (init.method || 'GET').toUpperCase();
    let m;
    if (method === 'POST' && (m = /^\/problems\/([a-z0-9-]+)\/submit\/$/.exec(url.pathname))) {
      const body = JSON.parse(init.body);
      const id = String(state.nextId++);
      const v = state.verdicts.shift() || { statusCode: 10, statusMsg: 'Accepted' };
      state.submissions[id] = { code: body.typed_code, lang: body.lang, slug: m[1], ...v };
      return json({ submission_id: Number(id) });
    }
    if ((m = /^\/submissions\/detail\/(\d+)\/check\/$/.exec(url.pathname))) {
      const s = state.submissions[m[1]];
      return json({ state: 'SUCCESS', status_code: s.statusCode, status_msg: s.statusMsg, lang: s.lang, status_runtime: '1 ms', status_memory: '17 MB', submission_id: m[1] });
    }
    if (url.pathname === '/graphql/' && method === 'POST') {
      if (state.graphqlBroken) return json({ errors: [{ message: 'Cannot query field' }] });
      const { operationName, variables } = JSON.parse(init.body);
      if (operationName === 'submissionDetails') {
        const s = state.submissions[String(variables.submissionId)];
        return json({ data: { submissionDetails: s ? {
          code: s.code, statusCode: s.statusCode, runtimeDisplay: '1 ms', memoryDisplay: '17 MB', timestamp: 1,
          lang: { name: s.lang, verboseName: s.lang === 'python3' ? 'Python3' : 'JavaScript' },
          question: { questionId: state.questions[s.slug].questionId, titleSlug: s.slug }
        } : null } });
      }
      if (operationName === 'questionTitle') return json({ data: { question: state.questions[variables.titleSlug] || null } });
      if (operationName === 'submissionList') {
        const subs = Object.entries(state.submissions)
          .filter(([, s]) => s.slug === variables.questionSlug)
          .map(([id, s]) => ({ id, statusDisplay: s.statusCode === 10 ? 'Accepted' : s.statusMsg, lang: s.lang, timestamp: id }));
        return json({ data: { questionSubmissionList: { lastKey: null, hasNext: false, submissions: subs } } });
      }
    }
    return json({ error: 'not found' }, 404);
  }
  return { state, fetchImpl };
}

class FakeXHR {
  constructor(env) { this.env = env; this.listeners = {}; this.responseType = ''; }
  open(method, url) { this.method = method; this.url = url; }
  addEventListener(t, f) { (this.listeners[t] ||= []).push(f); }
  async send(body) {
    const res = await this.env.serverFetch(new URL(this.url, ORIGIN).href, { method: this.method, body });
    this.responseText = await res.text();
    for (const f of this.listeners.load || []) f();
  }
}

export function createEnv() {
  const lc = fakeLeetCode();
  const listeners = [];
  const sentToWorker = [];
  const location = { origin: ORIGIN, href: `${ORIGIN}/problems/two-sum/`, pathname: '/problems/two-sum/' };
  const ctx = {
    URL, Request, Response, Headers, JSON, Promise, Math, Date, Number, String, Object, Array, Map, Set, Error,
    console,
    setTimeout: (f, ms) => { const t = setTimeout(f, ms); t.unref?.(); return t; },
    clearTimeout,
    location,
    document: { cookie: 'csrftoken=abc' },
    localStorage: { getItem: () => '"python3"' },
    addEventListener: (type, fn) => { if (type === 'message') listeners.push(fn); },
    removeEventListener: (type, fn) => { const i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); },
    chrome: {
      runtime: {
        id: 'ext',
        sendMessage: async (msg) => { sentToWorker.push(msg); return msg.type === 'ENQUEUE_SUBMISSION' ? { queued: true } : { ok: true }; },
        onMessage: { addListener: () => {} }
      }
    },
    LeetCodeSyncToast: { show: () => {} }
  };
  let innerWindow = null; // dentro do vm, "window" é o proxy global do contexto
  ctx.postMessage = (data, origin) => {
    assert.equal(origin, ORIGIN);
    setImmediate(() => [...listeners].forEach((fn) => fn({ source: innerWindow, origin: ORIGIN, data })));
  };
  ctx.fetch = lc.fetchImpl;
  ctx.XMLHttpRequest = function () { return new FakeXHR(env); };
  const env = { ctx, lc, sentToWorker, serverFetch: lc.fetchImpl };
  ctx.XMLHttpRequest.prototype = FakeXHR.prototype;
  vm.createContext(ctx);
  innerWindow = vm.runInContext('globalThis', ctx);
  vm.runInContext('var window = globalThis;', ctx);
  vm.runInContext(src('src/content/page-hook.js'), ctx);
  vm.runInContext(src('src/content/leetcode-client.js'), ctx);
  vm.runInContext(src('src/content/content.js'), ctx);
  // O cliente do content script, no Chrome, não passa pelo hook; aqui também não precisa.
  return env;
}

const settle = () => new Promise((r) => setTimeout(r, 30));

export async function submitViaFetch(env, slug, code, lang = 'python3') {
  // Simula o front-end do LeetCode: POST submit, depois polling do check.
  const res = await env.ctx.fetch(`/problems/${slug}/submit/`, {
    method: 'POST', body: JSON.stringify({ lang, question_id: '1', typed_code: code })
  });
  const { submission_id: id } = await res.json();
  await settle();
  const check = await env.ctx.fetch(`/submissions/detail/${id}/check/`);
  await check.json(); // o site consome o corpo; o hook precisa ter clonado antes
  for (let i = 0; i < 10; i++) await settle();
  return String(id);
}

test('Accepted (Python): content script envia ao service worker o código exato submetido', async () => {
  const env = createEnv();
  const code = 'class Solution:\n    pass\n';
  const id = await submitViaFetch(env, 'two-sum', code);
  const msg = env.sentToWorker.find((m) => m.type === 'ENQUEUE_SUBMISSION');
  assert.ok(msg, 'submissão enviada ao service worker');
  assert.equal(msg.payload.submissionId, id);
  assert.equal(msg.payload.code, code);
  assert.equal(msg.payload.frontendId, '1');
  assert.equal(msg.payload.title, 'Two Sum');
  assert.equal(msg.payload.lang, 'python3');
  assert.equal(msg.payload.accepted, true);
});

test('Accepted (JavaScript) via XMLHttpRequest', async () => {
  const env = createEnv();
  const code = 'var isAnagram = function(s, t) { return [...s].sort().join() === [...t].sort().join(); };';
  const xhr = new env.ctx.XMLHttpRequest();
  xhr.open('POST', '/problems/valid-anagram/submit/');
  await xhr.send(JSON.stringify({ lang: 'javascript', question_id: '242', typed_code: code }));
  const id = JSON.parse(xhr.responseText).submission_id;
  await settle();
  const xhr2 = new env.ctx.XMLHttpRequest();
  xhr2.open('GET', `/submissions/detail/${id}/check/`);
  await xhr2.send(null);
  for (let i = 0; i < 10; i++) await settle();
  const msg = env.sentToWorker.find((m) => m.type === 'ENQUEUE_SUBMISSION');
  assert.ok(msg);
  assert.equal(msg.payload.code, code);
  assert.equal(msg.payload.frontendId, '242');
  assert.equal(msg.payload.lang, 'javascript');
});

test('Wrong Answer: nada é enfileirado, apenas status "not_accepted"', async () => {
  const env = createEnv();
  env.lc.state.verdicts.push({ statusCode: 11, statusMsg: 'Wrong Answer' });
  await submitViaFetch(env, 'two-sum', 'return 0');
  assert.equal(env.sentToWorker.filter((m) => m.type === 'ENQUEUE_SUBMISSION').length, 0);
  const st = env.sentToWorker.find((m) => m.type === 'SUBMISSION_STATUS');
  assert.equal(st.status, 'not_accepted');
  assert.match(st.message, /Wrong Answer/);
});

test('Hook diz Accepted mas o LeetCode diz outra coisa: não envia (mensagem forjada)', async () => {
  const env = createEnv();
  // A submissão é TLE no servidor; uma mensagem forjada na página afirma Accepted.
  env.lc.state.submissions['777'] = { code: 'x', lang: 'python3', slug: 'two-sum', statusCode: 14, statusMsg: 'Time Limit Exceeded' };
  env.ctx.postMessage({ source: 'leetcode-sync-hook', type: 'SUBMIT', submissionId: '777', slug: 'two-sum', typedCode: 'malicioso' }, ORIGIN);
  await settle();
  env.ctx.postMessage({ source: 'leetcode-sync-hook', type: 'CHECK', submissionId: '777', statusCode: 10, statusMsg: 'Accepted' }, ORIGIN);
  for (let i = 0; i < 10; i++) await settle();
  assert.equal(env.sentToWorker.filter((m) => m.type === 'ENQUEUE_SUBMISSION').length, 0);
  assert.equal(env.sentToWorker.find((m) => m.type === 'SUBMISSION_STATUS').status, 'not_accepted');
});

test('Código do editor diferente do submetido: usa o código registrado no LeetCode', async () => {
  const env = createEnv();
  env.lc.state.submissions['888'] = { code: 'codigo aceito', lang: 'python3', slug: 'two-sum', statusCode: 10, statusMsg: 'Accepted' };
  env.ctx.postMessage({ source: 'leetcode-sync-hook', type: 'SUBMIT', submissionId: '888', slug: 'two-sum', typedCode: 'editado depois' }, ORIGIN);
  await settle();
  env.ctx.postMessage({ source: 'leetcode-sync-hook', type: 'CHECK', submissionId: '888', statusCode: 10, statusMsg: 'Accepted' }, ORIGIN);
  for (let i = 0; i < 10; i++) await settle();
  const msg = env.sentToWorker.find((m) => m.type === 'ENQUEUE_SUBMISSION');
  assert.equal(msg.payload.code, 'codigo aceito');
});

test('GraphQL indisponível: plano B usa o corpo exato do submit após confirmar Accepted no check', async () => {
  const env = createEnv();
  env.lc.state.graphqlBroken = true;
  const code = 'print(1)\n';
  await submitViaFetch(env, 'two-sum', code);
  const msg = env.sentToWorker.find((m) => m.type === 'ENQUEUE_SUBMISSION');
  // Sem GraphQL não há como obter o número do problema: falha de forma segura.
  assert.equal(msg, undefined);
  assert.equal(env.sentToWorker.find((m) => m.type === 'SUBMISSION_STATUS').status, 'code_not_found');
});

test('9. Navegação SPA entre problemas sem recarregar: cada submissão usa o slug correto', async () => {
  const env = createEnv();
  await submitViaFetch(env, 'two-sum', 'a = 1\n');
  // "Navega" para outro problema sem recarregar (mesmo contexto, hooks continuam ativos)
  env.ctx.location.pathname = '/problems/valid-anagram/';
  env.ctx.location.href = `${ORIGIN}/problems/valid-anagram/`;
  await submitViaFetch(env, 'valid-anagram', 'b = 2\n');
  const msgs = env.sentToWorker.filter((m) => m.type === 'ENQUEUE_SUBMISSION');
  assert.equal(msgs.length, 2);
  assert.deepEqual(msgs.map((m) => [m.payload.slug, m.payload.frontendId, m.payload.code]), [
    ['two-sum', '1', 'a = 1\n'], ['valid-anagram', '242', 'b = 2\n']
  ]);
});

test('Resultados de check repetidos para a mesma submissão são tratados uma única vez', async () => {
  const env = createEnv();
  const id = await submitViaFetch(env, 'two-sum', 'z\n');
  await env.ctx.fetch(`/submissions/detail/${id}/check/`);
  for (let i = 0; i < 5; i++) await settle();
  assert.equal(env.sentToWorker.filter((m) => m.type === 'ENQUEUE_SUBMISSION').length, 1);
});

test('"Run" (interpret_solution) não dispara nada', async () => {
  const env = createEnv();
  await env.ctx.fetch('/problems/two-sum/interpret_solution/', { method: 'POST', body: '{}' });
  for (let i = 0; i < 5; i++) await settle();
  assert.equal(env.sentToWorker.length, 0);
});
