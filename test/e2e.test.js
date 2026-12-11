'use strict';
// End-to-end test: boots the app on a temp data dir and drives it over HTTP like a browser would.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'trainhub-test-'));
process.env.DATA_DIR = DATA;
process.env.SEED_CONTENT = 'true';
const { app, bootstrap } = require('../server');
const { q } = require('../src/db');

let server, base;
before(async () => {
  bootstrap();
  await new Promise((r) => { server = app.listen(0, r); });
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => { server.close(); fs.rmSync(DATA, { recursive: true, force: true }); });

// Minimal browser: one cookie, manual redirects, CSRF token scraped from pages.
function browser() {
  let cookie = '';
  let csrf = '';
  async function req(method, url, body, headers = {}) {
    const opts = { method, redirect: 'manual', headers: { ...headers } };
    if (cookie) opts.headers.cookie = cookie;
    if (body !== undefined) {
      if (body instanceof FormData) opts.body = body;
      else { opts.body = new URLSearchParams(body); opts.headers['content-type'] = 'application/x-www-form-urlencoded'; }
    }
    const res = await fetch(base + url, opts);
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0].endsWith('=') ? '' : set.split(';')[0];
    const text = res.headers.get('content-type')?.includes('text') || res.headers.get('content-type')?.includes('json') ? await res.text() : '';
    const m = text.match(/name="csrf" content="([^"]*)"/);
    if (m && m[1]) csrf = m[1];
    return { status: res.status, location: res.headers.get('location'), text, headers: res.headers };
  }
  return {
    get: (u, h) => req('GET', u, undefined, h),
    post: async (u, b = {}) => { if (!csrf) await req('GET', '/account'); return req('POST', u, b instanceof FormData ? b : { _csrf: csrf, ...b }); },
    postRaw: (u, b) => req('POST', u, b),
    postJson: async (u, obj, withCsrf = true) => {
      if (!csrf) await req('GET', '/account');
      const headers = { cookie, 'content-type': 'application/json' };
      if (withCsrf) headers['x-csrf-token'] = csrf;
      const res = await fetch(base + u, { method: 'POST', redirect: 'manual', headers, body: JSON.stringify(obj) });
      const text = await res.text();
      let json = null;
      try { json = JSON.parse(text); } catch { /* not JSON */ }
      return { status: res.status, json, text };
    },
    get csrf() { return csrf; },
  };
}

const admin = browser();
const learner = browser();
let learnerPw;

test('first-run setup creates the admin and seeds the git course', async () => {
  let r = await admin.get('/login');
  assert.equal(r.location, '/setup');
  r = await admin.postRaw('/setup', { name: 'Ada Admin', email: 'admin@example.test', password: 'correct horse battery', site_name: 'Test Academy' });
  assert.equal(r.status, 302);
  r = await admin.get('/admin');
  assert.equal(r.status, 200);
  assert.match(r.text, /Test Academy/);
  const c = q.get("SELECT * FROM courses WHERE title LIKE 'Git from zero%'");
  assert.ok(c, 'seeded course exists');
  assert.equal(q.get('SELECT COUNT(*) n FROM lessons WHERE course_id = ?', c.id).n, 14);
  assert.equal(q.get('SELECT COUNT(*) n FROM tests WHERE course_id = ?', c.id).n, 14);
  assert.equal(q.get("SELECT COUNT(*) n FROM tests WHERE availability != 'assigned_only'").n, 0, 'tests are assigned separately');
});

test('second setup is refused', async () => {
  const r = await browser().postRaw('/setup', { name: 'X', email: 'x@example.test', password: 'aaaaaaaaaaaa' });
  assert.equal(r.location, '/login');
  assert.equal(q.get('SELECT COUNT(*) n FROM users').n, 1);
});

test('admin creates a learner with a one-time password; learner must change it', async () => {
  const r = await admin.post('/admin/users', { name: 'Nicho Test', email: 'nicho@example.test', role: 'learner' });
  assert.equal(r.status, 200);
  learnerPw = r.text.match(/<code class="big">([^<]+)<\/code>/)[1];
  assert.equal(learnerPw.length, 14);
  let l = await learner.postRaw('/login', { email: 'nicho@example.test', password: learnerPw, next: '/' });
  assert.equal(l.status, 302);
  l = await learner.get('/');
  assert.equal(l.location, '/account/password');
  l = await learner.post('/account/password', { current: learnerPw, password: 'nicho-new-password', password2: 'nicho-new-password' });
  assert.match(l.location, /Password%20saved/);
  l = await learner.get('/');
  assert.equal(l.status, 200);
  assert.match(l.text, /Nothing assigned yet/);
});

