# How a model writes

After training, the knobs are **frozen**. Using the model is called **inference**: it writes **one token at a time**, and each token it picks is fed back in to produce the next. This is called *autoregressive* generation.

## Attention: every word weighs every other

When the model works out what a word means here, it lets that word look at every other word and decide how much each one matters. "It" looks back to find its noun; a verb looks for its subject and object. That weighting is **attention**.

Order and role matter: in "dog bites man" and "man bites dog", "bites" attends to different neighbours in different roles. Real models run many attention patterns in parallel (*heads*), each learning a different relationship, stacked across many layers.

## Embeddings: meaning as geometry

Each token becomes a vector, a point in a space with thousands of dimensions. Training places related meanings close together: "invoice" near "ledger", "cat" near "dog". **Distance is similarity.** You can even do arithmetic: *king − man + woman* lands near *queen*.

This is what makes **search by meaning** possible: to find documents relevant to a question, find the vectors nearest to it. Modesty's `zvec-grep` plugin works this way.

## The context window

At every step, the model rereads everything so far: your prompt plus every token it has written. The **context window** is the hard limit on how many tokens fit in that reread. It is **not memory**: nothing carries over between conversations on its own, and in a very long conversation the oldest material can fall out of view. Barbatos serves Qwen4 with a context of up to 262,144 tokens.

## Sampling: how the next token is picked

At each step the model produces a probability for every possible next token. How you pick from that list shapes the output.

| Setting | What it does |
|---|---|
| **Temperature** | Reshapes the odds. Low: almost always the favourite (predictable). High: more adventurous, eventually weird. |
| **Top-k** | Keep only the *k* most likely tokens. |
| **Top-p** (nucleus) | Keep the smallest set of tokens whose probabilities add up to *p*. |
| **Min-p** | Drop tokens much less likely than the favourite. |
| **Repetition penalty** | Push down tokens that were just used. |

For facts and code, use **low temperature and a tight top-p**: boring and correct. For brainstorming, raise the temperature. Top-k, top-p and min-p are the safety rail that removes the genuinely bad options before the dice are rolled. Barbatos does exact top-k, top-p and min-p sampling on the GPU.

## Thinking out loud

Strangely, a model gets more answers right if it writes out its reasoning first. Each token is a small, fixed amount of computation; forcing the answer into one token gives it one shot. Writing intermediate steps buys more computation, and each step becomes context for the next. This is **chain-of-thought**.

Classic example: *A bat and a ball cost $1.10. The bat costs $1.00 more than the ball. How much is the ball?* The quick answer, 10 cents, is wrong. Worked step by step, ball + (ball + 1.00) = 1.10, so the ball costs **5 cents**.

"Reasoning models" are trained to do this automatically, using a private scratchpad before answering. In Modesty, thinking is a dial: staff PCs use a **low** thinking level with a reasoning budget of 8,192 tokens, which keeps everyday answers fast. Harder problems need more thinking and take longer.

Mark this lesson complete to continue.
