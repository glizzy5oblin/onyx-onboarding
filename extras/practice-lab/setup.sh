#!/usr/bin/env bash
# Practice lab setup: Task #7 to squash merge.
# Creates a fake "server" (bare repo), Jeff's clone, and Nicho's clone.
# Usage: ./setup.sh [lab-dir]   (default: ~/git-lab/capstone). Safe to re-run: it refuses to overwrite.
set -euo pipefail
LAB="${1:-$HOME/git-lab/capstone}"
if [ -e "$LAB" ]; then echo "$LAB already exists. Delete it or pick another folder." >&2; exit 1; fi
mkdir -p "$LAB"; cd "$LAB"

git init -q --bare -b main server.git          # stands in for the private dev repo
git clone -q server.git jeff 2>/dev/null
cd jeff
git config user.name "Jeff (lab)"; git config user.email "jeff@lab.invalid"
git symbolic-ref HEAD refs/heads/main   # works whatever your init.defaultBranch is

cat > modesty.sh <<'SH'
#!/usr/bin/env bash
# modesty-lite: a tiny stand-in for the real harness CLI.
set -euo pipefail
cmd="${1:-}"
case "$cmd" in
  status)
    echo "ok"
    ;;
  *)
    echo "usage: modesty.sh <status>" >&2
    exit 2
    ;;
esac
SH
chmod +x modesty.sh
echo "0.3.0" > VERSION
mkdir -p tests
cat > tests/run.sh <<'SH'
#!/usr/bin/env bash
# Tiny test runner. Each test is one line: expected output vs actual.
set -uo pipefail
cd "$(dirname "$0")/.."
fail=0
check() { if [ "$2" = "$3" ]; then echo "PASS $1"; else echo "FAIL $1: expected '$2' got '$3'"; fail=1; fi; }
check "status prints ok" "ok" "$(./modesty.sh status)"
exit $fail
SH
chmod +x tests/run.sh
cat > ci.sh <<'SH'
#!/usr/bin/env bash
# Local stand-in for the ci-gate job. Run it before asking for review. All three must pass.
set -uo pipefail
cd "$(dirname "$0")"
ok=1
echo "== 1/3 syntax check"; for f in *.sh tests/*.sh; do bash -n "$f" || ok=0; done
echo "== 2/3 tests";        ./tests/run.sh || ok=0
echo "== 3/3 secrets scan"
if git ls-files | grep -Eq '(^|/)\.env$'; then echo "FAIL: a .env file is tracked"; ok=0; fi
if git grep -nE '(API_KEY|TOKEN|PASSWORD)=' -- . ':!ci.sh' >/dev/null; then echo "FAIL: something that looks like a secret is committed"; ok=0; fi
if [ $ok = 1 ]; then echo "ci-gate: GREEN"; else echo "ci-gate: RED"; exit 1; fi
SH
chmod +x ci.sh
printf '.env\n*.key\ntarget/\n' > .gitignore
cat > README.md <<'MD'
# modesty-lite
Practice repo for the git lab. `./modesty.sh status` prints `ok`.
Run `./ci.sh` before asking for review.
MD
git add -A
git commit -q -m "chore: initial modesty-lite skeleton"
git push -q -u origin main 2>/dev/null
cd ..

git clone -q server.git nicho 2>/dev/null
cd nicho
git config user.name "Nicho (lab)"; git config user.email "nicho@lab.invalid"
echo "API_KEY=pretend-this-is-real" > .env      # an ignored local secret; must never be committed
cd ..

cat > TASK-7.md <<'MD'
# Task / Order #7: add a `version` subcommand

**Objective.** `./modesty.sh version` prints `modesty <version>`, where `<version>` is read
from the `VERSION` file (today: `modesty 0.3.0`).

**Context.** Support asks which build people are running. The version already lives in `VERSION`.

**Acceptance test.** In a fresh clone of `main` after merge:
1. `./modesty.sh version` prints exactly `modesty 0.3.0`.
2. Change `VERSION` to `9.9.9` (do not commit) and the output becomes `modesty 9.9.9`.
3. `./ci.sh` ends with `ci-gate: GREEN`.

**Out of scope.** Other subcommands, reformatting existing code, touching `.env`.

**Report back.** Reply under this order with: branch name, the output of steps 1 to 3, and anything odd.
MD
echo "Lab ready in $LAB"
echo "  server.git/  the shared repo (no one works in here)"
echo "  jeff/        mentor plays Jeff here"
echo "  nicho/       Nicho works here"
echo "  TASK-7.md    the order"
