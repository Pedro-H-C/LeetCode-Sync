// Mapeamento dos identificadores de linguagem do LeetCode (campo `lang` das
// submissões) para nome de pasta e extensão de arquivo.

export const LANGUAGES = Object.freeze({
  python3: { label: 'Python', folder: 'Python', ext: 'py' },
  python: { label: 'Python 2', folder: 'Python', ext: 'py' },
  pythondata: { label: 'Pandas', folder: 'Pandas', ext: 'py' },
  javascript: { label: 'JavaScript', folder: 'JavaScript', ext: 'js' },
  typescript: { label: 'TypeScript', folder: 'TypeScript', ext: 'ts' },
  java: { label: 'Java', folder: 'Java', ext: 'java' },
  cpp: { label: 'C++', folder: 'CPP', ext: 'cpp' },
  c: { label: 'C', folder: 'C', ext: 'c' },
  csharp: { label: 'C#', folder: 'CSharp', ext: 'cs' },
  golang: { label: 'Go', folder: 'Go', ext: 'go' },
  kotlin: { label: 'Kotlin', folder: 'Kotlin', ext: 'kt' },
  swift: { label: 'Swift', folder: 'Swift', ext: 'swift' },
  rust: { label: 'Rust', folder: 'Rust', ext: 'rs' },
  ruby: { label: 'Ruby', folder: 'Ruby', ext: 'rb' },
  scala: { label: 'Scala', folder: 'Scala', ext: 'scala' },
  php: { label: 'PHP', folder: 'PHP', ext: 'php' },
  dart: { label: 'Dart', folder: 'Dart', ext: 'dart' },
  racket: { label: 'Racket', folder: 'Racket', ext: 'rkt' },
  erlang: { label: 'Erlang', folder: 'Erlang', ext: 'erl' },
  elixir: { label: 'Elixir', folder: 'Elixir', ext: 'ex' },
  mysql: { label: 'MySQL', folder: 'SQL', ext: 'sql' },
  mssql: { label: 'MS SQL Server', folder: 'SQL', ext: 'sql' },
  oraclesql: { label: 'Oracle SQL', folder: 'SQL', ext: 'sql' },
  postgresql: { label: 'PostgreSQL', folder: 'SQL', ext: 'sql' },
  bash: { label: 'Bash', folder: 'Bash', ext: 'sh' }
});

// Alguns nomes "verbosos" que podem aparecer em respostas do LeetCode.
const ALIASES = Object.freeze({
  'python 3': 'python3', 'python3': 'python3', 'python': 'python',
  'c++': 'cpp', 'c#': 'csharp', 'go': 'golang', 'ms sql server': 'mssql',
  'oracle': 'oraclesql', 'pandas': 'pythondata', 'postgresql': 'postgresql',
  // ids de linguagem do Monaco (usados apenas para exibição no popup)
  'sql': 'mysql', 'shell': 'bash', 'elixir': 'elixir'
});

/** Normaliza um identificador de linguagem do LeetCode. */
export function normalizeLangId(lang) {
  if (typeof lang !== 'string') return '';
  const key = lang.trim().toLowerCase();
  if (Object.prototype.hasOwnProperty.call(LANGUAGES, key)) return key;
  return ALIASES[key] || key.replace(/[^a-z0-9]/g, '');
}

/** Retorna {label, folder, ext} para uma linguagem; desconhecidas viram texto puro. */
export function getLanguageInfo(lang) {
  const id = normalizeLangId(lang);
  if (Object.prototype.hasOwnProperty.call(LANGUAGES, id)) return { id, ...LANGUAGES[id] };
  const safe = id || 'unknown';
  return { id: safe, label: safe, folder: safe.charAt(0).toUpperCase() + safe.slice(1), ext: 'txt' };
}

/** Lista de linguagens para a tela de configurações. */
export function listLanguages() {
  return Object.entries(LANGUAGES).map(([id, info]) => ({ id, ...info }));
}
