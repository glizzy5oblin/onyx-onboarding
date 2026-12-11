'use strict';
// Terminal labs used as test questions. build.js puts each `block` into a 'terminal' question.
// Unlike lesson labs, task text says what to achieve, not which command to type, and checks test the
// outcome. Hints are never shown in tests. `solution` is never shipped: test/gitsim.test.js replays it.
const T = String.raw;

const quiz2 = {
  points: 2,
  prompt: 'Hands-on. Work in the terminal below until both tasks are green. Your work is saved as you go.',
  block: T`:::terminal Quiz 2 lab: stage with care
user: Nicho
setup: mkdir -p git-lab/quiz2 && cd git-lab/quiz2 && git init -q
setup: printf "fn parse() {}\n" > parser.rs && echo "# Notes" > notes.md
setup: git add . && git commit -q -m "chore: initial commit"
setup: printf "fn parse() {}\nfn parse_line() {}\n" > parser.rs
setup: echo "todo: ask Jeff about retries" >> notes.md
setup: echo "API_TOKEN=abc123" > secrets.env
setup: git add secrets.env
intro: You are in ~/git-lab/quiz2. Someone staged secrets.env by mistake, and there are unfinished edits to parser.rs and notes.md.
task: Unstage ${'`secrets.env`'} without deleting the file or its contents. | !staged secrets.env && file git-lab/quiz2/secrets.env contains API_TOKEN
task: Commit only the change to ${'`parser.rs`'}, with a Conventional Commits message of type ${'`feat`'}. Leave ${'`notes.md`'} uncommitted, and keep the secret out of history. | message ^feat(\(.+\))?: && committed parser.rs contains parse_line && unstaged notes.md && !staged notes.md && !committed secrets.env
:::`,
  solution: ['git status', 'git restore --staged secrets.env', 'git add parser.rs', 'git commit -m "feat(parser): parse single lines"'],
};

const quiz3 = {
  points: 2,
  prompt: 'Hands-on. Work in the terminal below until both tasks are green. Your work is saved as you go.',
  block: T`:::terminal Quiz 3 lab: start a task branch
user: Nicho
setup: mkdir -p git-lab/quiz3 && cd git-lab/quiz3 && git init -q
setup: echo "fn main() {}" > main.rs && git add . && git commit -q -m "chore: initial commit"
setup: @origin ../server.git
setup: git switch -c nicho/old-work
setup: @teammate main | CHANGELOG.md | - faster startup | docs: update changelog
intro: You are in ~/git-lab/quiz3 on an old branch. Jeff has pushed to main on the server since you last pulled.
task: You are given the task "redactor tests". Bring ${'`main`'} up to date with the server, then create and switch to a correctly named branch for the task, starting from ${'`main`'}. | on nicho/redactor-tests && synced main && same HEAD main
task: Commit a new file ${'`tests/redactor.rs`'} on that branch, then switch back to ${'`main`'}. | on main && branch-commits nicho/redactor-tests >= 1 main && !committed tests/redactor.rs
:::`,
  solution: ['git switch main', 'git pull', 'git switch -c nicho/redactor-tests', 'mkdir tests && echo "#[test] fn masks() {}" > tests/redactor.rs',
    'git add tests && git commit -m "test(secrets): add redactor tests"', 'git switch main'],
};

const quiz6 = {
  points: 2,
  prompt: 'Hands-on. Work in the terminal below until both tasks are green. Your work is saved as you go.',
  block: T`:::terminal Quiz 6 lab: catch up with main
user: Nicho
setup: mkdir -p git-lab/quiz6 && cd git-lab/quiz6 && git init -q
setup: echo "Modesty tools" > README.md && git add . && git commit -q -m "chore: initial commit"
setup: @origin ../server.git
setup: git switch -c nicho/prefill
setup: echo "fn prefill() {}" > prefill.rs && git add prefill.rs && git commit -q -m "feat: add prefill"
setup: git push -u origin nicho/prefill
setup: @teammate main | CHANGELOG.md | - faster startup | docs: update changelog
intro: You are in ~/git-lab/quiz6 on nicho/prefill, which is already pushed. Jeff has since merged a change to main on the server.
task: Bring your branch up to date with the server's latest ${'`main`'} the Modesty way: rebase, no merge commits. | on nicho/prefill && no-op && linear && ancestor origin/main HEAD && committed CHANGELOG.md && committed prefill.rs
task: Update your branch on the server, safely. | synced nicho/prefill && ran git push.*--force-with-lease
:::`,
  solution: ['git fetch', 'git rebase origin/main', 'git push --force-with-lease'],
};

