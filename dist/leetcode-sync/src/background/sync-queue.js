// Fila persistente de sincronização.
//
// - Cada submissão é identificada pelo submission_id do LeetCode (único).
// - A fila fica no chrome.storage.local: sobrevive a reinícios do navegador e
//   ao encerramento do service worker.
// - Jobs que estavam "processing" quando o navegador fechou voltam a "pending".
//   Reenviar é seguro: antes de cada PUT comparamos o sha do arquivo remoto com
//   o sha do código, então um envio já concluído vira "unchanged" (sem commit).
// - Falhas temporárias (rede, 5xx, rate limit) têm novas tentativas com backoff.
// - Falhas de configuração (token, permissão, repo, branch) deixam o job
//   "blocked" até o usuário corrigir as configurações; nada se perde.
import { STATUS, STATUS_TEXT, LIMITS } from '../shared/constants.js';
import { KEYS, isRepoConfigured } from '../shared/storage.js';
import { syncSolution, SyncError, toSyncError } from './sync-service.js';
import { log } from '../shared/logger.js';

const BLOCKING = new Set([
  STATUS.AUTH_ERROR, STATUS.PERMISSION_ERROR, STATUS.REPO_NOT_FOUND,
  STATUS.BRANCH_NOT_FOUND, STATUS.NOT_CONFIGURED
]);

export function backoffDelay(attempts) {
  return Math.min(LIMITS.MAX_BACKOFF_MS, LIMITS.BASE_BACKOFF_MS * 2 ** Math.max(0, attempts - 1));
}

function problemOf(p) {
  return { title: p.title, frontendId: p.frontendId, slug: p.slug, lang: p.lang, langLabel: p.langLabel };
}

export class SyncQueue {
  /**
   * deps: {
   *   store: { get(key, fallback), set(key, value) },
   *   getSettings(), getToken(), makeClient(token),
   *   schedule(timestampMs | null), report(operation), notify(job, operation),
   *   now()
   * }
   */
  constructor(deps) {
    this.d = { now: () => Date.now(), notify: () => {}, report: () => {}, schedule: () => {}, ...deps };
    this.chain = Promise.resolve();
    this.running = null;
  }

  /** Serializa leituras/escritas da fila para evitar condições de corrida. */
  locked(fn) {
    const next = this.chain.then(fn, fn);
    this.chain = next.catch(() => {});
    return next;
  }

  async readQueue() { return this.d.store.get(KEYS.QUEUE, []); }
  async writeQueue(q) { await this.d.store.set(KEYS.QUEUE, q); }

  async report(status, extra = {}) {
    const op = { status, message: extra.message || STATUS_TEXT[status] || '', at: this.d.now(), ...extra };
    await this.d.store.set(KEYS.LAST_OPERATION, op);
    await this.d.report(op);
    return op;
  }

  /** Adiciona uma submissão Accepted já verificada. */
  enqueue(payload, { trigger = 'auto', tabId = null } = {}) {
    return this.locked(async () => {
      const id = String(payload && payload.submissionId || '');
      if (!id) return { queued: false, status: STATUS.CODE_NOT_FOUND };
      const history = await this.d.store.get(KEYS.HISTORY, {});
      if (trigger === 'auto' && history[id]) {
        const op = await this.report(STATUS.DUPLICATE, { problem: problemOf(payload), path: history[id].path });
        this.d.notify({ tabId }, op);
        return { queued: false, status: STATUS.DUPLICATE };
      }
      const queue = await this.readQueue();
      const existing = queue.find((j) => j.id === id);
      if (existing) {
        if (existing.state === 'blocked') {
          existing.state = 'pending';
          existing.attempts = 0;
          existing.nextAttemptAt = this.d.now();
          await this.writeQueue(queue);
        }
        return { queued: true, status: STATUS.SYNCING, alreadyQueued: true };
      }
      queue.push({
        id, payload, trigger, tabId,
        attempts: 0, state: 'pending', nextAttemptAt: this.d.now(), createdAt: this.d.now(), lastStatus: null
      });
      await this.writeQueue(queue);
      await this.report(STATUS.DETECTED, { problem: problemOf(payload) });
      return { queued: true, status: STATUS.SYNCING };
    });
  }

  /** Chamado ao iniciar o service worker: retoma jobs interrompidos. */
  recover() {
    return this.locked(async () => {
      const queue = await this.readQueue();
      let changed = false;
      for (const job of queue) {
        if (job.state === 'processing') {
          job.state = 'pending';
          job.nextAttemptAt = this.d.now();
          changed = true;
        }
      }
      if (changed) await this.writeQueue(queue);
      return queue.length;
    });
  }

