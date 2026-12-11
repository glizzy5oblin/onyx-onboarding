'use strict';
const { single, multi, order, tf, short, numeric, long, quiz, final } = require('../common');

module.exports = {
  slug: 'onyx-serving',
  course: {
    title: 'Running models: sizing and serving',
    summary: 'For developers and admins: GPU memory math, inference engines and the OpenAI-compatible API, the Onyx production wiring, the fenrir 3090 case study, and measuring changes.',
    description_md: `How to tell whether a model fits on a GPU, how engines serve it, how Onyx production is wired (Barbatos behind the :8010 door), what the RTX 3090 test box taught us, and how to measure a change before trusting it.

**Who it's for:** developers and admins who run or tune models. Take *How language models work* first.

**Passing means** you can size a model for a GPU, stand up and smoke-test an OpenAI-compatible server, point Modesty at it, debug methodically, and propose a production change with evidence.

**Grading.** Quiz 30%, final 70%. Pass mark 70%.`,
    published: true, labs_weight: 0,
  },
  lessons: [{ est_minutes: 30 }, { est_minutes: 30 }, { est_minutes: 25 }, { est_minutes: 25 }],
  tests: [
    quiz('Quiz: sizing and serving', { weight: 30, minutes: 15 }, [
      numeric('About how many GB do the weights of a 14B model need at 8 bits per weight?', 14, 1),
      numeric('About how many GB do the weights of a 70B model need at 4 bits per weight?', 35, 2),
      single('Which parameter count decides the memory a Mixture-of-Experts model needs?', ['Total parameters', 'Active parameters', 'Neither', 'The number of experts used per token'], 0),
      single('You double the context length. Roughly what happens to the KV cache?', ['It roughly doubles', 'It stays the same', 'It halves', 'It disappears'], 0),
      single('Which endpoint lists the models a server offers?', ['GET /v1/models', 'POST /v1/chat/completions', 'GET /health', 'GET /v1/tokens'], 0),
      single('Where does Barbatos listen in production?', ['127.0.0.1:8012 on onyx-linux, behind the :8010 door', 'Every interface on port 8000', '127.0.0.1:11434', 'On each staff PC'], 0),
      single('How does the :8010 door decide where a request goes?', ['By the model name in the request', 'By the user\'s name', 'Randomly', 'By the time of day'], 0),
      tf('Modesty\'s TIR works with any OpenAI-compatible engine.', false, 'TIR needs Barbatos; with other engines set `tir_mode = "off"`.'),
    ]),
    final('Final: sizing and serving', { weight: 70, minutes: 45, mentor: 'Questions 10 and 11 are written answers.' }, [
      single('A 32B model at FP16 needs about 64 GB for weights. Which firm GPU can hold it with room for the cache?', ['The RTX PRO 6000 (96 GB)', 'The RTX 3090 (24 GB)', 'Both', 'Neither'], 0, '', 5),
      single('Which quantization is usually the sweet spot for GGUF models?', ['Q4_K_M', 'Q3_K_M', 'FP32', 'Q8_0 for everything'], 0, '', 5),
      single('What caused the Xid 62 crashes on fenrir?', ['Brief power spikes overloading a 750 W power supply', 'A driver bug', 'Overheating memory', 'A bad model file'], 0, '', 5),
      multi('Which were the fixes for fenrir\'s crashes? Select all that apply.', ['Workaround: cap the clock at 1450 MHz and power at 250 W', 'Permanent fix: a 1000 W ATX 3.x supply with two separate PCIe cables', 'Reinstall the driver', 'Lower the context to 4K'], [0, 1], '', 5),
      numeric('fenrir ran at about 241 tokens/s at full clock and about 221 with the cap. Roughly what percent speed did the cap cost? (whole number)', 8, 1, '20 ÷ 241 ≈ 8%.', 5),
      order('Put the steps for changing a serving setup in order.', ['Record a baseline', 'Change one thing', 'Measure again the same way', 'Keep it or revert, and record the result'], '', 5),
      single('You want to try a new quantization of Qwen4. Where do you do it?', ['On your own machine or the test box, then propose it with evidence', 'Directly on onyx-linux, restarting Barbatos', 'On a staff PC', 'Nowhere; models never change'], 0, '', 5),
      single('What does `low_decode_tps` in Modesty\'s telemetry flag?', ['Slow token writing (decode speed)', 'Low disk space', 'Too few users', 'A broken audit chain'], 0, '', 5),
      short('In the smoke test, which endpoint path do you POST a message to, to check the model really generates text?', ['/v1/chat/completions', 'v1/chat/completions'], '', 5),
      long('A colleague wants to run Qwen4-35B-A3B on a spare 24 GB GPU. Explain whether it fits and what choices they must make (quantization, context, slots, cache), using fenrir as the example.', 'Full marks: at 4-bit the 35B weights (~17.5 GB+) leave too little room, so fenrir uses a ~2-bit UD-IQ2_XXS build (~22 GB); total parameters decide memory (MoE); choose context and slots (fenrir: 4 × 96K) and quantize the KV cache (q8_0) with flash attention; leave headroom; quality cost of 2-bit must be evaluated; watch power (Xid 62). Deduct 5 if the MoE total/active point is wrong.', 20),
      long('Describe how you would prove a performance change is worth proposing for production.', 'Full marks: baseline measurement (TTFT, tokens/s, memory, quality checks); one change at a time; same measurements after; quality threshold with revert; written evidence in an issue/PR; Jeff applies production changes. Deduct 10 if they change production directly.', 20),
    ]),
  ],
};
