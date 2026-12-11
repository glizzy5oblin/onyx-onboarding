'use strict';
// Rendering of questions: the learner's form, and the review view (results and grading).
const { esc, attr, md, mdInline, terminalWidget } = require('./render');
const { J, labConfig } = require('./logic');

const TYPE_LABELS = {
  single: 'Multiple choice (one answer)',
  multi: 'Multiple choice (all that apply)',
  truefalse: 'True or false',
  short: 'Short answer (auto-graded)',
  numeric: 'Number (auto-graded)',
  order: 'Put in order',
  long: 'Written answer (mentor graded)',
  terminal: 'Practice terminal lab (auto-graded)',
};

// lab (terminal questions in a live attempt): { saveUrl, state, notice } so the lab is saved on the server.
function questionInput(qq, response, perms, lab) {
  const name = `q_${qq.id}`;
  const opts = J(qq.options_json, []);
  const order = perms && perms[qq.id] ? perms[qq.id] : opts.map((_, i) => i);
  switch (qq.type) {
    case 'single':
      return order.map((i) => `<label class="opt"><input type="radio" name="${name}" value="${i}" ${response === i ? 'checked' : ''}> <span>${md(opts[i])}</span></label>`).join('');
    case 'multi':
      return `<p class="hint">Select all that apply.</p>` + order.map((i) => `<label class="opt"><input type="checkbox" name="${name}" value="${i}" ${Array.isArray(response) && response.includes(i) ? 'checked' : ''}> <span>${md(opts[i])}</span></label>`).join('');
    case 'truefalse':
      return ['true', 'false'].map((v) => `<label class="opt"><input type="radio" name="${name}" value="${v}" ${String(response) === v ? 'checked' : ''}> ${v === 'true' ? 'True' : 'False'}</label>`).join('');
    case 'short':
      return `<input type="text" name="${name}" value="${attr(response ?? '')}" autocomplete="off" spellcheck="false" class="wide">`;
    case 'numeric':
      return `<input type="text" inputmode="decimal" name="${name}" value="${attr(response ?? '')}" autocomplete="off">`;
    case 'order': {
      // response is the learner's sequence of original indices; show rank per displayed item
      const n = order.length;
      const rankOf = (orig) => (Array.isArray(response) ? response.indexOf(orig) + 1 : 0);
      return `<p class="hint">Number the items from 1 (first) to ${n} (last).</p>` + order.map((orig, k) =>
        `<label class="opt order"><select name="${name}_${k}"><option value="">–</option>${[...Array(n).keys()].map((r) => `<option value="${r + 1}" ${rankOf(orig) === r + 1 ? 'selected' : ''}>${r + 1}</option>`).join('')}</select> <span>${md(opts[orig])}</span></label>`).join('');
    }
    case 'terminal': {
      const cfg = labConfig(qq);
      if (!cfg || !cfg.tasks.length) return '<p class="flash err">This question\'s lab is not set up yet.</p>';
      const extra = lab ? { 'lab-save': lab.saveUrl, 'lab-state': JSON.stringify(lab.state || null) } : {};
      return `${lab && lab.notice ? lab.notice : ''}${terminalWidget(cfg, { extra, hints: false })}`;
    }
    default:
      return `<textarea name="${name}" rows="8" class="wide" spellcheck="false">${esc(response ?? '')}</textarea>`;
  }
}

// The inputs of a terminal lab, as a readable transcript.
function labTranscript(log) {
  return (log || []).map((ev) => (typeof ev.c === 'string' ? `$ ${ev.c}` : typeof ev.a === 'string' ? `  (answered) ${ev.a}`
    : ev.k ? '  (cancelled the question)' : typeof ev.e === 'string' ? `  (saved the file in the editor, ${ev.e.split('\n').length} lines)` : ev.n ? '  (closed the editor)' : '')).join('\n');
}

function describeResponse(qq, response) {
  const opts = J(qq.options_json, []);
  if (response === null || response === undefined || (Array.isArray(response) && !response.length)) return '<em class="muted">No answer</em>';
  switch (qq.type) {
    case 'terminal': {
      const log = response.log || [];
      return `<strong>${esc(response.done)} of ${esc(response.total)} tasks finished</strong>${response.expired ? ' <span class="muted">(earlier lab work had expired after a week)</span>' : ''}
        ${log.length ? `<details class="lab-log"><summary>Everything typed in the lab (${log.length} input${log.length === 1 ? '' : 's'})</summary><pre class="answer">${esc(labTranscript(log))}</pre></details>` : '<span class="muted">· nothing was typed</span>'}`;
    }
    case 'single': return md(opts[response] ?? '?');
    case 'multi': return '<ul>' + response.map((i) => `<li>${md(opts[i] ?? '?')}</li>`).join('') + '</ul>';
    case 'truefalse': return response ? 'True' : 'False';
    case 'order': return '<ol>' + response.map((i) => `<li>${md(opts[i] ?? '?')}</li>`).join('') + '</ol>';
    case 'long': return `<pre class="answer">${esc(response)}</pre>`;
    default: return `<code>${esc(response)}</code>`;
  }
}

function describeCorrect(qq) {
  const opts = J(qq.options_json, []);
  const ans = J(qq.answer_json, null);
  switch (qq.type) {
    case 'single': return md(opts[ans] ?? '?');
    case 'multi': return '<ul>' + (ans || []).map((i) => `<li>${md(opts[i] ?? '?')}</li>`).join('') + '</ul>';
    case 'truefalse': return ans ? 'True' : 'False';
    case 'order': return '<ol>' + opts.map((o) => `<li>${md(o)}</li>`).join('') + '</ol>';
    case 'short': return (ans && ans.accepted || []).map((a) => `<code>${esc(a)}</code>`).join(' or ') + (ans && ans.regex ? ' <span class="muted">(pattern)</span>' : '');
    case 'numeric': return ans ? `${esc(ans.value)}${ans.tolerance ? ` ± ${esc(ans.tolerance)}` : ''}` : '';
    case 'terminal': { const cfg = labConfig(qq); return cfg ? '<ol>' + cfg.tasks.map((t) => `<li>${mdInline(t.text)}</li>`).join('') + '</ol>' : ''; }
    default: return '<em class="muted">Graded by a mentor</em>';
  }
}

module.exports = { TYPE_LABELS, questionInput, describeResponse, describeCorrect, labTranscript };
