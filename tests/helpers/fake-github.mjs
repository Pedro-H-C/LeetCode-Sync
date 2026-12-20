// GitHub falso em memória que imita as respostas da REST API usadas pela extensão.
import { createHash } from 'node:crypto';

const blobSha = (text) => {
  const body = Buffer.from(text, 'utf8');
  return createHash('sha1').update(Buffer.concat([Buffer.from(`blob ${body.length}\0`), body])).digest('hex');
};

export function createFakeGitHub({ token = 'github_pat_TEST', owner = 'me', repo = 'leetcode-solutions', branch = 'main', empty = false } = {}) {
  const state = {
    files: new Map(), // path -> content
    commits: [],
    branches: empty ? [] : [branch],
    defaultBranch: branch,
    requests: [],
    failNext: [], // fila de falhas: { type: 'network' | 'status', status, headers, body, match }
    authHeaders: []
  };

  const json = (status, body, headers = {}) => new Response(body === undefined ? '' : JSON.stringify(body), {
    status, headers: { 'content-type': 'application/json', ...headers }
  });

  async function fetchImpl(url, init = {}) {
    const u = new URL(url);
    const method = (init.method || 'GET').toUpperCase();
    state.requests.push(`${method} ${u.pathname}${u.search}`);
    state.authHeaders.push(init.headers && init.headers.Authorization);

    const idx = state.failNext.findIndex((f) => !f.match || f.match(method, u.pathname));
    if (idx >= 0) {
      const f = state.failNext.splice(idx, 1)[0];
      if (f.type === 'network') throw new TypeError('Failed to fetch');
      return json(f.status, f.body || { message: 'fail' }, f.headers || {});
    }

    if (u.origin !== 'https://api.github.com') throw new TypeError('unexpected host');
    if (!init.headers || init.headers.Authorization !== `Bearer ${token}`) {
      return json(401, { message: 'Bad credentials', status: '401' });
    }
    const base = `/repos/${owner}/${repo}`;
    const p = u.pathname;
    if (!p.startsWith(base)) return json(404, { message: 'Not Found' });
    const rest = p.slice(base.length);

    if (rest === '' && method === 'GET') {
      return json(200, { full_name: `${owner}/${repo}`, private: true, default_branch: state.defaultBranch, html_url: `https://github.com/${owner}/${repo}` });
    }
    if (rest === '/branches' && method === 'GET') return json(200, state.branches.map((name) => ({ name })));
    if (rest.startsWith('/branches/') && method === 'GET') {
      const name = decodeURIComponent(rest.slice('/branches/'.length));
      return state.branches.includes(name) ? json(200, { name }) : json(404, { message: 'Branch not found' });
    }
    if (rest.startsWith('/contents/')) {
      const path = rest.slice('/contents/'.length).split('/').map(decodeURIComponent).join('/');
      if (method === 'GET') {
        if (state.branches.length === 0) return json(404, { message: 'This repository is empty.' });
        const ref = u.searchParams.get('ref');
        if (ref && !state.branches.includes(ref)) return json(404, { message: 'No commit found for the ref' });
        if (!state.files.has(path)) return json(404, { message: 'Not Found' });
        const content = state.files.get(path);
        return json(200, { type: 'file', path, sha: blobSha(content), size: Buffer.byteLength(content), content: Buffer.from(content).toString('base64') });
      }
      if (method === 'PUT') {
        const body = JSON.parse(init.body);
        const targetBranch = body.branch || state.defaultBranch;
        if (body.branch && !state.branches.includes(body.branch)) return json(404, { message: `Branch ${body.branch} not found` });
        const exists = state.files.has(path);
        if (exists && !body.sha) return json(422, { message: 'Invalid request.\n\n"sha" wasn\'t supplied.' });
        if (exists && body.sha !== blobSha(state.files.get(path))) return json(409, { message: `${path} does not match ${body.sha}` });
        if (!exists && body.sha) return json(422, { message: 'sha does not match' });
        const content = Buffer.from(body.content, 'base64').toString('utf8');
        state.files.set(path, content);
        if (!state.branches.includes(targetBranch)) state.branches.push(targetBranch);
        const sha = createHash('sha1').update(`${state.commits.length}${path}`).digest('hex');
        state.commits.push({ sha, path, message: body.message, branch: targetBranch });
        return json(exists ? 200 : 201, {
          content: { path, sha: blobSha(content), html_url: `https://github.com/${owner}/${repo}/blob/${targetBranch}/${path}` },
          commit: { sha }
        });
      }
    }
    return json(404, { message: 'Not Found' });
  }

  return { state, fetchImpl, blobSha };
}

export function memoryStore(initial = {}) {
  const data = { ...initial };
  return {
    data,
    get: async (k, fallback) => (k in data ? structuredClone(data[k]) : fallback),
    set: async (k, v) => { data[k] = structuredClone(v); }
  };
}
