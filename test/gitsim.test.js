'use strict';
// Unit tests for the in-browser git simulator used by lesson practice terminals.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Sim, fromExercise, strip, merge3 } = require('../public/gitsim');

function shell(sim = new Sim({ user: 'Nicho' })) {
  const run = (cmd, expectCode = 0) => {
    const r = sim.run(cmd);
    const out = strip(r.out);
    if (expectCode !== null) assert.equal(r.code || 0, expectCode, `"${cmd}" exited ${r.code}:\n${out}`);
    return out;
  };
  return { sim, run };
}
function repo() {
  const t = shell();
  t.run('git init');
  t.run('echo "one" > a.txt && git add a.txt && git commit -m "first"');
  return t;
}

test('init, status, add, commit, log, show', () => {
  const { sim, run } = shell();
  assert.match(run('git status', 128), /not a git repository/);
  assert.match(run('mkdir lab1 && cd lab1 && git init'), /Initialized empty Git repository in .*lab1\/\.git/);
  assert.match(run('ls -a'), /\.git/);
  run('echo "hello" > notes.txt');
  assert.match(run('git status'), /Untracked files:[\s\S]*notes\.txt/);
  run('git add notes.txt');
  assert.match(run('git status'), /Changes to be committed:[\s\S]*new file:\s+notes\.txt/);
  assert.match(run('git commit -m "docs: add notes"'), /\[main \(root-commit\) [0-9a-f]{7}\] docs: add notes/);
  assert.match(run('git status'), /nothing to commit, working tree clean/);
  const hash = sim.s.repo.branches.main.slice(0, 7);
  assert.match(run('git log'), new RegExp(`commit ${hash}[0-9a-f]+ \\(HEAD -> main\\)`));
  assert.match(run(`git show ${hash}`), /\+hello/);
  assert.ok(sim.check('repo lab1 && committed notes.txt contains hello && clean && commits >= 1'));
});

test('hashes are deterministic for the same commands', () => {
  const a = repo(), b = repo();
  assert.equal(a.sim.s.repo.branches.main, b.sim.s.repo.branches.main);
});

test('diff, diff --staged, restore, gitignore', () => {
  const { sim, run } = repo();
  run('echo "two" >> a.txt');
  assert.match(run('git diff'), /\+two/);
  assert.equal(run('git diff --staged'), '');
  run('git add a.txt');
  assert.equal(run('git diff'), '');
  assert.match(run('git diff --staged'), /\+two/);
  run('git restore --staged a.txt');
  assert.ok(sim.check('unstaged a.txt'));
  run('git restore a.txt');
  assert.ok(sim.check('clean'));
  run('echo "*.log" > .gitignore && echo "noise" > debug.log');
  const st = run('git status');
  assert.match(st, /\.gitignore/);
  assert.doesNotMatch(st, /debug\.log/);
  assert.match(run('git add debug.log', 1), /ignored by one of your \.gitignore files/);
  assert.ok(sim.check('ignored debug.log'));
});

test('add -p stages one hunk at a time', () => {
  const { sim, run } = shell();
  run('git init');
  run('printf "1\\n2\\n3\\n4\\n5\\n6\\n7\\n8\\n9\\n10\\n11\\n12\\n" > f.txt && git add f.txt && git commit -m base');
  sim.s.files['f.txt'] = 'ONE\n2\n3\n4\n5\n6\n7\n8\n9\n10\n11\nTWELVE\n';
  let r = sim.run('git add -p');
  assert.ok(r.prompt, 'expected a prompt');
  assert.match(strip(r.prompt.text), /\(1\/2\) Stage this hunk/);
  r = r.prompt.answer('y');
  assert.match(strip(r.prompt.text), /\(2\/2\)/);
  r = r.prompt.answer('n');
  assert.equal(r.prompt, undefined);
  assert.equal(sim.s.repo.index['f.txt'], 'ONE\n2\n3\n4\n5\n6\n7\n8\n9\n10\n11\n12\n');
  assert.ok(sim.check('staged f.txt && unstaged f.txt'));
});

