# TrainHub: self-hosted training and testing site

A small web app for teaching and testing people: accounts with roles, courses made of lessons, tests that are assigned separately, auto-grading, mentor grading with rubrics, lab sign-offs, and a progress overview. Lessons can include images and video.

It ships with one course already loaded: **Git from zero: professional workflow** (11 units, Lesson 1, a capstone lab, Test 1, 11 quizzes, a midterm and a final practical), built from the course materials for Nicho.

- One Docker container, one data folder. No external database, no email server.
- Roles: **admin** (everything), **mentor** (author content, assign, grade, see progress), **learner** (sees only what is assigned).
- Answer keys, rubrics and mentor notes are never sent to a learner's browser.

---

## 1. Install on a Linux server with Docker

You need a Linux server or VPS with Docker Engine and the Compose plugin (`docker compose version` should work). 1 CPU and 1 GB RAM is plenty; plan disk space for any videos you upload.

```bash
# 1. Put this folder on the server, e.g. /opt/trainhub, then:
cd /opt/trainhub
cp .env.example .env
nano .env            # set ADMIN_EMAIL and ADMIN_PASSWORD (10+ characters), and SITE_NAME

# 2. Build and start
docker compose up -d --build

# 3. Check it
docker compose ps                 # STATUS should say "healthy"
curl http://127.0.0.1:3000/healthz
```

By default the app listens only on `127.0.0.1:3000` of the server, which is what you want behind HTTPS (next section). To try it quickly over plain HTTP on your network, set `BIND_ADDRESS=0.0.0.0` in `.env`, run `docker compose up -d`, and open `http://<server-ip>:3000`. Do not leave a public server on plain HTTP: passwords would travel unencrypted.

Sign in with `ADMIN_EMAIL` / `ADMIN_PASSWORD`. You will be asked to choose a new password straight away.

If you leave `ADMIN_EMAIL` blank, the first visit to the site shows a **/setup** page that creates the admin. Do that immediately after starting, because whoever reaches the site first becomes admin.

## 2. Turn on HTTPS

Pick one.