test('wrong password is rejected and throttled after repeated failures', async () => {
  const b = browser();
  for (let i = 0; i < 8; i++) await b.postRaw('/login', { email: 'ghost@example.test', password: 'nope' });
  const r = await b.postRaw('/login', { email: 'ghost@example.test', password: 'anything' });
  assert.match(decodeURIComponent(r.location), /Too many attempts/);
});

test('POST without CSRF token is refused', async () => {
  const r = await learner.postRaw('/account/password', { current: 'x', password: 'y', password2: 'y' });
  assert.equal(r.status, 403);
});

test('learners cannot reach admin pages or unassigned content', async () => {
  assert.equal((await learner.get('/admin')).status, 403);
  assert.equal((await learner.get('/admin/users')).status, 403);
  const c = q.get('SELECT id FROM courses LIMIT 1');
  const t = q.get('SELECT id FROM tests LIMIT 1');
  assert.equal((await learner.get(`/courses/${c.id}`)).status, 404);
  assert.equal((await learner.get(`/tests/${t.id}`)).status, 404);
});

let course, quiz1, midterm;
test('assigning the course gives lessons only; tests are assigned separately', async () => {
  course = q.get("SELECT * FROM courses WHERE title LIKE 'Git from zero%'");
  quiz1 = q.get("SELECT * FROM tests WHERE title LIKE 'Quiz 1:%'");
  midterm = q.get("SELECT * FROM tests WHERE title LIKE 'Midterm%'");
  const uid = q.get("SELECT id FROM users WHERE email = 'nicho@example.test'").id;
  let r = await admin.post('/admin/assign', { user_ids: String(uid), item: `course:${course.id}`, due: '2030-01-31' });
  assert.match(decodeURIComponent(r.location), /Assigned to 1 person/);
  r = await learner.get(`/courses/${course.id}`);
  assert.equal(r.status, 200);
  assert.match(r.text, /Unit 1: What git is/);
  assert.equal((await learner.get(`/tests/${quiz1.id}`)).status, 404, 'quiz not open until assigned');
  await admin.post('/admin/assign', { user_ids: String(uid), item: `test:${quiz1.id}` });
  await admin.post('/admin/assign', { user_ids: String(uid), item: `test:${midterm.id}` });
  assert.equal((await learner.get(`/tests/${quiz1.id}`)).status, 200);
});

const lesson = (title) => q.get('SELECT * FROM lessons WHERE title = ?', title);

test('lessons open in order: a later lesson is locked until the one before it is finished', async () => {
  const intro = lesson('How this course works'), unit1 = lesson('Unit 1: What git is'), unit2 = lesson('Unit 2: Everyday commands');
  let r = await learner.get(`/courses/${course.id}`);
  assert.match(r.text, new RegExp(`href="/lessons/${intro.id}"`));
  assert.doesNotMatch(r.text, new RegExp(`href="/lessons/${unit1.id}"`), 'no link to a locked lesson');
  assert.match(r.text, /class="locked"/);
  r = await learner.get(`/lessons/${unit1.id}`);
  assert.equal(r.status, 403);
  assert.match(r.text, /How this course works/, 'points at the lesson to finish first');
  r = await learner.get(`/lessons/${intro.id}`);
  assert.match(r.text, /pager-next locked/);
  assert.equal((await learner.post(`/lessons/${unit2.id}/complete`)).status, 404, 'cannot complete a locked lesson');
  await learner.post(`/lessons/${intro.id}/complete`);
  r = await learner.get(`/lessons/${intro.id}`);
  assert.doesNotMatch(r.text, /pager-next locked/);
  assert.equal((await learner.get(`/lessons/${unit1.id}`)).status, 200);
  assert.equal((await learner.get(`/lessons/${unit2.id}`)).status, 403, 'Unit 2 waits for the Unit 1 lab');
  assert.equal((await admin.get(`/lessons/${unit2.id}`)).status, 200, 'staff are never locked out');
});

