// Popup: apenas exibe o estado e dispara ações. Nunca lê nem mostra o token.
import { MSG, STATUS_TEXT, STATUS_KIND } from '../shared/constants.js';
import { KEYS, getSettings, saveSettings } from '../shared/storage.js';
import { getLanguageInfo } from '../shared/languages.js';

const $ = (id) => document.getElementById(id);
let state = null;
let pageInfo = null;
let activeTabId = null;

const send = (msg) => chrome.runtime.sendMessage(msg).catch(() => null);

function timeAgo(ts) {
  if (!ts) return '';
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return 'agora';
  if (s < 3600) return `${Math.floor(s / 60)} min`;
  if (s < 86400) return `${Math.floor(s / 3600)} h`;
  return new Date(ts).toLocaleDateString('pt-BR');
}

function setKind(el, kind) {
  el.className = el.className.replace(/\bk-\w+\b/g, '').trim() + ` k-${kind}`;
}

function showOperation(op) {
  const card = $('opCard');
  if (!op) {
    setKind(card, 'neutral');
    $('opTitle').textContent = STATUS_TEXT.idle;
    $('opMsg').textContent = '';
    $('opTime').textContent = '';
    return;
  }
  setKind(card, STATUS_KIND[op.status] || 'neutral');
  $('opTitle').textContent = STATUS_TEXT[op.status] || op.status;
  const p = op.problem || {};
  const label = p.frontendId ? `${p.frontendId}. ${p.title}` : (p.title || p.slug || '');
  const detail = op.status === 'success' ? op.path : op.message;
  $('opMsg').textContent = [label, detail && detail !== STATUS_TEXT[op.status] ? detail : ''].filter(Boolean).join(' — ');
  $('opTime').textContent = timeAgo(op.at);
}

function showLast(last) {
  const box = $('last');
  box.textContent = '';
  if (!last) { box.textContent = 'Nenhum ainda.'; box.classList.add('muted'); return; }
  box.classList.remove('muted');
  const title = document.createElement(last.htmlUrl ? 'a' : 'div');
  title.className = 'title';
  title.textContent = `${last.frontendId}. ${last.title}`;
  if (last.htmlUrl && /^https:\/\/github\.com\//.test(last.htmlUrl)) {
    title.href = last.htmlUrl;
    title.target = '_blank';
    title.rel = 'noopener noreferrer';
  }
  const meta = document.createElement('div');
  meta.className = 'meta mono';
  meta.textContent = `${last.path} · ${timeAgo(last.at)}`;
  box.append(title, meta);
}

function showConnection() {
  const el = $('conn');
  if (!state.configured) { setKind(el, 'error'); $('connText').textContent = 'Repositório não configurado'; return; }
  if (!state.hasToken) { setKind(el, 'error'); $('connText').textContent = 'Sem token'; return; }
  const op = state.lastOperation;
  if (op && ['auth_error', 'permission_error', 'repo_not_found', 'branch_not_found'].includes(op.status)) {
    setKind(el, 'error'); $('connText').textContent = 'Erro de acesso'; return;
  }
  setKind(el, 'ok');
  $('connText').textContent = 'Conectado';
}

function showLanguage() {
  const raw = (pageInfo && (pageInfo.editorLanguage || pageInfo.storedLanguage)) ||
    (state.lastSynced && state.lastSynced.lang) || state.settings.defaultLanguage;
  // Monaco usa ids como "python"/"cpp"; normalizamos para exibição.
  const info = getLanguageInfo(raw === 'python' && pageInfo && pageInfo.editorLanguage ? 'python3' : raw);
  const suffix = pageInfo && pageInfo.isProblemPage ? '' : ' (padrão)';
  $('lang').textContent = `${info.label}${suffix}`;
  $('lang').title = `Pasta: ${state.settings.folderOverrides[info.id] || info.folder}`;
}

