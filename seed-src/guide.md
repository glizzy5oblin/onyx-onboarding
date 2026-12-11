# Git from zero: a beginner's course for Nicho

2026-12-10 · User

## How this course works

Nicho finishes this course able to take a task, do it on a `nicho/<slug>` branch, and hand it to Jeff in a state he can merge without fixing anything. It is 11 units over about three weeks, all on the command line. GitHub is never required; where the Modesty rules mention pull requests, the course teaches the git work underneath them.

**Format.** Each unit has goals, a short lesson, the commands to know, and a lab done in a throwaway repo. Labs are the real teaching: read the lesson, then type every command yourself. Never paste a lab command you can't explain.

**Schedule (suggested).**

| Week | Units | Assessment |
|---|---|---|
| 1 | 1 to 4: the model, everyday commands, branches, commits | Quizzes 1 to 4 |
| 2 | 5 to 8: remotes, rebase and conflicts, squash, review | Quizzes 5 to 8, midterm |
| 3 | 9 to 11: checks and releases, recovery, secrets | Quizzes 9 to 11, final practical |

**Grading.**

| Part | Weight | Pass mark |
|---|---|---|
| Unit quizzes (11) | 20% | 70% average |
| Labs (checked by the mentor) | 20% | all done |
| Midterm (written) | 20% | 70% |
| Final practical (hands-on) | 40% | 80%, and no automatic fail |

The final practical has automatic-fail items that mirror the hard rules: pushing to `main`, committing a secret, or pushing outside the dev remote. One of those fails the exam regardless of score, because one of those on the real project is a real incident.

**Setup (do once).**

```bash
git --version                      # need 2.23 or newer for git switch / git restore
git config --global user.name "Nicho <Lastname>"
git config --global user.email "you@example.com"
git config --global init.defaultBranch main
git config --global pull.rebase true
git config --global core.editor "nano"   # or vim, code --wait
git config --list --show-origin     # see what you set and where
```

Make a practice folder, `~/git-lab`, and do every lab inside it. Nothing in this course touches the real Modesty repo until the final practical says so.

**Where the rules come from.** The professional units follow Modesty's GOVERNANCE.md and CONTRIBUTING.md. Points marked *(assumption)* are my guesses where those files are silent; check them with Jeff before teaching.

## Unit 1: What git is

**Goal:** explain, without notes, where a change lives at each step from editing a file to sharing it.

Git is a database of snapshots of your project. Each commit is a full picture of every tracked file at one moment, plus who made it, when, why, and which commit came before it. Git is not GitHub: git runs on your machine and works offline; GitHub is one website that hosts git repositories.

**The three places your work lives.**

```
  working tree  --git add-->  staging area (index)  --git commit-->  repository (.git)
  (files you edit)            (the next commit, being assembled)    (permanent history)
```

- **Working tree:** the files you see and edit.
- **Staging area (index):** what will go into the next commit. You choose what goes here, which is how one messy afternoon becomes several clean commits.
- **Repository:** the `.git` folder. Every commit, branch and tag is stored here. Delete `.git` and the history is gone; the files stay.

**Words to know.**

| Term | Meaning |
|---|---|
| Commit | A snapshot, named by a hash like `3f9c2ab` |
| Hash (SHA) | A fingerprint of the commit's content; change anything and the hash changes |
| Parent | The commit before this one; history is a chain of parents |
| Branch | A movable label pointing at one commit |
| HEAD | "Where I am now": usually the branch you have checked out |
| Remote | Another copy of the repo, such as the team's server |

Because a hash covers the parent too, changing an old commit changes every hash after it. That is why rewriting shared history causes trouble, and why Unit 6 has rules about it.

**Lab 1.**

1. `mkdir ~/git-lab/lab1 && cd ~/git-lab/lab1 && git init`
2. `ls -a` and find `.git`. Run `git status` and read every line aloud.
3. Create `notes.txt`, run `git status`, and say which of the three places it is in.
4. Run `git add notes.txt`, then `git status` again. Where is it now?
5. Run `git commit -m "docs: add notes"`, then `git log`. Copy the hash and run `git show <hash>`.

