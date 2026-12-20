// Service worker (Manifest V3): recebe submissões verificadas do content script,
// mantém a fila e conversa com o GitHub. Nenhuma lógica do LeetCode aqui.
import { MSG, STATUS, STATUS_TEXT, STATUS_KIND } from '../shared/constants.js';
import {
  KEYS, getSettings, getToken, hasToken, removeToken, getValue, setValue,
  isRepoConfigured, clearAll, restrictStorageAccess
} from '../shared/storage.js';
import { GitHubClient, GitHubError } from './github-api.js';
import { SyncQueue } from './sync-queue.js';
import { toSyncError } from './sync-service.js';
import { log } from '../shared/logger.js';

const ALARM = 'leetcode-sync-retry';
const LEETCODE_ORIGIN = 'https://leetcode.com';

restrictStorageAccess();

// ---------- badge ----------
const BADGE = {
  progress: { text: '…', color: '#d29922' },
  ok: { text: '✓', color: '#2ea043' },
  warn: { text: '!', color: '#d29922' },
  error: { text: '✕', color: '#da3633' },
  neutral: { text: '', color: '#57606a' }
};

async function setBadge(status) {
  const b = BADGE[STATUS_KIND[status] || 'neutral'];
  try {
    await chrome.action.setBadgeBackgroundColor({ color: b.color });
    await chrome.action.setBadgeText({ text: b.text });
  } catch { /* ignorado */ }
}

// ---------- fila ----------
const queue = new SyncQueue({
  store: { get: getValue, set: setValue },
  getSettings,
  getToken,
  makeClient: (token) => new GitHubClient(token),
  schedule: async (when) => {
    if (when == null) {
      await chrome.alarms.clear(ALARM);
    } else {
      // O Chrome aplica um mínimo de ~30 s para alarmes.
      await chrome.alarms.create(ALARM, { when: Math.max(when, Date.now() + 30_000) });
    }
  },
  report: (op) => setBadge(op.status),
  notify: (job, op) => {
    if (job && Number.isInteger(job.tabId)) {
      chrome.tabs.sendMessage(job.tabId, { type: MSG.SYNC_RESULT, operation: op }).catch(() => {});
    }
  }
});

// A recuperação roda uma única vez por vida do service worker: chamá-la de novo
// poderia devolver à fila um job que está sendo enviado neste momento.
let recovered = null;
async function boot() {
  if (!recovered) recovered = queue.recover();
  await recovered;
  await queue.process();
}

chrome.runtime.onStartup.addListener(() => { boot().catch((e) => log.error(e)); });
chrome.runtime.onInstalled.addListener((details) => {
  boot().catch((e) => log.error(e));
  if (details.reason === 'install') chrome.runtime.openOptionsPage().catch(() => {});
});
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === ALARM) queue.process().catch((e) => log.error(e));
});
// O service worker pode ser reiniciado a qualquer momento: retoma a fila.
boot().catch((e) => log.error(e));

// Ao salvar token/configurações, jobs bloqueados voltam a ser tentados.
chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName !== 'local') return;
  const tokenAdded = changes[KEYS.TOKEN] && changes[KEYS.TOKEN].newValue;
  if (tokenAdded || changes[KEYS.SETTINGS]) {
    queue.unblock().then((n) => (n ? queue.process() : null)).catch((e) => log.error(e));
  }
});

// ---------- teste de conexão ----------
async function testConnection() {
  const settings = await getSettings();
  const token = await getToken();
  if (!isRepoConfigured(settings)) return { ok: false, status: STATUS.NOT_CONFIGURED, message: 'Informe usuário e repositório.' };
  if (!token) return { ok: false, status: STATUS.NOT_CONFIGURED, message: 'Nenhum token salvo.' };
  const client = new GitHubClient(token);
  try {
    let repo;
    try {
      repo = await client.getRepo(settings.owner, settings.repo);
    } catch (e) {
      if (e instanceof GitHubError && e.kind === 'not_found') {
        return { ok: false, status: STATUS.REPO_NOT_FOUND, message: `Repositório ${settings.owner}/${settings.repo} não encontrado ou fora do escopo do token.` };
      }
      throw e;
    }
    const warnings = [];
    if (repo.private === false) warnings.push('O repositório é público: suas soluções ficarão visíveis para todos.');
    let branchOk = true;
    try {
      await client.getBranch(settings.owner, settings.repo, settings.branch);
    } catch (e) {
      if (!(e instanceof GitHubError) || e.kind !== 'not_found') throw e;
      branchOk = false;
      const branches = await client.listBranches(settings.owner, settings.repo).catch(() => null);
      if (Array.isArray(branches) && branches.length === 0 && repo.default_branch === settings.branch) {
        warnings.push('Repositório vazio: o primeiro envio criará a branch padrão.');
        branchOk = true;
      }
    }
    if (!branchOk) {
      return { ok: false, status: STATUS.BRANCH_NOT_FOUND, message: `A branch "${settings.branch}" não existe (padrão do repositório: "${repo.default_branch}").` };
    }
    return {
      ok: true,
      status: STATUS.SUCCESS,
      message: `Conectado a ${repo.full_name} (branch ${settings.branch}).`,
      warnings,
      repo: { fullName: repo.full_name, private: repo.private, htmlUrl: repo.html_url, defaultBranch: repo.default_branch }
    };
  } catch (e) {
    const se = toSyncError(e);
    return { ok: false, status: se.status, message: se.message };
  }
}

