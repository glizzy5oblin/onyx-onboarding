'use strict';
// Replays a scripted solution from seed-src/terminals.js through an Exercise, the same object the browser uses.
// Step forms: 'command' | { cmd: sim => command } | { answer } | { editor: text => text } | { repeat: sim => command|null }
const { Exercise, strip } = require('../public/gitsim');

function solve(cfg, sol) {
  const ex = new Exercise(cfg);
  const transcript = [];
  const note = ({ res }) => transcript.push(strip(res.out || ''));
  const command = (c) => { transcript.push(`$ ${c}`); note(ex.command(c)); };
  for (const step of sol) {
    if (typeof step === 'string') command(step);
    else if (step.cmd) command(step.cmd(ex.sim));
    else if (step.answer) {
      if (!(ex.pending && ex.pending.prompt)) throw new Error(`expected a prompt before answering "${step.answer}"`);
      note(ex.answer(step.answer));
    } else if (step.editor) {
      if (!(ex.pending && ex.pending.editor)) throw new Error('expected an editor to be open');
      note(ex.editorSave(step.editor(ex.pending.editor.text)));
    } else if (step.repeat) { let c, guard = 0; while ((c = step.repeat(ex.sim)) && guard++ < 20) command(c); }
  }
  return { ex, transcript };
}

module.exports = { solve };
