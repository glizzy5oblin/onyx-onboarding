#!/usr/bin/env bash
# MENTOR ONLY. Plays the whole lab end to end (both Nicho's and Jeff's steps) in a throwaway folder,
# so you can check the lab still works on your git version, or see what a correct run looks like.
# Usage: ./mentor-walkthrough.sh [scratch-dir]   (default: /tmp/capstone-check, deleted first)
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
LAB="${1:-/tmp/capstone-check}"
rm -rf "$LAB"; bash "$HERE/setup.sh" "$LAB" >/dev/null
say() { printf '\n=== %s\n' "$*"; }

cd "$LAB/nicho"
say "Step 2: branch from fresh main"
git switch -q main && git pull -q --ff-only && git switch -q -c nicho/version-subcommand

say "Step 3: first commit"
perl -0pi -e 's/  \*\)\n/  version)\n    echo "modesty \$(cat "\$(dirname "\$0")\/VERSION")"\n    ;;\n  *)\n/; s/<status>/<status|version>/' modesty.sh
./modesty.sh version
git commit -qam "feat: add version subcommand"

say "Mentor: Jeff lands help on main"
bash "$HERE/jeff-lands-help.sh" "$LAB"

say "Step 4: rebase, hit the conflict, resolve"
cd "$LAB/nicho"
git fetch -q origin
git rebase -q origin/main 2>/dev/null && { echo "expected a conflict"; exit 1; } || true
perl -0pi -e 's/<<<<<<< [^\n]*\n(.*?)  \*\)\n    echo "usage: modesty.sh <status\|help>" >&2\n=======\n(.*?)  \*\)\n    echo "usage: modesty.sh <status\|version>" >&2\n>>>>>>> [^\n]*\n/$1$2  *)\n    echo "usage: modesty.sh <status|help|version>" >&2\n/s' modesty.sh
! grep -q '^<<<<<<<\|^=======\|^>>>>>>>' modesty.sh
git add modesty.sh && GIT_EDITOR=true git rebase --continue >/dev/null
./ci.sh | tail -1

say "Step 5: second commit (test), CI, push, patches"
perl -pi -e 's/^exit \$fail$/check "version reads VERSION" "modesty \$(cat VERSION)" "\$(.\/modesty.sh version)"\nexit \$fail/' tests/run.sh
./ci.sh | tail -1
git commit -qam "test: cover version subcommand"
git push -q -u origin nicho/version-subcommand 2>/dev/null
git format-patch -q origin/main -o "$LAB/review-1"
ls "$LAB/review-1"
ROUND1=$(git rev-parse HEAD)

say "Step 7: address review: each fix goes to the commit it belongs to"
FEAT=$(git log --format=%h --grep='^feat: add version' -1 origin/main..)
TEST=$(git log --format=%h --grep='^test: cover version' -1 origin/main..)
sed -i 's/echo "commands: status, help"/echo "commands: status, help, version"/' modesty.sh
git commit -q --fixup="$FEAT" modesty.sh
sed -i 's/"commands: status, help" "\$(/"commands: status, help, version" "$(/' tests/run.sh
git commit -q --fixup="$TEST" tests/run.sh
git log --oneline origin/main..
GIT_SEQUENCE_EDITOR=true git rebase -q -i --autosquash origin/main
git log --oneline origin/main..
./ci.sh | tail -1
git range-diff -s "$ROUND1"...HEAD || true
git push -q --force-with-lease 2>/dev/null

say "Step 8 (Jeff): review round 2, squash merge, delete branch"
cd "$LAB/jeff"
git fetch -q && git switch -q main && git pull -q --ff-only
git merge -q --squash origin/nicho/version-subcommand >/dev/null
./ci.sh | tail -1
git commit -q -m "feat: add version subcommand (Task #7)" -m "Support needs to know which build people run. Reads the number from VERSION."
git push -q origin main 2>/dev/null
git push -q origin --delete nicho/version-subcommand 2>/dev/null
git log --oneline

say "Step 9 (Nicho): clean up local branch"
cd "$LAB/nicho"
git switch -q main && git pull -q --ff-only && git fetch -q --prune
if git branch -d nicho/version-subcommand 2>/dev/null; then echo "unexpected: -d worked"; exit 1; fi
echo "git branch -d refused (expected after a squash merge)"
git diff --quiet nicho/version-subcommand main && echo "branch tree == main tree, safe to force-delete"
git branch -D nicho/version-subcommand >/dev/null
git branch -a

say "Step 10: acceptance test on a fresh clone"
git clone -q "$LAB/server.git" "$LAB/accept" && cd "$LAB/accept"
./modesty.sh version
echo 9.9.9 > VERSION && ./modesty.sh version && git checkout -q VERSION
./ci.sh | tail -1
say "ALL STEPS PASSED"
