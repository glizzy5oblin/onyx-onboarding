'use strict';
/*
 * TrainHub git simulator.
 * A small, deterministic, in-memory model of a Unix shell and git, so lessons can include a practice
 * terminal that runs in the browser with no server and no real git. Same input, same hashes: the clock is fake.
 * Works in the browser (window.GitSim) and in Node (require) for tests.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GitSim = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  // ---------- small helpers ----------
  const ANSI = { red: 31, green: 32, yellow: 33, blue: 34, magenta: 35, cyan: 36, bold: 1, dim: 2 };
  const col = (c, s) => `\x1b[${ANSI[c]}m${s}\x1b[0m`;
  const strip = (s) => String(s).replace(/\x1b\[[0-9;]*m/g, '');
  const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
  const clone = (o) => JSON.parse(JSON.stringify(o));
  const keysOf = (...objs) => [...new Set(objs.flatMap((o) => Object.keys(o || {})))].sort();
  const sameTree = (a, b) => { const ka = Object.keys(a), kb = Object.keys(b); return ka.length === kb.length && ka.every((k) => a[k] === b[k]); };

  class Fail extends Error { constructor(msg, code = 1) { super(msg); this.code = code; } }
  const fail = (msg, code) => { throw new Fail(msg, code); };

  function fnv(str, seed) {
    let h = seed >>> 0;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
    return h;
  }
  function sha(str) {
    let out = '';
    for (let i = 0; i < 5; i++) out += fnv(`${i}:${str}`, (2166136261 ^ Math.imul(i + 1, 0x9e3779b9)) >>> 0).toString(16).padStart(8, '0');
    return out;
  }

  function globRe(g, slashes) {
    let re = '';
    for (let i = 0; i < g.length; i++) {
      const ch = g[i];
      if (ch === '*') {
        if (g[i + 1] === '*') { re += '.*'; i++; if (g[i + 1] === '/') i++; } else re += slashes ? '.*' : '[^/]*';
      } else if (ch === '?') re += '[^/]';
      else re += ch.replace(/[.+^${}()|[\]\\]/g, '\\$&');
    }
    return new RegExp(`^${re}$`);
  }
  const hasGlob = (s) => /[*?]/.test(s);

  // ---------- diffs and merges ----------
  function lines(s) {
    if (s === undefined || s === null || s === '') return [];
    const a = String(s).split('\n');
    if (a[a.length - 1] === '') a.pop();
    return a;
  }
  const joinLines = (a) => (a.length ? `${a.join('\n')}\n` : '');

  function lcsOps(a, b) {
    const n = a.length, m = b.length;
    const dp = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    const ops = [];
    let i = 0, j = 0;
    while (i < n && j < m) {
      if (a[i] === b[j]) { ops.push({ t: ' ', s: a[i] }); i++; j++; }
      else if (dp[i + 1][j] >= dp[i][j + 1]) ops.push({ t: '-', s: a[i++] });
      else ops.push({ t: '+', s: b[j++] });
    }
    while (i < n) ops.push({ t: '-', s: a[i++] });
    while (j < m) ops.push({ t: '+', s: b[j++] });
    // Within each change run, show deletions before additions, as git does.
    const out = [];
    for (let k = 0; k < ops.length;) {
      if (ops[k].t === ' ') { out.push(ops[k++]); continue; }
      const run = [];
      while (k < ops.length && ops[k].t !== ' ') run.push(ops[k++]);
      out.push(...run.filter((o) => o.t === '-'), ...run.filter((o) => o.t === '+'));
    }
    return out;
  }

  // Number the ops and group change runs into blocks (used by add -p) and hunks (used by diff).
  function annotate(ops) {
    let a = 1, b = 1, block = -1, inRun = false;
    return ops.map((o) => {
      if (o.t !== ' ' && !inRun) { block++; inRun = true; }
      if (o.t === ' ') inRun = false;
      const r = { ...o, a, b, block: o.t === ' ' ? -1 : block };
      if (o.t !== '+') a++;
      if (o.t !== '-') b++;
      return r;
    });
  }
  function hunkRanges(ann, ctx = 3, onlyBlock = null) {
    const idx = ann.map((o, k) => (o.t !== ' ' && (onlyBlock === null || o.block === onlyBlock) ? k : -1)).filter((k) => k >= 0);
    if (!idx.length) return [];
    const res = [];
    let s = Math.max(0, idx[0] - ctx), e = Math.min(ann.length - 1, idx[0] + ctx);
    for (const k of idx.slice(1)) {
      if (k - ctx <= e + 1) e = Math.min(ann.length - 1, k + ctx);
      else { res.push([s, e]); s = Math.max(0, k - ctx); e = Math.min(ann.length - 1, k + ctx); }
    }
    res.push([s, e]);
    return res;
  }
  function hunkText(ann, [s, e], onlyBlock = null) {
    // When showing a single block, other blocks' changes appear as their old lines (context).
    const body = ann.slice(s, e + 1).flatMap((o) => {
      if (onlyBlock === null || o.t === ' ' || o.block === onlyBlock) return [o];
      return o.t === '-' ? [{ ...o, t: ' ' }] : [];
    });
    const aLen = body.filter((o) => o.t !== '+').length, bLen = body.filter((o) => o.t !== '-').length;
    const first = ann[s];
    const aStart = aLen ? first.a : first.a - 1, bStart = bLen ? first.b : first.b - 1;
    const range = (st, len) => (len === 1 ? `${st}` : `${st},${len}`);
    return [col('cyan', `@@ -${range(aStart, aLen)} +${range(bStart, bLen)} @@`),
      ...body.map((o) => (o.t === '+' ? col('green', `+${o.s}`) : o.t === '-' ? col('red', `-${o.s}`) : ` ${o.s}`))];
  }
  function fileDiff(path, oldS, newS) {
    const out = [col('bold', `diff --git a/${path} b/${path}`)];
    if (oldS === undefined) out.push(col('bold', 'new file mode 100644'));
    if (newS === undefined) out.push(col('bold', 'deleted file mode 100644'));
    const id = (s) => (s === undefined ? '0000000' : sha(`blob ${s}`).slice(0, 7));
    out.push(col('bold', `index ${id(oldS)}..${id(newS)}${oldS !== undefined && newS !== undefined ? ' 100644' : ''}`));
    out.push(col('bold', `--- ${oldS === undefined ? '/dev/null' : `a/${path}`}`), col('bold', `+++ ${newS === undefined ? '/dev/null' : `b/${path}`}`));
    const ann = annotate(lcsOps(lines(oldS), lines(newS)));
    for (const r of hunkRanges(ann)) out.push(...hunkText(ann, r));
    return out;
  }
  function treeDiff(a, b, filter) {
    const out = [];
    for (const p of keysOf(a, b)) if (a[p] !== b[p] && (!filter || filter(p))) out.push(...fileDiff(p, a[p], b[p]));
    return out;
  }
  function diffStat(a, b, filter, { create = false } = {}) {
    const rows = [];
    let ins = 0, del = 0;
    for (const p of keysOf(a, b)) {
      if (a[p] === b[p] || (filter && !filter(p))) continue;
      const ops = lcsOps(lines(a[p]), lines(b[p]));
      const i = ops.filter((o) => o.t === '+').length, d = ops.filter((o) => o.t === '-').length;
      ins += i; del += d;
      rows.push({ p, i, d, created: a[p] === undefined, deleted: b[p] === undefined });
    }
    if (!rows.length) return { rows, summary: '', lines: [] };
    let summary = ` ${plural(rows.length, 'file')} changed`;
    if (ins || !del) summary += `, ${ins} insertion${ins === 1 ? '' : 's'}(+)`;
    if (del) summary += `, ${del} deletion${del === 1 ? '' : 's'}(-)`;
    const w = Math.max(...rows.map((r) => r.p.length));
    const out = rows.map((r) => ` ${r.p.padEnd(w)} | ${String(r.i + r.d).padStart(2)} ${col('green', '+'.repeat(Math.min(r.i, 30)))}${col('red', '-'.repeat(Math.min(r.d, 30)))}`);
    const modes = create ? rows.filter((r) => r.created || r.deleted).map((r) => ` ${r.created ? 'create' : 'delete'} mode 100644 ${r.p}`) : [];
    return { rows, summary, lines: out, modes };
  }

  function lcsMap(a, b) {
    const map = new Array(a.length).fill(-1);
    let i = 0, j = 0;
    for (const o of lcsOps(a, b)) {
      if (o.t === ' ') { map[i] = j; i++; j++; } else if (o.t === '-') i++; else j++;
    }
    return map;
  }
  // Line-level three-way merge (diff3). Returns merged text and whether it has conflict markers.
  function merge3(base, ours, theirs, labelO, labelT) {
    const B = lines(base), O = lines(ours), T = lines(theirs);
    const mo = lcsMap(B, O), mt = lcsMap(B, T);
    const eq = (x, y) => x.length === y.length && x.every((v, k) => v === y[k]);
    const out = [];
    let conflict = false, i = 0, io = 0, it = 0;
    for (;;) {
      let k = i;
      while (k < B.length && (mo[k] < 0 || mt[k] < 0)) k++;
      const eo = k < B.length ? mo[k] : O.length, et = k < B.length ? mt[k] : T.length;
      const b = B.slice(i, k), o = O.slice(io, eo), t = T.slice(it, et);
      if (eq(o, t)) out.push(...o);
      else if (eq(o, b)) out.push(...t);
      else if (eq(t, b)) out.push(...o);
      else { conflict = true; out.push(`<<<<<<< ${labelO}`, ...o, '=======', ...t, `>>>>>>> ${labelT}`); }
      if (k >= B.length) break;
      out.push(B[k]);
      i = k + 1; io = eo + 1; it = et + 1;
    }
    return { text: joinLines(out), conflict };
  }
  function mergeTrees(base, ours, theirs, labelO, labelT) {
    const tree = {}, conflicts = {};
    for (const p of keysOf(base, ours, theirs)) {
      const b = base[p], o = ours[p], t = theirs[p];
      if (o === t) { if (o !== undefined) tree[p] = o; }
      else if (o === b) { if (t !== undefined) tree[p] = t; }
      else if (t === b) { if (o !== undefined) tree[p] = o; }
      else if (o === undefined || t === undefined) { conflicts[p] = o === undefined ? 'deleted by us' : 'deleted by them'; tree[p] = o === undefined ? t : o; }
      else {
        const m = merge3(b, o, t, labelO, labelT);
        tree[p] = m.text;
        if (m.conflict) conflicts[p] = b === undefined ? 'both added' : 'both modified';
      }
    }
    return { tree, conflicts };
  }

  // ---------- shell tokenizer ----------
  function tokenize(line) {
    const toks = [];
    let cur = null, glob = false, i = 0;
    const push = () => { if (cur !== null) toks.push({ v: cur, glob }); cur = null; glob = false; };
    while (i < line.length) {
      const ch = line[i];
      if (ch === "'") {
        const j = line.indexOf("'", i + 1);
        if (j < 0) fail('bash: unexpected end of line: missing closing quote (\')', 2);
        cur = (cur ?? '') + line.slice(i + 1, j); i = j + 1; continue;
      }
      if (ch === '"') {
        let j = i + 1, s = '';
        while (j < line.length && line[j] !== '"') {
          if (line[j] === '\\' && j + 1 < line.length && '"\\$`'.includes(line[j + 1])) { s += line[j + 1]; j += 2; } else s += line[j++];
        }
        if (j >= line.length) fail('bash: unexpected end of line: missing closing quote (")', 2);
        cur = (cur ?? '') + s; i = j + 1; continue;
      }
      if (ch === '\\' && i + 1 < line.length) { cur = (cur ?? '') + line[i + 1]; i += 2; continue; }
      if (/\s/.test(ch)) { push(); i++; continue; }
      const two = line.slice(i, i + 2);
      if (two === '&&' || two === '||' || two === '>>') { push(); toks.push({ op: two }); i += 2; continue; }
      if (ch === ';' || ch === '|' || ch === '>') { push(); toks.push({ op: ch }); i++; continue; }
      if (ch === '#' && cur === null) break;
      if (ch === '*' || ch === '?') glob = true;
      cur = (cur ?? '') + ch; i++;
    }
    push();
    return toks;
  }

  const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const START = Date.UTC(2026, 0, 5, 9, 0, 0);
  function gitDate(t) {
    const d = new Date(START + t * 60000);
    const p = (n) => String(n).padStart(2, '0');
    return `${DAYS[d.getUTCDay()]} ${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())} ${d.getUTCFullYear()} +0000`;
  }

  const SHELL_CMDS = ['help', 'clear', 'pwd', 'ls', 'cd', 'cat', 'echo', 'printf', 'touch', 'mkdir', 'rm', 'mv', 'cp', 'nano', 'vim', 'vi', 'code', 'edit', 'grep', 'head', 'tail', 'wc', 'history', 'whoami', 'git', 'teammate', 'true', 'false', 'less', 'more', 'tree'];
  const GIT_CMDS = ['add', 'bisect', 'branch', 'checkout', 'cherry-pick', 'commit', 'config', 'diff', 'fetch', 'grep', 'help', 'init', 'log', 'merge', 'mv', 'pull', 'push', 'rebase', 'reflog', 'remote', 'reset', 'restore', 'revert', 'rev-parse', 'rm', 'show', 'stash', 'status', 'switch', 'tag', 'version'];
  const NOT_SIMULATED = ['format-patch', 'am', 'range-diff', 'apply', 'hook', 'worktree', 'submodule', 'gc', 'filter-branch', 'filter-repo', 'clone', 'blame', 'archive', 'notes', 'clean', 'shortlog', 'describe', 'request-pull', 'send-email', 'fsck', 'sparse-checkout', 'maintenance', 'lfs', 'citool', 'gui', 'gitk'];

  // ======================================================================
  // Every check name _check understands (so a misspelt one can be reported to the lab's author).
  const CHECK_KINDS = new Set(['ancestor', 'annotated', 'bisect-found', 'bisect-ready', 'bisecting', 'branch', 'branch-commits', 'clean', 'commits', 'committed', 'config', 'conflict', 'cwd', 'detached', 'dir', 'file', 'history-lacks', 'ignored', 'linear', 'log-has', 'log-lacks', 'merge-commit', 'merging', 'message', 'messages-match', 'modified', 'no-op', 'nobranch', 'nofile', 'notag', 'on', 'pushed', 'ran', 'rebasing', 'reflog-has', 'remote', 'remote-branch', 'remote-tag', 'repo', 'same', 'same-tree', 'server-lacks', 'staged', 'stash', 'synced', 'tag', 'teammate-done', 'tracked', 'tracking', 'unstaged', 'untracked', 'upstream']);

  class Sim {
    constructor(opts = {}) {
      this.s = {
        files: {}, dirs: {}, cwd: '', clock: 0, history: [],
        user: opts.user || 'Learner', email: opts.email || `${String(opts.user || 'learner').toLowerCase().replace(/[^a-z0-9]+/g, '.')}@example.com`,
        home: opts.home || '', host: opts.host || 'trainhub',
        config: {}, repo: null, servers: {}, teammates: opts.teammates || [], teammateName: opts.teammateName || 'Jeff', protect: opts.protect || [],
      };
      this.cmdLog = [];
    }
    static load(json) { const sim = new Sim(); sim.s = typeof json === 'string' ? JSON.parse(json) : json; return sim; }
    toJSON() { return clone(this.s); }

    // ---------- filesystem ----------
    resolve(p) {
      if (p === undefined || p === '') return this.s.cwd;
      const abs = p === '~' || p.startsWith('~/') || p.startsWith('/');
      const parts = abs ? [] : (this.s.cwd ? this.s.cwd.split('/') : []);
      let rest = p.replace(/^~\/?/, '').replace(/^\/+/, '');
      if (abs && p.startsWith('/')) rest = rest.replace(new RegExp(`^home/[^/]+/?`), '');
      if (abs && this.s.home && (rest === this.s.home || rest.startsWith(`${this.s.home}/`))) rest = rest.slice(this.s.home.length + 1);
      for (const seg of rest.split('/')) {
        if (!seg || seg === '.') continue;
        if (seg === '..') { if (!parts.length) return null; parts.pop(); } else parts.push(seg);
      }
      return parts.join('/');
    }
    isDir(p) {
      if (p === '') return true;
      if (this.s.dirs[p]) return true;
      return Object.keys(this.s.files).some((f) => f.startsWith(`${p}/`));
    }
    isFile(p) { return Object.prototype.hasOwnProperty.call(this.s.files, p); }
    writeFile(p, content) {
      if (p === null || p === '') fail('bash: cannot write there');
      if (this.isDir(p)) fail(`bash: ${p}: Is a directory`);
      const parent = p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '';
      if (parent && !this.isDir(parent)) fail(`bash: ${p}: No such file or directory`);
      if (this.inGitDir(p)) fail('bash: the .git folder is managed by the simulator and cannot be edited here');
      this.s.files[p] = content;
    }
    // A read-only view of a few files inside .git, so lessons can show how refs work.
    gitFile(p) {
      const r = this.s.repo;
      if (!r || !this.inGitDir(p)) return undefined;
      const sub = p.slice(this.joinRoot('.git').length + 1);
      if (sub === 'HEAD') return r.head.branch !== undefined ? `ref: refs/heads/${r.head.branch}\n` : `${r.head.id}\n`;
      if (sub === 'ORIG_HEAD' && r.origHead) return `${r.origHead}\n`;
      let m = sub.match(/^refs\/heads\/(.+)$/);
      if (m && r.branches[m[1]]) return `${r.branches[m[1]]}\n`;
      m = sub.match(/^refs\/remotes\/(.+)$/);
      if (m && r.tracking[m[1]]) return `${r.tracking[m[1]]}\n`;
      m = sub.match(/^refs\/tags\/(.+)$/);
      if (m && r.tags[m[1]]) return `${r.tags[m[1]].annotated ? r.tags[m[1]].id : r.tags[m[1]].target}\n`;
      if (sub === 'config') return `[core]\n\trepositoryformatversion = 0\n\tbare = false\n${Object.entries(r.remotes).map(([n, u]) => `[remote "${n}"]\n\turl = ${u}\n\tfetch = +refs/heads/*:refs/remotes/${n}/*\n`).join('')}`;
      return undefined;
    }
    gitDirList(p) {
      const r = this.s.repo;
      if (!r || (!this.inGitDir(p) && p !== this.joinRoot('.git'))) return undefined;
      const sub = p === this.joinRoot('.git') ? '' : p.slice(this.joinRoot('.git').length + 1);
      const names = (pre, keys) => [...new Set(keys.filter((k) => k.startsWith(pre)).map((k) => k.slice(pre.length).split('/')[0]))].sort();
      if (sub === '') return ['HEAD', 'config', 'description', 'hooks', 'index', 'info', 'logs', 'objects', 'refs'].concat(r.origHead ? ['ORIG_HEAD'] : []).sort();
      if (sub === 'refs') return ['heads', 'remotes', 'tags'];
      if (sub === 'refs/heads' || sub.startsWith('refs/heads/')) return names(sub === 'refs/heads' ? '' : `${sub.slice(11)}/`, Object.keys(r.branches));
      if (sub === 'refs/remotes' || sub.startsWith('refs/remotes/')) return names(sub === 'refs/remotes' ? '' : `${sub.slice(13)}/`, Object.keys(r.tracking));
      if (sub === 'refs/tags') return Object.keys(r.tags).sort();
      if (sub === 'objects' || sub === 'hooks' || sub === 'info' || sub === 'logs') return [];
      return undefined;
    }
    inGitDir(p) { const r = this.s.repo; return !!r && (p === this.joinRoot('.git') || p.startsWith(`${this.joinRoot('.git')}/`)); }
    joinRoot(p) { const root = this.s.repo ? this.s.repo.root : ''; return root ? (p ? `${root}/${p}` : root) : p; }
    displayPath(p) { const rel = [this.s.home, p].filter(Boolean).join('/'); return rel ? `~/${rel}` : '~'; }
    absPath(p) { return `/home/${this.s.user.toLowerCase()}${[this.s.home, p].filter(Boolean).map((x) => `/${x}`).join('')}`; }

    // ---------- repository views ----------
    get repo() { return this.s.repo; }
    needRepo() {
      const r = this.s.repo;
      if (!r || !(this.s.cwd === r.root || r.root === '' || this.s.cwd.startsWith(`${r.root}/`))) fail('fatal: not a git repository (or any of the parent directories): .git', 128);
      return r;
    }
    // Working tree, keyed by path relative to the repository root.
    wt() {
      const root = this.s.repo.root, out = {};
      for (const [p, c] of Object.entries(this.s.files)) {
        if (!root) out[p] = c;
        else if (p.startsWith(`${root}/`)) out[p.slice(root.length + 1)] = c;
      }
      return out;
    }
    wtSet(p, c) { const full = this.joinRoot(p); const parent = full.includes('/') ? full.slice(0, full.lastIndexOf('/')) : ''; if (parent) this.s.dirs[parent] = true; this.s.files[full] = c; }
    wtDel(p) { delete this.s.files[this.joinRoot(p)]; }
    // A path typed by the user, relative to the cwd, as a repo-relative path.
    repoPath(p) {
      const full = this.resolve(p);
      if (full === null) fail(`fatal: ${p}: '${p}' is outside repository`, 128);
      const root = this.s.repo.root;
      if (!root) return full;
      if (full === root) return '';
      if (!full.startsWith(`${root}/`)) fail(`fatal: ${p}: '${p}' is outside repository`, 128);
      return full.slice(root.length + 1);
    }
    // Repo-relative path shown relative to the cwd, as git does.
    rel(p) {
      const root = this.s.repo.root;
      const cwd = root ? (this.s.cwd === root ? '' : this.s.cwd.slice(root.length + 1)) : this.s.cwd;
      if (!cwd) return p;
      if (p.startsWith(`${cwd}/`)) return p.slice(cwd.length + 1);
      const up = cwd.split('/').length;
      return `${'../'.repeat(up)}${p}`;
    }
    ignoreRules() {
      const rules = [];
      const wt = this.wt();
      for (const [p, c] of Object.entries(wt)) {
        if (p !== '.gitignore' && !p.endsWith('/.gitignore')) continue;
        const base = p.includes('/') ? p.slice(0, p.lastIndexOf('/') + 1) : '';
        for (let line of lines(c)) {
          line = line.trim();
          if (!line || line.startsWith('#')) continue;
          let neg = false;
          if (line.startsWith('!')) { neg = true; line = line.slice(1); }
          const dirOnly = line.endsWith('/');
          if (dirOnly) line = line.slice(0, -1);
          const anchored = line.includes('/');
          if (line.startsWith('/')) line = line.slice(1);
          rules.push({ neg, dirOnly, anchored, base, re: globRe(line, false) });
        }
      }
      return rules;
    }
    isIgnored(p, rules = this.ignoreRules()) {
      let ignored = false;
      const parts = p.split('/');
      for (const r of rules) {
        if (r.base && !p.startsWith(r.base)) continue;
        const relp = p.slice(r.base.length);
        const relParts = relp.split('/');
        let hit = false;
        // Test the path and each of its parent folders.
        for (let k = 1; k <= relParts.length; k++) {
          const isLeaf = k === relParts.length;
          if (r.dirOnly && isLeaf) continue;
          const sub = relParts.slice(0, k).join('/');
          if (r.anchored ? r.re.test(sub) : r.re.test(relParts[k - 1])) { hit = true; break; }
        }
        if (hit) ignored = !r.neg;
      }
      return ignored && parts.length > 0;
    }

    // ---------- objects and refs ----------
    tick() { this.s.clock += 1; return this.s.clock; }
    who() { const cfg = this.cfg(); return `${cfg['user.name'] || this.s.user} <${cfg['user.email'] || this.s.email}>`; }
    cfg() { return { ...this.s.config, ...(this.s.repo ? this.s.repo.config : {}) }; }
    obj(id) { return this.s.repo.objects[id]; }
    tree(id) { return id ? clone(this.obj(id).tree) : {}; }
    mkCommit(tree, parents, message, author) {
      const time = this.tick();
      const a = author || this.who();
      const id = sha(JSON.stringify([tree, parents, message, a, time]));
      this.s.repo.objects[id] = { id, tree: clone(tree), parents, message, author: a, time };
      return id;
    }
    short(id) { return id ? id.slice(0, 7) : '0000000'; }
    subject(id) { return this.obj(id).message.split('\n')[0]; }
    headId() { const r = this.s.repo; return r.head.branch !== undefined ? r.branches[r.head.branch] : r.head.id; }
    headTree() { return this.tree(this.headId()); }
    curBranch() { return this.s.repo.head.branch; }
    setHead(id, msg) {
      const r = this.s.repo;
      if (r.head.branch !== undefined) r.branches[r.head.branch] = id; else r.head.id = id;
      this.reflog(id, msg);
    }
    reflog(id, msg) { this.s.repo.reflog.unshift({ id, msg }); }
    peelTag(name) { const t = this.s.repo.tags[name]; return t ? t.target : undefined; }
    rev(spec, { quiet = false } = {}) {
      const r = this.s.repo;
      const m = String(spec).match(/^(.*?)((?:[~^]\d*)*)$/);
      let base = m[1];
      const suffix = m[2];
      let id;
      if (base === '' || base === 'HEAD' || base === '@') id = this.headId();
      else if (base === 'ORIG_HEAD') id = r.origHead;
      else if (base === 'MERGE_HEAD') id = r.op && r.op.type === 'merge' ? r.op.theirs : undefined;
      else if (/^(HEAD|@)@\{(\d+)\}$/.test(base)) { const n = Number(base.match(/\{(\d+)\}/)[1]); id = r.reflog[n] && r.reflog[n].id; }
      else if (/^stash@\{(\d+)\}$/.test(base)) { const n = Number(base.match(/\{(\d+)\}/)[1]); id = r.stash[n] && r.stash[n].commit; }
      else {
        base = base.replace(/^refs\/heads\//, '').replace(/^refs\/remotes\//, '').replace(/^remotes\//, '').replace(/^refs\/tags\//, '');
        if (r.branches[base] !== undefined) id = r.branches[base];
        else if (r.tracking[base] !== undefined) id = r.tracking[base];
        else if (r.tags[base]) id = this.peelTag(base);
        else if (r.tracking[`${base}/HEAD`] !== undefined) id = r.tracking[`${base}/HEAD`];
        else if (/^[0-9a-f]{4,40}$/.test(base)) {
          const hits = Object.keys(r.objects).filter((k) => k.startsWith(base));
          if (hits.length === 1) id = hits[0];
          else if (hits.length > 1 && !quiet) fail(`error: short object ID ${base} is ambiguous`, 128);
        }
      }
      if (!id) {
        if (quiet) return undefined;
        if ((base === '' || base === 'HEAD') && this.curBranch() !== undefined) fail(`fatal: ambiguous argument 'HEAD': unknown revision or path not in the working tree.\nYour current branch '${this.curBranch()}' does not have any commits yet.`, 128);
        fail(`fatal: ambiguous argument '${spec}': unknown revision or path not in the working tree.\nUse '--' to separate paths from revisions, like this:\n'git <command> [<revision>...] -- [<file>...]'`, 128);
      }
      for (const sm of suffix.matchAll(/([~^])(\d*)/g)) {
        const n = sm[2] === '' ? 1 : Number(sm[2]);
        if (sm[1] === '~') {
          for (let k = 0; k < n; k++) { id = this.obj(id).parents[0]; if (!id) break; }
        } else if (n > 0) id = this.obj(id).parents[n - 1];
        if (!id) { if (quiet) return undefined; fail(`fatal: ambiguous argument '${spec}': unknown revision or path not in the working tree.`, 128); }
      }
      return id;
    }
    ancestors(id) {
      const seen = new Set(), stack = id ? [id] : [];
      while (stack.length) { const c = stack.pop(); if (seen.has(c)) continue; seen.add(c); stack.push(...this.obj(c).parents); }
      return seen;
    }
    isAncestor(a, b) { return !!a && !!b && this.ancestors(b).has(a); }
    mergeBase(a, b) {
      const anc = this.ancestors(a), q = [b], seen = new Set();
      while (q.length) { const c = q.shift(); if (seen.has(c)) continue; seen.add(c); if (anc.has(c)) return c; q.push(...this.obj(c).parents); }
      return undefined;
    }
    revList(include, exclude = []) {
      const ex = new Set();
      for (const e of exclude) for (const a of this.ancestors(e)) ex.add(a);
      const ids = new Set();
      for (const i of include) for (const a of this.ancestors(i)) if (!ex.has(a)) ids.add(a);
      return [...ids].map((i) => this.obj(i)).sort((x, y) => y.time - x.time).map((c) => c.id);
    }
    patchId(id) { const c = this.obj(id); return sha(strip(treeDiff(this.tree(c.parents[0]), c.tree).join('\n')).replace(/^index .*$/gm, '')); }
    decorations() {
      const r = this.s.repo, map = {};
      const add = (id, s) => { if (id) (map[id] = map[id] || []).push(s); };
      const hb = this.curBranch();
      if (hb === undefined) add(r.head.id, col('cyan', col('bold', 'HEAD')));
      for (const b of Object.keys(r.branches).sort()) {
        if (b === hb) add(r.branches[b], `${col('cyan', col('bold', 'HEAD ->'))} ${col('green', col('bold', b))}`);
      }
      for (const b of Object.keys(r.branches).sort()) if (b !== hb) add(r.branches[b], col('green', col('bold', b)));
      for (const t of Object.keys(r.tracking).sort()) add(r.tracking[t], col('red', col('bold', t)));
      for (const t of Object.keys(r.tags).sort()) add(this.peelTag(t), col('yellow', col('bold', `tag: ${t}`)));
      return map;
    }
    deco(id, map) { return map[id] ? ` ${col('yellow', '(')}${map[id].join(col('yellow', ', '))}${col('yellow', ')')}` : ''; }

    // Changes in the working tree and index relative to HEAD.
    changes() {
      const r = this.s.repo, head = this.headTree(), idx = r.index, wt = this.wt(), rules = this.ignoreRules();
      const staged = [], unstaged = [], untracked = [], ignored = [];
      for (const p of keysOf(head, idx)) {
        if (r.conflicts[p]) continue;
        if (head[p] === idx[p]) continue;
        staged.push({ p, kind: head[p] === undefined ? 'new file' : idx[p] === undefined ? 'deleted' : 'modified' });
      }
      for (const p of Object.keys(idx).sort()) {
        if (r.conflicts[p]) continue;
        if (wt[p] === undefined) unstaged.push({ p, kind: 'deleted' });
        else if (wt[p] !== idx[p]) unstaged.push({ p, kind: 'modified' });
      }
      for (const p of Object.keys(wt).sort()) {
        if (p in idx || r.conflicts[p]) continue;
        if (this.isIgnored(p, rules)) ignored.push(p); else untracked.push(p);
      }
      return { staged, unstaged, untracked, ignored, conflicts: Object.keys(r.conflicts).sort() };
    }
    isClean() { const c = this.changes(); return !c.staged.length && !c.unstaged.length && !c.conflicts.length; }

    // Move HEAD to another commit, carrying local changes like git switch does (or refusing).
    checkoutTree(targetId, { force = false, verb = 'checkout' } = {}) {
      const r = this.s.repo, cur = this.headTree(), tgt = this.tree(targetId), idx = r.index, wt = this.wt();
      if (!force) {
        const clash = [], untrackedClash = [];
        for (const p of keysOf(cur, tgt, idx)) {
          if (cur[p] === tgt[p]) continue;
          const dirty = idx[p] !== cur[p] || (p in idx && wt[p] !== idx[p]);
          if (dirty && idx[p] !== tgt[p]) clash.push(p);
        }
        for (const p of Object.keys(wt)) if (!(p in idx) && !(p in cur) && p in tgt && tgt[p] !== wt[p]) untrackedClash.push(p);
        if (clash.length) fail(`error: Your local changes to the following files would be overwritten by ${verb}:\n${clash.map((p) => `\t${this.rel(p)}`).join('\n')}\nPlease commit your changes or stash them before you ${verb === 'checkout' ? 'switch branches' : verb}.\nAborting`);
        if (untrackedClash.length) fail(`error: The following untracked working tree files would be overwritten by ${verb}:\n${untrackedClash.map((p) => `\t${this.rel(p)}`).join('\n')}\nPlease move or remove them before you ${verb === 'checkout' ? 'switch branches' : verb}.\nAborting`);
        for (const p of keysOf(cur, tgt)) {
          if (cur[p] === tgt[p]) continue;
          if (idx[p] === tgt[p] && wt[p] !== idx[p]) continue; // already staged to the target content
          if (tgt[p] === undefined) { delete idx[p]; this.wtDel(p); } else { idx[p] = tgt[p]; this.wtSet(p, tgt[p]); }
        }
      } else {
        for (const p of keysOf(cur, idx)) if (!(p in tgt)) { this.wtDel(p); }
        r.index = clone(tgt);
        for (const [p, c] of Object.entries(tgt)) this.wtSet(p, c);
      }
    }
    // Make index and tracked working files match a tree (like reset --hard).
    hardReset(tree) {
      const r = this.s.repo;
      for (const p of keysOf(this.headTree(), r.index)) if (!(p in tree)) this.wtDel(p);
      for (const p of Object.keys(r.conflicts)) if (!(p in tree)) this.wtDel(p);
      r.index = clone(tree);
      for (const [p, c] of Object.entries(tree)) this.wtSet(p, c);
      r.conflicts = {};
    }
    // Write the result of a merge with conflicts into index and working tree.
    applyMergeResult(result, oursTree) {
      const r = this.s.repo;
      for (const p of keysOf(this.headTree(), r.index)) if (!(p in result.tree)) { delete r.index[p]; this.wtDel(p); }
      for (const [p, c] of Object.entries(result.tree)) {
        this.wtSet(p, c);
        if (result.conflicts[p]) { if (oursTree[p] !== undefined) r.index[p] = oursTree[p]; else delete r.index[p]; } else r.index[p] = c;
      }
      r.conflicts = { ...result.conflicts };
    }
    dirtyPaths() {
      const c = this.changes();
      return new Set([...c.staged.map((x) => x.p), ...c.unstaged.map((x) => x.p)]);
    }

    // ---------- running a command line ----------
    run(line, ctx = {}) {
      const text = String(line || '').trim();
      if (!text) return { out: '' };
      if (!ctx.quiet) { this.s.history.push(text); if (this.s.history.length > 200) this.s.history.shift(); }
      this.cmdLog.push(text);
      let toks;
      try { toks = tokenize(text); } catch (e) { return { out: e.message, code: 2 }; }
      // Split into && / || / ; sequences of pipelines.
      const seq = [];
      let cur = [], joiner = ';';
      for (const t of toks) {
        if (t.op === '&&' || t.op === '||' || t.op === ';') { seq.push({ toks: cur, joiner }); cur = []; joiner = t.op; } else cur.push(t);
      }
      seq.push({ toks: cur, joiner });
      const outs = [];
      let code = 0, result = {};
      for (let i = 0; i < seq.length; i++) {
        const { toks: part, joiner: j } = seq[i];
        if (!part.length) continue;
        if (j === '&&' && code !== 0) continue;
        if (j === '||' && code === 0) continue;
        const res = this.pipeline(part);
        code = res.code || 0;
        if (res.clear) { outs.length = 0; result.clear = true; }
        if (res.out) outs.push(res.out);
        if (res.editor || res.prompt) {
          // Interactive steps stop the chain; the rest of the line is dropped.
          result = { ...result, editor: res.editor, prompt: res.prompt };
          break;
        }
      }
      return { ...result, out: outs.join('\n'), code };
    }
    pipeline(toks) {
      const stages = [];
      let cur = [];
      for (const t of toks) { if (t.op === '|') { stages.push(cur); cur = []; } else cur.push(t); }
      stages.push(cur);
      let input = null, res = { out: '' };
      for (let i = 0; i < stages.length; i++) {
        let st = stages[i];
        let redirect = null;
        const ri = st.findIndex((t) => t.op === '>' || t.op === '>>');
        if (ri >= 0) {
          const target = st[ri + 1];
          if (!target || target.op) return { out: 'bash: syntax error near unexpected token `newline\'', code: 2 };
          redirect = { append: st[ri].op === '>>', path: target.v };
          st = st.slice(0, ri).concat(st.slice(ri + 2));
        }
        const args = this.expand(st);
        try {
          res = this.exec(args, input, { piped: i < stages.length - 1 || !!redirect }) || { out: '' };
          if (typeof res === 'string') res = { out: res };
        } catch (e) {
          if (!(e instanceof Fail)) throw e;
          res = { out: e.message, code: e.code || 1, error: true };
        }
        if (redirect && !res.error) {
          const p = this.resolve(redirect.path);
          let text = strip(res.out || '');
          if (text && !text.endsWith('\n')) text += '\n';
          if (res.raw !== undefined) text = res.raw;
          try {
            this.writeFile(p, (redirect.append && this.isFile(p) ? this.s.files[p] : '') + text);
            res = { out: '', code: res.code || 0 };
          } catch (e) { if (!(e instanceof Fail)) throw e; res = { out: e.message, code: 1 }; }
        }
        if (i < stages.length - 1) {
          if (res.error) return res;
          input = strip(res.raw !== undefined ? res.raw : res.out || '');
        }
      }
      return res;
    }
    expand(toks) {
      const out = [];
      for (const t of toks) {
        if (!t.glob) { out.push(t.v); continue; }
        const slash = t.v.lastIndexOf('/');
        const dirPart = slash >= 0 ? t.v.slice(0, slash) : '';
        const dir = this.resolve(dirPart || '.');
        const re = globRe(t.v.slice(slash + 1), false);
        const names = dir === null ? [] : this.listDir(dir).filter((n) => !n.startsWith('.') && re.test(n));
        if (names.length) out.push(...names.map((n) => (dirPart ? `${dirPart}/${n}` : n)));
        else out.push(t.v);
      }
      return out;
    }
    listDir(dir, all = false) {
      const prefix = dir ? `${dir}/` : '';
      const names = new Set();
      for (const p of Object.keys(this.s.files).concat(Object.keys(this.s.dirs))) {
        if (!p.startsWith(prefix) || p === dir) continue;
        names.add(p.slice(prefix.length).split('/')[0]);
      }
      if (all && this.s.repo && this.s.repo.root === dir) names.add('.git');
      return [...names].filter((n) => n).sort();
    }

    exec(args, input) {
      const [cmd, ...rest] = args;
      switch (cmd) {
        case 'git': return this.git(rest);
        case 'help': return this.help();
        case 'clear': return { out: '', clear: true };
        case 'pwd': return this.absPath(this.s.cwd);
        case 'whoami': return this.s.user.toLowerCase();
        case 'true': return '';
        case 'false': return { out: '', code: 1 };
        case 'cd': {
          const target = rest[0] === undefined || rest[0] === '~' ? '' : this.resolve(rest[0]);
          if (target === null) fail(`bash: cd: ${rest[0]}: this practice terminal only has ${this.displayPath('')} and the folders in it`);
          if (this.s.repo && target === this.joinRoot('.git')) fail('bash: cd: .git: the simulator keeps .git closed; use git commands to look inside');
          if (!this.isDir(target)) fail(`bash: cd: ${rest[0]}: ${this.isFile(target) ? 'Not a directory' : 'No such file or directory'}`);
          this.s.cwd = target;
          return '';
        }
        case 'ls': return this.ls(rest);
        case 'tree': return this.ls(['-R', ...rest]);
        case 'cat': case 'less': case 'more': {
          const files = rest.filter((a) => !a.startsWith('-'));
          if (!files.length) return { out: input || '', raw: input || '' };
          const outs = [];
          for (const f of files) {
            const p = this.resolve(f);
            if (p !== null && this.isFile(p)) outs.push(this.s.files[p]);
            else if (p !== null && this.gitFile(p) !== undefined) outs.push(this.gitFile(p));
            else if (p !== null && (this.isDir(p) || this.gitDirList(p))) fail(`${cmd}: ${f}: Is a directory`);
            else fail(`${cmd}: ${f}: No such file or directory`);
          }
          const raw = outs.join('');
          return { out: raw.replace(/\n$/, ''), raw };
        }
        case 'echo': {
          let a = rest, nl = true, esc = false;
          while (a[0] === '-n' || a[0] === '-e') { if (a[0] === '-n') nl = false; else esc = true; a = a.slice(1); }
          let text = a.join(' ');
          if (esc) text = text.replace(/\\n/g, '\n').replace(/\\t/g, '\t');
          return { out: text, raw: text + (nl ? '\n' : '') };
        }
        case 'printf': {
          if (!rest.length) fail('printf: usage: printf format [arguments]');
          let i = 0;
          const text = rest[0].replace(/%s/g, () => rest[1 + i++] ?? '').replace(/\\n/g, '\n').replace(/\\t/g, '\t');
          return { out: text.replace(/\n$/, ''), raw: text };
        }
        case 'touch': {
          if (!rest.length) fail('touch: missing file operand');
          for (const f of rest) { const p = this.resolve(f); if (!this.isFile(p) && !this.isDir(p)) this.writeFile(p, ''); }
          return '';
        }
        case 'mkdir': {
          const flags = rest.filter((a) => a.startsWith('-')), names = rest.filter((a) => !a.startsWith('-'));
          if (!names.length) fail('mkdir: missing operand');
          for (const n of names) {
            const p = this.resolve(n);
            if (p === null) fail(`mkdir: cannot create directory '${n}': outside the practice folder`);
            if (this.isDir(p) || this.isFile(p)) { if (flags.includes('-p')) continue; fail(`mkdir: cannot create directory '${n}': File exists`); }
            const parent = p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '';
            if (parent && !this.isDir(parent) && !flags.includes('-p')) fail(`mkdir: cannot create directory '${n}': No such file or directory`);
            const parts = p.split('/');
            for (let k = 1; k <= parts.length; k++) this.s.dirs[parts.slice(0, k).join('/')] = true;
          }
          return '';
        }
        case 'rm': {
          const flags = rest.filter((a) => a.startsWith('-')).join(''), names = rest.filter((a) => !a.startsWith('-'));
          const recursive = /r|R/.test(flags), force = flags.includes('f');
          if (!names.length) fail('rm: missing operand');
          for (const n of names) {
            const p = this.resolve(n);
            if (p === null || p === '') fail(`rm: refusing to remove '${n}'`);
            if (this.s.repo && (p === this.joinRoot('.git') || p.startsWith(`${this.joinRoot('.git')}/`))) {
              if (!recursive) fail(`rm: cannot remove '${n}': Is a directory`);
              this.s.repo = null; continue;
            }
            if (this.isFile(p)) { delete this.s.files[p]; continue; }
            if (this.isDir(p)) {
              if (!recursive) fail(`rm: cannot remove '${n}': Is a directory`);
              for (const f of Object.keys(this.s.files)) if (f.startsWith(`${p}/`)) delete this.s.files[f];
              for (const d of Object.keys(this.s.dirs)) if (d === p || d.startsWith(`${p}/`)) delete this.s.dirs[d];
              if (this.s.repo && (this.s.repo.root === p || this.s.repo.root.startsWith(`${p}/`))) this.s.repo = null;
              if (this.s.cwd === p || this.s.cwd.startsWith(`${p}/`)) this.s.cwd = p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '';
              continue;
            }
            if (!force) fail(`rm: cannot remove '${n}': No such file or directory`);
          }
          return '';
        }
        case 'mv': case 'cp': {
          const names = rest.filter((a) => !a.startsWith('-'));
          if (names.length !== 2) fail(`${cmd}: expected a source and a destination`);
          const src = this.resolve(names[0]);
          let dst = this.resolve(names[1]);
          if (!this.isFile(src)) fail(`${cmd}: cannot stat '${names[0]}': No such file or directory`);
          if (this.isDir(dst)) dst = dst ? `${dst}/${src.split('/').pop()}` : src.split('/').pop();
          this.writeFile(dst, this.s.files[src]);
          if (cmd === 'mv' && dst !== src) delete this.s.files[src];
          return '';
        }
        case 'nano': case 'vim': case 'vi': case 'code': case 'edit': case 'emacs': {
          const f = rest.find((a) => !a.startsWith('-'));
          if (!f) fail(`${cmd}: name the file to edit, for example: ${cmd} notes.txt`);
          const p = this.resolve(f);
          if (p === null) fail(`${cmd}: ${f}: outside the practice folder`);
          if (this.isDir(p)) fail(`${cmd}: ${f}: Is a directory`);
          if (this.inGitDir(p)) fail(`${cmd}: the .git folder is managed by the simulator`);
          return { out: '', editor: { title: f, text: this.s.files[p] ?? '', save: (t) => { this.writeFile(p, t && !t.endsWith('\n') ? `${t}\n` : t); return { out: '' }; } } };
        }
        case 'grep': return this.grep(rest, input);
        case 'head': case 'tail': {
          let n = 10;
          const files = [];
          for (let i = 0; i < rest.length; i++) {
            if (rest[i] === '-n') n = Number(rest[++i]);
            else if (/^-\d+$/.test(rest[i])) n = Number(rest[i].slice(1));
            else files.push(rest[i]);
          }
          const text = files.length ? this.exec(['cat', ...files]).raw : (input || '');
          const ls = lines(text);
          const pick = cmd === 'head' ? ls.slice(0, n) : ls.slice(Math.max(0, ls.length - n));
          return { out: pick.join('\n'), raw: joinLines(pick) };
        }
        case 'wc': {
          const files = rest.filter((a) => !a.startsWith('-'));
          const text = files.length ? this.exec(['cat', ...files]).raw : (input || '');
          const n = lines(text).length;
          if (rest.includes('-l')) return `${n}${files.length ? ` ${files[0]}` : ''}`;
          return `${String(n).padStart(7)} ${String(text.split(/\s+/).filter(Boolean).length).padStart(7)} ${String(text.length).padStart(7)}${files.length ? ` ${files[0]}` : ''}`;
        }
        case 'history': return this.s.history.map((h, i) => `${String(i + 1).padStart(5)}  ${h}`).join('\n');
        case 'teammate': return this.teammate(rest);
        case 'sudo': fail('sudo: not needed here; this is a practice terminal');
        // falls through
        case 'exit': case 'logout': return 'This practice terminal stays open. Use the Reset button to start over.';
        default:
          if (cmd === 'sed' || cmd === 'awk' || cmd === 'find' || cmd === 'diff') fail(`${cmd}: not available in this practice terminal. Use nano <file> to edit, or echo "text" > file.`, 127);
          fail(`${cmd}: command not found. Type help to see what this terminal can do.`, 127);
      }
    }
    help() {
      return [col('bold', 'Practice terminal: a simulated shell with git.'),
        'Nothing here touches a real computer; experiment freely.',
        '',
        col('bold', 'Files:   ') + 'ls [-a]  cd  pwd  cat  echo "text" > file  echo "more" >> file  touch  mkdir  rm  mv  cp',
        col('bold', 'Edit:    ') + 'nano <file>   (Ctrl+O saves, Ctrl+X exits; vim and code open the same editor)',
        col('bold', 'Search:  ') + 'grep  head  tail  wc   and pipes, e.g.  git log -p | grep secret',
        col('bold', 'Git:     ') + GIT_CMDS.filter((c) => c !== 'help' && c !== 'version').join(' '),
        col('bold', 'Other:   ') + 'clear  history  teammate (a simulated teammate pushes their next change, when the exercise has one)',
        '',
        'Keys:    Up/Down history, Tab completes, Ctrl+R searches history, Ctrl+A/E line start/end,\n         Ctrl+U/K cut, Ctrl+L clears, Ctrl+C cancels. Select text to copy it. && chains commands.',
        `Not simulated: ${['format-patch', 'am', 'range-diff', 'hooks', 'clone'].join(', ')}. Practise those in a real terminal.`].join('\n');
    }
    ls(args) {
      const flags = args.filter((a) => a.startsWith('-')).join('');
      const all = flags.includes('a'), long = flags.includes('l'), recursive = flags.includes('R');
      const targets = args.filter((a) => !a.startsWith('-'));
      const show = (dir) => {
        const names = this.listDir(dir, all).filter((n) => all || !n.startsWith('.'));
        const fmt = (n) => {
          const p = dir ? `${dir}/${n}` : n;
          const d = n === '.git' || this.isDir(p);
          const label = d ? col('blue', col('bold', n)) : n;
          if (!long) return label;
          const size = d ? 4096 : (this.s.files[p] || '').length;
          return `${d ? 'drwxr-xr-x' : '-rw-r--r--'} 1 ${this.s.user.toLowerCase()} ${String(size).padStart(5)} Jan  5 09:00 ${label}`;
        };
        const items = (all ? ['.', '..'] : []).map((n) => (long ? `drwxr-xr-x 1 ${this.s.user.toLowerCase()}  4096 Jan  5 09:00 ${col('blue', col('bold', n))}` : col('blue', col('bold', n)))).concat(names.map(fmt));
        let out = long ? items.join('\n') : items.join('  ');
        if (recursive) {
          for (const n of names) {
            const p = dir ? `${dir}/${n}` : n;
            if (n !== '.git' && this.isDir(p)) out += `\n\n${p}:\n${show(p)}`;
          }
        }
        return out;
      };
      if (!targets.length) return show(this.s.cwd);
      return targets.map((t) => {
        const p = this.resolve(t);
        if (p !== null && this.isFile(p)) return t;
        if (p !== null && this.gitFile(p) !== undefined) return t;
        if (p !== null && this.gitDirList(p)) return this.gitDirList(p).map((n) => (this.gitFile(`${p}/${n}`) !== undefined || /^(HEAD|ORIG_HEAD|config|description|index)$/.test(n) ? n : col('blue', col('bold', n)))).join('  ');
        if (p === null || !this.isDir(p)) fail(`ls: cannot access '${t}': No such file or directory`, 2);
        return targets.length > 1 ? `${t}:\n${show(p)}` : show(p);
      }).join('\n\n');
    }
    grep(args, input) {
      let flags = '', pattern = null;
      const files = [];
      for (let i = 0; i < args.length; i++) {
        const a = args[i];
        if (a === '-e') pattern = args[++i];
        else if (a.startsWith('-') && a.length > 1 && pattern === null) flags += a.slice(1);
        else if (pattern === null) pattern = a;
        else files.push(a);
      }
      if (pattern === null) fail('Usage: grep [OPTION]... PATTERNS [FILE]...', 2);
      let re;
      try { re = new RegExp(flags.includes('F') ? pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : pattern.replace(/\\\|/g, '|'), flags.includes('i') ? 'i' : ''); } catch { fail(`grep: invalid pattern: ${pattern}`, 2); }
      const invert = flags.includes('v'), num = flags.includes('n'), count = flags.includes('c'), listOnly = flags.includes('l'), quiet = flags.includes('q');
      const sources = [];
      if (!files.length) {
        if (flags.includes('r')) files.push('.');
        else sources.push({ name: null, text: input || '' });
      }
      for (const f of files) {
        const p = this.resolve(f);
        if (p !== null && this.isFile(p)) sources.push({ name: f, text: this.s.files[p] });
        else if (p !== null && this.isDir(p) && flags.includes('r')) {
          for (const fp of Object.keys(this.s.files).sort()) if (p === '' || fp.startsWith(`${p}/`)) sources.push({ name: p === '' ? fp : fp, text: this.s.files[fp] });
        } else if (p !== null && this.isDir(p)) return { out: `grep: ${f}: Is a directory`, code: 2 };
        else return { out: `grep: ${f}: No such file or directory`, code: 2 };
      }
      const multi = sources.length > 1;
      const out = [];
      let hits = 0;
      for (const s of sources) {
        let n = 0;
        lines(s.text).forEach((ln, i) => {
          if (re.test(ln) === invert) return;
          n++;
          if (count || listOnly) return;
          const shown = invert ? ln : ln.replace(new RegExp(re.source, re.flags + 'g'), (m) => col('red', col('bold', m)));
          out.push(`${multi && s.name ? `${col('magenta', s.name)}${col('cyan', ':')}` : ''}${num ? `${col('green', i + 1)}${col('cyan', ':')}` : ''}${shown}`);
        });
        hits += n;
        if (count) out.push(`${multi && s.name ? `${s.name}:` : ''}${n}`);
        if (listOnly && n) out.push(col('magenta', s.name));
      }
      if (quiet) return { out: '', code: hits ? 0 : 1 };
      return { out: out.join('\n'), code: hits ? 0 : 1 };
    }

    // A simulated teammate pushes their next queued change to the server.
    teammate(args) {
      const queue = this.s.teammates;
      if (args[0] === 'list' || args[0] === 'status') return queue.length ? queue.map((t, i) => `${i + 1}. ${t.msg} (on ${t.branch})`).join('\n') : `${this.s.teammateName} has nothing waiting to push.`;
      if (!queue.length) return `${this.s.teammateName} has nothing more to push right now.`;
      const t = queue.shift();
      return this.teammatePush(t);
    }
    teammatePush(t) {
      const r = this.s.repo;
      const url = r && r.remotes.origin;
      const srv = url && this.s.servers[url];
      if (!srv) fail('teammate: this exercise has no shared server (origin) yet.');
      if (t.squash) {
        const name = this.s.teammateName;
        const src = srv.branches[t.squash];
        if (src === undefined) { this.s.teammates.unshift(t); fail(`teammate: ${name} looked for ${t.squash} on origin but it is not there. Push your branch first.`); }
        const into = t.into || 'main';
        const id = this.mkCommit(this.tree(src), srv.branches[into] ? [srv.branches[into]] : [], t.msg, `${name} <${name.toLowerCase()}@example.com>`);
        srv.branches[into] = id;
        delete srv.branches[t.squash];
        return `${col('magenta', name)} squash-merged ${col('green', t.squash)} into ${col('green', into)} on origin as "${t.msg}", and deleted the branch on the server.\n(Run git fetch --prune to see it.)`;
      }
      const tip = srv.branches[t.branch];
      const tree = this.tree(tip);
      if (t.content === null) delete tree[t.path]; else tree[t.path] = t.content;
      const name = t.author || this.s.teammateName;
      const id = this.mkCommit(tree, tip ? [tip] : [], t.msg, `${name} <${name.toLowerCase()}@example.com>`);
      srv.branches[t.branch] = id;
      return `${col('magenta', name)} pushed 1 commit to ${col('green', t.branch)} on origin: "${t.msg}"\n(Your copy does not know yet. Run git fetch to see it.)`;
    }

    // ======================================================================
    git(args) {
      // Global -C option is not supported; strip harmless --no-pager.
      while (args[0] === '--no-pager' || args[0] === '-P') args = args.slice(1);
      const [sub, ...a] = args;
      if (!sub) return 'usage: git [--version] [--help] <command> [<args>]\n\nType help for the commands this practice terminal simulates.';
      if (sub === '--version' || sub === 'version') return 'git version 2.47.0 (TrainHub simulator)';
      if (sub === 'help' || sub === '--help') return a[0] ? `Run git ${a[0]} -h for a short reminder; full manuals are at https://git-scm.com/docs/git-${a[0]}` : this.help();
      if (a.includes('-h') && sub !== 'branch' && sub !== 'log') return `usage: git ${sub} ... (see https://git-scm.com/docs/git-${sub})`;
      if (NOT_SIMULATED.includes(sub)) fail(`git ${sub}: not simulated in this practice terminal. Try it in a real terminal; your lab instructions show how.`);
      const fn = {
        init: this.gInit, status: this.gStatus, add: this.gAdd, commit: this.gCommit, log: this.gLog, show: this.gShow, diff: this.gDiff,
        restore: this.gRestore, reset: this.gReset, rm: this.gRm, mv: this.gMv, branch: this.gBranch, switch: this.gSwitch, checkout: this.gCheckout,
        merge: this.gMerge, rebase: this.gRebase, 'cherry-pick': this.gCherryPick, revert: this.gRevert, stash: this.gStash, tag: this.gTag,
        reflog: this.gReflog, remote: this.gRemote, fetch: this.gFetch, pull: this.gPull, push: this.gPush, config: this.gConfig, bisect: this.gBisect,
        'rev-parse': this.gRevParse, grep: this.gGrep, 'ls-files': this.gLsFiles, 'cat-file': this.gCatFile, 'merge-base': this.gMergeBase,
      }[sub];
      if (!fn) {
        const near = GIT_CMDS.filter((c) => c[0] === sub[0]).slice(0, 3);
        fail(`git: '${sub}' is not a git command. See 'git --help'.${near.length ? `\n\nThe most similar command${near.length > 1 ? 's are' : ' is'}\n${near.map((n) => `\t${n}`).join('\n')}` : ''}`, 1);
      }
      if (sub !== 'init' && sub !== 'config') this.needRepo();
      return fn.call(this, a);
    }

    // Split args into flags (with values) and positionals. spec: { flag: 'bool' | 'value' }
    opts(a, spec) {
      const o = {}, pos = [], paths = [];
      let dash = false;
      for (let i = 0; i < a.length; i++) {
        const x = a[i];
        if (dash) { paths.push(x); continue; }
        if (x === '--') { dash = true; continue; }
        const eq = x.match(/^(--[^=]+)=(.*)$/);
        if (eq && spec[eq[1]] === 'value') { o[eq[1]] = eq[2]; continue; }
        if (spec[x] === 'value') { if (a[i + 1] === undefined) fail(`error: option '${x.replace(/^-+/, '')}' requires a value`, 129); o[x] = a[++i]; continue; }
        if (spec[x] === 'multi') { (o[x] = o[x] || []).push(a[++i]); continue; }
        if (spec[x] === 'bool') { o[x] = true; continue; }
        // Combined short flags like -am "msg"
        if (/^-[a-zA-Z]{2,}$/.test(x) && [...x.slice(1)].every((c) => spec[`-${c}`])) {
          const cs = [...x.slice(1)];
          for (let k = 0; k < cs.length; k++) {
            const f = `-${cs[k]}`;
            if (spec[f] === 'bool') o[f] = true;
            else if (k === cs.length - 1) { if (spec[f] === 'multi') (o[f] = o[f] || []).push(a[++i]); else o[f] = a[++i]; }
          }
          continue;
        }
        if (/^-n?\d+$/.test(x) && spec['-n']) { o['-n'] = x.replace(/^-n?/, ''); continue; }
        if (x.startsWith('-') && x !== '-') fail(`error: unknown option \`${x.replace(/^-+/, '')}'`, 129);
        pos.push(x);
      }
      return { o, pos, paths, dash };
    }
    // Expand pathspecs against a set of repo-relative paths.
    pathspec(specs, universe) {
      const out = new Set(), unmatched = [];
      for (const s of specs) {
        const glob = hasGlob(s);
        const base = glob ? this.repoPath(s.includes('/') ? s.slice(0, s.lastIndexOf('/')) || '.' : '.') : this.repoPath(s);
        let hit = false;
        for (const p of universe) {
          let ok;
          if (glob) {
            const pat = (base ? `${base}/` : '') + s.slice(s.lastIndexOf('/') + 1);
            ok = globRe(pat, true).test(p);
          } else ok = base === '' || p === base || p.startsWith(`${base}/`);
          if (ok) { out.add(p); hit = true; }
        }
        if (!hit) unmatched.push(s);
      }
      return { paths: [...out].sort(), unmatched };
    }

    // ---------- init / config ----------
    gInit(a) {
      const { o, pos } = this.opts(a, { '-b': 'value', '--initial-branch': 'value', '-q': 'bool', '--quiet': 'bool', '--bare': 'bool' });
      if (o['--bare']) fail('git init --bare: not simulated. In these exercises the shared server is set up for you as origin.');
      let dir = this.s.cwd;
      if (pos[0]) {
        dir = this.resolve(pos[0]);
        if (dir === null) fail('fatal: cannot create a repository outside the practice folder');
        const parts = dir.split('/');
        for (let k = 1; k <= parts.length; k++) if (parts[k - 1]) this.s.dirs[parts.slice(0, k).join('/')] = true;
      }
      const r = this.s.repo;
      if (r) {
        if (r.root === dir) return `Reinitialized existing Git repository in ${this.absPath(dir)}/.git/`;
        fail(`fatal: this practice terminal holds one repository, and it is already at ${this.displayPath(r.root)}.\nUse that one, or press Reset to start over.`);
      }
      const branch = o['-b'] || o['--initial-branch'] || this.s.config['init.defaultbranch'] || 'main';
      this.s.repo = {
        root: dir, objects: {}, branches: {}, head: { branch }, index: {}, tags: {}, stash: [], reflog: [], tracking: {}, upstream: {},
        remotes: {}, op: null, conflicts: {}, bisect: null, origHead: null, config: {}, prevBranch: null, squashMsg: null,
      };
      return o['-q'] || o['--quiet'] ? '' : `Initialized empty Git repository in ${this.absPath(dir)}/.git/`;
    }
    gConfig(a) {
      const flags = a.filter((x) => x.startsWith('--'));
      const pos = a.filter((x) => !x.startsWith('--'));
      const store = flags.includes('--global') || !this.s.repo ? this.s.config : this.s.repo.config;
      if (flags.includes('--list') || a.includes('-l')) {
        const all = this.cfg();
        if (!all['user.name']) all['user.name'] = this.s.user;
        if (!all['user.email']) all['user.email'] = this.s.email;
        return Object.entries(all).map(([k, v]) => `${k}=${v}`).join('\n');
      }
      if (flags.includes('--unset')) { delete store[pos[0]]; return ''; }
      if (!pos.length) fail('usage: git config [<options>]', 129);
      const key = pos[0].toLowerCase();
      if (pos.length === 1) {
        const v = this.cfg()[key] ?? (key === 'user.name' ? this.s.user : key === 'user.email' ? this.s.email : undefined);
        if (v === undefined) return { out: '', code: 1 };
        return v;
      }
      store[key] = pos.slice(1).join(' ');
      return '';
    }

    // ---------- status ----------
    trackInfo(branch) {
      const r = this.s.repo, up = r.upstream[branch];
      if (!up) return null;
      const local = r.branches[branch], remote = r.tracking[up];
      if (remote === undefined) return { up, gone: true };
      const ahead = this.revList([local], [remote]).length, behind = this.revList([remote], [local]).length;
      return { up, ahead, behind };
    }
    opBanner() {
      const r = this.s.repo, op = r.op, out = [];
      if (!op) return out;
      if (op.type === 'rebase') {
        const done = op.done.length, total = op.done.length + op.todo.length + (op.stopped ? 0 : 0);
        out.push(`${op.interactive ? 'interactive rebase' : 'rebase'} in progress; onto ${this.short(op.onto)}`);
        out.push(`You are currently ${op.stopped && op.stopped.action === 'edit' ? 'editing a commit while rebasing' : 'rebasing'} branch '${op.branch}' on '${this.short(op.onto)}'.`);
        if (Object.keys(r.conflicts).length) out.push('  (fix conflicts and then run "git rebase --continue")', '  (use "git rebase --skip" to skip this patch)', '  (use "git rebase --abort" to check out the original branch)');
        else if (op.stopped && op.stopped.action === 'edit') out.push('  (use "git commit --amend" to amend the current commit)', '  (use "git rebase --continue" once you are satisfied with your changes)');
        else out.push('  (all conflicts fixed: run "git rebase --continue")');
        void done; void total;
      } else if (op.type === 'merge') {
        if (Object.keys(r.conflicts).length) out.push('You have unmerged paths.', '  (fix conflicts and run "git commit")', '  (use "git merge --abort" to abort the merge)');
        else out.push('All conflicts fixed but you are still merging.', '  (use "git commit" to conclude merge)');
      } else if (op.type === 'cherry-pick' || op.type === 'revert') {
        out.push(`You are currently ${op.type === 'revert' ? 'reverting' : 'cherry-picking'} commit ${this.short(op.id)}.`);
        if (Object.keys(r.conflicts).length) out.push(`  (fix conflicts and run "git ${op.type} --continue")`);
        else out.push(`  (all conflicts fixed: run "git ${op.type} --continue")`);
        out.push(`  (use "git ${op.type} --abort" to cancel the ${op.type} operation)`);
      }
      return out;
    }
    gStatus(a) {
      const r = this.s.repo, c = this.changes();
      const short = a.includes('-s') || a.includes('--short') || a.includes('--porcelain');
      const branchLine = a.includes('-b') || a.includes('-sb');
      if (short) {
        const rows = new Map();
        for (const x of c.staged) rows.set(x.p, [x.kind === 'new file' ? 'A' : x.kind === 'deleted' ? 'D' : 'M', ' ']);
        for (const x of c.unstaged) { const row = rows.get(x.p) || [' ', ' ']; row[1] = x.kind === 'deleted' ? 'D' : 'M'; rows.set(x.p, row); }
        const out = [];
        if (branchLine) out.push(`## ${this.curBranch() ?? 'HEAD (no branch)'}`);
        for (const p of c.conflicts) out.push(`${col('red', 'UU')} ${this.rel(p)}`);
        for (const [p, [x, y]] of [...rows.entries()].sort()) out.push(`${col('green', x)}${col('red', y)} ${this.rel(p)}`);
        for (const p of this.collapseUntracked(c.untracked)) out.push(`${col('red', '??')} ${this.rel(p)}`);
        return out.join('\n');
      }
      const out = [];
      const b = this.curBranch();
      if (b !== undefined) out.push(`On branch ${b}`);
      else out.push(`${col('red', 'HEAD detached at')} ${this.short(r.head.id)}`);
      if (b !== undefined && r.branches[b] !== undefined) {
        const t = this.trackInfo(b);
        if (t && t.gone) out.push(`Your branch is based on '${t.up}', but the upstream is gone.\n  (use "git branch --unset-upstream" to fixup)`);
        else if (t) {
          if (!t.ahead && !t.behind) out.push(`Your branch is up to date with '${t.up}'.`);
          else if (t.ahead && !t.behind) out.push(`Your branch is ahead of '${t.up}' by ${plural(t.ahead, 'commit')}.\n  (use "git push" to publish your local commits)`);
          else if (!t.ahead && t.behind) out.push(`Your branch is behind '${t.up}' by ${plural(t.behind, 'commit')}, and can be fast-forwarded.\n  (use "git pull" to update your local branch)`);
          else out.push(`Your branch and '${t.up}' have diverged,\nand have ${t.ahead} and ${t.behind} different commits each, respectively.\n  (use "git pull" if you want to integrate the remote branch with yours)`);
        }
      }
      if (r.bisect) out.push(`You are currently bisecting, started from branch '${r.bisect.origBranch ?? this.short(r.bisect.origId)}'.\n  (use "git bisect reset" to get back to the original branch)`);
      const banner = this.opBanner();
      if (banner.length) out.push('', ...banner);
      if (this.headId() === undefined) out.push('', 'No commits yet');
      if (c.staged.length) {
        out.push('', 'Changes to be committed:', `  (use "git ${this.headId() ? 'restore --staged' : 'rm --cached'} <file>..." to unstage)`);
        for (const x of c.staged) out.push(col('green', `\t${`${x.kind}:`.padEnd(12)}${this.rel(x.p)}`));
      }
      if (c.conflicts.length) {
        out.push('', 'Unmerged paths:', '  (use "git add <file>..." to mark resolution)');
        for (const p of c.conflicts) out.push(col('red', `\t${`${r.conflicts[p]}:`.padEnd(17)}${this.rel(p)}`));
      }
      if (c.unstaged.length) {
        out.push('', 'Changes not staged for commit:', '  (use "git add <file>..." to update what will be committed)', '  (use "git restore <file>..." to discard changes in working directory)');
        for (const x of c.unstaged) out.push(col('red', `\t${`${x.kind}:`.padEnd(12)}${this.rel(x.p)}`));
      }
      if (c.untracked.length) {
        out.push('', 'Untracked files:', '  (use "git add <file>..." to include in what will be committed)');
        for (const p of this.collapseUntracked(c.untracked)) out.push(col('red', `\t${this.rel(p)}`));
      }
      if (!c.staged.length && !c.conflicts.length) {
        out.push('');
        if (c.unstaged.length) out.push('no changes added to commit (use "git add" and/or "git commit -a")');
        else if (c.untracked.length) out.push(`nothing added to commit but untracked files present (use "git add" to track)`);
        else if (this.headId() === undefined) out.push('nothing to commit (create/copy files and use "git add" to track)');
        else out.push('nothing to commit, working tree clean');
      }
      return out.join('\n');
    }
    collapseUntracked(paths) {
      const idx = this.s.repo.index, out = new Set();
      for (const p of paths) {
        const parts = p.split('/');
        let shown = p;
        for (let k = 1; k < parts.length; k++) {
          const dir = parts.slice(0, k).join('/');
          if (!Object.keys(idx).some((x) => x.startsWith(`${dir}/`))) { shown = `${dir}/`; break; }
        }
        out.add(shown);
      }
      return [...out].sort();
    }

    // ---------- add / rm / mv / restore / reset ----------
    gAdd(a) {
      const { o, pos, paths } = this.opts(a, { '-A': 'bool', '--all': 'bool', '-u': 'bool', '--update': 'bool', '-p': 'bool', '--patch': 'bool', '-f': 'bool', '--force': 'bool', '-v': 'bool', '-n': 'bool', '--dry-run': 'bool', '-i': 'bool' });
      const r = this.s.repo, wt = this.wt(), rules = this.ignoreRules();
      const specs = pos.concat(paths);
      if (o['-i']) fail('git add -i: not simulated. Use git add -p to stage hunk by hunk.');
      if (o['-p'] || o['--patch']) return this.addPatch(specs);
      const all = o['-A'] || o['--all'], update = o['-u'] || o['--update'], force = o['-f'] || o['--force'];
      if (!specs.length && !all && !update) return 'Nothing specified, nothing added.\nhint: Maybe you wanted to say \'git add .\'?\nhint: Disable this message with "git config advice.addEmptyPathspec false"';
      const universe = new Set([...Object.keys(wt), ...Object.keys(r.index), ...Object.keys(r.conflicts)]);
      let targets;
      if (!specs.length) targets = [...universe];
      else {
        const m = this.pathspec(specs, universe);
        if (m.unmatched.length) fail(`fatal: pathspec '${m.unmatched[0]}' did not match any files`, 128);
        targets = m.paths;
      }
      const ignoredNamed = [];
      const verbose = [];
      for (const p of targets) {
        const tracked = p in r.index || p in r.conflicts;
        if (update && !tracked) continue;
        if (!tracked && !force && this.isIgnored(p, rules)) {
          if (specs.some((s) => this.repoPath(s) === p)) ignoredNamed.push(p);
          continue;
        }
        if (o['-n'] || o['--dry-run']) { verbose.push(`add '${this.rel(p)}'`); continue; }
        if (wt[p] === undefined) { if (p in r.index) { delete r.index[p]; verbose.push(`remove '${this.rel(p)}'`); } }
        else if (r.index[p] !== wt[p] || r.conflicts[p]) { r.index[p] = wt[p]; verbose.push(`add '${this.rel(p)}'`); }
        delete r.conflicts[p];
      }
      if (ignoredNamed.length) fail(`The following paths are ignored by one of your .gitignore files:\n${ignoredNamed.map((p) => this.rel(p)).join('\n')}\nhint: Use -f if you really want to add them.\nhint: Disable this message with "git config advice.addIgnoredFile false"`);
      return o['-v'] || o['-n'] || o['--dry-run'] ? verbose.join('\n') : '';
    }
    addPatch(specs) {
      const r = this.s.repo, wt = this.wt();
      let files = Object.keys(r.index).filter((p) => wt[p] !== undefined && wt[p] !== r.index[p]).sort();
      if (specs.length) files = this.pathspec(specs, files).paths;
      const queue = [];
      for (const p of files) {
        const ann = annotate(lcsOps(lines(r.index[p]), lines(wt[p])));
        const blocks = Math.max(-1, ...ann.map((x) => x.block)) + 1;
        for (let b = 0; b < blocks; b++) queue.push({ p, b, ann, total: blocks });
      }
      if (!queue.length) return 'No changes.';
      const accepted = {};
      const finish = () => {
        for (const p of Object.keys(accepted)) {
          const ann = annotate(lcsOps(lines(r.index[p]), lines(wt[p])));
          const keep = [];
          for (const x of ann) {
            if (x.t === ' ') keep.push(x.s);
            else if (x.t === '-' && !accepted[p].has(x.block)) keep.push(x.s);
            else if (x.t === '+' && accepted[p].has(x.block)) keep.push(x.s);
          }
          r.index[p] = joinLines(keep);
        }
        return { out: '' };
      };
      let i = 0;
      const ask = (prefix = '') => {
        const h = queue[i];
        const header = queue.findIndex((x) => x.p === h.p) === i ? [col('bold', `diff --git a/${h.p} b/${h.p}`), col('bold', `--- a/${h.p}`), col('bold', `+++ b/${h.p}`)] : [];
        const range = hunkRanges(h.ann, 3, h.b)[0];
        const text = [...(prefix ? [prefix] : []), ...header, ...hunkText(h.ann, range, h.b)].join('\n');
        return {
          out: text,
          prompt: {
            text: col('blue', col('bold', `(${h.b + 1}/${h.total}) Stage this hunk [y,n,q,a,d,?]? `)),
            answer: (ans) => {
              const k = String(ans || '').trim().toLowerCase()[0];
              if (k === '?' || !'ynqad'.includes(k || 'x')) {
                const helpText = 'y - stage this hunk\nn - do not stage this hunk\nq - quit; do not stage this hunk or any of the remaining ones\na - stage this hunk and all later hunks in the file\nd - do not stage this hunk or any of the later hunks in the file';
                return { ...ask(col('red', helpText)) };
              }
              const cur = queue[i];
              if (k === 'q') return finish();
              if (k === 'y' || k === 'a') (accepted[cur.p] = accepted[cur.p] || new Set()).add(cur.b);
              if (k === 'a' || k === 'd') {
                while (i + 1 < queue.length && queue[i + 1].p === cur.p) { i++; if (k === 'a') accepted[cur.p].add(queue[i].b); }
              }
              i++;
              if (i >= queue.length) return finish();
              return ask();
            },
          },
        };
      };
      return ask();
    }
    gRm(a) {
      const { o, pos, paths } = this.opts(a, { '--cached': 'bool', '-r': 'bool', '-f': 'bool', '--force': 'bool', '-q': 'bool', '-rf': 'bool', '-n': 'bool' });
      const r = this.s.repo;
      const specs = pos.concat(paths);
      if (!specs.length) fail('usage: git rm [<options>] [--] <file>...', 129);
      const m = this.pathspec(specs, Object.keys(r.index));
      if (m.unmatched.length) fail(`fatal: pathspec '${m.unmatched[0]}' did not match any files`, 128);
      const out = [];
      for (const p of m.paths) {
        const isDirSpec = specs.some((s) => { const rp = this.repoPath(s); return rp !== p && (rp === '' || p.startsWith(`${rp}/`)); });
        if (isDirSpec && !o['-r'] && !o['-rf']) fail(`fatal: not removing '${this.rel(specs[0])}' recursively without -r`, 128);
        delete r.index[p];
        if (!o['--cached']) this.wtDel(p);
        out.push(`rm '${this.rel(p)}'`);
      }
      return o['-q'] ? '' : out.join('\n');
    }
    gMv(a) {
      const pos = a.filter((x) => !x.startsWith('-'));
      if (pos.length !== 2) fail('usage: git mv [<options>] <source>... <destination>', 129);
      const r = this.s.repo, src = this.repoPath(pos[0]);
      let dst = this.repoPath(pos[1]);
      if (!(src in r.index)) fail(`fatal: not under version control, source=${pos[0]}, destination=${pos[1]}`, 128);
      if (this.isDir(this.joinRoot(dst))) dst = dst ? `${dst}/${src.split('/').pop()}` : src.split('/').pop();
      const wt = this.wt();
      if (wt[dst] !== undefined) fail(`fatal: destination exists, source=${pos[0]}, destination=${pos[1]}`, 128);
      this.wtSet(dst, wt[src] ?? r.index[src]);
      this.wtDel(src);
      r.index[dst] = r.index[src];
      delete r.index[src];
      return '';
    }
    gRestore(a) {
      const { o, pos, paths } = this.opts(a, { '--staged': 'bool', '-S': 'bool', '--worktree': 'bool', '-W': 'bool', '--source': 'value', '-s': 'value', '-SW': 'bool', '-WS': 'bool', '-p': 'bool', '--ours': 'bool', '--theirs': 'bool' });
      const r = this.s.repo;
      const specs = pos.concat(paths);
      if (!specs.length) fail('fatal: you must specify path(s) to restore', 128);
      if (o['-p']) fail('git restore -p: not simulated. Restore whole files, or use nano to edit.');
      const staged = o['--staged'] || o['-S'] || o['-SW'] || o['-WS'];
      const worktree = o['--worktree'] || o['-W'] || o['-SW'] || o['-WS'] || !staged;
      const srcSpec = o['--source'] || o['-s'];
      const head = this.headTree();
      const srcTree = srcSpec ? this.tree(this.rev(srcSpec)) : null;
      const wt = this.wt();
      const universe = new Set([...Object.keys(r.index), ...Object.keys(head), ...(srcTree ? Object.keys(srcTree) : [])]);
      const m = this.pathspec(specs, universe);
      if (m.unmatched.length) fail(`error: pathspec '${m.unmatched[0]}' did not match any file(s) known to git`);
      for (const p of m.paths) {
        if (staged) {
          const from = srcTree || head;
          if (from[p] === undefined) delete r.index[p]; else r.index[p] = from[p];
          delete r.conflicts[p];
        }
        if (worktree) {
          const from = srcTree || (staged ? head : r.index);
          if (r.conflicts[p] && !srcTree) fail(`error: path '${this.rel(p)}' is unmerged`);
          if (from[p] === undefined) { if (wt[p] !== undefined && (staged || srcTree)) this.wtDel(p); } else this.wtSet(p, from[p]);
        }
      }
      return '';
    }
    gReset(a) {
      const { o, pos, paths } = this.opts(a, { '--soft': 'bool', '--mixed': 'bool', '--hard': 'bool', '--merge': 'bool', '--keep': 'bool', '-q': 'bool', '-p': 'bool' });
      const r = this.s.repo;
      let revSpec = 'HEAD', files = paths.slice();
      if (pos.length) {
        if (this.rev(pos[0], { quiet: true }) && !paths.length && !(this.wt()[this.repoPath(pos[0])] !== undefined && pos.length === 1 && !this.s.repo.branches[pos[0]] && !/[~^]|HEAD/.test(pos[0]))) { revSpec = pos[0]; files = files.concat(pos.slice(1)); }
        else if (this.rev(pos[0], { quiet: true }) && paths.length) { revSpec = pos[0]; files = files.concat(pos.slice(1)); }
        else files = pos.concat(paths);
      }
      if (files.length) {
        if (o['--hard'] || o['--soft']) fail(`fatal: Cannot do ${o['--hard'] ? 'hard' : 'soft'} reset with paths.`, 128);
        const from = this.headId() || revSpec !== 'HEAD' ? this.tree(this.rev(revSpec)) : {};
        const m = this.pathspec(files, new Set([...Object.keys(r.index), ...Object.keys(from)]));
        if (m.unmatched.length) fail(`fatal: ambiguous argument '${m.unmatched[0]}': unknown revision or path not in the working tree.`, 128);
        for (const p of m.paths) { if (from[p] === undefined) delete r.index[p]; else r.index[p] = from[p]; delete r.conflicts[p]; }
        const c = this.changes();
        return c.unstaged.length && !o['-q'] ? `Unstaged changes after reset:\n${c.unstaged.map((x) => `${x.kind === 'deleted' ? 'D' : 'M'}\t${this.rel(x.p)}`).join('\n')}` : '';
      }
      const target = this.rev(revSpec);
      const old = this.headId();
      r.origHead = old;
      const mode = o['--hard'] ? 'hard' : o['--soft'] ? 'soft' : 'mixed';
      const tree = this.tree(target);
      if (mode === 'hard') this.hardReset(tree);
      if (mode === 'mixed') { r.index = clone(tree); r.conflicts = {}; }
      if (mode !== 'soft' && r.op && (r.op.type === 'merge' || r.op.type === 'cherry-pick' || r.op.type === 'revert')) r.op = null;
      if (mode !== 'soft') r.squashMsg = null;
      this.setHead(target, `reset: moving to ${revSpec}`);
      if (mode === 'hard') return `HEAD is now at ${col('yellow', this.short(target))} ${this.subject(target)}`;
      if (mode === 'mixed') {
        const c = this.changes();
        return c.unstaged.length && !o['-q'] ? `Unstaged changes after reset:\n${c.unstaged.map((x) => `${x.kind === 'deleted' ? 'D' : 'M'}\t${this.rel(x.p)}`).join('\n')}` : '';
      }
      return '';
    }

    // ---------- commit ----------
    gCommit(a) {
      const { o, pos, paths } = this.opts(a, { '-m': 'multi', '--message': 'multi', '-a': 'bool', '--all': 'bool', '--amend': 'bool', '--no-edit': 'bool', '--allow-empty': 'bool', '--fixup': 'value', '--squash': 'value', '-v': 'bool', '-q': 'bool', '--quiet': 'bool', '-s': 'bool', '--signoff': 'bool', '-e': 'bool', '--no-verify': 'bool', '-n': 'bool', '-S': 'bool' });
      const r = this.s.repo;
      if (pos.length || paths.length) fail('git commit <paths>: not simulated. Stage the files with git add, then run git commit.');
      if (Object.keys(r.conflicts).length) fail(`error: Committing is not possible because you have unmerged files.\nhint: Fix them up in the work tree, and then use 'git add/rm <file>'\nhint: as appropriate to mark resolution and make a commit.\nfatal: Exiting because of an unresolved conflict.`, 128);
      if (o['-a'] || o['--all']) {
        const wt = this.wt();
        for (const p of Object.keys(r.index)) { if (wt[p] === undefined) delete r.index[p]; else r.index[p] = wt[p]; }
      }
      const msgs = (o['-m'] || []).concat(o['--message'] || []);
      const amend = o['--amend'];
      const head = this.headId();
      if (amend && !head) fail('fatal: You have nothing to amend.', 128);
      const fixTarget = o['--fixup'] || o['--squash'];
      let defaultMsg = null;
      if (fixTarget) {
        const t = this.rev(fixTarget.replace(/^(amend|reword):/, ''));
        defaultMsg = `${o['--fixup'] ? 'fixup!' : 'squash!'} ${this.subject(t)}`;
      }
      const parents = amend ? this.obj(head).parents.slice() : (head ? [head] : []);
      if (r.op && r.op.type === 'merge' && !amend) parents.push(r.op.theirs);
      const tree = clone(r.index);
      const base = amend ? this.tree(this.obj(head).parents[0]) : this.headTree();
      if (!amend && !o['--allow-empty'] && sameTree(tree, base) && !(r.op && r.op.type === 'merge')) {
        const st = this.gStatus([]).split('\n');
        const tail = st[st.length - 1];
        return { out: `${st[0]}\n${tail.startsWith('nothing to commit') || tail.startsWith('nothing added') || tail.startsWith('no changes') ? tail : 'nothing to commit, working tree clean'}`, code: 1 };
      }
      const finish = (message) => {
        message = message.split('\n').filter((l) => !l.startsWith('#')).join('\n').replace(/\s+$/, '');
        if (!message.trim()) return { out: amend ? 'Aborting commit due to empty commit message.' : 'Aborting commit due to empty commit message.', code: 1 };
        const author = amend ? this.obj(head).author : undefined;
        const id = this.mkCommit(tree, parents, message, author);
        const kind = amend ? 'commit (amend)' : r.op && r.op.type === 'merge' ? 'commit (merge)' : head ? 'commit' : 'commit (initial)';
        this.setHead(id, `${kind}: ${message.split('\n')[0]}`);
        if (r.op && (r.op.type === 'merge' || r.op.type === 'cherry-pick' || r.op.type === 'revert')) r.op = null;
        r.squashMsg = null;
        if (o['-q'] || o['--quiet']) return { out: '' };
        const where = this.curBranch() !== undefined ? this.curBranch() : 'detached HEAD';
        const st = diffStat(this.tree(parents[0]), tree, null, { create: true });
        const out = [`[${where}${head ? '' : ' (root-commit)'} ${this.short(id)}] ${message.split('\n')[0]}`];
        if (amend) out.push(` Date: ${gitDate(this.obj(head).time)}`);
        if (st.summary) out.push(st.summary, ...st.modes);
        return { out: out.join('\n') };
      };
      if (msgs.length) return finish(msgs.join('\n\n'));
      if (defaultMsg && o['--fixup']) return finish(defaultMsg);
      if (amend && o['--no-edit']) return finish(this.obj(head).message);
      let initial = defaultMsg || (amend ? this.obj(head).message : '') || (r.op && r.op.msg) || r.squashMsg || '';
      if (o['--no-edit'] && initial) return finish(initial);
      const c = this.changes();
      initial += `\n\n# Please enter the commit message for your changes. Lines starting\n# with '#' will be ignored, and an empty message aborts the commit.\n#\n# On branch ${this.curBranch() ?? 'HEAD (detached)'}\n${c.staged.length ? `# Changes to be committed:\n${c.staged.map((x) => `#\t${`${x.kind}:`.padEnd(12)}${x.p}`).join('\n')}\n` : ''}`;
      return { out: '', editor: { title: 'COMMIT_EDITMSG', text: initial, hint: 'Write the commit message on the first line. Save to commit; cancel or leave it empty to abort.', save: finish, cancel: () => ({ out: 'Aborting commit due to empty commit message.', code: 1 }) } };
    }

    // ---------- log / show / diff ----------
    formatCommit(id, deco, { oneline = false, patch = false, stat = false, graphPrefix = '' } = {}) {
      const c = this.obj(id);
      if (oneline) return [`${col('yellow', this.short(id))}${this.deco(id, deco)} ${c.message.split('\n')[0]}`];
      const out = [col('yellow', `commit ${id}`) + this.deco(id, deco)];
      if (c.parents.length > 1) out.push(`Merge: ${c.parents.map((p) => this.short(p)).join(' ')}`);
      out.push(`Author: ${c.author}`, `Date:   ${gitDate(c.time)}`, '', ...c.message.split('\n').map((l) => `    ${l}`));
      if ((patch || stat) && c.parents.length <= 1) {
        out.push('');
        if (stat) { const st = diffStat(this.tree(c.parents[0]), c.tree); out.push(...st.lines, st.summary); }
        if (patch) out.push(...treeDiff(this.tree(c.parents[0]), c.tree));
      }
      void graphPrefix;
      return out;
    }
    parseRange(pos) {
      const include = [], exclude = [];
      for (const p of pos) {
        if (p.includes('...')) {
          const [x, y] = p.split('...');
          const a = this.rev(x || 'HEAD'), b = this.rev(y || 'HEAD');
          include.push(a, b);
          const mb = this.mergeBase(a, b);
          if (mb) exclude.push(mb);
        } else if (p.includes('..')) {
          const [x, y] = p.split('..');
          include.push(this.rev(y || 'HEAD'));
          exclude.push(this.rev(x || 'HEAD'));
        } else if (p.startsWith('^')) exclude.push(this.rev(p.slice(1)));
        else include.push(this.rev(p));
      }
      return { include, exclude };
    }
    gLog(a) {
      const { o, pos, paths } = this.opts(a, { '--oneline': 'bool', '--graph': 'bool', '--all': 'bool', '-n': 'value', '--max-count': 'value', '-p': 'bool', '--patch': 'bool', '--stat': 'bool', '--decorate': 'bool', '--no-decorate': 'bool', '--reverse': 'bool', '--first-parent': 'bool', '--grep': 'value', '--author': 'value', '-u': 'bool', '--pretty': 'value', '--format': 'value', '--abbrev-commit': 'bool', '--no-merges': 'bool', '--merges': 'bool', '-1': 'bool' });
      const r = this.s.repo;
      const realPaths = paths.slice();
      // Positionals that are not revisions but files are treated as paths.
      const revs = [];
      for (const p of pos) { if (this.rev(p.split('..')[0].replace(/^\^/, '') || 'HEAD', { quiet: true }) || p.includes('..')) revs.push(p); else if (this.wt()[this.repoPath(p)] !== undefined || this.headTree()[this.repoPath(p)] !== undefined) realPaths.push(p); else revs.push(p); }
      let include, exclude;
      if (o['--all']) {
        include = [...Object.values(r.branches), ...Object.values(r.tracking), ...Object.keys(r.tags).map((t) => this.peelTag(t))];
        if (this.headId()) include.push(this.headId());
        exclude = [];
        if (revs.length) { const pr = this.parseRange(revs); include.push(...pr.include); exclude.push(...pr.exclude); }
      } else if (revs.length) ({ include, exclude } = this.parseRange(revs));
      else {
        if (!this.headId()) fail(`fatal: your current branch '${this.curBranch()}' does not have any commits yet`, 128);
        include = [this.headId()]; exclude = [];
      }
      let ids = this.revList(include.filter(Boolean), exclude);
      if (o['--first-parent']) {
        const fp = new Set();
        let c = include[0];
        while (c) { fp.add(c); c = this.obj(c).parents[0]; }
        ids = ids.filter((i) => fp.has(i));
      }
      if (realPaths.length) {
        const specPaths = realPaths.map((p) => this.repoPath(p));
        const touches = (id) => { const c = this.obj(id), pt = this.tree(c.parents[0]); return specPaths.some((sp) => keysOf(pt, c.tree).some((p) => (p === sp || p.startsWith(`${sp}/`) || sp === '') && pt[p] !== c.tree[p])); };
        ids = ids.filter(touches);
      }
      if (o['--grep']) { const re = new RegExp(o['--grep'], 'i'); ids = ids.filter((i) => re.test(this.obj(i).message)); }
      if (o['--author']) { const re = new RegExp(o['--author'], 'i'); ids = ids.filter((i) => re.test(this.obj(i).author)); }
      if (o['--no-merges']) ids = ids.filter((i) => this.obj(i).parents.length < 2);
      if (o['--merges']) ids = ids.filter((i) => this.obj(i).parents.length > 1);
      const n = o['-1'] ? 1 : Number(o['-n'] || o['--max-count'] || 0);
      if (n) ids = ids.slice(0, n);
      if (o['--reverse']) ids.reverse();
      const deco = o['--no-decorate'] ? {} : this.decorations();
      const fmt = o['--pretty'] || o['--format'];
      const oneline = o['--oneline'] || fmt === 'oneline';
      const patch = o['-p'] || o['--patch'] || o['-u'];
      const filterPaths = realPaths.length ? (p) => realPaths.map((x) => this.repoPath(x)).some((sp) => p === sp || p.startsWith(`${sp}/`) || sp === '') : null;
      const render = (id) => {
        if (fmt && fmt !== 'oneline' && fmt !== 'short' && fmt !== 'medium' && fmt !== 'full') {
          const c = this.obj(id);
          return [fmt.replace(/^(format|tformat):/, '').replace(/%H/g, id).replace(/%h/g, this.short(id)).replace(/%s/g, c.message.split('\n')[0]).replace(/%an/g, c.author.replace(/ <.*/, '')).replace(/%ae/g, c.author.replace(/.*<|>/g, '')).replace(/%ad/g, gitDate(c.time)).replace(/%d/g, this.deco(id, deco)).replace(/%n/g, '\n').replace(/%b/g, c.message.split('\n').slice(2).join('\n'))];
        }
        const ls = this.formatCommit(id, deco, { oneline, patch: false, stat: o['--stat'] });
        if (patch) {
          const c = this.obj(id);
          if (c.parents.length <= 1) ls.push(...(oneline ? [] : ['']), ...treeDiff(this.tree(c.parents[0]), c.tree, filterPaths));
        }
        return ls;
      };
      if (!o['--graph']) {
        return ids.map((id) => render(id).join('\n')).join(oneline && !patch ? '\n' : '\n\n');
      }
      return this.graph(ids, render).join('\n');
    }
    // A compact ASCII commit graph in the style of git log --graph.
    graph(ids, render) {
      const wanted = new Set(ids);
      const lanes = [];
      const out = [];
      const laneStr = (marks) => marks.join(' ');
      for (const id of ids) {
        // Merge lanes that wait for the same commit (branches converging).
        let col0 = lanes.indexOf(id);
        if (col0 < 0) { col0 = lanes.length; lanes.push(id); }
        // Lanes waiting for this same commit join it first, drawn as |/ above the commit.
        const dups = lanes.map((x, k) => (x === id && k !== col0 ? k : -1)).filter((k) => k >= 0);
        for (const k of dups.sort((x, y) => y - x)) {
          let s = '';
          for (let j = 0; j < lanes.length; j++) {
            if (j < k) s += `${col('red', '|')} `;
            else if (j === k) s = `${s.slice(0, -1)}${col('red', '/')} `;
            else s += `${col('red', '/')} `;
          }
          lanes.splice(k, 1);
          if (k < col0) col0--;
          out.push(s.trimEnd());
        }
        const c = this.obj(id);
        const parents = c.parents.filter((p) => wanted.has(p));
        const marks = lanes.map((x, k) => (k === col0 ? col('bold', '*') : col('red', '|')));
        const body = render(id);
        out.push(`${laneStr(marks)} ${body[0]}`);
        lanes[col0] = parents[0] ?? null;
        for (const p of parents.slice(1)) {
          if (lanes.includes(p)) continue;
          lanes.splice(col0 + 1, 0, p);
          let s = '';
          for (let j = 0; j < lanes.length; j++) s += j === col0 + 1 ? `${col('red', '\\')} ` : j > col0 + 1 ? `${col('red', '\\')} ` : `${col('red', '|')} `;
          out.push(s.trimEnd().replace(/ (\x1b\[31m\\)/, '$1').replace(/^/, ''));
        }
        for (const ln of body.slice(1)) out.push(`${laneStr(lanes.filter((x) => x !== null).map(() => col('red', '|')))}${lanes.some((x) => x !== null) ? ' ' : ''}${ln}`);
        for (let k = lanes.length - 1; k >= 0; k--) if (lanes[k] === null) lanes.splice(k, 1);
      }
      return out;
    }
    gShow(a) {
      const { o, pos } = this.opts(a, { '--stat': 'bool', '--oneline': 'bool', '-s': 'bool', '--no-patch': 'bool', '--name-only': 'bool' });
      const r = this.s.repo;
      const spec = pos[0] || 'HEAD';
      const colon = spec.indexOf(':');
      if (colon >= 0) {
        const id = this.rev(spec.slice(0, colon) || 'HEAD');
        const path = spec.slice(colon + 1).replace(/^\.\//, '');
        const t = this.obj(id).tree;
        const p = path.startsWith('/') ? path.slice(1) : path;
        if (t[p] === undefined) fail(`fatal: path '${p}' does not exist in '${spec.slice(0, colon) || 'HEAD'}'`, 128);
        return { out: t[p].replace(/\n$/, ''), raw: t[p] };
      }
      const out = [];
      if (r.tags[spec] && r.tags[spec].annotated) {
        const t = r.tags[spec];
        out.push(col('yellow', `tag ${spec}`), `Tagger: ${t.tagger}`, `Date:   ${gitDate(t.time)}`, '', t.message, '');
      }
      const id = this.rev(spec);
      const deco = this.decorations();
      const c = this.obj(id);
      out.push(...this.formatCommit(id, deco, { oneline: o['--oneline'] }));
      if (o['-s'] || o['--no-patch']) return out.join('\n');
      if (c.parents.length > 1) return out.join('\n');
      const before = this.tree(c.parents[0]);
      if (o['--name-only']) { out.push(...keysOf(before, c.tree).filter((p) => before[p] !== c.tree[p])); return out.join('\n'); }
      if (o['--stat']) { const st = diffStat(before, c.tree); out.push('', ...st.lines, st.summary); return out.join('\n'); }
      const d = treeDiff(before, c.tree);
      if (d.length) out.push('', ...d);
      return out.join('\n');
    }
    gDiff(a) {
      const { o, pos, paths } = this.opts(a, { '--staged': 'bool', '--cached': 'bool', '--stat': 'bool', '--name-only': 'bool', '--name-status': 'bool', '--quiet': 'bool', '--exit-code': 'bool', '--color': 'bool', '--no-color': 'bool', '-w': 'bool' });
      const r = this.s.repo;
      const specPaths = paths.slice();
      const revs = [];
      for (const p of pos) { if (p.includes('..') || this.rev(p, { quiet: true })) revs.push(p); else specPaths.push(p); }
      let left, right;
      const wtTracked = () => { const wt = this.wt(), t = {}; for (const p of keysOf(r.index, r.conflicts)) if (wt[p] !== undefined) t[p] = wt[p]; return t; };
      if (o['--staged'] || o['--cached']) { left = revs[0] ? this.tree(this.rev(revs[0])) : this.headTree(); right = clone(r.index); }
      else if (revs.length === 1 && revs[0].includes('...')) { const [x, y] = revs[0].split('...'); const b = this.rev(y || 'HEAD'); left = this.tree(this.mergeBase(this.rev(x || 'HEAD'), b)); right = this.tree(b); }
      else if (revs.length === 1 && revs[0].includes('..')) { const [x, y] = revs[0].split('..'); left = this.tree(this.rev(x || 'HEAD')); right = this.tree(this.rev(y || 'HEAD')); }
      else if (revs.length === 2) { left = this.tree(this.rev(revs[0])); right = this.tree(this.rev(revs[1])); }
      else if (revs.length === 1) { left = this.tree(this.rev(revs[0])); const wt = this.wt(); right = {}; for (const p of keysOf(left, r.index)) if (wt[p] !== undefined) right[p] = wt[p]; }
      else { left = clone(r.index); for (const p of Object.keys(r.conflicts)) if (!(p in left)) left[p] = ''; right = wtTracked(); }
      let filter = null;
      if (specPaths.length) {
        const sp = specPaths.map((p) => this.repoPath(p));
        filter = (p) => sp.some((s) => s === '' || p === s || p.startsWith(`${s}/`));
      }
      const changed = keysOf(left, right).filter((p) => left[p] !== right[p] && (!filter || filter(p)));
      if (o['--quiet']) return { out: '', code: changed.length ? 1 : 0 };
      if (o['--name-only']) return changed.map((p) => this.rel(p)).join('\n');
      if (o['--name-status']) return changed.map((p) => `${left[p] === undefined ? 'A' : right[p] === undefined ? 'D' : 'M'}\t${this.rel(p)}`).join('\n');
      if (o['--stat']) { const st = diffStat(left, right, filter); return st.rows.length ? [...st.lines, st.summary].join('\n') : ''; }
      return { out: treeDiff(left, right, filter).join('\n'), code: o['--exit-code'] && changed.length ? 1 : 0 };
    }
    gGrep(a) {
      const pos = a.filter((x) => !x.startsWith('-'));
      if (!pos.length) fail('usage: git grep [<options>] <pattern>', 129);
      const flags = a.filter((x) => x.startsWith('-')).join('');
      const re = new RegExp(pos[0], flags.includes('i') ? 'i' : '');
      const wt = this.wt(), out = [];
      for (const p of Object.keys(this.s.repo.index).sort()) {
        lines(wt[p] || '').forEach((ln, i) => { if (re.test(ln)) out.push(`${col('magenta', this.rel(p))}${col('cyan', ':')}${flags.includes('n') ? `${col('green', i + 1)}${col('cyan', ':')}` : ''}${ln}`); });
      }
      return { out: out.join('\n'), code: out.length ? 0 : 1 };
    }

    // ---------- branches ----------
    validBranch(name) {
      return !(!name || /\s|\.\.|[~^:?*[\\]|^-|\/$|^\/|\.lock$|@\{|\/\/|^\.|\/\./.test(name) || name === 'HEAD');
    }
    gBranch(a) {
      const { o, pos } = this.opts(a, { '-d': 'bool', '-D': 'bool', '--delete': 'bool', '-m': 'bool', '-M': 'bool', '-a': 'bool', '--all': 'bool', '-r': 'bool', '--remotes': 'bool', '-v': 'bool', '-vv': 'bool', '--show-current': 'bool', '-u': 'value', '--set-upstream-to': 'value', '--unset-upstream': 'bool', '-f': 'bool', '--force': 'bool', '--list': 'bool', '-l': 'bool', '-c': 'bool', '--merged': 'bool', '--no-merged': 'bool', '-h': 'bool' });
      const r = this.s.repo, cur = this.curBranch();
      if (o['-h']) return 'usage: git branch [<options>] [-r | -a] [--merged] [--no-merged]\n   or: git branch [<options>] [-f] <branch-name> [<start-point>]\n   or: git branch [<options>] [-r] (-d | -D) <branch-name>...\n   or: git branch [<options>] (-m | -M) [<old-branch>] <new-branch>';
      if (o['--show-current']) return cur ?? '';
      if (o['-u'] || o['--set-upstream-to']) {
        const up = o['-u'] || o['--set-upstream-to'];
        const b = pos[0] || cur;
        if (r.tracking[up] === undefined) fail(`fatal: the requested upstream branch '${up}' does not exist\nhint: If you are planning on basing your work on an upstream\nhint: branch that already exists at the remote, you may need to\nhint: run "git fetch" to retrieve it.`, 128);
        r.upstream[b] = up;
        return `branch '${b}' set up to track '${up}'.`;
      }
      if (o['--unset-upstream']) { delete r.upstream[pos[0] || cur]; return ''; }
      if (o['-d'] || o['-D'] || o['--delete']) {
        if (!pos.length) fail('fatal: branch name required', 128);
        const out = [];
        for (const name of pos) {
          if (o['-r']) { if (r.tracking[name] === undefined) fail(`error: remote-tracking branch '${name}' not found`); out.push(`Deleted remote-tracking branch ${name} (was ${this.short(r.tracking[name])}).`); delete r.tracking[name]; continue; }
          if (r.branches[name] === undefined) fail(`error: branch '${name}' not found`);
          if (name === cur) fail(`error: cannot delete branch '${name}' used by worktree at '${this.absPath(r.root)}'`);
          const id = r.branches[name];
          const up = r.upstream[name] && r.tracking[r.upstream[name]];
          const merged = this.isAncestor(id, this.headId()) || (up && this.isAncestor(id, up));
          if (!merged && !o['-D'] && !o['-f']) fail(`error: the branch '${name}' is not fully merged\nhint: If you are sure you want to delete it, run 'git branch -D ${name}'\nhint: Disable this message with "git config advice.forceDeleteBranch false"`);
          delete r.branches[name]; delete r.upstream[name];
          out.push(`Deleted branch ${name} (was ${this.short(id)}).`);
        }
        return out.join('\n');
      }
      if (o['-m'] || o['-M']) {
        const [from, to] = pos.length === 2 ? pos : [cur, pos[0]];
        if (!to) fail('fatal: branch name required', 128);
        if (r.branches[from] === undefined && !(from === cur && this.headId() === undefined)) fail(`error: refname refs/heads/${from} not found\nfatal: Branch rename failed`, 128);
        if (!this.validBranch(to)) fail(`fatal: '${to}' is not a valid branch name`, 128);
        if (r.branches[to] !== undefined && !o['-M']) fail(`fatal: a branch named '${to}' already exists`, 128);
        if (r.branches[from] !== undefined) r.branches[to] = r.branches[from];
        delete r.branches[from];
        if (r.upstream[from]) { r.upstream[to] = r.upstream[from]; delete r.upstream[from]; }
        if (cur === from) r.head = { branch: to };
        return '';
      }
      const listing = !pos.length || o['--list'] || o['-l'];
      if (listing) {
        const out = [];
        const showLocal = !(o['-r'] || o['--remotes']);
        const showRemote = o['-r'] || o['--remotes'] || o['-a'] || o['--all'];
        const verbose = o['-v'] || o['-vv'];
        let names = Object.keys(r.branches).sort();
        if (o['--merged']) names = names.filter((b) => this.isAncestor(r.branches[b], this.headId()));
        if (o['--no-merged']) names = names.filter((b) => !this.isAncestor(r.branches[b], this.headId()));
        const w = Math.max(0, ...names.map((n) => n.length));
        if (showLocal) {
          if (cur === undefined && this.headId()) {
            const label = r.op && r.op.type === 'rebase' ? `(no branch, rebasing ${r.op.branch})` : r.bisect ? `(no branch, bisect started on ${r.bisect.origBranch})` : `(HEAD detached at ${this.short(r.head.id)})`;
            out.push(`* ${col('green', label)}${verbose ? ` ${col('yellow', this.short(r.head.id))} ${this.subject(r.head.id)}` : ''}`);
          }
          for (const b of names) {
            let line = b === cur ? `* ${col('green', b.padEnd(verbose ? w : 0))}` : `  ${b.padEnd(verbose ? w : 0)}`;
            if (verbose) {
              const id = r.branches[b];
              let track = '';
              const t = this.trackInfo(b);
              if (t && o['-vv']) {
                const bits = t.gone ? ['gone'] : [t.ahead ? `ahead ${t.ahead}` : '', t.behind ? `behind ${t.behind}` : ''].filter(Boolean);
                track = `[${col('blue', t.up)}${bits.length ? `: ${bits.join(', ')}` : ''}] `;
              } else if (t && !t.gone && (t.ahead || t.behind)) track = `[${[t.ahead ? `ahead ${t.ahead}` : '', t.behind ? `behind ${t.behind}` : ''].filter(Boolean).join(', ')}] `;
              line += ` ${col('yellow', this.short(id))} ${track}${this.subject(id)}`;
            }
            out.push(line.trimEnd());
          }
        }
        if (showRemote) {
          for (const t of Object.keys(r.tracking).sort()) out.push(`  ${col('red', o['-r'] || o['--remotes'] ? t : `remotes/${t}`)}${verbose ? ` ${col('yellow', this.short(r.tracking[t]))} ${this.subject(r.tracking[t])}` : ''}`);
        }
        return out.join('\n');
      }
      const [name, start] = pos;
      if (!this.validBranch(name)) fail(`fatal: '${name}' is not a valid branch name`, 128);
      if (r.branches[name] !== undefined && !(o['-f'] || o['--force'])) fail(`fatal: a branch named '${name}' already exists`, 128);
      if (!this.headId() && !start) fail(`fatal: not a valid object name: '${cur}'`, 128);
      const id = this.rev(start || 'HEAD');
      r.branches[name] = id;
      if (start && r.tracking[start] !== undefined) { r.upstream[name] = start; return `branch '${name}' set up to track '${start}'.`; }
      return '';
    }
    switchTo(target, { create = null, force = false, detach = false, track = null } = {}) {
      const r = this.s.repo;
      const fromName = this.curBranch() ?? this.short(this.headId());
      if (create) {
        if (!this.validBranch(create.name)) fail(`fatal: '${create.name}' is not a valid branch name`, 128);
        if (r.branches[create.name] !== undefined && !create.reset) fail(`fatal: a branch named '${create.name}' already exists`, 128);
        if (!this.headId() && !create.start) {
          // Unborn branch: just rename where HEAD points.
          r.head = { branch: create.name };
          return `Switched to a new branch '${create.name}'`;
        }
        const id = this.rev(create.start || 'HEAD');
        this.checkoutTree(id, { force });
        r.prevBranch = this.curBranch() ?? null;
        r.branches[create.name] = id;
        r.head = { branch: create.name };
        this.reflog(id, `checkout: moving from ${fromName} to ${create.name}`);
        let msg = `Switched to a new branch '${create.name}'`;
        const up = track || (create.start && r.tracking[create.start] !== undefined ? create.start : null);
        if (up) { r.upstream[create.name] = up; msg = `branch '${create.name}' set up to track '${up}'.\n${msg}`; }
        return msg;
      }
      if (!detach && r.branches[target] !== undefined) {
        if (target === this.curBranch()) return `Already on '${target}'${this.trackLine(target)}`;
        const id = r.branches[target];
        this.checkoutTree(id, { force });
        r.prevBranch = this.curBranch() ?? null;
        r.head = { branch: target };
        this.reflog(id, `checkout: moving from ${fromName} to ${target}`);
        const carried = this.changes();
        const m = [...carried.staged, ...carried.unstaged].map((x) => `${x.kind === 'deleted' ? 'D' : x.kind === 'new file' ? 'A' : 'M'}\t${this.rel(x.p)}`);
        return [...new Set(m)].concat([`Switched to branch '${target}'${this.trackLine(target)}`]).join('\n');
      }
      const id = this.rev(target);
      const wasDetached = this.curBranch() === undefined;
      const prevId = this.headId();
      this.checkoutTree(id, { force });
      r.prevBranch = this.curBranch() ?? null;
      r.head = { id };
      this.reflog(id, `checkout: moving from ${fromName} to ${target}`);
      if (wasDetached) return `Previous HEAD position was ${this.short(prevId)} ${this.subject(prevId)}\nHEAD is now at ${this.short(id)} ${this.subject(id)}`;
      return `Note: switching to '${target}'.\n\nYou are in 'detached HEAD' state. You can look around, make experimental\nchanges and commit them, and you can discard any commits you make in this\nstate without impacting any branches by switching back to a branch.\n\nIf you want to create a new branch to retain commits you create, you may\ndo so (now or later) by using -c with the switch command. Example:\n\n  git switch -c <new-branch-name>\n\nOr undo this operation with:\n\n  git switch -\n\nHEAD is now at ${this.short(id)} ${this.subject(id)}`;
    }
    trackLine(b) {
      const t = this.trackInfo(b);
      if (!t || t.gone) return '';
      if (!t.ahead && !t.behind) return `\nYour branch is up to date with '${t.up}'.`;
      if (t.ahead && !t.behind) return `\nYour branch is ahead of '${t.up}' by ${plural(t.ahead, 'commit')}.\n  (use "git push" to publish your local commits)`;
      if (!t.ahead) return `\nYour branch is behind '${t.up}' by ${plural(t.behind, 'commit')}, and can be fast-forwarded.\n  (use "git pull" to update your local branch)`;
      return `\nYour branch and '${t.up}' have diverged,\nand have ${t.ahead} and ${t.behind} different commits each, respectively.`;
    }
    guardOp() {
      const r = this.s.repo;
      if (r.op && Object.keys(r.conflicts).length) fail(`error: you need to resolve your current index first\n${Object.keys(r.conflicts).map((p) => `${this.rel(p)}: needs merge`).join('\n')}`);
    }
    gSwitch(a) {
      const { o, pos } = this.opts(a, { '-c': 'value', '--create': 'value', '-C': 'value', '--force-create': 'value', '-d': 'bool', '--detach': 'bool', '-f': 'bool', '--force': 'bool', '--discard-changes': 'bool', '-t': 'bool', '--track': 'bool', '--guess': 'bool', '--orphan': 'value' });
      const r = this.s.repo;
      this.guardOp();
      const force = o['-f'] || o['--force'] || o['--discard-changes'];
      const create = o['-c'] || o['--create'] || o['-C'] || o['--force-create'];
      if (create) return this.switchTo(null, { create: { name: create, start: pos[0], reset: !!(o['-C'] || o['--force-create']) }, force });
      if (!pos.length) fail('fatal: missing branch or commit argument', 128);
      let target = pos[0];
      if (target === '-') { if (!r.prevBranch) fail('fatal: no previous branch to switch back to', 128); target = r.prevBranch; }
      if (o['-d'] || o['--detach']) return this.switchTo(target, { detach: true, force });
      if (r.branches[target] === undefined) {
        const remote = Object.keys(r.tracking).find((t) => t.replace(/^[^/]+\//, '') === target);
        if (remote) return this.switchTo(null, { create: { name: target, start: remote }, track: remote, force });
        if (this.rev(target, { quiet: true })) fail(`fatal: a branch is expected, got commit '${target}'\nhint: If you want to detach HEAD at the commit, try again with the --detach option.`, 128);
        fail(`fatal: invalid reference: ${target}`, 128);
      }
      return this.switchTo(target, { force });
    }
    gCheckout(a) {
      const { o, pos, paths, dash } = this.opts(a, { '-b': 'value', '-B': 'value', '-f': 'bool', '--force': 'bool', '--detach': 'bool', '-t': 'bool', '--track': 'bool', '--ours': 'bool', '--theirs': 'bool', '-p': 'bool', '-q': 'bool', '--orphan': 'value' });
      const r = this.s.repo;
      const force = o['-f'] || o['--force'];
      if (o['-b'] || o['-B']) { this.guardOp(); return this.switchTo(null, { create: { name: o['-b'] || o['-B'], start: pos[0], reset: !!o['-B'] }, force }); }
      // checkout [rev] -- paths  or  checkout paths
      const isRev = pos[0] !== undefined && (pos[0] === '-' || this.rev(pos[0], { quiet: true }) || Object.keys(r.tracking).some((t) => t.replace(/^[^/]+\//, '') === pos[0]));
      const wt = this.wt();
      if (dash || (pos.length && !isRev)) {
        const src = dash && pos.length ? this.tree(this.rev(pos[0])) : null;
        const specs = dash ? paths : pos;
        if (o['--ours'] || o['--theirs']) {
          const op = r.op;
          const m = this.pathspec(specs, Object.keys(r.conflicts));
          for (const p of m.paths) {
            const ours = this.headTree()[p], theirs = op && (op.theirs || op.id) ? this.tree(op.type === 'merge' ? op.theirs : op.id)[p] : undefined;
            // During a rebase, "ours" is the branch being rebased onto and "theirs" is your commit.
            const v = o['--ours'] ? ours : theirs;
            if (v !== undefined) this.wtSet(p, v);
          }
          return '';
        }
        const universe = new Set([...Object.keys(r.index), ...(src ? Object.keys(src) : [])]);
        const m = this.pathspec(specs, universe);
        if (m.unmatched.length) fail(`error: pathspec '${m.unmatched[0]}' did not match any file(s) known to git`);
        for (const p of m.paths) {
          if (src) { if (src[p] !== undefined) { r.index[p] = src[p]; this.wtSet(p, src[p]); } }
          else { if (r.conflicts[p]) fail(`error: path '${this.rel(p)}' is unmerged`); this.wtSet(p, r.index[p]); }
        }
        void wt;
        return m.paths.length > 1 ? `Updated ${m.paths.length} paths from the ${src ? 'tree' : 'index'}` : `Updated 1 path from the ${src ? 'tree' : 'index'}`;
      }
      if (!pos.length) return '';
      this.guardOp();
      let target = pos[0];
      if (target === '-') { if (!r.prevBranch) fail('error: no previous branch', 1); target = r.prevBranch; }
      if (r.branches[target] === undefined && !o['--detach']) {
        const remote = Object.keys(r.tracking).find((t) => t.replace(/^[^/]+\//, '') === target);
        if (remote && r.tracking[target] === undefined) return this.switchTo(null, { create: { name: target, start: remote }, track: remote, force });
      }
      return this.switchTo(target, { detach: !!o['--detach'] || r.branches[target] === undefined, force });
    }

    // ---------- merge ----------
    gMerge(a) {
      const { o, pos } = this.opts(a, { '--squash': 'bool', '--no-ff': 'bool', '--ff-only': 'bool', '--ff': 'bool', '-m': 'value', '--abort': 'bool', '--continue': 'bool', '--no-edit': 'bool', '--edit': 'bool', '-e': 'bool', '--no-commit': 'bool', '-q': 'bool' });
      const r = this.s.repo;
      if (o['--abort']) {
        if (!r.op || r.op.type !== 'merge') fail('fatal: There is no merge to abort (MERGE_HEAD missing).', 128);
        this.hardReset(this.headTree()); r.op = null; return '';
      }
      if (o['--continue']) {
        if (!r.op || r.op.type !== 'merge') fail('fatal: There is no merge in progress (MERGE_HEAD missing).', 128);
        return this.gCommit(['--no-edit']);
      }
      if (r.op) fail(r.op.type === 'merge' ? 'error: Merging is not possible because you have unmerged files.\nhint: Fix them up in the work tree, and then use \'git add/rm <file>\'\nhint: as appropriate to mark resolution and make a commit.\nfatal: Exiting because of an unresolved conflict.' : `fatal: You have not concluded your ${r.op.type} yet.`, 128);
      if (!pos.length) {
        const up = this.curBranch() && r.upstream[this.curBranch()];
        if (!up) fail('fatal: No remote for the current branch.', 128);
        pos.push(up);
      }
      const name = pos[0];
      const theirs = this.rev(name);
      const ours = this.headId();
      const label = r.tracking[name] !== undefined ? `remote-tracking branch '${name}'` : r.branches[name] !== undefined ? `branch '${name}'` : `commit '${this.short(theirs)}'`;
      const cur = this.curBranch();
      const defaultMsg = `Merge ${label}${cur && cur !== 'main' && cur !== 'master' ? ` into ${cur}` : ''}`;
      if (!ours) {
        this.checkoutTree(theirs, { verb: 'merge' });
        this.setHead(theirs, `merge ${name}: Fast-forward`);
        return `Fast-forward`;
      }
      if (this.isAncestor(theirs, ours)) return 'Already up to date.';
      const dirty = this.dirtyPaths();
      const base = this.mergeBase(ours, theirs);
      const ff = base === ours;
      if (o['--ff-only'] && !ff) fail('hint: Diverging branches can\'t be fast-forwarded, you need to either:\nhint:\nhint: \tgit merge --no-ff\nhint:\nhint: or:\nhint:\nhint: \tgit rebase\nhint:\nfatal: Not possible to fast-forward, aborting.', 128);
      const headTree = this.headTree();
      const result = ff ? { tree: this.tree(theirs), conflicts: {} } : mergeTrees(this.tree(base), headTree, this.tree(theirs), 'HEAD', name);
      const touched = keysOf(headTree, result.tree).filter((p) => headTree[p] !== result.tree[p]);
      const blocked = touched.filter((p) => dirty.has(p));
      if (blocked.length) fail(`error: Your local changes to the following files would be overwritten by merge:\n${blocked.map((p) => `\t${this.rel(p)}`).join('\n')}\nPlease commit your changes or stash them before you merge.\nAborting`);
      const st = diffStat(headTree, result.tree, null, { create: true });
      if (o['--squash']) {
        this.applyMergeResult(result, headTree);
        const commits = this.revList([theirs], [ours]);
        r.squashMsg = `Squashed commit of the following:\n\n${commits.map((id) => { const c = this.obj(id); return `commit ${id}\nAuthor: ${c.author}\nDate:   ${gitDate(c.time)}\n\n${c.message.split('\n').map((l) => `    ${l}`).join('\n')}\n`; }).join('\n')}`;
        const out = [];
        if (ff) out.push(`Updating ${this.short(ours)}..${this.short(theirs)}`, 'Fast-forward');
        for (const p of Object.keys(result.conflicts)) out.push(`Auto-merging ${this.rel(p)}`, `CONFLICT (content): Merge conflict in ${this.rel(p)}`);
        out.push('Squash commit -- not updating HEAD');
        if (Object.keys(result.conflicts).length) out.push('Automatic merge failed; fix conflicts and then commit the result.');
        else { if (!ff) out.push('Automatic merge went well; stopped before committing as requested'); else out.push(...st.lines, st.summary, ...st.modes); }
        return { out: out.join('\n'), code: Object.keys(result.conflicts).length ? 1 : 0 };
      }
      if (ff && !o['--no-ff']) {
        this.checkoutTree(theirs, { verb: 'merge' });
        r.origHead = ours;
        this.setHead(theirs, `merge ${name}: Fast-forward`);
        return [`Updating ${this.short(ours)}..${this.short(theirs)}`, 'Fast-forward', ...st.lines, st.summary, ...st.modes].join('\n');
      }
      const out = keysOf(this.tree(base), headTree, this.tree(theirs)).filter((p) => headTree[p] !== undefined && this.tree(theirs)[p] !== undefined && headTree[p] !== this.tree(theirs)[p] && this.tree(base)[p] !== headTree[p] && this.tree(base)[p] !== this.tree(theirs)[p]).map((p) => `Auto-merging ${this.rel(p)}`);
      if (Object.keys(result.conflicts).length) {
        this.applyMergeResult(result, headTree);
        r.op = { type: 'merge', theirs, msg: o['-m'] || defaultMsg };
        for (const [p, k] of Object.entries(result.conflicts)) out.push(k === 'both modified' || k === 'both added' ? `CONFLICT (${k === 'both added' ? 'add/add' : 'content'}): Merge conflict in ${this.rel(p)}` : `CONFLICT (modify/delete): ${this.rel(p)} ${k}. Version of ${this.rel(p)} left in tree.`);
        out.push('Automatic merge failed; fix conflicts and then commit the result.');
        return { out: out.join('\n'), code: 1 };
      }
      this.applyMergeResult(result, headTree);
      if (o['--no-commit']) { r.op = { type: 'merge', theirs, msg: o['-m'] || defaultMsg }; out.push('Automatic merge went well; stopped before committing as requested'); return out.join('\n'); }
      const id = this.mkCommit(result.tree, [ours, theirs], o['-m'] || defaultMsg);
      r.origHead = ours;
      this.setHead(id, `merge ${name}: Merge made by the 'ort' strategy.`);
      out.push("Merge made by the 'ort' strategy.", ...st.lines, st.summary, ...st.modes);
      return out.join('\n');
    }

    // ---------- cherry-pick / revert ----------
    applyCommit(id, { revert = false } = {}) {
      const c = this.obj(id);
      const head = this.headTree();
      const parentTree = this.tree(c.parents[0]);
      const label = `${this.short(id)} (${c.message.split('\n')[0]})`;
      return revert ? mergeTrees(c.tree, head, parentTree, 'HEAD', `parent of ${label}`) : mergeTrees(parentTree, head, c.tree, 'HEAD', label);
    }
    gCherryPick(a) {
      const { o, pos } = this.opts(a, { '--continue': 'bool', '--abort': 'bool', '--skip': 'bool', '-n': 'bool', '--no-commit': 'bool', '-x': 'bool', '-e': 'bool' });
      return this.pickLike('cherry-pick', o, pos);
    }
    gRevert(a) {
      const { o, pos } = this.opts(a, { '--continue': 'bool', '--abort': 'bool', '--skip': 'bool', '-n': 'bool', '--no-commit': 'bool', '--no-edit': 'bool', '-m': 'value', '-e': 'bool' });
      return this.pickLike('revert', o, pos);
    }
    pickLike(kind, o, pos) {
      const r = this.s.repo;
      if (o['--abort']) {
        if (!r.op || r.op.type !== kind) fail(`error: no ${kind} in progress`, 128);
        this.hardReset(this.headTree()); r.op = null; return '';
      }
      if (o['--continue']) {
        if (!r.op || r.op.type !== kind) fail(`error: no ${kind} in progress`, 128);
        if (Object.keys(r.conflicts).length) fail(`error: Committing is not possible because you have unmerged files.\nfatal: ${kind} failed`, 128);
        const msg = r.op.msg;
        r.op = null;
        return this.gCommit(['-m', msg]);
      }
      if (o['--skip']) { if (!r.op || r.op.type !== kind) fail(`error: no ${kind} in progress`, 128); this.hardReset(this.headTree()); r.op = null; return ''; }
      if (r.op) fail(`error: ${kind} is not possible because you have unmerged files.`, 128);
      if (!pos.length) fail(`usage: git ${kind} [<options>] <commit-ish>...`, 129);
      const out = [];
      for (const spec of pos) {
        const ids = spec.includes('..') ? this.parseRange([spec]) : null;
        const list = ids ? this.revList(ids.include, ids.exclude).reverse() : [this.rev(spec)];
        for (const id of list) {
          const c = this.obj(id);
          if (c.parents.length > 1 && !o['-m']) fail(`error: commit ${id} is a merge but no -m option was given.\nfatal: ${kind} failed`, 128);
          if (!this.isClean()) fail(`error: your local changes would be overwritten by ${kind}.\nhint: commit your changes or stash them to proceed.\nfatal: ${kind} failed`, 128);
          const res = this.applyCommit(id, { revert: kind === 'revert' });
          const msg = kind === 'revert' ? `Revert "${c.message.split('\n')[0]}"\n\nThis reverts commit ${id}.` : c.message + (o['-x'] ? `\n\n(cherry picked from commit ${id})` : '');
          const head = this.headTree();
          this.applyMergeResult(res, head);
          if (Object.keys(res.conflicts).length) {
            r.op = { type: kind, id, msg };
            for (const p of Object.keys(res.conflicts)) out.push(`Auto-merging ${this.rel(p)}`, `CONFLICT (content): Merge conflict in ${this.rel(p)}`);
            out.push(`error: could not ${kind === 'revert' ? 'revert' : 'apply'} ${this.short(id)}... ${c.message.split('\n')[0]}`, 'hint: After resolving the conflicts, mark them with', 'hint: "git add/rm <pathspec>", then run', `hint: "git ${kind} --continue".`, `hint: You can instead skip this commit with "git ${kind} --skip".`, `hint: To abort and get back to the state before "git ${kind}",`, `hint: run "git ${kind} --abort".`);
            return { out: out.join('\n'), code: 1 };
          }
          if (o['-n'] || o['--no-commit']) continue;
          if (sameTree(res.tree, head)) { out.push(`The previous ${kind} is now empty, possibly due to conflict resolution.`); continue; }
          const nid = this.mkCommit(res.tree, [this.headId()], msg, kind === 'cherry-pick' ? c.author : undefined);
          this.setHead(nid, `${kind}: ${msg.split('\n')[0]}`);
          const st = diffStat(head, res.tree, null, { create: true });
          out.push(`[${this.curBranch() ?? 'detached HEAD'} ${this.short(nid)}] ${msg.split('\n')[0]}`, ...(kind === 'cherry-pick' ? [` Date: ${gitDate(c.time)}`] : []), st.summary, ...st.modes);
        }
      }
      return out.join('\n');
    }

    // ---------- rebase ----------
    gRebase(a) {
      const { o, pos } = this.opts(a, { '-i': 'bool', '--interactive': 'bool', '--continue': 'bool', '--abort': 'bool', '--skip': 'bool', '--onto': 'value', '--autosquash': 'bool', '--no-autosquash': 'bool', '--quit': 'bool', '--edit-todo': 'bool', '-q': 'bool', '--root': 'bool', '--keep-base': 'bool' });
      const r = this.s.repo;
      if (o['--abort'] || o['--quit']) {
        if (!r.op || r.op.type !== 'rebase') fail('fatal: No rebase in progress?', 128);
        const op = r.op;
        if (o['--abort']) {
          r.conflicts = {};
          r.head = { id: this.headId() };
          this.hardReset(this.tree(op.origHead));
          r.branches[op.branch] = op.origHead;
          r.head = { branch: op.branch };
          this.reflog(op.origHead, `rebase (abort): returning to refs/heads/${op.branch}`);
        }
        r.op = null;
        return '';
      }
      if (o['--continue'] || o['--skip']) {
        if (!r.op || r.op.type !== 'rebase') fail('fatal: No rebase in progress?', 128);
        return this.rebaseContinue(!!o['--skip']);
      }
      if (o['--edit-todo']) fail('git rebase --edit-todo: not simulated.');
      if (r.op) fail(r.op.type === 'rebase' ? 'fatal: It seems that there is already a rebase-merge directory, and\nI wonder if you are in the middle of another rebase.  If that is the\ncase, please try\n\tgit rebase (--continue | --abort | --skip)' : `fatal: You have not concluded your ${r.op.type}.`, 128);
      const b = this.curBranch();
      if (b === undefined) fail('fatal: You are not currently on a branch. (The simulator only rebases branches.)', 128);
      if (!this.headId()) fail('fatal: your current branch has no commits yet', 128);
      const c = this.changes();
      if (c.unstaged.length) fail('error: cannot rebase: You have unstaged changes.\nerror: Please commit or stash them.');
      if (c.staged.length) fail('error: cannot rebase: Your index contains uncommitted changes.\nerror: Please commit or stash them.');
      let upstreamSpec = pos[0];
      if (!upstreamSpec && !o['--root']) {
        upstreamSpec = r.upstream[b];
        if (!upstreamSpec) fail(`There is no tracking information for the current branch.\nPlease specify which branch you want to rebase against.\n\n    git rebase <branch>\n\nIf you wish to set tracking information for this branch you can do so with:\n\n    git branch --set-upstream-to=origin/<branch> ${b}`, 1);
      }
      const head = this.headId();
      const upstream = o['--root'] ? null : this.rev(upstreamSpec);
      const onto = o['--onto'] ? this.rev(o['--onto']) : upstream;
      let ids = this.revList([head], upstream ? [upstream] : []).reverse().filter((id) => this.obj(id).parents.length < 2);
      // Drop commits whose change is already upstream (as git does).
      if (upstream) {
        const upstreamPatches = new Set(this.revList([upstream], [head]).map((id) => this.patchId(id)));
        ids = ids.filter((id) => !upstreamPatches.has(this.patchId(id)));
      }
      const interactive = o['-i'] || o['--interactive'];
      const autosquash = !o['--no-autosquash'] && (o['--autosquash'] || String(this.cfg()['rebase.autosquash']) === 'true');
      let todo = ids.map((id) => ({ action: 'pick', id }));
      if (autosquash) todo = this.autosquash(todo);
      if (!interactive && onto && this.mergeBase(head, onto) === onto && !o['--onto'] && !autosquash) {
        return `Current branch ${b} is up to date.`;
      }
      if (interactive) {
        const text = `${todo.map((t) => `${t.action} ${this.short(t.id)} ${this.subject(t.id)}`).join('\n')}\n\n# Rebase ${upstream ? this.short(upstream) : 'root'}..${this.short(head)} onto ${onto ? this.short(onto) : 'root'} (${plural(todo.length, 'command')})\n#\n# Commands:\n# p, pick <commit> = use commit\n# r, reword <commit> = use commit, but edit the commit message\n# e, edit <commit> = use commit, but stop for amending\n# s, squash <commit> = use commit, but meld into previous commit\n# f, fixup <commit> = like "squash" but keep only the previous\n#                    commit's log message\n# d, drop <commit> = remove commit\n#\n# These lines can be re-ordered; they are executed from top to bottom.\n#\n# If you remove a line here THAT COMMIT WILL BE LOST.\n#\n# However, if you remove everything, the rebase will be aborted.\n`;
        return {
          out: '',
          editor: {
            title: 'git-rebase-todo', text,
            hint: 'Change "pick" to drop, squash, fixup, reword or edit; reorder lines to reorder commits. Save to start the rebase.',
            save: (t) => {
              const parsed = [];
              const names = { p: 'pick', pick: 'pick', r: 'reword', reword: 'reword', e: 'edit', edit: 'edit', s: 'squash', squash: 'squash', f: 'fixup', fixup: 'fixup', d: 'drop', drop: 'drop' };
              for (const raw of lines(t)) {
                const ln = raw.trim();
                if (!ln || ln.startsWith('#')) continue;
                const [act, ref] = ln.split(/\s+/);
                if (!names[act]) return { out: `error: invalid line: ${ln}\nYou can fix this with 'git rebase --edit-todo' and then run 'git rebase --continue'.\n(In the simulator: run the git rebase -i command again.)`, code: 1 };
                const id = this.rev(ref, { quiet: true });
                if (!id) return { out: `error: could not parse '${ref}'`, code: 1 };
                parsed.push({ action: names[act], id });
              }
              if (!parsed.length) return { out: 'Nothing to do', code: 0 };
              if (parsed[0].action === 'squash' || parsed[0].action === 'fixup') return { out: `error: cannot '${parsed[0].action}' without a previous commit`, code: 1 };
              return this.rebaseStart(b, head, onto, parsed, true);
            },
            cancel: () => ({ out: 'Nothing to do', code: 0 }),
          },
        };
      }
      return this.rebaseStart(b, head, onto, todo, false);
    }
    autosquash(todo) {
      const out = todo.filter((t) => !/^(fixup|squash)! /.test(this.subject(t.id)));
      for (const t of todo) {
        const m = this.subject(t.id).match(/^(fixup|squash)! (.*)$/);
        if (!m) continue;
        let target = m[2];
        while (/^(fixup|squash)! /.test(target)) target = target.replace(/^(fixup|squash)! /, '');
        const at = out.findIndex((x) => this.subject(x.id) === target || x.id.startsWith(target));
        if (at < 0) { out.push(t); continue; }
        let k = at + 1;
        while (k < out.length && (out[k].action === 'fixup' || out[k].action === 'squash')) k++;
        out.splice(k, 0, { action: m[1], id: t.id });
      }
      return out;
    }
    rebaseStart(branch, head, onto, todo, interactive) {
      const r = this.s.repo;
      r.origHead = head;
      r.op = { type: 'rebase', branch, origHead: head, onto, todo, done: [], stopped: null, interactive };
      // Detach at onto (or keep the first commits if the todo starts with unchanged picks).
      r.head = { id: head };
      this.checkoutTree(onto, { force: true });
      r.head = { id: onto };
      this.reflog(onto, `rebase (start): checkout ${this.short(onto)}`);
      return this.rebaseStep([]);
    }
    rebaseStep(out) {
      const r = this.s.repo, op = r.op;
      while (op.todo.length) {
        const step = op.todo.shift();
        const c = this.obj(step.id);
        const cur = this.headId();
        if (step.action === 'drop') { op.done.push(step); continue; }
        // Unchanged history: reuse the commit as-is.
        if ((step.action === 'pick' || step.action === 'edit') && c.parents[0] === cur) {
          this.checkoutTree(step.id, { force: true });
          r.head = { id: step.id };
          this.reflog(step.id, `rebase: fast-forward`);
          op.done.push(step);
          if (step.action === 'edit') return this.rebaseStopEdit(step, out);
          continue;
        }
        const res = this.applyCommit(step.id);
        const head = this.headTree();
        this.applyMergeResult(res, head);
        if (Object.keys(res.conflicts).length) {
          op.stopped = { ...step, conflict: true };
          for (const p of Object.keys(res.conflicts)) out.push(`Auto-merging ${this.rel(p)}`, `CONFLICT (content): Merge conflict in ${this.rel(p)}`);
          out.push(`error: could not apply ${this.short(step.id)}... ${c.message.split('\n')[0]}`, 'hint: Resolve all conflicts manually, mark them as resolved with', 'hint: "git add/rm <conflicted_files>", then run "git rebase --continue".', 'hint: You can instead skip this commit: run "git rebase --skip".', 'hint: To abort and get back to the state before "git rebase", run "git rebase --abort".', `Could not apply ${this.short(step.id)}... ${c.message.split('\n')[0]}`);
          return { out: out.join('\n'), code: 1 };
        }
        this.rebaseCommit(step, res.tree);
        op.done.push(step);
        if (step.action === 'edit') return this.rebaseStopEdit(step, out);
        if (step.action === 'reword') return this.rebaseReword(out);
      }
      return this.rebaseFinish(out);
    }
    rebaseCommit(step, tree) {
      const r = this.s.repo, c = this.obj(step.id), cur = this.headId();
      if ((step.action === 'squash' || step.action === 'fixup') && cur !== r.op.onto) {
        const prev = this.obj(cur);
        const message = step.action === 'fixup' ? prev.message : `${prev.message}\n\n${c.message}`;
        const id = this.mkCommit(tree, prev.parents.slice(), message, prev.author);
        r.head = { id };
        this.reflog(id, `rebase (${step.action}): ${message.split('\n')[0]}`);
        return id;
      }
      if (sameTree(tree, this.tree(cur))) return cur;
      const id = this.mkCommit(tree, [cur], c.message, c.author);
      r.head = { id };
      this.reflog(id, `rebase (${step.action}): ${c.message.split('\n')[0]}`);
      return id;
    }
    rebaseStopEdit(step, out) {
      this.s.repo.op.stopped = { ...step, conflict: false };
      const id = this.headId();
      out.push(`Stopped at ${this.short(id)}...  ${this.subject(id)}`, 'You can amend the commit now, with', '', '  git commit --amend ', '', 'Once you are satisfied with your changes, run', '', '  git rebase --continue');
      return { out: out.join('\n') };
    }
    rebaseReword(out) {
      const id = this.headId(), c = this.obj(id);
      return {
        out: out.join('\n'),
        editor: {
          title: 'COMMIT_EDITMSG', text: `${c.message}\n\n# Please enter the commit message for your changes. Lines starting\n# with '#' will be ignored.\n`,
          save: (t) => {
            const msg = t.split('\n').filter((l) => !l.startsWith('#')).join('\n').replace(/\s+$/, '') || c.message;
            const nid = this.mkCommit(c.tree, c.parents.slice(), msg, c.author);
            this.s.repo.head = { id: nid };
            this.reflog(nid, `rebase (reword): ${msg.split('\n')[0]}`);
            return this.rebaseStep([`[detached HEAD ${this.short(nid)}] ${msg.split('\n')[0]}`]);
          },
          cancel: () => this.rebaseStep([]),
        },
      };
    }
    rebaseContinue(skip) {
      const r = this.s.repo, op = r.op;
      const out = [];
      if (skip) {
        this.hardReset(this.headTree());
        if (op.stopped && op.stopped.conflict) op.done.push({ ...op.stopped, action: 'drop' });
        op.stopped = null;
        return this.rebaseStep(out);
      }
      if (Object.keys(r.conflicts).length) fail(`${Object.keys(r.conflicts).map((p) => `${this.rel(p)}: needs merge`).join('\n')}\nYou must edit all merge conflicts and then\nmark them as resolved using git add`);
      const st = op.stopped;
      if (st && st.conflict) {
        const c = this.obj(st.id);
        const tree = clone(r.index);
        if (!sameTree(tree, this.headTree()) || st.action === 'squash' || st.action === 'fixup') {
          const id = this.rebaseCommit(st, tree);
          out.push(`[detached HEAD ${this.short(id)}] ${this.subject(id)}`);
          const s2 = diffStat(this.tree(this.obj(id).parents[0]), tree, null, { create: true });
          if (s2.summary) out.push(s2.summary, ...s2.modes);
        }
        void c;
        op.done.push(st);
        op.stopped = null;
        if (st.action === 'edit') return this.rebaseStopEdit(st, out);
        if (st.action === 'reword') return this.rebaseReword(out);
      } else if (st) {
        const c = this.changes();
        if (c.staged.length || c.unstaged.length) fail('error: you have staged changes in your working tree\nIf these changes are meant to be squashed into the previous commit, run:\n\n  git commit --amend\n\nThen run git rebase --continue.');
        op.stopped = null;
      }
      return this.rebaseStep(out);
    }
    rebaseFinish(out) {
      const r = this.s.repo, op = r.op, id = this.headId();
      r.branches[op.branch] = id;
      r.head = { branch: op.branch };
      this.reflog(id, `rebase (finish): returning to refs/heads/${op.branch}`);
      r.op = null;
      out.push(`Successfully rebased and updated refs/heads/${op.branch}.`);
      return { out: out.join('\n') };
    }

    // ---------- stash ----------
    gStash(a) {
      const r = this.s.repo;
      let [sub, ...rest] = a;
      if (!sub || sub.startsWith('-')) { rest = a; sub = 'push'; }
      if (sub === 'save') { sub = 'push'; rest = rest.length ? ['-m', rest.join(' ')] : []; }
      const pick = (arg) => {
        if (!r.stash.length) fail('No stash entries found.');
        const n = arg === undefined ? 0 : /^\d+$/.test(arg) ? Number(arg) : Number((String(arg).match(/stash@\{(\d+)\}/) || [])[1]);
        if (!(n >= 0 && n < r.stash.length)) fail(`error: ${arg} is not a valid reference`);
        return n;
      };
      switch (sub) {
        case 'push': {
          const { o } = this.opts(rest, { '-m': 'value', '--message': 'value', '-u': 'bool', '--include-untracked': 'bool', '-k': 'bool', '--keep-index': 'bool', '-a': 'bool', '--all': 'bool', '-q': 'bool' });
          if (!this.headId()) fail('You do not have the initial commit yet');
          const c = this.changes();
          const withUntracked = o['-u'] || o['--include-untracked'] || o['-a'] || o['--all'];
          if (!c.staged.length && !c.unstaged.length && !(withUntracked && c.untracked.length)) return 'No local changes to save';
          const wt = this.wt();
          const work = {};
          for (const p of Object.keys(r.index)) if (wt[p] !== undefined) work[p] = wt[p];
          const untracked = {};
          if (withUntracked) for (const p of c.untracked) untracked[p] = wt[p];
          const base = this.headId();
          const where = this.curBranch() ?? '(no branch)';
          const msg = o['-m'] || o['--message'] ? `On ${where}: ${o['-m'] || o['--message']}` : `WIP on ${where}: ${this.short(base)} ${this.subject(base)}`;
          const commit = sha(JSON.stringify([work, r.index, untracked, base, this.tick()]));
          r.objects[commit] = { id: commit, tree: clone(work), parents: [base], message: msg, author: this.who(), time: this.s.clock };
          r.stash.unshift({ base, index: clone(r.index), work, untracked, msg, commit });
          this.hardReset(this.headTree());
          for (const p of Object.keys(untracked)) this.wtDel(p);
          if (o['-k'] || o['--keep-index']) { for (const [p, v] of Object.entries(r.stash[0].index)) { r.index[p] = v; this.wtSet(p, v); } }
          return o['-q'] ? '' : `Saved working directory and index state ${msg}`;
        }
        case 'list': return r.stash.map((s, i) => `${col('yellow', `stash@{${i}}`)}: ${s.msg}`).join('\n');
        case 'show': {
          const p = rest.includes('-p') || rest.includes('--patch');
          const s = r.stash[pick(rest.find((x) => !x.startsWith('-')))];
          const baseTree = this.tree(s.base);
          if (p) return treeDiff(baseTree, s.work).join('\n');
          const st = diffStat(baseTree, s.work);
          return [...st.lines, st.summary].join('\n');
        }
        case 'drop': {
          const n = pick(rest[0]);
          const [s] = r.stash.splice(n, 1);
          return `Dropped refs/stash@{${n}} (${s.commit})`;
        }
        case 'clear': r.stash = []; return '';
        case 'pop': case 'apply': {
          const n = pick(rest.find((x) => !x.startsWith('-')));
          const s = r.stash[n];
          const head = this.headTree();
          const wt = this.wt();
          const cur = {};
          for (const p of Object.keys(r.index)) if (wt[p] !== undefined) cur[p] = wt[p];
          const baseTree = this.tree(s.base);
          const touched = keysOf(baseTree, s.work).filter((p) => baseTree[p] !== s.work[p]);
          const dirty = this.dirtyPaths();
          const blocked = touched.filter((p) => dirty.has(p));
          if (blocked.length) fail(`error: Your local changes to the following files would be overwritten by merge:\n${blocked.map((p) => `\t${this.rel(p)}`).join('\n')}\nPlease commit your changes or stash them before you merge.\nAborting\nThe stash entry is kept in case you need it again.`);
          for (const p of Object.keys(s.untracked)) if (wt[p] !== undefined) fail(`${this.rel(p)} already exists, no checkout\nerror: could not restore untracked files from stash`);
          const res = mergeTrees(baseTree, head, s.work, 'Updated upstream', 'Stashed changes');
          const out = [];
          for (const p of touched) {
            if (res.tree[p] === undefined) { if (wt[p] !== undefined) { this.wtDel(p); delete r.index[p]; } }
            else this.wtSet(p, res.tree[p]);
            // New files from the stash come back staged; edits come back unstaged.
            if (baseTree[p] === undefined && s.index[p] !== undefined && !res.conflicts[p]) r.index[p] = res.tree[p];
          }
          for (const [p, v] of Object.entries(s.untracked)) this.wtSet(p, v);
          if (Object.keys(res.conflicts).length) {
            for (const p of Object.keys(res.conflicts)) { r.conflicts[p] = res.conflicts[p]; out.push(`Auto-merging ${this.rel(p)}`, `CONFLICT (content): Merge conflict in ${this.rel(p)}`); }
            out.push('On branch ' + (this.curBranch() ?? 'HEAD'), 'The stash entry is kept in case you need it again.');
            return { out: out.join('\n'), code: 1 };
          }
          out.push(this.gStatus([]));
          if (sub === 'pop') { r.stash.splice(n, 1); out.push(`Dropped refs/stash@{${n}} (${s.commit})`); }
          return out.join('\n');
        }
        default: fail(`error: unknown subcommand: \`${sub}'`, 129);
      }
      return '';
    }

    // ---------- tags ----------
    gTag(a) {
      const { o, pos } = this.opts(a, { '-a': 'bool', '--annotate': 'bool', '-m': 'value', '--message': 'value', '-d': 'bool', '--delete': 'bool', '-l': 'bool', '--list': 'bool', '-f': 'bool', '--force': 'bool', '-n': 'bool', '-s': 'bool' });
      const r = this.s.repo;
      if (o['-d'] || o['--delete']) {
        if (!pos.length) fail('fatal: tag name required', 128);
        const out = [];
        for (const t of pos) {
          if (!r.tags[t]) fail(`error: tag '${t}' not found.`);
          out.push(`Deleted tag '${t}' (was ${this.short(r.tags[t].annotated ? r.tags[t].id : r.tags[t].target)})`);
          delete r.tags[t];
        }
        return out.join('\n');
      }
      if (!pos.length || o['-l'] || o['--list']) {
        let names = Object.keys(r.tags).sort();
        if (pos.length) { const re = globRe(pos[0], true); names = names.filter((n) => re.test(n)); }
        return names.map((n) => (o['-n'] ? `${n.padEnd(15)} ${r.tags[n].annotated ? r.tags[n].message.split('\n')[0] : this.subject(r.tags[n].target)}` : n)).join('\n');
      }
      const [name, target] = pos;
      if (!this.validBranch(name)) fail(`fatal: '${name}' is not a valid tag name.`, 128);
      if (r.tags[name] && !(o['-f'] || o['--force'])) fail(`fatal: tag '${name}' already exists`, 128);
      const id = this.rev(target || 'HEAD');
      const annotated = o['-a'] || o['--annotate'] || o['-m'] || o['--message'] || o['-s'];
      const make = (message) => {
        message = (message || '').split('\n').filter((l) => !l.startsWith('#')).join('\n').trim();
        if (annotated && !message) return { out: 'fatal: no tag message?', code: 128 };
        const time = this.tick();
        r.tags[name] = annotated ? { target: id, annotated: true, message, tagger: this.who(), time, id: sha(`tag ${name} ${id} ${message} ${time}`) } : { target: id, annotated: false };
        return { out: '' };
      };
      if (annotated && !(o['-m'] || o['--message'])) return { out: '', editor: { title: 'TAG_EDITMSG', text: `\n#\n# Write a message for tag:\n#   ${name}\n# Lines starting with '#' will be ignored.\n`, save: make, cancel: () => ({ out: 'fatal: no tag message?', code: 128 }) } };
      return make(o['-m'] || o['--message']);
    }

    gReflog(a) {
      const r = this.s.repo;
      const sub = a[0] && !a[0].startsWith('-') ? a[0] : 'show';
      if (sub === 'expire' || sub === 'delete') fail(`git reflog ${sub}: not simulated.`);
      const deco = this.decorations();
      const n = Number((a.find((x) => /^-n?\d+$/.test(x)) || '').replace(/^-n?/, '')) || r.reflog.length;
      return r.reflog.slice(0, n).map((e, i) => `${col('yellow', this.short(e.id))}${this.deco(e.id, deco)} HEAD@{${i}}: ${e.msg}`).join('\n');
    }
    gLsFiles(a) {
      const r = this.s.repo;
      const stage = a.includes('--stage') || a.includes('-s');
      return Object.keys(r.index).sort().map((p) => (stage ? `100644 ${sha(`blob ${r.index[p]}`)} 0\t${this.rel(p)}` : this.rel(p))).join('\n');
    }
    gCatFile(a) {
      const flag = a.find((x) => x.startsWith('-'));
      const spec = a.find((x) => !x.startsWith('-'));
      if (!flag || !spec) fail('usage: git cat-file (-t | -s | -e | -p) <object>', 129);
      const id = this.rev(spec);
      const c = this.obj(id);
      if (flag === '-t') return 'commit';
      if (flag === '-e') return '';
      const treeId = sha(`tree ${JSON.stringify(c.tree)}`);
      const stamp = `${Math.floor((START + c.time * 60000) / 1000)} +0000`;
      const body = [`tree ${treeId}`, ...c.parents.map((p) => `parent ${p}`), `author ${c.author} ${stamp}`, `committer ${c.author} ${stamp}`, '', c.message].join('\n');
      if (flag === '-s') return String(body.length + 1);
      return body;
    }
    gMergeBase(a) {
      const pos = a.filter((x) => !x.startsWith('-'));
      if (pos.length < 2) fail('usage: git merge-base <commit> <commit>', 129);
      if (a.includes('--is-ancestor')) return { out: '', code: this.isAncestor(this.rev(pos[0]), this.rev(pos[1])) ? 0 : 1 };
      const mb = this.mergeBase(this.rev(pos[0]), this.rev(pos[1]));
      return mb || { out: '', code: 1 };
    }
    gRevParse(a) {
      const r = this.s.repo;
      const out = [];
      let short = false, abbrev = false;
      for (const x of a) {
        if (x === '--short') short = true;
        else if (x === '--abbrev-ref') abbrev = true;
        else if (x === '--show-toplevel') out.push(this.absPath(r.root));
        else if (x === '--is-inside-work-tree') out.push('true');
        else if (x === '--git-dir') out.push('.git');
        else if (abbrev) out.push(x === 'HEAD' ? (this.curBranch() ?? 'HEAD') : x === '@{u}' || x === '@{upstream}' ? (r.upstream[this.curBranch()] || fail('fatal: no upstream configured for branch', 128)) : x);
        else { const id = this.rev(x); out.push(short ? this.short(id) : id); }
      }
      return out.join('\n');
    }

    // ---------- remotes ----------
    gRemote(a) {
      const r = this.s.repo;
      const [sub, ...rest] = a;
      if (!sub) return Object.keys(r.remotes).sort().join('\n');
      if (sub === '-v' || sub === '--verbose') return Object.entries(r.remotes).map(([n, u]) => `${n}\t${u} (fetch)\n${n}\t${u} (push)`).join('\n');
      if (sub === 'add') {
        const [name, url] = rest;
        if (!name || !url) fail('usage: git remote add [<options>] <name> <url>', 129);
        if (r.remotes[name]) fail(`error: remote ${name} already exists.`, 3);
        r.remotes[name] = url;
        if (!this.s.servers[url]) this.s.servers[url] = { branches: {}, tags: {} };
        return '';
      }
      if (sub === 'remove' || sub === 'rm') {
        const [name] = rest;
        if (!r.remotes[name]) fail(`error: No such remote: '${name}'`, 2);
        delete r.remotes[name];
        for (const t of Object.keys(r.tracking)) if (t.startsWith(`${name}/`)) delete r.tracking[t];
        for (const [b, u] of Object.entries(r.upstream)) if (u.startsWith(`${name}/`)) delete r.upstream[b];
        return '';
      }
      if (sub === 'get-url') { if (!r.remotes[rest[0]]) fail(`error: No such remote '${rest[0]}'`, 2); return r.remotes[rest[0]]; }
      if (sub === 'set-url') { if (!r.remotes[rest[0]]) fail(`error: No such remote '${rest[0]}'`, 2); r.remotes[rest[0]] = rest[1]; if (!this.s.servers[rest[1]]) this.s.servers[rest[1]] = { branches: {}, tags: {} }; return ''; }
      if (sub === 'rename') {
        const [from, to] = rest;
        if (!r.remotes[from]) fail(`error: No such remote: '${from}'`, 2);
        r.remotes[to] = r.remotes[from]; delete r.remotes[from];
        for (const t of Object.keys(r.tracking)) if (t.startsWith(`${from}/`)) { r.tracking[`${to}/${t.slice(from.length + 1)}`] = r.tracking[t]; delete r.tracking[t]; }
        for (const [b, u] of Object.entries(r.upstream)) if (u.startsWith(`${from}/`)) r.upstream[b] = `${to}/${u.slice(from.length + 1)}`;
        return '';
      }
      if (sub === 'show') {
        const name = rest[0] || 'origin';
        if (!r.remotes[name]) fail(`fatal: '${name}' does not appear to be a git repository`, 128);
        const srv = this.s.servers[r.remotes[name]];
        return [`* remote ${name}`, `  Fetch URL: ${r.remotes[name]}`, `  Push  URL: ${r.remotes[name]}`, '  Remote branches:', ...Object.keys(srv.branches).sort().map((b) => `    ${b.padEnd(20)} ${r.tracking[`${name}/${b}`] !== undefined ? 'tracked' : 'new (next fetch will store in remotes/' + name + ')'}`)].join('\n');
      }
      if (sub === 'prune') return this.gFetch([rest[0] || 'origin', '--prune']);
      fail(`error: unknown subcommand: \`${sub}'`, 129);
      return '';
    }
    server(name) {
      const r = this.s.repo;
      if (!r.remotes[name]) fail(`fatal: '${name}' does not appear to be a git repository\nfatal: Could not read from remote repository.\n\nPlease make sure you have the correct access rights\nand the repository exists.`, 128);
      return this.s.servers[r.remotes[name]];
    }
    gFetch(a) {
      const { o, pos } = this.opts(a, { '--all': 'bool', '--prune': 'bool', '-p': 'bool', '--tags': 'bool', '-q': 'bool', '-v': 'bool' });
      const r = this.s.repo;
      const names = o['--all'] ? Object.keys(r.remotes) : [pos[0] || (this.curBranch() && r.upstream[this.curBranch()] ? r.upstream[this.curBranch()].split('/')[0] : 'origin')];
      if (!Object.keys(r.remotes).length) fail('fatal: \'origin\' does not appear to be a git repository\nfatal: Could not read from remote repository.\n\nPlease make sure you have the correct access rights\nand the repository exists.', 128);
      const out = [];
      for (const name of names) {
        const srv = this.server(name);
        const lines2 = [];
        const only = pos[1] ? [pos[1]] : Object.keys(srv.branches).sort();
        for (const b of only) {
          if (srv.branches[b] === undefined) fail(`fatal: couldn't find remote ref ${b}`, 128);
          const tref = `${name}/${b}`, old = r.tracking[tref], now = srv.branches[b];
          if (old === now) continue;
          if (old === undefined) lines2.push(` * ${'[new branch]'.padEnd(17)} ${b.padEnd(10)} -> ${tref}`);
          else if (this.isAncestor(old, now)) lines2.push(`   ${`${this.short(old)}..${this.short(now)}`.padEnd(17)} ${b.padEnd(10)} -> ${tref}`);
          else lines2.push(` + ${`${this.short(old)}...${this.short(now)}`.padEnd(17)} ${b.padEnd(10)} -> ${tref}  (forced update)`);
          r.tracking[tref] = now;
        }
        if (o['--prune'] || o['-p'] || String(this.cfg()['fetch.prune']) === 'true') {
          for (const t of Object.keys(r.tracking)) if (t.startsWith(`${name}/`) && srv.branches[t.slice(name.length + 1)] === undefined) { lines2.push(` - ${'[deleted]'.padEnd(17)} ${'(none)'.padEnd(10)} -> ${t}`); delete r.tracking[t]; }
        }
        for (const [t, v] of Object.entries(srv.tags || {})) if (!r.tags[t]) { r.tags[t] = clone(v); lines2.push(` * ${'[new tag]'.padEnd(17)} ${t.padEnd(10)} -> ${t}`); }
        if (lines2.length) out.push(`From ${r.remotes[name]}`, ...lines2);
      }
      return o['-q'] ? '' : out.join('\n');
    }
    gPull(a) {
      const { o, pos } = this.opts(a, { '--rebase': 'bool', '-r': 'bool', '--no-rebase': 'bool', '--ff-only': 'bool', '--ff': 'bool', '--no-ff': 'bool', '-q': 'bool', '--autostash': 'bool' });
      const r = this.s.repo, b = this.curBranch();
      if (b === undefined) fail('You are not currently on a branch.\nPlease specify which branch you want to merge with.', 1);
      let remote, rbranch;
      if (pos.length) { remote = pos[0]; rbranch = pos[1] || (r.upstream[b] ? r.upstream[b].split('/').slice(1).join('/') : b); }
      else {
        const up = r.upstream[b];
        if (!up) fail(`There is no tracking information for the current branch.\nPlease specify which branch you want to merge with.\nSee git-pull(1) for details.\n\n    git pull <remote> <branch>\n\nIf you wish to set tracking information for this branch you can do so with:\n\n    git branch --set-upstream-to=origin/<branch> ${b}`, 1);
        [remote, ...rbranch] = up.split('/');
        rbranch = rbranch.join('/');
      }
      const fetched = this.gFetch([remote]);
      const out = fetched ? [fetched] : [];
      const tref = `${remote}/${rbranch}`;
      const theirs = r.tracking[tref];
      if (theirs === undefined) fail(`fatal: couldn't find remote ref ${rbranch}`, 1);
      const ours = this.headId();
      if (ours && this.isAncestor(theirs, ours)) { out.push('Already up to date.'); return out.join('\n'); }
      const cfg = this.cfg();
      const rebase = !o['--no-rebase'] && (o['--rebase'] || o['-r'] || String(cfg['pull.rebase']) === 'true');
      const ff = !ours || this.isAncestor(ours, theirs);
      if (!ff && !rebase && !o['--no-ff'] && (o['--ff-only'] || String(cfg['pull.ff']) === 'only')) fail(`${out.join('\n')}${out.length ? '\n' : ''}fatal: Not possible to fast-forward, aborting.`, 128);
      if (!ff && !rebase && !o['--no-rebase'] && !o['--no-ff'] && cfg['pull.rebase'] === undefined && cfg['pull.ff'] === undefined) {
        fail(`${out.join('\n')}${out.length ? '\n' : ''}hint: You have divergent branches and need to specify how to reconcile them.\nhint: You can do so by running one of the following commands sometime before\nhint: your next pull:\nhint:\nhint:   git config pull.rebase false  # merge\nhint:   git config pull.rebase true   # rebase\nhint:   git config pull.ff only       # fast-forward only\nhint:\nhint: You can replace "git config" with "git config --global" to set a default\nhint: preference for all repositories. You can also pass --rebase, --no-rebase,\nhint: or --ff-only on the command line to override the configured default per\nhint: invocation.\nfatal: Need to specify how to reconcile divergent branches.`, 128);
      }
      const res = rebase && !ff ? this.gRebase([tref]) : this.gMerge([tref]);
      const ro = typeof res === 'string' ? { out: res } : res;
      if (ro.out) out.push(ro.out);
      return { ...ro, out: out.join('\n') };
    }
    gPush(a) {
      const { o, pos } = this.opts(a, { '-u': 'bool', '--set-upstream': 'bool', '-f': 'bool', '--force': 'bool', '--force-with-lease': 'bool', '--force-if-includes': 'bool', '--tags': 'bool', '--follow-tags': 'bool', '-d': 'bool', '--delete': 'bool', '--all': 'bool', '-q': 'bool', '--no-verify': 'bool', '-n': 'bool', '--dry-run': 'bool' });
      const r = this.s.repo, b = this.curBranch();
      // --force-with-lease=<ref> form
      const leaseArg = a.find((x) => x.startsWith('--force-with-lease='));
      const lease = o['--force-with-lease'] || !!leaseArg;
      const force = o['-f'] || o['--force'];
      if (!Object.keys(r.remotes).length) fail('fatal: No configured push destination.\nEither specify the URL from the command-line or configure a remote repository using\n\n    git remote add <name> <url>\n\nand then push using the remote name\n\n    git push <name>', 128);
      let remote = pos[0];
      let specs = pos.slice(1);
      if (!remote) {
        remote = (b && r.upstream[b] && r.upstream[b].split('/')[0]) || 'origin';
        if (!o['--tags']) {
          if (b === undefined) fail('fatal: You are not currently on a branch.\nTo push the history leading to the current (detached HEAD)\nstate now, use\n\n    git push origin HEAD:<name-of-remote-branch>', 128);
          if (!r.upstream[b] && !o['-u'] && !o['--set-upstream'] && String(this.cfg()['push.autosetupremote']) !== 'true') fail(`fatal: The current branch ${b} has no upstream branch.\nTo push the current branch and set the remote as upstream, use\n\n    git push --set-upstream ${remote} ${b}\n\nTo have this happen automatically for branches without a tracking\nupstream, see 'push.autoSetupRemote' in 'git help config'.`, 128);
          specs = [r.upstream[b] && !o['-u'] ? `${b}:${r.upstream[b].split('/').slice(1).join('/')}` : b];
          if (!r.upstream[b]) o['-u'] = true;
        }
      }
      if (!r.remotes[remote]) fail(`fatal: '${remote}' does not appear to be a git repository\nfatal: Could not read from remote repository.\n\nPlease make sure you have the correct access rights\nand the repository exists.`, 128);
      if (!specs.length && !o['--tags']) {
        if (b === undefined) fail('fatal: You are not currently on a branch.', 128);
        specs = [r.upstream[b] && r.upstream[b].startsWith(`${remote}/`) ? `${b}:${r.upstream[b].split('/').slice(1).join('/')}` : b];
      }
      if (o['--all']) specs = Object.keys(r.branches);
      const srv = this.server(remote);
      const url = r.remotes[remote];
      const lines2 = [], after = [];
      let rejected = false, anything = false, reason = '';
      for (const spec of specs) {
        let [src, dst] = spec.includes(':') ? spec.split(':') : [spec, spec];
        if (o['-d'] || o['--delete']) { dst = src; src = ''; }
        if (src === 'HEAD') src = b ?? 'HEAD';
        if (dst === 'HEAD') dst = b;
        if (src === '') {
          if (srv.branches[dst] === undefined) { lines2.push(` ! [remote rejected] ${dst} (remote ref does not exist)`); rejected = true; continue; }
          if (this.s.protect.includes(dst)) { lines2.push(` ! ${'[remote rejected]'.padEnd(17)} ${dst} (protected branch hook declined)`); rejected = true; reason = 'protected'; continue; }
          delete srv.branches[dst]; delete r.tracking[`${remote}/${dst}`];
          lines2.push(` - ${'[deleted]'.padEnd(17)} ${dst}`); anything = true; continue;
        }
        if (r.tags[src] && r.branches[src] === undefined) {
          if (srv.tags[src]) continue;
          srv.tags[src] = clone(r.tags[src]); lines2.push(` * ${'[new tag]'.padEnd(17)} ${src} -> ${src}`); anything = true; continue;
        }
        const id = this.rev(src, { quiet: true });
        if (!id) fail(`error: src refspec ${src} does not match any\nerror: failed to push some refs to '${url}'`, 1);
        const old = srv.branches[dst];
        const label = `${src === dst ? dst : `${src} -> ${dst}`}`;
        const arrow = `${src} -> ${dst}`;
        if (old === id) { if (o['-u'] || o['--set-upstream']) after.push(this.setUp(src, `${remote}/${dst}`)); continue; }
        void label;
        if (this.s.protect.includes(dst)) { lines2.push(` ! ${'[remote rejected]'.padEnd(17)} ${arrow} (protected branch hook declined)`); rejected = true; reason = 'protected'; continue; }
        const tracked = r.tracking[`${remote}/${dst}`];
        if (old !== undefined && !this.isAncestor(old, id)) {
          if (lease && !force) {
            const expect = leaseArg && leaseArg.includes(':') ? this.rev(leaseArg.split(':')[1]) : tracked;
            if (expect !== old) { lines2.push(` ! ${'[rejected]'.padEnd(17)} ${arrow} (stale info)`); rejected = true; reason = 'stale'; continue; }
          } else if (!force) {
            const fetchFirst = tracked !== old;
            lines2.push(` ! ${'[rejected]'.padEnd(17)} ${arrow} (${fetchFirst ? 'fetch first' : 'non-fast-forward'})`);
            rejected = true; reason = fetchFirst ? 'fetch' : 'nonff';
            continue;
          }
          lines2.push(` + ${`${this.short(old)}...${this.short(id)}`.padEnd(17)} ${arrow} (forced update)`);
        } else if (old === undefined) lines2.push(` * ${'[new branch]'.padEnd(17)} ${arrow}`);
        else lines2.push(`   ${`${this.short(old)}..${this.short(id)}`.padEnd(17)} ${arrow}`);
        if (o['-n'] || o['--dry-run']) { anything = true; continue; }
        srv.branches[dst] = id;
        r.tracking[`${remote}/${dst}`] = id;
        anything = true;
        if (o['-u'] || o['--set-upstream']) after.push(this.setUp(src, `${remote}/${dst}`));
      }
      if (o['--tags'] || o['--follow-tags']) {
        for (const [t, v] of Object.entries(r.tags)) if (!srv.tags[t] && (o['--tags'] || v.annotated)) { srv.tags[t] = clone(v); lines2.push(` * ${'[new tag]'.padEnd(17)} ${t} -> ${t}`); anything = true; }
      }
      if (!lines2.length) return after.concat(['Everything up-to-date']).filter(Boolean).join('\n');
      const out = [`To ${url}`, ...lines2];
      if (rejected) {
        out.push(`error: failed to push some refs to '${url}'`);
        if (reason === 'fetch') out.push('hint: Updates were rejected because the remote contains work that you do not', 'hint: have locally. This is usually caused by another repository pushing to', 'hint: the same ref. If you want to integrate the remote changes, use', "hint: 'git pull' before pushing again.", "hint: See the 'Note about fast-forwards' in 'git push --help' for details.");
        if (reason === 'nonff') out.push('hint: Updates were rejected because the tip of your current branch is behind', 'hint: its remote counterpart. If you want to integrate the remote changes,', "hint: use 'git pull' before pushing again.", "hint: See the 'Note about fast-forwards' in 'git push --help' for details.");
        if (reason === 'protected') out.push(`remote: This branch is protected: changes reach it only through a reviewed merge.`);
        return { out: out.concat(after.filter(Boolean)).join('\n'), code: 1 };
      }
      void anything;
      return out.concat(after.filter(Boolean)).join('\n');
    }
    setUp(branch, up) {
      const r = this.s.repo;
      if (r.branches[branch] === undefined) return '';
      r.upstream[branch] = up;
      return `branch '${branch}' set up to track '${up}'.`;
    }

    // ---------- bisect ----------
    gBisect(a) {
      const r = this.s.repo;
      const [sub, ...rest] = a;
      const bs = r.bisect;
      const need = () => { if (!bs) fail('You need to start by "git bisect start"', 1); return bs; };
      switch (sub) {
        case 'start': {
          if (bs) fail('Already bisecting. Use "git bisect reset" first.', 1);
          if (!this.isClean()) fail('error: Your local changes would be overwritten by checkout. Commit or stash them before you bisect.', 1);
          r.bisect = { origBranch: this.curBranch(), origId: this.headId(), bad: null, good: [], log: ['git bisect start'], found: null };
          const out = [];
          if (rest[0]) out.push(this.gBisect(['bad', rest[0]]).out || '');
          for (const g of rest.slice(1)) out.push(this.gBisect(['good', g]).out || '');
          if (!rest.length) out.push('status: waiting for both good and bad commits');
          return out.filter(Boolean).join('\n');
        }
        case 'bad': case 'new': case 'good': case 'old': {
          const b = need();
          if (b.found) fail(`The first bad commit has already been found (${this.short(b.found)}). Run "git bisect reset" to finish.`);
          const id = this.rev(rest[0] || 'HEAD');
          if (sub === 'bad' || sub === 'new') b.bad = id; else b.good.push(id);
          b.log.push(`# ${sub}: [${id}] ${this.subject(id)}`, `git bisect ${sub} ${id}`);
          if (!b.bad) return { out: `status: waiting for bad commit, ${plural(b.good.length, 'good commit')} known` };
          if (!b.good.length) return { out: 'status: waiting for good commit(s), bad commit known' };
          return { out: this.bisectNext() };
        }
        case 'reset': {
          if (!bs) return 'We are not bisecting.';
          const prev = this.headId();
          r.bisect = null;
          if (bs.origBranch !== undefined) {
            this.checkoutTree(r.branches[bs.origBranch], { force: true });
            r.head = { branch: bs.origBranch };
            this.reflog(r.branches[bs.origBranch], `checkout: moving from ${this.short(prev)} to ${bs.origBranch}`);
            return `Previous HEAD position was ${this.short(prev)} ${this.subject(prev)}\nSwitched to branch '${bs.origBranch}'`;
          }
          this.checkoutTree(bs.origId, { force: true }); r.head = { id: bs.origId };
          return `HEAD is now at ${this.short(bs.origId)} ${this.subject(bs.origId)}`;
        }
        case 'log': return need().log.join('\n');
        case 'run': fail('git bisect run: not simulated. Test each step yourself (for example with grep) and answer good or bad.');
        // falls through
        case 'skip': fail('git bisect skip: not simulated in this practice terminal.');
        // falls through
        case 'visualize': case 'view': {
          const b = need();
          return this.revList([b.bad], b.good).map((id) => `${col('yellow', this.short(id))} ${this.subject(id)}`).join('\n');
        }
        default: fail('usage: git bisect [start|bad|good|reset|log|visualize]', 1);
      }
      return '';
    }
    bisectNext() {
      const r = this.s.repo, b = r.bisect;
      const cands = this.revList([b.bad], b.good);
      if (cands.length <= 1) {
        b.found = b.bad;
        const c = this.obj(b.bad);
        const st = diffStat(this.tree(c.parents[0]), c.tree);
        b.log.push(`# first bad commit: [${b.bad}] ${this.subject(b.bad)}`);
        return [`${b.bad} is the first bad commit`, `commit ${b.bad}`, `Author: ${c.author}`, `Date:   ${gitDate(c.time)}`, '', ...c.message.split('\n').map((l) => `    ${l}`), '', ...st.lines, st.summary].join('\n');
      }
      // Choose the commit that splits the candidates most evenly.
      const mid = cands[Math.floor(cands.length / 2)];
      const left = cands.length - Math.floor(cands.length / 2) - 1;
      this.checkoutTree(mid, { force: true });
      r.head = { id: mid };
      this.reflog(mid, `checkout: moving to ${this.short(mid)}`);
      const steps = Math.max(0, Math.ceil(Math.log2(left + 1)));
      return `Bisecting: ${left} revision${left === 1 ? '' : 's'} left to test after this (roughly ${steps} step${steps === 1 ? '' : 's'})\n[${mid}] ${this.subject(mid)}`;
    }

    // ---------- prompt, completion, checks ----------
    prompt() {
      const r = this.s.repo;
      let branch = null;
      if (r && (this.s.cwd === r.root || r.root === '' || this.s.cwd.startsWith(`${r.root}/`))) {
        branch = this.curBranch() !== undefined ? this.curBranch() : `${this.short(this.headId())}...`;
        if (r.op && r.op.type === 'rebase') branch = `${r.op.branch}|REBASE ${r.op.done.length + (r.op.stopped && r.op.stopped.conflict ? 1 : 0)}/${r.op.done.length + r.op.todo.length + (r.op.stopped && r.op.stopped.conflict ? 1 : 0)}`;
        else if (r.op && r.op.type === 'merge') branch += '|MERGING';
        else if (r.op && r.op.type === 'cherry-pick') branch += '|CHERRY-PICKING';
        else if (r.op && r.op.type === 'revert') branch += '|REVERTING';
        else if (r.bisect) branch += '|BISECTING';
      }
      return { user: this.s.user.toLowerCase(), host: this.s.host, path: this.displayPath(this.s.cwd), branch };
    }
    complete(line) {
      const toks = line.split(/\s+/);
      const last = toks[toks.length - 1];
      let cands;
      if (toks.length === 1) cands = SHELL_CMDS;
      else if (toks[0] === 'git' && toks.length === 2) cands = GIT_CMDS;
      else {
        const files = [];
        const dirPart = last.includes('/') ? last.slice(0, last.lastIndexOf('/') + 1) : '';
        const dir = this.resolve(dirPart || '.');
        if (dir !== null) for (const n of this.listDir(dir)) files.push(dirPart + n + (this.isDir(dir ? `${dir}/${n}` : n) ? '/' : ''));
        const refs = this.s.repo ? [...Object.keys(this.s.repo.branches), ...Object.keys(this.s.repo.tracking), ...Object.keys(this.s.repo.tags)] : [];
        cands = toks[0] === 'git' && ['switch', 'checkout', 'merge', 'rebase', 'branch', 'log', 'diff', 'reset', 'push', 'cherry-pick', 'revert', 'tag', 'show'].includes(toks[1]) ? refs.concat(files) : files.concat(refs);
      }
      const hits = [...new Set(cands)].filter((c) => c.startsWith(last));
      if (!hits.length) return { line, options: [] };
      let common = hits[0];
      for (const h of hits) while (!h.startsWith(common)) common = common.slice(0, -1);
      const done = hits.length === 1 && !common.endsWith('/');
      return { line: toks.slice(0, -1).concat(common + (done ? ' ' : '')).join(' '), options: hits.length > 1 ? hits : [] };
    }

    // Exercise checks. `expr` uses a tiny language; several conditions can be joined with &&.
    // `since` is the list of commands typed since the task became active.
    check(expr, since = []) {
      return String(expr).split(/\s+&&\s+/).every((part) => this.checkOne(part.trim(), since));
    }
    checkOne(expr, since) {
      const neg = expr.startsWith('!');
      if (neg) expr = expr.slice(1).trim();
      const res = this._check(expr, since);
      return neg ? !res : res;
    }
    _check(expr, since) {
      const [kind, ...args] = expr.split(/\s+/);
      const arg = args.join(' ');
      const r = this.s.repo;
      const rx = (s) => { try { return new RegExp(s); } catch { return new RegExp(s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')); } };
      const cmp = (n, op, v) => ({ '>=': n >= v, '>': n > v, '<=': n <= v, '<': n < v, '==': n === v, '=': n === v, '!=': n !== v }[op]);
      if (kind === 'ran') return since.some((c) => rx(arg).test(c));
      if (kind === 'cwd') return this.s.cwd === (arg === '~' || arg === '.' ? '' : arg.replace(/^~\/?/, ''));
      if (kind === 'file' || kind === 'nofile') {
        const [p, op, ...rest] = args;
        const full = this.resolve(`~/${p}`);
        const exists = this.isFile(full);
        if (kind === 'nofile') return !exists;
        if (!exists) return false;
        if (op === 'contains') return this.s.files[full].includes(rest.join(' '));
        if (op === 'lacks') return !this.s.files[full].includes(rest.join(' '));
        if (op === 'matches') return rx(rest.join(' ')).test(this.s.files[full]);
        return true;
      }
      if (kind === 'dir') return this.isDir(this.resolve(`~/${arg}`));
      if (kind === 'repo') return !!r && (!arg || r.root === arg.replace(/^~\/?/, ''));
      if (kind === 'config') { const v = this.cfg()[String(args[0]).toLowerCase()]; return v !== undefined && (args.length < 2 || v === args.slice(1).join(' ')); }
      if (!CHECK_KINDS.has(kind)) throw new Error(`unknown check "${kind}"`);
      if (!r) return false;
      const c = this.changes();
      const rp = (p) => (r.root && p.startsWith(`${r.root}/`) ? p.slice(r.root.length + 1) : p);
      switch (kind) {
        case 'staged': return c.staged.some((x) => x.p === rp(arg));
        case 'unstaged': case 'modified': return c.unstaged.some((x) => x.p === rp(arg));
        case 'untracked': return c.untracked.includes(rp(arg));
        case 'ignored': return this.wt()[rp(arg)] !== undefined && this.isIgnored(rp(arg)) && !(rp(arg) in r.index);
        case 'tracked': return rp(arg) in r.index || this.headTree()[rp(arg)] !== undefined;
        case 'committed': {
          const [p, op, ...rest] = args;
          const t = this.headTree()[rp(p)];
          if (t === undefined) return false;
          if (op === 'contains') return t.includes(rest.join(' '));
          if (op === 'lacks') return !t.includes(rest.join(' '));
          return true;
        }
        case 'clean': return c.staged.length === 0 && c.unstaged.length === 0 && c.conflicts.length === 0 && (arg !== 'all' || c.untracked.length === 0);
        case 'commits': { const [op, v] = args; const n = this.headId() ? this.revList([this.headId()]).length : 0; return cmp(n, op, Number(v)); }
        case 'branch-commits': { const [b, op, v] = args; if (r.branches[b] === undefined) return false; const base = args[3] ? this.rev(args[3], { quiet: true }) : null; const n = this.revList([r.branches[b]], base ? [base] : []).length; return cmp(n, op, Number(v)); }
        case 'branch': return r.branches[arg] !== undefined;
        case 'nobranch': return r.branches[arg] === undefined;
        case 'on': return this.curBranch() === arg;
        case 'detached': return this.curBranch() === undefined;
        case 'message': return !!this.headId() && rx(arg).test(this.obj(this.headId()).message);
        case 'log-has': return !!this.headId() && this.revList([this.headId()]).some((id) => rx(arg).test(this.obj(id).message));
        case 'log-lacks': return !this.headId() || !this.revList([this.headId()]).some((id) => rx(arg).test(this.obj(id).message));
        case 'messages-match': return !!this.headId() && this.revList([this.headId()], args[1] ? [this.rev(args[1], { quiet: true })].filter(Boolean) : []).every((id) => rx(args[0]).test(this.obj(id).message.split('\n')[0]));
        case 'stash': { const [op, v] = args; return cmp(r.stash.length, op, Number(v)); }
        case 'tag': return !!r.tags[arg];
        case 'notag': return !r.tags[arg];
        case 'annotated': return !!r.tags[arg] && r.tags[arg].annotated;
        case 'remote': return !!r.remotes[arg];
        case 'remote-tag': { const srv = r.remotes.origin && this.s.servers[r.remotes.origin]; return !!srv && !!srv.tags[arg]; }
        case 'remote-branch': { const srv = r.remotes.origin && this.s.servers[r.remotes.origin]; return !!srv && srv.branches[arg] !== undefined; }
        case 'pushed': { const srv = r.remotes.origin && this.s.servers[r.remotes.origin]; return !!srv && r.branches[arg] !== undefined && srv.branches[arg] === r.branches[arg]; }
        case 'tracking': return r.tracking[args[0]] !== undefined && (!args[1] || r.tracking[args[0]] === this.rev(args[1], { quiet: true }));
        case 'upstream': return !!r.upstream[args[0]] && (!args[1] || r.upstream[args[0]] === args[1]);
        case 'synced': { const b = arg || this.curBranch(); const up = r.upstream[b]; return !!up && r.tracking[up] === r.branches[b]; }
        case 'ancestor': { const [x, y] = args; const ix = this.rev(x, { quiet: true }), iy = this.rev(y, { quiet: true }); return !!ix && !!iy && this.isAncestor(ix, iy); }
        case 'same-tree': { const [x, y] = args; const ix = this.rev(x, { quiet: true }), iy = this.rev(y, { quiet: true }); return !!ix && !!iy && sameTree(this.tree(ix), this.tree(iy)); }
        case 'same': { const [x, y] = args; const ix = this.rev(x, { quiet: true }); return !!ix && ix === this.rev(y, { quiet: true }); }
        case 'linear': { const id = this.rev(arg || 'HEAD', { quiet: true }); return !!id && this.revList([id]).every((x) => this.obj(x).parents.length < 2); }
        case 'merge-commit': { const id = this.rev(arg || 'HEAD', { quiet: true }); return !!id && this.obj(id).parents.length > 1; }
        case 'conflict': return arg ? !!r.conflicts[rp(arg)] : c.conflicts.length > 0;
        case 'no-op': return !r.op && !r.bisect;
        case 'rebasing': return !!r.op && r.op.type === 'rebase';
        case 'merging': return !!r.op && r.op.type === 'merge';
        case 'bisecting': return !!r.bisect;
        case 'bisect-ready': return !!r.bisect && !!r.bisect.bad && r.bisect.good.length > 0;
        case 'bisect-found': return !!r.bisect && !!r.bisect.found && (!arg || rx(arg).test(this.obj(r.bisect.found).message));
        case 'history-lacks': {
          // No commit reachable from any ref contains the text in any file.
          const tips = [...Object.values(r.branches), ...Object.values(r.tracking), ...Object.keys(r.tags).map((t) => this.peelTag(t))];
          if (this.headId()) tips.push(this.headId());
          return this.revList(tips).every((id) => Object.values(this.obj(id).tree).every((v) => !v.includes(arg)));
        }
        case 'server-lacks': {
          const srv = r.remotes.origin && this.s.servers[r.remotes.origin];
          if (!srv) return true;
          return this.revList(Object.values(srv.branches)).every((id) => Object.values(this.obj(id).tree).every((v) => !v.includes(arg)));
        }
        case 'reflog-has': return r.reflog.some((e) => rx(arg).test(e.msg));
        case 'teammate-done': return this.s.teammates.length === 0;
        default: throw new Error(`unknown check "${kind}"`);
      }
    }
  }

  // ---------- exercises ----------
  // Run one setup line quietly: a shell command, or a directive (@origin, @teammate, @fetch). Throws on failure.
  function setupLine(sim, line) {
    const t = String(line).trim();
    if (!t) return;
    if (t.startsWith('@origin')) {
      const url = t.split(/\s+/)[1] || 'git@server:team/project.git';
      const r = sim.s.repo;
      if (!r) throw new Error('@origin needs a repository (run git init first)');
      if (!sim.s.servers[url]) sim.s.servers[url] = { branches: {}, tags: {} };
      r.remotes.origin = url;
      for (const [b, id] of Object.entries(r.branches)) { sim.s.servers[url].branches[b] = id; r.tracking[`origin/${b}`] = id; r.upstream[b] = `origin/${b}`; }
      return;
    }
    if (t.startsWith('@teammate')) { sim.teammatePush(parseTeammate(t.replace(/^@teammate\s*/, ''))); return; }
    if (t.startsWith('@fetch')) { sim.run('git fetch -q', { quiet: true }); return; }
    const res = sim.run(t, { quiet: true });
    if (res.code && !/^(git commit|git merge|git rebase|git cherry-pick|git revert|git stash pop)/.test(t)) throw new Error(`Setup failed at "${t}": ${strip(res.out)}`);
    if (res.editor) throw new Error(`Setup "${t}" opened an editor; give it a -m message.`);
  }
  // Build a Sim from an exercise config: { user, home, setup: [...commands], teammates: [...], protect: [...] }.
  // Setup lines are shell commands, plus a few directives that start with @:
  //   @origin [url]                         add a shared server, push every branch to it, track them
  //   @teammate <branch> | <file> | <content> | <message>   push a commit to the server as the teammate
  //   @user Name                            set your name
  function fromExercise(cfg = {}) {
    const sim = new Sim({ user: cfg.user, home: cfg.home, teammateName: cfg.teammateName, protect: cfg.protect, teammates: (cfg.teammates || []).map(parseTeammate) });
    for (const line of cfg.setup || []) setupLine(sim, line);
    sim.s.history = [];
    sim.cmdLog = [];
    return sim;
  }
  // "branch | path | content | message" (content may contain |; \n is a newline), or "squash <branch> | message".
  function parseTeammate(x) {
    if (typeof x !== 'string') return x;
    const parts = x.split('|');
    const sq = parts[0].trim().match(/^squash\s+(\S+)(?:\s+into\s+(\S+))?$/);
    if (sq) return { squash: sq[1], into: sq[2], msg: parts.slice(1).join('|').trim() };
    if (parts.length < 4) throw new Error(`teammate line needs "branch | file | content | message": ${x}`);
    const branch = parts[0].trim(), path = parts[1].trim(), msg = parts[parts.length - 1].trim();
    const content = parts.slice(2, -1).join('|').trim();
    return { branch, path, content: content === '(delete)' ? null : `${content.replace(/\\n/g, '\n')}\n`, msg };
  }

  // One learner's run through an exercise: the simulator, which tasks are done, and a log of every input.
  // The browser drives it; the server replays the log through a fresh Exercise to confirm the tasks really
  // were completed before it unlocks the next lesson (the simulator is deterministic, so a replay matches).
  // Log entries: {c: command} | {a: answer to a prompt} | {k: 1} prompt cancelled | {e: text} editor saved
  // with text | {n: 1} editor closed without saving.
  const LOG_LIMIT = 5000;
  const LINE_LIMIT = 4000;
  class Exercise {
    constructor(cfg) {
      this.cfg = cfg;
      this.tasks = cfg.tasks || [];
      this.sim = fromExercise(cfg);
      this.done = 0; this.since = []; this.log = []; this.pending = null;
      this.advance();
    }
    static load(cfg, saved) {
      const ex = Object.create(Exercise.prototype);
      Object.assign(ex, { cfg, tasks: cfg.tasks || [], sim: Sim.load(saved.sim), done: saved.done || 0, since: saved.since || [], log: saved.log || [], pending: null });
      return ex;
    }
    toJSON() { return { sim: this.sim.toJSON(), done: this.done, since: this.since, log: this.log }; }
    get complete() { return this.tasks.length > 0 && this.done >= this.tasks.length; }
    // Mark finished tasks; several can finish on one input. Returns the numbers (1-based) that just finished.
    advance() {
      const first = this.done;
      while (this.done < this.tasks.length) {
        let ok = false;
        try { ok = this.sim.check(this.tasks[this.done].check, this.since); } catch { ok = false; }
        if (!ok) break;
        this.done++; this.since = [];
      }
      return Array.from({ length: this.done - first }, (_, i) => first + i + 1);
    }
    after(res) {
      res = res || { out: '' };
      this.pending = res.editor ? { editor: res.editor } : res.prompt ? { prompt: res.prompt } : null;
      return { res, finished: this.advance() };
    }
    command(line) {
      line = String(line).slice(0, LINE_LIMIT);
      this.log.push({ c: line });
      this.pending = null;
      if (line.trim()) this.since.push(line);
      let res;
      try { res = this.sim.run(line); } catch (e) { res = { out: col('red', `The simulator hit an error: ${e.message}`), code: 1 }; }
      return this.after(res);
    }
    answer(text) {
      const pr = this.pending && this.pending.prompt;
      if (!pr) throw new Error('No question is waiting for an answer');
      this.log.push({ a: String(text) });
      let res;
      try { res = pr.answer(String(text)); } catch (e) { res = { out: col('red', e.message) }; }
      return this.after(res);
    }
    cancelPrompt() { if (this.pending && this.pending.prompt) { this.log.push({ k: 1 }); this.pending = null; } }
    editorSave(text) {
      const ed = this.pending && this.pending.editor;
      if (!ed) throw new Error('No editor is open');
      this.log.push({ e: String(text) });
      let res;
      try { res = ed.save(String(text)); } catch (e) { res = { out: col('red', e.message), code: 1 }; }
      return this.after(res);
    }
    editorClose() {
      if (!(this.pending && this.pending.editor)) throw new Error('No editor is open');
      this.log.push({ n: 1 });
      return this.after({ out: '' });
    }
  }
  // Feed one logged input to an exercise. Throws on an entry it does not understand.
  function applyEntry(ex, ev) {
    if (!ev || typeof ev !== 'object') throw new Error('bad entry');
    if (typeof ev.c === 'string') ex.command(ev.c);
    else if (typeof ev.a === 'string') ex.answer(ev.a);
    else if (ev.k) ex.cancelPrompt();
    else if (typeof ev.e === 'string') ex.editorSave(ev.e);
    else if (ev.n) ex.editorClose();
    else throw new Error('bad entry');
  }
  // Rebuild an exercise by replaying its whole log (used to restore a saved test lab, and to score it).
  function replayExercise(cfg, log) {
    if (!Array.isArray(log) || log.length > LOG_LIMIT) throw new Error('bad log');
    const ex = new Exercise(cfg);
    for (const ev of log) applyEntry(ex, ev);
    return ex;
  }
  // Replay a log from scratch, stopping once every task is done. Returns { ok, done, total, error }.
  function verifyExercise(cfg, log) {
    const total = (cfg.tasks || []).length;
    let ex = null;
    try {
      if (!Array.isArray(log) || log.length > LOG_LIMIT) return { ok: false, done: 0, total, error: 'bad log' };
      ex = new Exercise(cfg);
      for (const ev of log) {
        applyEntry(ex, ev);
        if (ex.complete) return { ok: true, done: ex.done, total };
      }
      return { ok: ex.complete, done: ex.done, total };
    } catch (e) {
      return { ok: false, done: ex ? ex.done : 0, total, error: e.message };
    }
  }

  return { Sim, Exercise, verifyExercise, replayExercise, CHECK_KINDS, fromExercise, setupLine, strip, merge3, lcsOps, tokenize, sha };
});
