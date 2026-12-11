'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const express = require('express');
const multer = require('multer');
const { q, tx, audit, DATA_DIR, setting, setSetting } = require('../db');
const A = require('../auth');
const L = require('../logic');
const { esc, attr, md, page, csrfField, fmtDate, pct, bar, badge } = require('../render');
const { describeResponse, describeCorrect, TYPE_LABELS } = require('../questions');

const r = express.Router();
const J = L.J;
const back = (res, url, msg, isErr) => res.redirect(`${url}${url.includes('?') ? '&' : '?'}${isErr ? 'err' : 'ok'}=${encodeURIComponent(msg)}`);
r.use(A.requireLogin, A.requireStaff);

// ---------- Overview ----------
r.get('/', (req, res) => {
  L.expireOverdue();
  const learners = q.all("SELECT * FROM users WHERE role = 'learner' AND active = 1 ORDER BY name");
  const pending = q.get("SELECT COUNT(*) n FROM attempts WHERE status = 'submitted'").n;
  const signoffs = q.get(`SELECT COUNT(*) n FROM lesson_progress lp JOIN lessons l ON l.id = lp.lesson_id
    WHERE l.requires_signoff = 1 AND lp.signed_off_at IS NULL`).n;
  const now = new Date().toISOString();
  const overdue = q.all(`SELECT a.*, u.name FROM assignments a JOIN users u ON u.id = a.user_id WHERE a.due_at IS NOT NULL AND a.due_at < ? AND u.active = 1`, now)
    .filter((a) => {
      if (a.item_type === 'course') return L.courseProgress(a.user_id, a.item_id).completion < 100;
      const b = L.bestAttempt(a.user_id, a.item_id); return !(b && b.passed);
    });
  const rows = learners.map((u) => {
    const courses = q.all(`SELECT c.*, a.due_at FROM assignments a JOIN courses c ON c.id = a.item_id WHERE a.user_id = ? AND a.item_type = 'course' ORDER BY c.title`, u.id);
    const cells = courses.map((c) => {
      const p = L.courseProgress(u.id, c.id);
      return `<div class="mini"><a href="/admin/learners/${u.id}#course-${c.id}">${esc(c.title)}</a> ${bar(p.completion)}
        ${p.grade !== null ? `<span class="muted">grade ${pct(p.grade)}</span>` : ''} ${p.autoFail ? badge('auto-fail', 'bad') : ''}</div>`;
    }).join('') || '<span class="muted">No courses assigned</span>';
    const od = overdue.filter((o) => o.user_id === u.id).length;
    return `<tr><td><a href="/admin/learners/${u.id}">${esc(u.name)}</a><div class="muted">${esc(u.email)}</div></td><td>${cells}</td>
      <td>${od ? badge(od + ' overdue', 'bad') : ''}</td><td>${fmtDate(u.last_login_at) || '<span class="muted">never</span>'}</td></tr>`;
  }).join('');
  const activity = q.all(`SELECT l.*, u.name FROM audit_log l LEFT JOIN users u ON u.id = l.user_id
    WHERE l.action IN ('attempt_submit','attempt_start','login','graded','signoff') ORDER BY l.id DESC LIMIT 12`);
  page(res, { title: 'Overview', active: 'overview', body: `
    <h1>Overview</h1>
    <div class="stats">
      <a class="stat" href="/admin/learners"><strong>${learners.length}</strong>active learners</a>
      <a class="stat ${pending ? 'attn' : ''}" href="/admin/grading"><strong>${pending}</strong>attempts to grade</a>
      <a class="stat ${signoffs ? 'attn' : ''}" href="/admin/grading#signoffs"><strong>${signoffs}</strong>labs to sign off</a>
      <span class="stat ${overdue.length ? 'attn' : ''}"><strong>${overdue.length}</strong>overdue assignments</span>
    </div>
    <section><h2>Learner progress</h2>
    ${rows ? `<table><thead><tr><th>Learner</th><th>Courses</th><th></th><th>Last sign-in</th></tr></thead><tbody>${rows}</tbody></table>`
      : `<p class="muted">No learners yet. ${req.user.role === 'admin' ? '<a href="/admin/users">Add one</a>.' : 'Ask an admin to add learners.'}</p>`}
    <p><a href="/admin/reports/results.csv">Download all test results (CSV)</a></p></section>
    <section><h2>Recent activity</h2><ul class="activity">${activity.map((a) => `<li>${fmtDate(a.created_at)} · ${esc(a.name || 'system')} · ${esc(a.action.replace('_', ' '))} <span class="muted">${esc(a.detail)}</span></li>`).join('') || '<li class="muted">Nothing yet.</li>'}</ul></section>` });
});

