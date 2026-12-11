# Memory math: will it fit?

Before you run a model, answer one question: **does it fit on the GPU?** Two things take GPU memory (VRAM): the **weights** and the **KV cache**.

:::diagram flow What has to fit in VRAM
box: Weights | parameters × bits ÷ 8
box: KV cache | grows with context and parallel slots
box: Overhead | runtime, buffers, ~1 GB or more
box: Usable VRAM | what the card really gives you
arrow: 1 -> 4
arrow: 2 -> 4
arrow: 3 -> 4
:::

## Weights

**weights (GB) ≈ parameters (billions) × bits per weight ÷ 8**

Common GGUF quantization levels, with a rough size per billion parameters:

| Format | Roughly | Notes |
|---|---|---|
| Q3_K_M | ~0.52 GB per B | Small; noticeable quality loss |
| **Q4_K_M** | ~0.66 GB per B | The usual sweet spot |
| Q5_K_M | ~0.78 GB per B | |
| Q6_K | ~0.92 GB per B | |
| Q8_0 | ~1.1 GB per B | Near-lossless; about 1.7× the size of Q4 |

For **Mixture-of-Experts** models, use the **total** parameter count for memory. Qwen4-35B-A3B needs memory for 35B parameters, even though only about 3B are active per token.

## KV cache

The KV cache holds the attention data for every token in the context. It grows with **context length** and with the number of **parallel slots** (requests served at once): double the context, roughly double the cache. Some architectures cache far less per token. Qwen4's 40 layers are mostly *Gated DeltaNet* layers (30 of the 40), a linear-attention style that keeps long contexts cheaper. The cache itself can also be quantized (for example to `q8_0`) to save memory.

## Usable memory

Don't plan to fill the card. Leave headroom for the runtime and buffers. On Apple Silicon, memory is shared with the system, so only around 70% of it is realistically usable for a model.

## Worked examples

| Setup | Weights | Fits? |
|---|---|---|
| 70B at FP16 on a 96 GB card | 70 × 16 ÷ 8 = **140 GB** | No |
| 32B at FP16 on a 96 GB card | 32 × 16 ÷ 8 = **64 GB** | Yes, with room for the cache |
| 32B at 4-bit on a 24 GB card | 32 × 4 ÷ 8 = **16 GB** | Yes, but leaves only ~8 GB for cache and overhead |
| Qwen4-35B-A3B at ~2 bits (`UD-IQ2_XXS`) on the 24 GB 3090 | about **22 GB** file | Yes, as fenrir proves (see lesson 3) |

## The firm's GPUs

| Machine | GPU | Memory | Role |
|---|---|---|---|
| onyx-linux | NVIDIA RTX PRO 6000 Blackwell | 96 GB | **Production**: Barbatos serving Qwen4 |
| fenrir | NVIDIA RTX 3090 | 24 GB | **Test box** (MOD-5): proving a smaller setup |

Mark this lesson complete to continue.
