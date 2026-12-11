# Risks and your review

Modesty is powerful, not infallible. These are the ways it goes wrong, and what you do about each.

| Risk | What it looks like | What you do |
|---|---|---|
| **Hallucination** | A confident, plausible answer that is simply wrong, often when the sources are silent | Point it at the documents to use (the E in C-R-E-F-O), tell it to say when it can't find something, and ask "where did you find that?" |
| **Over-confidence** (high risk) | Tone sounds certain whether or not the fact is | Never judge accuracy by tone. Verify numbers, dates and account references. |
| **Context limits** | In a long chat about several clients, early details get mixed up | One topic per session. Ask for a summary of what it knows, and restate key facts in each new task. |
| **Scope creep** | It goes off on a tangent or delivers more or less than you needed | State the scope and the boundary: "only the 9 request categories." |
| **Stale knowledge** | A memory, wiki page or old file is out of date, so the answer is too | Update the source, and tell Modesty to forget the old fact. |
| **Legal and regulatory errors** | Subtle but material mistakes in tax positions, audit method or legal reasoning | You are the responsible professional. Licensed review and sign-off before anything leaves the firm. |

## The three never-ever rules

1. **Never** send a Modesty-generated document to a client, regulator or court without professional review and sign-off.
2. **Never** treat a number, date or account reference as correct just because Modesty stated it confidently.
3. **Never** put PII or confidential information into a prompt that you wouldn't want in a system log. Conversations are kept in session history, and every action is in the audit log.

## Guardrails that protect you

:::diagram flow Layers of protection
box: Firm-locked policy | Confirm for changes, 16 commands denied
box: Sources first | verify numbers, never invent records
box: Audit log | tamper-evident, every action
box: You | review and sign-off
arrow: 1 -> 2
arrow: 2 -> 3
arrow: 3 -> 4
:::

- **Confirm before anything changes.** Writes, commands, plugins and messages wait for your approval.
- **Sources, not memory.** Modesty is briefed to verify numbers and never invent citations, balances or client records. If it cannot point to a source, treat the answer as a draft.
- **Private infrastructure.** The model and client data stay local. Credentials are kept in an encrypted store and scrubbed from text before the model, the logs or the screen can see them.
- **A tamper-evident audit log.** Every action is chained to the one before it with a SHA-256 hash, so a later edit to the log shows.
- **You.** The final guardrail is human review.

## What to check before you rely on an answer

- **Numbers:** cross-check against the source document.
- **Relationships:** parent, subsidiary and related parties are a common failure point. One real error was a manual calling a company "the subsidiary of ParentCo" when the two were related entities with common ownership.
- **Tone and audience:** right for the person who will read it?
- **Compliance:** does it follow firm standards, professional requirements and the engagement terms?

## When Modesty stops to ask

When Modesty wants to change something, it shows you exactly what it intends to do and waits. If a task is ambiguous, it should ask a question instead of guessing. Respond promptly and specifically. Decline anything you don't understand, and say why.

Mark this lesson complete to continue.