test('branches, switch, stash, refusing to overwrite local changes', () => {
  const { sim, run } = repo();
  run('git switch -c nicho/add-readme');
  run('echo "# Readme" > README.md && git add README.md && git commit -m "docs: add readme"');
  run('git switch main');
  assert.equal(sim.isFile('README.md'), false);
  assert.match(run('git log --oneline --graph --all'), /nicho\/add-readme/);
  run('git switch -c nicho/add-license main');
  run('echo "MIT" > LICENSE && git add LICENSE && git commit -m "docs: add license"');
  run('echo "edit" >> LICENSE');
  assert.match(run('git switch nicho/add-readme', 1), /would be overwritten by checkout:\n\tLICENSE/);
  run('echo "change one" > a.txt');
  assert.match(run('git stash'), /Saved working directory and index state WIP on nicho\/add-license/);
  assert.ok(sim.check('clean && stash == 1'));
  run('git switch nicho/add-readme');
  run('git switch nicho/add-license');
  assert.match(run('git stash pop'), /Dropped refs\/stash@\{0\}/);
  assert.equal(sim.s.files['LICENSE'], 'MIT\nedit\n');
  assert.equal(sim.s.files['a.txt'], 'change one\n');
  assert.ok(sim.check('stash == 0 && unstaged a.txt && unstaged LICENSE'));
  // An edit to a file that is the same on both branches comes along when you switch.
  run('git stash');
  run('echo "carried" > a.txt');
  assert.match(run('git switch main'), /M\ta\.txt[\s\S]*Switched to branch 'main'/);
  assert.equal(sim.s.files['a.txt'], 'carried\n');
  assert.match(run('git branch bad..name', 128), /not a valid branch name/);
});

test('amend changes the hash; fixup + autosquash rebase gives clean history', () => {
  const { sim, run } = repo();
  run('echo x > b.txt && git add b.txt && git commit -m "feat: ad b"');
  const before = sim.s.repo.branches.main;
  run('git commit --amend -m "feat: add b"');
  assert.notEqual(sim.s.repo.branches.main, before);
  assert.equal(sim.revList([sim.headId()]).length, 2);

  run('git switch -c nicho/work');
  run('echo "a" > c.txt && git add c.txt && git commit -m "feat: add c"');
  run('echo "b" > d.txt && git add d.txt && git commit -m "test: add d"');
  run('echo "a fixed" > c.txt && git add c.txt && git commit --fixup HEAD~1');
  run('echo "b fixed" > d.txt && git add d.txt && git commit -m "fixup! test: add d"');
  assert.match(run('git log --oneline'), /fixup! feat: add c/);
  assert.match(run('git rebase --autosquash main'), /Successfully rebased/);
  const log = run('git log --oneline main..');
  assert.equal(log.split('\n').length, 2);
  assert.doesNotMatch(log, /fixup!/);
  assert.equal(sim.s.files['c.txt'], 'a fixed\n');
  assert.ok(sim.check('branch-commits nicho/work == 2 main && log-lacks ^fixup!'));
});

test('interactive rebase through the editor can drop a commit', () => {
  const { sim, run } = repo();
  run('echo "API_KEY=fake-123" > config.txt && git add config.txt && git commit -m "add config"');
  run('git rm config.txt && git commit -m "remove config"');
  assert.match(run('git log -p | grep fake-123'), /fake-123/);
  assert.ok(!sim.check('history-lacks fake-123'));
  const r = sim.run('git rebase -i HEAD~2');
  assert.ok(r.editor);
  assert.match(r.editor.text, /^pick [0-9a-f]{7} add config\npick [0-9a-f]{7} remove config/);
  const done = r.editor.save(r.editor.text.replace(/^pick/gm, 'drop'));
  assert.match(strip(done.out), /Successfully rebased/);
  assert.equal(run('git log -p --all | grep fake-123', 1), '');
  assert.ok(sim.check('history-lacks fake-123'));
});

test('squash merge, branch -d warning, diff shows nothing, -D deletes', () => {
  const { sim, run } = repo();
  run('git switch -c nicho/feature');
  run('echo 1 > f1 && git add f1 && git commit -m "feat: one"');
  run('echo 2 > f2 && git add f2 && git commit -m "feat: two"');
  run('git switch main');
  assert.match(run('git merge --squash nicho/feature'), /Squash commit -- not updating HEAD/);
  run('git commit -m "feat: add the feature (#12)"');
  assert.match(run('git branch -d nicho/feature', 1), /not fully merged/);
  assert.equal(run('git diff main nicho/feature'), '');
  assert.match(run('git branch -D nicho/feature'), /Deleted branch nicho\/feature/);
  assert.ok(sim.check('linear && nobranch nicho/feature && commits == 2'));
});

