'use strict';
const express = require('express');
const { q, audit } = require('../db');
const A = require('../auth');
const L = require('../logic');
const { esc, attr, md, page, csrfField, fmtDate, pct, bar, badge } = require('../render');
const { questionInput, describeResponse, describeCorrect } = require('../questions');
const { verifyExercise } = require('../../public/gitsim');
const { parseTerminalBlocks } = require('../render');

const r = express.Router();
const J = L.J;
const LOCK = '<svg class="lock-icon" viewBox="0 0 16 16" width="13" height="13" aria-hidden="true" focusable="false"><path fill="currentColor" d="M4.5 7V5a3.5 3.5 0 1 1 7 0v2H12a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1h.5zm1.6 0h3.8V5a1.9 1.9 0 1 0-3.8 0v2z"/></svg>';
const notFound = (res) => res.status(404).send('Not found, or you do not have access.');

// ---------- Sign in, setup, account ----------
r.get('/setup', (req, res) => {
  if (q.get('SELECT COUNT(*) n FROM users').n > 0) return res.redirect('/login');
  page(res, { title: 'First-time setup', body: `
  <section class="card narrow"><h1>Create the first admin</h1>
  <p>No accounts exist yet. The account you create here becomes the administrator.</p>
  <form method="post" action="/setup">
    <label>Your name <input name="name" required maxlength="100"></label>
    <label>Email <input name="email" type="email" required maxlength="200"></label>
    <label>Password (10+ characters) <input name="password" type="password" required minlength="10"></label>
    <label>Site name <input name="site_name" value="TrainHub" maxlength="60"></label>
    <button>Create admin</button>
  </form></section>` });
});
r.post('/setup', (req, res) => {
  if (q.get('SELECT COUNT(*) n FROM users').n > 0) return res.redirect('/login');
  const { name, email, password, site_name } = req.body;
  const prob = A.passwordProblem(password);
  if (prob || !name || !email) return res.redirect('/setup?err=' + encodeURIComponent(prob || 'Fill in every field.'));
  const info = q.run("INSERT INTO users (email, name, password_hash, role) VALUES (?, ?, ?, 'admin')", email.trim(), name.trim(), A.hashPassword(password));
  require('../db').setSetting('site_name', (site_name || 'TrainHub').slice(0, 60));
  audit(info.lastInsertRowid, 'setup_admin', email);
  A.createSession(res, info.lastInsertRowid);
  res.redirect('/admin?ok=' + encodeURIComponent('Welcome. Start by adding learners under Users.'));
});

r.get('/login', (req, res) => {
  if (q.get('SELECT COUNT(*) n FROM users').n === 0) return res.redirect('/setup');
  if (req.user) return res.redirect('/');
  page(res, { title: 'Sign in', body: `
  <section class="card narrow"><h1>Sign in</h1>
  <form method="post" action="/login">
    <input type="hidden" name="next" value="${attr(req.query.next || '/')}">
    <label>Email <input name="email" type="email" required autofocus></label>
    <label>Password <input name="password" type="password" required></label>
    <button>Sign in</button>
  </form><p class="muted">Forgot your password? Ask your mentor or admin to reset it.</p></section>` });
});
r.post('/login', (req, res) => {
  const { email, password } = req.body;
  const result = A.login(email || '', password || '', req.ip);
  if (result.error) return res.redirect('/login?err=' + encodeURIComponent(result.error));
  A.createSession(res, result.user.id);
  const next = String(req.body.next || '/');
  res.redirect(next.startsWith('/') && !next.startsWith('//') ? next : '/');
});
r.post('/logout', (req, res) => { A.destroySession(req, res); res.redirect('/login'); });

r.use(A.requireLogin);

