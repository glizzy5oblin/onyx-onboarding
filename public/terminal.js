'use strict';
// Practice terminals: mounts every .git-term[data-term] on the page.
// On lesson pages, work in progress is kept in local storage. In a test (data-lab-save), it is saved on the
// server after every input, so the lab can be continued later and is scored from what the server holds.
// The screen is a real terminal emulator (xterm.js); the shell and git behind it are the GitSim engine.
(function () {
  if (!window.GitSim || !window.Terminal) return;
  const { Exercise, replayExercise, strip } = window.GitSim;
  const csrfToken = () => (document.querySelector('meta[name="csrf"]') || {}).content || '';

  // Test labs: the attempt form waits for every lab's pending save before it submits.
  const pendingFlushes = new Set();
  let flushHooked = false;
  function hookFormFlush(form) {
    if (flushHooked || !form) return;
    flushHooked = true;
    let flushed = false;
    form.addEventListener('submit', (e) => {
      if (flushed || !pendingFlushes.size) return;
      e.preventDefault();
      Promise.all([...pendingFlushes].map((f) => f())).finally(() => { flushed = true; HTMLFormElement.prototype.submit.call(form); });
    }, true);
  }
  const GitViz = window.GitViz;
  const FitAddon = window.FitAddon && window.FitAddon.FitAddon;
  const SerializeAddon = window.SerializeAddon && window.SerializeAddon.SerializeAddon;
  const STORE_VERSION = 2; // 2: saves the input log, which the server replays to confirm completion

  installStyleShim();

  // xterm.js writes its colour and size rules into <style> elements it creates at runtime. The site's
  // Content-Security-Policy (style-src 'self') blocks inline <style>, so xterm gets a hidden stand-in element
  // instead, whose text and insertRule() calls land in a constructed stylesheet. CSP does not apply to those.
  function installStyleShim() {
    if (document.__thStyleShim || !('adoptedStyleSheets' in Document.prototype)) return;
    document.__thStyleShim = true;
    const sheets = new Map();
    const adopt = (sh) => { document.adoptedStyleSheets = [...document.adoptedStyleSheets, sh]; };
    const unadopt = (sh) => { document.adoptedStyleSheets = document.adoptedStyleSheets.filter((x) => x !== sh); };
    const sync = (node) => {
      const rec = sheets.get(node);
      if (!rec) return;
      const text = node.textContent || '';
      if (text === rec.text) return;
      rec.text = text;
      try { rec.sheet.replaceSync(text); } catch { /* bad CSS: keep the old rules */ }
    };
    const create = Document.prototype.createElement;
    document.createElement = function (tag, opts) {
      if (String(tag).toLowerCase() !== 'style') return create.call(this, tag, opts);
      const node = create.call(this, 'trainhub-style');
      node.hidden = true;
      const sheet = new CSSStyleSheet();
      Object.defineProperty(node, 'sheet', { value: sheet });
      sheets.set(node, { sheet, text: '' });
      adopt(sheet);
      return node;
    };
    const each = (n, fn) => { if (sheets.has(n)) fn(n); else if (n.querySelectorAll) n.querySelectorAll('trainhub-style').forEach(fn); };
    new MutationObserver((muts) => {
      for (const m of muts) {
        if (m.type === 'characterData') { if (m.target.parentNode) sync(m.target.parentNode); continue; }
        m.addedNodes.forEach((n) => each(n, sync));
        m.removedNodes.forEach((n) => each(n, (s) => { if (!s.isConnected && sheets.has(s)) { unadopt(sheets.get(s).sheet); sheets.delete(s); } }));
        if (sheets.has(m.target)) sync(m.target);
      }
    }).observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  }

  const escHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h.toString(36); }
  function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html !== undefined) e.innerHTML = html; return e; }
  // Split terminal input into keys: escape sequences, Alt+key, or single characters.
  const KEY_RE = /\x1b\[[0-9;?]*[A-Za-z~]|\x1bO[A-Za-z]|\x1b[\s\S]?|[\s\S]/g;
  const keys = (data) => data.match(KEY_RE) || [];
  const isPrintable = (k) => k.length === 1 && k >= ' ' && k !== '\x7f';
  const ESC = '\x1b[';
  const THEME = {
    background: '#0f141a', foreground: '#d7dde5', cursor: '#6fd08c', cursorAccent: '#0f141a', selectionBackground: '#33507a',
    scrollbarSliderBackground: 'rgba(135, 146, 162, 0.18)', scrollbarSliderHoverBackground: 'rgba(135, 146, 162, 0.35)', scrollbarSliderActiveBackground: 'rgba(135, 146, 162, 0.5)',
    black: '#1b2230', red: '#f07178', green: '#7fd88f', yellow: '#e6c260', blue: '#6fa8f5', magenta: '#d49cf0', cyan: '#5fd0d8', white: '#d7dde5',
    brightBlack: '#6b778a', brightRed: '#ff8f95', brightGreen: '#a2eaae', brightYellow: '#f5d77f', brightBlue: '#94c0ff', brightMagenta: '#e5b8ff', brightCyan: '#8be6ec', brightWhite: '#ffffff',
  };
  const FONT = 'ui-monospace, SFMono-Regular, "SF Mono", Menlo, Consolas, "DejaVu Sans Mono", "Liberation Mono", monospace';

  // ---------------------------------------------------------------------------------------------
  // A nano-style full-screen editor drawn in the terminal's alternate screen.
  class Nano {
    constructor(term, ed, onExit) {
      this.term = term; this.ed = ed; this.onExit = onExit;
      this.L = String(ed.text || '').split('\n');
      this.y = 0; this.x = 0; this.top = 0; this.left = 0; this.want = -1;
      this.written = null; this.original = this.L.join('\n');
      this.cut = []; this.lastCut = false; this.undo = []; this.redo = [];
      this.asking = false; this.done = false;
      const n = this.original === '' ? 0 : this.L.length - (this.original.endsWith('\n') ? 1 : 0);
      this.msg = ed.hint ? '' : this.original ? `[ Read ${n} line${n === 1 ? '' : 's'} ]` : '[ New File ]';
      term.write(`${ESC}?1049h${ESC}H${ESC}2J`);
      this.render();
    }
    get text() { return this.L.join('\n'); }
    get modified() { return this.text !== (this.written ?? this.original); }
    get rows() { return this.term.rows; }
    get cols() { return this.term.cols; }
    get textRows() { return Math.max(1, this.rows - 4); }
    snapshot() { this.undo.push({ L: this.L.slice(), y: this.y, x: this.x }); if (this.undo.length > 200) this.undo.shift(); this.redo = []; }
    restore(from, to, what) {
      const s = from.pop();
      if (!s) { this.msg = `[ Nothing to ${what} ]`; return; }
      to.push({ L: this.L.slice(), y: this.y, x: this.x });
      this.L = s.L; this.y = s.y; this.x = s.x;
    }
    dcol(line, x) { let c = 0; for (let i = 0; i < x && i < line.length; i++) c = line[i] === '\t' ? c + 8 - (c % 8) : c + 1; return c; }
    fromDcol(line, want) { let c = 0, i = 0; for (; i < line.length; i++) { const w = line[i] === '\t' ? 8 - (c % 8) : 1; if (c + w > want) break; c += w; } return i; }
    expand(line) { let o = ''; for (const ch of line) o += ch === '\t' ? ' '.repeat(8 - (o.length % 8)) : ch; return o; }
    keys(data) {
      if (this.done) return;
      if (this.asking) {
        const k = data[0];
        if (k === 'y' || k === 'Y') { this.exit(true); return; }
        if (k === 'n' || k === 'N') { this.exit(false); return; }
        if (k === '\x03' || k === '\x1b') { this.asking = false; this.msg = '[ Cancelled ]'; }
        this.render();
        return;
      }
      // Pasted text arrives as one chunk: insert it as one undo step, newlines included.
      if (data.length > 1 && !data.startsWith('\x1b')) {
        this.snapshot();
        for (const ch of data.replace(/\r\n?/g, '\n')) { if (ch === '\n') this.newline(); else if (ch === '\t' || ch >= ' ') this.insert(ch); }
        this.lastCut = false; this.msg = '';
        this.render();
        return;
      }
      for (const k of keys(data)) { this.key(k); if (this.done) return; }
      this.render();
    }
    insert(ch) { const l = this.L[this.y]; this.L[this.y] = l.slice(0, this.x) + ch + l.slice(this.x); this.x += ch.length; }
    newline() { const l = this.L[this.y]; this.L.splice(this.y, 1, l.slice(0, this.x), l.slice(this.x)); this.y++; this.x = 0; }
    key(k) {
      const L = this.L, line = L[this.y];
      const vert = (d) => { if (this.want < 0) this.want = this.dcol(line, this.x); this.y = Math.max(0, Math.min(L.length - 1, this.y + d)); this.x = this.fromDcol(L[this.y], this.want); };
      const isVert = ['\x1b[A', '\x1bOA', '\x1b[B', '\x1bOB', '\x1b[5~', '\x1b[6~', '\x10', '\x0e'].includes(k);
      if (!isVert) this.want = -1;
      if (k !== '\x0b') this.lastCut = false;
      this.msg = '';
      if (isPrintable(k) || k === '\t') { this.snapshot(); this.insert(k); return; }
      switch (k) {
        case '\r': case '\n': this.snapshot(); this.newline(); return;
        case '\x7f': case '\b':
          if (this.x > 0) { this.snapshot(); L[this.y] = line.slice(0, this.x - 1) + line.slice(this.x); this.x--; }
          else if (this.y > 0) { this.snapshot(); this.x = L[this.y - 1].length; L[this.y - 1] += line; L.splice(this.y, 1); this.y--; }
          return;
        case '\x1b[3~': case '\x04':
          if (this.x < line.length) { this.snapshot(); L[this.y] = line.slice(0, this.x) + line.slice(this.x + 1); }
          else if (this.y < L.length - 1) { this.snapshot(); L[this.y] = line + L[this.y + 1]; L.splice(this.y + 1, 1); }
          return;
        case '\x1b[A': case '\x1bOA': case '\x10': vert(-1); return;
        case '\x1b[B': case '\x1bOB': case '\x0e': vert(1); return;
        case '\x1b[5~': vert(-(this.textRows - 1)); return;
        case '\x1b[6~': vert(this.textRows - 1); return;
        case '\x1b[D': case '\x1bOD': case '\x02':
          if (this.x > 0) this.x--; else if (this.y > 0) { this.y--; this.x = L[this.y].length; }
          return;
        case '\x1b[C': case '\x1bOC': case '\x06':
          if (this.x < line.length) this.x++; else if (this.y < L.length - 1) { this.y++; this.x = 0; }
          return;
        case '\x1b[1;5D': case '\x1bb': { const m = line.slice(0, this.x).match(/\w*\W*$/); this.x = Math.max(0, this.x - (m && m[0].length ? m[0].length : 1)); return; }
        case '\x1b[1;5C': case '\x1bf': { const m = line.slice(this.x).match(/^\W*\w*/); this.x = Math.min(line.length, this.x + (m && m[0].length ? m[0].length : 1)); return; }
        case '\x1b[H': case '\x1bOH': case '\x1b[1~': case '\x01': this.x = 0; return;
        case '\x1b[F': case '\x1bOF': case '\x1b[4~': case '\x05': this.x = line.length; return;
        case '\x1b[1;5H': this.y = 0; this.x = 0; return;
        case '\x1b[1;5F': this.y = L.length - 1; this.x = L[this.y].length; return;
        case '\x0b': // ^K cuts the line; cuts in a row collect several lines
          this.snapshot();
          if (!this.lastCut) this.cut = [];
          this.cut.push(line);
          if (L.length > 1) L.splice(this.y, 1); else L[0] = '';
          this.y = Math.min(this.y, L.length - 1); this.x = 0; this.lastCut = true;
          return;
        case '\x15': // ^U pastes
          if (!this.cut.length) { this.msg = '[ Cutbuffer is empty ]'; return; }
          this.snapshot(); L.splice(this.y, 0, ...this.cut); this.y += this.cut.length; this.x = 0;
          return;
        case '\x1bu': case '\x1bU': this.restore(this.undo, this.redo, 'undo'); return;
        case '\x1be': case '\x1bE': this.restore(this.redo, this.undo, 'redo'); return;
        case '\x03': { const pct = Math.round(((this.y + 1) / L.length) * 100); this.msg = `[ line ${this.y + 1}/${L.length} (${pct}%), col ${this.x + 1}/${line.length + 1} ]`; return; }
        case '\x0f': case '\x13': this.write(); return;
        case '\x18':
          if (this.modified) this.asking = true; else this.exit(false);
          return;
        case '\x07': this.msg = '^O save  ^X exit  ^K cut line  ^U paste  M-U undo  M-E redo'; return;
        default:
      }
    }
    write() {
      this.written = this.text;
      const n = this.L.length - (this.written.endsWith('\n') ? 1 : 0);
      this.msg = `[ Wrote ${n} line${n === 1 ? '' : 's'} ]`;
    }
    // Leaving the editor. Git reads whatever is in the file when the editor exits, so an editor git opened
    // with nothing written hands back its starting text (an untouched commit template aborts the commit).
    exit(writeNow) {
      if (writeNow) this.written = this.text;
      this.done = true;
      this.term.write(`${ESC}?1049l`);
      if (this.written !== null) this.onExit({ save: this.written });
      else this.onExit(this.ed.cancel ? { save: this.original } : { close: true });
    }
    render() {
      if (this.done) return;
      const { cols, rows } = this, H = this.textRows, L = this.L;
      if (this.y < this.top) this.top = this.y;
      if (this.y >= this.top + H) this.top = this.y - H + 1;
      const cx = this.dcol(L[this.y], this.x);
      if (cx < this.left) this.left = Math.max(0, cx - Math.floor(cols / 2));
      if (cx >= this.left + cols - 1) this.left = cx - Math.floor(cols / 2);
      const fit = (s, w) => (w <= 0 ? '' : s.length > w ? s.slice(0, w) : s + ' '.repeat(w - s.length));
      let o = `${ESC}?25l${ESC}H`;
      // Title bar
      const name = this.ed.title || 'New Buffer', left = cols >= 50 ? '  GNU nano (practice)' : ' nano', right = this.modified ? 'Modified  ' : '';
      const mid = Math.max(left.length + 1, Math.floor((cols - name.length) / 2));
      let bar = fit(left, mid) + name;
      bar = fit(bar, Math.max(0, cols - right.length)) + right;
      o += `${ESC}7m${fit(bar, cols)}${ESC}0m`;
      // Text. Comment lines in files git opened are dimmed, as many editors do.
      for (let i = 0; i < H; i++) {
        const li = this.top + i;
        o += `${ESC}${i + 2};1H${ESC}2K`;
        if (li >= L.length) continue;
        const full = this.expand(L[li]);
        let vis = full.slice(this.left, this.left + cols);
        if (this.left > 0 && vis) vis = `$${vis.slice(1)}`;
        if (full.length > this.left + cols) vis = `${vis.slice(0, cols - 1)}$`;
        o += this.ed.cancel && L[li].startsWith('#') ? `${ESC}2m${vis}${ESC}0m` : vis;
      }
      // Status line
      o += `${ESC}${rows - 2};1H${ESC}2K`;
      if (this.asking) o += `${ESC}7m${fit('Save modified buffer?', cols)}${ESC}0m`;
      else if (this.msg) { const m = this.msg.slice(0, cols); o += `${ESC}${Math.max(1, Math.floor((cols - m.length) / 2) + 1)}G${ESC}7m${m}${ESC}0m`; }
      else if (this.ed.hint) o += `${ESC}33m${this.ed.hint.slice(0, cols)}${ESC}0m`;
      // Shortcut help: two rows, like nano
      const pairs = this.asking
        ? [[['Y', 'Yes'], ['N', 'No']], [['^C', 'Cancel'], ['', '']]]
        : [[['^O', 'Write Out'], ['^X', 'Exit']], [['^K', 'Cut'], ['^U', 'Paste']], [['^A', 'Line start'], ['^E', 'Line end']], [['M-U', 'Undo'], ['M-E', 'Redo']], [['^C', 'Location'], ['^G', 'Help']]];
      const n = Math.max(2, Math.min(pairs.length, Math.floor(cols / 16)));
      const w = Math.floor(cols / n);
      for (let row = 0; row < 2; row++) {
        o += `${ESC}${rows - 1 + row};1H${ESC}2K`;
        for (let c = 0; c < n; c++) {
          const [k, label] = pairs[c][row];
          o += k ? `${ESC}7m${k}${ESC}0m ${fit(label, w - k.length - 1)}` : ' '.repeat(w);
        }
      }
      const cy = this.asking ? rows - 2 : this.y - this.top + 2;
      const ccol = this.asking ? 23 : cx - this.left + 1;
      o += `${ESC}${cy};${Math.max(1, Math.min(cols, ccol))}H${ESC}?25h`;
      this.term.write(o);
    }
  }

  // ---------------------------------------------------------------------------------------------
  function mount(root, index, { persist = true } = {}) {
    if (root.dataset.mounted) return;
    let cfg;
    try { cfg = JSON.parse(root.getAttribute('data-term')); } catch { return; }
    root.dataset.mounted = '1';
    const tasks = cfg.tasks || [];
    // Server-saved lab (a terminal question in a test)?
    const labSave = root.getAttribute('data-lab-save');
    let labState = null;
    if (labSave) { try { labState = JSON.parse(root.getAttribute('data-lab-state') || 'null'); } catch { labState = null; } persist = false; }
    const key = `trainhub-term:v${STORE_VERSION}:${location.pathname}:${index}:${hash(JSON.stringify([cfg.setup, tasks.map((t) => t.check), cfg.teammates]))}`;

    // ---------- DOM ----------
    root.innerHTML = '';
    root.classList.add('term');
    if (!tasks.length) root.classList.add('no-tasks');
    const bar = el('div', 'term-bar');
    bar.append(el('span', 'term-dots', '<i></i><i></i><i></i>'), el('strong', 'term-title', escHtml(cfg.title)));
    const progress = el('span', 'term-progress');
    const resetBtn = el('button', 'term-btn', 'Reset');
    resetBtn.type = 'button';
    resetBtn.title = 'Start this exercise again from the beginning';
    const graphBtn = el('button', 'term-btn', 'Graph');
    graphBtn.type = 'button';
    graphBtn.title = 'Show or hide the live commit graph';
    const saveState = el('span', 'term-save');
    saveState.setAttribute('role', 'status');
    bar.append(...(labSave ? [saveState] : []), progress, ...(GitViz ? [graphBtn] : []), resetBtn);
    const grid = el('div', 'term-grid');
    const aside = el('aside', 'term-tasks');
    const list = el('ol', 'term-list');
    const hintBox = el('div', 'term-hint');
    const doneBox = el('div', 'term-done');
    const redoNote = el('p', 'term-redo', '✓ You have already completed this lab. This is a fresh run, just for practice.');
    redoNote.hidden = true;
    if (tasks.length) {
      aside.append(el('h4', '', 'Tasks'));
      if (cfg.introHtml) aside.append(el('p', 'term-intro', cfg.introHtml));
      aside.append(redoNote, list, hintBox, doneBox);
    }
    const pane = el('div', 'term-pane');
    const host = el('div', 'term-xterm');
    pane.append(host);
    grid.append(aside, pane);
    // Live commit graph of the simulated repository, redrawn after every command.
    const graph = el('div', 'term-graph');
    const graphBody = el('div', 'term-graph-body');
    graph.append(el('div', 'term-graph-bar', '<strong>Commit graph</strong> <span>updates as you work · newest on the right</span>'), graphBody);
    root.append(bar, grid, ...(GitViz ? [graph] : []));
    const GRAPH_PREF = 'trainhub-term:graph';
    const showGraph = (on) => { graph.hidden = !on; graphBtn.setAttribute('aria-pressed', String(on)); graphBtn.classList.toggle('on', on); };
    showGraph(localStorage.getItem(GRAPH_PREF) !== 'off');
    graphBtn.addEventListener('click', () => { const on = graph.hidden; showGraph(on); try { localStorage.setItem(GRAPH_PREF, on ? 'on' : 'off'); } catch { /* ignore */ } drawGraph(); });

    // On a lesson page, a finished lab is reported to the server, which replays it and unlocks the next lesson.
    const lessonEl = persist ? root.closest('[data-lesson-id]') : null;
    const reportUrl = lessonEl && tasks.length ? `/lessons/${lessonEl.dataset.lessonId}/terminals/${index}` : null;
    const serverDone = () => !!lessonEl && (lessonEl.dataset.terminalsDone || '').split(',').includes(String(index));
    let reporting = false;

    const term = new window.Terminal({
      fontFamily: FONT, fontSize: 14, lineHeight: 1.15, cursorBlink: true, cursorStyle: 'block', convertEol: true,
      scrollback: 3000, theme: THEME, macOptionIsMeta: true, drawBoldTextInBrightColors: false, minimumContrastRatio: 1,
    });
    const fit = FitAddon ? new FitAddon() : null;
    const serializer = SerializeAddon ? new SerializeAddon() : null;
    if (fit) term.loadAddon(fit);
    if (serializer) term.loadAddon(serializer);
    term.open(host);
    if (term.textarea) term.textarea.setAttribute('aria-label', 'Practice terminal: type commands and press Enter');

    // Ctrl+C copies when text is selected; Ctrl+V and Cmd+C/V use the browser's own clipboard handling.
    term.attachCustomKeyEventHandler((e) => {
      if (e.type !== 'keydown') return true;
      const k = (e.key || '').toLowerCase();
      if (e.metaKey && (k === 'c' || k === 'v')) return false;
      if (e.ctrlKey && k === 'v') return false;
      if (e.ctrlKey && k === 'c' && (e.shiftKey || term.hasSelection())) return false;
      return true;
    });

    // ---------- state ----------
    let ex, sim, hist = [], hintShown = false;
    let nano = null, askPrompt = null; // an open editor, or a question such as git add -p's
    // Line editor state
    let buf = '', cur = 0, curRow = 0, histPos = 0, draft = '', killed = '', lastTab = false, search = null, shownPrompt = '';

    const userPrompt = () => {
      if (askPrompt) return askPrompt.text;
      const p = sim.prompt();
      return `\x1b[1;32m${p.user}@${p.host}\x1b[0m:\x1b[1;34m${p.path}\x1b[0m${p.branch ? ` \x1b[36m(${p.branch})\x1b[0m` : ''}$ `;
    };
    // Redraw the prompt and input line in place, then put the cursor where it belongs.
    function drawLine() {
      const cols = term.cols;
      let prompt = shownPrompt, text = buf, at = cur;
      if (search) {
        prompt = `(${search.failed ? 'failed ' : ''}reverse-i-search)\`${search.q}': `;
        text = search.match;
        at = Math.max(0, text.indexOf(search.q));
      }
      const pw = strip(prompt).length;
      let o = curRow > 0 ? `${ESC}${curRow}A` : '';
      o += `\r${ESC}J${prompt}${text}`;
      const end = pw + text.length;
      if (end > 0 && end % cols === 0) o += '\r\n';
      const endRow = Math.floor(end / cols), tRow = Math.floor((pw + at) / cols), tCol = (pw + at) % cols;
      if (endRow > tRow) o += `${ESC}${endRow - tRow}A`;
      o += `\r${tCol ? `${ESC}${tCol}C` : ''}`;
      curRow = tRow;
      term.write(o);
    }
    function newPrompt() {
      buf = ''; cur = 0; curRow = 0; search = null; lastTab = false;
      shownPrompt = userPrompt();
      drawLine();
    }
    // Write command output so that the next prompt starts on a fresh line.
    function print(text, cb) {
      let s = String(text ?? '');
      if (s && !s.endsWith('\n')) s += '\n';
      term.write(s, cb);
    }
    const snapshotScreen = () => {
      if (!serializer) return '';
      try { return serializer.serialize({ scrollback: 1000, excludeAltBuffer: true, excludeModes: true }); } catch { return ''; }
    };
    // ---------- server-saved lab (tests) ----------
    // Requests go out one at a time, in order (chain), so a reset can never overtake a save.
    let labRun = (labState && labState.run) || null, chain = Promise.resolve(), queued = false, dead = false, labTimer = 0;
    const setSave = (text, cls = '') => { saveState.textContent = text; saveState.className = `term-save ${cls}`; };
    const labNote = root.closest('fieldset') && root.closest('fieldset').querySelector('[data-lab-note]');
    const showExpiry = (iso) => {
      if (!labNote || !iso) return;
      const when = new Date(iso).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
      labNote.innerHTML = `Your work in this lab is saved as you type. It is kept until <strong data-lab-expires>${escHtml(when)}</strong>, a week after you started it. If the test is not submitted by then, the lab is cleared.`;
    };
    function postLab(body) {
      return fetch(labSave, { method: 'POST', credentials: 'same-origin', keepalive: JSON.stringify(body).length < 60000,
        headers: { 'content-type': 'application/json', 'x-csrf-token': csrfToken() }, body: JSON.stringify(body) })
        .then((r) => r.json().catch(() => ({ ok: false, error: `The server answered ${r.status}.` })).then((j) => ({ status: r.status, j })));
    }
    function labFailed(status, j) {
      if (status === 409 && j.expired) {
        // The week ran out while this page was open: the server deleted the work, so start over here too.
        labRun = null;
        restart(`\x1b[33m${j.error}\x1b[0m\n`);
        setSave('Lab restarted', 'warn');
        return;
      }
      if (status === 409 || status === 404) {
        dead = true;
        setSave('Not saved', 'bad');
        term.write(`\r\n\x1b[31m${j.error || 'This lab can no longer be saved.'} Your typing here is no longer saved.\x1b[0m\r\n`);
        newPrompt();
        return;
      }
      setSave('Not saved: retrying', 'bad');
      clearTimeout(labTimer);
      labTimer = setTimeout(pushLab, 5000);
    }
    function pushLab() {
      if (dead || queued) return chain;
      queued = true;
      chain = chain.then(() => {
        queued = false;
        if (dead) return null;
        setSave('Saving…');
        // Read at send time, so a burst of inputs goes out as one save of the latest state.
        return postLab({ run: labRun, log: ex.log, hist: hist.slice(-200), screen: snapshotScreen() })
          .then(({ status, j }) => { if (status === 200 && j.ok) { labRun = j.run; setSave('Saved', 'good'); showExpiry(j.expiresAt); } else labFailed(status, j); })
          .catch(() => labFailed(0, {}));
      });
      return chain;
    }
    function resetLab() {
      chain = chain.then(() => postLab({ run: labRun, reset: true })
        .then(({ status, j }) => {
          if (status === 200) { labRun = null; setSave('Lab restarted'); } else labFailed(status, j);
        })
        .catch(() => labFailed(0, {})));
    }
    const flushLab = () => chain;
    if (labSave) { pendingFlushes.add(flushLab); hookFormFlush(root.closest('form')); }

    // Saved after a command's output and before the next prompt is drawn, so a restore redraws only the prompt.
    const save = () => {
      if (labSave) { pushLab(); return; }
      if (!persist) return;
      try { localStorage.setItem(key, JSON.stringify({ ex: ex.toJSON(), hist: hist.slice(-200), screen: snapshotScreen() })); } catch { /* storage full or blocked */ }
    };
    const welcome = () => `\x1b[2m${tasks.length ? 'Work through the tasks on the left. ' : ''}Type \x1b[0;1mhelp\x1b[0;2m to see what this terminal can do. It is a simulation: nothing here touches a real computer.\x1b[0m\n`;
    const fresh = () => {
      let note = '';
      try { ex = new Exercise(cfg); } catch (e) { ex = new Exercise({ ...cfg, setup: [] }); note = `\x1b[31mThis exercise's setup failed: ${e.message}\x1b[0m\n`; }
      sim = ex.sim; hist = []; hintShown = false; histPos = 0; askPrompt = null;
      print(note + welcome());
    };
    const load = () => {
      if (labSave) {
        if (!labState || !labState.run || !Array.isArray(labState.log)) return false;
        try {
          ex = replayExercise(cfg, labState.log);
          sim = ex.sim; hist = labState.hist || []; histPos = hist.length;
          if (labState.screen) term.write(labState.screen);
          setSave('Saved', 'good');
          return true;
        } catch { return false; }
      }
      if (!persist) return false;
      try {
        const saved = JSON.parse(localStorage.getItem(key) || 'null');
        if (!saved || !saved.ex) return false;
        ex = Exercise.load(cfg, saved.ex);
        sim = ex.sim; hist = saved.hist || []; histPos = hist.length;
        if (saved.screen) term.write(saved.screen);
        return true;
      } catch { return false; }
    };

    // ---------- tasks ----------
    const renderTasks = () => {
      if (!tasks.length) { progress.textContent = 'Sandbox'; return; }
      list.innerHTML = '';
      tasks.forEach((t, i) => {
        const li = el('li', i < ex.done ? 'done' : i === ex.done ? 'current' : 'todo', `<span class="term-tick" aria-hidden="true">${i < ex.done ? '✓' : i + 1}</span><span class="term-task-text">${t.html || escHtml(t.text)}</span>`);
        if (i < ex.done) li.setAttribute('aria-label', `Done: ${t.text}`);
        list.append(li);
      });
      progress.textContent = `${Math.min(ex.done, tasks.length)}/${tasks.length} tasks`;
      progress.classList.toggle('complete', ex.done >= tasks.length);
      doneBox.hidden = ex.done < tasks.length;
      redoNote.hidden = !(serverDone() && ex.done < tasks.length);
      const curTask = tasks[ex.done];
      hintBox.innerHTML = '';
      if (curTask && curTask.hintHtml) {
        if (hintShown) hintBox.append(el('div', 'term-hint-text', `<strong>Hint:</strong> ${curTask.hintHtml}`));
        else {
          const b = el('button', 'term-btn small', 'Stuck? Show a hint');
          b.type = 'button';
          b.addEventListener('click', () => { hintShown = true; renderTasks(); term.focus(); });
          hintBox.append(b);
        }
      }
      const curLi = list.querySelector('li.current');
      // Keep the current task in view inside the list (without scrolling the page).
      if (curLi && aside.scrollHeight > aside.clientHeight) {
        const a = aside.getBoundingClientRect(), r = curLi.getBoundingClientRect();
        if (r.top < a.top || r.bottom > a.bottom) aside.scrollTop += r.top - a.top - 16;
      }
    };
    // After an input: refresh the task list, celebrate tasks that just finished, and return a line to print.
    function taskNote(finished) {
      if (finished.length) hintShown = false;
      renderTasks();
      if (!finished.length) return '';
      root.classList.remove('flash');
      void root.offsetWidth;
      root.classList.add('flash');
      if (ex.complete) report();
      return `\x1b[32m✓ Task${finished.length > 1 ? 's' : ''} ${finished.join(', ')} complete${ex.complete ? '. All tasks done!' : ''}\x1b[0m\n`;
    }
    const doneMsg = (html) => { doneBox.innerHTML = html; if (!doneBox.hidden) aside.scrollTop = aside.scrollHeight; };
    const defaultDone = () => doneMsg(labSave
      ? '<strong>All tasks complete.</strong> Your work is saved. Submit the test when you are ready.'
      : `<strong>All tasks complete.</strong> ${reportUrl ? (serverDone() ? 'Your progress is saved.' : '') : ''} Keep experimenting, or press Reset to try it again from scratch.`);
    // Tell the server; on success, unlock the next-lesson button on the page without a reload.
    function report() {
      if (!reportUrl || reporting) return;
      if (serverDone()) { defaultDone(); return; }
      reporting = true;
      doneMsg('<strong>All tasks complete.</strong> Saving your progress…');
      const csrf = (document.querySelector('meta[name="csrf"]') || {}).content || '';
      fetch(reportUrl, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json', 'x-csrf-token': csrf }, body: JSON.stringify({ log: ex.log }) })
        .then((r) => r.json().catch(() => ({ ok: false, error: `The server answered ${r.status}. Reload the page and try again.` })))
        .then((j) => {
          reporting = false;
          if (!j.ok) { failed(j.error || 'Could not save your progress.'); return; }
          const doneList = new Set((lessonEl.dataset.terminalsDone || '').split(',').filter(Boolean));
          doneList.add(String(index));
          lessonEl.dataset.terminalsDone = [...doneList].join(',');
          unlocked(j);
        })
        .catch(() => { reporting = false; failed('Could not reach the server to save your progress.'); });
    }
    function failed(msg) {
      doneMsg(`<strong>All tasks complete, but not saved yet.</strong> ${escHtml(msg)} `);
      const b = el('button', 'term-btn small', 'Try again');
      b.type = 'button';
      b.addEventListener('click', report);
      doneBox.append(b);
    }
    function unlocked(j) {
      if (j.next) {
        doneMsg(`<strong>Lab complete!</strong> The next lesson is unlocked. <a class="term-next" href="${escHtml(j.next.url)}">${escHtml(j.next.title)} →</a>`);
        const a = document.querySelector('[data-next-lesson]');
        if (a) { a.href = j.next.url; a.classList.remove('locked'); a.removeAttribute('aria-disabled'); a.removeAttribute('role'); a.removeAttribute('title'); a.textContent = `${j.next.title} →`; a.classList.add('just-unlocked'); }
      } else if (j.last) doneMsg('<strong>Lab complete!</strong> That was the last lesson in this course.');
      else doneMsg('<strong>This terminal is complete.</strong> Finish the other practice terminal on this page to unlock the next lesson.');
      const gate = document.querySelector('[data-gate]');
      if (gate && j.lessonFinished) { gate.classList.add('done'); gate.innerHTML = `<p><strong>✓ Practice lab complete.</strong> ${j.next ? 'The next lesson is unlocked.' : 'That was the last lesson in this course.'}</p>`; }
    }
    function drawGraph() {
      if (!GitViz || graph.hidden) return;
      const m = GitViz.graphModel(sim);
      if (!m) { graphBody.innerHTML = '<p class="term-graph-empty">No repository yet. Run <code>git init</code> to create one.</p>'; return; }
      graphBody.innerHTML = GitViz.renderGraph(m, { theme: 'dark', background: false });
      const svg = graphBody.querySelector('svg');
      if (svg) { svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', GitViz.describeGraph(m)); }
      graphBody.scrollLeft = graphBody.scrollWidth;
    }

    // ---------- running commands ----------
    function handle({ res, finished }) {
      let o = '';
      if (res.clear) o += `${ESC}H${ESC}2J${ESC}3J`;
      if (res.out) o += res.out.endsWith('\n') ? res.out : `${res.out}\n`;
      askPrompt = res.prompt || null;
      o += taskNote(finished);
      drawGraph();
      if (res.editor) {
        term.write(o);
        nano = new Nano(term, res.editor, (act) => { nano = null; handle(act.close ? ex.editorClose() : ex.editorSave(act.save)); });
        return;
      }
      print(o, save);
      newPrompt();
    }
    function run(line) {
      // Finish the line: cursor after the text, then a new row for the output.
      cur = buf.length; search = null; drawLine(); term.write('\r\n');
      if (askPrompt) { askPrompt = null; handle(ex.answer(line)); return; }
      if (line.trim() && hist[hist.length - 1] !== line) hist.push(line);
      histPos = hist.length; draft = '';
      handle(ex.command(line));
    }

    // ---------- line editing (bash/readline keys) ----------
    const wordLeft = () => { const m = buf.slice(0, cur).match(/[^\s/]*[\s/]*$/); return Math.max(0, cur - (m && m[0].length ? m[0].length : 1)); };
    const wordRight = () => { const m = buf.slice(cur).match(/^[\s/]*[^\s/]*/); return Math.min(buf.length, cur + (m && m[0].length ? m[0].length : 1)); };
    const searchFrom = (q, start) => { for (let i = start; i >= 0; i--) if (hist[i].includes(q)) return i; return -1; };
    function searchKey(k) {
      if (k === '\x12') { // Ctrl+R again: an older match
        const i = search.q ? searchFrom(search.q, search.idx - 1) : -1;
        if (i >= 0) { search.idx = i; search.match = hist[i]; search.failed = false; } else search.failed = true;
        return undefined;
      }
      if (k === '\x03' || k === '\x07') { search = null; return undefined; }
      if (k === '\x7f' || k === '\b') search.q = search.q.slice(0, -1);
      else if (isPrintable(k)) search.q += k;
      else { // any other key takes the match into the line, then does its usual job
        buf = search.match; cur = Math.max(0, buf.indexOf(search.q)); search = null;
        if (k === '\x1b') return undefined;
        return lineKey(k);
      }
      const i = searchFrom(search.q, hist.length - 1);
      if (i >= 0) { search.idx = i; search.match = hist[i]; search.failed = false; } else search.failed = true;
      return undefined;
    }
    function lineKey(k) {
      if (k !== '\t') lastTab = false;
      if (isPrintable(k)) { buf = buf.slice(0, cur) + k + buf.slice(cur); cur++; return undefined; }
      switch (k) {
        case '\r': case '\n': run(buf); return 'ran';
        case '\x7f': case '\b': if (cur > 0) { buf = buf.slice(0, cur - 1) + buf.slice(cur); cur--; } break;
        case '\x1b[3~': case '\x04': if (cur < buf.length) buf = buf.slice(0, cur) + buf.slice(cur + 1); break;
        case '\x1b[D': case '\x1bOD': case '\x02': cur = Math.max(0, cur - 1); break;
        case '\x1b[C': case '\x1bOC': case '\x06': cur = Math.min(buf.length, cur + 1); break;
        case '\x1b[1;5D': case '\x1b[1;3D': case '\x1bb': cur = wordLeft(); break;
        case '\x1b[1;5C': case '\x1b[1;3C': case '\x1bf': cur = wordRight(); break;
        case '\x1b[H': case '\x1bOH': case '\x1b[1~': case '\x01': cur = 0; break;
        case '\x1b[F': case '\x1bOF': case '\x1b[4~': case '\x05': cur = buf.length; break;
        case '\x0b': killed = buf.slice(cur); buf = buf.slice(0, cur); break;
        case '\x15': killed = buf.slice(0, cur); buf = buf.slice(cur); cur = 0; break;
        case '\x17': case '\x1b\x7f': { const s = wordLeft(); killed = buf.slice(s, cur); buf = buf.slice(0, s) + buf.slice(cur); cur = s; break; }
        case '\x1bd': { const e = wordRight(); killed = buf.slice(cur, e); buf = buf.slice(0, cur) + buf.slice(e); break; }
        case '\x19': buf = buf.slice(0, cur) + killed + buf.slice(cur); cur += killed.length; break;
        case '\x14': if (cur > 0 && buf.length > 1) { const i = cur === buf.length ? cur - 1 : cur; buf = buf.slice(0, i - 1) + buf[i] + buf[i - 1] + buf.slice(i + 1); cur = Math.min(buf.length, i + 1); } break;
        case '\x1b[A': case '\x1bOA': case '\x10':
          if (askPrompt || histPos === 0) break;
          if (histPos === hist.length) draft = buf;
          histPos--; buf = hist[histPos]; cur = buf.length; break;
        case '\x1b[B': case '\x1bOB': case '\x0e':
          if (askPrompt || histPos >= hist.length) break;
          histPos++; buf = histPos === hist.length ? draft : hist[histPos]; cur = buf.length; break;
        case '\x1b[5~': term.scrollPages(-1); return 'ran';
        case '\x1b[6~': term.scrollPages(1); return 'ran';
        case '\x12': if (!askPrompt) search = { q: '', match: '', idx: hist.length, failed: false }; break;
        case '\x0c': term.write(`${ESC}H${ESC}2J`); curRow = 0; break;
        case '\x03':
          cur = buf.length; drawLine(); term.write('^C\r\n');
          if (askPrompt) { askPrompt = null; ex.cancelPrompt(); save(); }
          histPos = hist.length;
          newPrompt();
          return 'ran';
        case '\t': {
          if (askPrompt) break;
          const head = buf.slice(0, cur);
          const c = sim.complete(head);
          if (c.line !== head) { buf = c.line + buf.slice(cur); cur = c.line.length; break; }
          if (!c.options.length) break;
          if (!lastTab) { lastTab = true; break; } // like bash: a second Tab lists the choices
          lastTab = false;
          const keep = cur;
          cur = buf.length; drawLine();
          const w = Math.max(...c.options.map((x) => x.length)) + 2, per = Math.max(1, Math.floor(term.cols / w));
          let o = '\r\n';
          c.options.forEach((x, i) => { o += x.padEnd(w); if ((i + 1) % per === 0 && i < c.options.length - 1) o += '\r\n'; });
          term.write(`${o}\r\n`);
          curRow = 0; cur = keep;
          break;
        }
        default:
      }
      return undefined;
    }
    term.onData((data) => {
      if (nano) { nano.keys(data); return; }
      // Pasting several lines runs them one after another, as a real shell does.
      for (const k of keys(data)) {
        if (nano) { nano.keys(k); continue; }
        const r = search ? searchKey(k) : lineKey(k);
        if (r !== 'ran' && !nano) drawLine();
      }
    });

    // ---------- sizing ----------
    const refit = () => {
      if (!fit || !host.clientWidth) return;
      try { fit.fit(); } catch { /* not laid out yet */ }
    };
    term.onResize(() => {
      if (nano) nano.render();
      else curRow = Math.floor((strip(shownPrompt).length + cur) / term.cols);
    });
    let raf = 0;
    if (window.ResizeObserver) new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(refit); }).observe(host);
    refit();
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(refit);

    function restart(note) {
      nano = null;
      term.reset();
      if (note) term.write(note);
      fresh();
      renderTasks();
      drawGraph();
      print('', labSave ? null : save);
      newPrompt();
    }
    resetBtn.addEventListener('click', () => {
      if (!window.confirm(labSave ? 'Start this lab again? Everything you did in it is deleted, including any finished tasks.' : 'Start this exercise again? Your work in this terminal will be cleared.')) return;
      if (persist) localStorage.removeItem(key);
      if (labSave && !dead) { clearTimeout(labTimer); resetLab(); }
      restart();
      defaultDone();
      term.focus();
    });

    if (!load()) fresh();
    renderTasks();
    defaultDone();
    drawGraph();
    newPrompt();
    // A lab finished earlier but never saved to the server (offline, say) is reported now.
    if (ex.complete && reportUrl && !serverDone()) report();
  }

  function mountAll(scope = document, opts = {}) {
    scope.querySelectorAll('.git-term[data-term]').forEach((node, i) => mount(node, i, opts));
  }
  window.TrainHubTerm = { mountAll };
  mountAll(document);
})();
