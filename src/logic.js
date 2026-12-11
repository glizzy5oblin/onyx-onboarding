'use strict';
const crypto = require('node:crypto');
const { q, tx } = require('./db');

const isStaff = (u) => u && (u.role === 'admin' || u.role === 'mentor');
const J = (s, fallback) => { try { return JSON.parse(s); } catch { return fallback; } };

// ---------- Access ----------
function courseAssignment(userId, courseId) {
  return q.get("SELECT * FROM assignments WHERE user_id = ? AND item_type = 'course' AND item_id = ?", userId, courseId);
}
function testAssignment(userId, testId) {
  return q.get("SELECT * FROM assignments WHERE user_id = ? AND item_type = 'test' AND item_id = ?", userId, testId);
}
function canViewCourse(user, course) {
  if (!course) return false;
  if (isStaff(user)) return true;
  return !!course.published && !!courseAssignment(user.id, course.id);
}
function canTakeTest(user, test) {
  if (!test) return false;
  if (isStaff(user)) return true;
  if (!test.published) return false;
  if (testAssignment(user.id, test.id)) return true;
  if (test.availability === 'with_course' && test.course_id) {
    const c = q.get('SELECT * FROM courses WHERE id = ?', test.course_id);
    return canViewCourse(user, c);
  }
  return false;
}

// Tests a learner can see for a course: open-with-course ones plus any assigned directly.
function visibleTests(user, courseId) {
  const tests = q.all('SELECT * FROM tests WHERE course_id = ? ORDER BY position, id', courseId);
  if (isStaff(user)) return tests;
  return tests.filter((t) => canTakeTest(user, t));
}

// ---------- Progress ----------
function lessonState(userId, lesson) {
  const p = q.get('SELECT * FROM lesson_progress WHERE user_id = ? AND lesson_id = ?', userId, lesson.id);
  if (!p) return 'todo';
  if (lesson.requires_signoff && !p.signed_off_at) return 'awaiting_signoff';
  return 'done';
}

// ---------- Lesson order ----------
// Learners take a course's lessons in order. A lesson counts as finished once every practice terminal in it
// (one with tasks) has been completed, or, for a lesson without one, once the learner marks it complete.
// A mentor's sign-off also finishes a lesson.
// The next lesson unlocks when the one before it is finished. Staff can open everything.
function lessonTerminals(lesson) {
  // Indexes of the terminals that have tasks, counted over every terminal on the page (as the browser does).
  const { parseTerminalBlocks } = require('./render');
  return parseTerminalBlocks(lesson.body_md).map((t, i) => (t.tasks.length ? i : -1)).filter((i) => i >= 0);
}
function terminalsDone(userId, lessonId) {
  return new Set(q.all('SELECT idx FROM terminal_progress WHERE user_id = ? AND lesson_id = ?', userId, lessonId).map((r) => r.idx));
}
function lessonFinished(userId, lesson) {
  const p = q.get('SELECT * FROM lesson_progress WHERE user_id = ? AND lesson_id = ?', userId, lesson.id);
  // A mentor's sign-off always counts, so a mentor can unblock a learner who is stuck.
  if (p && p.signed_off_at) return true;
  const needed = lessonTerminals(lesson);
  if (needed.length) { const done = terminalsDone(userId, lesson.id); return needed.every((i) => done.has(i)); }
  return !!p;
}
// [{ lesson, finished, unlocked }] in course order.
function lessonGates(user, courseId) {
  const lessons = q.all('SELECT * FROM lessons WHERE course_id = ? ORDER BY position, id', courseId);
  let open = true;
  return lessons.map((lesson) => {
    const finished = lessonFinished(user.id, lesson);
    const unlocked = isStaff(user) || open;
    open = open && finished;
    return { lesson, finished, unlocked };
  });
}

function bestAttempt(userId, testId) {
  return q.get(
    `SELECT * FROM attempts WHERE user_id = ? AND test_id = ? AND status = 'graded'
     ORDER BY passed DESC, pct DESC, id DESC LIMIT 1`, userId, testId);
}

