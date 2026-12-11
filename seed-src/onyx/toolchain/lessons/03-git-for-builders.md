# Git for builders: the data model and the team's rules

Git is easiest to learn from its data model, not from a list of commands. It is a small database where every object is named by the **hash of its content**.

## Four kinds of object

:::diagram flow How git objects nest
box: Branch | a sticky note holding one commit hash
box: Commit | snapshot: tree + author + message + parent
box: Tree | a folder listing: names → blobs and trees
box: Blob | the bytes of one file, no name
arrow: 1 -> 2
arrow: 2 -> 3
arrow: 3 -> 4
:::

- A **commit is a snapshot, not a diff.** Git stores the whole tree each time (identical files are stored once, because the same content has the same hash) and works out diffs when you ask.
- A **branch is a pointer, not a copy.** Making one is free: it writes one hash.
- Because every object is named by its hash, changing an old commit changes its hash, and the hash of every commit after it.

## The three places a change lives

:::diagram flow The three places
box: Working directory | files you edit
box: Index (staging) | the next commit
box: Repository | committed history
arrow: 1 -> 2 | git add
arrow: 2 -> 3 | git commit
arrow: 3 -> 2 | git restore --staged
:::

## Merge and rebase

- **Merge** joins two branches with a new commit that has two parents. True history, messier graph.
- **Rebase** replays your commits on top of the other branch. Straight history, but new hashes: never rebase commits others are building on.

## How the Onyx team works

| Rule | Detail |
|---|---|
| Code lives on **Gitea** | `git.onyxisystems.com/modesty/<repo>`. GitHub is only a mirror that Jeff syncs. Never push to GitHub, and never push Modesty code to a public repository. |
| Your own branch | `nicho/<slug>`, `glizzy/<slug>`, `jeff/<slug>`; the AGy agent uses `agy/ui-<slug>`. **Never push to `main`.** |
| Keep current | Rebase your branch onto `main`; after a rebase, push with `--force-with-lease` |
| One PR per change | The template asks: **what, why, how tested, risk**, with real evidence |
| CI must be green | `cargo fmt`, tests, clippy, release build, the Windows job and the desktop check |
| **Squash merge only** | One commit per change lands on `main`. Jeff reviews and merges. |
| **No auto-deploy** | A release starts only when Jeff pushes a `v*` tag; production is a manual pull |
| Work comes from the board | Claim a Paperclip (`MOD-#`) or Gitea issue first, comment your progress, link the PR |

The *Git from zero* course on TrainHub covers all of this in depth.

## Practice lab

**Turn every task green to unlock the next lesson.**

{{lab:git}}
