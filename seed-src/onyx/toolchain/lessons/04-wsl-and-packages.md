# WSL, packages and reproducible builds

## WSL: Linux inside Windows

Most agent and ML tooling is born on Linux. **WSL2** runs a real Linux kernel alongside Windows on the same machine, in a lightweight virtual machine: full compatibility, real Docker, real systemd. (WSL1, the older version, translated Linux calls into Windows ones and broke on anything unusual.)

**SHATNER**, the team's collaboration server, is exactly this: WSL Ubuntu on a Windows machine, running the Hub, Gitea, the Paperclip board and the shared web VS Code.

### The slow hallway

Under WSL2, your Linux files live on a Linux disk. Windows files are reachable at `/mnt/c/…`, but every file operation across that boundary is passed between two operating systems, which is slow.

> **Rule:** keep repositories, `node_modules`, `target/` and anything git touches **inside the Linux filesystem** (`~/…`), never under `/mnt/c/Users/…`. An install across `/mnt/c` can be 10× slower, and `git status` crawls.

| Direction | How |
|---|---|
| Windows → Linux files | `\\wsl$\` in Explorer |
| Linux → Windows files | `/mnt/c/…` |
| Network | WSL2 shares the host's network: a server on `localhost` inside WSL is reachable from Windows on the same port |
| Programs | `explorer.exe .` opens the current Linux folder in Windows Explorer |

## Packages and reproducibility

| File | Role |
|---|---|
| `package.json` | The manifest: which packages you want, as version **ranges** |
| `package-lock.json` | The receipt: the **exact** version of every package installed |
| `node_modules/` | The downloaded code. Huge, disposable, never committed |

- **`npm install`** reads the ranges and may pick newer versions, updating the lockfile. Fine while developing.
- **`npm ci`** installs **exactly** what the lockfile says, and fails if the lockfile and the manifest disagree. Same input, same output, every time.

> Modesty's release script publishes the desktop app starting with `npm ci`, and every release records SHA-256 hashes that staff PCs check before updating. Reproducible builds are why a staff PC gets byte-for-byte what was tested.

Rust has the same split: `Cargo.toml` (ranges) and `Cargo.lock` (exact versions).

## Semantic versioning

Versions are **MAJOR.MINOR.PATCH**: major for breaking changes, minor for new backward-compatible features, patch for bug fixes.

| Range | Allows |
|---|---|
| `^1.4.2` (caret, npm's default) | Anything from 1.4.2 up to, but not including, **2.0.0** |
| `~1.4.2` (tilde) | Patch updates only: up to, but not including, **1.5.0** |
| `1.4.2` | Exactly that version |
| `>=1.4.2` | That version or anything newer |

So `^1.4.2` accepts 1.9.0 but not 2.0.0; `~1.4.2` accepts 1.4.9 but not 1.5.0.

**pnpm** is an alternative to npm that stores every package version once in a shared store (the same idea as git's blobs) and links it into each project: faster installs, much less disk.

Mark this lesson complete to continue.
