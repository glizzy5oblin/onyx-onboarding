# How a staff PC is set up

This course is for the people who install, update and support Modesty on staff PCs. It assumes you have taken *Working with Modesty*.

## The pieces and their addresses

:::diagram flow From a staff PC to the model
box: Modesty app | staff PC
box: Local gateway | 127.0.0.1:8790 on the PC
box: The :8010 door | onyx-linux, over Tailscale
box: Barbatos | 127.0.0.1:8012, Qwen4-35B-A3B
arrow: 1 -> 2
arrow: 2 -> 3 | /v1/chat/completions
arrow: 3 -> 4 | routed by model name
:::

| Piece | Where | Notes |
|---|---|---|
| Modesty desktop app | Staff PC | Installed per user, no admin rights |
| Modesty's local gateway | `127.0.0.1:8790` on the PC | Local only: no other machine can reach it |
| The `:8010` door | `onyx-linux:8010` | Forwards each request to the engine serving the requested model. Staff PCs point here. |
| Barbatos | `127.0.0.1:8012` on onyx-linux | Onyx's engine. Serves `qwen4-35b-a3b`, the only production model |
| Hindsight memory | `:9177` on onyx-linux | Private bank per desk, plus `firm-shared` |
| Team wiki (MCP) | SHATNER `:8095/mcp` | Hashed token per user; each user writes only to `team-wiki/<user>/` |
| Fleet Health board | `:8778` | Receives each PC's heartbeat |
| Release share | `\\SHATNER\M\modesty-deploy` | Where updates come from |

## What the staff config says

The staff PC talks to the model like this (desk names and the tailnet name are left out here):

```toml
base_url = "http://onyx-linux.<tailnet>:8010/v1"
model = "qwen4-35b-a3b"
thinking_level = "low"
tir_mode = "off"
```

- **`tir_mode = "off"`**: TIR (tool-integrated reasoning, tools that run inside the GPU's generation loop) is turned off on staff PCs. Staff use Modesty's ordinary tools, which are confirmed.
- **Limits:** answers up to 16,384 tokens, a reasoning budget of 8,192 tokens, and at most 40 tool rounds per turn.

## The policy

- `auto_approve = false`. Writes, commands, plugin calls and messages all need the user's confirmation.
- 16 destructive command patterns are always denied, for example `format c:`, `rm -rf /`, `shutdown` and `clear-disk`.
- Restricted models are hidden.

## Two config layers

| Layer | File | Who owns it | On update |
|---|---|---|---|
| Firm | `config.firm.toml` | The fleet (IT) | Overwritten |
| Desk | `config.toml` | The user | Kept |

The desk layer can **never** remove a firm deny rule, weaken Confirm or Deny, turn on auto-approve, unhide a model, or send private memory to the shared bank. If a user reports that one of those happened, treat it as an incident.

## Scopes

`scopes.staff.toml` defines two scopes: **accounting** and **default** (shown as "General").

- Both set `no_rsi_export = true`: nothing in them is exported for training.
- Both deny access to Modesty's secret vault, its master key and `.ssh`.
- The `bearden_clients` plugin is available only in the accounting scope.

## Privacy

The model and client data stay local. Modesty can be configured for outside channels (Discord, Telegram, SMS, the peer relay), but they are **off** in the staff configuration. Turning one on is Jeff's decision. It changes how people reach Modesty; it does not move the model or client data off the firm's machines.

Mark this lesson complete to continue.