function render() {
  if (!state) return;
  const s = state.settings;
  const repoEl = $('repo');
  if (state.configured) {
    repoEl.textContent = `${s.owner}/${s.repo}`;
    repoEl.href = `https://github.com/${encodeURIComponent(s.owner)}/${encodeURIComponent(s.repo)}`;
  } else {
    repoEl.textContent = 'não configurado';
    repoEl.removeAttribute('href');
  }
  $('branch').textContent = s.branch;
  $('autoSync').checked = s.autoSync;
  showConnection();
  showLanguage();
  showOperation(state.lastOperation);
  showLast(state.lastSynced);

  const q = state.queue || { pending: 0, blocked: 0 };
  const qEl = $('queue');
  qEl.textContent = '';
  if (q.pending || q.blocked) {
    qEl.hidden = false;
    const t = document.createElement('span');
    t.textContent = `Fila: ${q.pending} pendente(s), ${q.blocked} aguardando correção`;
    qEl.append(t);
    if (q.blocked) {
      const b = document.createElement('button');
      b.className = 'btn';
      b.textContent = 'Tentar de novo';
      b.addEventListener('click', async () => { await send({ type: MSG.RETRY_QUEUE }); refresh(); });
      qEl.append(b);
    }
  } else {
    qEl.hidden = true;
  }

  $('syncNow').disabled = !(pageInfo && pageInfo.isProblemPage);
  $('syncNow').title = pageInfo && pageInfo.isProblemPage
    ? 'Envia sua submissão Accepted mais recente deste problema'
    : 'Abra um problema em leetcode.com/problems/...';
  $('disconnect').disabled = !state.hasToken;
}

async function refresh() {
  state = await send({ type: MSG.GET_STATE });
  if (!state) { $('connText').textContent = 'Extensão indisponível'; return; }
  render();
}

async function loadPageInfo() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab) return;
    activeTabId = tab.id;
    // Sem a permissão "tabs" não lemos a URL: o content script só responde em leetcode.com.
    pageInfo = await chrome.tabs.sendMessage(tab.id, { type: MSG.GET_PAGE_INFO });
  } catch {
    pageInfo = null;
  }
}

function flash(status, message) {
  showOperation({ status, message, at: Date.now() });
}

$('syncNow').addEventListener('click', async () => {
  if (!activeTabId) return;
  $('syncNow').disabled = true;
  flash('syncing', 'Buscando sua submissão Accepted mais recente…');
  let res;
  try {
    res = await chrome.tabs.sendMessage(activeTabId, { type: MSG.MANUAL_SYNC });
  } catch {
    res = { ok: false, status: 'code_not_found', message: 'Recarregue a página do LeetCode e tente de novo.' };
  }
  if (res && res.ok === false) flash(res.status || 'error', res.message);
  $('syncNow').disabled = false;
  if (!res || res.ok !== false) refresh();
});

$('test').addEventListener('click', async () => {
  $('test').disabled = true;
  flash('syncing', 'Testando conexão com o GitHub…');
  const res = await send({ type: MSG.TEST_CONNECTION });
  $('test').disabled = false;
  if (!res) return flash('error', 'Extensão indisponível.');
  showOperation({ status: res.ok ? 'success' : res.status, message: [res.message, ...(res.warnings || [])].join(' '), at: Date.now() });
  if (res.ok) {
    $('opTitle').textContent = 'Conexão OK';
    setKind($('conn'), 'ok');
    $('connText').textContent = 'Conectado';
  } else {
    setKind($('conn'), 'error');
    $('connText').textContent = STATUS_TEXT[res.status] ? 'Erro' : 'Falhou';
  }
});

$('config').addEventListener('click', () => chrome.runtime.openOptionsPage());

$('disconnect').addEventListener('click', async () => {
  if (!confirm('Desconectar e apagar o token salvo neste navegador?')) return;
  await send({ type: MSG.DISCONNECT });
  refresh();
});

$('autoSync').addEventListener('change', async (e) => {
  const s = await getSettings();
  await saveSettings({ ...s, autoSync: e.target.checked });
  refresh();
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  if (changes[KEYS.LAST_OPERATION] || changes[KEYS.LAST_SYNCED] || changes[KEYS.QUEUE] || changes[KEYS.SETTINGS] || changes[KEYS.TOKEN]) {
    refresh();
  }
});

(async () => {
  await Promise.all([refresh(), loadPageInfo()]);
  render();
})();
