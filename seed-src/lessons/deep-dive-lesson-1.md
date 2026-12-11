# Lesson 1: Commits, the index and HEAD

By the end of this lesson you can say where any change lives (working tree, staging area or a commit), what HEAD points at, and turn a messy edit into clean Conventional Commits from the command line.

This is the long version of Units 1 and 2, with a taste of Unit 4. It uses the same words and the same practice folder, `~/git-lab`, so the two can be read side by side.

| Part | Time | What happens |
|---|---|---|
| Read: git's model | 30 min | Commits, the three places, HEAD and refs |
| Read: everyday commands | 30 min | status, add, add -p, commit, diff, log, restore |
| Read: team-style commits | 15 min | Conventional Commits as Modesty uses them |
| Lab | 60 to 90 min | Every command run in a scratch repo, with checkpoints |

**Before you start.** You need a terminal, git 2.28 or newer (`git --version`), and a text editor. Every command below was run on git 2.43; output on other versions may differ in small wording.

**How to use it.** Read a part, then do the matching lab steps. Type every command instead of pasting it. When output surprises you, run `git status` and read it before doing anything else.

::placeholder[Video: the three places, animated](A 3-minute screen recording: edit a file, git add, git commit, with git status shown after each step)

## Git's model

Git stores snapshots, not changes. Everything else in this course (branches, rebasing, squash merges, undoing mistakes) is easier once these four ideas are solid: commits, the three places, refs, and HEAD.

### Commits are snapshots in a chain

A commit records the full state of every tracked file at one moment, plus the author, the time, the message, and the hash of the commit before it (its parent). Git saves space by reusing files that did not change, so a full snapshot is cheap.

Each commit is named by a hash: a 40-character fingerprint of its contents, usually shortened to 7 characters like `415c895`. The hash covers the parent's hash too. Change anything in an old commit and its hash changes, and so does the hash of every commit after it. That is why Unit 6 has strict rules about rewriting shared history.

```
415c895 <-- 94c39e1 <-- de1074e      each arrow points to the parent
(oldest)                (newest)
```

### The three places a change lives

```
 working tree  --git add-->  staging area  --git commit-->  repository
 (your files)               (the index)                   (.git folder)
      <--git restore--         <--git restore --staged--
```

- **Working tree**: the files on disk that you edit.
- **Staging area**, also called **the index**: a draft of the next commit. `git add` copies a file's current content into it. Nothing is committed until you run `git commit`.
- **Repository**: the `.git` folder, which holds every commit, branch and tag.

The staging area is git's best feature for professional work. It lets one afternoon of mixed edits become several small commits, each about one thing, which is what Modesty's reviewers want.

One file can be in two places at once. If you stage a file and then edit it again, the staging area keeps the older version and the working tree has the newer one. `git status` then lists the file under both "Changes to be committed" and "Changes not staged for commit". Lab step 4 makes this happen on purpose.

### Refs: names for commits

Nobody wants to type hashes. A **ref** is a name that points at a commit.

- A **branch** is a ref that moves. `main` is stored as a tiny file, `.git/refs/heads/main`, that contains one hash. When you commit on `main`, git writes the new hash into that file.
- A **tag** is a ref that stays put, used for releases like `v0.4.0` (Unit 9).
- A **remote-tracking ref** like `origin/main` is your copy of where a branch was on the server the last time you fetched (Unit 5).

### HEAD: where you are

**HEAD** answers "what am I standing on?". Normally it points at a branch, not straight at a commit. Open `.git/HEAD` and you will see `ref: refs/heads/main`. So a commit does three things in order: it saves the snapshot with HEAD's commit as its parent, then moves the branch HEAD points at to the new commit, and HEAD follows along.

```
HEAD --> main --> de1074e --> 94c39e1 --> 415c895
```

You can name commits relative to HEAD: `HEAD~1` is its parent, `HEAD~2` the grandparent. If HEAD points straight at a commit instead of a branch, that is a **detached HEAD** (Unit 3).

## Everyday commands

A handful of commands cover most of a working day. Each one either moves content between the three places or shows you what is in them.

