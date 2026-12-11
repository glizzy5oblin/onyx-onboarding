**Setup (2 minutes).** The scripts ship with this site in `extras/practice-lab/` (not served to learners). They need bash, git, and perl or python3, and were tested on git 2.43.

```bash
bash extras/practice-lab/setup.sh            # creates ~/git-lab/capstone
# to start over: rm -rf ~/git-lab/capstone && bash extras/practice-lab/setup.sh
```

Check the lab works on your machine first: `bash extras/practice-lab/mentor-walkthrough.sh` (ends with "ALL STEPS PASSED"). In step 4, run `bash extras/practice-lab/jeff-lands-help.sh`.


### Step 4: when to run jeff-lands-help.sh
Run it right after Nicho's first commit (step 3), before they push. Say only "Jeff just merged something to main."
Correct resolution: keep both `help)` and `version)` cases; usage line becomes `<status|help|version>`.
Watch for: deleting Jeff's `help)` case (CI goes red, because Jeff's test expects it), leaving markers, `git merge` instead of rebase.

### Step 7: Jeff's review (read these out, or write them on the patch)
1. On 0001 (modesty.sh): "`help` still prints `commands: status, help`. Users won't find `version`. Please list it."
2. On 0002 (tests/run.sh): "Fix #1 will break the help test. Update its expected text in this commit."
3. On the description: if "How tested" says "works" or "tested locally" without pasted output, send it back: "Evidence beats claims. Paste the actual output."

What a good response looks like: fix 1 is a `--fixup` on the feat commit; fix 2 is a `--fixup` on the test commit;
after `--autosquash` there are still 2 commits; `range-diff` shows both commits changed and nothing else (a small change shows as `1: ! 1:`; a bigger one as a `<` / `>` pair);
pushed with `--force-with-lease`. A third commit called "address review" is the common mistake: fine to merge, but talk about it.

### Step 8: squash merge
You do it in `jeff/` (commands in the doc). Ask Nicho before running it: "How many commits will main gain?" (one)
and "Will `git branch -d` work for you afterwards?" (no).

### Oral questions while waiting
- Why did the acceptance test run on a fresh clone, not on your branch?
- What would change on the real repo? (GitHub PR instead of patches; Jeff merges with the button; branch auto-deletes; CI runs in Actions.)
- What happens next before this reaches anyone? (nothing until Jeff pushes a v* tag; draft release; Jeff publishes; onyx is a manual pull.)

**Guesses to confirm with Jeff:** a shell stand-in project is fine (no Rust needed); Jeff writes the squash message; Nicho tidies with `--autosquash` before merge; report-back happens after merge; the remote is called `origin`.
