'use strict';
// Practice terminals for the Git course. build.js puts each `block` into its lesson.
// `solution` is never shipped: test/gitsim.test.js replays it to prove every task can be completed.
// Solution steps: a command string; { cmd: (sim) => string }; { answer: 'y' } for prompts;
// { editor: (text) => newText } when the previous step opened the editor; { repeat: (sim) => string | null }.

const CONFIG_TXT = `# scratch settings
timout = 10
name = lesson1
retries = 3
color = auto
verbose = false
log_dir = logs
cache = on
pager = less
editor = nano
history = 500
`;

const units = [];

// ---------- Unit 1 ----------
units[0] = {
  block: String.raw`:::terminal Lab 1 practice: your first repository
user: Nicho
intro: A simulated shell with git, starting in your home folder. Type the Lab 1 commands yourself.
task: Make the folder ` + '`~/git-lab/lab1`' + String.raw`, move into it, and create a repository. | repo git-lab/lab1 && cwd git-lab/lab1 | ` + '`mkdir -p ~/git-lab/lab1 && cd ~/git-lab/lab1 && git init`' + String.raw`
task: List every file, hidden ones included, and find ` + '`.git`' + String.raw`. | ran ls -a | ` + '`ls -a`' + String.raw` also shows names that start with a dot.
task: Run ` + '`git status`' + String.raw` and read every line. | ran git status | ` + '`git status`' + String.raw`
task: Create ` + '`notes.txt`' + String.raw` with a line of text, then run ` + '`git status`' + String.raw`. Which of the three places is it in? | file git-lab/lab1/notes.txt && ran git status | ` + '`echo "my first note" > notes.txt`' + String.raw`. It is untracked: it exists only in the working tree.
task: Stage ` + '`notes.txt`' + String.raw` and run ` + '`git status`' + String.raw` again. Where is it now? | staged notes.txt && ran git status | ` + '`git add notes.txt`' + String.raw`
task: Commit it with the message ` + '`docs: add notes`' + String.raw`, then look at ` + '`git log`' + String.raw`. | message ^docs: add notes$ && ran git log | ` + '`git commit -m "docs: add notes"`' + String.raw`
task: Copy the commit hash from ` + '`git log`' + String.raw` and run ` + '`git show`' + String.raw` with it. | ran git show [0-9a-f]{4,} | The first 7 characters are enough, for example ` + '`git show 1a2b3c4`' + String.raw`.
:::`,
  solution: ['mkdir -p ~/git-lab/lab1 && cd ~/git-lab/lab1 && git init', 'ls -a', 'git status', 'echo "my first note" > notes.txt', 'git status', 'git add notes.txt', 'git status',
    'git commit -m "docs: add notes"', 'git log', { cmd: (s) => `git show ${s.headId().slice(0, 7)}` }],
};

// The blocks below are plain template strings: \n inside setup lines must reach the shell as backslash-n, so they use String.raw.
const T = String.raw;

// ---------- Unit 2 ----------
units[1] = {
  block: T`:::terminal Lab 2 practice: everyday commands
user: Nicho
setup: mkdir -p git-lab/lab2 && cd git-lab/lab2 && git init -q
intro: An empty repository is ready in ~/git-lab/lab2.
task: Create ${'`a.txt`'} and ${'`b.txt`'} and commit them in two separate commits. | commits >= 2 && committed a.txt && committed b.txt | ${'`echo "apples" > a.txt && git add a.txt && git commit -m "docs: add a"`'}, then the same for b.txt.
task: Edit both files, for example ${'`echo "more" >> a.txt`'}. | unstaged a.txt && unstaged b.txt
task: Use ${'`git add -p`'} to stage only the change to ${'`a.txt`'}. | ran git add -p && staged a.txt && unstaged b.txt && !staged b.txt | Run ${'`git add -p`'} and answer ${'`y`'} for the hunk in a.txt, ${'`n`'} for the one in b.txt.
task: Compare ${'`git diff`'} (not staged yet) with ${'`git diff --staged`'} (what the next commit will contain). | ran git diff\s*($|&&|;) && ran git diff --(staged|cached)
task: Commit the staged change, then throw away the edit to ${'`b.txt`'} with ${'`git restore`'}. | commits >= 3 && clean && ran git restore | ${'`git commit -m "docs: more apples"`'}, then ${'`git restore b.txt`'}
task: Add a ${'`.gitignore`'} that ignores ${'`*.log`'}, create ${'`debug.log`'}, and prove with ${'`git status`'} that git ignores it. | file git-lab/lab2/.gitignore contains *.log && ignored debug.log && ran git status | ${'`echo "*.log" > .gitignore`'} and ${'`echo "noise" > debug.log`'}
task: Commit the ${'`.gitignore`'}, then run ${'`git log --oneline --graph`'} and explain each line. | committed .gitignore && ran git log.*--graph
:::`,
  solution: ['echo "apples" > a.txt && git add a.txt && git commit -m "docs: add a"', 'echo "bananas" > b.txt && git add b.txt && git commit -m "docs: add b"',
    'echo "more apples" >> a.txt && echo "more bananas" >> b.txt', 'git add -p', { answer: 'y' }, { answer: 'n' }, 'git diff', 'git diff --staged',
    'git commit -m "docs: more apples"', 'git restore b.txt', 'echo "*.log" > .gitignore && echo "noise" > debug.log', 'git status',
    'git add .gitignore && git commit -m "chore: ignore log files"', 'git log --oneline --graph'],
};

