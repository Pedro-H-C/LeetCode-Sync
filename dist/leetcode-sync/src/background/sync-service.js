// Envia UMA solução já verificada para o GitHub. Recebe o cliente GitHub pronto
// (injeção de dependência) para poder ser testado sem rede.
import { GitHubError } from './github-api.js';
import { buildSolutionPath } from '../shared/paths.js';
import { utf8ToBase64, gitBlobSha } from '../shared/encoding.js';
import { STATUS, LIMITS } from '../shared/constants.js';

export class SyncError extends Error {
  constructor(status, message, { retryable = false, retryAfterMs = 0 } = {}) {
    super(message);
    this.name = 'SyncError';
    this.status = status;
    this.retryable = retryable;
    this.retryAfterMs = retryAfterMs;
  }
}

/** Converte erros do GitHub em estados exibidos ao usuário. */
export function toSyncError(err) {
  if (err instanceof SyncError) return err;
  if (err instanceof GitHubError) {
    const map = {
      auth: [STATUS.AUTH_ERROR, 'Token inválido, expirado ou revogado.'],
      permission: [STATUS.PERMISSION_ERROR, 'O token não tem permissão "Contents: Read and write" neste repositório.'],
      not_found: [STATUS.REPO_NOT_FOUND, 'Repositório não encontrado ou o token não tem acesso a ele.'],
      rate_limit: [STATUS.RATE_LIMITED, 'Limite de requisições do GitHub atingido.'],
      network: [STATUS.NETWORK_ERROR, 'Sem conexão com api.github.com.'],
      timeout: [STATUS.NETWORK_ERROR, 'O GitHub demorou demais para responder.'],
      server: [STATUS.NETWORK_ERROR, `GitHub indisponível (HTTP ${err.status}).`],
      conflict: [STATUS.ERROR, 'Conflito ao atualizar o arquivo.'],
      validation: [STATUS.ERROR, `GitHub recusou a requisição: ${err.message}`],
      empty_repo: [STATUS.BRANCH_NOT_FOUND, 'O repositório está vazio.']
    };
    const [status, message] = map[err.kind] || [STATUS.ERROR, err.message];
    return new SyncError(status, message, { retryable: err.retryable, retryAfterMs: err.retryAfterMs });
  }
  return new SyncError(STATUS.ERROR, 'Erro inesperado durante a sincronização.');
}

/** Confere se a solução tem tudo que precisamos antes de qualquer chamada à API. */
export function validatePayload(p) {
  if (!p || typeof p !== 'object') throw new SyncError(STATUS.CODE_NOT_FOUND, 'Dados da submissão ausentes.');
  if (p.accepted !== true || Number(p.statusCode) !== 10) {
    throw new SyncError(STATUS.NOT_ACCEPTED, 'Somente submissões Accepted são enviadas.');
  }
  if (typeof p.code !== 'string' || !p.code.trim()) throw new SyncError(STATUS.CODE_NOT_FOUND, 'Código da submissão vazio.');
  if (new TextEncoder().encode(p.code).length > LIMITS.MAX_CODE_BYTES) {
    throw new SyncError(STATUS.ERROR, 'Código grande demais para sincronizar.');
  }
  if (!p.slug || !p.lang || !p.submissionId) throw new SyncError(STATUS.CODE_NOT_FOUND, 'Metadados da submissão incompletos.');
}

export function buildCommitMessage(p, action, langLabel) {
  const num = p.frontendId ? `${p.frontendId}. ` : '';
  const title = String(p.title || p.slug).replace(/[\r\n]+/g, ' ').slice(0, 120);
  const verb = action === 'updated' ? 'Update' : 'Add';
  const stats = [p.runtime && `Runtime: ${p.runtime}`, p.memory && `Memory: ${p.memory}`].filter(Boolean).join(' | ');
  return [
    `${verb} ${num}${title} (${langLabel})`,
    '',
    `Accepted${stats ? ` | ${stats}` : ''}`,
    `https://leetcode.com/problems/${p.slug}/`,
    `Submission: https://leetcode.com/submissions/detail/${p.submissionId}/`,
    '',
    'Synced by LeetCode Sync'
  ].join('\n');
}

