# The Onyx stack today: fact sheet

Source: the `onyx` workspace on arch-desktop (`~/vscode_projects/onyx`). Its docs are dated 6 and 7 December 2026: `AGENTS.md`, `ONYX.md`, `llms.txt`, the `modesty` README, `ARCHITECTURE.md`, `SECURITY.md`, `docs/GOVERNANCE.md`, `deploy/windows/*`, `deploy/qwen4-3090/README.md`, and the `barbatos` README and `deploy/*`. Everything here is copied from those files; nothing is guessed. No secrets, tokens or issue IDs are included.

This sheet is the source for the tailored reference pages and the testing modules built from them.

## Names

| Name | What it is |
|---|---|
| **Onyx** (Onyx Intelligence Systems, `onyxisystems.com`) | The company |
| **Modesty** | The product: the agent harness and platform. A single Rust binary (`modesty`) plus clients: Electron desktop app, terminal UI (TUI), iOS app, iPhone web app; an Android port is in progress |
| **Barbatos** (`ASW-G-08`) | Onyx's own inference engine (Rust + CUDA, one process on one GPU, Mixture-of-Experts). It replaced the earlier **Basalt** engine, which is now off |
| **SHATNER** | The collaboration server (WSL Ubuntu, reached through Cloudflare). It runs the Hub (`code.onyxisystems.com`), Gitea (`git.onyxisystems.com`), the Paperclip task board, a shared web VS Code, the team wiki and the release share `\\SHATNER\M\modesty-deploy` |
| **onyx-linux** | The production inference machine. Staff PCs reach it over Tailscale |
| **fenrir** | An RTX 3090 (24 GB) test machine used to prove a smaller setup (MOD-5). Not production. (`deploy/qwen4-3090/README.md` calls it "forge"; the correct name is fenrir) |
| **Hermes Agent** (Nous Research) | The earlier runtime behind "Muse". Modesty replaced it for staff, but traces remain: Build Watch reads Hermes sessions, a memory bank is named `hermes`, and the Sage 50 plugin is `hermes-sage50` |
| **Muse** | The firm's earlier name for its Hermes Agent instance. Out of date |
| Team | Jeff (owner: reviews and merges, owns all infrastructure), Nicho, Glizzy. AGy (Antigravity) is an agent with its own UI lane |

## Engine: Barbatos

- **Model in production:** `qwen4-35b-a3b` (Qwen4-35B-A3B), running alone since 2026-12-06. It is a Mixture-of-Experts model: 35 B parameters in total, about 3 B active per token. It has 40 layers (30 Gated DeltaNet and 10 Query-Sparse Attention). Weights are stored as NVFP4 plus Q8_0. There is also a `qwen4-35b-a3b-fast` alias.
- **Ports:**
  - Barbatos serves on `127.0.0.1:8012`.
  - The `:8010` "door" routes requests by the model name the engine advertises. Staff point at `:8010`.
  - Basalt used `:8011` and is off.
- **Context:** `serve --max-ctx` defaults to 262,144 tokens.
- **Speed features:**
  - Speculative decoding called DFlash2: a small draft head guesses several tokens ahead, and the main model checks them in one pass (`K=8` drafts at one request, down to `K=1` at four or more).
  - Prompt lookup.
  - CUDA Graphs.
  - Continuous batching.
  - Exact GPU `top_k`, `top_p` and `min_p` sampling.
- **TIR (tool-integrated reasoning):** tools run inside the GPU decode pass instead of as HTTP round trips. Barbatos's in-loop tools are `python_calc`, `ctx_grep`, `ctx_lines` and `ctx_info`.
- **Hardware:** production uses one RTX PRO 6000 Blackwell (96 GiB). Hardware profiles cover GPUs from Blackwell `sm_120a` down to Ampere `sm_86`.
- **One model:** production runs exactly one model, Qwen4. `barbatos/deploy/barbatos.service` still describes the old two-model setup and is out of date.
- **Retired mode:** until 2026-12-06 the engine ran two models at once ("Twin-Reactor": Inkling 2 Mini plus Qwen4) on the same 96 GiB card. The README's benchmark tables come from that mode.
- **Installer and tuning:** the MOD-19 installer and TurboFit probe the hardware, then download and verify a model pack that fits.