// ---------- Unit 3 ----------
units[2] = {
  block: T`:::terminal Lab 3 practice: branches
user: Nicho
setup: mkdir -p git-lab/lab3 && cd git-lab/lab3 && git init -q
setup: echo "fn main() {}" > main.rs
setup: git add main.rs && git commit -q -m "chore: initial commit"
intro: A repository with one commit on main is ready in ~/git-lab/lab3.
task: From ${'`main`'}, create and switch to ${'`nicho/add-readme`'}. | on nicho/add-readme | ${'`git switch -c nicho/add-readme`'}
task: Add a ${'`README.md`'} and commit it. | on nicho/add-readme && committed README.md | ${'`echo "# Lab 3" > README.md && git add README.md && git commit -m "docs: add readme"`'}
task: Switch back to ${'`main`'} and run ${'`ls`'}. Where did the README go? Then run ${'`git log --oneline --graph --all`'}. | on main && ran ls && ran git log.*--all
task: Create ${'`nicho/add-license`'} from ${'`main`'} and commit a ${'`LICENSE`'} file. | on nicho/add-license && committed LICENSE && !committed README.md | ${'`git switch -c nicho/add-license main`'}
task: View the graph again: two branches, one base. | ran git log.*--graph
task: Edit ${'`LICENSE`'} without committing, then try to switch to ${'`nicho/add-readme`'}. Read the error. | unstaged LICENSE && ran git (switch|checkout) nicho/add-readme
task: Set the edit aside with ${'`git stash`'}, switch to ${'`nicho/add-readme`'} and back, then ${'`git stash pop`'}. | ran git stash pop && stash == 0 && unstaged LICENSE && on nicho/add-license
:::`,
  solution: ['git switch -c nicho/add-readme', 'echo "# Lab 3" > README.md && git add README.md && git commit -m "docs: add readme"', 'git switch main', 'ls', 'git log --oneline --graph --all',
    'git switch -c nicho/add-license main', 'echo "MIT" > LICENSE && git add LICENSE && git commit -m "docs: add license"', 'git log --oneline --graph --all',
    'echo "Copyright Modesty" >> LICENSE', 'git switch nicho/add-readme', 'git stash', 'git switch nicho/add-readme', 'git switch nicho/add-license', 'git stash pop'],
};

// ---------- Unit 4 ----------
units[3] = {
  block: T`:::terminal Lab 4 practice: split a messy change, then amend
user: Nicho
setup: mkdir -p git-lab/lab4/src && cd git-lab/lab4 && git init -q
setup: printf "// Strem parser for Modesty\n// Splits input into lines.\n\npub fn parse(input: &str) -> Vec<String> {\n    let owned = input.to_string();\n    let copy = owned.clone();\n    copy.lines().map(String::from).collect()\n}\n" > src/stream.rs
setup: git add . && git commit -q -m "feat(stream): add line parser"
setup: printf "// Stream parser for Modesty\n// Splits input into lines.\n\npub fn parse(input: &str) -> Vec<String> {\n    input.lines().map(String::from).collect()\n}\n" > src/stream.rs
intro: Someone left two unrelated edits in src/stream.rs: a typo fix and a speed-up. They belong in two commits.
task: Read the messy change with ${'`git diff`'}. | ran git diff
task: Stage only the first hunk (the comment typo) with ${'`git add -p`'}. | ran git add -p && staged src/stream.rs && unstaged src/stream.rs | Answer ${'`y`'} to the first hunk and ${'`n`'} to the second.
task: Commit it as a Conventional Commit, for example ${'`docs(stream): fix typo in header comment`'}. | message ^(docs|style)(\([a-z0-9_-]+\))?: [a-z] && unstaged src/stream.rs
task: Commit the rest as a performance change, for example ${'`perf(stream): avoid copying the input`'}. | message ^perf(\([a-z0-9_-]+\))?: [a-z] && clean
task: Add a ${'`CHANGELOG.md`'} and commit it with a typo in the summary, for example ${'`docs: add chagelog`'}. | committed CHANGELOG.md && clean
task: Fix the summary with ${'`git commit --amend -m "docs: add changelog"`'}, then compare the hashes in ${'`git reflog`'}. Why did the hash change? | reflog-has ^commit \(amend\) && ran git (reflog|log)
:::`,
  solution: ['git diff', 'git add -p', { answer: 'y' }, { answer: 'n' }, 'git commit -m "docs(stream): fix typo in header comment"',
    'git add src/stream.rs && git commit -m "perf(stream): avoid copying the input"', 'echo "# Changelog" > CHANGELOG.md && git add CHANGELOG.md && git commit -m "docs: add chagelog"',
    'git commit --amend -m "docs: add changelog"', 'git reflog'],
};