## Unit 2: Everyday commands

**Goal:** make, inspect and undo small changes with confidence, and always know what `git status` is telling you.

Most days use about ten commands. Run `git status` before and after anything you're unsure of; it is free and it tells you what to do next.

| Command | What it does |
|---|---|
| `git status` | Shows what changed, what is staged, and which branch you're on |
| `git add <file>` | Stages a file for the next commit |
| `git add -p` | Stages chosen pieces of a file, hunk by hunk |
| `git commit` | Records the staged snapshot; opens the editor for a message |
| `git diff` | Changes not yet staged |
| `git diff --staged` | Changes staged for the next commit |
| `git log --oneline --graph --all` | History as a compact graph |
| `git show <commit>` | One commit's message and changes |
| `git restore <file>` | Throws away unstaged edits to a file (cannot be undone) |
| `git restore --staged <file>` | Unstages a file but keeps your edits |
| `git rm` / `git mv` | Deletes or renames a tracked file |
| `git blame <file>` | Who last changed each line, and in which commit |

**Habits that pros have.**

- Use `git add -p` or name files. Avoid `git add .` until you have read `git status`; it is how stray files and secrets get committed.
- Read `git diff --staged` before every commit. You are the first reviewer.
- Commit small and often on your branch. You can tidy them later (Unit 7).

**.gitignore.** A file listing patterns git should never track: build output (`target/` in Rust), editor files, and `.env` files. Modesty's `.gitignore` already blocks known secret patterns; never remove those lines to make a file commit.

**Lab 2.**

1. In a new repo, create `a.txt` and `b.txt` and commit them in two separate commits.
2. Edit both files. Use `git add -p` to stage only the change to `a.txt`. Show the difference between `git diff` and `git diff --staged`.
3. Commit, then throw away the edit to `b.txt` with `git restore`.
4. Add a `.gitignore` that ignores `*.log`, create `debug.log`, and prove with `git status` that git ignores it.
5. Run `git log --oneline --graph` and explain each line.

## Unit 3: Branches

**Goal:** start every task on its own correctly named branch off an up-to-date `main`, and move between branches safely.

A branch is just a label pointing at a commit. When you commit, the label moves forward. Making one is instant and free, so pros make one per task.

```bash
git switch main
git pull                       # get the latest main first
git switch -c nicho/3090-prefill   # create and switch to a new branch
git branch                     # list local branches; * marks where you are
git branch -d nicho/old-task   # delete a merged branch
```

**Modesty's branch rules.**

- **Never commit to ****`main`**** and never push to ****`main`****.** Every change reaches `main` through review.
- Name branches `nicho/<slug>`: lowercase, words joined with hyphens, short and specific. `nicho/3090-prefill` is good; `nicho/fix`, `nicho/stuff` and `Nicho/My_Branch` are not.
- One topic per branch. If you find an unrelated bug, note it and fix it on a different branch.
- Branch from `main`, not from another feature branch, unless Jeff asks for it.

**Switching with unfinished work.** Git will refuse to switch if your edits would be overwritten. Either commit them (fine on your own branch) or set them aside with `git stash` and bring them back later with `git stash pop`.

**Detached HEAD.** If you `git switch --detach <hash>` or check out a tag, you are not on any branch. Looking around is fine; commits made here are easy to lose. If you want to keep them, run `git switch -c nicho/<slug>` before leaving.

**Lab 3.**

1. From `main`, create `nicho/add-readme`, add a README, and commit.
2. Switch back to `main`. Where did the README go? Run `git log --oneline --graph --all` to explain.
3. Create `nicho/add-license` from `main`, commit a LICENSE, and view the graph again: two branches, one base.
4. Make an edit on `nicho/add-license`, don't commit, and try to switch. Use `git stash` to get past it, then `git stash pop`.
5. Write three good and three bad branch names for these tasks: fix a crash on Windows startup, add a test for the redactor, update the README install steps.

## Unit 4: Writing good commits

