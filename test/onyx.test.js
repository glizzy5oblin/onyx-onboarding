'use strict';
// Checks the Onyx course packages built from seed-src/onyx/: structure, answers, diagrams, labs, and the facts rules.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { buildCourse, COURSE_DIRS } = require('../seed-src/onyx/common');

const courses = COURSE_DIRS.filter((d) => fs.existsSync(path.join(d, 'index.js'))).map((d) => ({ dir: d, ...buildCourse(d) }));

test('every Onyx course package is well formed', () => {
  assert.ok(courses.length >= 1);
  for (const { slug, pkg } of courses) {
    assert.ok(pkg.course.title && pkg.course.summary && pkg.course.description_md, `${slug}: course text`);
    assert.ok(pkg.lessons.length >= 3, `${slug}: lessons`);
    const weights = pkg.tests.reduce((s, t) => s + t.weight, 0) + (pkg.course.labs_weight || 0);
    assert.equal(Math.round(weights), 100, `${slug}: weights add to 100`);
    for (const t of pkg.tests) {
      assert.ok(t.questions.length, `${slug} / ${t.title}: questions`);
      t.questions.forEach((q, i) => {
        const where = `${slug} / ${t.title} / Q${i + 1}`;
        assert.ok(q.prompt_md && q.points > 0, `${where}: prompt and points`);
        if (q.type === 'single') assert.ok(Number.isInteger(q.answer) && q.answer >= 0 && q.answer < q.options.length, `${where}: answer index`);
        if (q.type === 'multi') assert.ok(q.answer.length && q.answer.every((a) => a >= 0 && a < q.options.length), `${where}: answer indexes`);
        if (q.type === 'order') assert.ok(q.options.length >= 3, `${where}: order needs 3+ items`);
        if (q.type === 'truefalse') assert.equal(typeof q.answer, 'boolean', `${where}: true/false`);
        if (q.type === 'short') assert.ok(q.answer.accepted.length, `${where}: accepted answers`);
        if (q.type === 'numeric') assert.ok(Number.isFinite(q.answer.value), `${where}: numeric value`);
        if (q.type === 'long') assert.ok(q.rubric_md, `${where}: rubric`);
        if (['single', 'multi'].includes(q.type)) assert.equal(new Set(q.options).size, q.options.length, `${where}: duplicate options`);
      });
    }
  }
});

test('Onyx lessons render, and every diagram draws', () => {
  const { md } = require('../src/render');
  for (const { slug, pkg } of courses) {
    for (const l of pkg.lessons) {
      const html = md(l.body_md);
      assert.ok(!html.includes('diagram-error'), `${slug} / ${l.title}: a diagram failed: ${(html.match(/diagram-error">([\s\S]{0,200})/) || [])[1]}`);
      assert.ok(!/^:::/m.test(html.replace(/<[^>]+>/g, '')), `${slug} / ${l.title}: a ::: block was not recognised`);
    }
  }
});

test('Onyx courses follow the facts rules (ONYX-STACK.md)', () => {
  const banned = [
    [/air[- ]gapped/i, 'say "the model and client data stay local", not air-gapped'],
    [/\bforge\b(?! of)/i, 'the RTX 3090 test box is fenrir (Forge was the old 5090 server; only mention it as history)'],
    [/100\.111\.|@beardenfirm|@bearden\.cpa|Cimbar|Charles|Susan|Watts|United Minerals|Wingfield/, 'personal or client data'],
    [/\b(333|240\+?) tests\b|\b(8|10|13) crates\b|8787/, 'open question: crate and test counts, port 8787'],
  ];
  for (const { slug, pkg } of courses) {
    const text = JSON.stringify(pkg);
    for (const [re, why] of banned) {
      const m = text.match(re);
      if (m && !(re.source.includes('forge') && /Forge[^"]{0,80}(old|5090|history|historical)|(old|5090|historical)[^"]{0,80}Forge/i.test(text))) {
        assert.fail(`${slug}: "${m[0]}" — ${why}`);
      }
    }
  }
});

test('Onyx terminal labs: each scripted solution finishes every task and the server replay agrees', () => {
  const labsFile = path.join(__dirname, '..', 'seed-src', 'onyx', 'toolchain', 'labs.js');
  if (!fs.existsSync(labsFile)) return;
  const { parseTerminalBlocks } = require('../src/render');
  const { Exercise, verifyExercise, CHECK_KINDS } = require('../public/gitsim');
  const { solve } = require('./solutions');
  const labs = require(labsFile);
  for (const [name, lab] of Object.entries(labs)) {
    const [cfg] = parseTerminalBlocks(lab.block);
    for (const t of cfg.tasks) for (const c of String(t.check).split('&&')) {
      const kind = c.trim().replace(/^!/, '').split(/\s+/)[0];
      assert.ok(CHECK_KINDS.has(kind), `${name}: unknown check "${kind}"`);
    }
    assert.equal(new Exercise(cfg).done, 0, `${name}: a task is complete before anything is typed`);
    const { ex, transcript } = solve(cfg, lab.solution);
    assert.equal(ex.done, cfg.tasks.length, `${name}: stuck on task ${ex.done + 1} "${cfg.tasks[ex.done] && cfg.tasks[ex.done].text}"\n${transcript.slice(-10).join('\n')}`);
    const v = verifyExercise(cfg, JSON.parse(JSON.stringify(ex.log)));
    assert.ok(v.ok, `${name}: server replay stopped at task ${v.done + 1} (${v.error || ''})`);
  }
});

test('the built seed files match the sources', () => {
  for (const { slug, pkg } of courses) {
    const file = path.join(__dirname, '..', 'seed', `${slug}.json`);
    assert.ok(fs.existsSync(file), `${slug}: run node seed-src/build-onyx.js`);
    assert.deepEqual(JSON.parse(fs.readFileSync(file, 'utf8')), JSON.parse(JSON.stringify(pkg)), `${slug}: seed is stale; run node seed-src/build-onyx.js`);
  }
});
