'use strict';
// Practice terminals for "The software toolchain behind agents". index.js puts the lesson labs into lessons
// and the test labs into tests. `solution` is never shipped: test/onyx.test.js replays it through the simulator.
const T = String.raw;
const c = (s) => '`' + s + '`';

const SETUP_FILES = T`setup: mkdir -p onyx-lab && cd onyx-lab
setup: printf "acme active\nbeta idle\ncorvid active\ndelta active\necho idle\n" > clients.txt
setup: printf "INFO start\nWARN disk nearly full\nERROR timeout on job 7\nINFO retrying\nerror lowercase line\nERROR retry failed\nINFO done\n" > app.log
setup: mkdir -p src/rules && printf "fn classify() {}\n// box12 handled here\n" > src/rules/w2.rs && printf "// no boxes\n" > src/main.rs && printf "box12 = true\n" > src/config.toml`;

const shell = {
  block: T`:::terminal Lab 1 practice: streams, pipes and gates
user: Nicho
${SETUP_FILES}
intro: A simulated shell in ~/onyx-lab, with clients.txt (one client per line, active or idle) and app.log. Nothing you type touches a real computer.
task: List every file in this folder, hidden ones included. | ran ls -a | ${c('ls -a')}
task: Print only the lines of clients.txt that mention "active". | ran grep .*active.*clients\.txt|cat clients\.txt.*grep .*active | ${c('grep active clients.txt')}
task: Count the active clients with a pipeline that ends in wc -l. | ran \|\s*wc -l | ${c('cat clients.txt | grep active | wc -l')}
task: Save the active clients into a new file, active.txt. | file onyx-lab/active.txt contains corvid && file onyx-lab/active.txt lacks idle | ${c('grep active clients.txt > active.txt')} (one ${c('>')} overwrites)
task: Add the line "epsilon active" to the end of clients.txt without losing what is already there. | file onyx-lab/clients.txt contains epsilon active && file onyx-lab/clients.txt contains acme active | ${c('echo "epsilon active" >> clients.txt')} (two ${c('>>')} append)
task: Print FOUND only if active.txt mentions corvid, using && as the gate. | ran grep.*corvid.*&&\s*echo | ${c('grep corvid active.txt && echo FOUND')}
task: Search clients.txt for "zebra" and print "no zebra" when nothing matches, using ||. | ran grep.*zebra.*\|\|\s*echo | ${c('grep zebra clients.txt || echo "no zebra"')}
:::`,
  solution: ['ls -a', 'grep active clients.txt', 'cat clients.txt | grep active | wc -l', 'grep active clients.txt > active.txt',
    'echo "epsilon active" >> clients.txt', 'grep corvid active.txt && echo FOUND', 'grep zebra clients.txt || echo "no zebra"'],
};

const grep = {
  block: T`:::terminal Lab 2 practice: finding the needle
user: Nicho
${SETUP_FILES}
intro: You are in ~/onyx-lab. app.log is a small log file; src/ is a tiny codebase.
task: Show the ERROR lines of app.log with their line numbers. | ran grep (-\w*n\w* .*ERROR|.*ERROR.* -\w*n) | ${c('grep -n ERROR app.log')}
task: Find every line mentioning "error" in any letter case. | ran grep (-\w*i\w* .*error|.*error.* -\w*i) | ${c('grep -i error app.log')}
task: Count how many WARN lines there are, using a grep flag rather than wc. | ran grep -\w*c\w* .*WARN | ${c('grep -c WARN app.log')}
task: Show every line of app.log that is NOT an INFO line. | ran grep -\w*v\w* .*INFO | ${c('grep -v INFO app.log')}
task: With one extended regex, show the lines that start with ERROR or WARN. | ran grep -E .*\^.*(ERROR\|WARN|WARN\|ERROR) | ${c('grep -E "^(ERROR|WARN)" app.log')}
task: Find every file under src/ that mentions box12, with line numbers, searching recursively. | ran grep -(rn|nr|r -n|n -r) .*box12.*src | ${c('grep -rn box12 src')}
:::`,
  solution: ['grep -n ERROR app.log', 'grep -i error app.log', 'grep -c WARN app.log', 'grep -v INFO app.log', 'grep -E "^(ERROR|WARN)" app.log', 'grep -rn box12 src'],
};