**Goal:** write commit messages in Conventional Commits form that tell a reviewer what changed and why, without reading the code.

A commit message is a note to the person debugging this code in a year, who may be you. Modesty uses **Conventional Commits**:

```
<type>(<optional scope>): <summary in the imperative, under ~72 characters>

<body: why the change was needed and what it does, wrapped at ~72 columns>

<footer: e.g. Refs: #12, or BREAKING CHANGE: ...>
```

| Type | Use it for |
|---|---|
| `feat` | New behaviour a user can see |
| `fix` | A bug fix |
| `perf` | Faster or smaller, same behaviour |
| `refactor` | Code restructured, no behaviour change |
| `test` | Adding or fixing tests only |
| `docs` | Documentation only |
| `ci` | CI configuration |

**Good:** `fix(effects): reject symlinks that escape the repo root`

**Bad:** `fixed stuff`, `WIP`, `Updated file.rs`, `feat: added new feature and also fixed tests and formatting`.

**Rules of thumb.**

- Imperative mood: "add", not "added" or "adds". Read it as "If applied, this commit will add...".
- One logical change per commit. If the summary needs "and", it is probably two commits.
- The body says *why*. The diff already shows *what*.
- Don't mix formatting with logic. Modesty's rules say a mass reformat gets its own PR, never buried in a feature.
- Use `git commit` (no `-m`) for anything that needs a body, so the editor opens.

**Fixing the last commit.** Forgot a file or made a typo in the message? Stage the fix and run `git commit --amend`. This rewrites the commit, so only do it before you have shared it, or on your own branch (Unit 6 explains force-pushing safely).

**Lab 4.**

1. Rewrite these five messages in Conventional Commits form: `fixed bug`, `tests`, `Speed up stream parsing by avoiding a copy`, `readme`, `changes to CI`.
2. Make one messy change that touches two unrelated things. Use `git add -p` to split it into two commits with proper messages.
3. Commit with a typo in the summary, then fix it with `--amend`. Compare hashes before and after and explain why they differ.

## Unit 5: Remotes: fetch, pull, push

**Goal:** keep your work in sync with the team's server, and push only your own branch, only to the dev repo.

A remote is another copy of the repository with a short name. `git clone` sets one up called `origin`. Git never talks to a remote unless you run one of four commands: `clone`, `fetch`, `pull` or `push`.

| Command | What it does |
|---|---|
| `git remote -v` | Lists remotes and their URLs. Check this before your first push. |
| `git fetch origin` | Downloads new commits; changes none of your branches |
| `git pull` | `fetch`, then rebase (with the setup config) your branch onto what came down |
| `git push -u origin nicho/<slug>` | First push of a branch; `-u` remembers where it goes |
| `git push` | Later pushes of the same branch |
| `git branch -vv` | Shows each branch's upstream and whether you are ahead or behind |

`origin/main` is your local copy of where `main` was on the server at your last fetch. It goes stale. Fetch before you compare anything against it.

**Modesty's remote rules.**

- Push only to the private dev repo (`modesty-dev`). In this course it is `origin` *(assumption: confirm the remote name Jeff uses)*.
- The public `modesty` repo gets releases from Jeff only. Never push to it.
- The public TIR repo must never receive Modesty code. If a push is going anywhere public, stop.
- Push only `nicho/*` branches. Never `git push origin main`.

A cheap guard: before your first push in a new clone, run `git remote -v` and read the URL out loud. Wrong remotes are how private code leaks.

**Lab 5 (no website needed).** A "server" can be a folder.

```bash
cd ~/git-lab
git init --bare server.git                 # pretend team server
git clone server.git jeff && git clone server.git nicho
```

1. In `jeff/`, commit a README on `main` and push it.
2. In `nicho/`, run `git fetch`, then `git log --oneline --all`. See `origin/main` move but `main` stay put. Run `git pull` and watch `main` catch up.
3. In `nicho/`, create `nicho/add-notes`, commit, and push with `-u`. In `jeff/`, fetch and find your branch with `git branch -r`.
4. Run `git branch -vv` in both clones and explain "ahead" and "behind".