test('remotes: fetch, pull, push -u, teammate pushes, force-with-lease refuses stale info', () => {
  const sim = fromExercise({
    user: 'Nicho',
    setup: ['git init', 'echo "Modesty" > README.md', 'git add README.md', 'git commit -m "docs: add readme"', '@origin', '@teammate main | README.md | Modesty, by Jeff | docs: retitle readme'],
    teammates: ['nicho/add-notes | jeff.txt | from jeff | docs: add jeff note'],
  });
  const { run } = shell(sim);
  assert.match(run('git status'), /up to date with 'origin\/main'/);
  assert.match(run('git fetch'), /main\s+-> origin\/main/);
  assert.match(run('git status'), /behind 'origin\/main' by 1 commit/);
  assert.match(run('git pull'), /Fast-forward/);
  assert.equal(sim.s.files['README.md'], 'Modesty, by Jeff\n');

  run('git switch -c nicho/add-notes');
  run('echo "notes" > notes.md && git add notes.md && git commit -m "docs: add notes"');
  assert.match(run('git push', 128), /has no upstream branch/);
  assert.match(run('git push -u origin nicho/add-notes'), /\[new branch\][\s\S]*set up to track 'origin\/nicho\/add-notes'/);
  assert.ok(sim.check('pushed nicho/add-notes && upstream nicho/add-notes origin/nicho/add-notes && synced'));

  assert.match(run('teammate'), /pushed 1 commit to nicho\/add-notes/);
  run('echo "more notes" >> notes.md && git commit -a --amend -m "docs: add meeting notes"');
  assert.match(run('git push --force-with-lease', 1), /\(stale info\)/);
  assert.match(run('git push', 1), /\(fetch first\)/);
  run('git fetch');
  assert.match(run('git branch -vv'), /ahead 1, behind 2|ahead 1, behind 1/);
  assert.match(run('git pull', 128), /divergent branches/);
  assert.match(run('git pull --rebase', 1), /CONFLICT \(add\/add\)|CONFLICT \(content\)/);
  run('echo "notes" > notes.md && echo "more notes" >> notes.md && git add notes.md');
  assert.match(run('git rebase --continue'), /Successfully rebased/);
  assert.match(run('git push'), /nicho\/add-notes -> nicho\/add-notes/);
  assert.ok(sim.check('synced && pushed nicho/add-notes'));
});

test('rebase conflict: resolve and continue, or abort with nothing changed', () => {
  const sim = fromExercise({
    setup: ['git init', 'echo "Title" > README.md', 'git add . && git commit -m init', '@origin', '@teammate main | README.md | Jeff title | docs: jeff title',
      'git switch -c nicho/add-notes', 'echo "Nicho title" > README.md', 'git commit -am "docs: nicho title"'],
  });
  const { run } = shell(sim);
  run('git fetch');
  const before = sim.s.repo.branches['nicho/add-notes'];
  assert.match(run('git rebase origin/main', 1), /CONFLICT \(content\): Merge conflict in README\.md/);
  assert.ok(sim.check('rebasing && conflict README.md'));
  assert.match(sim.prompt().branch, /REBASE 1\/1/);
  run('git rebase --abort');
  assert.equal(sim.s.repo.branches['nicho/add-notes'], before);
  assert.ok(sim.check('on nicho/add-notes && no-op && clean'));
  run('git rebase origin/main', 1);
  assert.match(sim.s.files['README.md'], /<<<<<<< HEAD\nJeff title\n=======\nNicho title\n>>>>>>> /);
  assert.match(run('git rebase --continue', 1), /needs merge/);
  run('echo "Nicho and Jeff title" > README.md && git add README.md');
  assert.match(run('git rebase --continue'), /Successfully rebased and updated refs\/heads\/nicho\/add-notes/);
  assert.ok(sim.check('ancestor origin/main HEAD && linear && no-op'));
});

