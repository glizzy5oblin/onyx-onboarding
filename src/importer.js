'use strict';
// Course packages: one JSON file holding a course, its lessons, tests and questions (answers included).
const { q, tx } = require('./db');

const TYPES = ['single', 'multi', 'truefalse', 'short', 'numeric', 'order', 'long', 'terminal'];
const num = (v, d) => (Number.isFinite(Number(v)) ? Number(v) : d);

function exportCourse(courseId) {
  const c = q.get('SELECT * FROM courses WHERE id = ?', courseId);
  if (!c) return null;
  return {
    format: 'trainhub-course', version: 1, exported_at: new Date().toISOString(),
    course: { title: c.title, summary: c.summary, description_md: c.description_md, published: !!c.published, labs_weight: c.labs_weight },
    lessons: q.all('SELECT * FROM lessons WHERE course_id = ? ORDER BY position, id', c.id).map((l) => ({
      title: l.title, body_md: l.body_md, mentor_notes_md: l.mentor_notes_md, est_minutes: l.est_minutes, requires_signoff: !!l.requires_signoff,
    })),
    tests: q.all('SELECT * FROM tests WHERE course_id = ? ORDER BY position, id', c.id).map((t) => ({
      title: t.title, kind: t.kind, description_md: t.description_md, mentor_notes_md: t.mentor_notes_md, pass_pct: t.pass_pct,
      time_limit_min: t.time_limit_min, max_attempts: t.max_attempts, feedback: t.feedback, availability: t.availability,
      weight: t.weight, shuffle: !!t.shuffle, published: !!t.published,
      questions: q.all('SELECT * FROM questions WHERE test_id = ? ORDER BY position, id', t.id).map((x) => ({
        type: x.type, prompt_md: x.prompt_md, points: x.points, options: JSON.parse(x.options_json), answer: JSON.parse(x.answer_json),
        explanation_md: x.explanation_md, rubric_md: x.rubric_md,
      })),
    })),
  };
}

function importCourse(pkg) {
  if (!pkg || pkg.format !== 'trainhub-course' || !pkg.course || !pkg.course.title) throw new Error('Not a course package (expected format "trainhub-course").');
  return tx(() => {
    const c = pkg.course;
    const cid = q.run('INSERT INTO courses (title, summary, description_md, published, labs_weight) VALUES (?, ?, ?, ?, ?)',
      String(c.title), String(c.summary || ''), String(c.description_md || ''), c.published ? 1 : 0, num(c.labs_weight, 0)).lastInsertRowid;
    (pkg.lessons || []).forEach((l, i) => q.run(
      'INSERT INTO lessons (course_id, position, title, body_md, mentor_notes_md, est_minutes, requires_signoff) VALUES (?, ?, ?, ?, ?, ?, ?)',
      cid, i + 1, String(l.title || `Lesson ${i + 1}`), String(l.body_md || ''), String(l.mentor_notes_md || ''), num(l.est_minutes, 0), l.requires_signoff ? 1 : 0));
    (pkg.tests || []).forEach((t, i) => {
      const tid = q.run(`INSERT INTO tests (course_id, position, title, kind, description_md, mentor_notes_md, pass_pct, time_limit_min, max_attempts, feedback, availability, weight, shuffle, published)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      cid, i + 1, String(t.title || `Test ${i + 1}`), ['quiz', 'exam', 'practical', 'survey'].includes(t.kind) ? t.kind : 'quiz',
      String(t.description_md || ''), String(t.mentor_notes_md || ''), num(t.pass_pct, 70), num(t.time_limit_min, 0), num(t.max_attempts, 0),
      ['score', 'answers', 'none'].includes(t.feedback) ? t.feedback : 'score', t.availability === 'with_course' ? 'with_course' : 'assigned_only',
      num(t.weight, 0), t.shuffle ? 1 : 0, t.published === false ? 0 : 1).lastInsertRowid;
      (t.questions || []).forEach((x, j) => {
        if (!TYPES.includes(x.type)) throw new Error(`Unknown question type "${x.type}" in ${t.title}`);
        q.run(`INSERT INTO questions (test_id, position, type, prompt_md, points, options_json, answer_json, explanation_md, rubric_md) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          tid, j + 1, x.type, String(x.prompt_md || ''), num(x.points, 1), JSON.stringify(x.options || []), JSON.stringify(x.answer ?? null),
          String(x.explanation_md || ''), String(x.rubric_md || ''));
      });
    });
    return Number(cid);
  });
}

module.exports = { exportCourse, importCourse };
