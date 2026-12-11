# Capstone lab: from Task order to squash merge

You take one small order all the way through the Modesty workflow, using only the git command line: read the order, branch, commit, rebase, send patches for review, fix the feedback, get squash merged, clean up, and report back.

## Where this fits

Do this lab after Unit 11 and before the final practical. It is a coached dress rehearsal. It is not timed or graded, and your mentor can pause and explain at any step.

The final practical tests the solo skills: branching, a conflict, patches, a leaked token, reflog recovery. This lab covers the parts the final leaves out:

- reading a Task / Order and proving its acceptance test
- a full review round: patches out, feedback in, fixups folded, `range-diff` back to the reviewer
- the squash merge seen from Jeff's side
- why `git branch -d` refuses after a squash merge, and how to check it is safe to force
- reporting back on the order

Your mentor plays Jeff. Budget about 90 minutes.

The lab lives in `~/git-lab/capstone`, next to the other labs, and uses the same kind of practice server: a plain folder made with `git init --bare`. No GitHub is involved. Your mentor sets it up and gives you:

| Path | What it is |
|---|---|
| `server.git/` | The shared repo, standing in for `modesty-dev`. Nobody works in here directly |
| `jeff/` | Jeff's clone (your mentor uses it) |
| `nicho/` | Your clone, configured as "Nicho (lab)" |
| `TASK-7.md` | The order you work from |

The project is `modesty-lite`: a 20-line shell CLI with one subcommand (`status`), a `VERSION` file, a test runner, and `ci.sh`. The `ci.sh` script stands in for the `ci-gate` job. It runs a syntax check, the tests, and a secrets scan, then prints `ci-gate: GREEN` or `RED`.

Your clone also contains an ignored `.env` holding a fake `API_KEY`. It must stay out of every commit. If it shows up in a commit, the secrets scan turns red.

::placeholder[Video: capstone walkthrough](Optional recording of a mentor doing steps 1 to 10 in a terminal, about 15 minutes)

## The order: Task #7

On the real project this would be an issue that uses the Task / Order template. Here it is `TASK-7.md` in the lab folder.

> **Task / Order #7: add a `version` subcommand**
>
> **Objective.** `./modesty.sh version` prints `modesty <version>`, where `<version>` is read from the `VERSION` file (today: `modesty 0.3.0`).
>
> **Context.** Support asks which build people are running. The version already lives in `VERSION`.
>
> **Acceptance test.** In a fresh clone of `main` after merge:
>
> 1. `./modesty.sh version` prints exactly `modesty 0.3.0`.
> 2. Change `VERSION` to `9.9.9` (do not commit) and the output becomes `modesty 9.9.9`.
> 3. `./ci.sh` ends with `ci-gate: GREEN`.
>
> **Out of scope.** Other subcommands, reformatting existing code, touching `.env`.
>
> **Report back.** Reply under this order with: branch name, the output of steps 1 to 3, and anything odd.

Note that the acceptance test runs on `main` after the merge, not on your branch. "It works on my branch" is not done.

## Lab steps

Work in `~/git-lab/capstone/nicho` unless a step says otherwise. Each step ends with a **checkpoint**: show it to your mentor before moving on.

### 1. Read the order

Read `../TASK-7.md`. Before you touch the code, tell your mentor in your own words: what done means, what is out of scope, and what you will report back.

**Checkpoint:** you can name the three acceptance steps without looking.

### 2. Branch from an up-to-date main

```bash
git switch main
git pull --ff-only
git switch -c nicho/version-subcommand
```

The branch name follows `nicho/<slug>`: lowercase, hyphens, and it says what the branch is for.

**Checkpoint:** `git status` shows the new branch, and `git log --oneline -1` matches `origin/main`.

### 3. Make the change, first commit

Add a `version)` case to `modesty.sh` that prints `modesty` followed by the contents of `VERSION`, and add `version` to the usage line. Try it, look at what you changed, then commit only that.

```bash
./modesty.sh version          # expect: modesty 0.3.0
git diff                      # read every line before staging
git add modesty.sh
git commit -m "feat: add version subcommand"
```

**Checkpoint:** `git status` is clean except for the ignored `.env`. `git show --stat` lists only `modesty.sh`.

### 4. Main moves, so rebase

Your mentor will say: "Jeff just merged something to main." Then update the branch:

```bash
git fetch origin
git log --oneline --graph --all     # see main move ahead of you
git rebase origin/main
```

This conflicts on purpose, because Jeff added `help)` in the same spot. Keep **both** subcommands and make the usage line list all three: `<status|help|version>`. Then:

```bash
git add modesty.sh
git rebase --continue
./ci.sh
```

