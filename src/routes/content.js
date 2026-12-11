'use strict';
const express = require('express');
const multer = require('multer');
const { q, tx, audit } = require('../db');
const A = require('../auth');
const L = require('../logic');
const { esc, attr, md, page, csrfField, badge, parseTerminalBlocks } = require('../render');
const { Exercise } = require('../../public/gitsim');
const { TYPE_LABELS, questionInput } = require('../questions');
const { exportCourse, importCourse } = require('../importer');

const r = express.Router();
const J = L.J;
const back = (res, url, msg, isErr) => res.redirect(`${url}${url.includes('?') ? '&' : '?'}${isErr ? 'err' : 'ok'}=${encodeURIComponent(msg)}`);
const num = (v, d = 0) => (Number.isFinite(Number(v)) && String(v).trim() !== '' ? Number(v) : d);
r.use(A.requireLogin, A.requireStaff);

const MD_HELP = `<details class="help"><summary>Formatting help</summary><div class="prose">
<p>Markdown: <code># Heading</code>, <code>**bold**</code>, <code>\`code\`</code>, lists with <code>-</code> or <code>1.</code>, tables, and fenced code blocks with three backticks.</p>
<p>Image: <code>![alt text](/media/ID/name.png)</code>. Video: <code>::video[/media/ID/name.mp4](Caption)</code>. YouTube: <code>::youtube[VIDEO_ID](Caption)</code>. Copy snippets from <a href="/admin/media" target="_blank">Media</a>.</p>
<p>Practice terminal (simulated git in the page; Preview runs it):</p>
<pre>:::terminal Practice: first commit
setup: git init -q
task: Create and stage \`notes.txt\` | staged notes.txt | Try: echo "hi" &gt; notes.txt
task: Commit it | commits &gt;= 1
:::</pre>
<p>Each <code>task:</code> is <em>text | check | optional hint</em>. Leave out the tasks for a free sandbox. Learners must turn every task green to unlock the next lesson.</p>
<p>Diagram (drawn from the git simulator; each <code>panel:</code> is a picture of the graph so far):</p>
<pre>:::diagram gitgraph A branch is a label on a commit
commit: initial commit
git switch -c feature
commit: add test
panel: Before
git switch main
commit: teammate fix
panel: After
:::</pre>
<p>Also <code>:::diagram flow</code> (<code>box: Title | subtitle</code>, <code>arrow: 1 -&gt; 2 | label</code>) and <code>:::diagram steps</code> (<code>step: Title | detail</code>). Every option and check is listed in the README, section 4.</p></div></details>`;

// Swap an item with its neighbour in a positioned list.
function move(table, scopeCol, id, dir) {
  const item = q.get(`SELECT * FROM ${table} WHERE id = ?`, id);
  if (!item) return;
  const list = q.all(`SELECT id FROM ${table} WHERE ${scopeCol} = ? ORDER BY position, id`, item[scopeCol]).map((x) => x.id);
  const i = list.indexOf(item.id), j = dir === 'up' ? i - 1 : i + 1;
  if (j < 0 || j >= list.length) return;
  [list[i], list[j]] = [list[j], list[i]];
  tx(() => list.forEach((lid, k) => q.run(`UPDATE ${table} SET position = ? WHERE id = ?`, k + 1, lid)));
}
const nextPos = (table, col, v) => q.get(`SELECT COALESCE(MAX(position),0)+1 p FROM ${table} WHERE ${col} = ?`, v).p;
const moveBtns = (res, url) => `<form method="post" action="${url}" class="inline">${csrfField(res)}<button name="dir" value="up" class="link" title="Move up">↑</button><button name="dir" value="down" class="link" title="Move down">↓</button></form>`;

