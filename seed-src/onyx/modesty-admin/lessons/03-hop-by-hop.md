# Troubleshooting hop by hop: a case study

In June 2026, before Modesty, a staff member's desktop app could "sort of" reach the old AI server but never fully connect. The system is retired, but the way the problem was solved is exactly how you should debug Modesty today.

## What happened

The old setup was a Hermes Desktop app talking to a dashboard on the old GPU server over Tailscale. Three ports were plausible:

| Port | Service | Was it the right one? |
|---|---|---|
| 8642 | Local API, bound to `127.0.0.1` ("this machine only") | No: other machines can't reach it |
| 8644 | Webhook listener | No: alive, but for a different job |
| 9119 | Dashboard backend: REST to test, then a WebSocket for the live connection | **Yes** |

The timeline:

1. **Ping worked.** The network path was fine.
2. **Port 9119 was closed.** The dashboard wasn't running, even though other services were.
3. **Dashboard started; the browser page loaded.** HTTP worked.
4. **"Test remote" passed, but "Save and reconnect" failed.** The REST check worked; the live path didn't.
5. **The WebSocket returned 403 Forbidden.** The live gateway was turned off.
6. **Restarted with the missing flag (`--tui`).** The WebSocket returned `101 Switching Protocols`, and the user got in.

## Why it was confusing: half-good signals

Each check was true but proved only part of the path:

:::diagram steps What each check actually proves
per_row: 5
step: Ping works | network only
step: Page loads | HTTP works
step: Test passes | REST + login
step: WebSocket 101 | the live path
step: Reconnect works | end to end
:::

A passing check only proves its own hop. Work through the hops in order, and don't stop at the first green light.

## The same method for Modesty today

| Hop | Check | If it fails |
|---|---|---|
| 1. Network | The PC is on Tailscale and can reach `onyx-linux` | Fix Tailscale on the PC, or check the machine is up |
| 2. The door | `http://onyx-linux:8010/v1/models` lists `qwen4-35b-a3b` | The door or Barbatos is down: **report to Jeff**; don't restart it yourself |
| 3. The PC's gateway | `http://127.0.0.1:8790/api/health` on the PC answers OK | The app or its gateway isn't running: restart the app; reinstall if needed |
| 4. A real turn | A test prompt in the Accounting scope gets an answer | Read the error: model name, config, or a plugin failing to start |

Other lessons from the incident:

- **Bind to the narrowest address.** The old dashboard was bound to the Tailscale address, not `0.0.0.0` (every interface).
- **Tokens are passwords.** They never go in notes, screenshots, tickets or shared docs. A restarted service can issue a new token, which makes the old one stale.
- **Write the runbook down.** Boring checklists are what you want during live debugging.

Mark this lesson complete to continue.
