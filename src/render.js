'use strict';
const { marked } = require('marked');
const sanitizeHtml = require('sanitize-html');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { setting } = require('./db');
const { diagrams } = require('./diagrams');

// Static assets get a content hash in their URL, so browsers never keep an old copy after an upgrade.
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const NODE_MODULES = path.join(__dirname, '..', 'node_modules');
// Third-party browser files served from node_modules at /static/vendor/<name>.
const VENDOR = {
  'xterm.js': '@xterm/xterm/lib/xterm.js',
  'xterm.css': '@xterm/xterm/css/xterm.css',
  'addon-fit.js': '@xterm/addon-fit/lib/addon-fit.js',
  'addon-serialize.js': '@xterm/addon-serialize/lib/addon-serialize.js',
};
const vendorPath = (name) => (Object.hasOwn(VENDOR, name) ? path.join(NODE_MODULES, VENDOR[name]) : null);
const assetVersions = new Map();
function asset(rel) {
  if (!assetVersions.has(rel)) {
    const file = rel.startsWith('vendor/') ? vendorPath(rel.slice(7)) : path.join(PUBLIC_DIR, rel);
    let v = '0';
    try { v = crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').slice(0, 10); } catch { /* missing file: unversioned */ }
    assetVersions.set(rel, v);
  }
  return `/static/${rel}?v=${assetVersions.get(rel)}`;
}
const TERMINAL_ASSETS = () => `<link rel="stylesheet" href="${asset('vendor/xterm.css')}">
<script src="${asset('vendor/xterm.js')}" defer></script><script src="${asset('vendor/addon-fit.js')}" defer></script><script src="${asset('vendor/addon-serialize.js')}" defer></script>
<script src="${asset('gitsim.js')}" defer></script><script src="${asset('gitviz.js')}" defer></script><script src="${asset('terminal.js')}" defer></script>`;

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const attr = esc;

// ---------- Markdown with media shortcodes ----------
// Shortcodes, each on its own line:
//   ::video[/media/12/demo.mp4](Caption)      self-hosted video with player
//   ::audio[/media/13/clip.mp3](Caption)
//   ::youtube[VIDEO_ID](Caption)              privacy-enhanced embed
//   ::vimeo[VIDEO_ID](Caption)
//   ::placeholder[Video: Lab 1 walkthrough](What it should show)
// Images use normal Markdown: ![alt text](/media/7/diagram.png "optional caption")
//
// Practice terminals (a simulated shell with git, run in the browser), as a block:
//   :::terminal Practice: your first commit
//   setup: git init                         shell or git commands run before the learner starts (repeatable)
//   task: Stage `notes.txt` | staged notes.txt | Try git add notes.txt     text | check | optional hint
//   :::
// See README section 4 for every option and check.
const TERM_RE = /^:::terminal[ \t]*([^\n]*)\n([\s\S]*?)^:::[ \t]*$/gm;
const TERM_KEYS = new Set(['setup', 'task', 'teammate', 'protect', 'user', 'home', 'intro', 'teammate_name']);

// Split "text | check | hint" on " | ", except inside `code`, where a shell pipe may appear.
function splitTask(val) {
  const parts = [];
  let cur = '', code = false;
  for (let i = 0; i < val.length; i++) {
    if (val[i] === '`') code = !code;
    if (!code && /\s/.test(val[i]) && val[i + 1] === '|' && /\s/.test(val[i + 2] || '')) {
      parts.push(cur); cur = ''; i += 2;
      while (/\s/.test(val[i + 1] || '')) i++;
      continue;
    }
    cur += val[i];
  }
  parts.push(cur);
  return parts;
}

function parseTerminalBlock(title, body) {
  const cfg = { title: title.trim() || 'Practice terminal', setup: [], tasks: [], teammates: [], protect: [] };
  for (const raw of String(body).split('\n')) {
    const m = raw.trim().match(/^([a-z_]+):[ \t]?(.*)$/);
    if (!m || !TERM_KEYS.has(m[1])) continue;
    const [, key, val] = m;
    if (key === 'setup') cfg.setup.push(val);
    else if (key === 'teammate') cfg.teammates.push(val);
    else if (key === 'protect') cfg.protect.push(...val.split(/[\s,]+/).filter(Boolean));
    else if (key === 'task') {
      const [text, check = '', hint = ''] = splitTask(val);
      cfg.tasks.push({ text: text.trim(), check: check.trim(), hint: hint.trim() });
    } else if (key === 'teammate_name') cfg.teammateName = val.trim();
    else cfg[key] = val.trim();
  }
  return cfg;
}
function parseTerminalBlocks(text) {
  return [...String(text || '').matchAll(TERM_RE)].map((m) => parseTerminalBlock(m[1], m[2]));
}
// The page widget for one terminal. extra: more data-* attributes (already escaped values are not expected).
// hints: false leaves the hints out (tests).
function terminalWidget(cfg, { extra = {}, hints = true } = {}) {
  const c = { ...cfg, introHtml: cfg.intro ? mdInline(cfg.intro) : '' };
  c.tasks = (cfg.tasks || []).map((t) => ({ text: t.text, check: t.check, html: mdInline(t.text), ...(hints && t.hint ? { hint: t.hint, hintHtml: mdInline(t.hint) } : {}) }));
  const more = Object.entries(extra).map(([k, v]) => ` data-${k}="${attr(v)}"`).join('');
  return `<div class="git-term" data-term="${attr(JSON.stringify(c))}"${more}><p class="git-term-fallback">Practice terminal: ${esc(c.title)}. It needs JavaScript to run.</p></div>`;
}
function terminals(text) {
  return String(text || '').replace(TERM_RE, (_, title, body) => `\n${terminalWidget(parseTerminalBlock(title, body))}\n`);
}

function shortcodes(md) {
  return diagrams(terminals(md)).replace(/^::(video|audio|youtube|vimeo|placeholder)\[([^\]\n]*)\](?:\(([^)\n]*)\))?[ \t]*$/gm, (_, kind, a, cap) => {
    const caption = cap ? `<figcaption>${esc(cap)}</figcaption>` : '';
    if (kind === 'video') return `\n<figure class="media"><video controls preload="metadata" src="${attr(a)}"></video>${caption}</figure>\n`;
    if (kind === 'audio') return `\n<figure class="media"><audio controls preload="metadata" src="${attr(a)}"></audio>${caption}</figure>\n`;
    if (kind === 'youtube') return `\n<figure class="media embed"><iframe src="https://www.youtube-nocookie.com/embed/${attr(a.replace(/[^\w-]/g, ''))}" title="${attr(cap || 'Video')}" allowfullscreen loading="lazy"></iframe>${caption}</figure>\n`;
    if (kind === 'vimeo') return `\n<figure class="media embed"><iframe src="https://player.vimeo.com/video/${attr(a.replace(/\D/g, ''))}" title="${attr(cap || 'Video')}" allowfullscreen loading="lazy"></iframe>${caption}</figure>\n`;
    return `\n<div class="media-placeholder"><strong>${esc(a)}</strong>${cap ? `<span>${esc(cap)}</span>` : ''}<em>Media coming soon. A mentor can upload it in Admin, Media.</em></div>\n`;
  });
}

