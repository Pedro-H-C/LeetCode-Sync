// Content script (mundo isolado) do leetcode.com.
// Responsabilidades: ouvir os eventos do page-hook, confirmar a submissão na API
// do LeetCode e repassar ao service worker somente soluções Accepted.
// Não acessa o token nem o chrome.storage.
(function () {
  'use strict';
  if (globalThis.__leetcodeSyncContent) return;
  globalThis.__leetcodeSyncContent = true;

  const HOOK_SOURCE = 'leetcode-sync-hook';
  const ORIGIN = location.origin;
  const CHECK_FALLBACK_DELAY_MS = 12_000;
  const CHECK_POLL_INTERVAL_MS = 2_500;
  const CHECK_POLL_MAX = 40;

  const client = globalThis.LeetCodeSyncClient.createClient();
  const { LeetCodeError } = globalThis.LeetCodeSyncClient;
  const toast = (...a) => { try { globalThis.LeetCodeSyncToast.show(...a); } catch { /* ignore */ } };

  /** submissionId -> { slug, typedCode, lang, at, checked } */
  const pending = new Map();
  /** submissionIds já tratados nesta aba (o service worker também deduplica). */
  const handled = new Set();

  const TEXT = {
    success: ['ok', 'Sincronizado com sucesso'],
    unchanged: ['ok', 'Já estava atualizado no GitHub'],
    duplicate: ['ok', 'Submissão já sincronizada'],
    skipped_exists: ['warn', 'Arquivo já existe (sobrescrita desativada)'],
    queued_retry: ['warn', 'Nova tentativa agendada'],
    rate_limited: ['warn', 'Limite do GitHub atingido'],
    auth_error: ['error', 'Erro de autenticação'],
    permission_error: ['error', 'Sem permissão no repositório'],
    network_error: ['error', 'Erro de conexão'],
    repo_not_found: ['error', 'Repositório não encontrado'],
    branch_not_found: ['error', 'Branch não encontrada'],
    not_configured: ['error', 'Repositório não configurado'],
    code_not_found: ['error', 'Código não encontrado'],
    not_accepted: ['warn', 'Solução não aceita'],
    auto_sync_off: ['warn', 'Sincronização automática desativada'],
    error: ['error', 'Erro']
  };

  function problemSlugFromUrl() {
    const m = /^\/problems\/([a-z0-9-]+)/.exec(location.pathname);
    return m ? m[1] : null;
  }

  function sendToWorker(message) {
    return chrome.runtime.sendMessage(message).catch(() => ({ ok: false, status: 'error', message: 'Extensão indisponível (recarregue a página).' }));
  }

  async function processAccepted(hint, trigger) {
    toast('progress', 'Accepted detectado', 'Confirmando a submissão e sincronizando…');
    let payload;
    try {
      payload = await client.buildVerifiedPayload(hint);
    } catch (err) {
      const status = err instanceof LeetCodeError ? err.status : 'code_not_found';
      const st = status === 'not_accepted' ? 'not_accepted' : 'code_not_found';
      await sendToWorker({ type: 'SUBMISSION_STATUS', status: st, message: err.message, problem: { slug: hint.slug } });
      toast(TEXT[st][0], TEXT[st][1], err.message);
      return { ok: false, status: st, message: err.message };
    }
    const res = await sendToWorker({ type: 'ENQUEUE_SUBMISSION', trigger, payload });
    if (res && res.status === 'auto_sync_off') toast('warn', TEXT.auto_sync_off[1], 'Use "Sincronizar agora" no popup da extensão.');
    else if (res && res.status === 'duplicate') { /* o service worker envia SYNC_RESULT */ }
    else if (res && res.queued) toast('progress', 'Sincronizando…', `${payload.frontendId}. ${payload.title}`);
    return res;
  }

  async function onCheck(submissionId, check) {
    if (handled.has(submissionId)) return;
    const info = pending.get(submissionId) || {};
    const slug = info.slug || problemSlugFromUrl();
    if (!slug) return;
    handled.add(submissionId);
    pending.delete(submissionId);

    if (Number(check.statusCode ?? check.status_code) !== 10) {
      const msg = check.statusMsg || check.status_msg || 'Não aceito';
      await sendToWorker({ type: 'SUBMISSION_STATUS', status: 'not_accepted', message: `Resultado: ${msg}. Nada foi enviado ao GitHub.`, problem: { slug } });
      toast('warn', 'Solução não aceita', `Resultado: ${msg}. Nada foi enviado ao GitHub.`);
      return;
    }
    await processAccepted({
      submissionId,
      slug,
      typedCode: info.typedCode || null,
      lang: check.lang || info.lang || null,
      check: { state: 'SUCCESS', status_code: 10, lang: check.lang, status_runtime: check.runtime, status_memory: check.memory }
    }, 'auto');
  }

  // Plano B: se o hook não vir o resultado (ex.: o site mudou a forma de
  // consultar), consultamos o endpoint de check nós mesmos.
  async function fallbackPoll(submissionId) {
    for (let i = 0; i < CHECK_POLL_MAX; i++) {
      if (handled.has(submissionId)) return;
      try {
        const json = await client.getCheck(submissionId);
        if (json && json.state === 'SUCCESS') {
          await onCheck(submissionId, {
            statusCode: json.status_code, statusMsg: json.status_msg, lang: json.lang,
            runtime: json.status_runtime, memory: json.status_memory
          });
          return;
        }
      } catch { /* tenta de novo */ }
      await new Promise((r) => setTimeout(r, CHECK_POLL_INTERVAL_MS));
    }
  }

  window.addEventListener('message', (ev) => {
    if (ev.source !== window || ev.origin !== ORIGIN) return;
    const d = ev.data;
    if (!d || d.source !== HOOK_SOURCE || typeof d.type !== 'string') return;

    if (d.type === 'SUBMIT' && /^\d+$/.test(String(d.submissionId))) {
      const id = String(d.submissionId);
      if (handled.has(id)) return;
      pending.set(id, {
        slug: typeof d.slug === 'string' ? d.slug : null,
        typedCode: typeof d.typedCode === 'string' ? d.typedCode : null,
        lang: typeof d.lang === 'string' ? d.lang : null,
        at: Date.now()
      });
      setTimeout(() => { if (!handled.has(id)) fallbackPoll(id); }, CHECK_FALLBACK_DELAY_MS);
    } else if (d.type === 'CHECK' && /^\d+$/.test(String(d.submissionId))) {
      const id = String(d.submissionId);
      // Só tratamos resultados de submissões feitas nesta aba (evita reenviar
      // submissões antigas abertas na lista de submissões).
      if (!pending.has(id)) return;
      onCheck(id, d);
    }
  });

  // ---------- informações para o popup ----------
  function askEditorLanguage() {
    return new Promise((resolve) => {
      const nonce = Math.random().toString(36).slice(2);
      const timer = setTimeout(() => { window.removeEventListener('message', handler); resolve(null); }, 400);
      function handler(ev) {
        const d = ev.data;
        if (ev.source !== window || !d || d.source !== HOOK_SOURCE || d.type !== 'EDITOR_INFO' || d.nonce !== nonce) return;
        clearTimeout(timer);
        window.removeEventListener('message', handler);
        resolve(typeof d.language === 'string' ? d.language : null);
      }
      window.addEventListener('message', handler);
      window.postMessage({ source: 'leetcode-sync-content', type: 'GET_EDITOR_INFO', nonce }, ORIGIN);
    });
  }

  function storedLanguage() {
    try {
      const raw = localStorage.getItem('global_lang');
      return raw ? JSON.parse(raw) : null;
    } catch { return null; }
  }

  async function manualSync() {
    const slug = problemSlugFromUrl();
    if (!slug) return { ok: false, status: 'code_not_found', message: 'Abra a página de um problema do LeetCode.' };
    let id;
    try {
      id = await client.findLatestAccepted(slug);
    } catch {
      return { ok: false, status: 'code_not_found', message: 'Não foi possível ler suas submissões. Você está logado no LeetCode?' };
    }
    if (!id) return { ok: false, status: 'not_accepted', message: 'Nenhuma submissão Accepted encontrada para este problema.' };
    handled.add(id);
    const res = await processAccepted({ submissionId: id, slug, typedCode: null, lang: null, check: null }, 'manual');
    return res && res.queued ? { ok: true, status: 'syncing', message: 'Enviado para a fila de sincronização.' } : res;
  }

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (sender.id !== chrome.runtime.id || !msg) return false;
    if (msg.type === 'GET_PAGE_INFO') {
      askEditorLanguage().then((editorLanguage) => sendResponse({
        isProblemPage: Boolean(problemSlugFromUrl()),
        slug: problemSlugFromUrl(),
        editorLanguage,
        storedLanguage: storedLanguage()
      }));
      return true;
    }
    if (msg.type === 'MANUAL_SYNC') {
      manualSync().then(sendResponse, () => sendResponse({ ok: false, status: 'error', message: 'Falha na sincronização manual.' }));
      return true;
    }
    if (msg.type === 'SYNC_RESULT' && msg.operation) {
      const op = msg.operation;
      const [kind, title] = TEXT[op.status] || ['neutral', 'Atualização'];
      const p = op.problem || {};
      const label = p.frontendId ? `${p.frontendId}. ${p.title}` : (p.title || '');
      toast(kind, title, [label, op.status === 'success' ? op.path : op.message].filter(Boolean).join(' — '), op.htmlUrl);
      return false;
    }
    return false;
  });
})();
