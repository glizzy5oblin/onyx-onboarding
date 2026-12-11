'use strict';
const { single, multi, order, tf, short, long, lab, quiz, final } = require('../common');
const labs = require('./labs');

const q1 = quiz('Quiz 1: the shell and grep', { weight: 20, minutes: 15 }, [
  single('What does exit code `0` mean?', ['Success', 'Failure', 'The program is still running', 'No output'], 0),
  single('In `cargo test && echo PASS`, when does PASS print?', ['Only if the tests succeed', 'Always', 'Only if the tests fail', 'Never'], 0),
  single('What is the difference between `>` and `>>`?', ['`>` overwrites the file; `>>` appends to it', '`>` appends; `>>` overwrites', 'They are the same', '`>>` writes to stderr'], 0),
  single('A program prints `command not found` for a tool you know is installed. What is the likely cause?', ['PATH does not include the folder the tool is in', 'The disk is full', 'The exit code was 0', 'The file is too large'], 0),
  single('Which grep flag shows lines that do NOT match?', ['-v', '-n', '-c', '-i'], 0),
  short('Write a grep command that prints the lines of `app.log` that start with ERROR.', ['^grep (-E )?"\\^ERROR" app\\.log$', "^grep (-E )?'\\^ERROR' app\\.log$", '^grep (-E )?\\^ERROR app\\.log$'], 'For example `grep "^ERROR" app.log`.', 1, { regex: true, case_sensitive: true }),
  lab(labs.quizLab),
]);
q1.description_md = `Closed book, 15 minutes, ${q1.questions.length} questions; one is a short hands-on lab in a simulated terminal, scored by the tasks you finish. Pass mark 70%. You get two attempts; the correct answers are shown once you pass or use both.`;

