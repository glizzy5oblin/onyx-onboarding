# What Modesty is

**Onyx** (Onyx Intelligence Systems) is the company. **Modesty** is its product: an AI agent platform. At the firm, Modesty runs on the firm's own hardware, and you use it from an app on your own PC.

Modesty is **not a chatbot**. A chatbot gives you a chat window and some text back. Modesty is closer to a junior staff member who reads instantly and can work on several things at once. It can read and search documents, draft workpapers, run calculations, and (with your approval) create or change files.

:::diagram flow Where your request goes
box: Your PC | the Modesty desktop app
box: Private network | Tailscale, firm only
box: onyx-linux | Barbatos runs the model
arrow: 1 -> 2 | your task
arrow: 2 -> 3 | to the model
arrow: 3 -> 1 | the answer comes back
:::

## The three parts

| Part | What it is | Where it lives |
|---|---|---|
| **Modesty desktop app** | The app you type into. It applies the safety rules, keeps the audit log and runs the tools. | Your PC (Start menu and desktop shortcut) |
| **Barbatos** | Onyx's own inference engine: the program that runs the AI model on a graphics card (GPU). | The inference machine *onyx-linux*, on one NVIDIA RTX PRO 6000 (96 GB) |
| **Qwen4-35B-A3B** | The AI model itself. It is the only model the firm runs today. | Loaded into Barbatos |

"35B" means the model has about 35 billion parameters in total. "A3B" means only about 3 billion are active for each word it writes. That design (called Mixture-of-Experts) is what makes it fast for its size.

## Privacy: the model and client data stay local

This is the rule for data privacy and personal information (PII):

- The model runs on the firm's own machine, not a public AI service such as ChatGPT or Gemini.
- Your PC reaches it only over the firm's **private network** (Tailscale).
- Client data is **never used to train** a model. The Accounting and General workspaces are both marked so that nothing in them is exported for training.

Modesty *can* be set up to answer through outside channels such as Discord or Telegram if the firm decides to turn that on. That changes how people reach Modesty. It does not move the model or client data off the firm's machines.

## Not your ChatGPT

| Public chatbots | Modesty at the firm |
|---|---|
| Cloud website | App on your PC; model on the firm's own GPU |
| Cannot touch your files | Reads and writes files and runs scripts, **with your approval for every change** |
| Forgets each session | A private memory bank for your desk, plus a shared firm bank |
| Tell it a task, get text back | Give it a mission; it uses tools and reports back |
| Your data may train the vendor's model | Client data stays local and is never used for training |
| The vendor's rules | The firm's rules: confirm before changes, a fixed list of always-denied commands |

## Missions, not questions

The biggest shift is from asking questions to giving missions. "What is a 1099?" is a question; any chatbot can answer it. "Review the three prior-year audit programs in the engagement folder, list every document we requested, and draft this year's request email" is a mission: Modesty finds the files, reads them, compares them and drafts the result for you to review.

> **The #1 mistake** new users make is treating Modesty like a search box: one vague line, then disappointment. The rest of this course is about giving it the right work in the right way.

## Where it came from

Before Modesty, the firm used a system called **Muse**, built on a different platform (Hermes Agent) and reached through Discord and Telegram. Muse is out of date. If you see old notes that mention Muse, a "vault", "Forge" or an RTX 5090, they describe the old setup.

Mark this lesson complete to continue.