// ---------- Unit 5 ----------
units[4] = {
  block: T`:::terminal Lab 5 practice: fetch, pull, push
user: Nicho
teammate_name: Jeff
setup: mkdir -p git-lab/nicho && cd git-lab/nicho && git init -q
setup: echo "# Modesty" > README.md
setup: git add README.md && git commit -q -m "chore: initial commit"
setup: @origin ../server.git
setup: @teammate main | README.md | # Modesty\n\nPrivacy tools for the Modesty project. | docs: describe the project
intro: This is your clone (~/git-lab/nicho) of a shared server called origin. Jeff has just pushed to main.
task: Download Jeff's work with ${'`git fetch`'}. | ran git fetch
task: Run ${'`git log --oneline --all`'}: ${'`origin/main`'} moved, ${'`main`'} did not. Then ${'`git status`'} says you are behind. | ran git log.*--all && ran git status
task: Run ${'`git pull`'} and watch ${'`main`'} catch up. | synced main && committed README.md contains Privacy
task: Create ${'`nicho/add-notes`'}, commit a ${'`notes.md`'}, and push it with ${'`-u`'}. | pushed nicho/add-notes && upstream nicho/add-notes origin/nicho/add-notes | ${'`git push -u origin nicho/add-notes`'}
task: List the server's branches as your clone knows them: ${'`git branch -r`'}. | ran git branch .*-(r|a)
task: Make one more commit and run ${'`git branch -vv`'} to see "ahead 1". Then push again: no ${'`-u`'} needed now. | ran git branch -vv && synced nicho/add-notes && branch-commits nicho/add-notes >= 2 main
:::`,
  solution: ['git fetch', 'git log --oneline --all', 'git status', 'git pull', 'git switch -c nicho/add-notes', 'echo "meeting notes" > notes.md && git add notes.md && git commit -m "docs: add notes"',
    'git push -u origin nicho/add-notes', 'git branch -r', 'echo "more" >> notes.md && git commit -am "docs: expand notes"', 'git branch -vv', 'git push'],
};

// ---------- Unit 6 ----------
units[5] = {
  block: T`:::terminal Lab 6 practice: rebase, conflicts and force-with-lease
user: Nicho
teammate_name: Jeff
setup: mkdir -p git-lab/nicho && cd git-lab/nicho && git init -q
setup: printf "Modesty tools\n\nBuild with cargo build.\n" > README.md
setup: git add README.md && git commit -q -m "chore: initial commit"
setup: @origin ../server.git
setup: git switch -c nicho/add-notes
setup: echo "notes" > notes.md
setup: git add notes.md && git commit -q -m "docs: add notes"
setup: git push -u origin nicho/add-notes
setup: @teammate main | README.md | Modesty: privacy tools\n\nBuild with cargo build. | docs: rename the project in README
teammate: nicho/add-notes | review.md | Jeff: looks good, one nit in notes.md. | docs: add review notes
intro: You are on nicho/add-notes, already pushed. Jeff has changed line 1 of README.md on main. Use nano README.md to edit files.
task: Change line 1 of ${'`README.md`'} on your branch and commit it. | committed README.md lacks Modesty tools && branch-commits nicho/add-notes >= 2 main | ${'`nano README.md`'}, edit the first line, save with Ctrl+S, then ${'`git commit -am "docs: retitle README"`'}
task: Fetch, then rebase onto ${'`origin/main`'}. Jeff changed the same line, so expect a conflict. | ran git rebase .*origin/main | ${'`git fetch`'}, then ${'`git rebase origin/main`'}
task: Practise backing out: ${'`git rebase --abort`'}, check ${'`git log --oneline`'} (nothing changed), then start the rebase again. | ran git rebase --abort && ran git log && ran git rebase .*origin/main
task: Resolve it: edit ${'`README.md`'} to the line you want and delete the conflict markers. Then ${'`git add README.md`'} and ${'`git rebase --continue`'}. | no-op && on nicho/add-notes && ancestor origin/main HEAD && file git-lab/nicho/README.md lacks <<<<<<< | ${'`cat README.md`'} shows both versions between the markers.
task: Look at the result with ${'`git log --oneline --graph --all`'}, then push with ${'`--force-with-lease`'}. | ran git log.*--graph && ran force-with-lease && synced nicho/add-notes
task: Run ${'`teammate`'}: Jeff pushes a commit to your branch. Without fetching, amend your last commit and try ${'`git push --force-with-lease`'}. Read why it refuses. | teammate-done && reflog-has \(amend\) && ran git push.*--force-with-lease | ${'`git commit --amend -m "docs: retitle the README"`'}
task: Fetch and rebase onto ${'`origin/nicho/add-notes`'} to take Jeff's commit, then push normally. | committed review.md && synced nicho/add-notes
:::`,
  solution: ['echo "Modesty, by Nicho" > README.md && git commit -am "docs: retitle README"', 'git fetch', 'git rebase origin/main', 'git rebase --abort', 'git log --oneline', 'git rebase origin/main',
    'echo "Modesty: privacy tools, by Nicho" > README.md && git add README.md && git rebase --continue', 'git log --oneline --graph --all', 'git push --force-with-lease',
    'teammate', 'git commit --amend -m "docs: retitle the README"', 'git push --force-with-lease', 'git fetch', 'git rebase origin/nicho/add-notes', 'git push'],
};

