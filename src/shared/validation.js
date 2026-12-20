// Validação das configurações informadas pelo usuário.
import { sanitizeDir } from './paths.js';

export function validateOwner(owner) {
  return /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/.test(String(owner || ''));
}

export function validateRepo(repo) {
  const r = String(repo || '');
  return /^[A-Za-z0-9._-]{1,100}$/.test(r) && r !== '.' && r !== '..' && !r.endsWith('.git');
}

/** Regras básicas de nomes de referência do Git (git check-ref-format). */
export function validateBranch(branch) {
  const b = String(branch || '');
  if (!b || b.length > 200) return false;
  if (/[\s~^:?*[\\\u0000-\u001f\u007f]/.test(b)) return false;
  if (b.includes('..') || b.includes('@{') || b.includes('//')) return false;
  if (b.startsWith('/') || b.endsWith('/') || b.endsWith('.') || b.endsWith('.lock') || b.startsWith('-')) return false;
  return b !== '@';
}

/**
 * Aceita somente Fine-grained Personal Access Tokens (prefixo github_pat_).
 * Tokens clássicos (ghp_) dão acesso a TODOS os repositórios e são recusados.
 */
export function checkTokenFormat(token) {
  const t = String(token || '').trim();
  if (!t) return { ok: false, reason: 'Informe o token.' };
  if (/^gh[pousr]_/.test(t)) {
    return { ok: false, reason: 'Este é um token clássico. Por segurança, use um Fine-grained token (começa com "github_pat_") restrito a um único repositório.' };
  }
  if (!/^github_pat_[A-Za-z0-9_]{30,255}$/.test(t)) {
    return { ok: false, reason: 'Formato inválido. Fine-grained tokens começam com "github_pat_".' };
  }
  return { ok: true, token: t };
}

/** Normaliza e valida o objeto de configurações; devolve {ok, settings, errors}. */
export function normalizeSettings(input, defaults) {
  const s = { ...defaults, ...(input || {}) };
  const errors = [];
  s.owner = String(s.owner || '').trim();
  s.repo = String(s.repo || '').trim().replace(/\.git$/, '');
  s.branch = String(s.branch || '').trim() || 'main';
  s.rootDir = sanitizeDir(s.rootDir);
  s.autoSync = Boolean(s.autoSync);
  s.overwrite = Boolean(s.overwrite);
  s.createReadmes = Boolean(s.createReadmes);
  s.defaultLanguage = String(s.defaultLanguage || 'python3');
  const fo = {};
  for (const [k, v] of Object.entries(s.folderOverrides || {})) {
    const dir = sanitizeDir(v);
    if (dir) fo[String(k).toLowerCase()] = dir;
  }
  s.folderOverrides = fo;
  if (s.owner && !validateOwner(s.owner)) errors.push('Usuário/organização do GitHub inválido.');
  if (s.repo && !validateRepo(s.repo)) errors.push('Nome de repositório inválido.');
  if (!validateBranch(s.branch)) errors.push('Nome de branch inválido.');
  return { ok: errors.length === 0, settings: s, errors };
}
