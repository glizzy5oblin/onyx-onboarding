'use strict';
// Test 1: Commits, the index and HEAD. Source: the "Test 1" doc and the Test 1 section of the mentor answer key.
// Part A choice questions are auto-graded; written answers and the hands-on Part B are graded by a mentor.
const long = (prompt_md, rubric_md, points) => ({ type: 'long', prompt_md, rubric_md, points });
const single = (prompt_md, options, answer, points) => ({ type: 'single', prompt_md, options, answer, points, explanation_md: '' });

const setup = "```bash\nmkdir -p ~/git-lab/test1 && cd ~/git-lab/test1 && git init\nprintf '# app settings\\nprot = 8080\\nname = test1\\nmode = dev\\nworkers = 2\\nlog = info\\ncolor = on\\npager = less\\ncache = off\\nretries = 1\\nhistory = 100\\n' > app.conf\ngit add app.conf && git commit -m \"feat(config): add app settings\"\n```";

module.exports = {
  title: 'Test 1: Commits, the index and HEAD', kind: 'exam', pass_pct: 80, time_limit_min: 60, max_attempts: 1, feedback: 'score',
  availability: 'assigned_only', weight: 0, shuffle: false, published: true,
  description_md: `This test checks **Lesson 1: Commits, the index and HEAD**. Take it only after you have finished the lesson and its lab.

| Part | What you do | Points | Time |
|---|---|---|---|
| A: Written | Answer 10 questions without running git | 50 | 25 min |
| B: Practical | Do 6 tasks in a fresh repo, on a Linux terminal | 50 | 35 min |
| Total | | 100 (pass: 80) | 60 min |

**Rules.**

- Part A: no notes, no terminal.
- Part B: you may use \`git status\`, \`git help <command>\` and \`man git-<command>\`. You may not use the lesson or the web.
- Do not use \`git add .\` or \`git add -A\` anywhere in Part B. Using them loses the points for that task.
- When you finish, submit here and tell your mentor. They will check your Part B repo directly, so leave it as it is.

**Part B setup.** Run these commands exactly. They make a repo with one commit, and the settings file has a deliberate typo on line 2 (\`prot\`).

${setup}

When you are done, \`git status --short\` inside the repo should print exactly one line: \`?? scratch.txt\`.`,
  mentor_notes_md: `Part A questions 5, 6, 7 and 9 are auto-graded; the rest have rubrics on the grading page. Part B is checked on Nicho's machine.

**Part B check (run from Nicho's machine or account after they finish; tested on git 2.43):**

\`\`\`bash
cd ~/git-lab/test1 || exit 1
echo "== commits (expect 3, newest first)"; git log --format='%h %s'
echo "== HEAD~1 changes (expect only prot -> port)"; git show --format= HEAD~1 | grep '^[-+][^-+]'
echo "== HEAD changes (expect only +timeout = 30)"; git show --format= HEAD | grep '^[-+][^-+]'
echo "== status (expect only: ?? scratch.txt)"; git status --short
echo "== answers file"; cat ~/git-lab/test1-answers.txt
\`\`\`

A correct run prints (hashes differ):

\`\`\`
== commits (expect 3, newest first)
d6af6ee feat(config): add timeout setting
f71f915 fix(config): correct port key spelling
d884566 feat(config): add app settings
== HEAD~1 changes (expect only prot -> port)
-prot = 8080
+port = 8080
== HEAD changes (expect only +timeout = 30)
+timeout = 30
== status (expect only: ?? scratch.txt)
?? scratch.txt
\`\`\`

Ask Nicho how they did task 2. Expect \`git add -p\` with \`y\` then \`n\`. If they used \`git add .\` or \`git add -A\` anywhere (check \`history\`), tasks 2 and 3 score 0, per the test rules.`,
  questions: [
    long('**Part A.** Name the three places a change can live in git. For each of the two moves forward between them, give the command.', 'Working tree, staging area (index), repository. `git add` moves working tree to staging area; `git commit` moves staging area to a new commit. Full marks need both commands.', 5),
    long('**Part A.** What does a commit store besides the files? Name at least three things.', 'Any three of: author, committer, date/time, message, parent hash, the tree (snapshot) hash.', 5),
    long('**Part A.** Why does changing an old commit change the hash of every commit after it?', "Each commit's hash covers its parent's hash, so a new hash for one commit means new content (a new parent hash) for the next, and so on down the chain.", 5),
    long('**Part A.** On a normal day, what is inside `.git/HEAD`? What is inside `.git/refs/heads/main`?', '`.git/HEAD`: `ref: refs/heads/main` (a pointer to the branch). `.git/refs/heads/main`: one 40-character commit hash. Half marks if they only say "the branch" and "a hash" without the distinction.', 5),
    { type: 'order', prompt_md: '**Part A.** You are on `main` and run `git commit`. Put these in the order git does them.', options: ['The snapshot is saved with the old commit as its parent', '`main` moves to the new commit', 'HEAD now leads to the new commit'], answer: null, points: 5, explanation_md: 'b, a, c.' },
    single('**Part A.** You ran `git add app.rs`, edited `app.rs` again, then ran `git commit`. Which version of `app.rs` is in the commit?', ['The version from when you ran `git add`', 'The version after your second edit', 'Neither; the commit fails'], 0, 5),
    single('**Part A.** You staged a change. Which command shows it?', ['`git diff`', '`git diff --staged`', '`git log -p`'], 1, 5),
    long('**Part A.** `git status --short` prints `MM src/lib.rs`. What does each letter mean, and what would `git commit` include right now?', 'Left M: modified and staged. Right M: modified again after staging. `git commit` would include only the staged version.', 5),
    single('**Part A.** You staged `notes.txt` by mistake and want to keep your edits. Which command do you run?', ['`git restore notes.txt`', '`git restore --staged notes.txt`', '`git rm notes.txt`'], 1, 5),
    long("**Part A.** Rewrite each message in Modesty's style, with a type and a scope: (a) `fixed crash in effects when path is a symlink`, (b) `Updated README`, (c) `added tests for the redactor`.", 'Accept close variants with the right type and a sensible scope, imperative mood, no trailing period: (a) `fix(effects): handle symlink paths without crashing`, (b) `docs(readme): <say what changed>` (deduct if the summary is still vague like "update readme"), (c) `test(secrets): add redactor tests` (scope `redactor` also fine).', 5),
    long('**Part B, task 1 (5 points).** In `app.conf`, change `prot` to `port`, and add a new last line `timeout = 30`. Make both edits before staging anything.\n\nType "done" here when finished; your mentor checks the repo.', 'Both edits present in the final file. 5 points.', 5),
    long('**Part B, task 2 (15 points).** Commit only the spelling fix, with a correct Conventional Commits message that has a type and scope.\n\nPaste the commands you used.', '`HEAD~1` changes only the `prot` line; message `fix(config): ...` (8 for the content, 7 for the message). Expect `git add -p` with `y` then `n`. Score 0 if `git add .` or `git add -A` was used.', 15),
    long('**Part B, task 3 (10 points).** Commit the new `timeout` line as a second commit, with its own correct message.\n\nPaste the message you used.', '`HEAD` adds only `timeout = 30`; message `feat(config): ...`. Score 0 if `git add .` or `git add -A` was used.', 10),
    long('**Part B, task 4 (8 points).** Create `scratch.txt` containing `todo`, stage it, then unstage it without deleting it. Leave it untracked.\n\nPaste the commands you used.', '`scratch.txt` exists and shows as `??`. 8 points.', 8),
    long('**Part B, task 5 (6 points).** Change `mode = dev` to `mode = prod` in `app.conf`, then throw that edit away so the working tree matches the last commit.\n\nPaste the commands you used.', 'No `mode = prod` in the file; status shows no `M`. 6 points.', 6),
    long('**Part B, task 6 (6 points).** Create `~/git-lab/test1-answers.txt` (outside the repo). In it, write the short hash of `HEAD~1`, the exact contents of `.git/HEAD`, and one sentence on why tasks 2 and 3 are separate commits.\n\nPaste the file contents here too.', 'Hash matches `git rev-parse --short HEAD~1`; HEAD line is `ref: refs/heads/main`; reason mentions one idea per commit or easier review/revert. 6 points.', 6),
  ],
};