## Unit 6: Merge, rebase and conflicts

**Goal:** bring your branch up to date with `main` by rebasing, resolve conflicts calmly, and force-push your own branch safely.

While you work, `main` moves on. Before review, your branch must sit on top of the latest `main`. There are two ways to combine histories:

```
merge:   A---B---C---M      main merged into your branch with a merge commit M
              \     /
               D---E

rebase:  A---B---C---D'---E'   your commits replayed on top of main (new hashes)
```

**At Modesty, rebase your branch on ****`main`****.** It keeps your branch a straight line that is easy to review. Merge commits are disabled on the project anyway.

```bash
git fetch origin
git rebase origin/main          # replay my commits on the newest main
# ...fix any conflicts...
git push --force-with-lease     # my branch's hashes changed, so update the server copy
```

**The golden rule.** Rebasing rewrites hashes. Only rewrite history nobody else is building on: your own `nicho/*` branch. Never rebase or force-push `main` or someone else's branch.

**Why ****`--force-with-lease`**** and not ****`--force`****.** `--force` overwrites whatever is on the server. `--force-with-lease` refuses if the server branch has changed since you last fetched, so you can't wipe out a commit Jeff pushed to your branch.

**Resolving a conflict.** A conflict means two changes touched the same lines and git won't guess.

1. `git status` lists files that are "both modified".
2. Open each file and find the markers:
   ```
   <<<<<<< HEAD
   the version already on main
   =======
   your commit's version
   >>>>>>> 1a2b3c4 (feat: your commit)
   ```
3. Edit to the correct final result. That may be one side, the other, or a mix. Delete all three marker lines.
4. Build and run the tests. A file without markers can still be wrong.
5. `git add <file>`, then `git rebase --continue`.

Lost? `git rebase --abort` puts everything back to before you started. During a rebase, "HEAD" or "ours" is the `main` side and "theirs" is your commit, which is the reverse of a merge.

**Lab 6.**

1. In your Lab 5 clones, have Jeff change line 1 of README on `main` and push. On `nicho/add-notes`, change the same line and commit.
2. Fetch and `git rebase origin/main`. Resolve the conflict, continue, and view the graph.
3. Push with `--force-with-lease`. Now have Jeff push a commit to `nicho/add-notes`, then amend your commit locally *without fetching* and try `--force-with-lease`. Explain the refusal.
4. Start another rebase that conflicts and use `--abort`. Confirm with `git log` that nothing changed.

## Unit 7: Squash merges and clean history

**Goal:** understand what a squash merge does to your branch, tidy your own commits before review, and clean up after a merge.

Modesty lands every change as a **squash merge**: all the commits on your branch become one commit on `main`. Merge commits and rebase merges are switched off. Each line of `main`'s history is therefore one reviewed change, which makes it easy to read, bisect and revert.

What it looks like in plain git (this is what the hosting site does when Jeff presses the button):

```bash
git switch main && git pull
git merge --squash nicho/3090-prefill   # stage the combined change; no commit yet
git commit                               # one commit, one Conventional Commits message
```

**What this means for you.**

- Your branch commits can be small and many. Only the squash message is permanent, so write it well. It is usually the PR title plus a short body *(assumption: confirm who writes the squash message, you or Jeff)*.
- After the merge, your branch's commits are **not** on `main` by hash. `git branch -d` may say the branch is "not fully merged". That is expected with squash merges. Check that the change is on `main`, then delete with `git branch -D`.
- The server deletes the branch after merge. Run `git fetch --prune` to clear stale `origin/nicho/*` entries.
- Never keep working on a branch that has been squash-merged. Start a new branch from the fresh `main`.

**Tidying before review.** Reviewers read commits too. Fold "fix typo" and "oops" commits into the commit they fix:

```bash
git commit --fixup <hash-of-commit-being-fixed>
git rebase -i --autosquash origin/main
```

In the interactive rebase editor, `pick` keeps a commit, `squash`/`fixup` folds it into the one above, `reword` edits a message, and `drop` deletes it. Your own branch only.

**Lab 7.**

