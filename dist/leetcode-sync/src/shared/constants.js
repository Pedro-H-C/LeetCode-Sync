// Constantes compartilhadas entre service worker, popup e opções.

export const MSG = Object.freeze({
  // content script -> service worker
  ENQUEUE_SUBMISSION: 'ENQUEUE_SUBMISSION',
  SUBMISSION_STATUS: 'SUBMISSION_STATUS',
  // popup/opções -> service worker
  GET_STATE: 'GET_STATE',
  TEST_CONNECTION: 'TEST_CONNECTION',
  DISCONNECT: 'DISCONNECT',
  RETRY_QUEUE: 'RETRY_QUEUE',
  CLEAR_ALL: 'CLEAR_ALL',
  // popup -> content script
  GET_PAGE_INFO: 'GET_PAGE_INFO',
  MANUAL_SYNC: 'MANUAL_SYNC',
  // service worker -> content script
  SYNC_RESULT: 'SYNC_RESULT'
});

// Estados exibidos ao usuário (popup, badge e aviso na página).
export const STATUS = Object.freeze({
  IDLE: 'idle',
  DETECTED: 'detected',
  SYNCING: 'syncing',
  SUCCESS: 'success',
  UNCHANGED: 'unchanged',
  SKIPPED_EXISTS: 'skipped_exists',
  DUPLICATE: 'duplicate',
  QUEUED_RETRY: 'queued_retry',
  AUTH_ERROR: 'auth_error',
  PERMISSION_ERROR: 'permission_error',
  NETWORK_ERROR: 'network_error',
  RATE_LIMITED: 'rate_limited',
  NOT_ACCEPTED: 'not_accepted',
  CODE_NOT_FOUND: 'code_not_found',
  NOT_CONFIGURED: 'not_configured',
  REPO_NOT_FOUND: 'repo_not_found',
  BRANCH_NOT_FOUND: 'branch_not_found',
  AUTO_SYNC_OFF: 'auto_sync_off',
  ERROR: 'error'
});

export const STATUS_TEXT = Object.freeze({
  idle: 'Aguardando submissões',
  detected: 'Submissão Accepted detectada',
  syncing: 'Sincronizando...',
  success: 'Sincronizado com sucesso',
  unchanged: 'Já estava atualizado no GitHub (nenhum commit criado)',
  skipped_exists: 'Arquivo já existe e a sobrescrita está desativada',
  duplicate: 'Submissão já sincronizada anteriormente',
  queued_retry: 'Falha temporária: nova tentativa agendada',
  auth_error: 'Erro de autenticação: token inválido ou expirado',
  permission_error: 'Token sem permissão de escrita neste repositório',
  network_error: 'Erro de conexão com o GitHub',
  rate_limited: 'Limite de requisições do GitHub atingido: aguardando',
  not_accepted: 'Solução não aceita: nada foi enviado',
  code_not_found: 'Código da submissão não encontrado',
  not_configured: 'Repositório não configurado',
  repo_not_found: 'Repositório não encontrado (ou sem acesso pelo token)',
  branch_not_found: 'Branch de destino não encontrada',
  auto_sync_off: 'Sincronização automática desativada',
  error: 'Erro inesperado'
});

export const STATUS_KIND = Object.freeze({
  idle: 'neutral', detected: 'progress', syncing: 'progress', success: 'ok',
  unchanged: 'ok', duplicate: 'ok', skipped_exists: 'warn', queued_retry: 'warn',
  rate_limited: 'warn', auto_sync_off: 'warn', not_accepted: 'warn',
  auth_error: 'error', permission_error: 'error', network_error: 'error',
  code_not_found: 'error', not_configured: 'error', repo_not_found: 'error',
  branch_not_found: 'error', error: 'error'
});

export const DEFAULT_SETTINGS = Object.freeze({
  owner: '',
  repo: '',
  branch: 'main',
  rootDir: '',
  folderOverrides: {},
  defaultLanguage: 'python3',
  autoSync: true,
  overwrite: true,
  createReadmes: true
});

export const LIMITS = Object.freeze({
  MAX_ATTEMPTS: 6,
  BASE_BACKOFF_MS: 30_000,
  MAX_BACKOFF_MS: 30 * 60_000,
  HISTORY_MAX: 1000,
  MAX_CODE_BYTES: 512 * 1024,
  FETCH_TIMEOUT_MS: 20_000
});
