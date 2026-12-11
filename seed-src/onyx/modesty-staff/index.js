'use strict';
const { single, multi, order, tf, short, long, quiz, final } = require('../common');

module.exports = {
  slug: 'onyx-modesty-staff',
  course: {
    title: 'Working with Modesty',
    summary: 'For all firm staff, new and existing: what Modesty is, how to use it safely at your desk, and how to give it work that comes back right.',
    description_md: `Modesty is the firm's AI agent platform, built by Onyx. It runs on the firm's own hardware, and you use it from the desktop app on your PC. This course covers what it is, how your desk is set up, how to give it tasks (the 6-step framework and C-R-E-F-O), its risks, and when to use it.

**Who it's for:** every staff member who uses Modesty. Existing staff who used the old Muse system should take it too: the app, the rules and the tools have changed.

**Passing means** you can use Modesty on real client work: pick the right scope, approve or decline its requests knowingly, write instructions it can act on, and review its output before anything leaves the firm.

| Part | Lessons | Test |
|---|---|---|
| 1 | What Modesty is; your desk | Quiz 1 |
| 2 | The 6-step framework; C-R-E-F-O | Quiz 2 |
| 3 | Risks and review; when to use it | Final |

**Grading.** Quiz 1 20%, Quiz 2 20%, final 60%. Pass mark 70% on each quiz and 75% on the final.`,
    published: true, labs_weight: 0,
  },
  lessons: [
    { est_minutes: 20 },
    { est_minutes: 25, mentor_notes_md: 'If you can, sit with the learner while they open Modesty, choose the Accounting scope and decline one request on purpose, so they see the approval box.' },
    { est_minutes: 25 },
    { est_minutes: 25, mentor_notes_md: 'Ask the learner to rewrite one vague request from their own work using C-R-E-F-O.' },
    { est_minutes: 25 },
    { est_minutes: 20 },
  ],
  tests: [
    quiz('Quiz 1: Modesty and your desk', { weight: 20 }, [
      single('Which statement about Onyx and Modesty is right?', ['Onyx is the company; Modesty is its AI agent platform', 'Modesty is the company; Onyx is the app', 'Both are names for the AI model', 'Onyx is the old system Modesty replaced'], 0),
      single('What is Barbatos?', ["Onyx's inference engine: the program that runs the AI model on the GPU", 'The desktop app on your PC', 'The shared memory bank', 'A plugin for Sage 50'], 0),
      tf('Client data you work with in Modesty is used to train the model.', false, 'Both staff scopes are marked `no_rsi_export`: nothing in them is exported for training.'),
      single('You are about to work on a client engagement. Which scope do you choose?', ['Accounting', 'General', 'Either; they are identical', 'Neither: client work is not allowed in Modesty'], 0, 'Accounting adds the client tools; General is for everything else.'),
      multi('Which actions does Modesty ask you to confirm on a staff PC? Select all that apply.', ['Writing or changing a file', 'Running a command or script', 'Using a plugin tool', 'Sending a message', 'Formatting a disk'], [0, 1, 2, 3], 'Formatting a disk is one of the destructive commands that are always denied, not confirmed.'),
      single('Modesty asks to run a command you don\'t understand. What do you do?', ['Decline it and ask what it is for', 'Approve it: Modesty knows best', 'Turn on auto-approve so it stops asking', 'Close the app'], 0),
      tf('Changing your own desk settings can turn on auto-approve.', false, 'The firm layer cannot be weakened from the desk layer.'),
      single('Where do new memories Modesty saves for you go?', ['Your desk\'s private bank', 'The shared firm-shared bank', 'A public cloud service', 'Nowhere; Modesty has no memory'], 0),
      single('Can Modesty be reached through Discord or Telegram?', ['Only if the firm turns that on; the model and client data stay local either way', 'Yes, that is the standard way to use it', 'No, never', 'Yes, and it moves client data to the cloud'], 0),
    ]),
    quiz('Quiz 2: Giving Modesty work', { weight: 20 }, [
      order('Put the 6-step task framework in order.', ['Define the goal', 'Provide context', 'Specify the output format', 'Set constraints and guardrails', 'Review the output', 'Iterate and refine']),
      single('What does the E in C-R-E-F-O stand for?', ['Evidence source: where to find the information', 'Example', 'Email', 'Estimate'], 0),
      single('Which is the best request?', ['"From the 2025 year-end trial balance for Client B, create a comparative income statement, 2024 against 2025, with the 15 largest account movements and their variance."', '"I need a report on our client data."', '"Can you do this for me?"', '"Tell me about Client B."'], 0),
      single('Which part of C-R-E-F-O is "Flag anything you could not find instead of guessing"?', ['O: Objections and constraints', 'C: Context', 'R: Request', 'F: Format'], 0),
      single('Modesty\'s draft has a wrong entity relationship. Which correction is best?', ['"Section 1.1 calls us a subsidiary of ParentCo; we are related entities with common ownership. Correct the description."', '"Try again."', '"That\'s wrong."', 'Fix it yourself and say nothing'], 0, 'Specific corrections say what is wrong and what right looks like.'),
      order('Put the phases of progressive specificity in order.', ['Scope: list the materials you will use', 'Execute: create the main work', 'Deliverable: draft the email and supporting files', 'Quality: cross-check everything and flag differences']),
      tf('If you are not sure how to phrase a task, it is fine to describe it in your own words and ask Modesty what it needs.', true),
    ]),
    final('Final: working with Modesty', { weight: 60, minutes: 40, pass: 75, mentor: 'Questions 11 and 12 are written answers. Look for C-R-E-F-O coverage in 11 and for review, sources and sign-off in 12.' }, [
      single('Modesty states a client balance very confidently. What does that tell you about its accuracy?', ['Nothing: tone is not evidence. Check it against the source.', 'It is almost certainly right', 'It came from the firm-shared bank, so it is right', 'It was verified by Barbatos'], 0, '', 5),
      multi('Which are the three never-ever rules? Select all that apply.', ['Never send a Modesty document to a client, regulator or court without professional review and sign-off', 'Never treat a number, date or account reference as correct because Modesty stated it confidently', 'Never put PII or confidential information in a prompt you wouldn\'t want in a system log', 'Never use Modesty for drafting emails', 'Never use the Accounting scope'], [0, 1, 2], '', 5),
      single('A conversation has run 30 messages across three clients and Modesty starts mixing details up. What is the best move?', ['Start a focused session per client and restate the key facts', 'Keep going and correct it each time', 'Turn the thinking level to maximum', 'Ask it to remember harder'], 0, '', 5),
      single('A wiki page Modesty relies on describes last year\'s procedure. What do you do?', ['Update the source page and tell Modesty to forget the old fact', 'Nothing; Modesty will notice', 'Delete your desk\'s memory bank', 'Switch to the General scope'], 0, '', 5),
      single('Which task gets the most value from Modesty?', ['Comparing five years of audit programs to build this year\'s manual', 'Looking up a client\'s phone number', 'Finding where one file is saved', 'Reading out an EIN'], 0, '', 5),
      single('Which task should Modesty NOT do on its own?', ['Issue a signed CPA opinion', 'Draft an engagement letter for review', 'Compare two trial balances', 'Build a checklist for an engagement'], 0, '', 5),
      tf('An update to the Modesty app is installed only after its SHA-256 fingerprint checks out, and it is rolled back if it fails its health check.', true, '', 5),
      single('What does the audit log being "hash-chained" give the firm?', ['Each entry is linked to the one before, so a later change to the log shows', 'Faster searches of old conversations', 'Encryption of client files', 'Automatic backups to the cloud'], 0, '', 5),
      single('Which plugin converts a scanned PDF into text Modesty can use?', ['anydoc-mcp', 'zvec-grep', 'cua-history', 'openaccountants'], 0, '', 5),
      short('Which shared, read-only memory bank can every desk read? Type its name.', ['firm-shared', 'firm shared'], '', 5),
      long('Write a C-R-E-F-O request for this job: compare the 2024 and 2025 bank reconciliations for Client B, list unreconciled items over $500 in a table, and draft a short note for the manager. Label each part (C, R, E, F, O).', 'Full marks: all five parts present and labelled. Context names the client and years; Request uses action verbs; Evidence names where the reconciliations are; Format specifies the table columns and the note; Objections include flagging anything missing and keeping PII out. Deduct 4 per missing part; 2 for vague evidence ("the files").', 20),
      long('Modesty has drafted a client email with three figures from the trial balance. Describe, step by step, what you do before it is sent.', 'Full marks: checks each figure against the source document; asks Modesty for its sources or checks them; checks relationships and tone for the audience; confirms compliance with firm standards; the responsible person reviews and signs off; only then sends. Deduct 10 if the answer sends without verifying the numbers; 5 if no sign-off step.', 20),
    ]),
  ],
};