async function verifyTarget(client, s) {
  let repo;
  try {
    repo = await client.getRepo(s.owner, s.repo);
  } catch (err) {
    if (err instanceof GitHubError && err.kind === 'not_found') {
      throw new SyncError(STATUS.REPO_NOT_FOUND, `Repositório ${s.owner}/${s.repo} não encontrado ou sem acesso pelo token.`);
    }
    throw err;
  }
  try {
    await client.getBranch(s.owner, s.repo, s.branch);
    return { emptyRepo: false, repo };
  } catch (err) {
    if (!(err instanceof GitHubError) || err.kind !== 'not_found') throw err;
  }
  // Branch não existe. Se o repositório estiver vazio e a branch for a padrão,
  // o primeiro PUT (sem "branch") cria o commit inicial nela.
  const branches = await client.listBranches(s.owner, s.repo).catch(() => null);
  if (Array.isArray(branches) && branches.length === 0 && repo.default_branch === s.branch) {
    return { emptyRepo: true, repo };
  }
  throw new SyncError(STATUS.BRANCH_NOT_FOUND, `A branch "${s.branch}" não existe em ${s.owner}/${s.repo}.`);
}

/** Cria o arquivo se não existir; se existir com outro conteúdo, atualiza (respeitando "overwrite"). */
async function upsertFile(client, s, path, content, messageFor, { emptyRepo, overwrite }) {
  const contentBase64 = utf8ToBase64(content);
  const localSha = await gitBlobSha(content);
  for (let attempt = 0; attempt < 3; attempt++) {
    const existing = emptyRepo && attempt === 0 ? null : await client.getFile(s.owner, s.repo, path, s.branch);
    if (existing && existing.sha === localSha) return { action: 'unchanged', path };
    if (existing && !overwrite) return { action: 'skipped_exists', path };
    const action = existing ? 'updated' : 'created';
    try {
      const res = await client.putFile(s.owner, s.repo, path, {
        message: messageFor(action),
        contentBase64,
        branch: emptyRepo && attempt === 0 ? undefined : s.branch,
        sha: existing ? existing.sha : undefined
      });
      return {
        action,
        path,
        commitSha: res && res.commit ? res.commit.sha : null,
        htmlUrl: res && res.content ? res.content.html_url : null
      };
    } catch (err) {
      // Outro commit mudou o arquivo entre o GET e o PUT: relê o sha e tenta de novo.
      if (err instanceof GitHubError && err.kind === 'conflict' && attempt < 2) {
        emptyRepo = false;
        continue;
      }
      throw err;
    }
  }
  throw new SyncError(STATUS.ERROR, 'Conflito persistente ao atualizar o arquivo.', { retryable: true });
}

const ROOT_README = `# LeetCode Solutions

Minhas soluções do [LeetCode](https://leetcode.com/), organizadas por linguagem.

Cada arquivo segue o padrão \`NNNN-slug-do-problema.ext\` e contém exatamente o código
que recebeu **Accepted**. Os arquivos são enviados automaticamente pela extensão
LeetCode Sync.
`;

const folderReadme = (label) => `# ${label}

Soluções do LeetCode em ${label}, sincronizadas automaticamente pelo LeetCode Sync.
`;

/**
 * Sincroniza uma solução. Retorna {status, action, path, commitSha, htmlUrl}.
 * Lança SyncError em falhas.
 */
export async function syncSolution(client, settings, payload) {
  validatePayload(payload);
  const { path, dir, language } = buildSolutionPath(payload, settings);
  try {
    const { emptyRepo } = await verifyTarget(client, settings);
    const result = await upsertFile(
      client, settings, path, payload.code,
      (action) => buildCommitMessage(payload, action, language.label),
      { emptyRepo, overwrite: settings.overwrite }
    );

    // READMEs são criados uma única vez (só quando ainda não existem).
    if (settings.createReadmes && result.action === 'created') {
      try {
        const folderLabel = dir.split('/').pop();
        const r = await upsertFile(client, settings, `${dir}/README.md`, folderReadme(folderLabel),
          () => `Add README for ${folderLabel}`, { emptyRepo: false, overwrite: false });
        if (r.action === 'created') {
          const rootDir = settings.rootDir ? `${settings.rootDir}/` : '';
          await upsertFile(client, settings, `${rootDir}README.md`, ROOT_README,
            () => 'Add README', { emptyRepo: false, overwrite: false });
        }
      } catch {
        /* README é opcional; a solução já foi enviada */
      }
    }

    const status = {
      created: STATUS.SUCCESS,
      updated: STATUS.SUCCESS,
      unchanged: STATUS.UNCHANGED,
      skipped_exists: STATUS.SKIPPED_EXISTS
    }[result.action];
    return { status, ...result };
  } catch (err) {
    throw toSyncError(err);
  }
}
