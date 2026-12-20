// Acesso ao chrome.storage.local.
//
// ATENÇÃO: chrome.storage.local NÃO é criptografado. Ele fica no perfil do
// Chrome, em disco, isolado de sites comuns, mas pode ser lido por quem tiver
// acesso ao seu perfil/computador ou por código com privilégios no navegador.
// O token é guardado aqui porque não existe opção melhor sem servidor próprio;
// por isso a extensão exige um token fine-grained restrito a UM repositório.
import { DEFAULT_SETTINGS } from './constants.js';
import { normalizeSettings } from './validation.js';

export const KEYS = Object.freeze({
  SETTINGS: 'settings',
  TOKEN: 'auth.githubToken',
  QUEUE: 'syncQueue',
  HISTORY: 'syncHistory',
  LAST_OPERATION: 'lastOperation',
  LAST_SYNCED: 'lastSynced',
  REPO_CACHE: 'repoCache'
});

const area = () => chrome.storage.local;

export async function getSettings() {
  const { [KEYS.SETTINGS]: stored } = await area().get(KEYS.SETTINGS);
  return normalizeSettings(stored, DEFAULT_SETTINGS).settings;
}

export async function saveSettings(input) {
  const result = normalizeSettings(input, DEFAULT_SETTINGS);
  if (!result.ok) return result;
  await area().set({ [KEYS.SETTINGS]: result.settings });
  await area().remove(KEYS.REPO_CACHE);
  return result;
}

export function isRepoConfigured(settings) {
  return Boolean(settings && settings.owner && settings.repo && settings.branch);
}

/** Somente o service worker deve chamar esta função. */
export async function getToken() {
  const { [KEYS.TOKEN]: token } = await area().get(KEYS.TOKEN);
  return typeof token === 'string' && token ? token : null;
}

export async function hasToken() {
  return Boolean(await getToken());
}

export async function setToken(token) {
  await area().set({ [KEYS.TOKEN]: token });
  await area().remove(KEYS.REPO_CACHE);
}

export async function removeToken() {
  await area().remove([KEYS.TOKEN, KEYS.REPO_CACHE]);
}

export async function getValue(key, fallback) {
  const { [key]: value } = await area().get(key);
  return value === undefined ? fallback : value;
}

export async function setValue(key, value) {
  await area().set({ [key]: value });
}

export async function clearAll() {
  await area().clear();
}

/**
 * Restringe o acesso ao storage a contextos confiáveis da extensão (popup,
 * opções, service worker), impedindo que content scripts o leiam. Nem todas as
 * versões do Chrome suportam isso para a área "local"; em caso de erro seguimos
 * em frente (os content scripts desta extensão nunca leem o storage).
 */
export async function restrictStorageAccess() {
  try {
    if (area().setAccessLevel) await area().setAccessLevel({ accessLevel: 'TRUSTED_CONTEXTS' });
  } catch {
    /* não suportado nesta versão */
  }
}