r.get('/account', (req, res) => {
  page(res, { title: 'Your account', body: `<section class="card narrow"><h1>Your account</h1>
  <p><strong>${esc(req.user.name)}</strong><br>${esc(req.user.email)}<br>Role: ${esc(req.user.role)}</p>
  <p><a class="btn" href="/account/password">Change password</a></p></section>` });
});
r.get('/account/password', (req, res) => {
  page(res, { title: 'Change password', body: `<section class="card narrow"><h1>Change password</h1>
  ${req.user.must_change_pw ? '<p class="flash">Please choose your own password before continuing.</p>' : ''}
  <form method="post" action="/account/password">${csrfField(res)}
    <label>Current password <input type="password" name="current" required></label>
    <label>New password (10+ characters) <input type="password" name="password" required minlength="10"></label>
    <label>New password again <input type="password" name="password2" required minlength="10"></label>
    <button>Save password</button></form></section>` });
});
r.post('/account/password', (req, res) => {
  const u = q.get('SELECT * FROM users WHERE id = ?', req.user.id);
  const { current, password, password2 } = req.body;
  if (!A.verifyPassword(current || '', u.password_hash)) return res.redirect('/account/password?err=' + encodeURIComponent('Current password is wrong.'));
  if (password !== password2) return res.redirect('/account/password?err=' + encodeURIComponent('The new passwords do not match.'));
  const prob = A.passwordProblem(password);
  if (prob) return res.redirect('/account/password?err=' + encodeURIComponent(prob));
  q.run('UPDATE users SET password_hash = ?, must_change_pw = 0 WHERE id = ?', A.hashPassword(password), u.id);
  audit(u.id, 'password_changed');
  res.redirect('/?ok=' + encodeURIComponent('Password saved.'));
});

// ---------- Dashboard ----------
function dueBadge(due) {
  if (!due) return '';
  const overdue = new Date(due) < new Date();
  return badge(`${overdue ? 'Overdue' : 'Due'} ${String(due).slice(0, 10)}`, overdue ? 'bad' : 'warn');
}

r.get('/', (req, res) => {
  const u = req.user;
  const courseAssign = q.all(
    `SELECT a.due_at, c.* FROM assignments a JOIN courses c ON c.id = a.item_id
     WHERE a.user_id = ? AND a.item_type = 'course' AND c.published = 1 ORDER BY a.due_at IS NULL, a.due_at, c.title`, u.id);
  const testAssign = q.all(
    `SELECT a.due_at, t.*, c.title AS course_title FROM assignments a JOIN tests t ON t.id = a.item_id
     LEFT JOIN courses c ON c.id = t.course_id
     WHERE a.user_id = ? AND a.item_type = 'test' AND t.published = 1 ORDER BY a.due_at IS NULL, a.due_at`, u.id);
  const recent = q.all(
    `SELECT at.*, t.title FROM attempts at JOIN tests t ON t.id = at.test_id WHERE at.user_id = ? ORDER BY at.id DESC LIMIT 8`, u.id);

  const courseCards = courseAssign.map((c) => {
    const p = L.courseProgress(u.id, c.id);
    return `<a class="course-card" href="/courses/${c.id}">
      <h3>${esc(c.title)}</h3><p>${esc(c.summary)}</p>
      <div>${bar(p.completion)}</div>
      <div class="meta">${p.lessonsDone}/${p.lessonsTotal} lessons done ${p.awaiting ? `· ${p.awaiting} awaiting sign-off` : ''} ${dueBadge(c.due_at)}</div>
    </a>`;
  }).join('') || `<p class="muted">Nothing assigned yet. Your mentor will assign courses here.</p>`;

  const testRows = testAssign.map((t) => {
    const best = L.bestAttempt(u.id, t.id);
    const pending = q.get("SELECT COUNT(*) n FROM attempts WHERE user_id = ? AND test_id = ? AND status != 'graded'", u.id, t.id).n;
    const status = best ? (best.passed ? badge('Passed ' + pct(best.pct), 'good') : badge('Not passed ' + pct(best.pct), 'bad')) : pending ? badge('In progress or awaiting grading', 'warn') : badge('Not started');
    return `<tr><td><a href="/tests/${t.id}">${esc(t.title)}</a><div class="muted">${esc(t.course_title || '')}</div></td><td>${esc(t.kind)}</td><td>${status}</td><td>${dueBadge(t.due_at)}</td></tr>`;
  }).join('');

  const staffNote = L.isStaff(u) ? `<p class="flash">You are signed in as ${esc(u.role)}. Go to <a href="/admin">Overview</a> to manage learners. Staff can open any course to preview it.</p>` : '';
  page(res, { title: 'My learning', active: 'home', body: `${staffNote}
    <h1>My learning</h1>
    <section><h2>Courses</h2><div class="grid">${courseCards}</div></section>
    ${testRows ? `<section><h2>Assigned tests</h2><table><thead><tr><th>Test</th><th>Type</th><th>Status</th><th></th></tr></thead><tbody>${testRows}</tbody></table></section>` : ''}
    ${recent.length ? `<section><h2>Recent attempts</h2><table><thead><tr><th>Test</th><th>Submitted</th><th>Status</th><th>Score</th></tr></thead><tbody>
      ${recent.map((a) => `<tr><td><a href="/attempts/${a.id}">${esc(a.title)}</a></td><td>${fmtDate(a.submitted_at) || 'not yet'}</td><td>${statusBadge(a)}</td><td>${a.status === 'graded' ? pct(a.pct) : '–'}</td></tr>`).join('')}
    </tbody></table></section>` : ''}` });
});

