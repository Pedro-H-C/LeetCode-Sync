// Cliente mínimo da GitHub REST API. Não conhece nada do LeetCode.
// O token só é usado no cabeçalho Authorization das chamadas a api.github.com.
import { encodeRepoPath } from '../shared/paths.js';
import { redact } from '../shared/logger.js';
import { LIMITS } from '../shared/constants.js';

const API = 'https://api.github.com';

export class GitHubError extends Error {
  /**
   * kind: auth | permission | not_found | rate_limit | conflict | validation |
   *       server | network | timeout | empty_repo
   */
  constructor(kind, message, { status = 0, retryAfterMs = 0 } = {}) {
    super(redact(message));
    this.name = 'GitHubError';
    this.kind = kind;
    this.status = status;
    this.retryAfterMs = retryAfterMs;
  }

  get retryable() {
    return ['rate_limit', 'server', 'network', 'timeout', 'conflict'].includes(this.kind);
  }
}

function rateLimitDelay(headers, now) {
  const retryAfter = Number(headers.get('retry-after'));
  if (Number.isFinite(retryAfter) && retryAfter > 0) return retryAfter * 1000;
  const reset = Number(headers.get('x-ratelimit-reset'));
  if (Number.isFinite(reset) && reset > 0) return Math.max(1000, reset * 1000 - now + 1000);
  return 60_000;
}

export function classifyResponse(status, headers, body, now = Date.now()) {
  const message = (body && typeof body.message === 'string' ? body.message : `HTTP ${status}`).slice(0, 300);
  const remaining = headers.get('x-ratelimit-remaining');
  const looksRateLimited = status === 429 || remaining === '0' || headers.has('retry-after') || /rate limit/i.test(message);
  if ((status === 403 || status === 429) && looksRateLimited) {
    return new GitHubError('rate_limit', message, { status, retryAfterMs: rateLimitDelay(headers, now) });
  }
  if (status === 401) return new GitHubError('auth', message, { status });
  if (status === 403) return new GitHubError('permission', message, { status });
  if (status === 404) return new GitHubError('not_found', message, { status });
  if (status === 409) {
    if (/empty/i.test(message)) return new GitHubError('empty_repo', message, { status });
    return new GitHubError('conflict', message, { status });
  }
  if (status === 422) {
    // "sha wasn't supplied" / "does not match" => o arquivo mudou entre o GET e o PUT
    if (/sha/i.test(message)) return new GitHubError('conflict', message, { status });
    return new GitHubError('validation', message, { status });
  }
  if (status >= 500) return new GitHubError('server', message, { status, retryAfterMs: 0 });
  return new GitHubError('validation', message, { status });
}

export class GitHubClient {
  /**
   * @param {string} token Fine-grained PAT
   * @param {{fetchImpl?: typeof fetch, timeoutMs?: number}} opts
   */
  constructor(token, { fetchImpl, timeoutMs = LIMITS.FETCH_TIMEOUT_MS } = {}) {
    if (!token) throw new GitHubError('auth', 'Token não configurado.');
    // Campo privado: não aparece em JSON.stringify nem em inspeções casuais.
    this.#token = token;
    this.fetchImpl = fetchImpl || ((...a) => fetch(...a));
    this.timeoutMs = timeoutMs;
  }

  #token;

  async request(method, path, body) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    let res;
    try {
      res = await this.fetchImpl(`${API}${path}`, {
        method,
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${this.#token}`,
          'X-GitHub-Api-Version': '2022-11-28',
          ...(body ? { 'Content-Type': 'application/json' } : {})
        },
        body: body ? JSON.stringify(body) : undefined,
        cache: 'no-store',
        credentials: 'omit',
        // Repositórios renomeados redirecionam dentro de api.github.com; a CSP
        // (connect-src) impede qualquer redirecionamento para outro host.
        redirect: 'follow',
        referrerPolicy: 'no-referrer',
        signal: controller.signal
      });
    } catch (err) {
      if (err && err.name === 'AbortError') throw new GitHubError('timeout', 'Tempo esgotado ao falar com o GitHub.');
      throw new GitHubError('network', 'Não foi possível conectar ao GitHub.');
    } finally {
      clearTimeout(timer);
    }
    let data = null;
    const text = await res.text().catch(() => '');
    if (text) {
      try { data = JSON.parse(text); } catch { data = null; }
    }
    if (!res.ok) throw classifyResponse(res.status, res.headers, data);
    return data;
  }

  repoPath(owner, repo) {
    return `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;
  }

  getRepo(owner, repo) {
    return this.request('GET', this.repoPath(owner, repo));
  }

  getBranch(owner, repo, branch) {
    return this.request('GET', `${this.repoPath(owner, repo)}/branches/${encodeURIComponent(branch)}`);
  }

  async listBranches(owner, repo) {
    return this.request('GET', `${this.repoPath(owner, repo)}/branches?per_page=1`);
  }

  /** Retorna {sha, size} ou null se o arquivo não existir. */
  async getFile(owner, repo, path, branch) {
    const ref = branch ? `?ref=${encodeURIComponent(branch)}` : '';
    try {
      const data = await this.request('GET', `${this.repoPath(owner, repo)}/contents/${encodeRepoPath(path)}${ref}`);
      if (Array.isArray(data) || !data || data.type !== 'file') {
        throw new GitHubError('validation', `O caminho ${path} existe mas não é um arquivo.`);
      }
      return { sha: data.sha, size: data.size };
    } catch (err) {
      if (err instanceof GitHubError && err.kind === 'not_found') return null;
      throw err;
    }
  }

  /** Cria ou atualiza um arquivo (PUT /repos/{owner}/{repo}/contents/{path}). */
  putFile(owner, repo, path, { message, contentBase64, branch, sha }) {
    const body = { message, content: contentBase64 };
    if (branch) body.branch = branch;
    if (sha) body.sha = sha;
    return this.request('PUT', `${this.repoPath(owner, repo)}/contents/${encodeRepoPath(path)}`, body);
  }
}
