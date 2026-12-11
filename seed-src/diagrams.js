'use strict';
// Diagrams for the bundled git course, as :::diagram blocks (rendered by src/diagrams.js).
// Each unit entry lists where a block goes: `before` an exact line of the unit text, or `replace` a passage.
// Commit graphs are drawn from the simulator running the commands below, so they match what git really does.
const D = (kind, caption, body) => `:::diagram ${kind} ${caption}\n${body.trim()}\n:::`;

const threePlaces = D('flow', 'The three places a change lives, and the commands that move it between them', `
box: Working tree | the files you see and edit
box: Staging area | the next commit, being built
box: Repository | .git: permanent history
arrow: 1 -> 2 | git add
arrow: 2 -> 3 | git commit
arrow: 2 -> 1 | git restore (discard edits)
arrow: 3 -> 2 | git restore --staged (unstage)
`);

const intro = D('steps', 'How each lesson works', `
step: Read | the lesson and its diagrams
step: Practise | turn every task green in the practice terminal
step: Unlock | the next lesson opens
step: Real lab | the same steps in your own terminal
step: Sign-off | your mentor checks your work
per_row: 5
`);

const units = [
  // Unit 1: What git is
  [
    { replace: /```\n  working tree  --git add-->[\s\S]*?```\n/, block: threePlaces },
    { before: '**Words to know.**', block: D('gitgraph', 'History is a chain of commits. Each one points back to its parent; the branch label (main) points at the newest, and HEAD shows where you are.', `
commit: add README
commit: add parser
commit: fix typo in README
`) },
  ],
  // Unit 2: Everyday commands
  [
    { before: '**Habits that pros have.**', block: `${D('flow', 'What git diff compares', `
box: Working tree | your edits
box: Staging area | what you have added
box: Last commit | HEAD
arrow: 1 -> 2 | git diff
arrow: 2 -> 3 | git diff --staged
arrow: 1 -> 3 | git diff HEAD
`)}\n\n${D('steps', 'The everyday loop: look before every step', `
step: Look | \`git status\`
step: Read | \`git diff\`
step: Pick | \`git add -p\` chooses the hunks
step: Check | \`git diff --staged\`
step: Commit | \`git commit\` with a clear message
step: Confirm | \`git log --oneline\`
per_row: 3
`)}` },
  ],
  // Unit 3: Branches
  [
    { before: "**Modesty's branch rules.**", block: D('gitgraph', 'A branch is a label on a commit. Committing moves only the label you are on (HEAD).', `
commit: initial commit
commit: add parser
git switch -c nicho/add-readme
panel: 1. git switch -c nicho/add-readme
commit: docs: add README
panel: 2. Commit on the branch
git switch main
commit: fix: handle empty input
panel: 3. Back on main, commit again: the branches diverge
`) },
    { before: '**Detached HEAD.**', block: D('gitgraph', 'Detached HEAD: HEAD points at a commit instead of a branch. New commits here belong to no branch until you create one.', `
commit: initial commit
commit: add parser
commit: add tests
git switch --detach HEAD~1
panel: git switch --detach HEAD~1
commit: experiment
panel: A commit made while detached
git switch -c nicho/experiment
panel: git switch -c nicho/experiment keeps it
`) },
  ],
  // Unit 4: Writing good commits
  [
    { before: '**Lab 4.**', block: D('gitgraph', 'git commit --amend does not edit a commit; it makes a new one and moves the branch to it. The old commit drops out of history (only the reflog remembers it), which is why you only amend what you have not shared.', `
commit: docs: add README
commit: fix: handle a missing vault fle
panel: Before: a typo in the last commit
echo "more" >> file-2.txt
git add -A
git commit -q --amend -m "fix: handle a missing vault file"
show: lost
panel: After git commit --amend
`) },
  ],
  // Unit 5: Remotes
  [
    { before: "**Modesty's remote rules.**", block: `${D('flow', 'Your machine and the server only talk when you run fetch, pull or push', `
box: Working tree | your files
box: Local branches | main, nicho/x
box: origin/main | your copy of the server
box: Server (origin) | modesty-dev
arrow: 1 -> 2 | git commit
arrow: 2 -> 4 | git push
arrow: 4 -> 3 | git fetch | blue
arrow: 3 -> 2 | git pull (fetch + rebase) | blue
`)}\n\n${D('gitgraph', 'origin/main only moves when you fetch. Then rebase puts your work on top of it.', `
commit: initial commit
commit: add parser
@origin
@teammate main | team.txt | x | feat: teammate change
commit: my local change
panel: 1. Before fetch: you cannot see the new server commit
@fetch
panel: 2. After git fetch: origin/main moved, main did not
git rebase origin/main
show: lost
panel: 3. After git rebase origin/main (what git pull does)
`)}` },
  ],
  // Unit 6: Merge, rebase and conflicts
  [
    { replace: /```\nmerge: {3}A---B---C---M[\s\S]*?```\n/, block: D('gitgraph', 'Two ways to combine the same work. Merge adds a merge commit; rebase replays your commits on top of main with new hashes. Modesty rebases.', `
commit: initial commit
commit: add parser
git switch -c nicho/redactor
commit: add redactor test
commit: handle empty input
git switch main
commit: teammate fix
git switch nicho/redactor
panel: Before: main moved on while you worked
git merge --no-ff main -m "Merge main into nicho/redactor"
panel: Option A: git merge main (not used at Modesty)
from: 1
git rebase main
show: lost
panel: Option B: git rebase main (what Modesty does)
`) },
    { before: '**Lab 6.**', block: D('steps', 'When a rebase stops on a conflict', `
step: Read | \`git status\` lists the conflicted files
step: Edit | keep the right lines; delete the <<<<<<< ======= >>>>>>> markers
step: Stage | \`git add <file>\`
step: Continue | \`git rebase --continue\`
step: Escape hatch | \`git rebase --abort\` puts everything back
per_row: 5
`) },
  ],
  // Unit 7: Squash merges
  [
    { before: '**What this means for you.**', block: D('gitgraph', 'A squash merge turns all your branch commits into one new commit on main. Your branch still points at the old commits, which are not on main, so git branch -d says "not fully merged".', `
commit: initial commit
git switch -c nicho/3090-prefill
commit: feat: prefill the form
commit: fix typo
commit: test: cover prefill
panel: 1. Your branch, ready to merge
git switch main
git merge --squash nicho/3090-prefill
git commit -q -m "feat: prefill the form (#3090)"
panel: 2. After git merge --squash and git commit
git branch -D nicho/3090-prefill
show: lost
panel: 3. After git branch -D: only the reflog remembers the old commits
`) },
    { before: '**Lab 7.**', block: D('gitgraph', 'git commit --fixup marks a commit as a fix for an earlier one; git rebase --autosquash folds it in.', `
commit: initial commit
git switch -c nicho/parser
commit: feat: add parser
commit: test: parser cases
git commit -q --allow-empty --fixup HEAD~1
panel: Before: a fixup! commit at the end
git rebase --autosquash main
show: lost
panel: After git rebase -i --autosquash main
`) },
  ],
  // Unit 8: Code review with plain git
  [
    { before: '**Before you ask for review.**', block: D('steps', 'The review loop', `
step: Prepare | rebase on origin/main; run the checks
step: Push | \`git push -u origin nicho/x\`
step: Describe | what, why, how tested, risk
step: Review | Jeff reads the diff and comments
step: Respond | fixup commits, then rebase
step: Re-push | \`git push --force-with-lease\`
step: Merge | Jeff squash-merges when CI is green
per_row: 4
`) },
    { before: '**Review tools in git.**', block: D('gitgraph', 'What a reviewer reads: the commits on your branch that are not on main (git log main..nicho/x, ringed).', `
commit: initial commit
commit: add parser
git switch -c nicho/x
commit: feat: add --json flag
commit: test: json output
git switch main
commit: teammate fix
git switch nicho/x
highlight: main..nicho/x
`) },
  ],
  // Unit 9: Checks, CI, tags and releases
  [
    { before: '**How Modesty releases.**', block: `${D('gitgraph', 'A tag is a permanent name for one commit. Unlike a branch, it never moves.', `
commit: feat: first release
git tag -a v0.3.0 -m "Release 0.3.0"
commit: fix: handle empty config
commit: feat: add --json flag
git tag -a v0.4.0 -m "Release 0.4.0"
commit: docs: update README
`)}\n\n${D('steps', 'From your laptop to a release', `
step: Check locally | fmt, clippy, tests before you push
step: Push | your branch to modesty-dev
step: CI | ci-gate must be green
step: Squash merge | one commit lands on main
step: Tag | \`git tag -a v0.4.0\`
step: Release | built from the tag
per_row: 3
`)}` },
  ],
  // Unit 10: Recovering from mistakes
  [
    { before: '**Reset vs revert.**', block: D('gitgraph', 'reset moves the branch back (the commit is only in the reflog now: fine on your own branch). revert adds a new commit that undoes the old one (safe on shared branches).', `