test('merge conflict, then commit', () => {
  const { sim, run } = repo();
  run('git switch -c other && echo "other" > a.txt && git commit -am "other"');
  run('git switch main && echo "mine" > a.txt && git commit -am "mine"');
  assert.match(run('git merge other', 1), /Automatic merge failed/);
  assert.match(sim.prompt().branch, /MERGING/);
  assert.match(run('git commit -m x', 128), /unmerged files/);
  run('echo "both" > a.txt && git add a.txt && git commit -m "Merge other"');
  assert.ok(sim.check('merge-commit && no-op'));
});

test('reflog recovers reset --hard and a deleted branch; revert undoes a pushed commit', () => {
  const { sim, run } = repo();
  run('echo 2 > a.txt && git commit -am two');
  run('echo 3 > a.txt && git commit -am three');
  const tip = sim.s.repo.branches.main;
  assert.match(run('git reset --hard HEAD~2'), /HEAD is now at [0-9a-f]{7} first/);
  assert.match(run('git reflog'), /HEAD@\{1\}: commit: three/);
  run('git reset --hard HEAD@{1}');
  assert.equal(sim.s.repo.branches.main, tip);
  run('git switch -c doomed && echo d > d.txt && git add d.txt && git commit -m doomed && git switch main');
  const doomed = sim.s.repo.branches.doomed;
  run('git branch -D doomed');
  run(`git branch doomed ${doomed.slice(0, 7)}`);
  assert.ok(sim.check('branch doomed'));
  assert.match(run('git revert HEAD --no-edit'), /Revert "three"/);
  assert.equal(sim.s.files['a.txt'], '2\n');
});

test('bisect finds the commit that added BUG', () => {
  const { sim, run } = shell();
  run('git init');
  for (let i = 1; i <= 8; i++) run(`echo "line ${i}${i === 5 ? ' BUG' : ''}" >> app.txt && git add app.txt && git commit -q -m "commit ${i}"`);
  run('git bisect start && git bisect bad HEAD && git bisect good HEAD~7');
  let guard = 0;
  while (!sim.s.repo.bisect.found && guard++ < 10) {
    const has = sim.run('grep -q BUG app.txt').code === 0;
    run(`git bisect ${has ? 'bad' : 'good'}`);
  }
  assert.ok(sim.check('bisect-found ^commit 5$'));
  run('git bisect reset');
  assert.ok(sim.check('on main && no-op'));
});

test('tags, protected branch, unknown commands', () => {
  const sim = fromExercise({ setup: ['git init', 'touch a && git add a && git commit -m init', '@origin'], protect: ['main'] });
  const { run } = shell(sim);
  run('git tag -a v1.0 -m "First release"');
  assert.match(run('git show v1.0'), /tag v1\.0[\s\S]*First release/);
  assert.ok(sim.check('annotated v1.0'));
  assert.match(run('git tag -d v1.0'), /Deleted tag 'v1\.0'/);
  run('echo x > a && git commit -am change');
  assert.match(run('git push', 1), /protected branch hook declined/);
  assert.match(run('git frobnicate', 1), /not a git command/);
  assert.match(run('git format-patch', 1), /not simulated/);
  assert.match(run('rm -rf /', 1), /refusing/);
});

test('shell: quoting, pipes, redirects, chaining, editor', () => {
  const { sim, run } = shell();
  run('echo "a b" > "my file.txt"');
  assert.equal(sim.s.files['my file.txt'], 'a b\n');
  run("echo 'c' >> 'my file.txt'");
  assert.equal(run('cat "my file.txt" | grep -c .'), '2');
  assert.equal(run('false && echo no || echo yes'), 'yes');
  const r = sim.run('nano notes.txt');
  r.editor.save('typed in editor');
  assert.equal(sim.s.files['notes.txt'], 'typed in editor\n');
  assert.match(run('frob', 127), /command not found/);
});

test('state survives a save and reload', () => {
  const { sim, run } = repo();
  run('git switch -c x && echo y > y && git add y');
  const copy = Sim.load(JSON.parse(JSON.stringify(sim.toJSON())));
  assert.equal(strip(copy.run('git status').out), strip(sim.run('git status').out));
  assert.match(strip(copy.run('git commit -m y').out), /\[x [0-9a-f]{7}\] y/);
});

