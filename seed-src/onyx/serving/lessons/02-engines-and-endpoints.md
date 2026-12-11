# Engines and endpoints

An **inference engine** loads the model onto the GPU and answers requests. Almost all of them speak the same **OpenAI-compatible API**, so a client like Modesty can talk to any of them.

## The main engines

| Engine | Best for | Notes |
|---|---|---|
| **Ollama** | Easiest local setup | One program; downloads and manages models for you |
| **llama.cpp** | Control, runs almost anywhere | GGUF files, CPU or GPU, very low-bit quantizations; what fenrir uses |
| **vLLM** | High-throughput serving on NVIDIA | Continuous batching, prefix caching; full-precision or GPTQ/AWQ models |
| **Barbatos** | The Onyx production engine | Onyx's own Rust + CUDA engine: one process on one GPU, built for MoE models, with TIR |

Default local addresses you'll meet: Ollama `localhost:11434`, llama.cpp's server `127.0.0.1:8080`, vLLM `localhost:8000`.

## The OpenAI-compatible API

Two endpoints matter:

- `GET /v1/models`: lists the model names the server offers. Use it as a health check.
- `POST /v1/chat/completions`: send messages, get a reply (streamed as Server-Sent Events if you ask).

A smoke test before you wire up any agent:

```
curl http://127.0.0.1:8080/v1/models
curl http://127.0.0.1:8080/v1/chat/completions \
  -H "Content-Type: application/json" \
  -d '{"model":"<name from /v1/models>","messages":[{"role":"user","content":"Reply with one word: ready"}],"max_tokens":8}'
```

If the second command returns a generated message, the model is live.

## How Onyx production is wired

:::diagram flow Production addresses
box: Staff PC | Modesty app
box: :8010 door | onyx-linux
box: Barbatos | 127.0.0.1:8012
arrow: 1 -> 2 | Tailscale, /v1/chat/completions
arrow: 2 -> 3 | routed by model name
:::

- **Barbatos** serves on `127.0.0.1:8012`: local to onyx-linux only.
- The **`:8010` door** sits in front and routes each request by the **model name** the engine advertises. Staff PCs point at `:8010`, over Tailscale.
- The earlier engine, **Basalt** (`:8011`), is off.
- Production runs **one model**: `qwen4-35b-a3b`. There is also a `qwen4-35b-a3b-fast` alias. (The old two-model mode was retired on 2026-12-06; some old files still describe it.)

## Pointing Modesty at an engine

Modesty is configured with a base URL and a model name:

```toml
base_url = "http://127.0.0.1:8080/v1"   # any OpenAI-compatible server
model = "<name from /v1/models>"
tir_mode = "off"                         # TIR only works with Barbatos
```

With Barbatos, Modesty can use TIR (`tir_mode = "kernel_merge"`): tools that run inside the engine's generation loop. With any other engine, TIR is off.

## Who runs what

Production services run under **systemd** on onyx-linux. Barbatos is a systemd user service that starts at boot and restarts itself on failure. **Only Jeff starts, stops or restarts production services.** Your own experiments belong on your own machine or the test box, on your own ports.

Mark this lesson complete to continue.