## Harness: Modesty

- A single Rust binary. `modesty serve` runs an HTTP/SSE gateway on `127.0.0.1:8790` (local only). It is OpenAI-compatible: `/v1/models` and `/v1/chat/completions`.
- **Backends:** Barbatos with TIR (`tir_mode = "kernel_merge"`), or any OpenAI-compatible server with TIR off (vLLM, llama.cpp, SGLang, cloud APIs).
- **The seven responsibilities:**
  1. **Secrets:** an encrypted vault (`~/.modesty/vault.enc`, XChaCha20-Poly1305). Tools refer to secrets by scoped handles (`secret://scope/name`), and a redactor removes credentials before they reach the model, logs or UI.
  2. **Effects:** every change is decided as **Auto, Confirm or Deny**. Destructive command patterns are always denied, even in auto-approve mode. There is SSRF blocking, backup and rollback of edits, and a SHA-256 hash-chained, append-only audit log (`audit.db`).
  3. **Core:** the agent loop keeps the KV cache's prefix intact: the system prompt is frozen for the whole turn, and old turns are folded.
     - Workspace scopes: `code`, `accounting`, `ops`, `personal`.
     - Subagents: `spawn`, `wait`, `list`, `inspect`, `steer`, `pause`, `resume`, `stop`, `kill`.
     - Durable jobs (built, not yet wired into the live loop), parallel tool calls, and sessions in SQLite with full-text search.
  4. **RSI telemetry:** turn records with no personal data. Scopes marked `no_rsi_export = true` (for example `accounting`) are never exported for training. It also tags anomalies and computes scorecards.
  5. **Plugins and gateways:** MCP plugins (stdio and Streamable HTTP; tools are named `mcp__<plugin>__<tool>`). Telegram, Discord and Twilio SMS gateways. Peer-to-peer messaging through `relay.onyxisystems.com`, and Build Watch previews.
  6. **Clients:** the desktop app, TUI, iOS app and iPhone web app.
  7. **Portable mode:** the binary and its encrypted data on a USB drive.

## Staff workstations (Bearden), from `deploy/windows`

- **Install:** `install-staff.ps1`, per user, no admin rights. It installs the Modesty desktop app with Start-menu and desktop shortcuts.
- **Connection:** `base_url = http://onyx-linux…:8010/v1`, over Tailscale, model `qwen4-35b-a3b`. TIR is off on staff PCs (`tir_mode = "off"`). `thinking_level = "low"`, `max_tokens = 16384`, reasoning budget 8,192 tokens, at most 40 tool rounds.
- **Policy:**
  - `auto_approve = false`. Writing files, running commands, plugin tools and sending messages all ask for confirmation.
  - 16 command patterns are always denied (for example `format c:`, `rm -rf /`, `shutdown`, `clear-disk`).
  - Restricted models are hidden.
- **Layered config:** `config.firm.toml` is managed by the fleet and overwritten on update. `config.toml` holds the desk's own preferences. Local edits can never remove firm deny rules, weaken Confirm or Deny, turn on auto-approve, unhide models, or send private memory to the shared bank.
- **Scopes (`scopes.staff.toml`):** `accounting` and `default` (labelled "General"). Both set `no_rsi_export = true`, so client data is never used for training. Both deny access to the vault, the master key and `.ssh`.
- **Plugins:**
  - `openaccountants`: tax and accounting guidance.
  - `anydoc-mcp`: converts PDF and Office files, with OCR.
  - `zvec-grep`: semantic search.
  - `cua-history`: read-only workstation history.
  - `hermes-sage50`: read-only Sage 50 access, only on authorized accounting machines (`-EnableSage50`).
  - `bearden_clients`: accounting scope only.
