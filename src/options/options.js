// Página de configurações. O token é escrito no storage e nunca lido de volta
// para a interface: só mostramos se existe ou não.
import { MSG, DEFAULT_SETTINGS } from '../shared/constants.js';
import { getSettings, saveSettings, hasToken, setToken } from '../shared/storage.js';
import { checkTokenFormat, validateOwner, validateRepo, validateBranch } from '../shared/validation.js';
import { listLanguages } from '../shared/languages.js';
import { buildSolutionPath } from '../shared/paths.js';

const $ = (id) => document.getElementById(id);
const send = (msg) => chrome.runtime.sendMessage(msg).catch(() => null);
const languages = listLanguages();

function message(kind, text) {
  const el = $('msg');
  el.className = `msg ${kind}`;
  el.textContent = text;
}

function buildFolderInputs(overrides) {
  const box = $('folders');
  box.textContent = '';
  for (const lang of languages) {
    const label = document.createElement('label');
    label.textContent = lang.label;
    const input = document.createElement('input');
    input.dataset.lang = lang.id;
    input.placeholder = lang.folder;
    input.value = overrides[lang.id] || '';
    input.spellcheck = false;
    input.addEventListener('input', updateExample);
    label.append(input);
    box.append(label);
  }
}

function buildLanguageSelect(selected) {
  const sel = $('defaultLanguage');
  sel.textContent = '';
  for (const lang of languages) {
    const opt = document.createElement('option');
    opt.value = lang.id;
    opt.textContent = lang.label;
    opt.selected = lang.id === selected;
    sel.append(opt);
  }
}

function readForm() {
  const folderOverrides = {};
  for (const input of $('folders').querySelectorAll('input[data-lang]')) {
    if (input.value.trim()) folderOverrides[input.dataset.lang] = input.value.trim();
  }
  return {
    owner: $('owner').value.trim(),
    repo: $('repo').value.trim(),
    branch: $('branch').value.trim() || 'main',
    rootDir: $('rootDir').value.trim(),
    autoSync: $('autoSync').checked,
    overwrite: $('overwrite').checked,
    createReadmes: $('createReadmes').checked,
    defaultLanguage: $('defaultLanguage').value,
    folderOverrides
  };
}

function updateExample() {
  try {
    const s = readForm();
    const lang = s.defaultLanguage || 'python3';
    $('example').textContent = buildSolutionPath({ frontendId: '1', slug: 'two-sum', lang }, s).path;
  } catch {
    $('example').textContent = '—';
  }
}

async function renderTokenState() {
  const has = await hasToken();
  $('tokenState').textContent = has ? 'Token salvo (oculto)' : 'Nenhum token salvo';
  $('tokenDot').className = `dot ${has ? 'ok' : 'error'}`;
  $('removeToken').disabled = !has;
  const s = await getSettings();
  const ok = has && s.owner && s.repo;
  $('conn').className = `pill k-${ok ? 'ok' : 'error'}`;
  $('connText').textContent = ok ? `${s.owner}/${s.repo}` : 'Não configurado';
}

async function load() {
  const s = await getSettings();
  $('owner').value = s.owner;
  $('repo').value = s.repo;
  $('branch').value = s.branch || DEFAULT_SETTINGS.branch;
  $('rootDir').value = s.rootDir;
  $('autoSync').checked = s.autoSync;
  $('overwrite').checked = s.overwrite;
  $('createReadmes').checked = s.createReadmes;
  buildLanguageSelect(s.defaultLanguage);
  buildFolderInputs(s.folderOverrides);
  updateExample();
  await renderTokenState();
}

function markInvalid(id, invalid) {
  $(id).classList.toggle('invalid', invalid);
}

$('form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const data = readForm();
  const errors = [];
  markInvalid('owner', !validateOwner(data.owner));
  markInvalid('repo', !validateRepo(data.repo));
  markInvalid('branch', !validateBranch(data.branch));
  if (!validateOwner(data.owner)) errors.push('usuário do GitHub inválido');
  if (!validateRepo(data.repo)) errors.push('nome de repositório inválido');
  if (!validateBranch(data.branch)) errors.push('branch inválida');

  const tokenInput = $('token');
  let tokenToSave = null;
  if (tokenInput.value.trim()) {
    const check = checkTokenFormat(tokenInput.value);
    markInvalid('token', !check.ok);
    if (!check.ok) errors.push(check.reason);
    else tokenToSave = check.token;
  } else {
    markInvalid('token', false);
  }

  if (errors.length) return message('error', `Corrija: ${errors.join('; ')}.`);

  const result = await saveSettings(data);
  if (!result.ok) return message('error', result.errors.join(' '));
  if (tokenToSave) {
    await setToken(tokenToSave);
    tokenInput.value = ''; // não mantém o token na página
  }
  await renderTokenState();
  message('ok', 'Configurações salvas. Testando conexão…');
  await runTest();
});

async function runTest() {
  const res = await send({ type: MSG.TEST_CONNECTION });
  if (!res) return message('error', 'Extensão indisponível.');
  if (res.ok) {
    const warn = (res.warnings || []).join(' ');
    message(warn ? 'warn' : 'ok', `✓ ${res.message}${warn ? ` ${warn}` : ''}`);
  } else {
    message('error', `✕ ${res.message}`);
  }
}

$('test').addEventListener('click', async () => {
  message('', 'Testando conexão…');
  await runTest();
});

$('removeToken').addEventListener('click', async () => {
  if (!confirm('Apagar o token salvo neste navegador? Para revogá-lo de vez, apague-o também no GitHub.')) return;
  await send({ type: MSG.DISCONNECT });
  await renderTokenState();
  message('ok', 'Token apagado deste navegador. Lembre-se de revogá-lo no GitHub se não for mais usá-lo.');
});

$('clearAll').addEventListener('click', async () => {
  if (!confirm('Apagar token, configurações, fila e histórico desta extensão?')) return;
  await send({ type: MSG.CLEAR_ALL });
  await load();
  message('ok', 'Todos os dados da extensão foram apagados.');
});

for (const id of ['owner', 'repo', 'branch', 'rootDir', 'defaultLanguage']) {
  $(id).addEventListener('input', updateExample);
}

load();
