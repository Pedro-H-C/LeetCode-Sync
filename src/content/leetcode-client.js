// Cliente da API do LeetCode (roda no content script, mundo isolado).
// Usa a sessão do próprio usuário no leetcode.com (mesma origem), sem enviar nada
// a terceiros. Não conhece nada do GitHub.
//
// Fonte da verdade: a submissão registrada no LeetCode (GraphQL
// `submissionDetails`). Só é considerado Accepted o que o LeetCode diz que é
// Accepted (statusCode 10), e o código enviado é o código guardado nessa
// submissão, não o conteúdo atual do editor.
(function (root) {
  'use strict';

  const ACCEPTED = 10;

  const Q_SUBMISSION = `query submissionDetails($submissionId: Int!) {
  submissionDetails(submissionId: $submissionId) {
    code
    statusCode
    runtimeDisplay
    memoryDisplay
    timestamp
    lang { name verboseName }
    question { questionId titleSlug }
  }
}`;

  const Q_QUESTION = `query questionTitle($titleSlug: String!) {
  question(titleSlug: $titleSlug) { questionId questionFrontendId title titleSlug }
}`;

  const Q_SUBMISSION_LIST = `query submissionList($offset: Int!, $limit: Int!, $lastKey: String, $questionSlug: String!) {
  questionSubmissionList(offset: $offset, limit: $limit, lastKey: $lastKey, questionSlug: $questionSlug) {
    lastKey
    hasNext
    submissions { id statusDisplay lang timestamp }
  }
}`;

  class LeetCodeError extends Error {
    constructor(status, message) {
      super(message);
      this.name = 'LeetCodeError';
      this.status = status; // not_accepted | code_not_found | error
    }
  }

  const normalizeNewlines = (s) => String(s).replace(/\r\n/g, '\n');

  function createClient({ fetchImpl, origin, getCsrfToken } = {}) {
    const doFetch = fetchImpl || ((...a) => fetch(...a));
    const base = origin || (typeof location !== 'undefined' ? location.origin : 'https://leetcode.com');
    const csrf = getCsrfToken || (() => {
      const m = typeof document !== 'undefined' && document.cookie.match(/(?:^|;\s*)csrftoken=([^;]+)/);
      return m ? decodeURIComponent(m[1]) : '';
    });

    async function graphql(operationName, query, variables) {
      const res = await doFetch(`${base}/graphql/`, {
        method: 'POST',
        credentials: 'include',
        headers: { 'content-type': 'application/json', 'x-csrftoken': csrf() },
        body: JSON.stringify({ operationName, query, variables })
      });
      if (!res.ok) throw new LeetCodeError('error', `LeetCode GraphQL HTTP ${res.status}`);
      const json = await res.json();
      if (json.errors && json.errors.length) throw new LeetCodeError('error', 'LeetCode GraphQL retornou erro.');
      return json.data || {};
    }

    async function getSubmissionDetails(submissionId) {
      const id = Number(submissionId);
      if (!Number.isSafeInteger(id) || id <= 0) throw new LeetCodeError('code_not_found', 'ID de submissão inválido.');
      const data = await graphql('submissionDetails', Q_SUBMISSION, { submissionId: id });
      const d = data.submissionDetails;
      if (!d) return null;
      return {
        code: typeof d.code === 'string' ? d.code : null,
        statusCode: Number(d.statusCode),
        runtime: d.runtimeDisplay || null,
        memory: d.memoryDisplay || null,
        timestamp: d.timestamp || null,
        lang: d.lang ? d.lang.name : null,
        langLabel: d.lang ? d.lang.verboseName : null,
        slug: d.question ? d.question.titleSlug : null
      };
    }

    async function getQuestion(slug) {
      const data = await graphql('questionTitle', Q_QUESTION, { titleSlug: slug });
      const q = data.question;
      if (!q) return null;
      return { frontendId: q.questionFrontendId, title: q.title, slug: q.titleSlug, questionId: q.questionId };
    }

    async function getCheck(submissionId) {
      const res = await doFetch(`${base}/submissions/detail/${encodeURIComponent(submissionId)}/check/`, {
        credentials: 'include'
      });
      if (!res.ok) throw new LeetCodeError('error', `Check HTTP ${res.status}`);
      return res.json();
    }

    /** ID da submissão Accepted mais recente do usuário para o problema (ou null). */
    async function findLatestAccepted(slug) {
      const data = await graphql('submissionList', Q_SUBMISSION_LIST, { offset: 0, limit: 20, lastKey: null, questionSlug: slug });
      const list = (data.questionSubmissionList && data.questionSubmissionList.submissions) || [];
      const accepted = list
        .filter((s) => s.statusDisplay === 'Accepted')
        .sort((a, b) => Number(b.timestamp) - Number(a.timestamp))[0];
      return accepted ? String(accepted.id) : null;
    }

    /**
     * Monta os dados que vão ao service worker, depois de confirmar no LeetCode
     * que a submissão foi Accepted.
     * hint = { submissionId, slug, typedCode, lang, check }
     */
    async function buildVerifiedPayload(hint) {
      const submissionId = String(hint.submissionId || '');
      if (!/^\d+$/.test(submissionId)) throw new LeetCodeError('code_not_found', 'ID de submissão inválido.');

      let details = null;
      try { details = await getSubmissionDetails(submissionId); } catch { details = null; }

      let code;
      let lang;
      let langLabel = null;
      let slug;
      let runtime = null;
      let memory = null;
      let source;

      if (details && details.code) {
        if (details.statusCode !== ACCEPTED) {
          throw new LeetCodeError('not_accepted', 'O LeetCode não registra esta submissão como Accepted.');
        }
        code = details.code;
        lang = details.lang;
        langLabel = details.langLabel;
        slug = details.slug || hint.slug;
        runtime = details.runtime;
        memory = details.memory;
        source = 'leetcode-submission';
        if (hint.typedCode && normalizeNewlines(hint.typedCode) !== normalizeNewlines(code)) {
          // Usa o código armazenado pelo LeetCode (foi ele que recebeu Accepted).
          source = 'leetcode-submission (difere do editor)';
        }
      } else {
        // Plano B: o GraphQL mudou/falhou. Confirma o veredito no endpoint de
        // check e usa o corpo exato da requisição de submit capturada.
        let check = hint.check && hint.check.state === 'SUCCESS' ? hint.check : null;
        if (!check) {
          try { check = await getCheck(submissionId); } catch { check = null; }
        }
        if (!check || check.state !== 'SUCCESS') {
          throw new LeetCodeError('code_not_found', 'Não foi possível confirmar o resultado da submissão.');
        }
        if (Number(check.status_code) !== ACCEPTED) {
          throw new LeetCodeError('not_accepted', `Resultado: ${check.status_msg || 'não aceito'}.`);
        }
        if (!hint.typedCode) {
          throw new LeetCodeError('code_not_found', 'Código submetido não encontrado. Use "Sincronizar agora".');
        }
        code = hint.typedCode;
        lang = check.lang || hint.lang;
        slug = hint.slug;
        runtime = check.status_runtime || null;
        memory = check.status_memory || null;
        source = 'submit-request';
      }

      if (!slug || !lang) throw new LeetCodeError('code_not_found', 'Problema ou linguagem não identificados.');

      let question = null;
      try { question = await getQuestion(slug); } catch { question = null; }
      if (!question || !question.frontendId) {
        throw new LeetCodeError('error', 'Não foi possível obter o número do problema no LeetCode.');
      }

      return {
        submissionId,
        accepted: true,
        statusCode: ACCEPTED,
        slug: question.slug || slug,
        title: question.title,
        frontendId: String(question.frontendId),
        lang,
        langLabel: langLabel || lang,
        code,
        runtime,
        memory,
        source,
        capturedAt: Date.now()
      };
    }

    return { graphql, getSubmissionDetails, getQuestion, getCheck, findLatestAccepted, buildVerifiedPayload };
  }

  root.LeetCodeSyncClient = { createClient, LeetCodeError, ACCEPTED };
})(typeof globalThis !== 'undefined' ? globalThis : this);