test('merge3 merges separate edits and marks overlapping ones', () => {
  const base = '1\n2\n3\n4\n5\n6\n7\n8\n';
  assert.deepEqual(merge3(base, base.replace('1\n', 'one\n'), base.replace('8\n', 'eight\n'), 'a', 'b'), { text: 'one\n2\n3\n4\n5\n6\n7\neight\n', conflict: false });
  assert.equal(merge3(base, base.replace('4', 'x'), base.replace('4', 'y'), 'a', 'b').conflict, true);
});

test('every check in the seeded course parses and the setups run', () => {
  const pkg = require('../seed/git-course.json');
  const { parseTerminalBlocks } = require('../src/render');
  let n = 0;
  for (const l of pkg.lessons) {
    for (const cfg of parseTerminalBlocks(l.body_md)) {
      n++;
      const sim = fromExercise(cfg);
      for (const t of cfg.tasks) assert.equal(typeof sim.check(t.check, []), 'boolean');
    }
  }
  assert.ok(n >= 12, `expected terminals in the seeded lessons, found ${n}`);
});

// Replays each exercise's scripted solution the way the browser widget does, and checks every task completes.
test('every seeded practice terminal can be completed', () => {
  const { parseTerminalBlocks } = require('../src/render');
  const T = require('../seed-src/terminals');
  const exercises = [];
  T.units.forEach((u, i) => {
    const cfgs = parseTerminalBlocks(u.block);
    const sols = u.solutions || [u.solution];
    assert.equal(cfgs.length, sols.length, `unit ${i + 1}: one solution per terminal`);
    cfgs.forEach((cfg, k) => exercises.push({ name: `Unit ${i + 1}: ${cfg.title}`, cfg, sol: sols[k] }));
  });
  for (const x of [T.lesson1, T.capstone]) { const [cfg] = parseTerminalBlocks(x.block); exercises.push({ name: cfg.title, cfg, sol: x.solution }); }

  const { solve } = require('./solutions');
  const { Exercise, verifyExercise } = require('../public/gitsim');
  for (const { name, cfg, sol } of exercises) {
    assert.equal(new Exercise(cfg).done, 0, `${name}: task 1 is already complete before the learner types anything`);
    const { ex, transcript } = solve(cfg, sol);
    assert.equal(ex.done, cfg.tasks.length, `${name}: stuck on task ${ex.done + 1} "${cfg.tasks[ex.done] && cfg.tasks[ex.done].text}"\n--- transcript tail ---\n${transcript.slice(-12).join('\n')}`);
    // The server's check: replaying the input log from scratch reaches the same end.
    const v = verifyExercise(cfg, JSON.parse(JSON.stringify(ex.log)));
    assert.ok(v.ok, `${name}: the server replay stopped at task ${v.done + 1} (${v.error || 'no error'})`);
  }
});

test('the server replay refuses logs that do not finish the exercise', () => {
  const { parseTerminalBlocks } = require('../src/render');
  const { verifyExercise } = require('../public/gitsim');
  const { solve } = require('./solutions');
  const T = require('../seed-src/terminals');
  const [cfg] = parseTerminalBlocks(T.units[0].block);
  const { ex } = solve(cfg, T.units[0].solution);
  assert.ok(verifyExercise(cfg, ex.log).ok);
  assert.equal(verifyExercise(cfg, ex.log.slice(0, -1)).ok, false, 'one input short');
  assert.equal(verifyExercise(cfg, []).ok, false, 'empty');
  assert.equal(verifyExercise(cfg, 'nope').ok, false, 'not a list');
  assert.equal(verifyExercise(cfg, [{ x: 1 }]).ok, false, 'unknown entry');
  assert.equal(verifyExercise(cfg, [{ e: 'text' }]).ok, false, 'editor text with no editor open');
  assert.equal(verifyExercise(cfg, new Array(6000).fill({ c: 'ls' })).ok, false, 'too long');
});

