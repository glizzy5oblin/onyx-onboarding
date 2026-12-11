'use strict';
// Lesson diagrams: ":::diagram <kind> <caption>" blocks, rendered on the server into SVG images.
//
//   :::diagram gitgraph Merge keeps both lines of work
//   commit: initial commit                  make a commit (a new file each time, so merges never conflict)
//   git switch -c feature                   any shell or git command the practice terminal understands
//   commit: add parser
//   panel: Before                           a picture of the graph so far (several panels sit side by side)
//   git switch main
//   git merge --no-ff feature -m "Merge feature"
//   panel: After git merge
//   from: Before                            go back to an earlier panel's state, to show an alternative
//   git rebase main
//   show: lost                              the next picture also draws commits only the reflog remembers
//   highlight: main..feature                the next picture rings these commits (a revision or a range)
//   panel: After git rebase
//   :::
// Without any "panel:" line, the diagram is one picture of the end state.
//
//   :::diagram flow The three places a change lives
//   box: Working tree | files you edit
//   box: Staging area | the next commit
//   arrow: 1 -> 2 | git add                 arrows run between boxes by number; forwards ones are green and
//   arrow: 2 -> 1 | git restore | blue      backwards ones red, unless a colour is given (green red blue purple gray orange)
//   :::
//
//   :::diagram steps The review loop
//   step: Branch | `git switch -c nicho/x`
//   step: Commit | small, focused commits
//   :::
const crypto = require('node:crypto');
const { Sim, setupLine, strip } = require('../public/gitsim');
const V = require('../public/gitviz');

const DIAGRAM_RE = /^:::diagram[ \t]+(gitgraph|flow|steps)[ \t]*([^\n]*)\n([\s\S]*?)^:::[ \t]*$/gm;
const cache = new Map();

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dataUri = (svg) => `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
const size = (svg) => { const m = svg.match(/width="(\d+(?:\.\d+)?)" height="(\d+(?:\.\d+)?)"/); return m ? { w: Math.round(+m[1]), h: Math.round(+m[2]) } : { w: 600, h: 200 }; };
const img = (svg, alt) => { const { w, h } = size(svg); return `<img class="diagram-img" src="${dataUri(svg)}" alt="${esc(alt)}" width="${w}" height="${h}" loading="lazy">`; };
const shq = (s) => `'${String(s).replace(/'/g, "'\\''")}'`;

function lines(body) { return String(body).split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('//')); }
function kv(line) { const m = line.match(/^([a-z_]+):[ \t]?(.*)$/); return m ? [m[1], m[2].trim()] : [null, line]; }

function gitgraph(body) {
  // Commands run top to bottom on one simulated repository. Each "panel:" line takes a picture of the graph
  // as it stands; "from: N" goes back to the state of an earlier panel, to show an alternative.
  let sim = new Sim({ user: 'learner' });
  const snaps = [];
  let pending = { lost: false, highlight: [] };
  const run = (line) => {
    const [k, v] = kv(line);
    if (k === 'commit') {
      const n = (sim.s.vizN || 0) + 1;
      sim.s.vizN = n;
      if (!sim.s.repo) setupLine(sim, 'git init -q');
      setupLine(sim, `echo ${shq(`${v} ${n}`)} > ${shq(`file-${n}.txt`)}`);
      setupLine(sim, 'git add -A');
      setupLine(sim, `git commit -q -m ${shq(v || `commit ${n}`)}`);
      return;
    }
    setupLine(sim, line);
  };
  const picture = (title) => {
    const highlight = [];
    for (const h of pending.highlight) {
      const m = h.match(/^(\S+)\.\.(\S+)$/);
      if (m) highlight.push(...sim.revList([sim.rev(m[2])], [sim.rev(m[1])]));
      else for (const r of h.split(/[\s,]+/)) { const id = sim.rev(r, { quiet: true }); if (id) highlight.push(id); }
    }
    snaps.push({ title, state: sim.toJSON(), model: V.graphModel(sim, { lost: pending.lost, highlight }) });
    pending = { lost: false, highlight: [] };
  };
  let trailing = false;
  for (const line of lines(body)) {
    const [k, v] = kv(line);
    if (k === 'panel') { picture(v); trailing = false; continue; }
    if (k === 'from') {
      const i = /^\d+$/.test(v) ? Number(v) - 1 : snaps.findIndex((x) => x.title === v);
      if (i < 0 || !snaps[i]) throw new Error(`from: no earlier panel "${v}"`);
      sim = Sim.load(JSON.parse(JSON.stringify(snaps[i].state)));
      continue;
    }
    if (k === 'show') { pending.lost = /\blost\b/.test(v); continue; }
    if (k === 'highlight') { pending.highlight.push(v); continue; }
    run(line);
    trailing = true;
  }
  // With no panels, the end state is the one picture. Commands after the last panel would be lost: refuse them.
  if (!snaps.length) picture('');
  else if (trailing) throw new Error('commands after the last "panel:" line are not shown; end with a panel line');
  // Panels share a column count so they draw at the same scale side by side.
  const minCols = Math.max(...snaps.map((b) => (b.model ? b.model.commits.length : 0)));
  return snaps.map((b) => ({ title: b.title, svg: V.renderGraph(b.model, { minCols }), alt: V.describeGraph(b.model) }));
}

