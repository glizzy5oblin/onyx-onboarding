'use strict';
// Git diagrams drawn as SVG: commit graphs (from a GitSim repository) and simple flow / step diagrams.
// Works in Node (lesson diagrams are rendered on the server into <img> tags) and in the browser
// (the live commit graph under each practice terminal). Output uses SVG attributes only, never style=,
// so it is safe under the site's Content-Security-Policy.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.GitViz = factory();
}(typeof self !== 'undefined' ? self : this, () => {
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const clip = (s, n) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
  const FONT = 'ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial, sans-serif';
  const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
  // Lane colours, chosen to stay distinct on light and dark backgrounds.
  const LANES = ['#2f6fdf', '#1f9d63', '#c2571a', '#8a4fd8', '#c23a6b', '#0f8f9c', '#8a6d1a'];
  const ARROW = { green: '#1a7f4b', red: '#b42318', blue: '#2f5bd3', purple: '#7a3fc4', gray: '#5d6878', orange: '#b85412' };
  const THEMES = {
    light: { bg: '#ffffff', panel: '#f5f7fa', ink: '#1d2433', muted: '#5d6878', line: '#d5dbe3', lost: '#9aa4b2', headBg: '#1d2433', headInk: '#ffffff', tagBg: '#fff4d6', tagInk: '#7a5300', remoteBg: '#fde8e8', remoteInk: '#9b1c1c' },
    dark: { bg: '#0f141a', panel: '#151b23', ink: '#d7dde5', muted: '#8792a2', line: '#273040', lost: '#59636f', headBg: '#d7dde5', headInk: '#0f141a', tagBg: '#3a2f12', tagInk: '#f5d77f', remoteBg: '#3a1d1f', remoteInk: '#ff9b9b' },
  };

  // ---------- commit graph model ----------
  // Lanes: the main branch first, then other local branches, then remote-tracking branches, then lost commits.
  function graphModel(sim, opts = {}) {
    const r = sim.s.repo;
    if (!r) return null;
    const objs = r.objects;
    const head = r.head;
    const headId = head.branch !== undefined ? r.branches[head.branch] : head.id;
    const anc = (id, set) => { const st = id ? [id] : []; while (st.length) { const c = st.pop(); if (!c || set.has(c) || !objs[c]) continue; set.add(c); st.push(...objs[c].parents); } return set; };
    const reach = new Set();
    const refIds = [...Object.values(r.branches), ...Object.values(r.tracking || {}), ...Object.values(r.tags || {}).map((t) => (typeof t === 'object' ? t.target || t.id : t)), headId];
    for (const id of refIds) anc(id, reach);
    const lost = new Set();
    if (opts.lost) for (const e of r.reflog || []) if (e.id && !reach.has(e.id)) { const s = anc(e.id, new Set()); for (const x of s) if (!reach.has(x)) lost.add(x); }
    const ids = [...reach, ...lost].filter((id) => objs[id]);
    ids.sort((a, b) => objs[a].time - objs[b].time || (a < b ? -1 : 1));
    // Order lanes
    const branches = Object.keys(r.branches);
    const mainName = ['main', 'master', 'trunk'].find((b) => branches.includes(b)) || branches[0];
    const laneNames = [];
    const laneOf = new Map();
    const walk = (tip, name) => {
      let c = tip, any = false;
      while (c && objs[c] && !laneOf.has(c) && (reach.has(c) || lost.has(c))) {
        if (!laneNames.includes(name)) laneNames.push(name);
        laneOf.set(c, name); any = true;
        c = objs[c].parents[0];
      }
      return any;
    };
    if (mainName) walk(r.branches[mainName], mainName);
    for (const b of branches.filter((x) => x !== mainName).sort((a, b2) => (a === head.branch ? -1 : b2 === head.branch ? 1 : a.localeCompare(b2)))) walk(r.branches[b], b);
    if (head.branch === undefined && headId) walk(headId, 'HEAD');
    for (const t of Object.keys(r.tracking || {}).sort()) walk(r.tracking[t], t);
    for (const [t, v] of Object.entries(r.tags || {})) walk(typeof v === 'object' ? v.target || v.id : v, `tag ${t}`);
    for (const id of [...lost].sort((a, b) => objs[b].time - objs[a].time)) walk(id, 'lost');
    for (const id of ids) if (!laneOf.has(id)) { laneOf.set(id, mainName || 'main'); if (!laneNames.includes(mainName || 'main')) laneNames.push(mainName || 'main'); }
    // Lost commits always go last
    const li = laneNames.indexOf('lost');
    if (li >= 0) { laneNames.splice(li, 1); laneNames.push('lost'); }
    // Labels on commits
    const refs = new Map();
    const add = (id, ref) => { if (!id) return; if (!refs.has(id)) refs.set(id, []); refs.get(id).push(ref); };
    if (head.branch === undefined && headId) add(headId, { kind: 'head', name: 'HEAD' });
    for (const b of [...branches].sort((a, b2) => (a === head.branch ? -1 : b2 === head.branch ? 1 : a.localeCompare(b2)))) add(r.branches[b], { kind: b === head.branch ? 'headbranch' : 'branch', name: b });
    for (const t of Object.keys(r.tracking || {}).sort()) add(r.tracking[t], { kind: 'remote', name: t });
    for (const [t, v] of Object.entries(r.tags || {})) add(typeof v === 'object' ? v.target || v.id : v, { kind: 'tag', name: t });
    const hl = new Set(opts.highlight || []);
    const commits = ids.map((id, x) => ({
      id, x, short: id.slice(0, 7), subject: objs[id].message.split('\n')[0], parents: objs[id].parents.filter((p) => objs[p] && (reach.has(p) || lost.has(p))),
      lane: laneNames.indexOf(laneOf.get(id)), refs: refs.get(id) || [], lost: lost.has(id), head: id === headId, highlight: hl.has(id),
    }));
    return { commits, lanes: laneNames, empty: !commits.length, branch: head.branch };
  }

  // A plain-text description of a graph, for alt text and screen readers.
  function describeGraph(m) {
    if (!m || m.empty) return 'Commit graph: no commits yet.';
    const byLane = m.lanes.map((name, i) => ({ name, cs: m.commits.filter((c) => c.lane === i) }));
    const parts = byLane.filter((l) => l.cs.length).map((l) => `${l.name === 'lost' ? 'Lost commits (only in the reflog)' : `Lane ${l.name}`}: ${l.cs.map((c) => `"${c.subject}"${c.refs.length ? ` [${c.refs.map((r) => (r.kind === 'headbranch' ? `HEAD -> ${r.name}` : r.name)).join(', ')}]` : ''}`).join(', then ')}`);
    return `Commit graph, oldest first. ${parts.join('. ')}.`;
  }

  // ---------- commit graph SVG ----------
  function renderGraph(m, opts = {}) {
    const T = THEMES[opts.theme || 'light'];
    const colW = opts.colWidth || 100, laneH = opts.laneHeight || 64, r0 = 9;
    if (!m || m.empty) {
      const w = 320, h = 70;
      return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" font-family="${FONT}"><rect width="${w}" height="${h}" rx="8" fill="${T.panel}"/><text x="${w / 2}" y="${h / 2 + 5}" font-size="14" fill="${T.muted}" text-anchor="middle">No commits yet</text></svg>`;
    }
    const maxRefs = Math.max(0, ...m.commits.map((c) => c.refs.length));
    const badgeH = 18;
    const top = 16 + Math.max(1, maxRefs) * (badgeH + 3);
    const left = 26;
    const width = left + Math.max(m.commits.length, opts.minCols || 0) * colW + 10;
    const hasLost = m.lanes.includes('lost');
    const height = top + m.lanes.length * laneH + 6 + (hasLost ? 16 : 0);
    const X = (c) => left + c.x * colW + colW / 2 - 20;
    const Y = (c) => top + c.lane * laneH + 14;
    const color = (lane) => (m.lanes[lane] === 'lost' ? T.lost : LANES[lane % LANES.length]);
    const byId = new Map(m.commits.map((c) => [c.id, c]));
    let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="${FONT}">`;
    if (opts.background !== false) s += `<rect width="${width}" height="${height}" rx="8" fill="${T.bg}"/>`;
    // Lane guides and names
    m.lanes.forEach((name, i) => {
      const y = top + i * laneH + 14;
      s += `<line x1="8" y1="${y}" x2="${width - 8}" y2="${y}" stroke="${T.line}" stroke-width="1" stroke-dasharray="2 5"/>`;
      if (name === 'lost') s += `<text x="10" y="${y + 56}" font-size="10.5" fill="${T.lost}" font-style="italic">not on any branch: only the reflog remembers these</text>`;
    });
    // Edges
    for (const c of m.commits) {
      for (const [k, pid] of c.parents.entries()) {
        const p = byId.get(pid);
        if (!p) continue;
        const x1 = X(p), y1 = Y(p), x2 = X(c), y2 = Y(c);
        const stroke = color(k === 0 ? c.lane : p.lane);
        const dash = c.lost ? ' stroke-dasharray="4 4"' : '';
        if (y1 === y2) s += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="2.5"${dash}/>`;
        else {
          const mx = x1 + Math.min(colW * 0.75, (x2 - x1) * 0.6);
          s += `<path d="M${x1} ${y1} C ${mx} ${y1}, ${x2 - colW * 0.55} ${y2}, ${x2} ${y2}" fill="none" stroke="${stroke}" stroke-width="2.5"${dash}/>`;
        }
      }
    }
    // Commits
    for (const c of m.commits) {
      const x = X(c), y = Y(c), col = color(c.lane);
      if (c.highlight) s += `<circle cx="${x}" cy="${y}" r="${r0 + 5}" fill="none" stroke="#e6a700" stroke-width="3"/>`;
      if (c.lost) s += `<circle cx="${x}" cy="${y}" r="${r0}" fill="${T.bg}" stroke="${T.lost}" stroke-width="2.5" stroke-dasharray="3 3"/>`;
      else if (c.parents.length > 1) s += `<circle cx="${x}" cy="${y}" r="${r0}" fill="${T.bg}" stroke="${col}" stroke-width="3"/><circle cx="${x}" cy="${y}" r="${r0 - 4.5}" fill="${col}"/>`;
      else s += `<circle cx="${x}" cy="${y}" r="${r0}" fill="${col}" stroke="${T.bg}" stroke-width="2"/>`;
      if (c.head && !c.lost) s += `<circle cx="${x}" cy="${y}" r="${r0 + 3.5}" fill="none" stroke="${T.ink}" stroke-width="1.5"/>`;
      const ink = c.lost ? T.lost : T.ink;
      s += `<text x="${x}" y="${y + 25}" font-size="11.5" fill="${ink}" text-anchor="middle">${esc(clip(c.subject, Math.floor(colW / 7.4)))}</text>`;
      s += `<text x="${x}" y="${y + 38}" font-size="10" fill="${T.muted}" text-anchor="middle" font-family="${MONO}">${esc(c.short)}</text>`;
      // Ref badges, stacked above the commit
      c.refs.forEach((ref, i) => {
        const label = ref.kind === 'headbranch' ? `HEAD → ${ref.name}` : ref.kind === 'tag' ? `tag: ${ref.name}` : ref.name;
        const w = Math.max(30, label.length * 6.6 + 12);
        const by = y - r0 - 8 - (i + 1) * (badgeH + 3) + 3;
        let bg = col, ink2 = '#ffffff', stroke = 'none';
        if (ref.kind === 'head' || ref.kind === 'headbranch') { bg = T.headBg; ink2 = T.headInk; }
        if (ref.kind === 'remote') { bg = T.remoteBg; ink2 = T.remoteInk; stroke = T.remoteInk; }
        if (ref.kind === 'tag') { bg = T.tagBg; ink2 = T.tagInk; stroke = T.tagInk; }
        s += `<rect x="${x - w / 2}" y="${by}" width="${w}" height="${badgeH}" rx="9" fill="${bg}"${stroke !== 'none' ? ` stroke="${stroke}" stroke-width="1"` : ''}/>`;
        s += `<text x="${x}" y="${by + 13}" font-size="11" font-weight="600" fill="${ink2}" text-anchor="middle">${esc(label)}</text>`;
      });
    }
    return `${s}</svg>`;
  }

  // ---------- flow diagram: boxes in a row with labelled arrows ----------
  // spec: { boxes: [{ title, sub }], arrows: [{ from, to, label }] }  (from/to are 0-based box indexes)
  function renderFlow(spec, opts = {}) {
    const T = THEMES[opts.theme || 'light'];
    const n = spec.boxes.length;
    const bw = n > 4 ? 150 : 180, bh = 74, gap = n > 4 ? 80 : 100;
    const fwd = spec.arrows.filter((a) => a.to > a.from), back = spec.arrows.filter((a) => a.to < a.from);
    const longF = fwd.filter((a) => a.to - a.from > 1), longB = back.filter((a) => a.from - a.to > 1);
    const top = 34 + (longF.length ? 26 + longF.length * 32 : 0), width = 20 + n * bw + (n - 1) * gap + 20;
    const height = top + bh + 52 + (longB.length ? 34 + longB.length * 32 : 0);
    const bx = (i) => 20 + i * (bw + gap);
    let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="${FONT}">`;
    s += `<defs>${Object.entries(ARROW).map(([k, c]) => `<marker id="arrow-${k}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="${c}"/></marker>`).join('')}</defs>`;
    s += `<rect width="${width}" height="${height}" rx="10" fill="${T.panel}"/>`;
    spec.boxes.forEach((b, i) => {
      const x = bx(i), accent = LANES[i % LANES.length];
      s += `<rect x="${x}" y="${top}" width="${bw}" height="${bh}" rx="10" fill="${T.bg}" stroke="${accent}" stroke-width="2"/>`;
      s += `<rect x="${x}" y="${top}" width="${bw}" height="6" rx="3" fill="${accent}"/>`;
      s += `<text x="${x + bw / 2}" y="${top + 32}" font-size="15" font-weight="700" fill="${T.ink}" text-anchor="middle">${esc(b.title)}</text>`;
      if (b.sub) s += `<text x="${x + bw / 2}" y="${top + 52}" font-size="11.5" fill="${T.muted}" text-anchor="middle">${esc(clip(b.sub, Math.floor(bw / 7.2)))}</text>`;
    });
    const pairCount = {};
    const label = (x, y, text, color, anchor = 'middle') => `<text x="${x}" y="${y}" font-size="12" font-weight="600" fill="${color}" text-anchor="${anchor}" font-family="${MONO}">${esc(text)}</text>`;
    // adjacent arrows: forward ones in the upper half, backward ones in the lower half
    for (const a of spec.arrows) {
      const span = Math.abs(a.to - a.from);
      const forward = a.to > a.from;
      const ck = ARROW[a.color] ? a.color : forward ? 'green' : 'red', color = ARROW[ck];
      const k = `${Math.min(a.from, a.to)}-${forward}`;
      const nth = (pairCount[k] = (pairCount[k] || 0) + 1) - 1;
      if (span === 1) {
        const y = forward ? top + 22 + nth * 16 : top + bh - 18 - nth * 16;
        const x1 = forward ? bx(a.from) + bw + 4 : bx(a.from) - 4, x2 = forward ? bx(a.to) - 4 : bx(a.to) + bw + 4;
        s += `<line x1="${x1}" y1="${y}" x2="${x2}" y2="${y}" stroke="${color}" stroke-width="2" marker-end="url(#arrow-${ck})"/>`;
        const mid = (x1 + x2) / 2;
        s += forward ? label(mid, top - 8 - nth * 15, a.label || '', color) : label(mid, top + bh + 18 + nth * 15, a.label || '', color);
      } else {
        const list = forward ? longF : longB, idx = list.indexOf(a);
        const x1 = bx(a.from) + bw / 2 + (forward ? 18 : -18), x2 = bx(a.to) + bw / 2 + (forward ? -18 : 18);
        // Long arrows arc over (forwards) or under (backwards) the short arrows' labels.
        const yb = forward ? top : top + bh, ya = forward ? top - 50 - idx * 42 : top + bh + 80 + idx * 42;
        const apex = yb + 0.75 * (ya - yb);
        s += `<path d="M${x1} ${yb} C ${x1} ${ya}, ${x2} ${ya}, ${x2} ${yb + (forward ? -3 : 3)}" fill="none" stroke="${color}" stroke-width="2" marker-end="url(#arrow-${ck})"/>`;
        s += label((x1 + x2) / 2, forward ? apex - 6 : apex + 15, a.label || '', color);
      }
    }
    return `${s}</svg>`;
  }

  // ---------- steps diagram: numbered cards, wrapping into rows ----------
  function renderSteps(spec, opts = {}) {
    const T = THEMES[opts.theme || 'light'];
    const per = Math.min(spec.steps.length, opts.perRow || 4);
    const cw = 190, ch = 96, gx = 46, gy = 40;
    const rows = Math.ceil(spec.steps.length / per);
    const width = 20 + per * cw + (per - 1) * gx + 20, height = 20 + rows * ch + (rows - 1) * gy + 20;
    let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" font-family="${FONT}">`;
    s += `<defs><marker id="arrow-s" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="${T.muted}"/></marker></defs>`;
    s += `<rect width="${width}" height="${height}" rx="10" fill="${T.panel}"/>`;
    const pos = (i) => ({ x: 20 + (i % per) * (cw + gx), y: 20 + Math.floor(i / per) * (ch + gy) });
    spec.steps.forEach((st, i) => {
      const { x, y } = pos(i), accent = LANES[i % LANES.length];
      s += `<rect x="${x}" y="${y}" width="${cw}" height="${ch}" rx="10" fill="${T.bg}" stroke="${T.line}" stroke-width="1.5"/>`;
      s += `<circle cx="${x + 22}" cy="${y + 24}" r="13" fill="${accent}"/><text x="${x + 22}" y="${y + 29}" font-size="13" font-weight="700" fill="#fff" text-anchor="middle">${i + 1}</text>`;
      s += `<text x="${x + 42}" y="${y + 29}" font-size="14" font-weight="700" fill="${T.ink}">${esc(clip(st.title, 18))}</text>`;
      const words = String(st.sub || '').split(/\s+/);
      const linesOut = [];
      let cur = '';
      for (const w of words) { if ((`${cur} ${w}`).trim().length > 24) { linesOut.push(cur); cur = w; } else cur = `${cur} ${w}`.trim(); }
      if (cur) linesOut.push(cur);
      linesOut.slice(0, 3).forEach((ln, k) => {
        const isCode = /^`.*`$/.test(ln);
        s += `<text x="${x + 14}" y="${y + 54 + k * 15}" font-size="11.5" fill="${T.muted}"${isCode ? ` font-family="${MONO}"` : ''}>${esc(ln.replace(/`/g, ''))}</text>`;
      });
      if (i < spec.steps.length - 1) {
        const n2 = pos(i + 1);
        if (n2.y === y) s += `<line x1="${x + cw + 4}" y1="${y + ch / 2}" x2="${n2.x - 4}" y2="${y + ch / 2}" stroke="${T.muted}" stroke-width="2" marker-end="url(#arrow-s)"/>`;
        else s += `<path d="M${x + cw / 2} ${y + ch + 3} L ${x + cw / 2} ${y + ch + gy / 2} L ${n2.x + cw / 2} ${y + ch + gy / 2} L ${n2.x + cw / 2} ${n2.y - 4}" fill="none" stroke="${T.muted}" stroke-width="2" marker-end="url(#arrow-s)"/>`;
      }
    });
    return `${s}</svg>`;
  }

  return { graphModel, describeGraph, renderGraph, renderFlow, renderSteps, THEMES };
}));
