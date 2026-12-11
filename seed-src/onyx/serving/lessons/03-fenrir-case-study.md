# Case study: fenrir, the RTX 3090 test box (MOD-5)

MOD-5 asked a practical question: **can Qwen4-35B-A3B serve real work on a single 24 GB consumer card?** The machine is **fenrir**: an RTX 3090 (24 GB), a Ryzen 9800X3D and, at first, a 750 W power supply.

## The setup

| Setting | Value | Why |
|---|---|---|
| Engine | llama.cpp v1.1.1 | Runs very low-bit GGUF builds |
| Model | Qwen4-35B-A3B, `UD-IQ2_XXS` | Roughly 2 bits per weight, about 22 GB on disk |
| Parallel slots | 4 | Four requests at once |
| Context | 96K per slot (98,304 tokens) | Room for long documents |
| KV cache | `q8_0` | Halves the cache memory compared with 16-bit |
| Flash attention | on | Less memory and faster attention |
| VRAM used | about 18.1 GB of 24 | Headroom left |

**Speed:** about **241 tokens per second** with 4 requests running at full clock, and about **221** with the GPU clock capped at 1450 MHz.

## The crash

Under load the GPU kept crashing with **`Xid 62`**, an NVIDIA driver error code.

:::diagram steps How the cause was found
per_row: 4
step: Symptom | Xid 62 under load
step: Suspects | driver? memory heat? power?
step: One change at a time | clock cap, power cap, load pattern
step: Cause | power spikes on a 750 W supply
:::

The tempting explanations were a driver bug or overheating memory. Neither was it. The cause was **brief power spikes** (called *di/dt transients*): when the GPU jumps from idle to full load, it draws a surge that overloaded the 750 W power supply.

- **Workaround:** cap the GPU clock at **1450 MHz** and power at **250 W**. It costs about 8% of speed (241 → 221 tokens per second) and stops the crashes.
- **Permanent fix:** a **1000 W ATX 3.x** power supply with **two separate PCIe power cables**.

## What to take from it

1. **Change one variable at a time.** Clock cap, power cap and load pattern were tested separately, so the result points at one cause.
2. **The obvious suspect is often wrong.** Driver errors can have hardware causes.
3. **A workaround and a fix are different things.** Write down both, and which one is in place.
4. **Measure the cost of the workaround.** Here, about 8% speed.
5. **A test box is not production.** fenrir proves a cheaper setup is possible. Production stays on onyx-linux.

Mark this lesson complete to continue.