function courseProgress(userId, courseId) {
  const course = q.get('SELECT * FROM courses WHERE id = ?', courseId);
  const lessons = q.all('SELECT id, requires_signoff FROM lessons WHERE course_id = ?', courseId);
  const prog = new Map(q.all(
    'SELECT lp.* FROM lesson_progress lp JOIN lessons l ON l.id = lp.lesson_id WHERE lp.user_id = ? AND l.course_id = ?',
    userId, courseId).map((r) => [r.lesson_id, r]));
  let done = 0, awaiting = 0, labs = 0, labsDone = 0;
  for (const l of lessons) {
    const p = prog.get(l.id);
    if (l.requires_signoff) labs += 1;
    if (!p) continue;
    if (l.requires_signoff && !p.signed_off_at) { awaiting += 1; continue; }
    done += 1;
    if (l.requires_signoff) labsDone += 1;
  }
  const tests = q.all('SELECT * FROM tests WHERE course_id = ? AND published = 1 ORDER BY position, id', courseId);
  const testRows = tests.map((t) => {
    const best = bestAttempt(userId, t.id);
    const pending = q.get("SELECT COUNT(*) n FROM attempts WHERE user_id = ? AND test_id = ? AND status = 'submitted'", userId, t.id).n;
    return { test: t, best, pending };
  });
  const testsPassed = testRows.filter((r) => r.best && r.best.passed).length;
  // Lessons and tests are assigned separately, so course completion counts lessons only.
  const completion = lessons.length ? (done / lessons.length) * 100 : 0;

  // Weighted grade: each weighted test's best %, plus labs signed off, scaled to the weights in use.
  let wSum = 0, wScore = 0;
  const anyGraded = testRows.some((r) => r.best && r.test.weight > 0) || labsDone > 0;
  for (const r of testRows) {
    if (r.test.weight > 0) { wSum += r.test.weight; wScore += r.test.weight * (r.best ? r.best.pct : 0); }
  }
  if (course && course.labs_weight > 0 && labs > 0) { wSum += course.labs_weight; wScore += course.labs_weight * (labsDone / labs) * 100; }
  const grade = wSum > 0 && anyGraded ? wScore / wSum : null;
  const autoFail = testRows.some((r) => r.best && r.best.auto_fail);
  return { lessonsTotal: lessons.length, lessonsDone: done, awaiting, labs, labsDone, tests: testRows, testsPassed, completion, grade, autoFail };
}

// ---------- Attempts ----------
function attemptsUsed(userId, testId) {
  return q.get('SELECT COUNT(*) n FROM attempts WHERE user_id = ? AND test_id = ?', userId, testId).n;
}
function attemptsLeft(user, test) {
  if (!test.max_attempts) return Infinity;
  return Math.max(0, test.max_attempts - attemptsUsed(user.id, test.id));
}
function shuffled(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
}

function startAttempt(user, test) {
  const open = q.get("SELECT * FROM attempts WHERE user_id = ? AND test_id = ? AND status = 'in_progress'", user.id, test.id);
  if (open) return { attempt: open };
  if (attemptsLeft(user, test) <= 0) return { error: 'No attempts left on this test. Ask your mentor if you need another.' };
  const qs = q.all('SELECT id, type, options_json FROM questions WHERE test_id = ? ORDER BY position, id', test.id);
  if (!qs.length) return { error: 'This test has no questions yet.' };
  const ids = test.shuffle ? shuffled(qs.map((x) => x.id)) : qs.map((x) => x.id);
  const perms = {};
  for (const x of qs) {
    const n = J(x.options_json, []).length;
    const base = [...Array(n).keys()];
    if (x.type === 'order') perms[x.id] = shuffled(base);
    else if (test.shuffle && (x.type === 'single' || x.type === 'multi')) perms[x.id] = shuffled(base);
  }
  const deadline = test.time_limit_min > 0 ? new Date(Date.now() + test.time_limit_min * 60e3).toISOString() : null;
  const r = q.run('INSERT INTO attempts (test_id, user_id, question_order, deadline_at, started_at) VALUES (?, ?, ?, ?, ?)',
    test.id, user.id, JSON.stringify({ ids, perms }), deadline, new Date().toISOString());
  return { attempt: q.get('SELECT * FROM attempts WHERE id = ?', r.lastInsertRowid) };
}