module.exports = {
  slug: 'onyx-toolchain',
  labs,
  course: {
    title: 'The software toolchain behind agents',
    summary: 'For developers: the layers of the stack, the shell, grep and regex, git and the team rules, WSL and reproducible packages, processes, ports and SSH. With hands-on labs.',
    description_md: `The tools an agent (and you) drive every day, and the mental models underneath them, framed around Modesty and the Onyx team's way of working. Three lessons have practice labs in a simulated shell; finish every task to unlock the next lesson.

**Who it's for:** developers, new or existing, who build or debug Modesty and its tooling.

**Passing means** you can work in a shell with confidence, find anything in a codebase, make a change on a correctly named branch with a proper commit, keep builds reproducible, and know which machine and port you are talking to.

| Part | Lessons | Test |
|---|---|---|
| 1 | Layers and the shell (lab); grep and regex (lab) | Quiz 1 |
| 2 | Git for builders (lab); WSL and packages; processes, ports and SSH | Quiz 2 |
| — | All five, with a hands-on lab | Final |

**Grading.** Quizzes 20% each, final 60%. Pass mark 70%.`,
    published: true, labs_weight: 0,
  },
  lessons: [
    { est_minutes: 40, mentor_notes_md: 'The lab unlocks the next lesson when every task is green. The simulator does not support `$?`, `$PATH` or `2>`; the lesson explains those in text.' },
    { est_minutes: 35 },
    { est_minutes: 40, mentor_notes_md: 'Learners who have not taken "Git from zero" may need extra time here.' },
    { est_minutes: 25 },
    { est_minutes: 30 },
  ],
  tests: [
    q1,
    quiz('Quiz 2: git, packages and the network', { weight: 20, minutes: 12 }, [
      single('What is a git branch?', ['A pointer holding one commit hash', 'A full copy of the files', 'A folder on the server', 'A diff against main'], 0),
      tf('A git commit stores a diff of what changed.', false, 'A commit is a snapshot (a tree); diffs are computed when shown.'),
      single('Where does the Onyx team push code?', ['Gitea, on a personal branch', 'GitHub, on main', 'Gitea, on main', 'Any public repository'], 0),
      single('How are pull requests merged?', ['Squash merge only', 'Merge commits', 'Rebase and merge', 'Anyone pushes to main'], 0),
      single('Which command installs exactly what the lockfile says?', ['npm ci', 'npm install', 'npm update', 'npm audit'], 0),
      single('Does `^1.4.2` accept version 2.0.0?', ['No: caret allows up to but not including 2.0.0', 'Yes', 'Only with npm ci', 'Only on Linux'], 0),
      single('Where should a repository live when you work in WSL2?', ['In the Linux filesystem (~/…)', 'Under /mnt/c/Users/…', 'On a USB stick', 'It makes no difference'], 0),
      single('A service is bound to `127.0.0.1`. Who can reach it?', ['Only programs on the same machine', 'Every machine on the network', 'Only machines on Tailscale', 'Nobody'], 0),
    ]),
    final('Final: the toolchain', { weight: 60, minutes: 50, extra: 'Question 12 is a hands-on lab in a simulated terminal, scored by the tasks you finish.', mentor: 'Questions 10 and 11 are written. Question 12 is a lab scored automatically (2 points per task); the answer view shows everything the learner typed.' }, [
      order('Put the software layers in order, from your code down to the hardware.', ['Your code', 'Runtime', 'Libraries', 'The shell', 'Operating system', 'CPU instructions', 'Silicon'], '', 4),
      single('Why should a tool wrapper check the exit code rather than parse the output text?', ['Output wording changes; the exit code is the reliable success signal', 'Text is slower to read', 'Exit codes contain the full output', 'Text is always on stderr'], 0, '', 4),
      single('`grep zebra clients.txt || echo "no zebra"` prints "no zebra". Why?', ['grep found nothing, so it failed and `||` ran the fallback', 'grep succeeded', 'The file is empty', '`||` always runs'], 0, '', 4),
      single('Which command counts the active clients?', ['`grep active clients.txt | wc -l`', '`grep -v active clients.txt`', '`wc -l | grep active`', '`grep active > wc`'], 0, '', 4),
      single('Changing an old commit\'s message changes the hash of every later commit. Why?', ['Each commit\'s hash includes its parent\'s hash', 'Git renumbers commits daily', 'Hashes depend on the time you look', 'Only the message is hashed'], 0, '', 4),
      multi('Which of these follow the team\'s rules? Select all that apply.', ['Work on `nicho/<slug>`', 'Push with `--force-with-lease` after rebasing your own branch', 'Push to `main` when CI is green', 'Push a copy to GitHub', 'Fill in what, why, how tested and risk in the PR'], [0, 1, 4], '', 4),
      single('After merging to main, when does the change reach production?', ['Only when Jeff tags a `v*` release and pulls it manually', 'Immediately', 'Overnight, automatically', 'When CI finishes'], 0, '', 4),
      single('Why does the release script use `npm ci`?', ['So the build uses exactly the locked versions: reproducible', 'It is faster to type', 'It updates every package', 'It skips tests'], 0, '', 4),
      single('Barbatos misbehaves on onyx-linux. Who restarts it?', ['Jeff', 'Whoever notices first', 'The staff user', 'Nobody ever'], 0, '', 4),
      long('Explain the difference between `127.0.0.1`, `0.0.0.0` and a Tailscale address when a service binds to them, and why it matters for Barbatos and the :8010 door.', 'Full marks: 127.0.0.1 = this machine only (Barbatos on :8012 is local to onyx-linux); 0.0.0.0 = every interface, can expose a service more widely than intended; a Tailscale address = reachable from the private network (the :8010 door is what staff PCs reach). Deduct 5 per missing piece.', 12),
      long('Write the commands, in order, to make a one-file fix on a new branch the team\'s way, test it, commit it and push it for review. Say where the gate is.', 'Full marks: `git switch main && git pull`; `git switch -c nicho/<slug>`; edit; `cargo test --workspace && …` (the exit code is the gate); `git add <file>` by name; Conventional Commit; `git push -u origin nicho/<slug>`; open a PR on Gitea with what/why/how tested/risk. Deduct 5 for `git add .` or `-A`; 10 for pushing to main.', 12),
      lab(labs.finalLab),
    ]),
  ],
};