| Command | Moves or shows | Use it when |
|---|---|---|
| `git status` | Shows all three places | Before and after anything you are unsure of |
| `git add <file>` | Working tree to staging area | A whole file is ready |
| `git add -p` | Chosen hunks to staging area | A file holds more than one change |
| `git commit` | Staging area to a new commit | The staged draft is one complete idea |
| `git diff` | Working tree vs staging area | "What have I not staged yet?" |
| `git diff --staged` | Staging area vs HEAD | "What will this commit contain?" |
| `git log` | The commit chain | "What happened, and in what order?" |
| `git restore --staged <file>` | HEAD's version back into the staging area | You staged something by mistake; your edits stay |
| `git restore <file>` | Staging area's version back over the working tree | You want to throw edits away; this cannot be undone |

### git status

Read it top to bottom: which branch you are on, then "Changes to be committed" (staged), then "Changes not staged for commit" (edited, not staged), then "Untracked files" (git has never stored them). Each section prints the command that undoes it. `git status --short` is the compact form: the left column is the staging area, the right column the working tree, so `MM config.txt` means "modified and staged, then modified again".

### git add and git add -p

`git add <file>` stages the file exactly as it is now. Edit it again later and you must add it again.

`git add -p` (patch mode) walks through each **hunk**, a block of changed lines, and asks what to do. The answers you need on day one:

| Key | Meaning |
|---|---|
| `y` | Stage this hunk |
| `n` | Skip it for now |
| `s` | Split it into smaller hunks (only when there are unchanged lines between the changes) |
| `e` | Edit the hunk by hand in your editor |
| `q` | Quit; what you already staged stays staged |
| `?` | Help |

Git groups changes that sit within about six lines of each other into one hunk. If two unrelated edits are close together, press `s` to split them.