function statusBadge(a) {
  if (a.status === 'in_progress') return badge('In progress', 'warn');
  if (a.status === 'submitted') return badge('Awaiting grading', 'warn');
  if (a.auto_fail) return badge('Automatic fail', 'bad');
  return a.passed ? badge('Passed', 'good') : badge('Not passed', 'bad');
}

// ---------- Courses and lessons ----------
r.get('/courses/:id', (req, res) => {
  const c = q.get('SELECT * FROM courses WHERE id = ?', req.params.id);
  if (!L.canViewCourse(req.user, c)) return notFound(res);
  const lessons = q.all('SELECT * FROM lessons WHERE course_id = ? ORDER BY position, id', c.id);
  const tests = L.visibleTests(req.user, c.id).filter((t) => t.published || L.isStaff(req.user));
  const p = L.courseProgress(req.user.id, c.id);
  const gates = new Map(L.lessonGates(req.user, c.id).map((g) => [g.lesson.id, g]));
  const lessonList = lessons.map((l, i) => {
    const st = L.lessonState(req.user.id, l);
    const g = gates.get(l.id);
    const mark = st === 'done' || (g.finished && !l.requires_signoff) ? '<span class="tick">✓</span>' : st === 'awaiting_signoff' ? '<span class="tick half" title="Waiting for mentor sign-off">◐</span>' : g.unlocked ? '<span class="tick todo">○</span>' : '<span class="tick locked" title="Locked">${LOCK}</span>';
    const title = `${i + 1}. ${esc(l.title)}`;
    const link = g.unlocked ? `<a href="/lessons/${l.id}">${title}</a>` : `<span class="locked-title" title="Finish the lesson before this one to unlock it">${title}</span>`;
    return `<li class="${g.unlocked ? '' : 'locked'}">${mark}${link} ${l.requires_signoff ? badge('lab: mentor sign-off') : ''} ${l.est_minutes ? `<span class="muted">${l.est_minutes} min</span>` : ''}</li>`;
  }).join('');
  const testList = tests.map((t) => {
    const row = p.tests.find((x) => x.test.id === t.id);
    const best = row && row.best;
    const st = best ? (best.passed ? badge('Passed ' + pct(best.pct), 'good') : badge('Best ' + pct(best.pct), 'bad')) : row && row.pending ? badge('Awaiting grading', 'warn') : '';
    return `<li><a href="/tests/${t.id}">${esc(t.title)}</a> ${badge(t.kind)} ${st} ${!t.published ? badge('unpublished', 'warn') : ''}</li>`;
  }).join('');
  const hidden = L.isStaff(req.user) ? '' : (q.get("SELECT COUNT(*) n FROM tests WHERE course_id = ? AND published = 1", c.id).n - tests.length);
  page(res, { title: c.title, body: `
    <p><a href="/">← My learning</a> ${L.isStaff(req.user) ? `· <a href="/admin/courses/${c.id}">Edit course</a>` : ''}</p>
    <h1>${esc(c.title)}</h1>
    <div class="progress-row">${bar(p.completion)} ${p.grade !== null ? `<span>Weighted grade so far: <strong>${pct(p.grade)}</strong></span>` : ''}</div>
    <div class="prose">${md(c.description_md)}</div>
    <div class="two-col">
      <section><h2>Lessons</h2>${L.isStaff(req.user) ? '' : '<p class="muted small">Lessons open in order: finish each one (every practice task green) to unlock the next.</p>'}<ol class="lesson-list">${lessonList || '<li class="muted">No lessons yet.</li>'}</ol></section>
      <section><h2>Tests</h2><ul class="test-list">${testList || '<li class="muted">No tests open yet.</li>'}</ul>
      ${hidden > 0 ? `<p class="muted">${hidden} more test${hidden > 1 ? 's' : ''} in this course will appear when your mentor assigns them.</p>` : ''}</section>
    </div>` });
});