test('diagrams: commit graphs come from the simulator; panels snapshot the graph; bad blocks show an error', () => {
  const { renderDiagram, diagrams } = require('../src/diagrams');
  const html = renderDiagram('gitgraph', 'Merge vs rebase', `commit: one
git switch -c feature
commit: two
git switch main
commit: three
panel: Before
git merge --no-ff feature -m "Merge feature"
panel: After merge
from: Before
git switch feature
git rebase main
show: lost
panel: After rebase`);
  const imgs = [...html.matchAll(/<img class="diagram-img" src="data:image\/svg\+xml;base64,([^"]+)" alt="([^"]*)"/g)];
  assert.equal(imgs.length, 3);
  const svg = imgs.map((m) => Buffer.from(m[1], 'base64').toString());
  assert.doesNotMatch(svg[0], /Merge feature/);
  assert.match(svg[1], /Merge feature/);
  assert.doesNotMatch(svg[2], /Merge feature/, 'the rebase panel starts again from Before');
  assert.match(svg[2], /stroke-dasharray="3 3"/, 'lost commits are drawn dashed');
  assert.match(imgs[0][2], /Before\. Commit graph/);
  for (const s of svg) assert.doesNotMatch(s, /\sstyle=/, 'no inline styles (CSP)');
  assert.match(renderDiagram('flow', '', 'box: A | x\nbox: B\narrow: 1 -> 2 | go'), /diagram-flow/);
  assert.match(renderDiagram('flow', '', 'box: A\narrow: 1 -> 3 | nowhere'), /diagram-error/);
  assert.match(renderDiagram('gitgraph', '', 'commit: a\npanel: P\ncommit: b'), /diagram-error/, 'commands after the last panel');
  assert.match(renderDiagram('gitgraph', '', 'git frobnicate'), /diagram-error/);
  assert.match(diagrams('Text\n\n:::diagram steps Flow\nstep: One | first\nstep: Two\n:::\n'), /diagram-steps/);
});

test('every check in the bundled course uses a check name the simulator knows', () => {
  const { CHECK_KINDS } = require('../public/gitsim');
  const { parseTerminalBlocks } = require('../src/render');
  const pkg = require('../seed/git-course.json');
  const blocks = [...pkg.lessons.map((l) => l.body_md), ...pkg.tests.flatMap((t) => t.questions.filter((x) => x.type === 'terminal').map((x) => x.answer.block))];
  let n = 0;
  for (const cfg of blocks.flatMap(parseTerminalBlocks)) {
    for (const t of cfg.tasks) {
      for (const part of t.check.split(/\s+&&\s+/)) { n++; assert.ok(CHECK_KINDS.has(part.replace(/^!\s*/, '').split(/\s+/)[0]), `${cfg.title}: ${part}`); }
    }
  }
  assert.ok(n > 100);
});

test('test labs: each scripted solution finishes every task, and a replay of its log restores the same state', () => {
  const { replayExercise, verifyExercise, Exercise } = require('../public/gitsim');
  const { parseTerminalBlocks } = require('../src/render');
  const { solve } = require('./solutions');
  const labs = require('../seed-src/testlabs');
  const pkg = require('../seed/git-course.json');
  const shipped = pkg.tests.flatMap((t) => t.questions.filter((x) => x.type === 'terminal').map((x) => x.answer.block));
  assert.equal(shipped.length, Object.keys(labs).length);
  for (const [name, lab] of Object.entries(labs)) {
    assert.ok(shipped.includes(lab.block), `${name} is in the course package`);
    const cfg = parseTerminalBlocks(lab.block)[0];
    assert.equal(new Exercise(cfg).done, 0, `${name}: no task is done before the learner starts`);
    assert.ok(cfg.tasks.every((t) => !t.hint), `${name}: test labs carry no hints`);
    const { ex } = solve(cfg, lab.solution);
    assert.ok(ex.complete, `${name}: ${ex.done}/${ex.tasks.length}`);
    const log = JSON.parse(JSON.stringify(ex.log));
    const again = replayExercise(cfg, log);
    assert.equal(again.done, ex.done);
    assert.deepEqual(again.sim.toJSON(), ex.sim.toJSON(), `${name}: replay reproduces the repository`);
    assert.equal(verifyExercise(cfg, log).ok, true);
    assert.throws(() => replayExercise(cfg, [...log, { nope: 1 }]), /bad entry/);
  }
});
