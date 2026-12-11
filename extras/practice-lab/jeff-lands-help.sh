#!/usr/bin/env bash
# Mentor runs this while Nicho is mid-task. Jeff lands a `help` subcommand on main,
# touching the same lines Nicho is editing, so Nicho's rebase hits a conflict on purpose.
set -euo pipefail
LAB="${1:-$HOME/git-lab/capstone}"
cd "$LAB/jeff"
git switch -q main && git pull -q --ff-only
python3 - <<'PY' 2>/dev/null || perl -0pi -e 's/  \*\)\n/  help)\n    echo "commands: status, help"\n    ;;\n  *)\n/; s/<status>/<status|help>/' modesty.sh
import re
p="modesty.sh"; s=open(p).read()
s=s.replace('  *)\n','  help)\n    echo "commands: status, help"\n    ;;\n  *)\n',1).replace("<status>","<status|help>")
open(p,"w").write(s)
PY
sed -i.bak 's/^exit \$fail$/check "help lists commands" "commands: status, help" "$(.\/modesty.sh help)"\nexit $fail/' tests/run.sh && rm -f tests/run.sh.bak
./ci.sh >/dev/null
git commit -q -am "feat: add help subcommand"
git push -q origin main
echo "Jeff pushed 'feat: add help subcommand' to main. Nicho's branch is now behind."
