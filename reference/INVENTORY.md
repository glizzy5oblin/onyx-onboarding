# Reference inventory: what each page covers and how they relate

Ten self-contained HTML pages, about 544 KB in total, read on 2026-12-11. Prepared for turning them into TrainHub courses and tests.

> **Update 2026-12-11: the pages have been tailored to the current Onyx stack.** The table below describes the pages as they were first read. Untouched copies of the originals are in `original/`. The current facts are in [`ONYX-STACK.md`](ONYX-STACK.md); section 0 below lists what changed and what was decided.

## 0. Decisions and tailoring status

**Decisions (from the user, 2026-12-11)**

- **Names:** Onyx is the company; Modesty is the product (the AI platform and runtime).
- **Where it runs:** SHATNER hosts the team services, and the engine is Barbatos. The 5090 / Forge / vLLM / Hermes setup is out of date.
- **Audience:** both staff and developers. Muse is out of date, and Modesty replaces it in the staff material.
- **Network:** private network only. Pages no longer say "air-gapped".

**What changed in each page**

| # | Change |
|---|---|
| 01 | Banner. The quantization calculator now has a GPU toggle (RTX PRO 6000 96 GB / RTX 3090 24 GB) instead of a fixed 5090. "Hermes" became Modesty. Six "In the Onyx stack" callouts: MoE (Qwen4-35B-A3B), sampling, KV cache with frozen prefix and DFlash2, quantization (NVFP4, UD-IQ2_XXS), tool use (Auto/Confirm/Deny, TIR), RAG (Hindsight, plugins, no_rsi_export), thinking budget |
| 02 | Banner. Hermes became Modesty. The shell simulator runs on `onyx-linux` with `ps aux \| grep barbatos`. WSL text uses SHATNER as the example. The git section adds a box on Gitea, personal branches and squash merge. npm text mentions release SHA-256 checks. Ports use 8012 / 8010 / 8790. The SSH example uses `onyx-linux` and adds systemd. The playbook uses a `nicho/` branch, `cargo test`, a PR on Gitea and no auto-deploy |
| 03 | Banner. Six "In the Onyx stack" callouts (architecture, inference, serving, RAG, monitoring, security). The generic tables are unchanged |
| 04 | Rewritten as **Working with Modesty**: the desktop app, scopes, the Confirm policy, plugins, Hindsight memory, firm-locked config, release channels and heartbeat. The guardrails cards were replaced and the glossary rebuilt (9 terms, Muse kept as a historical entry). The 6-step framework, C-R-E-F-O, risks and FAQ were kept and reworded |
| 05 | Onyx is the company and Modesty the product. "Air-gapped / no internet" became "private network only". The four infrastructure cards name Barbatos, Qwen4, memory and plugins, and the desktop app. Integrations became Excel and Sage 50 (read-only). No banner, because this page faces clients |
| 06 | Banner. Added the Qwen4-35B-A3B family (`unsloth/Qwen4-35B-A3B-GGUF`), the RTX PRO 6000 Blackwell (96 GB), 96K and 256K context, a **Modesty** agent target (config.toml with base_url, model and tir_mode, plus a health check) and an **Onyx 3090 test box** preset (MOD-5) |
| 07 | Banner. Each of the 6 domains gets an "In our stack" note: Gitea SDLC, MCP and TIR tools, Hindsight and sessions, RSI telemetry and the MOD-5 debugging case, subagents and lanes, guardrails and the audit chain |
| 08, 09 | Marked **historical** with a banner, plus a new "What replaced it" section: a then/now table and, in 09, the `install-staff.ps1` steps. The original content is kept as a case study |
| 10 | Banner. Catalog entries reworded for Modesty; the Hermes-era entries are marked historical |

**Questions to write from the current material.** The Hermes-era port numbers and commands in 08 and 09 are history now: use them only in "what went wrong and why" questions, not as procedures.

**Settled 2026-12-11:**

- The 3090 machine is **fenrir**, and **Gitea** is the source of truth.
- Production runs **one model, Qwen4**.
- Privacy: **the model and client data stay local**; Discord, Telegram and similar channels are optional extras.
- Still open (bring up later): crate and test counts, and port 8787 vs 8790.

**Who the tests are for and what passing means:** each test can be assigned to particular employees, new or existing. Passing means the person can work on the current projects. So questions should test doing the work (which port, which branch, what to confirm, what to refuse), not trivia.