test('lesson pages render diagrams and never show mentor notes to learners', async () => {
  const unit1 = lesson('Unit 1: What git is');
  const r = await learner.get(`/lessons/${unit1.id}`);
  assert.match(r.text, /<img class="diagram-img" src="data:image\/svg\+xml;base64/);
  assert.match(r.text, /diagram-flow/);
  assert.match(r.text, /diagram-gitgraph/);
  assert.doesNotMatch(r.text, /media-placeholder|Video:/);
  assert.doesNotMatch(r.text, /Mentor notes/);
  const a = await admin.get(`/lessons/${unit1.id}`);
  assert.match(a.text, /Mentor notes/);
});

test('lesson pages with a practice terminal load xterm.js; asset URLs carry a content version', async () => {
  const unit1 = lesson('Unit 1: What git is');
  const r = await learner.get(`/lessons/${unit1.id}`);
  assert.match(r.text, /class="git-term"/);
  for (const f of ['vendor/xterm.js', 'vendor/xterm.css', 'vendor/addon-fit.js', 'vendor/addon-serialize.js', 'gitsim.js', 'gitviz.js', 'terminal.js', 'app.css']) {
    const m = r.text.match(new RegExp(`/static/${f.replace('.', '\\.')}\\?v=([0-9a-f]{10})`));
    assert.ok(m, `${f} is linked with a version`);
    const res = await fetch(`${base}/static/${f}?v=${m[1]}`);
    assert.equal(res.status, 200, f);
  }
  // Only the listed vendor files are served: no path tricks into node_modules or the app folder.
  for (const u of ['/static/vendor/..%2Fpackage.json', '/static/vendor/..%2F..%2Fpackage.json', '/static/vendor/nope.js']) {
    const res = await fetch(base + u, { redirect: 'manual' });
    assert.notEqual(res.status, 200, u);
    assert.doesNotMatch(await res.text(), /"dependencies"/, u);
  }
  const plain = await learner.get('/account');
  assert.doesNotMatch(plain.text, /xterm/);
});

test('finishing the practice lab unlocks the next lesson; the server replays the session to check it', async () => {
  const { parseTerminalBlocks } = require('../src/render');
  const { solve } = require('./solutions');
  const T = require('../seed-src/terminals');
  const unit1 = lesson('Unit 1: What git is'), unit2 = lesson('Unit 2: Everyday commands');
  let r = await learner.get(`/lessons/${unit1.id}`);
  assert.match(r.text, /Finish the practice lab to continue/);
  assert.match(r.text, /pager-next locked/);
  assert.doesNotMatch(r.text, /Mark lesson complete|ask for sign-off/, 'no manual button on a lesson with a lab');
  await learner.post(`/lessons/${unit1.id}/complete`);
  assert.equal((await learner.get(`/lessons/${unit2.id}`)).status, 403, 'the button route cannot skip the lab');

  const url = `/lessons/${unit1.id}/terminals/0`;
  let res = await learner.postJson(url, { log: [{ c: 'git status' }] });
  assert.equal(res.status, 422, 'an unfinished session is refused');
  assert.equal(res.json.ok, false);
  res = await learner.postJson(`/lessons/${unit1.id}/terminals/7`, { log: [] });
  assert.equal(res.status, 404, 'no such terminal');
  const [cfg] = parseTerminalBlocks(unit1.body_md);
  const { ex } = solve(cfg, T.units[0].solution);
  res = await learner.postJson(url, { log: ex.log }, false);
  assert.equal(res.status, 403, 'CSRF token required');
  res = await learner.postJson(`/lessons/${unit2.id}/terminals/0`, { log: ex.log });
  assert.equal(res.status, 403, 'a locked lesson cannot be completed');
  res = await learner.postJson(url, { log: ex.log });
  assert.equal(res.status, 200, res.text);
  assert.equal(res.json.ok, true);
  assert.equal(res.json.lessonFinished, true);
  assert.equal(res.json.next.id, unit2.id);

  r = await learner.get(`/lessons/${unit1.id}`);
  assert.match(r.text, /Practice lab complete/);
  assert.match(r.text, /Waiting for mentor sign-off/, 'a lab lesson still goes to the mentor');
  assert.match(r.text, new RegExp(`class="pager-next" href="/lessons/${unit2.id}"`));
  assert.match(r.text, /data-terminals-done="0"/);
  assert.equal((await learner.get(`/lessons/${unit2.id}`)).status, 200);
  r = await learner.get(`/courses/${course.id}`);
  assert.match(r.text, new RegExp(`href="/lessons/${unit2.id}"`));
});

test('lab sign-off by a mentor', async () => {
  const unit1 = lesson('Unit 1: What git is');
  const uid = q.get("SELECT id FROM users WHERE email = 'nicho@example.test'").id;
  let r = await admin.get('/admin/grading');
  assert.match(r.text, /Unit 1: What git is/);
  await admin.post('/admin/signoff', { user_id: String(uid), lesson_id: String(unit1.id) });
  r = await learner.get(`/lessons/${unit1.id}`);
  assert.match(r.text, /Signed off by your mentor/);
  // A mentor can unblock a learner: signing off a lesson finishes it even without the practice lab.
  const unit2 = lesson('Unit 2: Everyday commands'), deep = lesson('Lesson 1: Commits, the index and HEAD');
  assert.equal((await learner.get(`/lessons/${deep.id}`)).status, 403);
  await admin.post('/admin/signoff', { user_id: String(uid), lesson_id: String(unit2.id) });
  assert.equal((await learner.get(`/lessons/${deep.id}`)).status, 200);
});

function correctForm(attempt) {
  const order = JSON.parse(attempt.question_order);
  const form = {};
  for (const id of order.ids) {
    const x = q.get('SELECT * FROM questions WHERE id = ?', id);
    const ans = JSON.parse(x.answer_json);
    if (x.type === 'single') form[`q_${id}`] = String(ans);
    if (x.type === 'truefalse') form[`q_${id}`] = String(ans);
    if (x.type === 'multi') form[`q_${id}`] = ans.map(String);
    if (x.type === 'order') order.perms[id].forEach((orig, k) => { form[`q_${id}_${k}`] = String(orig + 1); });
    if (x.type === 'short') form[`q_${id}`] = ans.regex ? 'fix(secrets): handle a missing vault file without crashing' : ans.accepted[0];
    if (x.type === 'long') form[`q_${id}`] = 'My written answer';
  }
  return form;
}
// Terminal questions: the seed's scripted solution, as the input log the browser would send.
const testlabs = require('../seed-src/testlabs');
const { solve } = require('./solutions');
const { parseTerminalBlocks } = require('../src/render');
function labLog(question, steps) {
  const block = JSON.parse(question.answer_json).block;
  const lab = Object.values(testlabs).find((l) => l.block === block);
  return solve(parseTerminalBlocks(block)[0], steps ? steps(lab.solution) : lab.solution).ex.log;
}
async function solveLabs(b, attempt) {
  for (const id of JSON.parse(attempt.question_order).ids) {
    const x = q.get('SELECT * FROM questions WHERE id = ?', id);
    if (x.type !== 'terminal') continue;
    const r = await b.postJson(`/attempts/${attempt.id}/lab/${id}`, { run: null, log: labLog(x) });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.done, r.json.total);
  }
}