// Turn submitted form fields into stored responses. Field names: q_<id> (and q_<id>_<k> for order ranks).
function responsesFromForm(attempt, body) {
  const { ids, perms } = J(attempt.question_order, { ids: [], perms: {} });
  const qs = new Map(q.all(`SELECT * FROM questions WHERE id IN (${ids.map(() => '?').join(',') || 'NULL'})`, ...ids).map((x) => [x.id, x]));
  const out = {};
  for (const id of ids) {
    const qq = qs.get(id);
    if (!qq) continue;
    const key = `q_${id}`;
    let v = body[key];
    switch (qq.type) {
      case 'single': out[id] = v === undefined || v === '' ? null : Number(v); break;
      case 'multi': out[id] = (Array.isArray(v) ? v : v === undefined ? [] : [v]).map(Number).sort((a, b) => a - b); break;
      case 'truefalse': out[id] = v === 'true' ? true : v === 'false' ? false : null; break;
      case 'numeric': out[id] = v === undefined || v === '' ? null : String(v).slice(0, 100); break;
      case 'terminal': continue; // saved separately, as lab state (see saveLab)
      case 'order': {
        const perm = perms[id] || [];
        // rank chosen for each displayed item k; build the learner's sequence of original indices
        const ranks = perm.map((orig, k) => ({ orig, rank: Number(body[`${key}_${k}`]) || 0 }));
        out[id] = ranks.some((r) => !r.rank) ? null : ranks.sort((a, b) => a.rank - b.rank).map((r) => r.orig);
        break;
      }
      default: out[id] = v === undefined ? null : String(v).slice(0, 20000);
    }
  }
  return out;
}

function saveResponses(attempt, responses) {
  tx(() => {
    for (const [qid, resp] of Object.entries(responses)) {
      q.run(`INSERT INTO answers (attempt_id, question_id, response_json) VALUES (?, ?, ?)
             ON CONFLICT(attempt_id, question_id) DO UPDATE SET response_json = excluded.response_json`,
        attempt.id, Number(qid), JSON.stringify(resp));
    }
  });
}

const norm = (s, cs) => {
  let t = String(s ?? '').trim().replace(/^`+|`+$/g, '').replace(/\s+/g, ' ').replace(/[.;]+$/, '');
  return cs ? t : t.toLowerCase();
};

// Returns points earned, or null when a person must grade it.
function autoScore(question, response) {
  const ans = J(question.answer_json, null);
  const pts = question.points;
  if (response === null || response === undefined) return question.type === 'long' ? null : 0;
  switch (question.type) {
    case 'single': return response === ans ? pts : 0;
    case 'truefalse': return response === ans ? pts : 0;
    case 'multi': {
      const want = (ans || []).slice().sort((a, b) => a - b);
      return JSON.stringify(want) === JSON.stringify(response) ? pts : 0;
    }
    case 'short': {
      const a = ans || {};
      const accepted = a.accepted || [];
      if (a.regex) return accepted.some((p) => { try { return new RegExp(p, a.case_sensitive ? '' : 'i').test(String(response).trim()); } catch { return false; } }) ? pts : 0;
      return accepted.some((x) => norm(x, a.case_sensitive) === norm(response, a.case_sensitive)) ? pts : 0;
    }
    case 'numeric': {
      const v = Number(String(response).replace(',', '.'));
      if (!Number.isFinite(v) || !ans) return 0;
      return Math.abs(v - Number(ans.value)) <= Number(ans.tolerance || 0) ? pts : 0;
    }
    case 'terminal': {
      // Partial credit: the share of the lab's tasks finished, as replayed by the server at submission.
      if (!response || !response.total) return 0;
      return Math.round((Math.min(response.done, response.total) / response.total) * pts * 100) / 100;
    }
    case 'order': {
      if (!Array.isArray(response)) return 0;
      const right = response.filter((orig, i) => orig === i).length;
      return Math.round((right / response.length) * pts * 100) / 100;
    }
    default: return null;
  }
}

function recompute(attemptId) {
  const a = q.get('SELECT * FROM attempts WHERE id = ?', attemptId);
  const test = q.get('SELECT * FROM tests WHERE id = ?', a.test_id);
  const { ids } = J(a.question_order, { ids: [] });
  let score = 0, max = 0, needsGrading = false;
  for (const id of ids) {
    const qq = q.get('SELECT * FROM questions WHERE id = ?', id);
    if (!qq) continue;
    max += qq.points;
    const ansRow = q.get('SELECT * FROM answers WHERE attempt_id = ? AND question_id = ?', a.id, id);
    const s = ansRow && ansRow.manual_score !== null ? ansRow.manual_score : ansRow ? ansRow.auto_score : (qq.type === 'long' ? null : 0);
    if (s === null || s === undefined) needsGrading = true; else score += s;
  }
  const pctV = max > 0 ? (score / max) * 100 : 0;
  const status = a.status === 'in_progress' ? 'in_progress' : needsGrading ? 'submitted' : 'graded';
  const passed = status === 'graded' ? (pctV >= test.pass_pct && !a.auto_fail ? 1 : 0) : null;
  q.run('UPDATE attempts SET score = ?, max_score = ?, pct = ?, status = ?, passed = ? WHERE id = ?',
    Math.round(score * 100) / 100, max, Math.round(pctV * 10) / 10, status, passed, a.id);
  return q.get('SELECT * FROM attempts WHERE id = ?', a.id);
}