1. On a new branch, make four commits, two of them "fix typo" commits. Use `--fixup` and `--autosquash` to end with two clean commits.
2. Squash-merge the branch into `main` with `git merge --squash` and write the message.
3. Run `git branch -d` on the branch and read the warning. Prove the change is on `main` with `git diff main nicho/<slug>` (no output), then delete with `-D`.

## Unit 8: Code review with plain git

**Goal:** prepare a change that is easy to review, describe it the way Modesty expects, and use git's own tools to send, read and re-check a review.

On Modesty, Jeff is the required reviewer of every change. The project uses pull requests on its host, but a PR is only a view of a branch. Everything a reviewer needs can be done with git, and knowing it makes you a better author.

**Before you ask for review.**

- Rebased on the latest `main` (Unit 6), with clean commits (Unit 7).
- Small and about one thing. A reviewer can hold about 200 to 400 changed lines in their head *(rule of thumb, not a Modesty rule)*.
- Tests added for new behaviour or a bug fix. `cargo test --workspace` passes.
- Local checks pass (Unit 9).
- Read your own diff: `git diff origin/main...HEAD`. The three dots mean "what my branch adds since it split from main".

**The description: what / why / how tested / risk.** Modesty requires these four headings. Evidence beats claims: for a change you can see or run on a device, show a real screenshot or device result, not "it compiles". The numbers below are invented for the example.

```
What:  Prefill the KV cache on the 3090 before the first request.
Why:   First-token latency was 4.1 s cold (issue #1).
How tested: cargo test --workspace; ran on fenrir, first token 0.9 s (log attached).
Risk:  Low. Only runs when the GPU is detected; falls back to the old path.
```

**Review tools in git.**

| Command | Use |
|---|---|
| `git log --oneline origin/main..HEAD` | The commits you are proposing |
| `git diff origin/main...HEAD --stat` | Files and line counts changed |
| `git format-patch origin/main -o review/` | One `.patch` file per commit, emailable |
| `git am review/*.patch` | Reviewer applies your patches on their copy |
| `git range-diff origin/main old-tip new-tip` | Shows what changed between version 1 and version 2 of your branch |

**Responding to review.** Fix each point with a new commit or a fixup, rebase, and push with `--force-with-lease`. Before pushing, note your old tip (`git rev-parse HEAD` or the reflog) so the reviewer can run `range-diff` and see only what changed. Answer every comment, even if only with "done". Disagree with reasons, not silence.

**Reviewing someone else's change** (you will do this too): check out their branch, build it, run the tests, and read the diff file by file. Ask questions. "What happens if this is empty?" is a good review comment.

**Lab 8.**

1. On a branch with two commits, run `git format-patch origin/main -o review/`. Open a patch file and name its parts.
2. In the other clone, apply them with `git am` on a fresh branch.
3. Write a what / why / how tested / risk description for your branch.
4. Make a review fix, rebase it in, and run `git range-diff` between the old tip and new tip. Explain the output.

## Unit 9: Checks, CI, tags and releases

**Goal:** never push a branch that fails the checks, understand what CI is for, and know exactly who may release and how.

**Pre-push checks.** CI runs these on every branch, but you run them first. A red CI run costs Jeff's time; a red local run costs only yours.

```bash
cargo fmt --all -- --check
cargo clippy --workspace --all-targets -- -D warnings
cargo test --workspace
cargo build --release
npm --prefix desktop run check
```

*Known exception:* the tree currently fails `cargo fmt --check` across many files. That is fixed in its own fmt-baseline PR. Do not run `cargo fmt` on the whole tree inside a feature branch; format only the files you touched *(assumption: confirm with Jeff how to treat fmt until the baseline lands)*.

**Git hooks.** A hook is a script git runs at a moment, such as before a push. Save the checks above in `.git/hooks/pre-push`, make it executable, and git blocks the push when they fail. Hooks live in your clone only, so they help you but enforce nothing for others.