// The lesson a learner may open, or the first unfinished lesson that blocks it.
function lessonAccess(user, lesson) {
  const gates = L.lessonGates(user, lesson.course_id);
  const i = gates.findIndex((g) => g.lesson.id === lesson.id);
  const blocker = gates.slice(0, i).find((g) => !g.finished);
  return { gates, i, gate: gates[i], blocker };
}

r.get('/lessons/:id', (req, res) => {
  const l = q.get('SELECT * FROM lessons WHERE id = ?', req.params.id);
  const c = l && q.get('SELECT * FROM courses WHERE id = ?', l.course_id);
  if (!l || !L.canViewCourse(req.user, c)) return notFound(res);
  const { gates, i, gate, blocker } = lessonAccess(req.user, l);
  if (!gate.unlocked) {
    res.status(403);
    return page(res, { title: 'Lesson locked', body: `
      <p><a href="/courses/${c.id}">← ${esc(c.title)}</a></p>
      <section class="card narrow locked-card"><h1>${LOCK} ${esc(l.title)}</h1>
      <p>This lesson unlocks when you finish the lessons before it, in order.</p>
      <p>Next up for you: <strong>${esc(blocker.lesson.title)}</strong>. Complete every task in its practice lab (or mark it complete if it has none).</p>
      <p><a class="btn" href="/lessons/${blocker.lesson.id}">Go to ${esc(blocker.lesson.title)}</a></p></section>` });
  }
  const prev = gates[i - 1] && gates[i - 1].lesson, next = gates[i + 1] && gates[i + 1].lesson;
  const st = L.lessonState(req.user.id, l);
  const terms = L.lessonTerminals(l);
  const done = L.terminalsDone(req.user.id, l.id);
  const staff = L.isStaff(req.user);
  const signoff = l.requires_signoff
    ? st === 'awaiting_signoff' ? `<p>${badge('Waiting for mentor sign-off', 'warn')}</p>` : st === 'done' ? `<p>${badge('Signed off by your mentor', 'good')}</p>` : ''
    : '';
  let action;
  if (terms.length) {
    const left = terms.filter((x) => !done.has(x)).length;
    action = `<div class="lesson-gate ${gate.finished ? 'done' : ''}" data-gate>${gate.finished
      ? `<p><strong>✓ Practice lab complete.</strong> ${next ? 'The next lesson is unlocked.' : 'That was the last lesson in this course.'}</p>`
      : `<p><strong>Finish the practice lab to continue.</strong> Complete every task in ${terms.length > 1 ? `the ${terms.length} practice terminals above (${left} still to do)` : 'the practice terminal above'}; when they are all green, the next lesson unlocks.</p>`}</div>${signoff}`;
  } else {
    action = st === 'todo'
      ? `<form method="post" action="/lessons/${l.id}/complete">${csrfField(res)}<button>${l.requires_signoff ? 'I finished the lab: ask for sign-off' : 'Mark lesson complete'}</button></form>`
      : st === 'awaiting_signoff'
        ? `<p>${badge('Waiting for mentor sign-off', 'warn')}</p><form method="post" action="/lessons/${l.id}/uncomplete">${csrfField(res)}<button class="link">Undo</button></form>`
        : `<p>${badge('Complete', 'good')}</p><form method="post" action="/lessons/${l.id}/uncomplete">${csrfField(res)}<button class="link">Mark as not done</button></form>`;
  }
  const nextOpen = next && (staff || gate.finished);
  const nextLink = !next ? '' : nextOpen
    ? `<a class="pager-next" href="/lessons/${next.id}" data-next-lesson>${esc(next.title)} →</a>`
    : `<a class="pager-next locked" role="link" aria-disabled="true" data-next-lesson data-href="/lessons/${next.id}" title="Finish this lesson to unlock it">${LOCK} ${esc(next.title)}</a>`;
  const mentor = staff && l.mentor_notes_md.trim()
    ? `<details class="mentor-notes" open><summary>Mentor notes (never shown to learners)</summary><div class="prose">${md(l.mentor_notes_md)}</div></details>` : '';
  page(res, { title: l.title, body: `
    <p><a href="/courses/${c.id}">← ${esc(c.title)}</a> ${staff ? `· <a href="/admin/lessons/${l.id}">Edit lesson</a>` : ''}</p>
    <article class="prose lesson" data-lesson-id="${l.id}" data-terminals-done="${[...done].join(',')}">${md(l.body_md)}</article>
    ${mentor}
    <div class="lesson-foot">${action}
      <div class="pager">${prev ? `<a href="/lessons/${prev.id}">← ${esc(prev.title)}</a>` : '<span></span>'}${nextLink}</div>
    </div>` });
});