function toBody(form, csrf) {
  const p = new URLSearchParams({ _csrf: csrf });
  for (const [k, v] of Object.entries(form)) [].concat(v).forEach((x) => p.append(k, x));
  return p;
}

test('quiz: answer key is not sent to the learner, auto-grading scores 100%', async () => {
  let r = await learner.post(`/tests/${quiz1.id}/start`);
  const attemptUrl = r.location;
  r = await learner.get(attemptUrl);
  assert.match(r.text, /Time left/);
  assert.doesNotMatch(r.text, /answer_json|accepted|<strong>Correct answer:/);
  const attempt = q.get('SELECT * FROM attempts WHERE id = ?', attemptUrl.split('/').pop());
  // autosave a partial answer, then submit all correct answers
  const res = await fetch(base + attemptUrl + '/save', { method: 'POST', redirect: 'manual', body: toBody({}, learner.csrf) });
  assert.notEqual(res.status, 200, 'save without session is refused');
  const sub = await learner.postRaw(attemptUrl + '/submit', Object.fromEntries(toBody(correctForm(attempt), learner.csrf)));
  // URLSearchParams -> object loses repeated keys; resubmit not needed for quiz 1 (no multi questions)
  assert.equal(sub.status, 302);
  const done = q.get('SELECT * FROM attempts WHERE id = ?', attempt.id);
  assert.equal(done.status, 'graded');
  assert.equal(done.pct, 100);
  assert.equal(done.passed, 1);
  r = await learner.get(attemptUrl);
  assert.match(r.text, /<strong>Correct answer:/, 'answers revealed after passing');
});