Prefer `git add -p` or named files over `git add .` (Unit 2's habit). `git add .` stages everything, including stray files and secrets.

### git commit

`git commit` opens your editor for the message. `git commit -m "docs: add readme"` is fine for a one-line message. Use the editor whenever the commit needs a body explaining why. A commit contains only what is staged, never what is merely edited.

### Three diffs

```
git diff            working tree   vs  staging area     (unstaged edits)
git diff --staged   staging area   vs  HEAD             (the next commit)
git diff HEAD       working tree   vs  HEAD             (everything since the last commit)
```

The most common surprise: after `git add`, plain `git diff` prints nothing. The change did not vanish. It moved to the staging area, so look with `--staged`. Read `git diff --staged` before every commit; you are the first reviewer.

### git log

| Command | Shows |
|---|---|
| `git log` | Full entries: hash, author, date, message |
| `git log --oneline` | One line per commit |
| `git log --oneline --graph --all` | Every branch as a graph |
| `git log -p` | Each commit with its diff |
| `git log --stat` | Which files each commit touched |
| `git log -- <file>` | Only commits that changed that file |
| `git show <commit>` | One commit's message and diff, e.g. `git show HEAD~1` |

Press `q` to leave the pager when output is long.

## Writing commits the team way

Modesty's CONTRIBUTING.md asks for Conventional Commits prefixes: `feat`, `fix`, `perf`, `docs`, `refactor`, `test`, `ci`. Unit 4 has the full table; this lesson uses them from the first commit so the habit forms early.

```
<type>(<optional scope>): <summary in the imperative, under ~72 characters>

<optional body: why this change, not what; wrap at ~72 characters>
```

| In the lab | Type | Why that type |
|---|---|---|
| `docs: add readme` | docs | Only documentation changed |
| `feat: add scratch settings` | feat | New behaviour (a new settings file) |
| `fix: correct timeout key spelling` | fix | Repairs something that was wrong |
| `feat: add theme setting` | feat | Adds a new option |

Three rules carry most of the weight:

1. **One idea per commit.** If the summary needs "and", split it with `git add -p`.
2. **Imperative mood.** "add", not "added". Read it as "If applied, this commit will add the theme setting".
3. **The body says why.** The diff already shows what.

How much this matters day to day: Modesty squash-merges every change, so the PR title usually becomes the one commit on `main` (Unit 7). Your branch commits are still read in review, so they should still be clean. *(Guess: who writes the final squash message is an open question for Jeff.)*

Scopes like `fix(effects):` appear in the course, but CONTRIBUTING.md does not mention them. *(Guess: treat a scope as optional, naming the crate without the `modesty-` prefix.)*

## Lab: one repo, eight steps

Every step was run on git 2.43. Your hashes will differ, because they include your name and the time. Each step ends with a **checkpoint**: say the answer out loud, or write it down for your mentor.

**Step 1: Introduce yourself to git (once per machine).**

```bash
git config --global user.name "Nicho <Lastname>"
git config --global user.email "<your work email>"
git config --global init.defaultBranch main
git config --global --list
```

Checkpoint: why does git need your name before your first commit?

**Step 2: Make a repo and look inside.**

```bash
mkdir -p ~/git-lab/lesson1 && cd ~/git-lab/lesson1
git init
cat .git/HEAD          # ref: refs/heads/main
ls .git/refs/heads     # empty: main has no commit to point at yet
git status             # "No commits yet"
```

Checkpoint: HEAD points at `main`, but `main` does not exist yet. What will create it?

**Step 3: First commit, watched through all three places.**

```bash
echo "# Lesson 1 scratch" > README.md
git status --short     # ?? README.md   (untracked)
git add README.md
git status --short     # A  README.md   (staged)
git ls-files --stage   # the index itself: one line for README.md
git commit -m "docs: add readme"
cat .git/refs/heads/main   # a 40-character hash
git rev-parse HEAD         # the same hash
git cat-file -p HEAD       # tree, author, committer, message; no parent yet
```

Checkpoint: why does this commit have no `parent` line? Which file changed when you committed?

**Step 4: Three diffs, and one file in two places.**

```bash
echo "Practice repo for Nicho." >> README.md
git diff               # shows the new line
git add README.md
git diff               # prints nothing. Why?
git diff --staged      # the line is here now
echo "Do not push anywhere." >> README.md
git status             # README.md is listed under BOTH sections
git diff               # only "Do not push anywhere."
git diff HEAD          # both new lines
```

Now decide: run `git add README.md` and commit both lines with `git commit -m "docs: describe the scratch repo"`.

Checkpoint: if you had committed before the second `git add`, which line would be in the commit?

**Step 5: Split a messy edit with git add -p.** Create `config.txt` with exactly these lines (the typo on line 2 is deliberate):

```
# scratch settings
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
```

```bash
git add config.txt
git commit -m "feat: add scratch settings"
sed -i 's/timout/timeout/' config.txt     # on macOS: sed -i '' 's/timout/timeout/' config.txt
echo "theme = dark" >> config.txt
git diff                                  # two hunks: the typo fix and the new line
git add -p config.txt                     # answer y to the first hunk, n to the second
git status --short                        # MM config.txt
git diff --staged                         # only the typo fix
git commit -m "fix: correct timeout key spelling"
git add config.txt
git commit -m "feat: add theme setting"
```

Checkpoint: what do the two letters in `MM` mean? Why is this better than one commit called "fix typo and add theme"?

**Step 6: Read the history.**

```bash
git log --oneline            # five commits, newest first
git log --oneline --graph --all
git log --stat -2
git log --oneline -- README.md   # only the two README commits
git show HEAD~1              # the typo fix
git rev-parse HEAD main      # the same hash twice
```

Checkpoint: name the commit at `HEAD~4` without looking it up.

**Step 7: Undo before committing.**

```bash
echo "junk" >> config.txt
git add config.txt
git status --short            # M  config.txt  (staged)
git restore --staged config.txt
git status --short            #  M config.txt  (edited, not staged)
git restore config.txt
git status                    # nothing to commit, working tree clean
```

Checkpoint: which of those two commands could lose work, and why?

**Step 8: Explain it back.** Draw, on paper, the five commits as a chain with `main` and HEAD on it. Then explain to your mentor what happens to the drawing, step by step, when you run `git commit` once more.

## Five common mistakes

| Mistake | What happens | Habit that prevents it |
|---|---|---|
| `git add .` without reading `git status` | Stray files, build output or a `.env` get committed | Name files or use `git add -p` |
| Editing after `git add`, then committing | The commit holds the older version | Run `git status` right before `git commit` |
| Expecting `git diff` to show staged work | "My changes disappeared" panic | Use `git diff --staged` |
| `git restore <file>` to unstage | Edits are thrown away for good | Unstage with `git restore --staged` |
| One commit for several ideas | Review is slow and the change is hard to revert | Split with `git add -p`, one type prefix each |

When you have finished the lesson and its lab, tell your mentor. **Test 1** checks this lesson and is assigned separately.
