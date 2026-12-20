// Logger que nunca deixa escapar tokens. Todas as mensagens passam por redact().

const TOKEN_PATTERNS = [
  /github_pat_[A-Za-z0-9_]+/g,
  /\bgh[pousr]_[A-Za-z0-9]{20,}\b/g,
  /(authorization["']?\s*[:=]\s*["']?)(bearer|token)?\s*[^\s"',}]+/gi,
  /(bearer\s+)[A-Za-z0-9._-]+/gi
];

export function redact(value) {
  let text;
  if (value instanceof Error) text = `${value.name}: ${value.message}`;
  else if (typeof value === 'string') text = value;
  else {
    try { text = JSON.stringify(value); } catch { text = String(value); }
  }
  for (const re of TOKEN_PATTERNS) {
    text = text.replace(re, (m, p1) => (typeof p1 === 'string' && m.startsWith(p1) ? `${p1}[REDACTED]` : '[REDACTED]'));
  }
  return text;
}

function emit(level, args) {
  const line = args.map(redact).join(' ');
  // eslint-disable-next-line no-console
  console[level](`[LeetCode Sync] ${line}`);
}

export const log = {
  info: (...a) => emit('info', a),
  warn: (...a) => emit('warn', a),
  error: (...a) => emit('error', a)
};