// ---------- Courses ----------
r.get('/courses', (req, res) => {
  const courses = q.all('SELECT * FROM courses ORDER BY title');
  page(res, { title: 'Courses', active: 'courses', body: `<h1>Courses</h1>
    <div class="two-col">
    <form method="post" action="/admin/courses" class="card">${csrfField(res)}<h3>New course</h3>
      <label>Title <input name="title" required maxlength="150"></label>
      <label>One-line summary <input name="summary" maxlength="300"></label><button>Create</button></form>
    <form method="post" action="/admin/courses/import?_csrf=${attr(res.locals.csrf)}" enctype="multipart/form-data" class="card"><h3>Import a course package</h3>
      <p class="muted">A .json file exported from this or another install. It is added as a new, unpublished course.</p>
      <input type="file" name="file" accept=".json,application/json" required><button>Import</button></form></div>
    <table><thead><tr><th>Course</th><th>Lessons</th><th>Tests</th><th>Learners</th><th>Status</th></tr></thead><tbody>
    ${courses.map((c) => `<tr><td><a href="/admin/courses/${c.id}">${esc(c.title)}</a><div class="muted">${esc(c.summary)}</div></td>
      <td>${q.get('SELECT COUNT(*) n FROM lessons WHERE course_id = ?', c.id).n}</td><td>${q.get('SELECT COUNT(*) n FROM tests WHERE course_id = ?', c.id).n}</td>
      <td>${q.get("SELECT COUNT(*) n FROM assignments WHERE item_type = 'course' AND item_id = ?", c.id).n}</td>
      <td>${c.published ? badge('published', 'good') : badge('draft', 'warn')}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">No courses yet.</td></tr>'}
    </tbody></table>` });
});
r.post('/courses', (req, res) => {
  if (!req.body.title) return back(res, '/admin/courses', 'Title is required.', true);
  const id = q.run('INSERT INTO courses (title, summary) VALUES (?, ?)', String(req.body.title).slice(0, 150), String(req.body.summary || '').slice(0, 300)).lastInsertRowid;
  audit(req.user.id, 'course_created', req.body.title);
  res.redirect(`/admin/courses/${id}`);
});
const jsonUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024 } });
r.post('/courses/import', jsonUpload.single('file'), (req, res) => {
  try {
    const pkg = JSON.parse(req.file.buffer.toString('utf8'));
    pkg.course.published = false;
    const id = importCourse(pkg);
    audit(req.user.id, 'course_imported', pkg.course.title);
    back(res, `/admin/courses/${id}`, 'Imported as a draft. Review it, then publish.');
  } catch (e) { back(res, '/admin/courses', `Import failed: ${e.message}`, true); }
});

r.get('/courses/:id', (req, res) => {
  const c = q.get('SELECT * FROM courses WHERE id = ?', req.params.id);
  if (!c) return res.status(404).send('Not found');
  const lessons = q.all('SELECT * FROM lessons WHERE course_id = ? ORDER BY position, id', c.id);
  const tests = q.all('SELECT * FROM tests WHERE course_id = ? ORDER BY position, id', c.id);
  const wTotal = tests.reduce((s, t) => s + t.weight, 0) + c.labs_weight;
  page(res, { title: `Edit ${c.title}`, active: 'courses', body: `
    <p><a href="/admin/courses">← Courses</a> · <a href="/courses/${c.id}">View as learner</a> · <a href="/admin/courses/${c.id}/export">Export package (.json)</a></p>
    <h1>${esc(c.title)} ${c.published ? badge('published', 'good') : badge('draft', 'warn')}</h1>
    <form method="post" action="/admin/courses/${c.id}" class="card">${csrfField(res)}
      <label>Title <input name="title" value="${attr(c.title)}" required class="wide"></label>
      <label>One-line summary <input name="summary" value="${attr(c.summary)}" class="wide"></label>
      <label>Course page text (Markdown) <textarea name="description_md" rows="8" class="wide code">${esc(c.description_md)}</textarea></label>${MD_HELP}
      <div class="row"><label class="opt"><input type="checkbox" name="published" value="1" ${c.published ? 'checked' : ''}> Published (assigned learners can open it)</label>
      <label>Labs weight in course grade (%) <input type="number" name="labs_weight" min="0" max="100" step="1" value="${c.labs_weight}"></label></div>
      <button>Save course</button></form>
    <p class="muted">Course grade weights: tests ${tests.filter((t) => t.weight).map((t) => `${esc(t.title)} ${t.weight}%`).join(', ') || 'none'}${c.labs_weight ? `, labs ${c.labs_weight}%` : ''}. Total ${wTotal}%${wTotal && wTotal !== 100 ? ' (scaled to 100)' : ''}.</p>
    <div class="two-col">
      <section><h2>Lessons</h2><ol class="edit-list">${lessons.map((l) => `<li>${moveBtns(res, `/admin/lessons/${l.id}/move`)} <a href="/admin/lessons/${l.id}">${esc(l.title)}</a> ${l.requires_signoff ? badge('lab') : ''}</li>`).join('')}</ol>
        <form method="post" action="/admin/courses/${c.id}/lessons" class="inline-form">${csrfField(res)}<input name="title" placeholder="New lesson title" required><button>Add lesson</button></form></section>
      <section><h2>Tests</h2><ol class="edit-list">${tests.map((t) => `<li>${moveBtns(res, `/admin/tests/${t.id}/move`)} <a href="/admin/tests/${t.id}">${esc(t.title)}</a> ${badge(t.kind)} ${t.availability === 'with_course' ? badge('opens with course') : ''} ${t.published ? '' : badge('hidden', 'warn')}</li>`).join('')}</ol>
        <form method="post" action="/admin/courses/${c.id}/tests" class="inline-form">${csrfField(res)}<input name="title" placeholder="New test title" required><button>Add test</button></form></section>
    </div>
    <form method="post" action="/admin/courses/${c.id}/delete" class="danger-zone">${csrfField(res)}<button class="link danger" data-confirm="Delete this course with all its lessons, tests and every learner's attempts? This cannot be undone. Export it first if unsure.">Delete course</button></form>` });
});
r.post('/courses/:id', (req, res) => {
  const b = req.body;
  q.run("UPDATE courses SET title = ?, summary = ?, description_md = ?, published = ?, labs_weight = ?, updated_at = datetime('now') WHERE id = ?",
    String(b.title).slice(0, 150), String(b.summary || '').slice(0, 300), String(b.description_md || ''), b.published ? 1 : 0, Math.max(0, num(b.labs_weight)), req.params.id);
  back(res, `/admin/courses/${req.params.id}`, 'Course saved.');
});
r.post('/courses/:id/delete', (req, res) => {
  const c = q.get('SELECT * FROM courses WHERE id = ?', req.params.id);
  if (c) {
    tx(() => {
      q.run("DELETE FROM assignments WHERE item_type = 'course' AND item_id = ?", c.id);
      q.run("DELETE FROM assignments WHERE item_type = 'test' AND item_id IN (SELECT id FROM tests WHERE course_id = ?)", c.id);
      q.run('DELETE FROM courses WHERE id = ?', c.id);
    });
    audit(req.user.id, 'course_deleted', c.title);
  }
  back(res, '/admin/courses', 'Course deleted.');
});
r.get('/courses/:id/export', (req, res) => {
  const pkg = exportCourse(req.params.id);
  if (!pkg) return res.status(404).send('Not found');
  const name = pkg.course.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'course';
  res.attachment(`${name}.json`).type('application/json').send(JSON.stringify(pkg, null, 2));
});

// ---------- Lessons ----------
r.post('/courses/:id/lessons', (req, res) => {
  const id = q.run('INSERT INTO lessons (course_id, position, title, body_md) VALUES (?, ?, ?, ?)', req.params.id, nextPos('lessons', 'course_id', req.params.id),
    String(req.body.title).slice(0, 200), `# ${req.body.title}\n\nWrite the lesson here.`).lastInsertRowid;
  res.redirect(`/admin/lessons/${id}`);
});
r.get('/lessons/:id', (req, res) => {
  const l = q.get('SELECT * FROM lessons WHERE id = ?', req.params.id);
  if (!l) return res.status(404).send('Not found');
  page(res, { title: `Edit ${l.title}`, active: 'courses', body: `
    <p><a href="/admin/courses/${l.course_id}">← Course</a> · <a href="/lessons/${l.id}">View as learner</a></p>
    <form method="post" action="/admin/lessons/${l.id}" class="card">${csrfField(res)}
      <label>Title <input name="title" value="${attr(l.title)}" required class="wide"></label>
      <div class="editor"><label>Lesson text (Markdown) <textarea name="body_md" rows="26" class="wide code" data-preview="lesson-preview">${esc(l.body_md)}</textarea></label>
        <div><div class="muted">Preview (updates when you click Preview)</div><div id="lesson-preview" class="prose preview">${md(l.body_md)}</div></div></div>
      ${MD_HELP}
      <label>Mentor notes, answers, setup steps (never shown to learners) <textarea name="mentor_notes_md" rows="8" class="wide code">${esc(l.mentor_notes_md)}</textarea></label>
      <div class="row"><label>Estimated minutes <input type="number" name="est_minutes" min="0" value="${l.est_minutes}"></label>
      <label class="opt"><input type="checkbox" name="requires_signoff" value="1" ${l.requires_signoff ? 'checked' : ''}> Has a lab that a mentor must sign off</label></div>
      <button>Save lesson</button> <button type="button" class="secondary" data-preview-btn="lesson-preview">Preview</button></form>
    <form method="post" action="/admin/lessons/${l.id}/delete" class="danger-zone">${csrfField(res)}<button class="link danger" data-confirm="Delete this lesson and learners' completion marks for it?">Delete lesson</button></form>` });
});
r.post('/lessons/:id', (req, res) => {
  const b = req.body;
  q.run('UPDATE lessons SET title = ?, body_md = ?, mentor_notes_md = ?, est_minutes = ?, requires_signoff = ? WHERE id = ?',
    String(b.title).slice(0, 200), String(b.body_md || ''), String(b.mentor_notes_md || ''), Math.max(0, num(b.est_minutes)), b.requires_signoff ? 1 : 0, req.params.id);
  back(res, `/admin/lessons/${req.params.id}`, 'Lesson saved.');
});
r.post('/lessons/:id/move', (req, res) => {
  const l = q.get('SELECT course_id FROM lessons WHERE id = ?', req.params.id);
  move('lessons', 'course_id', req.params.id, req.body.dir);
  res.redirect(`/admin/courses/${l ? l.course_id : ''}`);
});
r.post('/lessons/:id/delete', (req, res) => {
  const l = q.get('SELECT * FROM lessons WHERE id = ?', req.params.id);
  if (l) q.run('DELETE FROM lessons WHERE id = ?', l.id);
  back(res, `/admin/courses/${l ? l.course_id : ''}`, 'Lesson deleted.');
});
r.post('/preview', (req, res) => res.type('html').send(md(String(req.body.md || ''))));

// ---------- Tests ----------
r.post('/courses/:id/tests', (req, res) => {
  const id = q.run('INSERT INTO tests (course_id, position, title) VALUES (?, ?, ?)', req.params.id, nextPos('tests', 'course_id', req.params.id), String(req.body.title).slice(0, 200)).lastInsertRowid;
  res.redirect(`/admin/tests/${id}`);
});
r.get('/tests/:id', (req, res) => {
  const t = q.get('SELECT * FROM tests WHERE id = ?', req.params.id);
  if (!t) return res.status(404).send('Not found');
  const qs = q.all('SELECT * FROM questions WHERE test_id = ? ORDER BY position, id', t.id);
  const total = qs.reduce((s, x) => s + x.points, 0);
  const sel = (name, val, opts) => `<select name="${name}">${opts.map(([v, l]) => `<option value="${v}" ${String(val) === String(v) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
  page(res, { title: `Edit ${t.title}`, active: 'courses', body: `
    <p><a href="/admin/courses/${t.course_id}">← Course</a> · <a href="/tests/${t.id}">Learner view</a> · <a href="/admin/tests/${t.id}/preview">Preview questions</a></p>
    <h1>${esc(t.title)}</h1>
    <form method="post" action="/admin/tests/${t.id}" class="card">${csrfField(res)}
      <label>Title <input name="title" value="${attr(t.title)}" required class="wide"></label>
      <div class="row">
        <label>Type ${sel('kind', t.kind, [['quiz', 'Quiz'], ['exam', 'Exam'], ['practical', 'Practical (mentor graded)'], ['survey', 'Survey']])}</label>
        <label>Pass mark % <input type="number" name="pass_pct" min="0" max="100" value="${t.pass_pct}"></label>
        <label>Time limit (minutes, 0 = none) <input type="number" name="time_limit_min" min="0" value="${t.time_limit_min}"></label>
        <label>Max attempts (0 = unlimited) <input type="number" name="max_attempts" min="0" value="${t.max_attempts}"></label>
        <label>Weight in course grade % <input type="number" name="weight" min="0" max="100" step="0.5" value="${t.weight}"></label>
      </div>
      <div class="row">
        <label>After grading, learners see ${sel('feedback', t.feedback, [['answers', 'score, then correct answers once passed or out of attempts'], ['score', 'score and which questions were right'], ['none', 'only that it was submitted']])}</label>
        <label>Who can take it ${sel('availability', t.availability, [['assigned_only', 'only learners assigned this test (default)'], ['with_course', 'anyone assigned the course (opens with the lessons)']])}</label>
      </div>
      <div class="row"><label class="opt"><input type="checkbox" name="shuffle" value="1" ${t.shuffle ? 'checked' : ''}> Shuffle questions and choices</label>
      <label class="opt"><input type="checkbox" name="published" value="1" ${t.published ? 'checked' : ''}> Visible to learners</label></div>
      <label>Instructions (Markdown, shown before starting) <textarea name="description_md" rows="5" class="wide code">${esc(t.description_md)}</textarea></label>
      <label>Mentor notes (setup, how to run it, never shown to learners) <textarea name="mentor_notes_md" rows="5" class="wide code">${esc(t.mentor_notes_md)}</textarea></label>
      <button>Save test</button></form>
    <h2>Questions <span class="muted">${qs.length} · ${total} points</span></h2>
    <ol class="edit-list">${qs.map((x) => `<li>${moveBtns(res, `/admin/questions/${x.id}/move`)} <a href="/admin/questions/${x.id}">${esc(x.prompt_md.replace(/[#*`>\n]+/g, ' ').trim().slice(0, 110) || '(empty)')}</a> ${badge(TYPE_LABELS[x.type])} <span class="muted">${x.points} pts</span></li>`).join('')}</ol>
    <form method="post" action="/admin/tests/${t.id}/questions" class="inline-form">${csrfField(res)}
      <select name="type">${Object.entries(TYPE_LABELS).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select><button>Add question</button></form>
    <form method="post" action="/admin/tests/${t.id}/delete" class="danger-zone">${csrfField(res)}<button class="link danger" data-confirm="Delete this test and every attempt at it?">Delete test</button></form>` });
});
r.post('/tests/:id', (req, res) => {
  const b = req.body;
  q.run(`UPDATE tests SET title = ?, kind = ?, pass_pct = ?, time_limit_min = ?, max_attempts = ?, weight = ?, feedback = ?, availability = ?, shuffle = ?, published = ?, description_md = ?, mentor_notes_md = ? WHERE id = ?`,
    String(b.title).slice(0, 200), ['quiz', 'exam', 'practical', 'survey'].includes(b.kind) ? b.kind : 'quiz', Math.min(100, Math.max(0, num(b.pass_pct, 70))),
    Math.max(0, num(b.time_limit_min)), Math.max(0, num(b.max_attempts)), Math.max(0, num(b.weight)),
    ['answers', 'score', 'none'].includes(b.feedback) ? b.feedback : 'score', b.availability === 'assigned_only' ? 'assigned_only' : 'with_course',
    b.shuffle ? 1 : 0, b.published ? 1 : 0, String(b.description_md || ''), String(b.mentor_notes_md || ''), req.params.id);
  back(res, `/admin/tests/${req.params.id}`, 'Test saved.');
});
r.post('/tests/:id/move', (req, res) => {
  const t = q.get('SELECT course_id FROM tests WHERE id = ?', req.params.id);
  move('tests', 'course_id', req.params.id, req.body.dir);
  res.redirect(`/admin/courses/${t ? t.course_id : ''}`);
});
r.post('/tests/:id/delete', (req, res) => {
  const t = q.get('SELECT * FROM tests WHERE id = ?', req.params.id);
  if (t) tx(() => { q.run("DELETE FROM assignments WHERE item_type = 'test' AND item_id = ?", t.id); q.run('DELETE FROM tests WHERE id = ?', t.id); });
  back(res, `/admin/courses/${t ? t.course_id : ''}`, 'Test deleted.');
});
r.get('/tests/:id/preview', (req, res) => {
  const t = q.get('SELECT * FROM tests WHERE id = ?', req.params.id);
  if (!t) return res.status(404).send('Not found');
  const qs = q.all('SELECT * FROM questions WHERE test_id = ? ORDER BY position, id', t.id);
  page(res, { title: `Preview ${t.title}`, active: 'courses', body: `<p><a href="/admin/tests/${t.id}">← Edit test</a></p><h1>Preview: ${esc(t.title)}</h1>
    <p class="muted">This is what learners see. Nothing here is saved.</p>
    ${qs.map((x, i) => `<fieldset class="question"><legend>Question ${i + 1} (${x.points} pts)</legend><div class="prose">${md(x.prompt_md)}</div>${questionInput(x, null, null)}</fieldset>`).join('')}` });
});

// ---------- Questions ----------
// The answer box is plain text: one line per option, with * in front of correct ones.
function answerBoxValue(x) {
  const opts = J(x.options_json, []), ans = J(x.answer_json, null);
  switch (x.type) {
    case 'single': return opts.map((o, i) => (i === ans ? '* ' : '') + o).join('\n');
    case 'multi': return opts.map((o, i) => ((ans || []).includes(i) ? '* ' : '') + o).join('\n');
    case 'order': return opts.join('\n');
    case 'short': return ((ans && ans.accepted) || []).join('\n');
    case 'terminal': return (ans && ans.block) || '';
    default: return '';
  }
}
function parseAnswer(type, b) {
  const lines = String(b.answer_box || '').split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
  const strip = (s) => s.replace(/^\*\s*/, '');
  switch (type) {
    case 'single': {
      const idx = lines.findIndex((s) => s.startsWith('*'));
      if (lines.length < 2 || idx < 0 || lines.filter((s) => s.startsWith('*')).length > 1) throw new Error('Give at least two options and mark exactly one with *.');
      return { options: lines.map(strip), answer: idx };
    }
    case 'multi': {
      const ans = lines.map((s, i) => (s.startsWith('*') ? i : -1)).filter((i) => i >= 0);
      if (lines.length < 2 || !ans.length) throw new Error('Give at least two options and mark the correct ones with *.');
      return { options: lines.map(strip), answer: ans };
    }
    case 'order':
      if (lines.length < 2) throw new Error('List at least two items, in the correct order.');
      return { options: lines, answer: null };
    case 'short':
      if (!lines.length) throw new Error('List at least one accepted answer.');
      if (b.regex) lines.forEach((p) => { try { new RegExp(p); } catch { throw new Error(`Bad pattern: ${p}`); } });
      return { options: [], answer: { accepted: lines, case_sensitive: !!b.case_sensitive, regex: !!b.regex } };
    case 'terminal': return { options: [], answer: { block: checkLabBlock(b.answer_box) } };
    case 'truefalse': return { options: [], answer: b.tf === 'true' };
    case 'numeric':
      if (!Number.isFinite(Number(b.num_value))) throw new Error('Give the correct number.');
      return { options: [], answer: { value: Number(b.num_value), tolerance: Math.abs(num(b.num_tol)) } };
    default: return { options: [], answer: null };
  }
}

// A terminal question's lab: exactly one :::terminal block with tasks, whose setup runs and whose checks are known.
const DEFAULT_LAB = ':::terminal Lab: first commit\nsetup: mkdir -p project && cd project && git init -q\nintro: You are in a new, empty repository.\ntask: Create `notes.txt` with a line of text and stage it. | staged notes.txt\ntask: Commit it with a message that starts with `docs:`. | message ^docs:\n:::';
function checkLabBlock(text) {
  const block = String(text || '').replace(/\r\n/g, '\n').trim();
  const blocks = parseTerminalBlocks(block);
  if (blocks.length !== 1 || !/^:::terminal/.test(block) || !/\n:::\s*$/.test(block)) throw new Error('Write exactly one :::terminal block, starting with :::terminal and ending with ::: on its own line.');
  const cfg = blocks[0];
  if (!cfg.tasks.length) throw new Error('The lab needs at least one task: line; tasks are what gets graded.');
  let ex;
  try { ex = new Exercise(cfg); } catch (e) { throw new Error(`The lab's setup failed: ${e.message}`); }
  cfg.tasks.forEach((t, i) => {
    if (!t.check) throw new Error(`Task ${i + 1} has no check (write: text | check).`);
    // Only a misspelt check is an error here: real checks may fail, or throw, before the learner has made a repository.
    try { ex.sim.check(t.check, []); } catch (e) { if (/^unknown check/.test(e.message)) throw new Error(`Task ${i + 1}'s check "${t.check}" is not valid: ${e.message}`); }
  });
  return block;
}

r.post('/tests/:id/questions', (req, res) => {
  const type = Object.keys(TYPE_LABELS).includes(req.body.type) ? req.body.type : 'single';
  const defaults = { single: [['Option A', 'Option B'], 0], multi: [['Option A', 'Option B'], [0]], order: [['First', 'Second', 'Third'], null], short: [[], { accepted: ['answer'] }], truefalse: [[], true], numeric: [[], { value: 0, tolerance: 0 }], long: [[], null], terminal: [[], { block: DEFAULT_LAB }] }[type];
  const id = q.run('INSERT INTO questions (test_id, position, type, prompt_md, points, options_json, answer_json) VALUES (?, ?, ?, ?, ?, ?, ?)',
    req.params.id, nextPos('questions', 'test_id', req.params.id), type, type === 'terminal' ? 'Complete every task in the terminal below.' : 'Write the question here.', type === 'long' || type === 'terminal' ? 5 : 1, JSON.stringify(defaults[0]), JSON.stringify(defaults[1])).lastInsertRowid;
  res.redirect(`/admin/questions/${id}`);
});
r.get('/questions/:id', (req, res) => {
  const x = q.get('SELECT * FROM questions WHERE id = ?', req.params.id);
  if (!x) return res.status(404).send('Not found');
  const ans = J(x.answer_json, null);
  const help = {
    single: 'One option per line. Put * in front of the one correct option.',
    multi: 'One option per line. Put * in front of every correct option. Learners must pick exactly the correct set.',
    order: 'One item per line, in the CORRECT order. Learners see them shuffled. Partial credit for each item in the right place.',
    short: 'One accepted answer per line. Matching ignores case, extra spaces, surrounding backticks and a trailing full stop, unless you tick the boxes below.',
    terminal: `The lab, as one :::terminal block (the same format as in lessons; see Formatting help and README section 4). Each task is "text | check"; hints are not shown in tests. The learner earns the share of the points for the tasks finished when they submit. Their work is saved on the server and kept for ${L.LAB_DAYS === 7 ? 'a week' : `${L.LAB_DAYS} days`} from when they start, unless they submit first.`,
  }[x.type];
  page(res, { title: 'Edit question', active: 'courses', body: `<p><a href="/admin/tests/${x.test_id}">← Test</a></p>
    <h1>${esc(TYPE_LABELS[x.type])}</h1>
    <form method="post" action="/admin/questions/${x.id}" class="card">${csrfField(res)}
      <label>Question (Markdown, images and video allowed) <textarea name="prompt_md" rows="7" class="wide code">${esc(x.prompt_md)}</textarea></label>${MD_HELP}
      <label>Points <input type="number" name="points" min="0" step="0.5" value="${x.points}"></label>
      ${help ? `<label>${esc(help)} <textarea name="answer_box" rows="${x.type === 'terminal' ? 16 : 7}" class="wide code" spellcheck="false">${esc(answerBoxValue(x))}</textarea></label>` : ''}
      ${x.type === 'short' ? `<label class="opt"><input type="checkbox" name="case_sensitive" value="1" ${ans && ans.case_sensitive ? 'checked' : ''}> Case-sensitive</label>
        <label class="opt"><input type="checkbox" name="regex" value="1" ${ans && ans.regex ? 'checked' : ''}> Lines are regular expressions (advanced)</label>` : ''}
      ${x.type === 'truefalse' ? `<label>Correct answer <select name="tf"><option value="true" ${ans === true ? 'selected' : ''}>True</option><option value="false" ${ans === false ? 'selected' : ''}>False</option></select></label>` : ''}
      ${x.type === 'numeric' ? `<div class="row"><label>Correct value <input name="num_value" value="${attr(ans ? ans.value : '')}"></label><label>Allowed ± <input name="num_tol" value="${attr(ans ? ans.tolerance : 0)}"></label></div>` : ''}
      <label>Explanation shown with the correct answer (Markdown) <textarea name="explanation_md" rows="3" class="wide code">${esc(x.explanation_md)}</textarea></label>
      <label>Grading rubric for mentors (never shown to learners) <textarea name="rubric_md" rows="${x.type === 'long' ? 6 : 3}" class="wide code">${esc(x.rubric_md)}</textarea></label>
      <button>Save question</button></form>
    <form method="post" action="/admin/questions/${x.id}/delete" class="danger-zone">${csrfField(res)}<button class="link danger" data-confirm="Delete this question? Past attempts lose its score.">Delete question</button></form>` });
});
r.post('/questions/:id', (req, res) => {
  const x = q.get('SELECT * FROM questions WHERE id = ?', req.params.id);
  if (!x) return res.status(404).send('Not found');
  let parsed;
  try { parsed = parseAnswer(x.type, req.body); } catch (e) { return back(res, `/admin/questions/${x.id}`, e.message, true); }
  q.run('UPDATE questions SET prompt_md = ?, points = ?, options_json = ?, answer_json = ?, explanation_md = ?, rubric_md = ? WHERE id = ?',
    String(req.body.prompt_md || ''), Math.max(0, num(req.body.points, 1)), JSON.stringify(parsed.options), JSON.stringify(parsed.answer),
    String(req.body.explanation_md || ''), String(req.body.rubric_md || ''), x.id);
  back(res, `/admin/tests/${x.test_id}`, 'Question saved.');
});
r.post('/questions/:id/move', (req, res) => {
  const x = q.get('SELECT test_id FROM questions WHERE id = ?', req.params.id);
  move('questions', 'test_id', req.params.id, req.body.dir);
  res.redirect(`/admin/tests/${x ? x.test_id : ''}`);
});
r.post('/questions/:id/delete', (req, res) => {
  const x = q.get('SELECT * FROM questions WHERE id = ?', req.params.id);
  if (x) q.run('DELETE FROM questions WHERE id = ?', x.id);
  back(res, `/admin/tests/${x ? x.test_id : ''}`, 'Question deleted.');
});

module.exports = { router: r, parseAnswer };