// ---------- Unit 7 ----------
units[6] = {
  block: T`:::terminal Lab 7 practice: fixups, autosquash and squash merge
user: Nicho
setup: mkdir -p git-lab/lab7 && cd git-lab/lab7 && git init -q
setup: echo "# Redactor" > README.md
setup: git add . && git commit -q -m "chore: initial commit"
task: Create ${'`nicho/redactor-tests`'} and make two commits that each add a file, such as ${'`tests/emails.txt`'} and ${'`tests/phones.txt`'}. | on nicho/redactor-tests && branch-commits nicho/redactor-tests >= 2 main
task: Change the first file and commit with ${'`git commit -a --fixup <hash of the first commit>`'}. | log-has ^fixup! | ${'`git log --oneline`'} shows the hashes.
task: Do the same for the second file, so the branch has four commits. | branch-commits nicho/redactor-tests >= 4 main && log-has ^fixup!
task: Fold the fixups in with ${'`git rebase -i --autosquash main`'}. Read the todo list, then save it as it is. | branch-commits nicho/redactor-tests == 2 main && log-lacks ^fixup! && no-op
task: Switch to ${'`main`'}, run ${'`git merge --squash nicho/redactor-tests`'}, and commit with a good message. | on main && same-tree main nicho/redactor-tests && linear main && clean && commits == 2
task: Try ${'`git branch -d nicho/redactor-tests`'} and read the warning. Prove nothing is lost with ${'`git diff main nicho/redactor-tests`'} (no output), then delete it with ${'`-D`'}. | ran git branch -d && ran git diff (main nicho/redactor-tests|nicho/redactor-tests main) && nobranch nicho/redactor-tests
:::`,
  solution: ['git switch -c nicho/redactor-tests', 'mkdir tests && echo "a@b.example" > tests/emails.txt && git add tests && git commit -m "test: add email cases"',
    'echo "555-0100" > tests/phones.txt && git add tests && git commit -m "test: add phone cases"', 'echo "a@b.example.org" > tests/emails.txt && git commit -a --fixup HEAD~1',
    'echo "555-0199" > tests/phones.txt && git commit -a --fixup HEAD~1', 'git rebase -i --autosquash main', { editor: (t) => t }, 'git switch main',
    'git merge --squash nicho/redactor-tests', 'git commit -m "test: add redactor test cases"', 'git branch -d nicho/redactor-tests', 'git diff main nicho/redactor-tests', 'git branch -D nicho/redactor-tests'],
};

// ---------- Unit 8 ----------
units[7] = {
  block: T`:::terminal Lab 8 practice: read a branch like a reviewer, fold in a review fix
user: Nicho
setup: mkdir -p git-lab/nicho && cd git-lab/nicho && git init -q
setup: echo "# Redactor" > README.md && git add . && git commit -q -m "chore: initial commit"
setup: @origin ../server.git
setup: git switch -c nicho/redactor-tests
setup: mkdir tests && printf "a@b.example\nc@d.example\n" > tests/emails.txt
setup: git add tests && git commit -q -m "test: add email cases"
setup: printf "555-0100\n" > tests/phones.txt
setup: git add tests && git commit -q -m "test: add phone cases"
setup: git push -u origin nicho/redactor-tests
intro: ${'`git format-patch`'}, ${'`git am`'} and ${'`git range-diff`'} are not simulated: do those in a real terminal. Here you read your branch the way Jeff will, and put a review fix into the right commit.
task: List what you would send for review: ${'`git log --oneline origin/main..`'} | ran git log.*origin/main\.\.
task: Read the whole change as one diff: ${'`git diff origin/main...`'} (three dots). | ran git diff .*origin/main\.\.\.
task: Bookmark the current tip so you can compare later: ${'`git branch review-1`'}. | branch review-1 && same review-1 nicho/redactor-tests
task: Jeff's review says "add ${'`e@f.example`'} to the email cases". Make the edit and commit it with ${'`--fixup`'} against ${'`test: add email cases`'}. | log-has ^fixup! test: add email cases | ${'`echo "e@f.example" >> tests/emails.txt`'}, then ${'`git commit -a --fixup HEAD~1`'}
task: Fold it in with ${'`git rebase -i --autosquash origin/main`'}, saving the todo list as it is. | no-op && log-lacks ^fixup! && branch-commits nicho/redactor-tests == 2 origin/main && committed tests/emails.txt contains e@f.example
task: See what changed between review rounds: ${'`git diff review-1 nicho/redactor-tests`'}. In a real terminal, ${'`git range-diff`'} shows this commit by commit. | ran git diff review-1
task: Push the new version with ${'`--force-with-lease`'}. | synced nicho/redactor-tests
:::`,
  solution: ['git log --oneline origin/main..', 'git diff origin/main...', 'git branch review-1', 'echo "e@f.example" >> tests/emails.txt', 'git commit -a --fixup HEAD~1',
    'git rebase -i --autosquash origin/main', { editor: (t) => t }, 'git diff review-1 nicho/redactor-tests', 'git push --force-with-lease'],
};

