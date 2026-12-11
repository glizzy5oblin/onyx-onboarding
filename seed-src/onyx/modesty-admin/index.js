'use strict';
const { single, multi, order, tf, short, long, quiz, final } = require('../common');

module.exports = {
  slug: 'onyx-modesty-admin',
  course: {
    title: 'Deploying and supporting Modesty',
    summary: 'For the people who install, update and support Modesty on staff PCs: the setup, releases and heartbeat, hop-by-hop troubleshooting, and the boundaries of the job.',
    description_md: `How Modesty reaches a staff PC, how it is installed and updated, how to tell a healthy PC from a broken one, and what to do when something fails.

**Who it's for:** staff assigned to set up or support Modesty workstations, new or existing. Take *Working with Modesty* first.

**Passing means** you can set up a staff PC correctly, read the Fleet Health board, find which hop is failing when Modesty won't connect, and know when to stop and report instead of changing things you don't own.

| Part | Lessons | Test |
|---|---|---|
| 1 | The staff setup; installing and updating | Quiz |
| 2 | Hop-by-hop troubleshooting; rules and boundaries | Final |

**Grading.** Quiz 30%, final 70%. Pass mark 70% on the quiz and 80% on the final.`,
    published: true, labs_weight: 0,
  },
  lessons: [
    { est_minutes: 30 },
    { est_minutes: 30, mentor_notes_md: 'If possible, have the learner set up one real staff PC with you watching, and find it on the Fleet Health board afterwards.' },
    { est_minutes: 30, mentor_notes_md: 'The case study is the June 2026 Hermes Desktop incident (now retired). Addresses and names in it are stand-ins.' },
    { est_minutes: 20 },
  ],
  tests: [
    quiz('Quiz: the staff setup', { weight: 30, minutes: 12 }, [
      single('Which address does a staff PC\'s Modesty config point at for the model?', ['`onyx-linux:8010/v1` (the door)', '`onyx-linux:8012` (Barbatos directly)', '`fenrir`', 'A public AI service'], 0),
      single('What does the `:8010` door do?', ['Forwards each request to the engine serving the requested model', 'Stores memories', 'Hosts the team wiki', 'Runs the updater'], 0),
      tf('TIR (tools inside the GPU generation loop) is turned on for staff PCs.', false, 'Staff PCs use `tir_mode = "off"`.'),
      single('A user edits their desk `config.toml` to turn on auto-approve. What happens?', ['Nothing: the desk layer cannot weaken the firm policy', 'Auto-approve turns on for that PC', 'The PC stops working', 'It turns on until the next update'], 0),
      multi('What is in the heartbeat each PC sends? Select all that apply.', ['Version and release channel', 'Whether auto-approve is on', 'Number of MCP tools', 'Audit-chain status', 'The user\'s recent prompts', 'Client names'], [0, 1, 2, 3], 'No personal or client data.'),
      single('When should you add `-EnableSage50` to the installer?', ['Only on accounting PCs authorized for Sage 50', 'On every PC', 'Never', 'Only on admin PCs'], 0),
      order('Put the steps for setting up a staff PC in order.', ['Run `install-staff.ps1` as the staff user', 'Open Modesty, choose Accounting, send a test prompt', 'Optionally run `wire-excel-modesty.ps1`', 'Check the PC on the Fleet Health board']),
      single('An update fails its health check after installing. What does the updater do?', ['Rolls back to the previous version', 'Keeps the broken version', 'Deletes Modesty', 'Emails the user'], 0),
      short('Which release channel gets a new version first? Type its name.', ['canary'], ''),
    ]),
    final('Final: deploying and supporting Modesty', { weight: 70, minutes: 40, pass: 80, mentor: 'Questions 9 and 10 are written. In 9 look for the hops in order with the right check at each; in 10 for stop-and-report and no secrets in the ticket.' }, [
      single('The Fleet Health board shows auto-approve **on** for a staff PC. What do you do?', ['Treat it as an incident and tell Jeff', 'Ignore it; users may choose', 'Turn it off by editing the firm config by hand', 'Reinstall Windows'], 0, '', 5),
      single('The board shows a PC\'s audit chain as broken. What do you do?', ['Report it as an incident; don\'t try to repair the log file', 'Delete the audit log so it starts fresh', 'Ignore it if Modesty still works', 'Run the updater twice'], 0, '', 5),
      single('A user says Modesty answers nothing. The PC is on Tailscale and `onyx-linux:8010/v1/models` lists `qwen4-35b-a3b`. Which hop do you check next?', ['The PC\'s own Modesty gateway and app', 'The Tailscale network', 'Barbatos on onyx-linux', 'The release share'], 0, '', 5),
      single('`onyx-linux:8010/v1/models` does not answer from any PC. What do you do?', ['Report it to Jeff with what you checked; don\'t restart the server yourself', 'Restart Barbatos', 'Point staff PCs at fenrir', 'Turn on Discord so staff can still work'], 0, '', 5),
      single('In the June 2026 incident, "Test remote" passed but the live connection failed. What did that show?', ['A passing check only proves its own hop; the live path was still broken', 'The network was down', 'The token was wrong', 'Everything was fine'], 0, '', 5),
      multi('Which of these must you NOT do? Select all that apply.', ['Restart services on onyx-linux', 'Change server settings', 'Add users', 'Put a token in a ticket', 'Run the updater on a staff PC', 'Check the Fleet Health board'], [0, 1, 2, 3], '', 5),
      single('Why is binding a service to `0.0.0.0` riskier than to one specific address?', ['`0.0.0.0` listens on every network interface, which can expose it more widely than intended', 'It is slower', 'It disables encryption', 'It only works on Windows'], 0, '', 5),
      tf('Turning on the Discord or Telegram channel moves the model and client data off the firm\'s machines.', false, 'It changes how people reach Modesty; the model and client data stay local. It is Jeff\'s decision either way.', 5),
      long('A new user reports: "Modesty opened, but every request fails." Write the checks you would make, in order, and what each one proves.', 'Full marks: 1) PC on Tailscale and can reach onyx-linux (network); 2) the :8010 door lists qwen4-35b-a3b (door and engine); 3) the PC\'s local Modesty gateway answers its health check (app/gateway); 4) a test prompt in the Accounting scope (end to end), reading the error. Stops and reports to Jeff if the server side fails. Deduct 5 per missing hop; 10 for restarting server services.', 20),
      long('You find a screenshot in a shared ticket that shows a team-wiki token. Describe what you do.', 'Full marks: treat it as compromised; remove or restrict the screenshot without copying the token anywhere else; tell Jeff so the token can be replaced; don\'t paste the token into the report. Deduct 10 if the answer copies the token into a message or ignores it.', 20),
    ]),
  ],
};
