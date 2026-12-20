// Aviso discreto no canto da página do LeetCode. Usa Shadow DOM fechado para não
// depender (nem interferir) do CSS do site. Todo texto entra via textContent.
(function (root) {
  'use strict';

  let host = null;
  let shadow = null;
  let hideTimer = null;

  const COLORS = { ok: '#2ea043', error: '#f85149', warn: '#d29922', progress: '#ffa116', neutral: '#8b949e' };

  function ensure() {
    if (host && host.isConnected) return;
    host = document.createElement('div');
    host.setAttribute('data-leetcode-sync', '');
    shadow = host.attachShadow({ mode: 'closed' });
    const style = document.createElement('style');
    style.textContent = `
      .box{position:fixed;right:20px;bottom:20px;z-index:2147483647;max-width:340px;
        background:#161b22;color:#e6edf3;border:1px solid #30363d;border-left:4px solid var(--c);
        border-radius:10px;padding:12px 14px;box-shadow:0 8px 24px rgba(0,0,0,.45);
        font:13px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif;
        opacity:0;transform:translateY(8px);transition:opacity .2s,transform .2s}
      .box.show{opacity:1;transform:none}
      .t{font-weight:600;display:flex;gap:8px;align-items:center}
      .dot{width:8px;height:8px;border-radius:50%;background:var(--c);flex:none}
      .m{color:#8b949e;margin-top:4px;word-break:break-word}
      a{color:#58a6ff;text-decoration:none}a:hover{text-decoration:underline}
      .x{position:absolute;top:6px;right:8px;background:none;border:0;color:#8b949e;cursor:pointer;font-size:14px}`;
    const box = document.createElement('div');
    box.className = 'box';
    box.setAttribute('role', 'status');
    shadow.append(style, box);
    (document.body || document.documentElement).appendChild(host);
  }

  function show(kind, title, message, link) {
    if (!document.documentElement) return;
    ensure();
    const box = shadow.querySelector('.box');
    box.textContent = '';
    box.style.setProperty('--c', COLORS[kind] || COLORS.neutral);

    const t = document.createElement('div');
    t.className = 't';
    const dot = document.createElement('span');
    dot.className = 'dot';
    const tt = document.createElement('span');
    tt.textContent = `LeetCode Sync · ${title}`;
    t.append(dot, tt);

    const close = document.createElement('button');
    close.className = 'x';
    close.textContent = '×';
    close.setAttribute('aria-label', 'Fechar');
    close.addEventListener('click', () => box.classList.remove('show'));

    box.append(close, t);
    if (message) {
      const m = document.createElement('div');
      m.className = 'm';
      m.textContent = message;
      box.append(m);
    }
    if (link && /^https:\/\/github\.com\//.test(link)) {
      const a = document.createElement('a');
      a.href = link;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = 'Abrir no GitHub ↗';
      const m = document.createElement('div');
      m.className = 'm';
      m.append(a);
      box.append(m);
    }
    requestAnimationFrame(() => box.classList.add('show'));
    clearTimeout(hideTimer);
    hideTimer = setTimeout(() => box.classList.remove('show'), kind === 'error' ? 12000 : 6000);
  }

  root.LeetCodeSyncToast = { show };
})(globalThis);
