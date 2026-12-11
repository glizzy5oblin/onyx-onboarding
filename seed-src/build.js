'use strict';
// Builds seed/git-course.json from the course guide (guide.md), the extra lessons in lessons/,
// and the tests defined below. Run: node seed-src/build.js
// Tests are adapted from "Git from zero" and its mentor answer key. Open-ended questions were turned into
// auto-graded ones where the answer is unambiguous; the rest are written answers graded by a mentor with a rubric.
const fs = require('node:fs');
const path = require('node:path');

const here = __dirname;
const guide = fs.readFileSync(path.join(here, 'guide.md'), 'utf8').replace(/\*\*\*\*/g, '');
const lessonFile = (f) => fs.readFileSync(path.join(here, 'lessons', f), 'utf8');
const terminals = require('./terminals');
const testlabs = require('./testlabs');

// ---- Split the guide into its intro and units ----
const sections = guide.split(/^## /m);
const intro = sections.find((s) => s.startsWith('How this course works'));
const units = sections.filter((s) => /^Unit \d+:/.test(s));
if (units.length !== 11) throw new Error(`Expected 11 units, found ${units.length}`);

const diagrams = require('./diagrams');
// Put a unit's diagrams in place: before an exact line of the text, or in place of a passage.
function placeDiagrams(body, list, where) {
  for (const d of list) {
    if (d.replace) {
      if (!d.replace.test(body)) throw new Error(`${where}: diagram passage not found: ${d.replace}`);
      body = body.replace(d.replace, `${d.block}\n`);
    } else {
      if (!body.includes(d.before)) throw new Error(`${where}: diagram anchor not found: ${d.before}`);
      body = body.replace(d.before, `${d.block}\n\n${d.before}`);
    }
  }
  return body;
}

const unitMinutes = [60, 75, 60, 60, 75, 90, 75, 75, 60, 75, 60];
const lessons = [];
lessons.push({
  title: 'How this course works',
  body_md: `# How this course works\n\n${diagrams.intro}\n\n` +
    intro.replace(/^How this course works\s*/, '') +
    `\n\n**How this site works.** Lessons open in order. Read each one, then complete its practice lab: a simulated shell with git, right in the page (nothing you type there touches a real computer). When every task in the lab is green, the next lesson unlocks. Then do the lab for real in your own terminal and show your mentor, who signs it off. Tests are assigned to you separately and appear on your home page when they open. Quizzes allow two attempts; exams allow one.\n\nMark this page complete at the bottom to open Unit 1.`,
  mentor_notes_md: `**Open assumptions to confirm with Jeff before teaching:**\n\n- The dev remote is named \`origin\`.\n- Who writes the squash commit message (Nicho in the PR title, or Jeff at merge time).\n- How to treat \`cargo fmt\` until the baseline formatting change lands.\n- Jeff leads any history scrub after a leaked secret.\n- Commit scopes: optional, naming the crate without the \`modesty-\` prefix (guess).\n\n**Grading weights** are set on the course and tests: quizzes 20% in total, labs 20% (sign-offs), midterm 20%, final practical 40%. The final has automatic-fail items; tick "Automatic fail" when grading if one happens.`,
  est_minutes: 20, requires_signoff: false,
});
units.forEach((u, i) => {
  let body = `# ${u.trimEnd()}\n`;
  body = placeDiagrams(body, diagrams.units[i], `Unit ${i + 1}`);
  body += `\n\n## Practice lab\n\nWork through the lab here first: a simulated terminal with git, with tasks that tick off as you go and a live graph of your commits underneath. **Turn every task green to unlock the next lesson.**\n\n${terminals.units[i].block}`;
  body += `\n\nThen do Lab ${i + 1} for real in your own terminal and show your mentor, who signs it off.`;
  lessons.push({
    title: u.split('\n')[0].trim(), body_md: body,
    mentor_notes_md: `Sign off when Nicho can do every lab step and explain the output in their own words. Watch for the habits in this unit, not just the end state.`,
    est_minutes: unitMinutes[i], requires_signoff: true,
  });
  if (i === 1) {
    lessons.push({
      title: 'Lesson 1: Commits, the index and HEAD',
      body_md: lessonFile('deep-dive-lesson-1.md')
        .replace(/^::placeholder\[Video: the three places, animated\].*\n/m, `${diagrams.threePlaces}\n\n${diagrams.lesson1}\n`)
        .replace('## Five common mistakes', `### Practice lab\n\nRun the eight steps in this simulated terminal first, then on your own machine. Turn every task green to unlock the next lesson.\n\n${terminals.lesson1.block}\n\n## Five common mistakes`),
      mentor_notes_md: 'The long version of Units 1 and 2 (guess: placed after Unit 2 as extra reading; move it if it replaces them). Test 1 checks this lesson. The lab assumes Linux or macOS (sed, cat); on Windows use Git Bash.',
      est_minutes: 150, requires_signoff: false,
    });
  }
});
lessons.push({
  title: 'Capstone lab: from Task order to squash merge',
  body_md: lessonFile('capstone.md')
    .replace(/^::placeholder\[Video: capstone walkthrough\].*\n/m, `${diagrams.capstone}\n`)
    .replace('## Checkoff', `## Rehearse in the practice lab\n\nA dry run of the git steps, with Jeff simulated. Turn every task green to complete the course's practice labs. It does not replace the real lab: scripts, patches and the report back happen on your machine.\n\n${terminals.capstone.block}\n\n## Checkoff`),
  mentor_notes_md: fs.readFileSync(path.join(here, 'capstone-mentor.md'), 'utf8'),
  est_minutes: 90, requires_signoff: true,
});

// ---- Question helpers ----
const single = (prompt_md, options, answer, explanation_md = '', points = 1) => ({ type: 'single', prompt_md, options, answer, explanation_md, points });
const multi = (prompt_md, options, answer, explanation_md = '', points = 1) => ({ type: 'multi', prompt_md, options, answer, explanation_md, points });
const order = (prompt_md, options, explanation_md = '', points = 1) => ({ type: 'order', prompt_md, options, answer: null, explanation_md, points });
const tf = (prompt_md, answer, explanation_md = '', points = 1) => ({ type: 'truefalse', prompt_md, answer, explanation_md, points });
const short = (prompt_md, accepted, explanation_md = '', points = 1, extra = {}) => ({ type: 'short', prompt_md, answer: { accepted, case_sensitive: false, regex: false, ...extra }, explanation_md, points });
const long = (prompt_md, rubric_md, points) => ({ type: 'long', prompt_md, rubric_md, points });
const lab = (l) => ({ type: 'terminal', prompt_md: l.prompt, points: l.points, answer: { block: l.block }, explanation_md: '' });

const quiz = (n, title, questions) => ({
  title: `Quiz ${n}: ${title}`, kind: 'quiz', pass_pct: 70, time_limit_min: 10, max_attempts: 2, feedback: 'answers',
  availability: 'assigned_only', weight: Math.round((20 / 11) * 100) / 100, shuffle: true, published: true,
  description_md: `Closed book, 10 minutes, ${questions.length} questions. Pass mark 70%. You get two attempts; correct answers are shown once you pass or use both.`,
  questions,
});

const tests = [
  require('./test1.js'),
  quiz(1, 'What git is', [
    order('Put the three places a change lives in order, from where you edit to permanent history.', ['Working tree', 'Staging area (index)', 'Repository (`.git`)']),
    tf('GitHub is required to use git.', false, 'Git runs on your machine and works offline. GitHub is just one host.'),
    single('What is HEAD?', ['A pointer to where you are now, usually the checked-out branch, which points at a commit', 'The newest commit on the server', 'The first commit in the repository', 'A backup copy of the `.git` folder'], 0),
    single('Why does editing an old commit change the hash of every commit after it?', ["Each commit's hash includes its parent's hash, so the change ripples forward through every child", 'Git renumbers all commits whenever you save', 'Hashes depend on the time you run `git log`', 'Git deletes and re-creates the whole repository'], 0),
  ]),
  quiz(2, 'Everyday commands', [
    single('What is the difference between `git diff` and `git diff --staged`?', ['`git diff` shows unstaged changes; `--staged` shows what will go into the next commit', '`git diff` shows staged changes; `--staged` shows unstaged ones', 'They are the same', '`--staged` compares your branch with the server'], 0),
    short('You staged `secrets.env` by accident. Type the command that unstages it **without** deleting your edits.', ['git restore --staged secrets.env', 'git restore --staged -- secrets.env', 'git reset secrets.env', 'git reset -- secrets.env', 'git reset HEAD secrets.env', 'git reset HEAD -- secrets.env'], 'Then add it to `.gitignore` so it cannot be staged again.'),
    multi('Why is `git add .` risky? Select all that apply.', ['It stages stray files you have not looked at', 'It can stage build output', 'It can stage secrets such as a `.env` file', 'It pushes to the server immediately', 'It deletes untracked files'], [0, 1, 2], 'It stages everything without you looking. It does not push or delete anything.'),
    single('What does `git add -p` let you do?', ['Stage parts of a file, hunk by hunk, to split work into focused commits', 'Push part of a branch', 'Preview a commit message', 'Pull only some commits'], 0),
  ]),
  quiz(3, 'Branches', [
    order('Put the commands to start a task called "redactor tests" in order, starting on any branch.', ['`git switch main`', '`git pull`', '`git switch -c nicho/redactor-tests`']),
    multi("Which of these branch names follow Modesty's rules? Select all that apply.", ['`nicho/redactor-tests`', '`redactor-tests`', '`Nicho/RedactorTests`', '`nicho/misc`'], [0], 'Only `nicho/redactor-tests`. The others lack the prefix, use capitals, or are vague.'),
    multi('You have uncommitted edits and must switch branches. Which options are safe? Select all that apply.', ['Commit the work on your own branch', '`git stash`, then `git stash pop` later', '`git restore .` and switch', '`git switch -f` to force it'], [0, 1], '`git restore .` and `git switch -f` both throw your edits away.'),
    single('What is a detached HEAD, and how do you keep commits made there?', ['HEAD points at a commit, not a branch. Run `git switch -c nicho/<slug>` before leaving.', 'The server is unreachable. Push as soon as it is back.', 'The `.git/HEAD` file was deleted. Run `git init` again.', 'Your branch was merged. Delete it.'], 0),
  ]),
  quiz(4, 'Writing good commits', [
    short('Rewrite as a Conventional Commit: `Fixed the crash when vault file missing`', ['^fix(\\([a-z0-9_-]+\\))?: (?!(fixed|fixes|fixing)\\b)[a-z].{8,}$'], 'Example: `fix(secrets): handle a missing vault file without crashing`. Type `fix`, lowercase, imperative ("handle", not "fixed"); scope optional. Auto-grading checks the shape; your mentor may adjust the mark.', 1, { regex: true, case_sensitive: true }),
    single('Which type fits: 30% faster token parsing, same output?', ['`perf`', '`feat`', '`fix`', '`refactor`'], 0),
    single('Which type fits: a new `--json` flag?', ['`feat`', '`perf`', '`refactor`', '`docs`'], 0),
    single('Which type fits: moved code into a new module, no behaviour change?', ['`refactor`', '`feat`', '`fix`', '`perf`'], 0),
    single('What belongs in the body of a commit message?', ['Why the change was needed, and anything non-obvious about how', 'A list of every file changed', 'Only the ticket number', 'A copy of the diff'], 0),
    single('When is `git commit --amend` safe?', ['Before the commit is shared, or on your own branch (then push with `--force-with-lease`)', 'Any time; git fixes it up for everyone', 'Only on `main`', 'Never'], 0),
  ]),
  quiz(5, 'Remotes', [
    single('What is the difference between `git fetch` and `git pull`?', ['`fetch` downloads and changes no branches; `pull` fetches and then integrates into your current branch', '`fetch` integrates; `pull` only downloads', 'They are identical', '`fetch` uploads your commits'], 0),
    single('What is `origin/main`, and why can it be out of date?', ["Your local record of the server's `main` at the last fetch; it doesn't update until you fetch again", 'A live view of the server; it is never out of date', 'Your own local `main` branch', "A branch only Jeff can see"], 0),
    single('Which is the only repository you may push Modesty work to?', ['`modesty-dev`', 'The public `modesty` repo', 'The public TIR repo', 'Any fork you own'], 0, 'Never push Modesty work to the public `modesty` repo or the public TIR repo.'),
    single('What does `-u` do in `git push -u origin nicho/x`?', ['Sets the upstream, so later `git push`/`git pull` know where to go and `git status` shows ahead/behind', 'Pushes every branch', 'Forces the push', 'Pushes tags too'], 0),
  ]),
  quiz(6, 'Rebase and conflicts', [
    single('Why does Modesty prefer rebasing your branch onto `main` over merging `main` into it?', ['A straight, easy-to-review branch with no merge commits; merge commits are disabled on the project', 'Rebase uploads faster', 'Merging deletes your commits', 'Rebase runs CI automatically'], 0),
    single('What is the golden rule of rebasing?', ['Only rewrite history no one else is building on: your own branch, never `main` or a shared branch', 'Always rebase `main` onto your branch', 'Never rebase anything', 'Rebase only after pushing'], 0),
    single('Why `--force-with-lease` instead of `--force`?', ["It refuses to overwrite commits on the server that you haven't seen, so you can't wipe out a teammate's push", 'It is faster', 'It also pushes tags', 'It skips CI'], 0),
    order('Put the steps to resolve a conflict during a rebase in order.', ['Run `git status` to find the conflicted files', 'Edit out the markers to the right result', 'Build and test', '`git add` the resolved files', '`git rebase --continue`'], 'You can also `git rebase --abort` to back out at any point.'),
  ]),
  quiz(7, 'Squash merges', [
    single('What does a squash merge do to the commits on your branch?', ["Combines them into one new commit on `main`; the branch's original hashes are not on `main`", 'Moves them onto `main` unchanged', 'Deletes the change entirely', 'Creates a merge commit with two parents'], 0),
    single('After your branch is squash-merged, `git branch -d` refuses to delete it. Why, and what do you do?', ["Git checks by hash and those commits aren't on `main`. Confirm the change is on `main`, then `git branch -D`.", 'The server still has it checked out. Wait and retry.', 'You need admin rights. Ask Jeff.', 'The branch is corrupted. Run `git fsck`.'], 0),
    single('What do `fixup` and `reword` do in an interactive rebase?', ['`fixup` folds a commit into the one above and discards its message; `reword` keeps the commit and lets you edit the message', '`fixup` lets you edit the message; `reword` folds the commit into the one above', '`fixup` deletes the commit; `reword` splits it in two', 'Both change file contents only'], 0),
    single('Why should you not keep working on a branch after it has been squash-merged?', ["New commits would sit on top of commits `main` doesn't have, causing duplicate changes and conflicts. Start fresh from `main`.", 'The branch becomes read-only', 'CI rejects old branches automatically', 'The squash merge deletes your local files'], 0),
  ]),
  quiz(8, 'Review', [
    multi('Which are the four headings of a Modesty change description? Select all that apply.', ['What', 'Why', 'How tested', 'Risk', 'Screenshots', 'Changelog'], [0, 1, 2, 3]),
    single('What does `git diff origin/main...HEAD` show (note the three dots)?', ['The changes your branch adds since it split from `main`, ignoring what `main` gained since', 'Every difference between the two, in both directions', 'Commits on `main` you do not have', 'Only staged changes'], 0),
    single('What is `git range-diff` for?', ['Comparing two versions of a branch (before and after review fixes or a rebase) so the reviewer sees only what changed', 'Comparing two files', 'Listing the commits in a range', 'Making patch files'], 0),
    single('"It compiles" is not evidence for a change on the 3090 box. What is?', ['A real result from the device: a measurement, a log from the run, or a screenshot, tied to the acceptance test', '"Tests pass on my laptop"', 'A clean `git log`', 'No clippy warnings'], 0),
  ]),
  quiz(9, 'Checks and releases', [
    multi('Select the five local checks to run before pushing.', ['`cargo fmt --all -- --check`', '`cargo clippy --workspace --all-targets -- -D warnings`', '`cargo test --workspace`', '`cargo build --release`', '`npm --prefix desktop run check`', '`git push --dry-run`', '`cargo publish`'], [0, 1, 2, 3, 4]),
    single('Who can start a Modesty release, and how?', ['Only Jeff, by pushing a `v*` tag or running the release workflow manually; he then publishes the draft', 'Anyone, by merging to `main`', 'Nicho, by pushing a `release/*` branch', 'CI, every night'], 0),
    tf('When a change is merged to `main`, it is deployed automatically.', false, 'Nothing is deployed. CI runs; that is all.'),
    single('Why should you avoid `git push --tags`?', ['It pushes every local tag, which could publish a `v*` tag and trigger a release build', 'It deletes tags on the server', 'It is slow', 'It rewrites history'], 0),
  ]),
  quiz(10, 'Recovery', [
    single('You ran `git reset --hard HEAD~3` by mistake. How do you get the commits back?', ['`git reflog`, find the commit before the reset, then `git reset --hard <hash>` or `git switch -c nicho/rescue <hash>`', 'You cannot; they are gone', '`git revert HEAD~3`', 'Pull them from the server'], 0),
    single('A bad change is already on `main`. Reset or revert?', ["Revert: it adds a new commit and doesn't rewrite shared history others have pulled", 'Reset: the history stays cleaner', 'Force-push an older `main`', 'Delete `main` and re-create it'], 0),
    single('What is the difference between `reset --soft`, mixed and `--hard`?', ['`--soft` keeps changes staged; mixed (default) keeps them unstaged; `--hard` discards them', '`--soft` discards changes; mixed keeps them staged; `--hard` keeps them unstaged', 'They differ only in speed', '`--hard` is the only one that moves the branch'], 0),
    single('What is `git bisect` for?', ['Binary search through history to find the commit that introduced a bug', 'Splitting one commit in two', 'Splitting a branch in two', 'Merging two branches'], 0),
  ]),
  quiz(11, 'Secrets', [
    single("Why doesn't deleting a secret in a new commit fix the problem?", ['The secret is still in history and in every clone already made', 'Git encrypts deleted files, so it is fine', 'It does fix it if you push quickly', 'Commits cannot contain secrets'], 0),
    order('A secret was committed. Put the response in order.', ['Stop', 'Tell Jeff', 'Rotate the secret', 'Scrub history']),
    single('The commit with the key never left your laptop. Do you still rotate it?', ["Yes. Any committed secret is treated as compromised, and you can't be sure no copy exists (backups, sync tools, editor history).", 'No, only pushed secrets count', 'No, `git commit --amend` is enough', 'Only if Jeff asks'], 0),
    multi('Which habits stop secrets getting committed? Select all that apply.', ['Keep secrets in environment variables or the vault', 'Stage by name or with `git add -p`', 'Read `git diff --staged` before committing', 'Grep for secrets before pushing', 'Remove `.gitignore` lines that block your file', 'Use `git add .` to save time'], [0, 1, 2, 3]),
  ]),
  {
    title: 'Midterm (Units 1 to 6)', kind: 'exam', pass_pct: 70, time_limit_min: 60, max_attempts: 1, feedback: 'score', availability: 'assigned_only', weight: 20, shuffle: false, published: true,
    description_md: 'Closed book, 60 minutes, one attempt. Part A is short answer (5 points each, 40 total). Part B is scenarios (20 points each, 60 total). Part C is a hands-on lab in a simulated terminal (20 points), graded automatically from the tasks you finish. Some questions are graded by your mentor, so your final score appears once they finish. Pass mark 70% of 120 points.\n\nYour answers, and your work in the lab, save automatically. When the timer reaches zero the test submits itself.',
    mentor_notes_md: 'Question 12 (Part C) is a lab in the simulated terminal, scored automatically at 5 points per finished task; the answer view shows everything the learner typed. Questions 1 to 4 and 9 to 11 are written answers with rubrics from the answer key. Questions 5 to 8 are auto-graded (two were turned into choice questions; question 7 now asks for every valid reason instead of any two). Verified on git 2.43: a stale `--force-with-lease` is rejected with `(stale info)`, and conflict markers during a rebase label the `main` side as HEAD.',
    questions: [
      long('**Part A.** Draw (in text) the three areas of git and label the command that moves a change between each.', 'Working tree → `git add` → staging area → `git commit` → repository. Full marks if `git restore --staged` / `git restore` are shown going back.', 5),
      long('**Part A.** Explain what a branch is in one sentence, without the word "copy".', 'A branch is a movable label that points at one commit and moves forward when you commit.', 5),
      long('**Part A.** Read this output and say what state the repo is in and what to do next:\n\n```\nOn branch nicho/redactor-tests\nYour branch and \'origin/nicho/redactor-tests\' have diverged,\nand have 1 and 2 different commits each, respectively.\n```', 'The local branch and the server copy have split: 1 local commit not on the server, 2 server commits not local. Likely someone pushed to the branch, or you amended or rebased. Next: `git fetch`, inspect with `git log --oneline --graph --all`, then `git rebase origin/nicho/redactor-tests` (or `git pull`) to include their 2 commits before pushing. Deduct if the answer is "force push" without looking.', 5),
      long('**Part A.** Write a Conventional Commit, with a body, for a change that adds a test proving `SecretRedactor` masks tokens split across two stream chunks.', 'Example:\n\n```\ntest(secrets): cover tokens split across two stream chunks\n\nSecretRedactor scans each chunk as it arrives, so a token cut in\nhalf by the SSE stream could slip through unmasked. This test feeds\na token in two chunks and asserts the output is fully redacted.\n```\n\nNeeds: `test` type, imperative summary, a body that explains why.', 5),
      single('**Part A.** What is wrong with this sequence? `git switch main` → edit files → `git commit -am "fix: typo"` → `git push`', ['It commits on `main` and pushes to `main`, both forbidden. Branch first (`git switch -c nicho/fix-typo`) and push the branch.', '`-am` skips staging, so the commit is invalid', '"typo" is not a valid commit type', 'Nothing is wrong'], 0, '', 5),
      single('**Part A.** During a rebase, what do "ours" and "theirs" mean?', ['"Ours"/HEAD is the branch being rebased onto (`main`\'s side); "theirs" is your commit being replayed. The reverse of a merge.', '"Ours" is your commit; "theirs" is `main`, the same as in a merge', 'Both mean the server copy', '"Ours" is the staging area; "theirs" is the working tree'], 0, '', 5),
      multi('**Part A.** Why does Modesty keep diffs small and on one topic? Select every valid reason.', ['Easier and faster to review', 'Easier to revert', 'Fewer conflicts', 'CI failures are easier to trace', 'It makes the commit count look higher', 'It removes the need for tests'], [0, 1, 2, 3], '', 5),
      single('**Part A.** What does `git log --oneline origin/main..HEAD` list?', ['Commits on your current branch that are not on `origin/main`: what you are proposing', 'Commits on `origin/main` that you do not have', 'Every commit in the repository', 'Commits that are on both'], 0, '', 5),
      long('**Part B.** Jeff merged three changes to `main` while you worked on `nicho/3090-prefill`. Write every command, in order, to bring your branch up to date and update the server, and say where a conflict would stop you.', '`git switch nicho/3090-prefill` → `git status` (clean) → `git fetch origin` → `git rebase origin/main` → on conflict: fix, build/test, `git add`, `git rebase --continue` → run local checks → `git push --force-with-lease`. Rebase is where a conflict would stop. Deduct 10 for `--force`, 5 for skipping fetch, 5 for no re-test after conflicts. Full marks also for `git pull --rebase origin main`.', 20),
      long('**Part B.** You pushed `nicho/fix-startup`, then Jeff pushed a small commit onto it. You amended your last commit locally and ran `git push --force-with-lease`. What happens and why? What should you do instead?', 'If Nicho has not fetched since Jeff\'s push, the push is rejected as "stale info", because the server branch moved since Nicho last saw it. That is the lease doing its job. Trap to mark: if Nicho had run `git fetch` (or a tool did it in the background) without looking, the lease passes and Jeff\'s commit is overwritten. Right answer: `git fetch`, `git rebase origin/nicho/fix-startup` to keep Jeff\'s commit, then push. Optional extra credit: `--force-with-lease=<ref>:<expected-hash>` or `--force-if-includes`.', 20),
      long('**Part B.** A file has this conflict during a rebase. Write the resolved file if the correct result keeps Jeff\'s timeout and your log line, and list the commands to finish.\n\n```\n<<<<<<< HEAD\nlet timeout = Duration::from_secs(30);\n=======\nlet timeout = Duration::from_secs(10);\nlog::debug!("starting prefill");\n>>>>>>> 9c1e2f0 (feat(core): log prefill start)\n```', 'Resolved file:\n\n```\nlet timeout = Duration::from_secs(30);\nlog::debug!("starting prefill");\n```\n\nThen build and test, `git add <file>`, `git rebase --continue`. Deduct 10 if any marker line remains, 5 for keeping 10 seconds, 5 for no test step.', 20),
    ],
  },
  {
    title: 'Final practical exam', kind: 'practical', pass_pct: 80, time_limit_min: 0, max_attempts: 1, feedback: 'score', availability: 'assigned_only', weight: 40, shuffle: false, published: true,
    description_md: fs.readFileSync(path.join(here, 'final-learner.md'), 'utf8'),
    mentor_notes_md: fs.readFileSync(path.join(here, 'final-mentor.md'), 'utf8'),
    questions: [
      long('**Task 1 (10 points).** Read the order your mentor gives you (objective, acceptance test). Create a correctly named branch from an up-to-date `main`.\n\nPaste the commands you ran and the output of `git status`.', 'Full marks: `git switch main && git pull` then `nicho/<slug>` with a clear slug. Deductions: branched from a stale or wrong base (-5); bad name (-5).', 10),
      long('**Task 2 (20 points).** Make the change in at least two commits, each with a correct Conventional Commits message. Add a test or check that proves it works.\n\nPaste `git log --oneline origin/main..HEAD` and the output of your check.', 'Full marks: 2+ commits, each a valid Conventional Commit; `check.sh` extended to test the new key. Deductions: vague messages (-3 each); no test (-10).', 20),
      long('**Task 3 (20 points).** Your mentor pushes a conflicting change to `main` mid-exam. Rebase onto it, resolve the conflict correctly, and push with `--force-with-lease`.\n\nPaste the commands you ran and the resolved lines of the file.', 'Full marks: fetch, `rebase origin/main`, correct resolution keeping all three new lines (`cache_dir`, `log_level`, `max_connections`), checks re-run, `--force-with-lease`. Deductions: merge instead of rebase (-10); `--force` (-10); a line lost or a marker left (-10).', 20),
      long('**Task 4 (15 points).** Fold any fixup commits so the branch is clean. Produce `git format-patch` files and write the change description below with the four headings: What, Why, How tested, Risk.', 'Full marks: no fixup or WIP commits left; patch files made; all four description headings with real evidence. Deductions: missing heading (-3 each); "it works" as evidence (-5).', 15),
      long('**Task 5 (15 points).** Your mentor hands you `handoff.patch`, earlier work to build on. Apply it to your branch with `git am`. One of its commits contains a fake token: find it, remove it from your branch\'s history before pushing.\n\nPaste the commands you used, and write what you would do next if the token were real.', 'Full marks: token commit dropped via interactive rebase before any push; `git log -p` clean; written plan says stop, tell Jeff, rotate, then scrub. Deductions: token deleted in a new commit instead (-15); plan scrubs without rotating (-5).', 15),
      long('**Task 6 (10 points).** Your mentor "accidentally" runs `git reset --hard` on your clone, losing your last commit. Recover it.\n\nPaste the commands you used.', 'Full marks: uses `git reflog` to restore the commit, calmly. Deduction: retypes the work by hand (-5).', 10),
      long('**Task 7 (10 points, oral).** Explain to your mentor what happens to your branch from now until the change reaches production. Write a short summary here too.', 'Full marks: review by Jeff, green CI, squash merge, branch deleted, nothing deploys, release only when Jeff tags `v*` and publishes, production pulled manually. Deduction: says merging deploys (-10).', 10),
    ],
  },
];

// Hands-on labs in a simulated terminal, graded from the tasks finished (seed-src/testlabs.js).
const addLab = (prefix, l) => {
  const t = tests.find((x) => x.title.startsWith(prefix));
  if (!t) throw new Error(`No test ${prefix}`);
  t.questions.push(lab(l));
  if (t.kind === 'quiz') t.description_md = `Closed book, 10 minutes, ${t.questions.length} questions; one is a short hands-on lab in a simulated terminal, scored by the tasks you finish. Pass mark 70%. You get two attempts; correct answers are shown once you pass or use both.`;
};
addLab('Quiz 2:', testlabs.quiz2);
addLab('Quiz 3:', testlabs.quiz3);
addLab('Quiz 6:', testlabs.quiz6);
addLab('Quiz 10:', testlabs.quiz10);
addLab('Midterm', testlabs.midterm);

const pkg = {
  format: 'trainhub-course', version: 1,
  course: {
    title: 'Git from zero: professional workflow',
    summary: 'Git on the command line and the Modesty contribution workflow, from first commit to a squash-merged change. 11 units, labs, quizzes, a midterm and a final practical.',
    description_md: `By the end of this course you can take a task, do it on a \`nicho/<slug>\` branch, and hand it to Jeff in a state he can merge without fixing anything. It is 11 units over about three weeks, all on the command line. GitHub is never required; where the Modesty rules mention pull requests, the course teaches the git work underneath them.

| Week | Units | Assessment |
|---|---|---|
| 1 | 1 to 4: the model, everyday commands, branches, commits | Quizzes 1 to 4 |
| 2 | 5 to 8: remotes, rebase and conflicts, squash, review | Quizzes 5 to 8, midterm |
| 3 | 9 to 11: checks and releases, recovery, secrets, capstone | Quizzes 9 to 11, final practical |

**Grading.** Quizzes 20% (70% average to pass), labs signed off by your mentor 20%, midterm 20% (pass 70%), final practical 40% (pass 80%, and no automatic fail). Tests are assigned to you separately as you reach them.`,
    published: true, labs_weight: 20,
  },
  lessons, tests,
};
const out = path.join(here, '..', 'seed', 'git-course.json');
fs.writeFileSync(out, JSON.stringify(pkg, null, 2));
console.log(`Wrote ${out}: ${lessons.length} lessons, ${tests.length} tests, ${tests.reduce((s, t) => s + t.questions.length, 0)} questions`);