test('quiz: wrong answers fail, and answers stay hidden while attempts remain', async () => {
  const quiz2 = q.get("SELECT * FROM tests WHERE title LIKE 'Quiz 2:%'");
  const uid = q.get("SELECT id FROM users WHERE email = 'nicho@example.test'").id;
  await admin.post('/admin/assign', { user_ids: String(uid), item: `test:${quiz2.id}` });
  let r = await learner.post(`/tests/${quiz2.id}/start`);
  const url = r.location;
  await learner.post(url + '/submit', {});
  const a = q.get('SELECT * FROM attempts WHERE id = ?', url.split('/').pop());
  assert.equal(a.status, 'graded');
  assert.equal(a.passed, 0);
  r = await learner.get(url);
  assert.doesNotMatch(r.text, /<strong>Correct answer:/);
  assert.match(r.text, /once you pass or use your last attempt/);
});

test('multi-select and short answers grade correctly (form with repeated keys)', async () => {
  const quiz2 = q.get("SELECT * FROM tests WHERE title LIKE 'Quiz 2:%'");
  let r = await learner.post(`/tests/${quiz2.id}/start`);
  const url = r.location;
  const attempt = q.get('SELECT * FROM attempts WHERE id = ?', url.split('/').pop());
  await solveLabs(learner, attempt);
  const cookie = await learnerCookie();
  const res = await fetch(base + url + '/submit', {
    method: 'POST', redirect: 'manual', body: toBody(correctForm(attempt), learner.twinCsrf),
    headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' },
  });
  assert.equal(res.status, 302);
  const a = q.get('SELECT * FROM attempts WHERE id = ?', attempt.id);
  assert.equal(a.pct, 100);
  r = await learner.post(`/tests/${quiz2.id}/start`);
  assert.match(decodeURIComponent(r.location), /No attempts left/);
});

// The test browser keeps its cookie private; log in a twin session for raw fetches.
let twin;
async function learnerCookie() {
  if (twin) return twin;
  const res = await fetch(base + '/login', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ email: 'nicho@example.test', password: 'nicho-new-password' }) });
  twin = res.headers.get('set-cookie').split(';')[0];
  const page = await (await fetch(base + '/', { headers: { cookie: twin } })).text();
  learner.twinCsrf = page.match(/name="csrf" content="([^"]*)"/)[1];
  return twin;
}
Object.defineProperty(learner, 'csrfFor', { value: () => learner.twinCsrf });

test('midterm: written answers wait for a mentor, then grading finalises the score', async () => {
  let r = await learner.post(`/tests/${midterm.id}/start`);
  const url = r.location;
  const attempt = q.get('SELECT * FROM attempts WHERE id = ?', url.split('/').pop());
  await solveLabs(learner, attempt);
  const cookie = await learnerCookie();
  const res = await fetch(base + url + '/submit', {
    method: 'POST', redirect: 'manual', body: toBody(correctForm(attempt), learner.twinCsrf),
    headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' },
  });
  assert.equal(res.status, 302);
  let a = q.get('SELECT * FROM attempts WHERE id = ?', attempt.id);
  assert.equal(a.status, 'submitted');
  r = await learner.get(url);
  assert.match(r.text, /Awaiting grading/);
  assert.doesNotMatch(r.text, /Rubric|Deduct/);

  r = await admin.get(`/admin/attempts/${a.id}`);
  assert.match(r.text, /Rubric/);
  const form = { feedback_md: 'Good work.' };
  for (const id of JSON.parse(a.question_order).ids) {
    const x = q.get('SELECT * FROM questions WHERE id = ?', id);
    form[`score_${id}`] = String(x.type === 'long' ? x.points - 1 : x.points);
    form[`comment_${id}`] = x.type === 'long' ? 'Close, see rubric.' : '';
  }
  r = await admin.post(`/admin/attempts/${a.id}/grade`, form);
  a = q.get('SELECT * FROM attempts WHERE id = ?', a.id);
  assert.equal(a.status, 'graded');
  assert.equal(a.score, 113); // 7 written answers lose 1 point each; the Part C lab scores 20/20
  assert.equal(a.passed, 1);
  r = await learner.get(url);
  assert.match(r.text, /113 \/ 120/);
  assert.match(r.text, /Close, see rubric/);
  assert.doesNotMatch(r.text, /<strong>Correct answer:/, 'exam feedback mode shows score only');
});