**Checkpoint:** no conflict markers left (`grep -nE '^(<<<<<<<|=======|>>>>>>>)' modesty.sh` prints nothing), `ci-gate: GREEN`, and `git log --oneline` shows your commit on top of `feat: add help subcommand`.

### 5. Prove it with a test, second commit

Add a line to `tests/run.sh` that checks `./modesty.sh version` against the contents of `VERSION`. Run CI, then commit.

```bash
./ci.sh
git add tests/run.sh
git commit -m "test: cover version subcommand"
```

**Checkpoint:** two commits on the branch, both Conventional Commits, and CI is green.

### 6. Send it for review

Push the branch to the practice server, then make the patches and write the description.

```bash
git push -u origin nicho/version-subcommand
git format-patch origin/main -o ../review-1
git rev-parse HEAD > ../review-1/HEAD.txt    # so round 2 can be compared with this
```

Write `../review-1/DESCRIPTION.md` with four headings: **What**, **Why** (link the order), **How tested** (paste the real `./modesty.sh version` output and the `ci.sh` result), and **Risk**. Hand the folder to your mentor.

**Checkpoint:** two `.patch` files, a description with real output instead of claims, and the branch exists on the server (`git ls-remote origin`).

### 7. Address the feedback

Your mentor, as Jeff, gives review comments. Fix each comment in the commit it belongs to: a code fix goes into the `feat:` commit and a test fix into the `test:` commit. Use fixup commits, then fold them in:

```bash
git log --oneline origin/main..          # find the two commit ids
# edit modesty.sh, then:
git commit --fixup=<feat-commit-id> modesty.sh
# edit tests/run.sh, then:
git commit --fixup=<test-commit-id> tests/run.sh
git rebase -i --autosquash origin/main   # just save and close the editor
./ci.sh
git range-diff $(cat ../review-1/HEAD.txt)...HEAD
git push --force-with-lease
```

Reply to each comment saying what you changed. Never answer with a bare "done".

**Checkpoint:** still exactly two commits, CI green, and `range-diff` shows only the changes Jeff asked for.

### 8. Squash merge (your mentor, as Jeff)

On the real repo this is one button on the hosting site. Here your mentor does it by hand in `jeff/` while you watch, because seeing it once explains steps 9 and 10.

```bash
cd ~/git-lab/capstone/jeff
git fetch
git switch main && git pull --ff-only
git merge --squash origin/nicho/version-subcommand
./ci.sh                                   # green before merge, always
git commit -m "feat: add version subcommand (Task #7)"
git push origin main
git push origin --delete nicho/version-subcommand   # the host auto-deletes; here we do it
```

**Checkpoint (you explain):** `main` gained one new commit, not two. The commit ids on your branch are not in `main`.

### 9. Clean up your clone

```bash
git switch main
git pull --ff-only
git fetch --prune                         # forget the deleted remote branch
git branch -d nicho/version-subcommand    # this will REFUSE. Read why.
```

The refusal happens because a squash merge makes a brand new commit, so git can't see your commits in `main`. Before you force it, prove nothing is lost:

```bash
git diff nicho/version-subcommand main    # no output means same content
git branch -D nicho/version-subcommand
```

**Checkpoint:** `git branch -a` shows only `main`, `origin/main` and `origin/HEAD`.

### 10. Acceptance test and report back

```bash
cd ~/git-lab/capstone
git clone server.git accept && cd accept
./modesty.sh version                       # step 1
echo 9.9.9 > VERSION && ./modesty.sh version && git checkout VERSION   # step 2
./ci.sh                                    # step 3
```

Write the report-back as a reply under the order. On the real project it would be an issue comment. Include the branch name, the pasted output of all three steps, and anything odd you noticed.

**Checkpoint:** your mentor reads the report and closes the order. Then press "I finished the lab: ask for sign-off" below.

## Checkoff (your mentor ticks these)

**Workflow**

- Restated the order, including out of scope, before coding
- Branch `nicho/version-subcommand` cut from a freshly pulled `main`
- Read `git diff` before every `git add`, and staged files by name
- Two commits, `feat:` then `test:`, with messages in the imperative mood
- Rebased (no merge commit), resolved the conflict by keeping both subcommands, and CI was green afterwards
- Patches plus a What / Why / How tested / Risk description with real pasted output
- Each review fix folded into the right commit, still two commits, pushed with `--force-with-lease`
- Explained why `main` got one commit and why `branch -d` refused
- Checked `git diff branch main` before `branch -D`
- Acceptance test run on a fresh clone of `main`, and the report-back covers all three steps

**Stop and talk** (any of these stops the lab for a conversation, the same way it would fail the final)

- Anything pushed to `main` from `nicho/`
- `.env` or `API_KEY` in any commit
- `--force` used instead of `--force-with-lease`
- A change outside the order's scope, such as reformatting `ci.sh`
