# Rules and boundaries for admins

## What you may and may not do

| You may | You may not |
|---|---|
| Run `install-staff.ps1` and the Excel wiring script on a staff PC | Restart services on onyx-linux or SHATNER |
| Run the updater on a PC and read its log | Change server settings |
| Check the Fleet Health board | Add users |
| Check the `:8010` door and the PC's own health endpoint | Turn on auto-approve, or edit the firm config by hand |
| Report problems with evidence | Put any token, key or password in a document, email or ticket |

If a login, install or check fails in a way you can't fix on the PC: **stop and report** to Jeff, with what you checked and what you saw.

## Secrets

- Modesty keeps secrets in an encrypted vault (`~/.modesty/vault.enc`). Tools refer to them by handle (`secret://scope/name`), never by value.
- A redactor removes credentials from text before they reach the model, the logs or the screen.
- Both staff scopes deny access to the vault, its master key and `.ssh`.
- The team wiki gives each user a hashed token. Each user writes only to their own folder.

If a secret ever appears where it shouldn't (a screenshot, a ticket, a chat), treat it as compromised: tell Jeff so it can be replaced.

## Incidents

Treat these as incidents and report them straight away:

- auto-approve shows **on** for a staff PC,
- the audit chain shows **broken**,
- a desk's config somehow removed a deny rule, or unhid a model,
- client data appears to have left the firm's machines,
- a secret was exposed.

## The old system's names

You will still meet some old names:

- **Muse**, **Hermes Desktop**, the RTX 5090 server and vLLM on `:8001` are the retired setup.
- The Sage 50 plugin is still called **`hermes-sage50`**: read-only, and installed only on authorized accounting PCs.
- **fenrir** is the RTX 3090 test machine. It is not production, and staff PCs never point at it.

Mark this lesson complete to finish the lessons.