// A practice terminal reports that its tasks are all done. The server replays the learner's inputs through
// the simulator and records the completion only if every task really finishes.
r.post('/lessons/:id/terminals/:idx', express.json({ limit: '2mb' }), (req, res) => {
  const l = q.get('SELECT * FROM lessons WHERE id = ?', req.params.id);
  const c = l && q.get('SELECT * FROM courses WHERE id = ?', l.course_id);
  if (!l || !L.canViewCourse(req.user, c)) return res.status(404).json({ ok: false, error: 'Lesson not found.' });
  const { gates, i, gate } = lessonAccess(req.user, l);
  if (!gate.unlocked) return res.status(403).json({ ok: false, error: 'This lesson is locked.' });
  const idx = Number(req.params.idx);
  const cfg = parseTerminalBlocks(l.body_md)[idx];
  if (!Number.isInteger(idx) || !cfg || !cfg.tasks.length) return res.status(404).json({ ok: false, error: 'No such practice terminal.' });
  const result = verifyExercise(cfg, req.body && req.body.log);
  if (!result.ok) return res.status(422).json({ ok: false, error: `The server replayed your session and reached task ${Math.min(result.done + 1, result.total)} of ${result.total}, not the end. Press Reset and work through the tasks again.` });
  q.run('INSERT OR IGNORE INTO terminal_progress (user_id, lesson_id, idx) VALUES (?, ?, ?)', req.user.id, l.id, idx);
  const finished = L.lessonFinished(req.user.id, l);
  if (finished) q.run('INSERT OR IGNORE INTO lesson_progress (user_id, lesson_id) VALUES (?, ?)', req.user.id, l.id);
  const next = gates[i + 1] && gates[i + 1].lesson;
  res.json({ ok: true, lessonFinished: finished, next: finished && next ? { id: next.id, title: next.title, url: `/lessons/${next.id}` } : null, last: finished && !next });
});

r.post('/lessons/:id/complete', (req, res) => {
  const l = q.get('SELECT * FROM lessons WHERE id = ?', req.params.id);
  const c = l && q.get('SELECT * FROM courses WHERE id = ?', l.course_id);
  if (!l || !L.canViewCourse(req.user, c)) return notFound(res);
  if (!lessonAccess(req.user, l).gate.unlocked) return notFound(res);
  // Lessons with practice terminals are completed by finishing the terminals, not by this button.
  if (L.lessonTerminals(l).length) return res.redirect(`/lessons/${l.id}`);
  q.run('INSERT OR IGNORE INTO lesson_progress (user_id, lesson_id) VALUES (?, ?)', req.user.id, l.id);
  res.redirect(`/lessons/${l.id}`);
});
r.post('/lessons/:id/uncomplete', (req, res) => {
  const l = q.get('SELECT * FROM lessons WHERE id = ?', req.params.id);
  if (l && L.lessonTerminals(l).length) return res.redirect(`/lessons/${l.id}`);
  q.run('DELETE FROM lesson_progress WHERE user_id = ? AND lesson_id = ?', req.user.id, req.params.id);
  res.redirect(`/lessons/${req.params.id}`);
});