const git = {
  block: T`:::terminal Lab 3 practice: the team's git workflow
user: Nicho
setup: mkdir -p onyx-lab/tools && cd onyx-lab/tools && git init -q
setup: echo "# tools" > README.md && git add README.md && git commit -q -m "chore: initial commit"
intro: ~/onyx-lab/tools is a repository with one commit on main. You have a task: add a Box 12 guard.
task: Start a branch for the task, named the team's way for Nicho with the slug box12-guard. | on nicho/box12-guard | ${c('git switch -c nicho/box12-guard')}
task: Create guard.txt containing "guard box 12", then check git status. Which of the three places is it in? | file onyx-lab/tools/guard.txt contains guard box 12 && untracked guard.txt && ran git status | ${c('echo "guard box 12" > guard.txt')}. It is untracked: only in the working directory.
task: Stage guard.txt by name (not with git add . or -A). | staged guard.txt && ran git add guard\.txt | ${c('git add guard.txt')}
task: Commit it with a Conventional Commits message of type feat. | message ^feat(\(.+\))?: \S && committed guard.txt | ${c('git commit -m "feat(rules): guard box 12 classification"')}
task: List only the commits your branch adds on top of main. | ran git log.*main\.\. | ${c('git log --oneline main..HEAD')}
task: Look at main's history to confirm main still has only its first commit: nobody commits to main. | branch-commits main == 1 && ran git log.* main$|git log main | ${c('git log --oneline main')}
:::`,
  solution: ['git switch -c nicho/box12-guard', 'echo "guard box 12" > guard.txt', 'git status', 'git add guard.txt',
    'git commit -m "feat(rules): guard box 12 classification"', 'git log --oneline main..HEAD', 'git log --oneline main'],
};

// ---- Test labs: tasks say what to achieve, never which command; checks test the outcome. ----
const quizLab = {
  points: 2,
  prompt: 'Hands-on. Work in the terminal below until both tasks are green. Your work is saved as you go.',
  block: T`:::terminal Quiz lab: logs and redirection
user: Nicho
${SETUP_FILES}
intro: You are in ~/onyx-lab, which holds app.log.
task: Put every line of app.log that contains ERROR (capital letters) into a new file, errors.txt, and nothing else. | file onyx-lab/errors.txt contains ERROR timeout on job 7 && file onyx-lab/errors.txt contains ERROR retry failed && file onyx-lab/errors.txt lacks INFO && file onyx-lab/errors.txt lacks lowercase
task: Add the line "reviewed" to the end of errors.txt without losing the lines already in it. | file onyx-lab/errors.txt contains reviewed && file onyx-lab/errors.txt contains ERROR retry failed
:::`,
  solution: ['grep ERROR app.log > errors.txt', 'echo reviewed >> errors.txt'],
};

const finalLab = {
  points: 6,
  prompt: 'Hands-on. Work in the terminal below until all three tasks are green (2 points each). Your work is saved as you go.',
  block: T`:::terminal Final lab: a small fix, the team's way
user: Nicho
setup: mkdir -p onyx-lab/docs && cd onyx-lab/docs && git init -q
setup: echo "Welcome to Modsety" > README.md && git add README.md && git commit -q -m "docs: add readme"
intro: ~/onyx-lab/docs has one commit on main. README.md misspells "Modesty".
task: On a new branch named for Nicho with the slug fix-typo, correct the spelling in README.md and commit it as a single commit of Conventional Commits type fix. | branch-commits nicho/fix-typo == 1 main && on nicho/fix-typo && committed README.md contains Modesty && committed README.md lacks Modsety && message ^fix(\(.+\))?: \S
task: Leave the working directory clean. | clean all
task: main must still have only its original commit. | branch-commits main == 1
:::`,
  solution: ['git switch -c nicho/fix-typo', 'echo "Welcome to Modesty" > README.md', 'git add README.md', 'git commit -m "fix(docs): correct the spelling of Modesty"'],
};

module.exports = { shell, grep, git, quizLab, finalLab };
