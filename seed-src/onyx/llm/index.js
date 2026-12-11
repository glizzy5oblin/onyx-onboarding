'use strict';
const { single, multi, order, tf, short, numeric, long, quiz, final } = require('../common');

module.exports = {
  slug: 'onyx-llm',
  course: {
    title: 'How language models work',
    summary: 'The ideas behind the model Modesty runs: training, tokens, attention, sampling, quantization, Mixture-of-Experts, caching, tool use and retrieval, tied to the Onyx stack.',
    description_md: `A plain-language tour of how a language model is grown, how it writes, how it is squeezed onto a GPU and made fast, and how it becomes an agent. Every idea is linked to the real system: Modesty, Barbatos and Qwen4-35B-A3B.

**Who it's for:** anyone working on or around Modesty who needs to reason about the model: developers, admins, and curious staff.

**Passing means** you can explain why the model behaves as it does (confident mistakes, context limits, sampling), estimate whether a model fits on a GPU, and choose between prompting, retrieval and fine-tuning.

| Part | Lessons | Test |
|---|---|---|
| 1 | How a model is grown; how it writes | Quiz 1 |
| 2 | Fitting and speed; from predictor to agent | Quiz 2 |
| — | All four | Final |

**Grading.** Quizzes 20% each, final 60%. Pass mark 70%.`,
    published: true, labs_weight: 0,
  },
  lessons: [{ est_minutes: 30 }, { est_minutes: 30 }, { est_minutes: 35 }, { est_minutes: 30 }],
  tests: [
    quiz('Quiz 1: how a model is grown and how it writes', { weight: 20 }, [
      order('Put one training step in order.', ['Forward pass: guess the next token', 'Loss: measure how wrong the guess was', 'Backpropagation: work out each knob\'s share of the blame', 'Gradient descent: nudge every knob a little']),
      single('What is a base model?', ['The pretrained model before it is taught to act as an assistant', 'The smallest model in a family', 'A quantized model', 'The model the tokenizer uses'], 0),
      single('What does supervised fine-tuning teach?', ['The format of being an assistant, from example conversations', 'New facts about your clients', 'How to tokenize text', 'How to run on a smaller GPU'], 0),
      single('Why does a model need positional encoding?', ['Attention reads all tokens at once, so order must be added', 'To compress the model', 'To speed up the tokenizer', 'To stop it repeating itself'], 0),
      tf('The context window is the model\'s long-term memory between conversations.', false, 'It is the limit on what the model can reread in one conversation; nothing persists by itself.'),
      single('For a factual answer about client numbers, which sampling settings are best?', ['Low temperature and a tight top-p', 'High temperature and no top-p', 'Maximum temperature', 'Sampling settings make no difference'], 0),
      single('Why does writing out reasoning (chain-of-thought) improve answers?', ['Each token is a fixed amount of computation; more tokens buy more computation, and each step becomes context for the next', 'It makes the model bigger', 'It searches the internet', 'It turns on fine-tuning'], 0),
      numeric('A bat and a ball cost $1.10 together. The bat costs $1.00 more than the ball. How many **cents** does the ball cost?', 5, 0),
    ]),
    quiz('Quiz 2: fitting, speed and agents', { weight: 20 }, [
      numeric('Roughly how many GB do the weights of a 70-billion-parameter model need at FP16 (16 bits per weight)?', 140, 5, '70 × 16 ÷ 8 = 140 GB.'),
      numeric('Roughly how many GB do the weights of a 32-billion-parameter model need at 4 bits per weight?', 16, 1, '32 × 4 ÷ 8 = 16 GB.'),
      single('Qwen4-35B-A3B is a Mixture-of-Experts model. What decides how much GPU memory its weights need?', ['The total parameters (about 35B): every expert must be loaded', 'Only the active parameters (about 3B)', 'The context length only', 'The number of users'], 0),
      single('What does the KV cache save?', ['Recomputing attention data for earlier tokens at every step', 'Disk space for the model file', 'Network traffic to the GPU', 'The training data'], 0),
      single('Why does Modesty freeze the system prompt for the whole turn?', ['So the cached opening keeps matching and Barbatos can reuse it (prefix caching)', 'To stop users changing it', 'To save disk space', 'Because the model cannot read it twice'], 0),
      tf('Speculative decoding changes the answer the big model would have given.', false, 'The big model checks the drafts, so the output is the same; it arrives faster.'),
      single('The firm wants Modesty to know its current client procedures. Which approach fits?', ['Retrieval: find the right documents at question time', 'Fine-tune the model on the procedures', 'Raise the temperature', 'Use a bigger model'], 0),
      single('In the tool-call loop, who actually runs the tool?', ['The program around the model, after its policy allows it', 'The model itself', 'The GPU driver', 'The user\'s browser'], 0),
    ]),
    final('Final: how language models work', { weight: 60, minutes: 45, mentor: 'Questions 11 and 12 are written answers.' }, [
      single('Why can a model state something false with complete confidence?', ['It generates likely text; tone is not a measure of truth, and it may have no source for the claim', 'Its knobs are broken', 'The tokenizer lost the words', 'Confidence means it checked a source'], 0, '', 4),
      single('A long conversation starts mixing up details from its beginning. What is the likely cause?', ['The context window: older material falls out of view or gets crowded out', 'The model was retrained mid-conversation', 'The KV cache was deleted', 'Temperature changed by itself'], 0, '', 4),
      single('What does "grokking" show?', ['A model can suddenly generalize long after it memorized its training data, and we can\'t yet predict when', 'Bigger models are always better', 'Tokens are words', 'Fine-tuning teaches facts'], 0, '', 4),
      numeric('How many GB do the weights of an 8-billion-parameter model need at 8 bits per weight?', 8, 0.5, '', 4),
      single('Which GPU can hold Qwen4-35B-A3B in its production form (mostly 4-bit) with lots of room for long context?', ['The RTX PRO 6000 (96 GB) in onyx-linux', 'The RTX 3090 (24 GB) in fenrir', 'Neither', 'Any 8 GB card'], 0, '', 4),
      single('fenrir (the RTX 3090 test box) runs the same model as a roughly 2-bit build. What is the trade-off?', ['It fits in 24 GB, at some cost to quality', 'It becomes more accurate', 'It needs less context', 'There is no trade-off'], 0, '', 4),
      multi('Which are speed techniques Barbatos uses? Select all that apply.', ['Speculative decoding (DFlash2)', 'Prompt lookup', 'Continuous batching', 'CUDA Graphs', 'Fine-tuning on every request', 'Raising the temperature'], [0, 1, 2, 3], '', 4),
      single('What is TIR in Barbatos?', ['Small read-only tools that run inside the GPU\'s generation loop, with no round trip', 'A type of quantization', 'The tokenizer', 'The training loop'], 0, '', 4),
      short('Which tool runs exact arithmetic inside Barbatos\'s generation loop? Type its name.', ['python_calc'], '', 4),
      single('A retrieval answer contradicts the documents it retrieved. What check catches this?', ['A groundedness check: is every claim supported by the retrieved text?', 'A higher temperature', 'A bigger context window', 'Fine-tuning'], 0, '', 4),
      long('Explain to a new colleague why the firm uses retrieval (memory banks and search) rather than fine-tuning to give Modesty firm knowledge. Mention at least two reasons.', 'Full marks: facts change and retrieval stays current while retraining is slow; fine-tuning is for behaviour/format, not facts, and can blur or forget facts; retrieval can show its sources for review; client data is never used for training (no_rsi_export). Two solid reasons for 10, all for 15.', 15),
      long('Explain, in plain words, what the KV cache does and why Modesty freezes the system prompt for the whole turn.', 'Full marks: the cache stores each token\'s attention data so it is not recomputed each step; prefix caching reuses the cached opening across requests; freezing the system prompt keeps that opening identical so the cache keeps matching (KV hit %), saving time. Deduct 5 if prefix reuse is missing.', 15),
    ]),
  ],
};