r.get('/reports/results.csv', (req, res) => {
  const rows = q.all(`SELECT u.name, u.email, c.title course, t.title test, t.kind, a.id attempt, a.status, a.score, a.max_score, a.pct, a.passed, a.auto_fail, a.late, a.started_at, a.submitted_at
    FROM attempts a JOIN users u ON u.id = a.user_id JOIN tests t ON t.id = a.test_id LEFT JOIN courses c ON c.id = t.course_id ORDER BY u.name, c.title, t.position, a.id`);
  const cols = ['name', 'email', 'course', 'test', 'kind', 'attempt', 'status', 'score', 'max_score', 'pct', 'passed', 'auto_fail', 'late', 'started_at', 'submitted_at'];
  const cell = (v) => { const s = v === null || v === undefined ? '' : String(v); return /[",\n]|^[=+\-@]/.test(s) ? `"${s.replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"` : s; };
  res.type('text/csv').attachment('test-results.csv').send([cols.join(','), ...rows.map((x) => cols.map((c) => cell(x[c])).join(','))].join('\n'));
});

// ---------- Learners ----------
r.get('/learners', (req, res) => {
  const users = q.all("SELECT * FROM users WHERE role = 'learner' ORDER BY active DESC, name");
  page(res, { title: 'Learners', active: 'learners', body: `<h1>Learners</h1>
    <table><thead><tr><th>Name</th><th>Assigned</th><th>Attempts</th><th>Status</th></tr></thead><tbody>
    ${users.map((u) => {
      const n = q.get('SELECT COUNT(*) n FROM assignments WHERE user_id = ?', u.id).n;
      const at = q.get('SELECT COUNT(*) n FROM attempts WHERE user_id = ?', u.id).n;
      return `<tr><td><a href="/admin/learners/${u.id}">${esc(u.name)}</a><div class="muted">${esc(u.email)}</div></td><td>${n}</td><td>${at}</td><td>${u.active ? badge('active', 'good') : badge('disabled')}</td></tr>`;
    }).join('') || '<tr><td colspan="4" class="muted">No learners yet.</td></tr>'}</tbody></table>` });
});

r.get('/learners/:id', (req, res) => {
  const u = q.get('SELECT * FROM users WHERE id = ?', req.params.id);
  if (!u) return res.status(404).send('Not found');
  const assigns = q.all('SELECT * FROM assignments WHERE user_id = ? ORDER BY item_type, id', u.id);
  const courseBlocks = assigns.filter((a) => a.item_type === 'course').map((a) => {
    const c = q.get('SELECT * FROM courses WHERE id = ?', a.item_id);
    if (!c) return '';
    const p = L.courseProgress(u.id, c.id);
    const lessons = q.all('SELECT * FROM lessons WHERE course_id = ? ORDER BY position, id', c.id);
    const lrows = lessons.map((l) => {
      const lp = q.get('SELECT * FROM lesson_progress WHERE user_id = ? AND lesson_id = ?', u.id, l.id);
      let state = lp ? (l.requires_signoff ? (lp.signed_off_at ? badge('signed off', 'good') : badge('awaiting sign-off', 'warn')) : badge('done', 'good')) : '<span class="muted">not started</span>';
      let act = '';
      if (l.requires_signoff) {
        act = lp && lp.signed_off_at
          ? `<form method="post" action="/admin/signoff" class="inline">${csrfField(res)}<input type="hidden" name="user_id" value="${u.id}"><input type="hidden" name="lesson_id" value="${l.id}"><input type="hidden" name="undo" value="1"><button class="link">undo</button></form>`
          : `<form method="post" action="/admin/signoff" class="inline">${csrfField(res)}<input type="hidden" name="user_id" value="${u.id}"><input type="hidden" name="lesson_id" value="${l.id}"><button class="small">Sign off lab</button></form>`;
      }
      return `<tr><td>${esc(l.title)}</td><td>${state}</td><td>${act}</td></tr>`;
    }).join('');
    const trows = p.tests.map((x) => {
      const atts = q.all('SELECT * FROM attempts WHERE user_id = ? AND test_id = ? ORDER BY id', u.id, x.test.id);
      return `<tr><td>${esc(x.test.title)} ${L.testAssignment(u.id, x.test.id) ? badge('assigned', 'good') : x.test.availability === 'with_course' ? badge('opens with course') : badge('not assigned')}</td>
        <td>${atts.map((at) => `<a href="/admin/attempts/${at.id}">${at.status === 'graded' ? pct(at.pct) + (at.passed ? ' ✓' : ' ✗') : at.status.replace('_', ' ')}</a>`).join(' · ') || '<span class="muted">none</span>'}</td>
        <td>${x.test.weight ? `${x.test.weight}%` : ''}</td></tr>`;
    }).join('');
    return `<section class="card" id="course-${c.id}"><h2>${esc(c.title)} ${a.due_at ? badge('due ' + a.due_at.slice(0, 10)) : ''}</h2>
      <p>${bar(p.completion)} ${p.grade !== null ? `Weighted grade: <strong>${pct(p.grade)}</strong>` : ''} ${p.autoFail ? badge('automatic fail on an exam', 'bad') : ''}
      · labs signed off ${p.labsDone}/${p.labs}</p>
      <div class="two-col"><table><thead><tr><th>Lesson</th><th>State</th><th></th></tr></thead><tbody>${lrows}</tbody></table>
      <table><thead><tr><th>Test</th><th>Attempts</th><th>Weight</th></tr></thead><tbody>${trows}</tbody></table></div></section>`;
  }).join('');
  const testOnly = assigns.filter((a) => a.item_type === 'test').map((a) => {
    const t = q.get('SELECT * FROM tests WHERE id = ?', a.item_id);
    return t ? `<li>${esc(t.title)} ${a.due_at ? badge('due ' + a.due_at.slice(0, 10)) : ''}</li>` : '';
  }).join('');
  page(res, { title: u.name, active: 'learners', body: `
    <p><a href="/admin/learners">← Learners</a></p>
    <h1>${esc(u.name)} <span class="muted">${esc(u.email)}</span></h1>
    <p>Last sign-in ${fmtDate(u.last_login_at) || 'never'} · <a href="/admin/assign?user=${u.id}">Assign something</a>${req.user.role === 'admin' ? ` · <a href="/admin/users/${u.id}">Account settings</a>` : ''}</p>
    ${courseBlocks || '<p class="muted">No courses assigned.</p>'}
    ${testOnly ? `<section><h2>All assigned tests</h2><ul>${testOnly}</ul></section>` : ''}` });
});

r.post('/signoff', (req, res) => {
  const { user_id, lesson_id, undo } = req.body;
  if (undo) q.run('UPDATE lesson_progress SET signed_off_at = NULL, signed_off_by = NULL WHERE user_id = ? AND lesson_id = ?', user_id, lesson_id);
  else {
    q.run('INSERT OR IGNORE INTO lesson_progress (user_id, lesson_id) VALUES (?, ?)', user_id, lesson_id);
    q.run("UPDATE lesson_progress SET signed_off_at = datetime('now'), signed_off_by = ? WHERE user_id = ? AND lesson_id = ?", req.user.id, user_id, lesson_id);
    audit(req.user.id, 'signoff', `user ${user_id} lesson ${lesson_id}`);
  }
  res.redirect(req.get('referer') || `/admin/learners/${user_id}`);
});

// ---------- Assign ----------
r.get('/assign', (req, res) => {
  const learners = q.all("SELECT * FROM users WHERE active = 1 AND role = 'learner' ORDER BY name");
  const others = q.all("SELECT * FROM users WHERE active = 1 AND role != 'learner' ORDER BY name");
  const courses = q.all('SELECT * FROM courses ORDER BY title');
  const tests = q.all('SELECT t.*, c.title ct FROM tests t LEFT JOIN courses c ON c.id = t.course_id ORDER BY c.title, t.position');
  const pre = Number(req.query.user || 0);
  const current = q.all(`SELECT a.*, u.name FROM assignments a JOIN users u ON u.id = a.user_id ORDER BY u.name, a.item_type, a.id`);
  const label = (a) => {
    if (a.item_type === 'course') { const c = q.get('SELECT title FROM courses WHERE id = ?', a.item_id); return c ? `Course: ${c.title}` : '(deleted)'; }
    const t = q.get('SELECT title FROM tests WHERE id = ?', a.item_id); return t ? `Test: ${t.title}` : '(deleted)';
  };
  const userBox = (u) => `<label class="opt"><input type="checkbox" name="user_ids" value="${u.id}" ${u.id === pre ? 'checked' : ''}> ${esc(u.name)} <span class="muted">${esc(u.role)}</span></label>`;
  page(res, { title: 'Assign', active: 'assign', body: `<h1>Assign courses and tests</h1>
    <form method="post" action="/admin/assign" class="card">${csrfField(res)}
      <div class="two-col"><div><h3>Who</h3>${learners.map(userBox).join('') || '<p class="muted">No learners yet.</p>'}
        ${others.length ? `<details><summary>Staff (to preview as a learner)</summary>${others.map(userBox).join('')}</details>` : ''}</div>
      <div><h3>What</h3><label>Item <select name="item" required>
        <optgroup label="Lessons: a course's lessons (tests are assigned separately)">${courses.map((c) => `<option value="course:${c.id}">${esc(c.title)}${c.published ? '' : ' (unpublished)'}</option>`).join('')}</optgroup>
        <optgroup label="Tests: one test">${tests.map((t) => `<option value="test:${t.id}">${esc(t.ct ? t.ct + ' · ' : '')}${esc(t.title)}</option>`).join('')}</optgroup>
        <optgroup label="Tests: every test in a course">${courses.map((c) => `<option value="alltests:${c.id}">All tests in ${esc(c.title)}</option>`).join('')}</optgroup>
      </select></label>
      <label>Due date (optional) <input type="date" name="due"></label>
      <button>Assign</button></div></div></form>
    <section><h2>Current assignments</h2><table><thead><tr><th>Learner</th><th>Item</th><th>Due</th><th></th></tr></thead><tbody>
    ${current.map((a) => `<tr><td>${esc(a.name)}</td><td>${esc(label(a))}</td><td>${a.due_at ? esc(a.due_at.slice(0, 10)) : ''}</td>
      <td><form method="post" action="/admin/assign/${a.id}/delete" class="inline">${csrfField(res)}<button class="link danger" data-confirm="Remove this assignment? Progress is kept.">Remove</button></form></td></tr>`).join('') || '<tr><td colspan="4" class="muted">None yet.</td></tr>'}
    </tbody></table></section>` });
});
r.post('/assign', (req, res) => {
  const ids = [].concat(req.body.user_ids || []).map(Number).filter(Boolean);
  const [kind, idStr] = String(req.body.item || '').split(':');
  const itemId = Number(idStr);
  if (!ids.length || !['course', 'test', 'alltests'].includes(kind) || !itemId) return back(res, '/admin/assign', 'Pick at least one person and an item.', true);
  const due = /^\d{4}-\d{2}-\d{2}$/.test(req.body.due || '') ? `${req.body.due}T23:59:00` : null;
  const items = kind === 'alltests'
    ? q.all('SELECT id FROM tests WHERE course_id = ?', itemId).map((t) => ['test', t.id])
    : [[kind, itemId]];
  if (!items.length) return back(res, '/admin/assign', 'That course has no tests yet.', true);
  const type = kind;
  tx(() => ids.forEach((uid) => items.forEach(([it, iid]) => q.run(`INSERT INTO assignments (user_id, item_type, item_id, due_at, assigned_by) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(user_id, item_type, item_id) DO UPDATE SET due_at = excluded.due_at`, uid, it, iid, due, req.user.id))));
  audit(req.user.id, 'assign', `${type} ${itemId} -> users ${ids.join(',')}`);
  back(res, '/admin/assign', `Assigned to ${ids.length} ${ids.length === 1 ? 'person' : 'people'}.`);
});
r.post('/assign/:id/delete', (req, res) => {
  q.run('DELETE FROM assignments WHERE id = ?', req.params.id);
  back(res, '/admin/assign', 'Assignment removed.');
});

// ---------- Grading ----------
r.get('/grading', (req, res) => {
  L.expireOverdue();
  const queue = q.all(`SELECT a.*, u.name, t.title FROM attempts a JOIN users u ON u.id = a.user_id JOIN tests t ON t.id = a.test_id
    WHERE a.status = 'submitted' ORDER BY a.submitted_at`);
  const recent = q.all(`SELECT a.*, u.name, t.title FROM attempts a JOIN users u ON u.id = a.user_id JOIN tests t ON t.id = a.test_id
    WHERE a.status = 'graded' ORDER BY a.submitted_at DESC LIMIT 25`);
  const signoffs = q.all(`SELECT lp.*, u.name, l.title, c.title ct FROM lesson_progress lp JOIN lessons l ON l.id = lp.lesson_id
    JOIN users u ON u.id = lp.user_id JOIN courses c ON c.id = l.course_id WHERE l.requires_signoff = 1 AND lp.signed_off_at IS NULL ORDER BY lp.completed_at`);
  page(res, { title: 'Grading', active: 'grading', body: `<h1>Grading</h1>
    <section><h2>Waiting for a mentor</h2><table><thead><tr><th>Learner</th><th>Test</th><th>Submitted</th><th></th></tr></thead><tbody>
    ${queue.map((a) => `<tr><td>${esc(a.name)}</td><td>${esc(a.title)}</td><td>${fmtDate(a.submitted_at)} ${a.late ? badge('late', 'bad') : ''}</td><td><a class="btn small" href="/admin/attempts/${a.id}">Grade</a></td></tr>`).join('') || '<tr><td colspan="4" class="muted">Nothing to grade.</td></tr>'}
    </tbody></table></section>
    <section id="signoffs"><h2>Labs waiting for sign-off</h2><table><thead><tr><th>Learner</th><th>Lab</th><th>Marked done</th><th></th></tr></thead><tbody>
    ${signoffs.map((s) => `<tr><td>${esc(s.name)}</td><td>${esc(s.ct)} · ${esc(s.title)}</td><td>${fmtDate(s.completed_at)}</td><td>
      <form method="post" action="/admin/signoff" class="inline">${csrfField(res)}<input type="hidden" name="user_id" value="${s.user_id}"><input type="hidden" name="lesson_id" value="${s.lesson_id}"><button class="small">Sign off</button></form></td></tr>`).join('') || '<tr><td colspan="4" class="muted">None waiting.</td></tr>'}
    </tbody></table></section>
    <section><h2>Recently graded</h2><table><thead><tr><th>Learner</th><th>Test</th><th>Score</th><th></th></tr></thead><tbody>
    ${recent.map((a) => `<tr><td>${esc(a.name)}</td><td>${esc(a.title)}</td><td>${pct(a.pct)} ${a.passed ? badge('passed', 'good') : badge(a.auto_fail ? 'auto-fail' : 'not passed', 'bad')}</td><td><a href="/admin/attempts/${a.id}">Review</a></td></tr>`).join('') || '<tr><td colspan="4" class="muted">None yet.</td></tr>'}
    </tbody></table></section>` });
});

r.get('/attempts/:id', (req, res) => {
  const a = q.get('SELECT * FROM attempts WHERE id = ?', req.params.id);
  if (!a) return res.status(404).send('Not found');
  const t = q.get('SELECT * FROM tests WHERE id = ?', a.test_id);
  const u = q.get('SELECT * FROM users WHERE id = ?', a.user_id);
  const order = J(a.question_order, { ids: [] });
  const qs = order.ids.map((id) => q.get('SELECT * FROM questions WHERE id = ?', id)).filter(Boolean);
  const ans = new Map(q.all('SELECT * FROM answers WHERE attempt_id = ?', a.id).map((x) => [x.question_id, x]));
  const editable = a.status !== 'in_progress';
  const items = qs.map((qq, i) => {
    const row = ans.get(qq.id) || {};
    const resp = row.response_json ? J(row.response_json, null) : null;
    const current = row.manual_score ?? row.auto_score;
    return `<div class="question review"><h3>Question ${i + 1} <span class="muted">${esc(TYPE_LABELS[qq.type])} · ${qq.points} pts</span></h3>
      <div class="prose">${md(qq.prompt_md)}</div>
      <div class="resp"><strong>Answer:</strong> ${describeResponse(qq, resp)}</div>
      ${qq.type !== 'long' ? `<div class="resp"><strong>Key:</strong> ${describeCorrect(qq)} <span class="muted">auto score ${row.auto_score ?? '–'}</span></div>` : ''}
      ${qq.rubric_md ? `<details class="mentor-notes" open><summary>Rubric</summary><div class="prose">${md(qq.rubric_md)}</div></details>` : ''}
      ${editable ? `<div class="grade-row"><label>Score <input type="number" step="0.5" min="0" max="${qq.points}" name="score_${qq.id}" value="${current ?? ''}" ${qq.type === 'long' ? 'required' : ''}> / ${qq.points}</label>
        <label class="grow">Comment to learner <input name="comment_${qq.id}" value="${attr(row.comment || '')}" maxlength="2000"></label></div>` : ''}</div>`;
  }).join('');
  page(res, { title: `Grade: ${t.title}`, active: 'grading', body: `
    <p><a href="/admin/grading">← Grading</a> · <a href="/admin/learners/${u.id}">${esc(u.name)}</a></p>
    <h1>${esc(t.title)} <span class="muted">· ${esc(u.name)}</span></h1>
    <p>Started ${fmtDate(a.started_at)} · submitted ${fmtDate(a.submitted_at) || 'not yet'} ${a.late ? badge('late', 'bad') : ''} · status ${esc(a.status.replace('_', ' '))}
      ${a.status === 'graded' ? ` · <strong>${a.score}/${a.max_score} (${pct(a.pct)})</strong> ${a.passed ? badge('passed', 'good') : badge('not passed', 'bad')}` : ''}</p>
    ${t.mentor_notes_md.trim() ? `<details class="mentor-notes"><summary>Test mentor notes</summary><div class="prose">${md(t.mentor_notes_md)}</div></details>` : ''}
    ${editable ? `<form method="post" action="/admin/attempts/${a.id}/grade">${csrfField(res)}${items}
      <section class="card"><h3>Overall</h3>
        <label>Feedback to learner (Markdown) <textarea name="feedback_md" rows="4" class="wide">${esc(a.feedback_md)}</textarea></label>
        <label class="opt"><input type="checkbox" name="auto_fail" value="1" ${a.auto_fail ? 'checked' : ''}> Automatic fail (voids the score)</label>
        <label>Reason <input name="auto_fail_reason" value="${attr(a.auto_fail_reason)}" class="wide" placeholder="e.g. pushed to main"></label>
        <button>Save grades</button></section></form>` : `${items}<p class="muted">The learner has not submitted yet.</p>`}
    <form method="post" action="/admin/attempts/${a.id}/delete" class="danger-zone">${csrfField(res)}
      <button class="link danger" data-confirm="Delete this attempt? This frees one attempt for the learner and cannot be undone.">Delete attempt (gives the learner an attempt back)</button></form>` });
});
r.post('/attempts/:id/grade', (req, res) => {
  const a = q.get('SELECT * FROM attempts WHERE id = ?', req.params.id);
  if (!a || a.status === 'in_progress') return res.status(400).send('Attempt not submitted yet.');
  const order = J(a.question_order, { ids: [] });
  tx(() => {
    for (const id of order.ids) {
      const qq = q.get('SELECT * FROM questions WHERE id = ?', id);
      if (!qq) continue;
      const raw = req.body[`score_${id}`];
      q.run('INSERT OR IGNORE INTO answers (attempt_id, question_id) VALUES (?, ?)', a.id, id);
      const row = q.get('SELECT * FROM answers WHERE attempt_id = ? AND question_id = ?', a.id, id);
      let manual = raw === undefined || raw === '' ? null : Math.max(0, Math.min(qq.points, Number(raw)));
      if (manual !== null && !Number.isFinite(manual)) manual = null;
      if (manual !== null && qq.type !== 'long' && manual === row.auto_score) manual = null; // unchanged auto score stays automatic
      q.run('UPDATE answers SET manual_score = ?, comment = ? WHERE attempt_id = ? AND question_id = ?', manual, String(req.body[`comment_${id}`] || '').slice(0, 2000), a.id, id);
    }
    q.run("UPDATE attempts SET feedback_md = ?, auto_fail = ?, auto_fail_reason = ?, graded_by = ?, graded_at = datetime('now') WHERE id = ?",
      String(req.body.feedback_md || '').slice(0, 10000), req.body.auto_fail ? 1 : 0, String(req.body.auto_fail_reason || '').slice(0, 300), req.user.id, a.id);
  });
  const done = L.recompute(a.id);
  audit(req.user.id, 'graded', `attempt ${a.id} -> ${done.status} ${done.pct}%`);
  back(res, `/admin/attempts/${a.id}`, done.status === 'graded' ? `Saved. Final score ${pct(done.pct)}.` : 'Saved. Some written answers still need a score.');
});
r.post('/attempts/:id/delete', (req, res) => {
  const a = q.get('SELECT * FROM attempts WHERE id = ?', req.params.id);
  if (a) { q.run('DELETE FROM attempts WHERE id = ?', a.id); audit(req.user.id, 'attempt_deleted', `attempt ${a.id} user ${a.user_id}`); }
  back(res, a ? `/admin/learners/${a.user_id}` : '/admin/grading', 'Attempt deleted.');
});

// ---------- Media ----------
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
const MAX_MB = Number(process.env.MAX_UPLOAD_MB || 500);
const ALLOWED = /^(image\/(png|jpeg|gif|webp|svg\+xml)|video\/(mp4|webm|ogg|quicktime)|audio\/(mpeg|ogg|wav|webm|mp4)|application\/pdf)$/;
const upload = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (req, file, cb) => cb(null, crypto.randomBytes(12).toString('hex') + path.extname(file.originalname).toLowerCase().replace(/[^.\w]/g, '').slice(0, 10)),
  }),
  limits: { fileSize: MAX_MB * 1024 * 1024 },
  fileFilter: (req, file, cb) => cb(null, ALLOWED.test(file.mimetype)),
});
function snippet(m) {
  const url = `/media/${m.id}/${encodeURIComponent(m.original_name)}`;
  if (m.mime.startsWith('image/')) return `![${m.alt || m.original_name}](${url})`;
  if (m.mime.startsWith('video/')) return `::video[${url}](${m.alt || m.original_name})`;
  if (m.mime.startsWith('audio/')) return `::audio[${url}](${m.alt || m.original_name})`;
  return `[${m.original_name}](${url})`;
}
r.get('/media', (req, res) => {
  const items = q.all('SELECT * FROM media ORDER BY id DESC');
  page(res, { title: 'Media', active: 'media', body: `<h1>Media library</h1>
    <form method="post" action="/admin/media?_csrf=${attr(res.locals.csrf)}" enctype="multipart/form-data" class="card">
      <label>Upload images, video, audio or PDF (up to ${MAX_MB} MB each) <input type="file" name="files" multiple required accept="image/*,video/*,audio/*,application/pdf"></label>
      <label>Description / alt text (used as the caption) <input name="alt" maxlength="200" class="wide"></label>
      <button>Upload</button></form>
    <section class="prose"><p>To put media in a lesson, copy its snippet into the lesson text. You can also embed hosted video: <code>::youtube[VIDEO_ID](Caption)</code> or <code>::vimeo[ID](Caption)</code>. To mark a spot for media you have not made yet: <code>::placeholder[Video: title](what it should show)</code>.</p>
    <p class="muted">Videos stream with seeking. MP4 (H.264) plays in every browser. Use a reverse proxy if you need files larger than ${MAX_MB} MB (set MAX_UPLOAD_MB).</p></section>
    <div class="media-grid">${items.map((m) => `<div class="media-item">
      ${m.mime.startsWith('image/') ? `<img src="/media/${m.id}/${encodeURIComponent(m.original_name)}" alt="${attr(m.alt)}" loading="lazy">`
        : m.mime.startsWith('video/') ? `<video src="/media/${m.id}/${encodeURIComponent(m.original_name)}" preload="metadata" controls></video>` : `<div class="file">${esc(m.mime)}</div>`}
      <div><strong>${esc(m.original_name)}</strong> <span class="muted">${(m.size / 1048576).toFixed(1)} MB</span></div>
      <input readonly class="wide snippet" value="${attr(snippet(m))}">
      <form method="post" action="/admin/media/${m.id}/delete" class="inline">${csrfField(res)}<button class="link danger" data-confirm="Delete this file? Lessons that use it will show a broken link.">Delete</button></form>
    </div>`).join('') || '<p class="muted">No uploads yet.</p>'}</div>` });
});
r.post('/media', (req, res, next) => {
  // multipart bodies are parsed by multer, so the CSRF token travels in the query string
  if (req.query._csrf !== req.csrf) return res.status(403).send('Form expired. Reload and try again.');
  upload.array('files', 20)(req, res, (err) => {
    if (err) return back(res, '/admin/media', err.code === 'LIMIT_FILE_SIZE' ? `File too large (limit ${MAX_MB} MB).` : 'Upload failed.', true);
    const files = req.files || [];
    if (!files.length) return back(res, '/admin/media', 'No supported files received. Allowed: images, MP4/WebM video, audio, PDF.', true);
    for (const f of files) {
      q.run('INSERT INTO media (stored_name, original_name, mime, size, alt, uploaded_by) VALUES (?, ?, ?, ?, ?, ?)',
        f.filename, f.originalname.replace(/[^\w.\- ]/g, '_').slice(0, 120), f.mimetype, f.size, String(req.body.alt || '').slice(0, 200), req.user.id);
    }
    audit(req.user.id, 'media_upload', files.map((f) => f.originalname).join(', '));
    back(res, '/admin/media', `Uploaded ${files.length} file${files.length > 1 ? 's' : ''}.`);
  });
});
r.post('/media/:id/delete', (req, res) => {
  const m = q.get('SELECT * FROM media WHERE id = ?', req.params.id);
  if (m) {
    fs.rm(path.join(UPLOAD_DIR, path.basename(m.stored_name)), { force: true }, () => {});
    q.run('DELETE FROM media WHERE id = ?', m.id);
  }
  back(res, '/admin/media', 'Deleted.');
});