  /** Após mudança de token/configurações, jobs bloqueados voltam a tentar. */
  unblock() {
    return this.locked(async () => {
      const queue = await this.readQueue();
      let n = 0;
      for (const job of queue) {
        if (job.state === 'blocked') {
          job.state = 'pending';
          job.attempts = 0;
          job.nextAttemptAt = this.d.now();
          n++;
        }
      }
      if (n) await this.writeQueue(queue);
      return n;
    });
  }

  summary() {
    return this.locked(async () => {
      const q = await this.readQueue();
      return {
        pending: q.filter((j) => j.state === 'pending' || j.state === 'processing').length,
        blocked: q.filter((j) => j.state === 'blocked').length,
        total: q.length
      };
    });
  }

  /** Processa todos os jobs vencidos. Chamadas concorrentes reaproveitam a execução em andamento. */
  process() {
    if (!this.running) {
      this.running = this.runLoop().finally(() => { this.running = null; });
    }
    return this.running;
  }

  async runLoop() {
    for (let guard = 0; guard < 100; guard++) {
      const job = await this.locked(async () => {
        const queue = await this.readQueue();
        const now = this.d.now();
        const due = queue
          .filter((j) => j.state === 'pending' && j.nextAttemptAt <= now)
          .sort((a, b) => a.createdAt - b.createdAt)[0];
        if (!due) {
          const next = queue.filter((j) => j.state === 'pending').map((j) => j.nextAttemptAt).sort((a, b) => a - b)[0];
          await this.d.schedule(next ?? null);
          return null;
        }
        due.state = 'processing';
        due.attempts += 1;
        await this.writeQueue(queue);
        return { ...due };
      });
      if (!job) return;
      await this.runJob(job);
    }
  }

  async runJob(job) {
    const p = job.payload;
    let outcome;
    try {
      const settings = await this.d.getSettings();
      const token = await this.d.getToken();
      if (!isRepoConfigured(settings) || !token) {
        throw new SyncError(STATUS.NOT_CONFIGURED, 'Configure o repositório e o token nas opções da extensão.');
      }
      await this.report(STATUS.SYNCING, { problem: problemOf(p) });
      const client = this.d.makeClient(token);
      const result = await syncSolution(client, settings, p);
      outcome = { ok: true, result };
    } catch (err) {
      outcome = { ok: false, error: toSyncError(err) };
    }

    await this.locked(async () => {
      const queue = await this.readQueue();
      const idx = queue.findIndex((j) => j.id === job.id);
      if (outcome.ok) {
        if (idx >= 0) queue.splice(idx, 1);
        await this.writeQueue(queue);
        const history = await this.d.store.get(KEYS.HISTORY, {});
        history[job.id] = { path: outcome.result.path, action: outcome.result.action, at: this.d.now(), slug: p.slug };
        const ids = Object.keys(history);
        if (ids.length > LIMITS.HISTORY_MAX) {
          ids.sort((a, b) => history[a].at - history[b].at)
            .slice(0, ids.length - LIMITS.HISTORY_MAX)
            .forEach((k) => delete history[k]);
        }
        await this.d.store.set(KEYS.HISTORY, history);
        if (outcome.result.action !== 'skipped_exists') {
          await this.d.store.set(KEYS.LAST_SYNCED, {
            ...problemOf(p), path: outcome.result.path, htmlUrl: outcome.result.htmlUrl,
            action: outcome.result.action, submissionId: job.id, at: this.d.now()
          });
        }
        const op = await this.report(outcome.result.status, {
          problem: problemOf(p), path: outcome.result.path, htmlUrl: outcome.result.htmlUrl, action: outcome.result.action
        });
        this.d.notify(job, op);
        return;
      }

      const e = outcome.error;
      log.warn(`Falha ao sincronizar submissão ${job.id}: ${e.status} ${e.message}`);
      if (idx < 0) return;
      const current = queue[idx];
      current.lastStatus = e.status;
      let op;
      if (e.retryable && current.attempts < LIMITS.MAX_ATTEMPTS) {
        const delay = Math.max(e.retryAfterMs || 0, backoffDelay(current.attempts));
        current.state = 'pending';
        current.nextAttemptAt = this.d.now() + delay;
        await this.writeQueue(queue);
        const status = e.status === STATUS.RATE_LIMITED ? STATUS.RATE_LIMITED : STATUS.QUEUED_RETRY;
        op = await this.report(status, {
          problem: problemOf(p), message: `${e.message} Nova tentativa em ${Math.ceil(delay / 1000)}s.`,
          cause: e.status, retryAt: current.nextAttemptAt
        });
      } else if (BLOCKING.has(e.status) || e.retryable) {
        current.state = 'blocked';
        await this.writeQueue(queue);
        op = await this.report(e.status, { problem: problemOf(p), message: `${e.message} A solução ficou na fila.` });
      } else {
        queue.splice(idx, 1);
        await this.writeQueue(queue);
        op = await this.report(e.status, { problem: problemOf(p), message: e.message });
      }
      this.d.notify(job, op);
    });
  }
}