// ---------- mensagens ----------
function isExtensionPage(sender) {
  return sender.id === chrome.runtime.id && typeof sender.url === 'string' &&
    sender.url.startsWith(`chrome-extension://${chrome.runtime.id}/`);
}

function isLeetCodeTab(sender) {
  return sender.id === chrome.runtime.id && sender.tab && typeof sender.url === 'string' &&
    new URL(sender.url).origin === LEETCODE_ORIGIN;
}

async function getState() {
  const settings = await getSettings();
  return {
    configured: isRepoConfigured(settings),
    hasToken: await hasToken(),
    settings, // sem o token
    lastOperation: await getValue(KEYS.LAST_OPERATION, null),
    lastSynced: await getValue(KEYS.LAST_SYNCED, null),
    queue: await queue.summary()
  };
}

async function handleSubmission(msg, sender) {
  const settings = await getSettings();
  const trigger = msg.trigger === 'manual' ? 'manual' : 'auto';
  if (trigger === 'auto' && !settings.autoSync) {
    const op = { status: STATUS.AUTO_SYNC_OFF, message: STATUS_TEXT.auto_sync_off + ': use "Sincronizar agora" no popup.', at: Date.now() };
    await setValue(KEYS.LAST_OPERATION, op);
    await setBadge(op.status);
    return { queued: false, status: op.status, operation: op };
  }
  const res = await queue.enqueue(msg.payload, { trigger, tabId: sender.tab ? sender.tab.id : null });
  if (res.queued) queue.process().catch((e) => log.error(e));
  return res;
}

async function handleSubmissionStatus(msg) {
  // Informativo: submissão não aceita, código não encontrado etc. Nunca dispara envio.
  const allowed = [STATUS.NOT_ACCEPTED, STATUS.CODE_NOT_FOUND];
  if (!allowed.includes(msg.status)) return { ok: false };
  const op = {
    status: msg.status,
    message: String(msg.message || STATUS_TEXT[msg.status]).slice(0, 200),
    problem: msg.problem ? { title: String(msg.problem.title || ''), slug: String(msg.problem.slug || '') } : null,
    at: Date.now()
  };
  await setValue(KEYS.LAST_OPERATION, op);
  await setBadge(op.status);
  return { ok: true };
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || typeof msg.type !== 'string') return false;
  let work = null;

  if (isLeetCodeTab(sender)) {
    if (msg.type === MSG.ENQUEUE_SUBMISSION) work = handleSubmission(msg, sender);
    else if (msg.type === MSG.SUBMISSION_STATUS) work = handleSubmissionStatus(msg);
  } else if (isExtensionPage(sender)) {
    switch (msg.type) {
      case MSG.GET_STATE: work = getState(); break;
      case MSG.TEST_CONNECTION: work = testConnection(); break;
      case MSG.RETRY_QUEUE: work = queue.unblock().then(() => queue.process()).then(() => ({ ok: true })); break;
      case MSG.DISCONNECT:
        work = removeToken().then(async () => {
          const op = { status: STATUS.NOT_CONFIGURED, message: 'Desconectado: token apagado.', at: Date.now() };
          await setValue(KEYS.LAST_OPERATION, op);
          await setBadge(STATUS.IDLE);
          return { ok: true };
        });
        break;
      case MSG.CLEAR_ALL:
        work = clearAll().then(async () => { await chrome.alarms.clear(ALARM); await setBadge(STATUS.IDLE); return { ok: true }; });
        break;
      default: break;
    }
  }

  if (!work) return false;
  work.then(sendResponse, (e) => {
    log.error(e);
    sendResponse({ ok: false, status: STATUS.ERROR, message: 'Erro interno da extensão.' });
  });
  return true; // resposta assíncrona
});
