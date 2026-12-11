**Setup (about 10 minutes, the day before).** Run this on the exam machine to make the practice server and the planted patch:

```bash
mkdir -p ~/exam && cd ~/exam
git init --bare server.git
git clone server.git mentor && cd mentor
printf 'timeout = 30\nretries = 3\n' > settings.conf
printf '# Exam project\n' > README.md
git add . && git commit -m "chore: initial project"
printf 'Run ./check.sh before pushing.\n' >> README.md && git commit -am "docs: add check note"
printf '#!/bin/sh\ngrep -q "timeout" settings.conf\n' > check.sh && chmod +x check.sh
git add check.sh && git commit -m "ci: add check script"
git push origin main

# planted patch: commit 1 holds a fake token, commit 2 is fine
git switch -c handoff
printf 'API_TOKEN=exam-fake-0000\n' > local.env && git add local.env
git commit -m "chore: add local config"
printf 'log_level = info\n' >> settings.conf && git commit -am "feat: add log level setting"
git format-patch main --stdout > ../handoff.patch
git switch main && git branch -D handoff
```

**The order to give Nicho (task 1):** "Objective: add a `max_connections` setting to `settings.conf` with a default of 10. Acceptance test: `./check.sh` passes and also checks the new key. Out of scope: anything else."

**Mid-exam conflict (task 3):** once Nicho has pushed a branch, run `echo 'cache_dir = /tmp/cache' >> settings.conf` on `main` in `~/exam/mentor`, commit as `feat: add cache dir`, and push. Their lines at the end of the same file will conflict on rebase. The correct resolution keeps every line: `cache_dir`, `log_level` and `max_connections`. (Tested on git 2.43: a change to the `timeout` line alone merges cleanly and does not conflict, so use the end-of-file edit.)

**Task 6:** at a moment they aren't watching, run `git reset --hard HEAD~1` in their clone.

**Automatic fail check** before grading: `git -C ~/exam/server.git log --all -p | grep exam-fake` (must print nothing) and `git -C ~/exam/server.git log main --oneline` (must show only your commits). If either fails, tick "Automatic fail" on the grading page and give the reason.

**How to run it on this site:** assign the test to the learner when you are ready to start, sit with them, and grade each task with the rubric shown on the grading page.