// ---------- Tests and attempts ----------
r.get('/tests/:id', (req, res) => {
  const t = q.get('SELECT * FROM tests WHERE id = ?', req.params.id);
  if (!L.canTakeTest(req.user, t)) return notFound(res);
  const c = t.course_id ? q.get('SELECT * FROM courses WHERE id = ?', t.course_id) : null;
  const nq = q.get('SELECT COUNT(*) n, COALESCE(SUM(points),0) pts FROM questions WHERE test_id = ?', t.id);
  const mine = q.all('SELECT * FROM attempts WHERE user_id = ? AND test_id = ? ORDER BY id DESC', req.user.id, t.id);
  const left = L.attemptsLeft(req.user, t);
  const open = mine.find((a) => a.status === 'in_progress');
  const facts = [
    `${nq.n} question${nq.n === 1 ? '' : 's'}, ${nq.pts} points`,
    `Pass mark ${t.pass_pct}%`,
    t.time_limit_min ? `Time limit ${t.time_limit_min} minutes (the timer starts when you press Start)` : 'No time limit',
    t.max_attempts ? `${left === Infinity ? '' : left} of ${t.max_attempts} attempt${t.max_attempts === 1 ? '' : 's'} left` : 'Unlimited attempts',
  ];
  page(res, { title: t.title, body: `
    <p>${c && L.canViewCourse(req.user, c) ? `<a href="/courses/${c.id}">← ${esc(c.title)}</a>` : '<a href="/">← My learning</a>'} ${L.isStaff(req.user) ? `· <a href="/admin/tests/${t.id}">Edit test</a>` : ''}</p>
    <h1>${esc(t.title)} ${badge(t.kind)}</h1>
    <ul class="facts">${facts.map((f) => `<li>${esc(f)}</li>`).join('')}</ul>
    <div class="prose">${md(t.description_md)}</div>
    ${L.isStaff(req.user) && t.mentor_notes_md.trim() ? `<details class="mentor-notes"><summary>Mentor notes (never shown to learners)</summary><div class="prose">${md(t.mentor_notes_md)}</div></details>` : ''}
    ${open ? `<p><a class="btn" href="/attempts/${open.id}">Continue your attempt</a></p>`
      : left > 0 ? `<form method="post" action="/tests/${t.id}/start">${csrfField(res)}<button>${mine.length ? 'Start a new attempt' : 'Start test'}</button></form>`
        : '<p class="flash err">No attempts left. Ask your mentor if you need another.</p>'}
    ${mine.length ? `<h2>Your attempts</h2><table><thead><tr><th>#</th><th>Started</th><th>Status</th><th>Score</th></tr></thead><tbody>
      ${mine.map((a, i) => `<tr><td><a href="/attempts/${a.id}">${mine.length - i}</a></td><td>${fmtDate(a.started_at)}</td><td>${statusBadge(a)}</td><td>${a.status === 'graded' ? `${a.score}/${a.max_score} (${pct(a.pct)})` : '–'}</td></tr>`).join('')}
    </tbody></table>` : ''}` });
});

r.post('/tests/:id/start', (req, res) => {
  const t = q.get('SELECT * FROM tests WHERE id = ?', req.params.id);
  if (!L.canTakeTest(req.user, t)) return notFound(res);
  const { attempt, error } = L.startAttempt(req.user, t);
  if (error) return res.redirect(`/tests/${t.id}?err=${encodeURIComponent(error)}`);
  audit(req.user.id, 'attempt_start', `test ${t.id} attempt ${attempt.id}`);
  res.redirect(`/attempts/${attempt.id}`);
});