// ---------- Users (admin only) ----------
r.get('/users', A.requireAdmin, (req, res) => {
  const users = q.all('SELECT * FROM users ORDER BY role, name');
  page(res, { title: 'Users', active: 'users', body: `<h1>Users</h1>
    <form method="post" action="/admin/users" class="card inline-form">${csrfField(res)}
      <label>Name <input name="name" required maxlength="100"></label>
      <label>Email <input name="email" type="email" required maxlength="200"></label>
      <label>Role <select name="role"><option value="learner">Learner</option><option value="mentor">Mentor</option><option value="admin">Admin</option></select></label>
      <button>Add user</button></form>
    <p class="muted">New users get a one-time password to give them in person. They must change it on first sign-in. There is no email sending, so passwords are reset here.</p>
    <table><thead><tr><th>Name</th><th>Role</th><th>Status</th><th>Last sign-in</th></tr></thead><tbody>
    ${users.map((u) => `<tr><td><a href="/admin/users/${u.id}">${esc(u.name)}</a><div class="muted">${esc(u.email)}</div></td><td>${esc(u.role)}</td>
      <td>${u.active ? badge('active', 'good') : badge('disabled')} ${u.must_change_pw ? badge('temp password', 'warn') : ''}</td><td>${fmtDate(u.last_login_at) || 'never'}</td></tr>`).join('')}
    </tbody></table>` });
});
function showTemp(res, u, pw, verb) {
  page(res, { title: 'One-time password', active: 'users', body: `<section class="card narrow"><h1>${esc(verb)}</h1>
    <p>Give <strong>${esc(u.name)}</strong> these sign-in details. The password is shown only once.</p>
    <p>Email: <code>${esc(u.email)}</code><br>One-time password: <code class="big">${esc(pw)}</code></p>
    <p><a class="btn" href="/admin/users">Done</a></p></section>` });
}
r.post('/users', A.requireAdmin, (req, res) => {
  const { name, email, role } = req.body;
  if (!name || !email || !['admin', 'mentor', 'learner'].includes(role)) return back(res, '/admin/users', 'Fill in every field.', true);
  if (q.get('SELECT id FROM users WHERE email = ?', email.trim())) return back(res, '/admin/users', 'That email already has an account.', true);
  const pw = A.tempPassword();
  const info = q.run('INSERT INTO users (email, name, password_hash, role, must_change_pw) VALUES (?, ?, ?, ?, 1)', email.trim(), name.trim(), A.hashPassword(pw), role);
  audit(req.user.id, 'user_created', `${email} (${role})`);
  showTemp(res, q.get('SELECT * FROM users WHERE id = ?', info.lastInsertRowid), pw, 'User created');
});
r.get('/users/:id', A.requireAdmin, (req, res) => {
  const u = q.get('SELECT * FROM users WHERE id = ?', req.params.id);
  if (!u) return res.status(404).send('Not found');
  page(res, { title: u.name, active: 'users', body: `<p><a href="/admin/users">← Users</a></p><h1>${esc(u.name)}</h1>
    <form method="post" action="/admin/users/${u.id}" class="card narrow">${csrfField(res)}
      <label>Name <input name="name" value="${attr(u.name)}" required></label>
      <label>Email <input name="email" type="email" value="${attr(u.email)}" required></label>
      <label>Role <select name="role">${['learner', 'mentor', 'admin'].map((x) => `<option ${u.role === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
      <label class="opt"><input type="checkbox" name="active" value="1" ${u.active ? 'checked' : ''}> Active (can sign in)</label>
      <button>Save</button></form>
    <div class="card narrow">
      <form method="post" action="/admin/users/${u.id}/reset" class="inline">${csrfField(res)}<button data-confirm="Make a new one-time password? The old password stops working.">Reset password</button></form>
      <form method="post" action="/admin/users/${u.id}/delete" class="inline">${csrfField(res)}<button class="danger" data-confirm="Delete ${attr(u.name)} and all their progress and attempts? This cannot be undone. Disabling keeps history.">Delete user</button></form>
    </div>` });
});
r.post('/users/:id', A.requireAdmin, (req, res) => {
  const u = q.get('SELECT * FROM users WHERE id = ?', req.params.id);
  if (!u) return res.status(404).send('Not found');
  const role = ['learner', 'mentor', 'admin'].includes(req.body.role) ? req.body.role : u.role;
  const active = req.body.active ? 1 : 0;
  if (u.id === req.user.id && (role !== 'admin' || !active)) return back(res, `/admin/users/${u.id}`, 'You cannot remove your own admin access.', true);
  try {
    q.run('UPDATE users SET name = ?, email = ?, role = ?, active = ? WHERE id = ?', String(req.body.name).trim(), String(req.body.email).trim(), role, active, u.id);
  } catch { return back(res, `/admin/users/${u.id}`, 'That email is already used.', true); }
  if (!active) q.run('DELETE FROM sessions WHERE user_id = ?', u.id);
  audit(req.user.id, 'user_updated', `${u.email} role=${role} active=${active}`);
  back(res, '/admin/users', 'Saved.');
});
r.post('/users/:id/reset', A.requireAdmin, (req, res) => {
  const u = q.get('SELECT * FROM users WHERE id = ?', req.params.id);
  if (!u) return res.status(404).send('Not found');
  const pw = A.tempPassword();
  q.run('UPDATE users SET password_hash = ?, must_change_pw = 1 WHERE id = ?', A.hashPassword(pw), u.id);
  q.run('DELETE FROM sessions WHERE user_id = ?', u.id);
  audit(req.user.id, 'password_reset', u.email);
  showTemp(res, u, pw, 'Password reset');
});
r.post('/users/:id/delete', A.requireAdmin, (req, res) => {
  if (Number(req.params.id) === req.user.id) return back(res, '/admin/users', 'You cannot delete yourself.', true);
  const u = q.get('SELECT * FROM users WHERE id = ?', req.params.id);
  if (u) { q.run('DELETE FROM users WHERE id = ?', u.id); audit(req.user.id, 'user_deleted', u.email); }
  back(res, '/admin/users', 'User deleted.');
});

// ---------- Settings and backup (admin only) ----------
r.get('/settings', A.requireAdmin, (req, res) => {
  const log = q.all('SELECT l.*, u.name FROM audit_log l LEFT JOIN users u ON u.id = l.user_id ORDER BY l.id DESC LIMIT 100');
  page(res, { title: 'Settings', active: 'settings', body: `<h1>Settings</h1>
    <form method="post" action="/admin/settings" class="card narrow">${csrfField(res)}
      <label>Site name <input name="site_name" value="${attr(setting('site_name', 'TrainHub'))}" maxlength="60"></label>
      <button>Save</button></form>
    <section class="card narrow"><h2>Backup</h2><p>Downloads a consistent copy of the database (accounts, courses, progress, grades). Uploaded media lives in the <code>uploads</code> folder of the data volume; back that up separately.</p>
      <form method="post" action="/admin/backup">${csrfField(res)}<button>Download database backup</button></form></section>
    <section><h2>Audit log (last 100)</h2><table><thead><tr><th>When</th><th>Who</th><th>Action</th><th>Detail</th></tr></thead><tbody>
      ${log.map((l) => `<tr><td>${fmtDate(l.created_at)}</td><td>${esc(l.name || '')}</td><td>${esc(l.action)}</td><td class="muted">${esc(l.detail)}</td></tr>`).join('')}</tbody></table></section>` });
});
r.post('/settings', A.requireAdmin, (req, res) => {
  setSetting('site_name', String(req.body.site_name || 'TrainHub').slice(0, 60));
  back(res, '/admin/settings', 'Saved.');
});
r.post('/backup', A.requireAdmin, (req, res) => {
  const file = path.join(DATA_DIR, `backup-${Date.now()}.db`);
  require('../db').db.exec(`VACUUM INTO '${file.replace(/'/g, "''")}'`);
  audit(req.user.id, 'backup_downloaded');
  res.download(file, `trainhub-backup-${new Date().toISOString().slice(0, 10)}.db`, () => fs.rm(file, { force: true }, () => {}));
});

module.exports = r;