// ---------- Unit 9 ----------
units[8] = {
  block: T`:::terminal Lab 9 practice: tags, and a protected main
user: Nicho
protect: main
setup: mkdir -p git-lab/lab9 && cd git-lab/lab9 && git init -q
setup: echo "0.1.0" > VERSION && git add . && git commit -q -m "chore: initial commit"
setup: echo "fn main() {}" > main.rs && git add . && git commit -q -m "feat: add main"
setup: echo "## 0.1.0" > CHANGELOG.md && git add . && git commit -q -m "docs: add changelog"
setup: @origin ../server.git
intro: Hooks are not simulated: write the pre-push hook from step 1 in a real terminal. This terminal covers tags, and shows what a protected main does.
task: Create an annotated tag ${'`v0.1.0`'} on the current commit, with a message. | annotated v0.1.0 | ${'`git tag -a v0.1.0 -m "Release 0.1.0"`'}
task: Inspect it with ${'`git show v0.1.0`'}: the tag's own tagger, date and message come before the commit. | ran git show v0.1.0
task: Tag an older commit too, ${'`git tag -a v0.0.1 -m "First build" HEAD~2`'}, and list the tags with ${'`git tag`'}. | tag v0.0.1 && same v0.0.1 HEAD~2 && ran git tag\s*($|-l|-n|&&)
task: Delete ${'`v0.0.1`'} locally with ${'`git tag -d`'}. | notag v0.0.1
task: Tags are not pushed unless you ask. Push ${'`v0.1.0`'}: ${'`git push origin v0.1.0`'}. | remote-tag v0.1.0
task: Commit a change on ${'`main`'} and try ${'`git push`'}. The server protects ${'`main`'}: read the error. | commits >= 4 && ran git push && !synced main
:::`,
  solution: ['git tag -a v0.1.0 -m "Release 0.1.0"', 'git show v0.1.0', 'git tag -a v0.0.1 -m "First build" HEAD~2', 'git tag', 'git tag -d v0.0.1', 'git push origin v0.1.0',
    'echo "0.1.1" > VERSION && git commit -am "chore: bump version"', 'git push'],
};