function loadAttempt(req) {
  const a = q.get('SELECT * FROM attempts WHERE id = ?', req.params.id);
  if (!a) return null;
  if (a.user_id !== req.user.id && !L.isStaff(req.user)) return null;
  return a;
}

r.get('/attempts/:id', (req, res) => {
  L.expireOverdue();
  let a = loadAttempt(req);
  if (!a) return notFound(res);
  const t = q.get('SELECT * FROM tests WHERE id = ?', a.test_id);
  const order = J(a.question_order, { ids: [], perms: {} });
  const qs = order.ids.map((id) => q.get('SELECT * FROM questions WHERE id = ?', id)).filter(Boolean);
  const saved = new Map(q.all('SELECT * FROM answers WHERE attempt_id = ?', a.id).map((x) => [x.question_id, x]));

  if (a.status === 'in_progress' && a.user_id === req.user.id) {
    const body = qs.map((qq, i) => {
      const resp = saved.has(qq.id) ? J(saved.get(qq.id).response_json, null) : null;
      return `<fieldset class="question${qq.type === 'terminal' ? ' question-lab' : ''}" id="q${qq.id}"><legend>Question ${i + 1} <span class="muted">(${qq.points} pt${qq.points === 1 ? '' : 's'})</span></legend>
        <div class="prose">${md(qq.prompt_md)}</div>${questionInput(qq, resp, order.perms, qq.type === 'terminal' ? labFor(a, qq) : undefined)}</fieldset>`;
    }).join('');
    return page(res, { title: t.title, body: `
      <h1>${esc(t.title)}</h1>
      ${a.deadline_at ? `<div class="timer" data-deadline="${attr(a.deadline_at)}">Time left: <strong>…</strong></div>` : ''}
      <form method="post" action="/attempts/${a.id}/submit" id="attempt-form" data-save="/attempts/${a.id}/save">${csrfField(res)}
        ${body}
        <div class="actions"><button type="submit" name="final" value="1" data-confirm="Submit your answers? You cannot change them afterwards.">Submit answers</button>
        <span class="muted" id="save-status">Answers save automatically every 20 seconds.</span></div>
      </form>` });
  }

  // Results view
  const owner = q.get('SELECT name FROM users WHERE id = ?', a.user_id);
  const reveal = L.canSeeAnswers(req.user, t, a);
  const showPerQuestion = L.isStaff(req.user) || (t.feedback !== 'none' && a.status === 'graded');
  const summary = a.status === 'in_progress' ? badge('In progress', 'warn')
    : a.status === 'submitted' ? `${badge('Awaiting grading', 'warn')} <span class="muted">Some answers are graded by a mentor. You will see your score here when they finish.</span>`
      : t.feedback === 'none' && !L.isStaff(req.user) ? badge('Submitted', 'good')
        : `<span class="score">${a.score} / ${a.max_score} · ${pct(a.pct)}</span> ${statusBadge(a)}`;
  const list = showPerQuestion ? qs.map((qq, i) => {
    const row = saved.get(qq.id);
    const resp = row ? J(row.response_json, null) : null;
    const s = row ? (row.manual_score ?? row.auto_score) : null;
    const right = s !== null && s !== undefined && s >= qq.points;
    const mark = s === null || s === undefined ? badge('to be graded', 'warn') : badge(`${s} / ${qq.points}`, right ? 'good' : s > 0 ? 'warn' : 'bad');
    return `<div class="question review"><h3>Question ${i + 1} ${mark}</h3><div class="prose">${md(qq.prompt_md)}</div>
      <div class="resp"><strong>Your answer:</strong> ${describeResponse(qq, resp)}</div>
      ${reveal && qq.type !== 'long' ? `<div class="resp"><strong>Correct answer:</strong> ${describeCorrect(qq)}</div>` : ''}
      ${reveal && qq.explanation_md ? `<div class="explain prose">${md(qq.explanation_md)}</div>` : ''}
      ${row && row.comment ? `<div class="comment"><strong>Mentor comment:</strong> ${esc(row.comment)}</div>` : ''}</div>`;
  }).join('') : '';
  const answersNote = !reveal && t.feedback === 'answers' && a.status === 'graded' && !L.isStaff(req.user)
    ? '<p class="muted">Correct answers appear here once you pass or use your last attempt.</p>' : '';
  page(res, { title: `${t.title}: result`, body: `
    <p><a href="/tests/${t.id}">← ${esc(t.title)}</a>${L.isStaff(req.user) ? ` · <a href="/admin/attempts/${a.id}">Grade this attempt</a>` : ''}</p>
    <h1>${esc(t.title)}</h1>
    <p>${L.isStaff(req.user) ? `Learner: <strong>${esc(owner && owner.name)}</strong> · ` : ''}Submitted ${fmtDate(a.submitted_at)} ${a.late ? badge('late', 'bad') : ''}</p>
    <p>${summary}</p>
    ${a.auto_fail ? `<p class="flash err">Automatic fail: ${esc(a.auto_fail_reason)}</p>` : ''}
    ${a.feedback_md && a.status === 'graded' ? `<div class="comment prose"><strong>Mentor feedback</strong>${md(a.feedback_md)}</div>` : ''}
    ${answersNote}${list}` });
});