commit: initial commit
commit: add parser
commit: bad change
panel: Before: a bad commit on the branch
git reset --hard HEAD~1
show: lost
panel: git reset --hard HEAD~1
from: 1
git revert --no-edit HEAD
panel: git revert HEAD
`) },
  ],
  // Unit 11: Secrets
  [
    { before: '**If a secret gets committed: the order matters.**', block: D('gitgraph', 'Deleting a secret in a new commit leaves it in history. Rewriting history removes it from the branch, but copies live on in the reflog and in every clone already made: rotate the key first.', `
commit: initial commit
commit: chore: add config (with API_KEY)
commit: chore: remove config
panel: Deleted in a new commit: the key is still in history
git reset --hard HEAD~2
show: lost
panel: History rewritten: gone from the branch, not from the reflog
`) },
  ],
];

const lesson1 = D('gitgraph', 'Each commit moves the branch label forward, and HEAD comes with it. A detached HEAD points straight at a commit.', `
commit: add notes.txt
panel: First commit
commit: add config.txt
panel: Second commit: main moves forward
commit: update notes
panel: Third commit
git switch --detach HEAD~1
panel: git switch --detach HEAD~1
`);

const capstone = D('steps', 'The capstone, start to finish', `
step: Read the order | \`TASK-7.md\`
step: Branch | \`git switch -c nicho/version-subcommand\`
step: Build | small Conventional Commits
step: Check | \`./ci.sh\` says GREEN
step: Rebase | onto the latest origin/main
step: Push | \`git push -u origin\` your branch
step: Review | answer every comment
step: Squash merge | then clean up the branch
per_row: 4
`);

module.exports = { threePlaces, intro, units, lesson1, capstone };