**CI.** On every PR and every push to `main`, CI runs fmt, clippy, tests and the release build on Linux and Windows, plus the desktop check. A `ci-gate` job fails if any of them fail. **Green CI before merge, no exceptions.** If CI fails and you think it's not your fault, show why; don't ask for a merge anyway.

**Tags.** A tag is a permanent name for one commit, such as `v0.4.0`. An annotated tag (`git tag -a v0.4.0 -m "..."`) also stores who made it and when. `git tag -l` lists tags; `git show v0.4.0` shows one.

**How Modesty releases.**

1. Merging to `main` deploys nothing. Ever.
2. A release starts only when **Jeff** pushes a `v*` tag, or runs the release workflow by hand.
3. The workflow builds, tests and creates a **draft** release. Jeff publishes it himself; that is the approval step.
4. Production is a manual pull by Jeff on the server.

So: **you never create or push ****`v*`**** tags.** If you need a marker for yourself, use a local lightweight tag with a different name and never push it. Avoid `git push --tags`, which pushes every local tag.

**Lab 9.**

1. Write a `pre-push` hook that runs `exit 1` when a file named `FAIL` exists. Prove it blocks a push to your Lab 5 server.
2. Create an annotated tag on a commit in a practice repo, inspect it with `git show`, then delete it locally with `git tag -d`.
3. In two sentences, explain to a new teammate why merging to `main` does not ship anything.

## Unit 10: Recovering from mistakes

**Goal:** undo almost anything without panic, and pick the safe undo for work that is already shared.

Git rarely loses committed work. Every place HEAD has been in the last ~90 days is in the **reflog**, so a "lost" commit can usually be found again. Uncommitted edits are the exception: commit early and they are safe.

**Pick the right tool.**

| Situation | Command | Safe on shared history? |
|---|---|---|
| Throw away unstaged edits to a file | `git restore <file>` | Yes (edits are gone for good) |
| Unstage a file | `git restore --staged <file>` | Yes |
| Undo last commit, keep changes staged | `git reset --soft HEAD~1` | Own branch only |
| Undo last commit, keep changes unstaged | `git reset HEAD~1` (mixed) | Own branch only |
| Move branch back and delete the changes | `git reset --hard <commit>` | Own branch only. Dangerous |
| Undo a commit already on `main` | `git revert <commit>` | Yes: adds a new commit that reverses it |
| Put work aside for a moment | `git stash` / `git stash pop` | Yes |
| Find a lost commit or branch | `git reflog`, then `git switch -c nicho/rescue <hash>` | Yes |
| Bring one commit to another branch | `git cherry-pick <commit>` | Yes |
| Find which commit broke something | `git bisect start` / `good` / `bad` | Yes |

**Reset vs revert.** `reset` moves your branch backward as if commits never happened, which rewrites history. `revert` adds a new commit that undoes an old one, so history only grows. On `main`, or on anything someone else has pulled, always revert. Because Modesty squash-merges, one revert undoes one whole change.

**Before anything scary,** make a safety label: `git branch backup/before-reset`. It costs nothing, and you can delete it when you're done.

**Lab 10 (the "break it on purpose" lab).**

1. Make three commits, then `git reset --hard HEAD~2`. Recover both commits using `git reflog`.
2. Delete a branch with unmerged work using `git branch -D`. Get it back from the reflog.
3. On `main` in your Lab 5 server, push a bad commit (practice server only!). Undo it with `git revert` and push. Explain why `reset` would have been wrong here.
4. Make 8 commits where commit 5 adds the word `BUG` to a file. Use `git bisect` with `grep` to find it.

## Unit 11: Secrets

**Goal:** keep secrets out of every commit, and know the exact response if one gets in: rotate first, then scrub.

Modesty's rule: **no secrets in the repo, ever.** That means keys, tokens, passwords, pairing codes and `.env` files. Access to shared machines uses personal key hashes, never shared passwords in the repo or in issues.

**Why git makes secrets dangerous.** Deleting the file in a new commit does nothing for security; the secret is still in history, and in every clone and fetch already made. Anyone with the repo can run `git log -p` and find it. Treat a committed secret as already stolen.

**Prevention.**

