# From predictor to agent

## Tool use

A model can only produce text. So how does an agent run a test, search a file or call an API? The model learns a convention: instead of answering, it can produce a **tool call**, a small structured message saying "run *this* function with *these* arguments". The program around the model runs it for real and feeds the result back. The model reads the result and carries on.

:::diagram flow The tool-call loop
box: Model | proposes a tool call
box: The gate | decide: run it or not?
box: Tool | runs for real
box: Result | fed back to the model
arrow: 1 -> 2
arrow: 2 -> 3 | allowed
arrow: 3 -> 4
arrow: 4 -> 1 | next step
:::

The model only **proposes**. The program decides whether to run the tool and checks the result before handing it back. The model never touches the machine directly.

**In Modesty, that gate is the policy.** Every proposed action is decided as **Auto, Confirm or Deny**. On staff PCs, writing files, running commands, using plugins and sending messages all wait for a person to confirm, and destructive commands are always denied.

### TIR: tools inside the engine

Barbatos adds **TIR** (tool-integrated reasoning): small, read-only tools run *inside* the GPU's generation loop with no round trip. They are `python_calc` (exact arithmetic), `ctx_grep`, `ctx_lines` and `ctx_info` (searching and reading the context). Staff PCs run with TIR **off** and use Modesty's ordinary, confirmed tools.

## Giving it your data: prompting, retrieval or fine-tuning?

A trained model is frozen. It doesn't know your clients, your ledgers or anything after its training. There are three ways to fix that, and people often pick the wrong one.

| Approach | How it works | Use it for |
|---|---|---|
| **Prompting** | Paste the facts into the prompt | A handful of facts; instant, but limited by the context window |
| **Retrieval (RAG)** | Find the right documents at question time and add them to the prompt | Large knowledge that changes |
| **Fine-tuning** | Retrain the weights on examples | New **behaviour** or format, not new facts |

> **The common mistake** is fine-tuning to teach facts ("learn our client list"). Facts change, retraining is slow, and the model can forget or blur them. Use retrieval for knowledge, fine-tuning for behaviour.

### Retrieval done well

1. Understand the question.
2. Retrieve the most relevant chunks (by meaning, keywords, or both).
3. Put them in the prompt with their source.
4. Generate an answer from that context.
5. **Check groundedness:** is every claim supported by the retrieved text? If not, flag it.

Common failures: irrelevant chunks retrieved (fix the search or retrieve fewer), the answer contradicts the context (use clearer instructions and a grounding check), or nothing relevant found (improve the chunking or the search).

**Modesty uses retrieval, not fine-tuning, for firm knowledge:**

- memory banks: a private bank per desk plus the read-only `firm-shared` bank,
- semantic search with `zvec-grep`,
- document conversion with `anydoc-mcp`,
- tax and accounting guidance from `openaccountants`.

Client data is never used to train anything: the staff scopes are marked `no_rsi_export`.

## The through-line

Nobody designed the intelligence. People designed the architecture and the training loop, and gradient descent found a setting of billions of knobs that works. We can't read most of those knobs, and we can't prove ahead of time that a model will generalize rather than memorize, yet it does. That is why the engineering around the model matters so much: the gate, the sources, the review. We trust the system, not the knobs.

Mark this lesson complete to finish the lessons.