function submitAttempt(attempt) {
  const late = attempt.deadline_at && Date.now() > new Date(attempt.deadline_at).getTime() + 60e3 ? 1 : 0;
  tx(() => {
    const { ids } = J(attempt.question_order, { ids: [] });
    for (const id of ids) {
      const qq = q.get('SELECT * FROM questions WHERE id = ?', id);
      if (!qq) continue;
      q.run('INSERT OR IGNORE INTO answers (attempt_id, question_id) VALUES (?, ?)', attempt.id, id);
      if (qq.type === 'terminal') {
        q.run('UPDATE answers SET response_json = ? WHERE attempt_id = ? AND question_id = ?', JSON.stringify(labResult(attempt, qq)), attempt.id, id);
      }
      const row = q.get('SELECT response_json FROM answers WHERE attempt_id = ? AND question_id = ?', attempt.id, id);
      q.run('UPDATE answers SET auto_score = ? WHERE attempt_id = ? AND question_id = ?', autoScore(qq, J(row.response_json, null)), attempt.id, id);
    }
    q.run("UPDATE attempts SET status = 'submitted', submitted_at = ?, late = ? WHERE id = ?", new Date().toISOString(), late, attempt.id);
    // The lab work now lives in the answer; the temporary lab state is no longer needed.
    q.run('DELETE FROM lab_states WHERE attempt_id = ?', attempt.id);
  });
  return recompute(attempt.id);
}

// Finish attempts whose timer ran out (plus a minute of grace) with whatever was saved.
function expireOverdue() {
  const rows = q.all("SELECT * FROM attempts WHERE status = 'in_progress' AND deadline_at IS NOT NULL AND deadline_at < ?",
    new Date(Date.now() - 2 * 60e3).toISOString());
  rows.forEach(submitAttempt);
  return rows.length;
}

// ---------- Terminal questions: temporary lab state ----------
// A terminal question's lab is the :::terminal block stored in its answer_json ({ block }).
// While an attempt is open, the learner's inputs are saved in lab_states so the lab can be continued later
// (another day, another browser). That state is deleted LAB_STATE_DAYS after the lab was started if the
// test has not been submitted by then; submitting moves the result into the answer and deletes it.
const LAB_DAYS = Math.max(0.001, Number(process.env.LAB_STATE_DAYS) || 7);
const labCfgCache = new Map();
function labConfig(question) {
  const block = (J(question.answer_json, null) || {}).block || '';
  if (!labCfgCache.has(block)) {
    if (labCfgCache.size > 200) labCfgCache.clear();
    labCfgCache.set(block, require('./render').parseTerminalBlocks(block)[0] || null);
  }
  return labCfgCache.get(block);
}
const sim = () => require('../public/gitsim');
const nowIso = () => new Date().toISOString();

// Replay saved inputs as far as they go. Never throws.
function replayLab(cfg, log) {
  const total = (cfg && cfg.tasks || []).length;
  if (!cfg) return { done: 0, total };
  try { return { done: sim().replayExercise(cfg, log || []).done, total }; } catch (e) {
    // A log that stops replaying midway still earns the tasks finished before that point.
    return { done: sim().verifyExercise(cfg, log || []).done, total, error: e.message };
  }
}

// Wipe lab state past its expiry (and leftovers). Keeps a marker row so the learner can be told why.
function purgeLabStates() {
  const now = nowIso();
  const n = q.run(`UPDATE lab_states SET log_json = NULL, screen = NULL, hist_json = NULL, expired_at = ?
    WHERE expired_at IS NULL AND expires_at < ?`, now, now).changes;
  q.run("DELETE FROM lab_states WHERE attempt_id IN (SELECT id FROM attempts WHERE status != 'in_progress')");
  q.run('DELETE FROM lab_states WHERE expired_at IS NOT NULL AND expired_at < ?', new Date(Date.now() - 30 * 864e5).toISOString());
  return Number(n);
}
function getLab(attemptId, questionId) {
  const row = q.get('SELECT * FROM lab_states WHERE attempt_id = ? AND question_id = ?', attemptId, questionId);
  if (row && !row.expired_at && row.expires_at < nowIso()) { purgeLabStates(); return getLab(attemptId, questionId); }
  return row || null;
}