function flow(body) {
  const spec = { boxes: [], arrows: [] };
  for (const line of lines(body)) {
    const [k, v] = kv(line);
    if (k === 'box') { const [title, sub = ''] = v.split(/\s+\|\s+/); spec.boxes.push({ title, sub }); }
    if (k === 'arrow') {
      const m = v.match(/^(\d+)\s*->\s*(\d+)\s*(?:\|\s*(.*))?$/);
      if (!m) throw new Error(`arrow: write it as "1 -> 2 | label": ${v}`);
      const [label = '', color = ''] = (m[3] || '').split(/\s+\|\s+/);
      spec.arrows.push({ from: Number(m[1]) - 1, to: Number(m[2]) - 1, label: label.trim(), color: color.trim() });
    }
  }
  if (!spec.boxes.length) throw new Error('a flow diagram needs at least one "box:" line');
  for (const a of spec.arrows) if (!spec.boxes[a.from] || !spec.boxes[a.to] || a.from === a.to) throw new Error(`arrow ${a.from + 1} -> ${a.to + 1} does not join two different boxes`);
  const alt = `Diagram: ${spec.boxes.map((b) => `${b.title}${b.sub ? ` (${b.sub})` : ''}`).join(', ')}. ${spec.arrows.map((a) => `${a.label || 'arrow'}: from ${spec.boxes[a.from].title} to ${spec.boxes[a.to].title}`).join('. ')}.`;
  return [{ title: '', svg: V.renderFlow(spec), alt }];
}

function steps(body) {
  const spec = { steps: [] };
  let perRow = 4;
  for (const line of lines(body)) {
    const [k, v] = kv(line);
    if (k === 'step') { const [title, sub = ''] = v.split(/\s+\|\s+/); spec.steps.push({ title, sub }); }
    if (k === 'per_row') perRow = Math.max(1, Math.min(6, Number(v) || 4));
  }
  if (!spec.steps.length) throw new Error('a steps diagram needs at least one "step:" line');
  const alt = `Steps: ${spec.steps.map((s, i) => `${i + 1}. ${s.title}${s.sub ? `: ${s.sub.replace(/`/g, '')}` : ''}`).join('; ')}.`;
  return [{ title: '', svg: V.renderSteps(spec, { perRow }), alt }];
}

function renderDiagram(kind, caption, body) {
  const key = crypto.createHash('sha256').update(`${kind}\n${caption}\n${body}`).digest('hex');
  if (cache.has(key)) return cache.get(key);
  let html;
  try {
    const panels = kind === 'gitgraph' ? gitgraph(body) : kind === 'flow' ? flow(body) : steps(body);
    const inner = panels.length > 1 || panels[0].title
      ? `<div class="diagram-panels">${panels.map((p) => `<div class="diagram-panel">${p.title ? `<div class="diagram-panel-title">${esc(p.title)}</div>` : ''}${img(p.svg, `${p.title ? `${p.title}. ` : ''}${p.alt}`)}</div>`).join('')}</div>`
      : img(panels[0].svg, caption ? `${caption}. ${panels[0].alt}` : panels[0].alt);
    html = `<figure class="diagram diagram-${kind}">${inner}${caption ? `<figcaption>${esc(caption)}</figcaption>` : ''}</figure>`;
  } catch (e) {
    html = `<div class="diagram-error"><strong>This diagram could not be drawn.</strong> ${esc(strip(e.message))}</div>`;
  }
  if (cache.size > 500) cache.delete(cache.keys().next().value);
  cache.set(key, html);
  return html;
}

function diagrams(md) {
  return String(md || '').replace(DIAGRAM_RE, (_, kind, caption, body) => `\n${renderDiagram(kind, caption.trim(), body)}\n`);
}

module.exports = { diagrams, renderDiagram, DIAGRAM_RE };