// ---------- Unit 10 (two terminals) ----------
units[9] = {
  block: T`:::terminal Lab 10 practice: reflog and revert
user: Nicho
setup: mkdir -p git-lab/nicho && cd git-lab/nicho && git init -q
setup: echo "v1" > app.txt && git add . && git commit -q -m "chore: initial commit"
setup: @origin ../server.git
intro: Break things on purpose. The server here is a practice server, so pushing to main is allowed.
task: Make three commits, for example by adding a line to ${'`app.txt`'} each time. | commits >= 4 | ${'`echo "v2" >> app.txt && git commit -am "feat: two"`'}
task: Throw two of them away with ${'`git reset --hard HEAD~2`'}, and check ${'`git log --oneline`'}. | reflog-has ^reset: moving to && ran git log
task: Find them in ${'`git reflog`'} and bring them back with ${'`git reset --hard <hash>`'}. | ran git reflog && commits >= 4 | ${'`HEAD@{1}`'} also works in place of the hash.
task: Create ${'`nicho/experiment`'} with a commit on it, switch back to ${'`main`'}, and delete the branch with ${'`git branch -D`'}. | nobranch nicho/experiment && ran git branch -D nicho/experiment
task: Get it back: find its last commit in ${'`git reflog`'} and run ${'`git branch nicho/experiment <hash>`'}. | branch nicho/experiment && branch-commits nicho/experiment >= 1 main
task: On ${'`main`'}, commit a bad change and push it. | pushed main && commits >= 5
task: Undo it the safe way: ${'`git revert HEAD`'}, then push. Why would ${'`reset`'} have been wrong here? | message ^Revert && pushed main
:::

:::terminal Lab 10 practice: find a bug with git bisect
user: Nicho
setup: mkdir -p git-lab/bisect && cd git-lab/bisect && git init -q
setup: echo "step 1" >> app.txt && git add app.txt && git commit -q -m "feat: step 1"
setup: echo "step 2" >> app.txt && git commit -q -am "feat: step 2"
setup: echo "step 3" >> app.txt && git commit -q -am "feat: step 3"
setup: echo "step 4" >> app.txt && git commit -q -am "feat: step 4"
setup: echo "step 5 BUG" >> app.txt && git commit -q -am "feat: step 5"
setup: echo "step 6" >> app.txt && git commit -q -am "feat: step 6"
setup: echo "step 7" >> app.txt && git commit -q -am "feat: step 7"
setup: echo "step 8" >> app.txt && git commit -q -am "feat: step 8"
intro: One of the last 8 commits put the word BUG into app.txt. Find it without reading every commit.
task: Start bisecting: ${'`git bisect start`'}, mark ${'`HEAD`'} bad, and mark the first commit (${'`HEAD~7`'}) good. | bisect-ready | ${'`git bisect start`'}, ${'`git bisect bad HEAD`'}, ${'`git bisect good HEAD~7`'}
task: At each step, test with ${'`grep BUG app.txt`'} and answer ${'`git bisect bad`'} (BUG is there) or ${'`git bisect good`'} (it is not), until git names the first bad commit. | bisect-found step 5
task: Finish with ${'`git bisect reset`'} to go back to ${'`main`'}. | no-op && on main
:::`,
  solutions: [
    ['echo "v2" >> app.txt && git commit -am "feat: two"', 'echo "v3" >> app.txt && git commit -am "feat: three"', 'echo "v4" >> app.txt && git commit -am "feat: four"',
      'git reset --hard HEAD~2', 'git log --oneline', 'git reflog', 'git reset --hard HEAD@{1}', 'git switch -c nicho/experiment',
      'echo "idea" > idea.txt && git add idea.txt && git commit -m "feat: try an idea"', 'git switch main', 'git branch -D nicho/experiment',
      { cmd: (s) => `git branch nicho/experiment ${s.s.repo.reflog.find((e) => /try an idea/.test(e.msg)).id.slice(0, 7)}` },
      'echo "oops" > app.txt && git commit -am "feat: bad change"', 'git push', 'git revert HEAD', 'git push'],
    ['git bisect start', 'git bisect bad HEAD', 'git bisect good HEAD~7',
      { repeat: (s) => (s.s.repo.bisect.found ? null : s.run('grep -q BUG app.txt', { quiet: true }).code === 0 ? 'git bisect bad' : 'git bisect good') }, 'git bisect reset'],
  ],
};

// ---------- Unit 11 ----------
units[10] = {
  block: T`:::terminal Lab 11 practice: a leaked key, before you push
user: Nicho
setup: mkdir -p git-lab/lab11 && cd git-lab/lab11 && git init -q
setup: echo "# Lab 11" > README.md && git add . && git commit -q -m "chore: initial commit"
intro: The key here is fake. With a real key that was already pushed, rewriting history is not enough: tell Jeff and rotate the key.
task: Commit a file ${'`config.txt`'} that contains ${'`API_KEY=fake-123`'}. | committed config.txt contains fake-123 | ${'`echo "API_KEY=fake-123" > config.txt && git add config.txt && git commit -m "chore: add config"`'}
task: Delete it in a second commit with ${'`git rm config.txt`'}. | nofile git-lab/lab11/config.txt && clean && !history-lacks fake-123 && commits >= 3
task: The key is still in history. Find it: ${'`git log -p | grep fake-123`'}. | ran grep.*fake-123
task: Remove it from history with ${'`git rebase -i HEAD~2`'}: change both lines from ${'`pick`'} to ${'`drop`'}. | history-lacks fake-123 && no-op
task: Prove it is gone: ${'`git log -p --all | grep fake-123`'} prints nothing. | ran git log.*--all.*grep fake-123|git log.*-p.*grep fake-123
task: Add a ${'`.gitignore`'} rule that would have stopped it, and commit it. | committed .gitignore contains config.txt
:::`,
  solution: ['echo "API_KEY=fake-123" > config.txt && git add config.txt && git commit -m "chore: add config"', 'git rm config.txt && git commit -m "chore: remove config"',
    'git log -p | grep fake-123', 'git rebase -i HEAD~2', { editor: (t) => t.replace(/^pick/gm, 'drop') }, 'git log -p --all | grep fake-123',
    'echo "config.txt" > .gitignore && git add .gitignore && git commit -m "chore: ignore local config"'],
};