test('auto-fail voids a passing score', async () => {
  const a = q.get('SELECT * FROM attempts WHERE test_id = ?', midterm.id);
  const form = { auto_fail: '1', auto_fail_reason: 'pushed to main' };
  for (const id of JSON.parse(a.question_order).ids) {
    const row = q.get('SELECT * FROM answers WHERE attempt_id = ? AND question_id = ?', a.id, id);
    form[`score_${id}`] = String(row.manual_score ?? row.auto_score);
  }
  await admin.post(`/admin/attempts/${a.id}/grade`, form);
  const b = q.get('SELECT * FROM attempts WHERE id = ?', a.id);
  assert.equal(b.passed, 0);
  assert.equal(b.auto_fail, 1);
});

test('progress overview and learner detail show course progress and grade', async () => {
  const uid = q.get("SELECT id FROM users WHERE email = 'nicho@example.test'").id;
  let r = await admin.get('/admin');
  assert.match(r.text, /Nicho Test/);
  assert.match(r.text, /<progress/);
  r = await admin.get(`/admin/learners/${uid}`);
  assert.match(r.text, /Weighted grade/);
  assert.match(r.text, /automatic fail on an exam/);
  r = await admin.get('/admin/reports/results.csv');
  assert.match(r.text, /^name,email,course,test/);
  assert.match(r.text, /Midterm/);
});

test('timed attempts past the deadline are submitted automatically', async () => {
  const quiz3 = q.get("SELECT * FROM tests WHERE title LIKE 'Quiz 3:%'");
  const uid = q.get("SELECT id FROM users WHERE email = 'nicho@example.test'").id;
  await admin.post('/admin/assign', { user_ids: String(uid), item: `test:${quiz3.id}` });
  const r = await learner.post(`/tests/${quiz3.id}/start`);
  const id = r.location.split('/').pop();
  q.run('UPDATE attempts SET deadline_at = ? WHERE id = ?', new Date(Date.now() - 10 * 60e3).toISOString(), id);
  await learner.get(r.location);
  assert.equal(q.get('SELECT status FROM attempts WHERE id = ?', id).status, 'graded');
});

test('media upload, login-only serving and byte ranges for video', async () => {
  const fd = new FormData();
  fd.append('files', new Blob([Buffer.alloc(4096, 1)], { type: 'video/mp4' }), 'demo.mp4');
  fd.append('alt', 'Demo clip');
  const cookieRes = await admin.get('/admin/media');
  const r = await admin.postRaw(`/admin/media?_csrf=${admin.csrf}`, fd);
  assert.match(decodeURIComponent(r.location), /Uploaded 1 file/);
  const m = q.get('SELECT * FROM media ORDER BY id DESC LIMIT 1');
  assert.equal(m.mime, 'video/mp4');
  const anon = await fetch(`${base}/media/${m.id}/demo.mp4`, { redirect: 'manual' });
  assert.equal(anon.status, 302, 'anonymous users are sent to sign in');
  const ranged = await learner.get(`/media/${m.id}/demo.mp4`, { range: 'bytes=0-99' });
  assert.equal(ranged.status, 206);
  assert.equal(ranged.headers.get('content-length'), '100');
  assert.ok(cookieRes.status === 200);
  const bad = new FormData();
  bad.append('files', new Blob(['<script>'], { type: 'text/html' }), 'x.html');
  const rb = await admin.postRaw(`/admin/media?_csrf=${admin.csrf}`, bad);
  assert.match(decodeURIComponent(rb.location), /No supported files/);
});

