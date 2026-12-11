# Installing, updating and monitoring

## Installing on a staff PC

:::diagram steps Setting up one staff PC
per_row: 5
step: Install | `install-staff.ps1` as the staff user
step: Check | Accounting scope, test prompt
step: Excel | `wire-excel-modesty.ps1` (optional)
step: Fleet | heartbeat within 15 minutes
step: Hand over | show the user the approval box
:::

1. Run **`install-staff.ps1`** from the release share **as the staff user**. It installs per user and needs no admin rights. Add **`-EnableSage50`** only on accounting PCs authorized for Sage 50.
2. The installer writes the firm config, the staff scopes, the plugin list and the memory bank settings. It adds Start-menu and desktop shortcuts.
3. Open Modesty, choose the **Accounting** scope, and confirm that a test prompt is answered by `qwen4-35b-a3b`.
4. Optional: run **`wire-excel-modesty.ps1`** to connect the Excel task pane.
5. Within 15 minutes, check that the PC appears on the **Fleet Health board** with the expected version and channel, and with **auto-approve off**.

Nobody pastes a token into a document, an email or a ticket during setup.

## Releases and updates

:::diagram flow How an update reaches a PC
box: publish-release.ps1 | builds with npm ci, records SHA-256
box: Canary | a small group first
box: Stable | everyone
box: update-modesty.ps1 | at logon and daily
arrow: 1 -> 2
arrow: 2 -> 3 | promote
arrow: 3 -> 4
:::

- **`publish-release.ps1`** publishes a release to the **canary** channel, and later promotes it to **stable**. Publishing the desktop app starts with `npm ci`, so the build matches the lockfile exactly.
- **`update-modesty.ps1`** runs at logon and once a day. It **checks the SHA-256 hash** of every file before replacing anything, and **rolls back** automatically if the new version's `/api/health` check fails.

So a bad release should stop at the canary group, and a broken install should undo itself.

## Health: the heartbeat

**`send-heartbeat.ps1`** posts to the Fleet Health board (`:8778`) every 15 minutes. It contains no personal data, only:

- the Modesty version and release channel,
- whether auto-approve is on,
- the number of MCP tools,
- the audit-chain status.

| On the board | What it means | What you do |
|---|---|---|
| PC missing | No heartbeat: PC off, update broken, or network down | Check the PC is on and on Tailscale; check the app starts |
| Old version on stable | The updater has not run or keeps rolling back | Run the updater by hand and read its log |
| Auto-approve **on** | Should never happen on a staff PC | Treat it as an incident: tell Jeff |
| Audit chain **broken** | The audit log was changed or damaged | Treat it as an incident: tell Jeff; don't "fix" the file |
| Tool count changed | A plugin failed to start, or one was added | Compare with the expected plugin list |

Mark this lesson complete to continue.