// ---------- Lesson 1 (the long lesson after Unit 2) ----------
const lesson1 = {
  block: T`:::terminal Lesson 1 lab: one repo, eight steps
user: Nicho
intro: Follow the eight lab steps above in this simulated terminal. To create config.txt, run nano config.txt and paste the lines from Step 5.
task: Step 1: set ${'`user.name`'}, ${'`user.email`'} and ${'`init.defaultBranch`'} with ${'`git config --global`'}, then list them with ${'`git config --global --list`'}. | config user.name && config user.email && config init.defaultBranch main && ran git config.*--list
task: Step 2: make ${'`~/git-lab/lesson1`'}, move into it, and run ${'`git init`'}. | repo git-lab/lesson1 && cwd git-lab/lesson1
task: Look inside: ${'`cat .git/HEAD`'}, ${'`ls .git/refs/heads`'} (empty: why?), then ${'`git status`'}. | ran cat .git/HEAD && ran ls .git/refs/heads && ran git status
task: Step 3: create ${'`README.md`'}, stage it and commit it as ${'`docs: add readme`'}. Run ${'`git status --short`'} before and after ${'`git add`'}. | message ^docs: add readme && ran git status (--short|-s)
task: Look at the commit object: ${'`git rev-parse HEAD`'}, then ${'`git cat-file -p HEAD`'}. Why is there no ${'`parent`'} line? | ran git cat-file -p
task: Step 4: append a line to ${'`README.md`'} and stage it, append a second line, then compare ${'`git diff`'}, ${'`git diff --staged`'} and ${'`git diff HEAD`'}. | staged README.md && unstaged README.md && ran git diff --(staged|cached) && ran git diff HEAD
task: Stage both lines and commit them as ${'`docs: describe the scratch repo`'}. | message ^docs: describe && clean
task: Step 5: create ${'`config.txt`'} with the lines above (typo included) and commit it as ${'`feat: add scratch settings`'}. | committed config.txt contains timout && message ^feat: add scratch settings
task: Fix ${'`timout`'} to ${'`timeout`'} and add ${'`theme = dark`'} at the end. Stage only the typo fix with ${'`git add -p`'} and commit it as ${'`fix: correct timeout key spelling`'}. | message ^fix: && committed config.txt contains timeout && committed config.txt lacks theme && unstaged config.txt
task: Commit the theme line as ${'`feat: add theme setting`'}. Step 6: read the history with ${'`git log --oneline --graph --all`'} and ${'`git log --oneline -- README.md`'}. | message ^feat: add theme && ran git log.*-- README.md
task: Step 7: append ${'`junk`'} to ${'`config.txt`'} and stage it, then undo with ${'`git restore --staged config.txt`'} and ${'`git restore config.txt`'}. | ran git restore --staged config.txt && ran git restore config.txt && clean
:::`,
  solution: ['git config --global user.name "Nicho Example"', 'git config --global user.email "nicho@example.com"', 'git config --global init.defaultBranch main', 'git config --global --list',
    'mkdir -p ~/git-lab/lesson1 && cd ~/git-lab/lesson1', 'git init', 'cat .git/HEAD', 'ls .git/refs/heads', 'git status', 'echo "# Lesson 1 scratch" > README.md', 'git status --short',
    'git add README.md', 'git status --short', 'git commit -m "docs: add readme"', 'git rev-parse HEAD', 'git cat-file -p HEAD', 'echo "Practice repo for Nicho." >> README.md',
    'git add README.md', 'echo "Do not push anywhere." >> README.md', 'git diff', 'git diff --staged', 'git diff HEAD', 'git add README.md && git commit -m "docs: describe the scratch repo"',
    'nano config.txt', { editor: () => CONFIG_TXT }, 'git add config.txt && git commit -m "feat: add scratch settings"', 'nano config.txt',
    { editor: (t) => `${t.replace('timout', 'timeout')}theme = dark\n` }, 'git add -p', { answer: 'y' }, { answer: 'n' }, 'git commit -m "fix: correct timeout key spelling"',
    'git add config.txt && git commit -m "feat: add theme setting"', 'git log --oneline --graph --all', 'git log --oneline -- README.md',
    'echo "junk" >> config.txt && git add config.txt', 'git restore --staged config.txt', 'git restore config.txt'],
};

