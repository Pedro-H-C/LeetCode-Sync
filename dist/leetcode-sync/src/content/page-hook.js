// Roda no "MAIN world" da página do LeetCode (mesmo contexto dos scripts do site).
//
// Por que interceptar a rede em vez de ler o editor?
//  - O conteúdo do editor (Monaco) pode mudar depois do Submit; a requisição
//    POST /problems/<slug>/submit/ contém EXATAMENTE o código enviado.
//  - O id da submissão vem na resposta, e o resultado vem de
//    GET /submissions/detail/<id>/check/. Isso não depende de seletores CSS.
//  - O content script ainda confirma tudo na API do LeetCode antes de enviar
//    ao GitHub, então mensagens forjadas nesta página não conseguem empurrar
//    código que não foi Accepted.
//
// Este script NÃO tem acesso a chrome.* nem ao token do GitHub.
(() => {
  'use strict';
  if (window.__leetcodeSyncHooked) return;
  Object.defineProperty(window, '__leetcodeSyncHooked', { value: true });

  const SOURCE = 'leetcode-sync-hook';
  const ORIGIN = location.origin;
  const SUBMIT_RE = /^\/problems\/([a-z0-9-]+)\/submit\/?$/;
  const CHECK_RE = /^\/submissions\/detail\/(\d+)\/check\/?$/;

  const post = (data) => {
    try { window.postMessage({ source: SOURCE, ...data }, ORIGIN); } catch { /* ignore */ }
  };

  const parseUrl = (u) => {
    try { return new URL(u, location.href); } catch { return null; }
  };

  const parseJson = (text) => {
    try { return typeof text === 'string' ? JSON.parse(text) : null; } catch { return null; }
  };

  function onSubmitRequest(slug, bodyText, responseJson) {
    const body = parseJson(bodyText) || {};
    const submissionId = responseJson && (responseJson.submission_id ?? responseJson.submissionId);
    if (!submissionId) return;
    post({
      type: 'SUBMIT',
      slug,
      submissionId: String(submissionId),
      lang: typeof body.lang === 'string' ? body.lang : null,
      questionId: body.question_id != null ? String(body.question_id) : null,
      typedCode: typeof body.typed_code === 'string' ? body.typed_code : null
    });
  }

  function onCheckResponse(submissionId, json) {
    if (!json || json.state !== 'SUCCESS') return; // PENDING/STARTED: ainda julgando
    post({
      type: 'CHECK',
      submissionId: String(submissionId),
      statusCode: Number(json.status_code),
      statusMsg: typeof json.status_msg === 'string' ? json.status_msg : '',
      lang: typeof json.lang === 'string' ? json.lang : null,
      runtime: typeof json.status_runtime === 'string' ? json.status_runtime : null,
      memory: typeof json.status_memory === 'string' ? json.status_memory : null
    });
  }

  function route(method, urlStr, bodyText, getResponseJson) {
    const url = parseUrl(urlStr);
    if (!url || url.origin !== ORIGIN) return;
    const submit = method === 'POST' && SUBMIT_RE.exec(url.pathname);
    const check = !submit && CHECK_RE.exec(url.pathname);
    if (!submit && !check) return;
    getResponseJson().then((json) => {
      if (submit) onSubmitRequest(submit[1], bodyText, json);
      else onCheckResponse(check[1], json);
    }).catch(() => {});
  }

  // ---- fetch ----
  const originalFetch = window.fetch;
  if (typeof originalFetch === 'function') {
    const patched = function (input, init) {
      let watch = null;
      try {
        const isReq = typeof Request !== 'undefined' && input instanceof Request;
        const urlStr = isReq ? input.url : String(input && input.href ? input.href : input);
        const method = String((init && init.method) || (isReq ? input.method : 'GET')).toUpperCase();
        const url = parseUrl(urlStr);
        if (url && url.origin === ORIGIN && (SUBMIT_RE.test(url.pathname) || CHECK_RE.test(url.pathname))) {
          // O corpo de um Request só pode ser lido antes do fetch original consumi-lo.
          const bodyPromise = init && typeof init.body === 'string'
            ? Promise.resolve(init.body)
            : isReq ? input.clone().text().catch(() => '') : Promise.resolve('');
          watch = { urlStr, method, bodyPromise };
        }
      } catch { /* nunca quebrar o site */ }
      const p = originalFetch.apply(this, arguments);
      if (watch) {
        // Clona a resposta ANTES de devolver a promise ao site, senão o site pode
        // consumir o corpo primeiro e o clone falharia.
        const cloned = p.then((res) => res.clone()).catch(() => null);
        watch.bodyPromise.then((bodyText) => {
          route(watch.method, watch.urlStr, bodyText, () => cloned.then((res) => (res ? res.json() : null)));
        }).catch(() => {});
      }
      return p;
    };
    try { Object.defineProperty(patched, 'name', { value: 'fetch' }); } catch { /* ignore */ }
    window.fetch = patched;
  }

  // ---- XMLHttpRequest ----
  const XHR = window.XMLHttpRequest && window.XMLHttpRequest.prototype;
  if (XHR) {
    const open = XHR.open;
    const send = XHR.send;
    XHR.open = function (method, url) {
      try { this.__lcsReq = { method: String(method).toUpperCase(), url: String(url) }; } catch { /* ignore */ }
      return open.apply(this, arguments);
    };
    XHR.send = function (body) {
      try {
        const info = this.__lcsReq;
        if (info) {
          const bodyText = typeof body === 'string' ? body : '';
          this.addEventListener('load', () => {
            route(info.method, info.url, bodyText, async () => {
              if (this.responseType === 'json') return this.response;
              return parseJson(this.responseText);
            });
          });
        }
      } catch { /* ignore */ }
      return send.apply(this, arguments);
    };
  }

  // ---- informações do editor (apenas para exibir a linguagem no popup) ----
  window.addEventListener('message', (ev) => {
    if (ev.source !== window || ev.origin !== ORIGIN) return;
    const d = ev.data;
    if (!d || d.source !== 'leetcode-sync-content' || d.type !== 'GET_EDITOR_INFO') return;
    let language = null;
    try {
      const models = window.monaco && window.monaco.editor && window.monaco.editor.getModels();
      const model = (models || []).find((m) => m.getLanguageId && m.getLanguageId() !== 'plaintext');
      if (model) language = model.getLanguageId();
    } catch { /* ignore */ }
    post({ type: 'EDITOR_INFO', nonce: d.nonce, language });
  });
})();
