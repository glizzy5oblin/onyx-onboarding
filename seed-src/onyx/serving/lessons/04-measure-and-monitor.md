# Measuring and monitoring

**Start by measuring.** You can't optimize what you don't measure. Record a baseline before every change, change one thing, and measure again.

## The optimization triangle

:::diagram flow Every change trades between three things
box: Quality | accuracy, fewer made-up facts
box: Speed | time to first token, tokens per second
box: Cost | GPU, power, hardware
arrow: 1 -> 2 | trade-off
arrow: 2 -> 3 | trade-off
arrow: 3 -> 1 | trade-off
:::

Quantizing harder saves memory but can cost quality. Longer context costs memory. A faster clock costs power and, on fenrir, stability.

## What to measure

| Metric | What it tells you |
|---|---|
| **Time to first token (TTFT)** | How long before the reply starts. Long prompts make this worse; prefix caching makes it better. |
| **Tokens per second** | How fast the reply is written (decode speed) |
| **Throughput** | Requests or tokens per second across all users |
| **GPU memory used** | How close you are to running out |
| **Error rate** | Failed or dropped requests |
| **Quality** | Task success and groundedness, checked on a fixed set of test questions |

Always evaluate a quantized or retuned model **before** relying on it, on questions it hasn't seen, and keep a **rollback plan**.

## How Onyx watches its systems

**RSI telemetry (Modesty).** Each turn writes a record with **no personal data**. Modesty tags anomalies such as `low_decode_tps` (slow writing), `kv_rollback_spike` and `prefill_heavy` (very long prompts), and reports TIR efficiency and the **KV hit %**. It builds a scorecard per scope. Scopes marked `no_rsi_export`, which include all staff scopes, are never exported for training.

**Fleet heartbeat.** Every staff PC reports to the Fleet Health board every 15 minutes: version, release channel, whether auto-approve is on, the number of tools, and the audit-chain status.

**Releases.** Changes reach staff through a **canary** group before **stable**, with SHA-256 checks and automatic rollback if the health check fails. That is a rollback plan built into the process.

## A checklist for any change to a serving setup

1. Write down the baseline: speed, memory, a few quality checks.
2. Change **one** thing.
3. Measure again, the same way.
4. If quality drops past your threshold, revert.
5. Record what you changed, why, and the result (an issue comment or PR description).
6. On production, propose the change; Jeff applies it.

Mark this lesson complete to finish the lessons.
