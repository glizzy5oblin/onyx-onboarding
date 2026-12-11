'use strict';
// Builds the Onyx course packages (seed/onyx-*.json) from seed-src/onyx/<course>/.
// Run: node seed-src/build-onyx.js
// The facts come from reference/ONYX-STACK.md; keep the two in step.
const fs = require('node:fs');
const path = require('node:path');
const { buildCourse, COURSE_DIRS } = require('./onyx/common');

for (const dir of COURSE_DIRS) {
  if (!fs.existsSync(path.join(dir, 'index.js'))) { console.log(`skip ${path.basename(dir)} (no index.js yet)`); continue; }
  const { slug, pkg } = buildCourse(dir);
  const out = path.join(__dirname, '..', 'seed', `${slug}.json`);
  fs.writeFileSync(out, JSON.stringify(pkg, null, 2));
  const qs = pkg.tests.reduce((s, t) => s + t.questions.length, 0);
  console.log(`Wrote ${path.relative(process.cwd(), out)}: ${pkg.lessons.length} lessons, ${pkg.tests.length} tests, ${qs} questions`);
}