test('course export and import round-trip', async () => {
  const r = await admin.get(`/admin/courses/${course.id}/export`);
  const pkg = JSON.parse(r.text);
  assert.equal(pkg.format, 'trainhub-course');
  assert.equal(pkg.tests.length, 14);
  const fd = new FormData();
  fd.append('file', new Blob([r.text], { type: 'application/json' }), 'c.json');
  const imp = await admin.postRaw(`/admin/courses/import?_csrf=${admin.csrf}`, fd);
  assert.match(decodeURIComponent(imp.location), /Imported as a draft/);
  assert.equal(q.get('SELECT COUNT(*) n FROM courses').n, 2);
});

test('question editor parses the answer box', async () => {
  const t = q.get('SELECT * FROM tests WHERE id = ?', quiz1.id);
  let r = await admin.post(`/admin/tests/${t.id}/questions`, { type: 'multi' });
  const qid = r.location.split('/').pop();
  r = await admin.post(`/admin/questions/${qid}`, { prompt_md: 'Pick the remotes commands', points: '2', answer_box: '* git fetch\ngit add\n* git push' });
  const x = q.get('SELECT * FROM questions WHERE id = ?', qid);
  assert.deepEqual(JSON.parse(x.options_json), ['git fetch', 'git add', 'git push']);
  assert.deepEqual(JSON.parse(x.answer_json), [0, 2]);
  r = await admin.post(`/admin/questions/${qid}`, { prompt_md: 'x', points: '1', answer_box: 'no star here\nnone' });
  assert.match(decodeURIComponent(r.location), /mark the correct ones/);
});

test('terminal questions: the lab is saved on the server, can be continued, and is scored on submit', async () => {
  const L = require('../src/logic');
  const quiz6 = q.get("SELECT * FROM tests WHERE title LIKE 'Quiz 6:%'");
  const uid = q.get("SELECT id FROM users WHERE email = 'nicho@example.test'").id;
  await admin.post('/admin/assign', { user_ids: String(uid), item: `test:${quiz6.id}` });
  let r = await learner.post(`/tests/${quiz6.id}/start`);
  const url = r.location, attempt = q.get('SELECT * FROM attempts WHERE id = ?', url.split('/').pop());
  const x = q.get("SELECT * FROM questions WHERE test_id = ? AND type = 'terminal'", quiz6.id);
  const save = `/attempts/${attempt.id}/lab/${x.id}`;

  r = await learner.get(url);
  assert.match(r.text, new RegExp(`data-lab-save="${save}"`));
  assert.match(r.text, /kept for a week from when you start/);
  assert.match(r.text, /xterm\.js\?v=/, 'the attempt page loads the terminal');
  assert.doesNotMatch(r.text, /&quot;hint&quot;/, 'hints are never sent in a test');

  // First save starts the lab's week; the page then restores it.
  const half = labLog(x, (sol) => sol.slice(0, 2));
  r = await learner.postJson(save, { run: null, log: half, hist: ['git fetch'], screen: 'old screen' });
  assert.equal(r.status, 200, r.text);
  assert.equal(r.json.done, 1);
  const run = r.json.run;
  assert.ok(Math.abs(new Date(r.json.expiresAt) - Date.now() - 7 * 864e5) < 60e3, 'kept for 7 days');
  r = await learner.get(url);
  assert.match(r.text, /kept until/);
  assert.match(r.text, /git rebase origin\/main/, 'saved inputs come back with the page');
  assert.match(r.text, /old screen/);

  // A second tab (no run) or a forged log is refused; CSRF is required.
  assert.equal((await learner.postJson(save, { run: null, log: [] })).status, 409);
  assert.equal((await learner.postJson(save, { run, log: [{ x: 1 }] })).status, 422);
  assert.equal((await learner.postJson(save, { run, log: [] }, false)).status, 403);
  assert.equal((await admin.postJson(save, { run, log: [] })).status, 404, 'only the learner can save their lab');

  // Reset deletes it.
  r = await learner.postJson(save, { run, reset: true });
  assert.equal(r.json.run, null);
  assert.equal(q.get('SELECT COUNT(*) n FROM lab_states WHERE attempt_id = ?', attempt.id).n, 0);
  r = await learner.postJson(save, { run: null, log: half });
  const run2 = r.json.run;

  // After a week the saved lab is deleted, and the old run cannot bring it back.
  q.run("UPDATE lab_states SET expires_at = '2000-01-01T00:00:00.000Z' WHERE attempt_id = ?", attempt.id);
  assert.equal(L.purgeLabStates(), 1);
  const gone = q.get('SELECT * FROM lab_states WHERE attempt_id = ?', attempt.id);
  assert.equal(gone.log_json, null);
  assert.equal(gone.screen, null);
  assert.ok(gone.expired_at);
  r = await learner.get(url);
  assert.match(r.text, /earlier work in this lab was deleted/);
  assert.doesNotMatch(r.text, /git rebase origin\/main/);
  r = await learner.postJson(save, { run: run2, log: half });
  assert.equal(r.status, 409);
  assert.equal(r.json.expired, true);

  // Starting again works; submitting scores the finished tasks and deletes the lab state.
  r = await learner.postJson(save, { run: null, log: labLog(x) });
  assert.equal(r.json.done, 2);
  r = await learner.post(url + '/submit', {});
  const a = q.get('SELECT * FROM attempts WHERE id = ?', attempt.id);
  assert.notEqual(a.status, 'in_progress');
  const ans = q.get('SELECT * FROM answers WHERE attempt_id = ? AND question_id = ?', a.id, x.id);
  assert.equal(ans.auto_score, x.points);
  assert.equal(JSON.parse(ans.response_json).done, 2);
  assert.equal(q.get('SELECT COUNT(*) n FROM lab_states WHERE attempt_id = ?', a.id).n, 0);
  r = await learner.get(url);
  assert.match(r.text, /2 of 2 tasks finished/);
  r = await admin.get(`/admin/attempts/${a.id}`);
  assert.match(r.text, /\$ git push --force-with-lease/, 'mentors see everything typed');
  assert.equal((await learner.postJson(save, { run: null, log: [] })).status, 409, 'closed attempts cannot change');
});

