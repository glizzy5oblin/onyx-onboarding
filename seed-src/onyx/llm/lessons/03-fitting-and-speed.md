# Making it fit and making it fast

## Quantization: fewer bits per knob

Each parameter is a number, and numbers can be stored at different precisions. The memory needed for the weights is roughly:

**memory (GB) ≈ parameters (billions) × bits per weight ÷ 8**

| Precision | Bits | 70B model | 32B model |
|---|---|---|---|
| FP32 | 32 | ~280 GB | ~128 GB |
| FP16 / BF16 | 16 | ~140 GB | ~64 GB |
| INT8 / 8-bit | 8 | ~70 GB | ~32 GB |
| INT4 / 4-bit | 4 | ~35 GB | ~16 GB |

**Quantization** rounds each weight to fewer bits. Going from FP16 to 4-bit cuts memory by 4× and usually costs only a little quality. Lower still costs more, and quality falls off fastest in the last steps of compression. Always evaluate a quantized model before relying on it.

The firm's two GPUs show the trade-off:

- **Production** (onyx-linux): one RTX PRO 6000 with 96 GB. Qwen4-35B-A3B is stored mostly in **NVFP4** (a 4-bit format) with some **Q8_0** (8-bit), which leaves most of the card free for the KV cache, enough for contexts of 262K tokens.
- **Test box** (fenrir): one RTX 3090 with 24 GB. The same model only fits as a roughly 2-bit build (`UD-IQ2_XXS`, about 22 GB).

## Mixture-of-Experts

**Qwen4-35B-A3B** has about **35 billion** parameters in total, but only about **3 billion** are active for each token ("A3B"). It is a **Mixture-of-Experts** (MoE) model: many specialist sub-networks, with a router choosing a few for each token.

- **Memory** depends on the **total**: every expert must be loaded on the GPU.
- **Speed** depends on the **active** part: each step does roughly the work of a 3B model.

So MoE models are large to hold but fast to run.

## The KV cache

Each new token attends to every token before it. Done naively, step 100 would redo the work for tokens 1 to 99, and step 101 would redo it again. The **KV cache** stores each token's attention data (its *keys* and *values*) once, so each step only computes the new token. The cost is memory: the cache grows with context length, so longer context needs more GPU memory.

**Prefix caching** goes a step further across requests. If many requests start the same way (the same long system prompt, say), the cache for that shared opening is computed once and reused.

Modesty is built around this. It **freezes the system prompt for the whole turn** and folds old turns down, so the opening Barbatos has already cached keeps matching. Modesty's telemetry reports a **KV hit %**.

## Speculative decoding

Big models are slow because they produce one token per pass. **Speculative decoding** lets a small, fast *draft* guess several tokens ahead, and the big model checks all the guesses in one pass, keeping the ones it agrees with. The output is the same as the big model alone; it just arrives faster.

Barbatos's version is called **DFlash2**. It drafts up to 8 tokens ahead when one request is running, fewer when several are. It also uses *prompt lookup* (reusing text already in the prompt as a guess), *CUDA Graphs*, and *continuous batching* (working on every ready request at each step instead of waiting to fill a batch).

Mark this lesson complete to continue.