**A. Built-in Caddy (simplest, free Let's Encrypt certificate).** Needs a domain name whose DNS points at the server, and ports 80 and 443 open.

```bash
# in .env
DOMAIN=training.example.com
COOKIE_SECURE=true
TRUST_PROXY=true

docker compose --profile https up -d --build
```

Open `https://training.example.com`. Caddy renews the certificate by itself.

**B. Your existing reverse proxy** (nginx, Traefik, Caddy). Keep `BIND_ADDRESS=127.0.0.1`, set `COOKIE_SECURE=true` and `TRUST_PROXY=true`, and proxy to `http://127.0.0.1:3000`. For nginx, raise the upload limit so videos fit:

```nginx
server {
    server_name training.example.com;
    client_max_body_size 500m;          # match MAX_UPLOAD_MB
    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
    # listen 443 ssl; plus your certificate lines (e.g. from certbot)
}
```

## 3. First steps in the app

1. **Users** (admin only): add each person with a name, email and role. The site shows a one-time password once; give it to them in person. They must change it at first sign-in. There is no email sending, so password resets also happen here.
2. **Assign**: tick people and pick what to give them. Lessons and tests are assigned separately:
   - **Lessons**: a course's lessons.
   - **Tests: one test**, or **Tests: every test in a course**.
   - Optional due date. Overdue items show on the Overview.
3. **Overview**: every learner's lesson progress per course, weighted grade, overdue items, and recent activity. **Learners** has a page per person with each lesson, lab sign-off and attempt.
4. **Grading**: attempts waiting for a mentor (written answers), labs waiting for sign-off, and recent results. Open an attempt to score each answer with its rubric beside it, leave comments, give overall feedback, or mark an **automatic fail** (voids the score, used by the final practical).
5. **Results CSV**: Overview has a link to download every attempt.

Mentors and admins can open any course to see it as a learner. Mentor notes appear in an orange box that learners never see.

**Lessons open in order.** A learner can only open a lesson once every lesson before it is finished; later lessons show a lock on the course page and the next-lesson link stays locked. A lesson with a practice terminal is finished when every task in it is green (the server replays the learner's session to check). A lesson without one is finished when the learner presses **Mark lesson complete**. A mentor's sign-off also finishes a lesson, so a mentor can unblock someone who is stuck. Staff are never locked out.

## 4. Writing lessons, with images and video

**Courses** lists courses; open one to edit its text, reorder lessons and tests with the arrows, and add new ones. Lessons are written in Markdown with a live preview. Tick "Has a lab that a mentor must sign off" for lessons with a hands-on lab: the learner presses a button when done, and the lab only counts once a mentor signs it off.

Media goes in **Media**: upload images (PNG, JPG, GIF, WebP, SVG), video (MP4, WebM, MOV), audio or PDF. Each file shows a snippet to paste into a lesson or question:

| You want | Paste |
|---|---|
| Image | `![Alt text](/media/7/diagram.png "Optional caption")` |
| Uploaded video with player and seeking | `::video[/media/12/lab1.mp4](Caption)` |
| Audio | `::audio[/media/13/clip.mp3](Caption)` |
| YouTube (privacy-enhanced) | `::youtube[VIDEO_ID](Caption)` |
| Vimeo | `::vimeo[123456](Caption)` |
| A marked spot for media you have not made yet | `::placeholder[Video: Lab 1 walkthrough](What it should show)` |

Each `::` code goes on its own line. Media is only served to signed-in users. Use MP4 (H.264) for video that plays in every browser.

### Diagrams

Lessons can draw diagrams that the server turns into images (SVG, no external files). There are three kinds.

**Commit graphs** are drawn from the git simulator running the commands you write, so they always match what git really does. `commit: message` makes a commit; any other line is a shell or git command the practice terminal understands. Each `panel:` line takes a picture of the graph so far, and several panels sit side by side. `from: N` goes back to panel N's state to show an alternative. `show: lost` makes the next picture also draw commits that only the reflog remembers (dashed). `highlight: main..feature` rings commits.

```
:::diagram gitgraph Merge or rebase: same work, two histories
commit: initial commit
git switch -c feature
commit: add test
git switch main
commit: teammate fix
git switch feature
panel: Before
git merge --no-ff main -m "Merge main"
panel: After git merge main
from: 1
git rebase main
show: lost
panel: After git rebase main
:::
```

**Flow diagrams**: boxes in a row with labelled arrows (forwards green, backwards red, or add a colour: `| blue`).

```
:::diagram flow The three places a change lives
box: Working tree | files you edit
box: Staging area | the next commit
box: Repository | .git: permanent history
arrow: 1 -> 2 | git add
arrow: 2 -> 3 | git commit
arrow: 3 -> 2 | git restore --staged
:::
```

**Step diagrams**: numbered cards that wrap into rows (`per_row: 4`).

```
:::diagram steps The review loop
step: Branch | `git switch -c nicho/x`
step: Push | `git push -u origin nicho/x`
step: Review | Jeff reads the diff
:::
```

A mistake in a diagram shows a red box with the reason in Preview. The bundled course has diagrams in every unit, Lesson 1 and the capstone (`seed-src/diagrams.js`).

### Practice terminals (simulated git in the page)

A lesson can include an interactive terminal: a simulated shell with git that runs entirely in the learner's browser, beside a list of tasks that tick off as they are done. Nothing is installed on the server and nothing the learner types runs on a real machine. The bundled course has one in every unit (two in Unit 10), in Lesson 1, and a rehearsal in the capstone.

The screen is a real terminal emulator ([xterm.js](https://xtermjs.org/), served from `node_modules` at `/static/vendor/`; no CDN). It behaves like bash: Up/Down history, Tab completion (Tab twice lists the choices), Ctrl+R history search, Ctrl+A/E/U/K/W/Y line editing, Ctrl+L to clear, Ctrl+C to cancel, select-to-copy and multi-line paste. `nano`, `vim`, `code` and the editors git opens (commit messages, `rebase -i`) open a nano-style editor inside the terminal: Ctrl+O saves, Ctrl+X exits. xterm.js adds `<style>` elements at runtime, which the site's CSP (`style-src 'self'`) blocks, so `public/terminal.js` routes them into constructed stylesheets; the policy stays strict.

```
:::terminal Lab 3 practice: branches
user: Nicho
setup: mkdir -p git-lab/lab3 && cd git-lab/lab3 && git init -q
setup: echo "fn main() {}" > main.rs && git add . && git commit -q -m "chore: initial commit"
intro: A repository with one commit is ready in ~/git-lab/lab3.
task: Create and switch to `nicho/add-readme`. | on nicho/add-readme | `git switch -c nicho/add-readme`
task: Add a `README.md` and commit it. | committed README.md
:::
```

| Line | Meaning |
|---|---|
| `:::terminal Title` … `:::` | Start and end of the block, each on its own line. |
| `setup: <commands>` | Runs before the learner starts, in order. Shell and git commands, plus `@origin [url]` (add a shared server and push every branch to it) and `@teammate branch \| file \| content \| message` (a teammate pushes a commit; `\n` makes a new line). |
| `task: text \| check \| hint` | One task. The text is Markdown; the hint is optional and shown on request. Tasks are done in order. |
| `teammate: branch \| file \| content \| message` | A push the learner triggers by typing `teammate`. `teammate: squash <branch> \| message` squash-merges the branch into `main` on the server and deletes it. |
| `teammate_name:`, `user:`, `intro:`, `protect: main` | Teammate's name (default Jeff), the learner's name, a line above the tasks, and branches the server refuses pushes to. |

A block with no `task:` lines is a free sandbox. Checks (join several with `&&`, put `!` in front to negate): `repo [dir]`, `cwd dir`, `file path [contains|lacks|matches text]`, `nofile path`, `staged`, `unstaged`, `untracked`, `ignored`, `tracked`, `committed path [contains|lacks text]`, `clean`, `commits >= N`, `branch-commits branch >= N base`, `branch`, `nobranch`, `on branch`, `detached`, `message regex` (latest commit), `log-has regex`, `log-lacks regex`, `stash == N`, `tag`, `notag`, `annotated`, `remote`, `remote-branch`, `remote-tag`, `pushed branch`, `synced [branch]`, `upstream branch [origin/x]`, `tracking origin/x`, `ancestor a b`, `same a b`, `same-tree a b`, `linear`, `merge-commit`, `conflict [path]`, `rebasing`, `merging`, `no-op` (no merge, rebase or bisect in progress), `bisect-ready`, `bisect-found [regex]`, `history-lacks text`, `reflog-has regex`, `config key [value]`, `teammate-done`, and `ran regex` (the learner typed a matching command since the previous task was done). File paths in `file` checks are relative to the learner's home folder; the rest are relative to the repository.

A live commit graph of the learner's repository sits under each terminal (the **Graph** button hides it). Work in progress is kept in the learner's browser (local storage), per lesson; the Reset button starts an exercise over. When every task is green on a lesson page, the browser sends the learner's inputs to the server, which replays them through the same simulator (`public/gitsim.js` runs in Node too) and records the completion only if every task really finishes; that is what unlocks the next lesson. Terminals do not count toward grades; mentor sign-offs still do. Not simulated: hooks, `format-patch`, `am`, `range-diff` and `clone`; scripts in the repository do not run. The simulator is `public/gitsim.js` (tests in `test/gitsim.test.js`), the page widget is `public/terminal.js`, and the bundled exercises are in `seed-src/terminals.js`, each with a scripted solution that the tests replay.

## 5. Tests

Each test has: type (quiz, exam, practical, survey), pass mark, time limit, number of attempts, weight in the course grade, whether to shuffle, and what learners see afterwards:

- **score, then correct answers once passed or out of attempts** (used for quizzes),
- **score and which questions were right** (used for exams),
- **only that it was submitted**.

Question types:

| Type | Graded | How you enter the answer |
|---|---|---|
| Multiple choice, one answer | auto | one option per line, `*` in front of the correct one |
| Multiple choice, all that apply | auto (all or nothing) | one option per line, `*` in front of every correct one |
| True or false | auto | pick from a list |
| Short answer | auto | one accepted answer per line; ignores case, spaces, backticks and a final full stop; optional regular expressions |
| Number | auto | value and allowed ± |
| Put in order | auto (partial credit) | items in the correct order; learners see them shuffled |
| Written answer | mentor | write a rubric for the grader |
| Practice terminal lab | auto (partial credit) | one `:::terminal` block, as in lessons (see section 4) |

**Practice terminal labs in tests.** The learner works in the same simulated terminal as in lessons, inside the test. They score the share of the question's points for the tasks that are green when they submit (4 tasks on a 20-point question: 5 each). Hints are never shown in a test, so write task text that says what to achieve rather than which command to type, and checks that test the outcome. The editor refuses a lab whose setup fails or that uses a check name the simulator does not know.

- *Continuing later.* Everything the learner types is saved on the server after each command, so they can close the page, change computer, and carry on where they left off. The page shows how long the work is kept.
- *Kept for a week.* Saved lab work is deleted 7 days after the learner started the lab (`LAB_STATE_DAYS`) if the test has not been submitted by then. The learner sees a note that it was cleared and starts the lab again; a page left open past the deadline restarts the lab too. A timed test still ends at its time limit, whatever is saved.
- *Scoring.* On submit, the server replays the saved inputs through the simulator to score the lab (a learner cannot just claim the tasks are done), stores the result and the full list of inputs in the answer, and deletes the temporary lab state. Mentors see everything that was typed on the grading page and can override the score like any other.
- *Reset* deletes the saved lab and starts its week again.

Mentors can override any automatic score on the grading page. Timed tests count down in the browser, save answers every 20 seconds, and submit when time runs out; the server also closes any attempt left open past its deadline. To give someone another try, delete one of their attempts on the grading page.

**Course packages.** Every course can be exported as a `.json` file (lessons, tests, questions and answers) and imported into another install, where it arrives as an unpublished draft. Media files are not included in the package.

## 6. Backups, updates, restore

Everything lives in the Docker volume `trainhub-data`: `trainhub.db` (accounts, courses, progress, grades) and `uploads/` (media).

- **Quick database backup:** Settings → Download database backup.
- **Full backup (database + media)**, e.g. nightly from cron:

  ```bash
  docker run --rm -v trainhub_trainhub-data:/data -v /backups:/backup alpine \
    tar czf /backup/trainhub-$(date +%F).tgz -C /data .
  ```

  The volume name is `<folder>_trainhub-data`; check it with `docker volume ls`.
- **Restore:** stop the app (`docker compose down`), extract the archive back into the volume the same way (`tar xzf ... -C /data`), start it again.
- **Update** after replacing the code: `docker compose up -d --build`. Database changes are applied automatically at start.

## 7. Running without Docker

Node.js 22.13 or newer is required (it uses Node's built-in SQLite).

```bash
npm ci --omit=dev
DATA_DIR=/var/lib/trainhub ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='a-long-password' npm start
```

All settings from `.env.example` work as environment variables. Run it under systemd or similar so it restarts on boot.

## 8. Settings reference

| Variable | Default | Meaning |
|---|---|---|
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` | blank | First admin, created once on first start |
| `SITE_NAME` | TrainHub | Header name (also editable in Settings) |
| `SEED_CONTENT` | true | Load the bundled git course on first start |
| `COOKIE_SECURE` | false | Set true when served over HTTPS |
| `TRUST_PROXY` | false | Set true behind a reverse proxy |
| `MAX_UPLOAD_MB` | 500 | Largest upload |
| `SESSION_DAYS` | 14 | Sign-in lifetime |
| `LAB_STATE_DAYS` | 7 | How long a learner's unsubmitted work in a test's terminal lab is kept, from when they start it |
| `PORT` | 3000 | Port inside the container |
| `DATA_DIR` | /data | Where the database and uploads live |
| `BIND_ADDRESS`, `HTTP_PORT` | 127.0.0.1, 3000 | Compose only: where the app listens on the host |
| `DOMAIN` | blank | Compose `https` profile only: your domain |

## 9. Security notes

- Passwords are hashed with scrypt. Sign-in is throttled after 8 failures in 15 minutes.
- Every form is protected against cross-site requests; pages send a strict Content Security Policy.
- Learners only receive the questions, never the answers, rubrics or mentor notes; grading happens on the server.
- Admins and mentors can write raw Markdown; it is sanitised, and only YouTube and Vimeo embeds are allowed.
- Keep the server patched, use HTTPS, and back up the data volume.

## 10. About the bundled git course

The course was built from the project's course guide, Lesson 1, the capstone lab, Test 1 and the mentor answer key (as of 10 December 2026). To fit auto-grading, the guide's open-ended quiz questions were rewritten as multiple choice, ordering, true/false or short answer, using the answer key; questions that need judgement stay as written answers with the key's rubric. Midterm question 7 now asks for every valid reason instead of any two.

Choices made without a source, to confirm or change in the admin pages:

- Quizzes: 10 minutes, 2 attempts, 70% to pass, each worth 20/11 % of the grade. Midterm 20%, final 40%, labs 20%, Test 1 0% (not in the original grading table).
- All tests are locked until assigned, including quizzes.
- Lesson 1 sits after Unit 2 as extra reading. Because lessons open in order, learners must finish its practice lab before Unit 3.
- The final practical runs on this site as a mentor-graded test where the learner pastes evidence for each task. It stays on a real machine because it needs patches, scripts and the mentor's own actions.
- Quizzes 2, 3, 6 and 10 each end with a short lab in the simulated terminal (2 points), and the midterm has a Part C lab (20 points, so it is now out of 120). The labs are in `seed-src/testlabs.js`, each with a scripted solution that the tests replay.

The capstone and final-exam setup scripts are in `extras/practice-lab/` and in the mentor notes. That folder is not served by the site; share `setup.sh` and `jeff-lands-help.sh` only with mentors.

To regenerate the course package after editing `seed-src/`: `node seed-src/build.js` (writes `seed/git-course.json`). The bundled course is only loaded on a fresh install; on a running site, use Courses → Import.

## 11. Development

```bash
npm install
npm test        # end-to-end tests against a temporary database
npm start       # http://localhost:3000, data in ./data
```

Code layout: `server.js` (startup, security headers, media), `src/db.js` (schema and migrations), `src/auth.js`, `src/logic.js` (access, progress, grading), `src/routes/learn.js` (learner pages), `src/routes/admin.js` (overview, grading, users, media, settings), `src/routes/content.js` (course, lesson, test and question editors).