- **Memory (Hindsight, `:9177` on onyx-linux):** each desk has a private bank (`staff-<computername>`) plus the read-only shared bank `firm-shared`. New memories go to the private bank.
- **Team wiki:** an MCP server on SHATNER (`:8095/mcp`) with a hashed token per user. Each user can write only to `team-wiki/<user>/`.
- **Updates:** `publish-release.ps1` publishes to a canary channel, then promotes to stable. `update-modesty.ps1` runs at logon and daily: it checks SHA-256 hashes before replacing anything and rolls back if `/api/health` fails.
- **Health:** `send-heartbeat.ps1` posts telemetry with no personal data every 15 minutes to the Fleet Health board (`:8778`). It sends the version, channel, auto-approve state, number of MCP tools and audit-chain status.
- **Excel:** `wire-excel-modesty.ps1` connects the Excel task-pane add-in to Modesty.
- **Assistant brief (from the staff system prompt):** be concise, accurate and conservative with client data; verify numbers; never fabricate citations, balances or client records; ask before changing files or running commands that change things.

## The RTX 3090 test box: fenrir (MOD-5)

- **Setup:** `llama.cpp` v1.1.1 serving Qwen4-35B-A3B at quantization `UD-IQ2_XXS` (about 22 GiB), with 4 parallel slots × 96K context (98,304 tokens per slot), q8_0 KV cache and flash attention on. It uses about 18.1 GiB of the 24 GiB.
- **Speed:** about 241 tokens/s with 4 concurrent requests at full clock, and 221 tokens/s at a 1450 MHz cap.
- **The `Xid 62` crash:**
  - Cause: brief power spikes (di/dt transients) overloading a 750 W power supply when the GPU jumps from idle to full load. It was not a driver bug and not overheating memory.
  - Workaround: cap the GPU clock at 1450 MHz and power at 250 W.
  - Permanent fix: a 1000 W ATX 3.x power supply with two separate PCIe cables.

## How the team works (governance)

- Code lives on **Gitea** (`git.onyxisystems.com/modesty/<repo>`); GitHub is a mirror only Jeff syncs. Never push to GitHub, and never push Modesty code to public repositories.
- Branches are named `jeff/`, `nicho/`, `glizzy/` or `agy/ui-` followed by a slug. Never push to `main`.
- Every change goes through a pull request. The PR template asks for what, why, how tested and risk, with real evidence. **Squash merge only.** CI must be green: `cargo fmt`, test, clippy, release build, the Windows job and the desktop syntax check. Jeff reviews and merges.
- **No auto-deploy, ever.** A release starts only when Jeff pushes a `v*` tag or runs the workflow by hand; he publishes the draft himself. Production is a manual pull by Jeff.
- Orders come from Paperclip (`MOD-#`) and Gitea issues: one task at a time, claim the issue first, comment progress, link the PR.
- If a login, clone or PR fails: stop and report. Never restart services, change server settings or add users.

## Privacy and the network (confirmed 2026-12-11)

- The model and client data stay local, on the firm's own machines. This is the rule for data privacy and PII handling.
- Staff PCs reach the model over the private network (Tailscale).
- Modesty *can* be configured to talk through outside channels such as Discord, Telegram, SMS or the peer relay when needed. These are off in the staff configuration. Turning one on changes how people reach Modesty; it does not move the model or client data off the firm's machines.
- In training material, say "the model and client data stay local". Do not say "air-gapped" or "no internet".

## Conflicts inside the source docs

Settled by the user on 2026-12-11:

1. **The 3090 machine is fenrir.** The qwen4-3090 README's "forge" is wrong.
2. **Gitea is the source of truth.** `modesty/docs/GOVERNANCE.md` and the MOD-1 to MOD-5 descriptions that say GitHub are out of date.
3. **One model: Qwen4.** `barbatos.service` still shows the retired two-model setup and is out of date.
4. **Privacy:** see the privacy section above. Outside channels are optional; the model and client data stay local.

Left open for later (do not write test questions on these yet):
5. **Counts:** the README says 10 crates and 333 tests; `ARCHITECTURE.md` says 8 crates and 240+ tests; `crates/` has 13 folders. Avoid exact counts in questions.
6. **Port of `modesty serve`:** `config.example.toml` has `bind_addr = 127.0.0.1:8787`; everything else, including the staff config, uses `:8790`.
