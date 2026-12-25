(() => {
  if (window !== window.top || window.__askClaude) return;
  const ANCHOR = /^(?:diff-)([0-9a-f]{64})([LR])(\d+)$/;
  let host, root, picked, timer;

  // GitHub gives each diff line an anchor: diff-<sha256 of path><L|R><line>
  function locate(range) {
    const files = {};
    const rows = new Map();
    for (const el of document.querySelectorAll('[id^="diff-"],[data-line-anchor^="diff-"]')) {
      const m = ANCHOR.exec(el.getAttribute('data-line-anchor') || el.id);
      const row = m && el.closest('tr');
      if (!row || !range.intersectsNode(row)) continue;
      if (!rows.has(row)) rows.set(row, []);
      rows.get(row).push(m);
    }
    for (const ms of rows.values()) {
      const m = ms.find(m => m[2] === 'R') || ms[0];
      const f = files[m[1]] ||= { hash: m[1], L: [], R: [] };
      f[m[2]].push(+m[3]);
    }
    return Object.values(files);
  }

  function close() { clearTimeout(timer); host?.remove(); host = root = null; }

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    e.className = cls; if (text) e.textContent = text;
    return e;
  }

  function mount(rect, height) {
    close();
    host = document.createElement('div');
    root = host.attachShadow({ mode: 'closed' });
    const css = new CSSStyleSheet();
    css.replaceSync(`
      :host { all: initial; position: absolute; z-index: 2147483647; }
      .box { font: 13px system-ui; background: #1e1e2e; color: #cdd6f4; border: 1px solid #585b70;
             border-radius: 8px; box-shadow: 0 6px 24px #0008; padding: 4px; }
      button { font: inherit; font-weight: 600; background: none; border: 0; color: #cba6f7; padding: 4px 8px; cursor: pointer; }
      textarea { display: block; box-sizing: border-box; width: 300px; height: 64px; resize: none; font: inherit;
                 background: #181825; color: inherit; border: 0; border-radius: 5px; padding: 8px; outline: 0; }
      .hint { color: #a6adc8; font-size: 11px; padding: 4px 6px 2px; }`);
    root.adoptedStyleSheets = [css];
    document.documentElement.append(host);
    const left = Math.max(8, Math.min(rect.left, innerWidth - 324));
    const below = rect.bottom + height + 10 < innerHeight;
    host.style.left = left + scrollX + 'px';
    host.style.top = (below ? rect.bottom + 6 : Math.max(8, rect.top - height - 6)) + scrollY + 'px';
  }

  function offer(rect) {
    mount(rect, 34);
    const box = el('div', 'box'), b = el('button', '', 'Ask Claude');
    b.addEventListener('mousedown', e => e.preventDefault());
    b.addEventListener('click', () => ask(rect));
    box.append(b); root.append(box);
  }

  function ask(rect) {
    mount(rect, 112);
    const box = el('div', 'box'), t = el('textarea', 'q');
    t.placeholder = 'Ask about this…';
    root.append(box);
    box.append(t, el('div', 'hint', 'Enter sends · Shift+Enter newline · Esc closes'));
    t.focus();
  }

  function status(text) { const h = root?.querySelector('.hint'); if (h) h.textContent = text; }

  function send() {
    const q = root.querySelector('textarea').value.trim();
    if (!q) return;
    status('Sending…');
    timer = setTimeout(() => status('No reply: the watcher isn\u2019t running'), 4000);
    window.__askClaudeSend(JSON.stringify({ question: q, ...picked }));
  }

  // ---- walkthrough ----
  let panel, lit = [];
  const wait = ms => new Promise(r => setTimeout(r, ms));
  function endTour() {
    panel?.remove(); panel = null;
    for (const [td, old] of lit) td.style.boxShadow = old;
    lit = [];
  }
  function rowsFor(s) {
    const rows = [];
    for (let n = s.from; n <= s.to; n++) {
      const id = `diff-${s.hash}${s.side}${n}`;
      const row = (document.getElementById(id) || document.querySelector(`[data-line-anchor="${id}"]`))?.closest('tr');
      if (row) rows.push(row);
    }
    return rows;
  }
  // Plain text with `code` spans and blank-line paragraphs.
  function prose(cls, text) {
    const d = el('div', cls);
    for (const para of text.trim().split(/\n{2,}/)) {
      const p = el('div', 'p');
      para.split(/(`[^`\n]+`)/).forEach(t => p.append(/^`.+`$/.test(t) ? el('code', '', t.slice(1, -1)) : t));
      d.append(p);
    }
    return d;
  }
  async function showStep(s) {
    close(); endTour();
    let rows = s.path ? rowsFor(s) : [];
    if (s.path && !rows.length) { // large diffs load late: ask GitHub to jump to the file
      location.hash = `diff-${s.hash}`;
      for (let i = 0; i < 12 && !rows.length; i++) { await wait(250); rows = rowsFor(s); }
    }
    for (const row of rows) for (const td of row.cells) {
      lit.push([td, td.style.boxShadow]);
      td.style.boxShadow = 'inset 0 0 0 100px #cba6f72e';
    }
    if (rows.length) {
      const top = rows[0].getBoundingClientRect().top + scrollY;
      scrollTo({ top: top - Math.min(190, innerHeight * 0.35), behavior: 'instant' });
    }
    panel = document.createElement('div');
    if (!s.path) panel.className = 'intro';
    const r = panel.attachShadow({ mode: 'closed' }), css = new CSSStyleSheet();
    css.replaceSync(`
      :host { all: initial; position: fixed; left: 8px; right: 8px; bottom: 8px; z-index: 2147483646; }
      .box { max-width: 860px; margin: auto; box-sizing: border-box; max-height: 50vh; display: flex; flex-direction: column; font: 13px/1.5 system-ui;
             background: #1e1e2e; color: #cdd6f4; border: 1px solid #cba6f7; border-radius: 8px; box-shadow: 0 6px 24px #000a; padding: 10px 12px; }
      .p + .p { margin-top: 7px; }
      /* Nothing on the page belongs to a text-only step, so dim it. Clicks and scrolling still reach it. */
      :host(.intro) { inset: 0; display: flex; align-items: center; background: #11111bb8; pointer-events: none; }
      .box.intro { pointer-events: auto; max-width: min(680px, calc(100vw - 32px)); padding: 14px 16px; }
      .part { color: #cba6f7; font-size: 11px; font-weight: 600; } .title { font-size: 15px; font-weight: 600; margin: 1px 0 4px; }
      .where { color: #a6adc8; font: 11px ui-monospace, monospace; }
      /* The browser can slide this area without redrawing it only if it has its own
         layer and a solid background. No masks, rounding or transparency here. */
      .body { overflow: hidden auto; min-height: 0; overscroll-behavior: contain; background: #1e1e2e; will-change: transform; margin-top: 5px;
              scrollbar-width: thin; scrollbar-color: #585b70 #1e1e2e; }
      .note, .flag { white-space: pre-wrap; } code { font: .92em ui-monospace, monospace; background: #313244; border-radius: 3px; padding: 0 3px; }
      .flag { margin-top: 8px; border-left: 3px solid #f9e2af; padding-left: 8px; } .flag b { color: #f9e2af; }
      .ctx { margin-top: 8px; background: #181825; border-radius: 5px; padding: 6px 8px; }
      .ctx { border-left: 3px solid #89b4fa; } .ctx.before { border-color: #fab387; } .cap { margin-top: 2px; }
      .n { color: #6c7086; user-select: none; } .hot { background: #fab38730; }
      pre { margin: 4px 0 0; font: 11.5px/1.45 ui-monospace, monospace; white-space: pre-wrap; overflow-wrap: anywhere; }
      pre > div { padding-left: 8ch; text-indent: -8ch; }
      .bar { flex: none; display: flex; gap: 6px; margin-top: 8px; }
      button { font: inherit; font-weight: 600; background: #313244; border: 0; border-radius: 5px; color: #cba6f7; padding: 3px 10px; cursor: pointer; }
      button:disabled { opacity: .4; } .end { margin-left: auto; color: #a6adc8; }`);
    r.adoptedStyleSheets = [css];
    const box = el('div', s.path ? 'box' : 'box intro'), body = el('div', 'body'), bar = el('div', 'bar');
    const button = (text, nav, off, cls = '') => {
      const b = el('button', cls, text); b.disabled = off;
      b.addEventListener('click', () => window.__askClaudeSend(JSON.stringify({ nav })));
      bar.append(b);
    };
    button('Back', 'back', s.n === 1); button('Next', 'next', s.n === s.total); button('End', 'stop', false, 'end');
    const lines = x => `${x.path}:${x.from}${x.to > x.from ? '-' + x.to : ''}`;
    box.append(el('div', 'part', `${s.n}/${s.total}${s.part ? '  ' + s.part : ''}`));
    if (s.title) box.append(el('div', 'title', s.title));
    if (s.path) box.append(el('div', 'where', lines(s) + (rows.length ? '' : '  (not found on this page)')));
    body.append(prose('note', s.note));
    if (s.flag) { const f = prose('flag', s.flag); f.firstChild.prepend(el('b', '', 'Worth checking: ')); body.append(f); }
    for (const x of s.context || []) {
      const c = el('div', 'ctx' + (x.before ? ' before' : '')), pre = el('pre', '');
      x.code.split('\n').forEach((line, i) => {
        const n = x.from + i, row = el('div', x.mark && n >= x.mark[0] && n <= x.mark[1] ? 'hot' : '');
        row.append(el('span', 'n', String(n).padStart(4) + '  '), line || ' ');
        pre.append(row);
      });
      c.append(el('div', 'where', `${x.before ? 'BEFORE THIS PR' : x.changed ? 'ALSO CHANGED IN THIS PR' : 'UNCHANGED CODE'}  ${lines(x)}`));
      if (x.caption) c.append(prose('cap', x.caption));
      c.append(pre); body.append(c);
    }
    box.append(body, bar);
    r.append(box); document.documentElement.append(panel);
    // Scrolling over the title or buttons must not move the page behind.
    // Not on the body: a listener that can cancel scrolling makes it wait for this script.
    for (const e of box.children) if (e !== body) e.addEventListener('wheel', e => e.preventDefault(), { passive: false });
    return !s.path || rows.length > 0;
  }

  window.__askClaude = {
    showStep, endTour,
    done(err) {
      clearTimeout(timer);
      status(err ? 'Failed: ' + err : 'Sent to Claude ✓');
      if (!err) timer = setTimeout(close, 900);
    },
  };

  const mine = e => host && e.composedPath().includes(host);
  addEventListener('mousedown', e => { if (host && !mine(e)) close(); }, true);
  addEventListener('mouseup', e => {
    if (mine(e) || (panel && e.composedPath().includes(panel))) return;
    setTimeout(() => {
      const s = getSelection();
      if (!s.rangeCount || !s.toString().trim()) return;
      const r = s.getRangeAt(0);
      picked = { text: s.toString(), url: location.href, title: document.title, files: locate(r) };
      const rects = r.getClientRects();
      offer(rects[rects.length - 1] || r.getBoundingClientRect());
    });
  }, true);
  // Keep the page's own shortcuts from seeing what is typed in the popup.
  for (const type of ['keydown', 'keypress', 'keyup']) addEventListener(type, e => {
    if (!mine(e)) return;
    e.stopImmediatePropagation();
    if (type !== 'keydown' || e.isComposing) return;
    if (e.key === 'Escape') close();
    else if (e.key === 'Enter' && !e.shiftKey && root.querySelector('textarea')) { e.preventDefault(); send(); }
  }, true);
})();