**Personal data:** replaced with general stand-ins in every page.

- Client names became "Acme Resources" and "ParentCo".
- Staff users and their email addresses became Staff A and Staff B, with `example.com` addresses.
- The Tailscale address became the placeholder `100.64.0.10`.
- Windows profile paths became `%LOCALAPPDATA%`.
- Sample contact addresses became `example.com` addresses.
- Surnames were removed.

The originals in `original/` still hold the real data: keep them out of TrainHub.

**Next step:** add the pages back into TrainHub as course modules.

## 1. File by file

| # | File | What it is | Size / words | Interactive parts | Assessment already in it | Audience |
|---|---|---|---|---|---|---|
| 01 | How a Language Model Is Born | Illustrated explainer of how LLMs are trained and run. 18 sections: training loop, tokens, positional encoding, temperature, SFT/RLHF, grokking, attention, embeddings, sampling, KV cache, quantization, tool use, RAG vs fine-tuning, chain-of-thought | 83 KB, ~2,900 | 21 buttons, 7 sliders/inputs, 2 canvases, 4 SVGs: tokenizer, temperature and top-k/top-p sliders, grokking run, KV-cache on/off, **quantization fit-on-a-5090 calculator**, CoT race | None | Technical staff (written for Jeff) |
| 02 | How Software Works: Field Manual for Agent Tooling | Toolchain primer "for building for Hermes": layers from silicon up, shell (streams, exit codes, pipes, PATH), WSL1 vs WSL2, git internals (objects, three trees, merge vs rebase), grep and regex, npm and semver, processes, ports, SSH | 62 KB, ~3,600 | **Simulated shell** (`jeff@5090 ~/onyx`, click-to-run commands), expandable stack layers | None | Technical staff (Jeff) |
| 03 | AI Optimization: Complete Training Guide | Reference handbook in 12 chapters: architecture, training, inference, data, serving, evaluation, edge, RAG, monitoring, security, plus an 8-phase optimization checklist | 45 KB, ~3,300 | None (9 tables) | None; the phase checklist could become ordering questions | Technical, generic (not tied to the firm's systems) |
| 04 | Working with Muse: Operator's Guide | How firm staff use Muse (Hermes Agent at Bearden): what it is, "not ChatGPT", tools, the 6-step task framework, the C-R-E-F-O prompt template, risks, guardrails (Vault-first, PageIndex, AGENTS.md, human in the loop), when to use or avoid it, glossary, FAQ | 76 KB, ~5,100 | Expanding sections, one button | None; the FAQ and "what not to say" sections read like question material | **Firm staff** (non-technical) |
| 05 | Onyx Overview v4 | Short brochure for "principal review": the Onyx product (hardware, logic, knowledge base, interface), 6 functions, "drafting engine" workflow, sectors, rollout timeline (2 weeks / month 1 / month 3), what it isn't | 18 KB, ~570 | None | None | Decision-makers, clients |
| 06 | Local Model Setup: Agent Handoff Generator | **A tool, not a lesson.** Choose use case, agent, OS, engine (Ollama, llama.cpp, vLLM), GPU and context; it picks a model that fits, does the VRAM maths and writes a handoff spec for a coding agent. Includes a glossary (quantization, VRAM, KV cache, MoE, context, engines) | 55 KB, ~540 visible (mostly script) | 24 buttons, a 23-model catalogue and GPU table in the script, a step checklist | Its "0 / N steps verified" checklist | Technical staff |
| 07 | GH-600 Study Guide | Study guide for a "GitHub Certified: Agentic AI Developer (GH-600)" exam: 6 weighted domains (architecture and SDLC, tool use and MCP, memory and state, evaluation, multi-agent, guardrails), each with objectives, core concepts and study exercises; cross-cutting principles; exam-day checklist | 65 KB, **~7,800** (largest) | 29 inputs (checkboxes) | **24 recall questions** (open-ended, no answer key) and 6 sets of study exercises | Technical, certification prep |
| 08 | Hermes Desktop Remote Gateway AAR | After-action review of the 2026-06-03 incident where Nicho couldn't connect Hermes Desktop: mental model, which port is which (8642 / 8644 / **9119**), timeline, the "half-good signals", runbook, symptom decoder, security notes | 33 KB, ~1,070 | Clickable ports, signal-strength chart, 3 expanding notes | **3 multiple-choice scenarios** with answers, a 6-step checklist, and a symptom decoder table | Admins and setup staff |
| 09 | Bearden Hermes Desktop to 5090 Setup Brief | Setup packet (2026-06-05) for putting Hermes Desktop on two staff PCs: verified state, Nicho recap, backend setup (vLLM check, pinned token, start dashboard, verify, scheduled task), staff PC setup, Hermes/vLLM tuning, troubleshooting matrix, agent handoff | 24 KB, ~1,500 | One expanding section | Its troubleshooting matrix | Setup agents and admins |
| 10 | The Codex: Index of All Interactive Works | **A catalogue, not teaching material.** Lists 31 pages: 9 Field Guide essays (physics/philosophy), 15 Emergence courses (not published), 4 tools, 2 visualisers. Describes two house styles | 44 KB, ~350 visible | Search, filters, grid/list views | None | Index for Jeff's work |

## 2. How they cluster

Six groups. A file can feed more than one group; "core" is where a group's material mainly comes from.

### A. How language models work (concepts)
- **Core:** 01 (all sections).
- **Depth:** 03, chapters 2 (architecture), 4 (inference: quantization, attention, decoding), 5 (tokenization) and 9 (RAG).
- **Plain-English definitions:** 06's glossary (quantization, KV cache, MoE, context length).
- **Overlap:** 01 and 03 both cover quantization, the KV cache, RAG and decoding; 01 explains why, 03 is reference tables.

### B. Running a model locally (sizing and serving)
- **Core:** 06 (engines, VRAM maths, model choice) and 01's quantization calculator ("does it fit on the 5090?").
- **Serving and operations:** 03, chapters 4 (inference), 6 (serving engines, scaling) and 10 (monitoring, cost).
- **The real configuration:** 09's "Hermes and vLLM tuning to keep" section: Qwen3.6-27B GPTQ 4-bit, 96k context, max-num-seqs 2, fp8 KV cache, prefix caching. It connects the theory in 01 and 06 to the firm's actual numbers.
- Good for auto-graded number questions (VRAM = parameters × bytes per weight).

### C. The software toolchain behind agents
- **Core:** 02.
- **Overlap with the existing Git course:** 02's git section (object model, three trees, merge vs rebase) repeats Units 1, 3 and 6. Link to the Git course rather than teach it twice.
- **Practice terminal:** the shell part of 02 (pipes, grep, exit codes) suits terminal labs. The simulator already handles `echo`, `cat`, `grep`, `head` and redirection. WSL, npm, ports and SSH would be choice questions.
- 08 and 09 apply 02's port and process ideas to the real incident.

### D. Using Muse at the firm (staff)
- **Core:** 04.
- **Framing and intro:** 05 (what Onyx is, "drafting engine", what it isn't).
- **Overlap:** 04 and 05 make the same promises: on-premises, the firm owns the data, human sign-off, "force multiplier, not a replacement".
- **Supporting:** 07's guardrails and human-in-the-loop domain matches 04's guardrails section; 01's tool-use and RAG sections explain why "Vault-first" matters.
- Question material: the 6-step framework (ordering), C-R-E-F-O (matching), use vs avoid (multi-select), the risks.

### E. Hermes Desktop remote gateway (admins)
- **Core:** 08 (the incident and the reasoning) and 09 (the procedure). They are two halves of one event: 09 opens with a recap of 08 and adds the fix for staff PCs.
- **Ready-made questions:** 08's three scenarios become choice questions as they are. The symptom decoder becomes matching or scenario questions, and the runbook becomes an ordering question.
- **Background:** 02's ports and processes section.

### F. Building agents (developer and certification track)
- **Core:** 07.
- **Supporting:** 01 (tool use, chain-of-thought), 04 (AGENTS.md and the Vault as an example of agent memory and guardrails, which 07 itself cites as "the Onyx vault pattern"), and 03, chapters 7 (evaluation) and 11 (security).
- 07's 24 recall questions need an answer key before they can be written answers with rubrics.

### Not a module: 10 (The Codex)
It has no teaching content. Use it to name and order courses. It also shows what is missing (section 4).

## 3. Topic overlap: where each topic appears

| Topic | 01 | 02 | 03 | 04 | 05 | 06 | 07 | 08 | 09 |
|---|---|---|---|---|---|---|---|---|---|
| Quantization, VRAM | ●● | | ●● | | | ●● | | | ● (GPTQ 4-bit) |
| KV cache, context length | ● | | ● | ● | | ●● | ● (context drift) | | ● (96k, fp8) |
| RAG, retrieval | ●● | | ●● | ● (Vault, PageIndex) | ● | ● | ● | | |
| Tool use, tool calls, MCP | ● | ● | | ● (tool list) | | | ●● | | |
| Prompting | ● | | ● | ●● (C-R-E-F-O) | | | ● | | |
| Hallucination, evaluation | | | ●● | ● | | | ●● | | |
| Guardrails, human sign-off | | | ● | ●● | ● | | ●● | ● (security) | ● |
| Inference engines (vLLM, Ollama) | | ● | ● | ● | | ●● | | | ●● |
| Shell, WSL, processes | | ●● | | | | ● (WSL2) | | | ● (PowerShell) |
| Ports, networking, Tailscale | | ●● | | | | ● | | ●● | ●● |
| Git | | ●● | | | | | ● | | |
| The firm's systems (Forge/5090, Muse, Hermes) | ● | ● | | ●● | ● | ● | ● | ●● | ●● |

●● = a main topic of the page; ● = mentioned or a short section.

## 4. Inconsistencies to settle before writing questions

A test needs one right answer, so these should be decided first.

1. **Wrong expansion of vLLM (04).** The glossary says "vLLM (Vulkan Large Language Model)". vLLM is not named after Vulkan: it is a GPU serving engine from UC Berkeley. Fix this before it becomes an answer key.
2. **"Air-gapped" (05) vs remote access (08, 09).** 05 says Onyx is air-gapped and needs no internet. But 08 and 09 connect over Tailscale, 09 downloads the Desktop installer from the internet, and 05 itself exports to Outlook and QuickBooks. 04 says only "isolated from the public internet". Pick one wording.
3. **How staff reach Muse.** 04 says through Discord channels ("You do NOT go to a website"); 09 sets up Hermes Desktop for staff. Both may be true, but questions should say which.
4. **Dashboard tokens.** 08 teaches that every restart makes a new token; 09 fixes that by pinning a stable token in `.env`. Teach 09's procedure, and 08's behaviour as the reason for it.
5. **WebSocket routes.** 08 mentions only `/api/ws`; 09 says Desktop needs `/api/ws` **and** `/api/pty`, both enabled by `--tui`.
6. **Version.** 08 says "Connected to Hermes 0.15.1"; 09 says the current build is v0.15.2. Avoid version numbers in questions.
7. **vLLM port.** 04 and 09 say 8001 (the firm's setup); 02 uses 8000 (vLLM's default) in a general example. Questions about the firm should use 8001.
8. **Machine names.** 04 called the server "Forge" (with a nickname); 02, 08 and 09 say "the 5090"; 02's shell prompt says `jeff@5090-server-room`. These appear to be one machine. Confirm this and state it once in the course.
9. **GH-600 (07)** is described as a real Microsoft/GitHub certification. I could not verify it: the guide is dated May 2026, after my knowledge ends. Check the domains and weights against the official exam page before using them for scoring.
10. **03 is generic.** It reads as a generated summary ("Built with Hermes Agent"), and some figures in it are rules of thumb. Use it as background, not as the answer key.

## 5. Gaps and things to watch

- **Linked pages that are missing here.** 01 and 02 link to "Running a Model Locally", "How an Agent Loops" and "The Toolchain" (`hermes-toolchain.html`). 10 lists `muse-pipeline-flowchart.html`, which would suit group D, and `spren-learning-flowchart.html`. None of these are in `reference/`.
- **10 is out of date.** It lists 02, 06 and 09 (under other file names) but not 01, 03, 04, 05, 07 or 08.
- **Sensitive details:**
  - 09 contained two staff email addresses, the 5090's Tailscale address, local Windows paths and token-handling scripts. The addresses and paths are now replaced with stand-ins; the scripts hold only variable names, never token values.
  - 08 also has the Tailscale address. Neither contains a token.
  - 07 is marked "Internal Use Only" and 03 "For personal use only".
  - TrainHub only serves pages to signed-in users, but decide whether these details belong in a course or should be generalised (for example "the 5090's Tailscale address").
- **Interactive widgets don't carry over.** The pages' own scripts can't run inside TrainHub lessons, because the site's security policy blocks inline scripts. Diagrams can be rebuilt with `:::diagram`, shell exercises with `:::terminal`, and the calculators replaced by number questions.
