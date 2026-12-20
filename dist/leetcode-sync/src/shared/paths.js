// Montagem e normalização dos caminhos dos arquivos no repositório.
import { getLanguageInfo } from './languages.js';

/** Normaliza o slug do problema: apenas [a-z0-9-]. */
export function sanitizeSlug(slug) {
  return String(slug || '')
    .toLowerCase()
    .normalize('NFKD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 120);
}

/** Número do problema com zeros à esquerda (mínimo 4 dígitos). */
export function formatProblemNumber(frontendId) {
  const raw = String(frontendId ?? '').trim();
  if (/^\d+$/.test(raw)) return raw.replace(/^0+(?=\d)/, '').padStart(4, '0');
  // IDs não numéricos (raros no leetcode.com, ex.: "LCP 01")
  return raw.replace(/[^A-Za-z0-9]+/g, '-').replace(/^-|-$/g, '') || '0000';
}

/** Um segmento de pasta seguro: sem "..", sem barras, sem caracteres de controle. */
export function sanitizeSegment(segment) {
  const s = String(segment || '')
    .normalize('NFKC')
    .replace(/[\u0000-\u001f\u007f<>:"\\|?*#%]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+/, '')
    .slice(0, 80);
  return s === '.' || s === '..' ? '' : s;
}

/** Normaliza um caminho de diretório (vários níveis) e remove segmentos inválidos. */
export function sanitizeDir(dir) {
  return String(dir || '')
    .split(/[\\/]+/)
    .map(sanitizeSegment)
    .filter(Boolean)
    .join('/');
}

/**
 * Caminho final do arquivo no repositório.
 * Ex.: { frontendId: '1', slug: 'two-sum', lang: 'python3' } -> "Python/0001-two-sum.py"
 */
export function buildSolutionPath({ frontendId, slug, lang }, settings = {}) {
  const info = getLanguageInfo(lang);
  const overrides = settings.folderOverrides || {};
  const folder = sanitizeDir(overrides[info.id]) || sanitizeDir(info.folder) || 'Other';
  const root = sanitizeDir(settings.rootDir);
  const cleanSlug = sanitizeSlug(slug);
  if (!cleanSlug) throw new Error('Slug do problema inválido.');
  const fileName = `${formatProblemNumber(frontendId)}-${cleanSlug}.${info.ext}`;
  const dir = root ? `${root}/${folder}` : folder;
  return { dir, fileName, path: `${dir}/${fileName}`, language: info };
}

/** Codifica cada segmento do caminho para uso na URL da API do GitHub. */
export function encodeRepoPath(path) {
  return String(path).split('/').map(encodeURIComponent).join('/');
}
