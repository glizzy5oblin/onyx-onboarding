'use strict';
// Shared helpers for the Onyx courses. Each course folder has lessons/NN-*.md (the first "# " line is the title)
// and an index.js that exports { slug, course, lessons: [{ est_minutes, mentor_notes_md, requires_signoff }], tests }.
const fs = require('node:fs');
const path = require('node:path');

const single = (prompt_md, options, answer, explanation_md = '', points = 1) => ({ type: 'single', prompt_md, options, answer, explanation_md, points });
const multi = (prompt_md, options, answer, explanation_md = '', points = 1) => ({ type: 'multi', prompt_md, options, answer, explanation_md, points });
const order = (prompt_md, options, explanation_md = '', points = 1) => ({ type: 'order', prompt_md, options, answer: null, explanation_md, points });
const tf = (prompt_md, answer, explanation_md = '', points = 1) => ({ type: 'truefalse', prompt_md, answer, explanation_md, points });
const short = (prompt_md, accepted, explanation_md = '', points = 1, extra = {}) => ({ type: 'short', prompt_md, answer: { accepted, case_sensitive: false, regex: false, ...extra }, explanation_md, points });
const numeric = (prompt_md, value, tolerance, explanation_md = '', points = 1) => ({ type: 'numeric', prompt_md, answer: { value, tolerance }, explanation_md, points });
const long = (prompt_md, rubric_md, points) => ({ type: 'long', prompt_md, rubric_md, points });
const lab = (l) => ({ type: 'terminal', prompt_md: l.prompt, points: l.points, answer: { block: l.block }, explanation_md: '' });

// A quiz: closed book, two attempts, answers shown once passed or out of attempts.
const quiz = (title, { weight, minutes = 10 }, questions) => ({
  title, kind: 'quiz', pass_pct: 70, time_limit_min: minutes, max_attempts: 2, feedback: 'answers',
  availability: 'assigned_only', weight, shuffle: true, published: true,
  description_md: `Closed book, ${minutes} minutes, ${questions.length} questions. Pass mark 70%. You get two attempts; the correct answers are shown once you pass or use both.`,
  questions,
});
// A final: one attempt, score shown; written answers are graded by a mentor.
const final = (title, { weight, minutes = 45, pass = 70, extra = '', mentor = '' }, questions) => {
  const pts = questions.reduce((s, q) => s + q.points, 0);
  const written = questions.some((q) => q.type === 'long');
  return {
    title, kind: 'exam', pass_pct: pass, time_limit_min: minutes, max_attempts: 1, feedback: 'score',
    availability: 'assigned_only', weight, shuffle: false, published: true,
    description_md: `${minutes} minutes, one attempt, ${questions.length} questions worth ${pts} points. Pass mark ${pass}%.${written ? ' Written answers are graded by your mentor, so your final score appears once they finish.' : ''}${extra ? ` ${extra}` : ''}\n\nYour answers save automatically. When the timer reaches zero the test submits itself.`,
    mentor_notes_md: mentor,
    questions,
  };
};

function readLessons(dir) {
  const files = fs.readdirSync(path.join(dir, 'lessons')).filter((f) => f.endsWith('.md')).sort();
  return files.map((f) => {
    const body = fs.readFileSync(path.join(dir, 'lessons', f), 'utf8');
    const m = body.match(/^# (.+)$/m);
    if (!m) throw new Error(`${f}: no "# " title line`);
    return { file: f, title: m[1].trim(), body_md: body };
  });
}

// Builds the package for one course folder.
function buildCourse(dir) {
  const def = require(path.join(dir, 'index.js'));
  const texts = readLessons(dir);
  if (texts.length !== def.lessons.length) throw new Error(`${def.slug}: ${texts.length} lesson files but ${def.lessons.length} lesson settings`);
  // {{lab:name}} on its own line puts def.labs[name].block there.
  const withLabs = (body, where) => body.replace(/^\{\{lab:([\w-]+)\}\}$/gm, (_, name) => {
    if (!def.labs || !def.labs[name]) throw new Error(`${where}: no lab "${name}"`);
    return def.labs[name].block;
  });
  const lessons = texts.map((t, i) => ({
    title: t.title, body_md: withLabs(t.body_md, `${def.slug} / ${t.file}`), mentor_notes_md: def.lessons[i].mentor_notes_md || '',
    est_minutes: def.lessons[i].est_minutes || 20, requires_signoff: !!def.lessons[i].requires_signoff,
  }));
  return { slug: def.slug, pkg: { format: 'trainhub-course', version: 1, course: def.course, lessons, tests: def.tests } };
}

const COURSE_DIRS = ['modesty-staff', 'modesty-admin', 'llm', 'serving', 'toolchain', 'agents'].map((d) => path.join(__dirname, d));

module.exports = { single, multi, order, tf, short, numeric, long, lab, quiz, final, buildCourse, COURSE_DIRS };
