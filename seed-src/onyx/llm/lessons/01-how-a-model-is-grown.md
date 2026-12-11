# How a model is grown

An AI model isn't built like a bridge; it's **grown**. People design the shape and write the training loop, both simple enough to sketch on a napkin. Then the loop finds settings for billions of knobs that nobody chose by hand. That gap, between a simple recipe and a result we can't fully explain, runs through this whole course.

:::diagram steps The life cycle of a language model
per_row: 5
step: Architecture | the empty body plan
step: Pretraining | predict the next token, trillions of times
step: Base model | knows a lot, no manners
step: Fine-tuning | SFT, then preference training
step: Inference | frozen knobs, one token at a time
:::

## The architecture and the knobs

Language models use the **Transformer** architecture: a stack of layers, mostly multiplications plus a step called *attention*. The architecture is only the shape. What gets filled in are the **parameters** (also called **weights**): numbers, like tiny knobs. Large models have billions of them, and at the start every one is random noise.

## Tokens: what the model reads

A model can't read letters. A **tokenizer** chops text into **tokens**, chunks of words from a fixed vocabulary. Common words are usually one token; long or rare words split into several. Each token becomes a list of numbers (an *embedding*). Numbers in, numbers out.

Because attention reads all tokens at once, the model needs to be told their **order**. That is **positional encoding**: each position gets a numeric fingerprint added to its token. The original Transformer used sine and cosine waves; most large models today use a variant called RoPE.

## The training loop

The goal is almost silly in its simplicity: **predict the next token**. Show the model "The cat sat on the" and ask what comes next. The answer is already in the text, so no one needs to label anything. This is called *self-supervised* learning.

:::diagram flow One training step
box: Forward pass | guess the next token
box: Loss | how wrong was the guess?
box: Backpropagation | blame for every knob
box: Gradient descent | nudge every knob a little
arrow: 1 -> 2
arrow: 2 -> 3
arrow: 3 -> 4
arrow: 4 -> 1 | repeat, trillions of times
:::

1. **Forward pass:** the tokens flow through every layer and out comes a probability for every token in the vocabulary.
2. **Loss:** compare the guess with the real next token. The *loss* is one number for how confidently wrong it was.
3. **Backpropagation:** run the error backwards to work out how much each knob contributed.
4. **Gradient descent:** the optimizer nudges each knob a tiny step towards less error. The step size is the *learning rate*.

Grammar, facts, reasoning and code all emerge as a side effect of getting very good at this one game.

## From base model to assistant

Pretraining produces a **base model**: knowledgeable, but it only autocompletes. Ask it a question and it may continue your sentence instead of answering. Two more stages turn it into an assistant:

- **Supervised fine-tuning (SFT):** train on many example conversations so it learns the format (a person asks, the assistant answers).
- **Preference training (such as RLHF):** people rank answers, and the model is trained to prefer the helpful, honest ones.

## The part nobody fully explains

Train a small network on a fixed set of maths problems and it **memorizes** them quickly: perfect on training data, poor on new problems. Keep training long after it looks finished, and it can suddenly **generalize**. This is called **grokking**. Nobody can yet predict when it will happen, or promise that it will. It is a reminder that the training recipe is understood far better than what it produces.

Mark this lesson complete to continue.