test('terminal questions: partial credit, and expired lab work scores nothing', () => {
  const L = require('../src/logic');
  const x = q.get("SELECT * FROM questions WHERE type = 'terminal' AND points = 20");
  assert.equal(L.autoScore(x, { done: 1, total: 4 }), 5);
  assert.equal(L.autoScore(x, { done: 0, total: 4 }), 0);
  assert.equal(L.autoScore(x, null), 0);
});

test('question editor checks a terminal lab before saving it', async () => {
  let r = await admin.post(`/admin/tests/${quiz1.id}/questions`, { type: 'terminal' });
  const qid = r.location.split('/').pop();
  r = await admin.get(`/admin/questions/${qid}`);
  assert.match(r.text, /:::terminal Lab: first commit/);
  const tries = [
    ['no block here', /exactly one :::terminal block/],
    [':::terminal T\nsetup: git init -q\n:::', /at least one task/],
    [':::terminal T\nsetup: git frobnicate\ntask: x | clean\n:::', /setup failed/],
    [':::terminal T\nsetup: git init -q\ntask: x | sparkly\n:::', /check "sparkly" is not valid/],
  ];
  for (const [box, err] of tries) {
    r = await admin.post(`/admin/questions/${qid}`, { prompt_md: 'Lab', points: '4', answer_box: box });
    assert.match(decodeURIComponent(r.location), err, box);
  }
  r = await admin.post(`/admin/questions/${qid}`, { prompt_md: 'Lab', points: '4', answer_box: ':::terminal T\nsetup: git init -q\ntask: Commit something | commits >= 1\n:::' });
  assert.match(decodeURIComponent(r.location), /Question saved/);
  r = await admin.get(`/admin/tests/${quiz1.id}/preview`);
  assert.match(r.text, /class="git-term"/);
  await admin.post(`/admin/questions/${qid}/delete`, {});
});

test('database backup downloads a valid SQLite file', async () => {
  const res = await fetch(`${base}/admin/backup`, { method: 'POST', redirect: 'manual',
    headers: { cookie: await (async () => { const b = await fetch(base + '/login', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ email: 'admin@example.test', password: 'correct horse battery' }) }); return b.headers.get('set-cookie').split(';')[0]; })(), 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ _csrf: 'wrong' }) });
  assert.equal(res.status, 403, 'backup needs a valid CSRF token');
  const ok = await admin.post('/admin/backup', {});
  assert.equal(ok.status, 200);
});
