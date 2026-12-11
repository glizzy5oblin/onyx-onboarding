# Your desk: the app, scopes, approvals and tools

## Opening Modesty

IT installs the Modesty desktop app for you. Open it from the Start menu or the desktop shortcut. You do not go to a website.

Before you type a task, pick a **workspace scope**:

| Scope | Use it for | What it adds |
|---|---|---|
| **Accounting** | Client work | The client tools (`bearden_clients`) |
| **General** | Everything else | — |

Both scopes are marked `no_rsi_export`, which means nothing you do in them is ever exported to train a model. Both also block access to Modesty's own secret store and to SSH keys.

## Approve or decline: the Confirm policy

Every action Modesty wants to take is decided as **Auto**, **Confirm** or **Deny**.

:::diagram flow Every action passes one gate
box: Modesty proposes | write a file, run a command…
box: The policy | Auto, Confirm or Deny
box: You | approve or decline
box: Action runs | and is logged
arrow: 1 -> 2 | request
arrow: 2 -> 3 | Confirm
arrow: 3 -> 4 | approve
arrow: 2 -> 1 | Deny | red
:::

On staff PCs nothing that changes things is automatic. These always ask you first:

- writing or changing a file,
- running a command or script,
- using a plugin tool,
- sending a message.

Sixteen destructive command patterns, such as formatting a disk, deleting everything or shutting down the PC, are **always denied**. They stay denied even if someone turns auto-approve on.

> **Read before you click.** The approval box shows exactly what Modesty is about to do. Your click is your signature: if you don't understand the request, decline it and ask why.

## Your tools (plugins)

| Plugin | What it does |
|---|---|
| `openaccountants` | Tax and accounting guidance |
| `anydoc-mcp` | Converts PDFs, Word, Excel and PowerPoint files, with OCR for scans |
| `zvec-grep` | Searches documents by meaning, not just exact words |
| `cua-history` | Read-only history of what happened on your workstation |
| `bearden_clients` | Client tools, only in the Accounting scope |
| `hermes-sage50` | Read-only Sage 50 access, only on authorized accounting PCs |

Modesty can also split a big job into **sub-agents** that work in parallel. In Excel, the **Modesty task pane** lets you work beside your spreadsheet.

## Memory

Modesty's long-term memory is called **Hindsight**. You have:

- a **private bank** for your desk (named `staff-<computer name>`), where new memories go, and
- read access to the shared **firm-shared** bank.

Your private memories never flow into the shared bank on their own. If a remembered fact goes out of date, update the source and tell Modesty to forget the old fact.

## Settings you can and can't change

Your PC's settings come in two layers:

- The **firm layer** is managed by IT and replaced on every update.
- The **desk layer** holds your own preferences.

The desk layer can never remove a firm deny rule, weaken a Confirm or Deny rule, turn on auto-approve, unhide a restricted model, or send your private memory to the shared bank.

## Updates and health checks

Updates arrive automatically:

1. New versions go to a small **canary** group first, then to everyone (**stable**).
2. Your PC checks each update's fingerprint (a SHA-256 hash) before installing it.
3. If the new version fails its health check, your PC rolls back automatically.

Every 15 minutes your PC also reports its version and safety settings to the Fleet Health board. That report contains no client data.

Mark this lesson complete to continue.