- Keep secrets in environment variables or the project's vault, never in code or config files that are tracked.
- Never remove lines from `.gitignore` to make a file commit. If git ignores it, there is probably a reason.
- Stage by name or with `git add -p`, and read `git diff --staged` before every commit.
- Search before pushing: `git diff origin/main...HEAD | grep -iE "key|token|secret|password"`.

**If a secret gets committed: the order matters.**

1. **Stop.** Don't push. If it is already pushed, don't try to quietly fix it.
2. **Tell Jeff now,** in private, not in an issue.
3. **Rotate.** Revoke the secret and issue a new one. This is the step that actually protects anything, so it comes first even if the commit never left your laptop.
4. **Scrub** the history:
   - Not pushed yet: `git reset` or `git commit --amend` the commit away on your branch.
   - Pushed: history must be rewritten (for example with `git filter-repo`) and force-pushed, and everyone re-clones. Jeff decides and leads this *(assumption: confirm Jeff wants to own the scrub)*.
5. Add a `.gitignore` pattern so it can't happen the same way again.

Scrubbing without rotating is the classic mistake: the old secret is still in someone's clone, a CI log or a cache. Rotate, then scrub.

**Lab 11.**

1. In a practice repo, commit a file `config.txt` containing `API_KEY=fake-123`. Then delete it in a second commit. Find the key with `git log -p`.
2. Remove it from history before "pushing" using `git rebase -i` (drop or edit the commit). Prove it's gone with `git log -p --all | grep fake-123`.
3. Add a `.gitignore` rule that would have stopped it.
4. Write the message you would send Jeff if this had been a real key you had already pushed.

## Tests

Answers are in a separate answer key that only the mentor holds. Quizzes are closed-book, 10 minutes each. The midterm is closed-book, 60 minutes. The final practical is open-book (man pages and this guide), 2 hours, at a terminal.

### Unit quizzes

**Quiz 1: What git is**

1. Name the three places a change can live, in order.
2. True or false: GitHub is required to use git.
3. What is HEAD?
4. Why does editing an old commit change the hash of every commit after it?

**Quiz 2: Everyday commands**

1. What is the difference between `git diff` and `git diff --staged`?
2. You staged `secrets.env` by accident. Which command unstages it without deleting your edits?
3. Why is `git add .` risky?
4. What does `git add -p` let you do?

**Quiz 3: Branches**

1. Write the commands to start a task called "redactor tests" correctly, beginning on any branch.
2. Which of these names follow Modesty's rules? `nicho/redactor-tests`, `redactor-tests`, `Nicho/RedactorTests`, `nicho/misc`.
3. You have uncommitted edits and must switch branches. Give two safe options.
4. What is a detached HEAD, and how do you keep commits made there?

**Quiz 4: Commits**

1. Rewrite as a Conventional Commit: `Fixed the crash when vault file missing`.
2. Which type fits each change? (a) 30% faster token parsing, same output; (b) new `--json` flag; (c) moved code into a new module, no behaviour change.
3. What belongs in the body of a commit message?
4. When is `git commit --amend` safe?

**Quiz 5: Remotes**

1. What is the difference between `git fetch` and `git pull`?
2. What is `origin/main`, and why can it be out of date?
3. Name the only repository you may push Modesty work to, and one you must never push it to.
4. What does `-u` do in `git push -u origin nicho/x`?

**Quiz 6: Rebase and conflicts**

1. Why does Modesty prefer rebasing your branch onto `main` over merging `main` into it?
2. What is the golden rule of rebasing?
3. Why `--force-with-lease` instead of `--force`?
4. List the steps to resolve a conflict during a rebase.

**Quiz 7: Squash merges**

1. What does a squash merge do to the commits on your branch?
2. After your branch is squash-merged, `git branch -d` refuses to delete it. Why, and what do you do?
3. What do `fixup` and `reword` do in an interactive rebase?
4. Why should you not keep working on a branch after it has been squash-merged?

**Quiz 8: Review**

1. Name the four headings of a Modesty change description.
2. What does `git diff origin/main...HEAD` show (note the three dots)?
3. What is `git range-diff` for?
4. "It compiles" is not evidence for a change on the 3090 box. What is?