// ---------- Capstone ----------
const SCRIPT_V0 = T`#!/bin/sh\n# modesty: tiny CLI for the capstone lab\ncase \"$1\" in\n  status)\n    echo \"modesty: ok\"\n    ;;\n  *)\n    echo \"usage: modesty.sh <status>\"\n    exit 1\n    ;;\nesac\n`;
const JEFF_HELP = T`#!/bin/sh\n# modesty: tiny CLI for the capstone lab\ncase "$1" in\n  status)\n    echo "modesty: ok"\n    ;;\n  help)\n    echo "modesty: a tiny CLI. Commands: status, help"\n    ;;\n  *)\n    echo "usage: modesty.sh <status|help>"\n    exit 1\n    ;;\nesac`;
const RESOLVED = `#!/bin/sh
# modesty: tiny CLI for the capstone lab
case "$1" in
  status)
    echo "modesty: ok"
    ;;
  help)
    echo "modesty: a tiny CLI. Commands: status, help"
    ;;
  version)
    echo "modesty 0.3.0"
    ;;
  *)
    echo "usage: modesty.sh <status|help|version>"
    exit 1
    ;;
esac
`;
const capstone = {
  block: T`:::terminal Capstone rehearsal: Task #7 from branch to squash merge
user: Nicho
teammate_name: Jeff
protect: main
setup: mkdir -p git-lab/capstone/nicho && cd git-lab/capstone/nicho && git init -q
setup: printf "${SCRIPT_V0}" > modesty.sh
setup: echo "0.2.0" > VERSION
setup: mkdir tests && printf "#!/bin/sh\n./modesty.sh status | grep -q ok\n" > tests/run.sh
setup: git add . && git commit -q -m "chore: initial commit"
setup: @origin ../server.git
setup: @teammate main | VERSION | 0.3.0 | chore: release 0.3.0
teammate: main | modesty.sh | ${JEFF_HELP} | feat: add help subcommand
teammate: squash nicho/version-subcommand | feat: add version subcommand (Task #7)
intro: Rehearse the git side of the capstone before you do it for real. Scripts cannot run here, so ./modesty.sh and ./ci.sh are left for the real lab. Run teammate whenever a step says Jeff does something.
task: Start from an up-to-date ${'`main`'}: ${'`git switch main`'}, then ${'`git pull --ff-only`'}. | on main && synced main && committed VERSION contains 0.3.0
task: Create your branch: ${'`git switch -c nicho/version-subcommand`'}. | on nicho/version-subcommand && same HEAD origin/main
task: Add a ${'`version)`'} case to ${'`modesty.sh`'} (${'`nano modesty.sh`'}) and add ${'`version`'} to the usage line. Commit it as ${'`feat: add version subcommand`'}. | message ^feat: add version subcommand && committed modesty.sh contains version)
task: Jeff just merged something: run ${'`teammate`'}. Then ${'`git fetch origin`'} and ${'`git log --oneline --graph --all`'} to see ${'`main`'} move ahead of you. | ran teammate && ran git fetch && ran git log.*--all
task: ${'`git rebase origin/main`'}. It conflicts: keep both subcommands and make the usage line ${'`<status|help|version>`'}. Then ${'`git add modesty.sh`'} and ${'`git rebase --continue`'}. | no-op && on nicho/version-subcommand && ancestor origin/main HEAD && committed modesty.sh contains help) && committed modesty.sh contains version) && committed modesty.sh contains <status|help|version> && file git-lab/capstone/nicho/modesty.sh lacks <<<<<<<
task: Add a check for ${'`./modesty.sh version`'} to ${'`tests/run.sh`'} and commit it as ${'`test: cover version subcommand`'}. | message ^test: cover version && committed tests/run.sh contains version && branch-commits nicho/version-subcommand == 2 origin/main
task: Push your branch with ${'`-u`'}. | pushed nicho/version-subcommand && upstream nicho/version-subcommand
task: Review comment from Jeff: "read the version from ${'`VERSION`'} instead of hard-coding it". Fix it in the ${'`feat:`'} commit with ${'`git commit -a --fixup <feat hash>`'}, run ${'`git rebase -i --autosquash origin/main`'}, and push with ${'`--force-with-lease`'}. | reflog-has ^rebase \(fixup\) && branch-commits nicho/version-subcommand == 2 origin/main && synced nicho/version-subcommand | For example ${'`echo "modesty $(cat VERSION)"`'} in the version case.
task: Run ${'`teammate`'} again: Jeff squash-merges your branch into ${'`main`'} and deletes it on the server. | teammate-done
task: Clean up: ${'`git switch main`'}, ${'`git pull --ff-only`'}, ${'`git fetch --prune`'}. Try ${'`git branch -d nicho/version-subcommand`'} (why does it refuse?), check ${'`git diff nicho/version-subcommand main`'} prints nothing, then delete it with ${'`-D`'}. | on main && synced main && nobranch nicho/version-subcommand && !tracking origin/nicho/version-subcommand
:::`,
  solution: ['git switch main', 'git pull --ff-only', 'git switch -c nicho/version-subcommand', 'nano modesty.sh',
    { editor: (t) => t.replace('  *)\n', '  version)\n    echo "modesty 0.3.0"\n    ;;\n  *)\n').replace('<status>', '<status|version>') },
    'git add modesty.sh && git commit -m "feat: add version subcommand"', 'teammate', 'git fetch origin', 'git log --oneline --graph --all', 'git rebase origin/main',
    'nano modesty.sh', { editor: () => RESOLVED }, 'git add modesty.sh', 'git rebase --continue',
    'echo "./modesty.sh version | grep -q modesty" >> tests/run.sh', 'git add tests/run.sh && git commit -m "test: cover version subcommand"',
    'git push -u origin nicho/version-subcommand', 'nano modesty.sh', { editor: (t) => t.replace('echo "modesty 0.3.0"', 'echo "modesty $(cat VERSION)"') },
    { cmd: (s) => `git commit -a --fixup ${s.revList([s.headId()]).find((id) => /^feat: add version/.test(s.obj(id).message)).slice(0, 7)}` },
    'git rebase -i --autosquash origin/main', { editor: (t) => t }, 'git push --force-with-lease', 'teammate',
    'git switch main', 'git pull --ff-only', 'git fetch --prune', 'git branch -d nicho/version-subcommand', 'git diff nicho/version-subcommand main', 'git branch -D nicho/version-subcommand'],
};

module.exports = { units, lesson1, capstone };