const SANITIZE = {
  allowedTags: sanitizeHtml.defaults.allowedTags.concat(['img', 'figure', 'figcaption', 'video', 'audio', 'source', 'iframe', 'details', 'summary', 'kbd', 'del', 'input']),
  allowedAttributes: {
    a: ['href', 'title', 'target', 'rel'],
    img: ['src', 'alt', 'title', 'width', 'height', 'loading'],
    video: ['src', 'controls', 'preload', 'poster', 'width', 'height'],
    audio: ['src', 'controls', 'preload'],
    source: ['src', 'type'],
    iframe: ['src', 'title', 'allowfullscreen', 'loading'],
    code: ['class'],
    input: ['type', 'checked', 'disabled'],
    th: ['align'], td: ['align'],
    div: ['data-term'],
    '*': ['class', 'id'],
  },
  allowedSchemes: ['http', 'https', 'mailto'],
  allowedSchemesByTag: { img: ['http', 'https', 'data'] },
  allowedIframeHostnames: ['www.youtube-nocookie.com', 'player.vimeo.com'],
  allowProtocolRelative: false,
};

function md(text) {
  const html = marked.parse(shortcodes(text), { gfm: true, breaks: false });
  return sanitizeHtml(html, SANITIZE);
}
function mdInline(text) {
  return sanitizeHtml(marked.parseInline(String(text || '')), SANITIZE);
}

