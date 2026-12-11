'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(path.join(DATA_DIR, 'uploads'), { recursive: true });

const db = new DatabaseSync(process.env.DB_PATH || path.join(DATA_DIR, 'trainhub.db'));
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');

// Each entry runs once, in order. Never edit an entry that has shipped; add a new one.
const MIGRATIONS = [
  `
  CREATE TABLE users (
    id INTEGER PRIMARY KEY,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('admin','mentor','learner')),
    active INTEGER NOT NULL DEFAULT 1,
    must_change_pw INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    last_login_at TEXT
  );
  CREATE TABLE sessions (
    token TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    csrf TEXT NOT NULL,
    expires_at TEXT NOT NULL
  );
  CREATE TABLE courses (
    id INTEGER PRIMARY KEY,
    title TEXT NOT NULL,
    summary TEXT NOT NULL DEFAULT '',
    description_md TEXT NOT NULL DEFAULT '',
    cover_media_id INTEGER REFERENCES media(id) ON DELETE SET NULL,
    published INTEGER NOT NULL DEFAULT 0,
    labs_weight REAL NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE lessons (
    id INTEGER PRIMARY KEY,
    course_id INTEGER NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
    position INTEGER NOT NULL DEFAULT 0,
    title TEXT NOT NULL,
    body_md TEXT NOT NULL DEFAULT '',
    mentor_notes_md TEXT NOT NULL DEFAULT '',
    est_minutes INTEGER NOT NULL DEFAULT 0,
    requires_signoff INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE tests (
    id INTEGER PRIMARY KEY,
    course_id INTEGER REFERENCES courses(id) ON DELETE CASCADE,
    position INTEGER NOT NULL DEFAULT 0,
    title TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'quiz' CHECK (kind IN ('quiz','exam','practical','survey')),
    description_md TEXT NOT NULL DEFAULT '',
    mentor_notes_md TEXT NOT NULL DEFAULT '',
    pass_pct REAL NOT NULL DEFAULT 70,
    time_limit_min INTEGER NOT NULL DEFAULT 0,
    max_attempts INTEGER NOT NULL DEFAULT 0,
    feedback TEXT NOT NULL DEFAULT 'score' CHECK (feedback IN ('score','answers','none')),
    availability TEXT NOT NULL DEFAULT 'assigned_only' CHECK (availability IN ('with_course','assigned_only')),
    weight REAL NOT NULL DEFAULT 0,
    shuffle INTEGER NOT NULL DEFAULT 0,
    published INTEGER NOT NULL DEFAULT 1
  );
  CREATE TABLE questions (
    id INTEGER PRIMARY KEY,
    test_id INTEGER NOT NULL REFERENCES tests(id) ON DELETE CASCADE,
    position INTEGER NOT NULL DEFAULT 0,
    type TEXT NOT NULL CHECK (type IN ('single','multi','truefalse','short','numeric','order','long')),
    prompt_md TEXT NOT NULL,
    points REAL NOT NULL DEFAULT 1,
    options_json TEXT NOT NULL DEFAULT '[]',
    answer_json TEXT NOT NULL DEFAULT 'null',
    explanation_md TEXT NOT NULL DEFAULT '',
    rubric_md TEXT NOT NULL DEFAULT ''
  );
  CREATE TABLE assignments (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    item_type TEXT NOT NULL CHECK (item_type IN ('course','test')),
    item_id INTEGER NOT NULL,
    due_at TEXT,
    assigned_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE (user_id, item_type, item_id)
  );
  CREATE TABLE lesson_progress (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    lesson_id INTEGER NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
    completed_at TEXT NOT NULL DEFAULT (datetime('now')),
    signed_off_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    signed_off_at TEXT,
    PRIMARY KEY (user_id, lesson_id)
  );
  CREATE TABLE attempts (
    id INTEGER PRIMARY KEY,
    test_id INTEGER NOT NULL REFERENCES tests(id) ON DELETE CASCADE,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress','submitted','graded')),
    question_order TEXT NOT NULL DEFAULT '[]',
    started_at TEXT NOT NULL DEFAULT (datetime('now')),
    deadline_at TEXT,
    submitted_at TEXT,
    late INTEGER NOT NULL DEFAULT 0,
    score REAL,
    max_score REAL,
    pct REAL,
    passed INTEGER,
    auto_fail INTEGER NOT NULL DEFAULT 0,
    auto_fail_reason TEXT NOT NULL DEFAULT '',
    feedback_md TEXT NOT NULL DEFAULT '',
    graded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    graded_at TEXT
  );
  CREATE TABLE answers (
    attempt_id INTEGER NOT NULL REFERENCES attempts(id) ON DELETE CASCADE,
    question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
    response_json TEXT NOT NULL DEFAULT 'null',
    auto_score REAL,
    manual_score REAL,
    comment TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (attempt_id, question_id)
  );
  CREATE TABLE media (
    id INTEGER PRIMARY KEY,
    stored_name TEXT NOT NULL,
    original_name TEXT NOT NULL,
    mime TEXT NOT NULL,
    size INTEGER NOT NULL,
    alt TEXT NOT NULL DEFAULT '',
    uploaded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE audit_log (
    id INTEGER PRIMARY KEY,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    action TEXT NOT NULL,
    detail TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE INDEX idx_lessons_course ON lessons(course_id, position);
  CREATE INDEX idx_tests_course ON tests(course_id, position);
  CREATE INDEX idx_questions_test ON questions(test_id, position);
  CREATE INDEX idx_attempts_user ON attempts(user_id, test_id);
  CREATE INDEX idx_assign_user ON assignments(user_id);
  `,
  // 2: practice-terminal completions, verified on the server by replaying the learner's inputs.
  `
  CREATE TABLE terminal_progress (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    lesson_id INTEGER NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
    idx INTEGER NOT NULL,
    completed_at TEXT NOT NULL DEFAULT (datetime('now')),
    PRIMARY KEY (user_id, lesson_id, idx)
  );
  `,
  // 3: terminal questions in tests, and their in-progress lab state (kept for at most a week).
  // Changing the type CHECK needs a table rebuild, done with foreign keys off so answers are not cascaded away.
  {
    fkOff: true,
    sql: `
  CREATE TABLE questions_new (
    id INTEGER PRIMARY KEY,
    test_id INTEGER NOT NULL REFERENCES tests(id) ON DELETE CASCADE,
    position INTEGER NOT NULL DEFAULT 0,
    type TEXT NOT NULL CHECK (type IN ('single','multi','truefalse','short','numeric','order','long','terminal')),
    prompt_md TEXT NOT NULL,
    points REAL NOT NULL DEFAULT 1,
    options_json TEXT NOT NULL DEFAULT '[]',
    answer_json TEXT NOT NULL DEFAULT 'null',
    explanation_md TEXT NOT NULL DEFAULT '',
    rubric_md TEXT NOT NULL DEFAULT ''
  );
  INSERT INTO questions_new SELECT id, test_id, position, type, prompt_md, points, options_json, answer_json, explanation_md, rubric_md FROM questions;
  DROP TABLE questions;
  ALTER TABLE questions_new RENAME TO questions;
  CREATE INDEX idx_questions_test ON questions(test_id, position);
  CREATE TABLE lab_states (
    attempt_id INTEGER NOT NULL REFERENCES attempts(id) ON DELETE CASCADE,
    question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
    log_json TEXT,
    screen TEXT,
    hist_json TEXT,
    started_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    expired_at TEXT,
    PRIMARY KEY (attempt_id, question_id)
  );
  CREATE INDEX idx_lab_states_expiry ON lab_states(expires_at);
  `,
  },
];