// A terminal question's saved lab, for the page, and the note about how long it is kept.
const labDuration = () => (L.LAB_DAYS === 7 ? 'a week' : `${+L.LAB_DAYS.toFixed(2)} day${L.LAB_DAYS === 1 ? '' : 's'}`);
function labFor(a, qq) {
  const row = L.getLab(a.id, qq.id);
  const live = row && !row.expired_at ? row : null;
  const state = live ? { run: live.started_at, expiresAt: live.expires_at, log: J(live.log_json, []), hist: J(live.hist_json, []), screen: live.screen || '' } : { run: null };
  const kept = live
    ? `Your work in this lab is saved as you type. It is kept until <strong data-lab-expires>${fmtDate(live.expires_at)}</strong>, ${labDuration()} after you started it. If the test is not submitted by then, the lab is cleared.`
    : `Your work in this lab is saved as you type, so you can close the page and carry on later. It is kept for ${labDuration()} from when you start. If the test is not submitted by then, the lab is cleared.`;
  const gone = row && row.expired_at ? `<strong>Your earlier work in this lab was deleted</strong> because it was started more than ${labDuration()} ago and the test was not submitted. Start again below. ` : '';
  return { saveUrl: `/attempts/${a.id}/lab/${qq.id}`, state, notice: `<p class="lab-note" data-lab-note>${gone}${kept}</p>` };
}
r.post('/attempts/:id/lab/:qid', express.json({ limit: '4mb' }), (req, res) => {
  L.expireOverdue();
  const a = loadAttempt(req);
  if (!a || a.user_id !== req.user.id) return res.status(404).json({ ok: false });
  if (a.status !== 'in_progress') return res.status(409).json({ ok: false, closed: true, error: 'This attempt has been submitted, so the lab can no longer change.' });
  const qid = Number(req.params.qid);
  const qq = J(a.question_order, { ids: [] }).ids.includes(qid) ? q.get('SELECT * FROM questions WHERE id = ?', qid) : null;
  if (!qq || qq.type !== 'terminal') return res.status(404).json({ ok: false });
  const out = L.saveLab(a, qq, req.body || {});
  res.status(out.status).json(out.json);
});

r.post('/attempts/:id/save', (req, res) => {
  const a = loadAttempt(req);
  if (!a || a.user_id !== req.user.id || a.status !== 'in_progress') return res.status(409).json({ ok: false });
  L.saveResponses(a, L.responsesFromForm(a, req.body));
  res.json({ ok: true, savedAt: new Date().toISOString() });
});
r.post('/attempts/:id/submit', (req, res) => {
  const a = loadAttempt(req);
  if (!a || a.user_id !== req.user.id) return notFound(res);
  if (a.status !== 'in_progress') return res.redirect(`/attempts/${a.id}`);
  L.saveResponses(a, L.responsesFromForm(a, req.body));
  const done = L.submitAttempt(a);
  audit(req.user.id, 'attempt_submit', `attempt ${a.id} status ${done.status}`);
  res.redirect(`/attempts/${a.id}`);
});

module.exports = r;