// ---------- Layout ----------
function nav(user, active) {
  if (!user) return '';
  const link = (href, label, key) => `<a href="${href}" class="${active === key ? 'active' : ''}">${label}</a>`;
  const staff = user.role === 'admin' || user.role === 'mentor';
  let items = link('/', 'My learning', 'home');
  if (staff) {
    items += link('/admin', 'Overview', 'overview') + link('/admin/grading', 'Grading', 'grading') +
      link('/admin/courses', 'Courses', 'courses') + link('/admin/assign', 'Assign', 'assign') +
      link('/admin/learners', 'Learners', 'learners') + link('/admin/media', 'Media', 'media');
    if (user.role === 'admin') items += link('/admin/users', 'Users', 'users') + link('/admin/settings', 'Settings', 'settings');
  }
  return `<nav class="top">${items}</nav>`;
}

function page(res, { title, body, active = '', flash = '' }) {
  const user = res.locals.user;
  const site = setting('site_name', 'TrainHub');
  const req = res.req;
  const msg = flash || (req && req.query && req.query.ok ? `<div class="flash ok">${esc(req.query.ok)}</div>` : '') +
    (req && req.query && req.query.err ? `<div class="flash err">${esc(req.query.err)}</div>` : '');
  res.type('html').send(`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · ${esc(site)}</title>
<link rel="stylesheet" href="${asset('app.css')}"><script src="${asset('app.js')}" defer></script>
${/git-term|data-preview/.test(body) ? TERMINAL_ASSETS() : ''}
<meta name="csrf" content="${attr(res.locals.csrf || '')}">
</head><body>
<header class="bar"><a class="brand" href="/">${esc(site)}</a>${nav(user, active)}
${user ? `<div class="me"><a href="/account">${esc(user.name)}</a> <span class="role">${esc(user.role)}</span>
<form method="post" action="/logout" class="inline"><input type="hidden" name="_csrf" value="${attr(res.locals.csrf)}"><button class="link">Sign out</button></form></div>` : ''}
</header>
<main>${msg}${body}</main>
<footer>${esc(site)} · self-hosted</footer>
</body></html>`);
}

const csrfField = (res) => `<input type="hidden" name="_csrf" value="${attr(res.locals.csrf)}">`;
const fmtDate = (s) => (s ? esc(String(s).replace('T', ' ').slice(0, 16)) : '');
const pct = (n) => (n === null || n === undefined ? '–' : `${Math.round(n)}%`);
function bar(n) {
  const v = Math.max(0, Math.min(100, Math.round(n || 0)));
  return `<progress max="100" value="${v}" title="${v}%"></progress><span class="pct">${v}%</span>`;
}
function badge(text, kind = '') { return `<span class="badge ${attr(kind)}">${esc(text)}</span>`; }

module.exports = { vendorPath, asset, esc, attr, md, mdInline, page, csrfField, fmtDate, pct, bar, badge, shortcodes, parseTerminalBlocks, terminalWidget };