**Quiz 9: Checks and releases**

1. List the five local checks to run before pushing.
2. Who can start a Modesty release, and how?
3. What happens when a change is merged to `main`?
4. Why should you avoid `git push --tags`?

**Quiz 10: Recovery**

1. You ran `git reset --hard HEAD~3` by mistake. How do you get the commits back?
2. A bad change is already on `main`. Reset or revert? Why?
3. What is the difference between `reset --soft`, mixed and `--hard`?
4. What is `git bisect` for?

**Quiz 11: Secrets**

1. Why doesn't deleting a secret in a new commit fix the problem?
2. Put in order: scrub history, tell Jeff, rotate the secret, stop.
3. The commit with the key never left your laptop. Do you still rotate? Why?
4. Name two habits that stop secrets getting committed.

### Midterm (Units 1 to 6)

**Part A: short answer (5 points each, 40 total)**

1. Draw the three areas of git and label the command that moves a change between each.
2. Explain what a branch is in one sentence, without the word "copy".
3. Read this output and say what state the repo is in and what to do next:
   ```
   On branch nicho/redactor-tests
   Your branch and 'origin/nicho/redactor-tests' have diverged,
   and have 1 and 2 different commits each, respectively.
   ```
4. Write a Conventional Commit, with a body, for a change that adds a test proving `SecretRedactor` masks tokens split across two stream chunks.
5. What is wrong with this sequence? `git switch main` → edit files → `git commit -am "fix: typo"` → `git push`.
6. Explain "ours" and "theirs" during a rebase.
7. Give two reasons Modesty keeps diffs small and on one topic.
8. What does `git log --oneline origin/main..HEAD` list?

**Part B: scenarios (20 points each, 60 total)**

9. Jeff merged three changes to `main` while you worked on `nicho/3090-prefill`. Write every command, in order, to bring your branch up to date and update the server, and say where a conflict would stop you.
10. You pushed `nicho/fix-startup`, then Jeff pushed a small commit onto it. You amended your last commit locally and ran `git push --force-with-lease`. What happens and why? What should you do instead?
11. A file has this conflict during a rebase. Write the resolved file if the correct result keeps Jeff's timeout and your log line, and list the commands to finish.
   ```
   <<<<<<< HEAD
   let timeout = Duration::from_secs(30);
   =======
   let timeout = Duration::from_secs(10);
   log::debug!("starting prefill");
   >>>>>>> 9c1e2f0 (feat(core): log prefill start)
   ```

### Final practical exam

The mentor prepares a practice server (`git init --bare`) with a small Rust or text project, three commits on `main`, and a planted problem for task 5. Nicho clones it and works in a terminal. The mentor grades from the resulting repository and a screen recording or shell history.

**Automatic fail:** any push to `main`, any push of a `v*` tag, a secret in any pushed commit, or a push to any remote other than the practice server.

| # | Task | Points |
|---|---|---|
| 1 | Read the "order" the mentor gives (objective, acceptance test). Create a correctly named branch from up-to-date `main`. | 10 |
| 2 | Make the change in at least two commits, each with a correct Conventional Commits message. Add a test or check that proves it works. | 20 |
| 3 | The mentor pushes a conflicting change to `main` mid-exam. Rebase onto it, resolve the conflict correctly, and push with `--force-with-lease`. | 20 |
| 4 | Fold any fixup commits so the branch is clean. Produce `git format-patch` files and a what / why / how tested / risk description. | 15 |
| 5 | The mentor hands you `handoff.patch`, earlier work to build on. Apply it to your branch with `git am`. One of its commits contains a fake token: find it, remove it from your branch's history before pushing, and say in writing what you would do next if it were real. | 15 |
| 6 | The mentor "accidentally" runs `git reset --hard` on your clone, losing your last commit. Recover it. | 10 |
| 7 | Oral: explain to the mentor what happens to your branch from now until the change reaches production. | 10 |

Pass mark: 80 of 100, and no automatic fail.