const quiz10 = {
  points: 2,
  prompt: 'Hands-on. Work in the terminal below until both tasks are green. Your work is saved as you go.',
  block: T`:::terminal Quiz 10 lab: get it back
user: Nicho
setup: mkdir -p git-lab/quiz10 && cd git-lab/quiz10 && git init -q
setup: echo "v1" > app.txt && git add . && git commit -q -m "chore: initial commit"
setup: echo "retries = 3" >> app.txt && git commit -q -am "feat: add retries"
setup: git switch -c nicho/experiment
setup: echo "fast = true" > fast.txt && git add fast.txt && git commit -q -m "feat: try a fast path"
setup: git switch main
setup: git branch -D nicho/experiment
setup: echo "timeout = 30" >> app.txt && git commit -q -am "feat: add timeout setting"
setup: git reset --hard HEAD~2
intro: You are in ~/git-lab/quiz10. A moment ago someone ran git reset --hard HEAD~2 on main, and earlier they deleted the branch nicho/experiment, which had unmerged work.
task: Bring both lost commits back onto ${'`main`'}, without retyping them. | on main && log-has ^feat: add timeout setting && log-has ^feat: add retries && clean
task: Recreate ${'`nicho/experiment`'} with its commit. | branch nicho/experiment && branch-commits nicho/experiment >= 1 main && log-has ^feat: add timeout setting
:::`,
  solution: ['git reflog', 'git reset --hard HEAD@{1}',
    { cmd: (s) => `git branch nicho/experiment ${s.s.repo.reflog.find((e) => /fast path/.test(e.msg)).id.slice(0, 7)}` }],
};

const midterm = {
  points: 20,
  prompt: '**Part C (20 points).** Hands-on, in the simulated terminal below. Each task is worth 5 points; you score the tasks that are green when you submit. Your work is saved on the server as you type, so a reload does not lose it.',
  block: T`:::terminal Midterm Part C: a diverged branch
user: Nicho
teammate_name: Jeff
setup: mkdir -p git-lab/midterm && cd git-lab/midterm && git init -q
setup: printf "let timeout = Duration::from_secs(10);\nlet retries = 3;\n" > prefill.rs
setup: git add . && git commit -q -m "chore: initial commit"
setup: @origin ../server.git
setup: git switch -c nicho/3090-prefill
setup: printf "let timeout = Duration::from_secs(10);\nlog::debug!(\"starting prefill\");\nlet retries = 3;\n" > prefill.rs
setup: git commit -q -am "feat(core): log prefill start"
setup: git push -u origin nicho/3090-prefill
setup: @teammate main | prefill.rs | let timeout = Duration::from_secs(30);\nlet retries = 3;\n | fix(core): raise the prefill timeout
teammate: nicho/3090-prefill | review.md | Jeff: fine by me once the timeout is 30. | docs: add review notes
intro: You are in ~/git-lab/midterm on nicho/3090-prefill, already pushed. Jeff has merged a change to main on the server that touches the same lines as your commit.
task: Rebase your branch onto the server's latest ${'`main`'}. Resolve the conflict so the file keeps Jeff's 30-second timeout and your log line, with no conflict markers left. | no-op && on nicho/3090-prefill && ancestor origin/main HEAD && branch-commits nicho/3090-prefill == 1 origin/main && committed prefill.rs contains from_secs(30) && committed prefill.rs contains starting prefill && file git-lab/midterm/prefill.rs lacks <<<<<<<
task: Update your branch on the server without any risk of overwriting someone else's work. | synced nicho/3090-prefill && ran git push.*--force-with-lease
task: Jeff now pushes a commit to your branch: run ${'`teammate`'}. Then change your commit's message to ${'`feat(core): log the start of prefill`'} and get your branch on the server to match, keeping Jeff's commit. | teammate-done && committed review.md && log-has ^feat\(core\): log the start of prefill && synced nicho/3090-prefill
task: Finish on an up-to-date ${'`main`'}. | on main && synced main
:::`,
  solution: ['git fetch', 'git rebase origin/main',
    'printf "let timeout = Duration::from_secs(30);\\nlog::debug!(\\"starting prefill\\");\\nlet retries = 3;\\n" > prefill.rs',
    'git add prefill.rs', 'git rebase --continue', 'git push --force-with-lease', 'teammate', 'git fetch', 'git rebase origin/nicho/3090-prefill',
    'git rebase -i origin/main', { editor: (t) => t.replace(/^pick (\w+) feat\(core\)/m, 'reword $1 feat(core)') }, { editor: () => 'feat(core): log the start of prefill\n' },
    'git push --force-with-lease', 'git switch main', 'git pull'],
};

module.exports = { quiz2, quiz3, quiz6, quiz10, midterm };