// Save the learner's lab. body: { run, log, hist, screen } or { run, reset: true }.
// run is the started_at of the lab the browser is working on (null for a fresh lab), so a tab left open
// past the expiry, or a second tab, cannot bring old work back. Returns { status, json }.
function saveLab(attempt, question, body) {
  const row = getLab(attempt.id, question.id);
  const live = row && !row.expired_at ? row : null;
  const run = body.run || null;
  if (live ? run !== live.started_at : run !== null) {
    return { status: 409, json: { ok: false, expired: !!(row && row.expired_at), error: row && row.expired_at
      ? 'Your saved lab work was deleted because it was started over a week ago. The lab starts again.'
      : 'This lab was changed in another tab or window. Reload the page to continue from the latest save.' } };
  }
  if (body.reset) {
    q.run('DELETE FROM lab_states WHERE attempt_id = ? AND question_id = ?', attempt.id, question.id);
    return { status: 200, json: { ok: true, run: null } };
  }
  const cfg = labConfig(question);
  if (!cfg) return { status: 422, json: { ok: false, error: 'This question has no valid lab.' } };
  const log = body.log;
  if (!Array.isArray(log)) return { status: 400, json: { ok: false, error: 'Bad request.' } };
  try { sim().replayExercise(cfg, log); } catch (e) {
    return { status: 422, json: { ok: false, error: `The lab could not be replayed: ${e.message}` } };
  }
  const r = replayLab(cfg, log);
  const hist = Array.isArray(body.hist) ? body.hist.slice(-200).map((h) => String(h).slice(0, 4000)) : [];
  const screen = typeof body.screen === 'string' ? body.screen.slice(0, 1_000_000) : '';
  const now = nowIso();
  if (live) {
    q.run('UPDATE lab_states SET log_json = ?, hist_json = ?, screen = ?, updated_at = ? WHERE attempt_id = ? AND question_id = ?',
      JSON.stringify(log), JSON.stringify(hist), screen, now, attempt.id, question.id);
    return { status: 200, json: { ok: true, run: live.started_at, expiresAt: live.expires_at, done: r.done, total: r.total } };
  }
  const expires = new Date(Date.now() + LAB_DAYS * 864e5).toISOString();
  q.run(`INSERT INTO lab_states (attempt_id, question_id, log_json, hist_json, screen, started_at, updated_at, expires_at, expired_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL)
    ON CONFLICT(attempt_id, question_id) DO UPDATE SET log_json = excluded.log_json, hist_json = excluded.hist_json, screen = excluded.screen,
      started_at = excluded.started_at, updated_at = excluded.updated_at, expires_at = excluded.expires_at, expired_at = NULL`,
  attempt.id, question.id, JSON.stringify(log), JSON.stringify(hist), screen, now, now, expires);
  return { status: 200, json: { ok: true, run: now, expiresAt: expires, done: r.done, total: r.total } };
}

// What gets stored as the answer when the attempt is submitted.
function labResult(attempt, question) {
  const row = getLab(attempt.id, question.id);
  const log = row && row.log_json ? J(row.log_json, []) : [];
  const r = replayLab(labConfig(question), log);
  return { done: r.done, total: r.total, log, ...(row && row.expired_at ? { expired: true } : {}) };
}

// Whether the learner may now see correct answers for this attempt.
function canSeeAnswers(user, test, attempt) {
  if (isStaff(user)) return true;
  if (test.feedback !== 'answers' || attempt.status !== 'graded') return false;
  return !!attempt.passed || attemptsLeft(user, test) <= 0;
}

module.exports = { lessonTerminals, terminalsDone, lessonFinished, lessonGates,
  isStaff, J, canViewCourse, canTakeTest, visibleTests, courseAssignment, testAssignment, lessonState, courseProgress,
  bestAttempt, attemptsLeft, attemptsUsed, startAttempt, responsesFromForm, saveResponses, submitAttempt, recompute,
  autoScore, expireOverdue, canSeeAnswers, LAB_DAYS, labConfig, getLab, saveLab, purgeLabStates, labResult,
};