function migrate() {
  db.exec('CREATE TABLE IF NOT EXISTS schema_version (v INTEGER NOT NULL)');
  const row = db.prepare('SELECT v FROM schema_version').get();
  let v = row ? row.v : 0;
  if (!row) db.prepare('INSERT INTO schema_version (v) VALUES (0)').run();
  while (v < MIGRATIONS.length) {
    const m = typeof MIGRATIONS[v] === 'string' ? { sql: MIGRATIONS[v] } : MIGRATIONS[v];
    // Foreign keys can only be switched off outside a transaction.
    if (m.fkOff) db.exec('PRAGMA foreign_keys = OFF');
    db.exec('BEGIN');
    try {
      db.exec(m.sql);
      if (m.fkOff) {
        const bad = db.prepare('PRAGMA foreign_key_check').all();
        if (bad.length) throw new Error(`Migration ${v + 1} broke ${bad.length} foreign key reference(s)`);
      }
      v += 1;
      db.prepare('UPDATE schema_version SET v = ?').run(v);
      db.exec('COMMIT');
    } catch (e) {
      db.exec('ROLLBACK');
      throw e;
    } finally {
      if (m.fkOff) db.exec('PRAGMA foreign_keys = ON');
    }
  }
}
migrate();

function tx(fn) {
  db.exec('BEGIN');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

const q = {
  get: (sql, ...p) => db.prepare(sql).get(...p),
  all: (sql, ...p) => db.prepare(sql).all(...p),
  run: (sql, ...p) => db.prepare(sql).run(...p),
};

function setting(key, fallback = '') {
  const r = q.get('SELECT value FROM settings WHERE key = ?', key);
  return r ? r.value : fallback;
}
function setSetting(key, value) {
  q.run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, String(value));
}
function audit(userId, action, detail = '') {
  q.run('INSERT INTO audit_log (user_id, action, detail) VALUES (?, ?, ?)', userId || null, action, String(detail).slice(0, 500));
}

module.exports = { db, q, tx, DATA_DIR, setting, setSetting, audit };
