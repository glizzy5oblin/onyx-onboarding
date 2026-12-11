'use strict';
(function () {
  const csrf = (document.querySelector('meta[name="csrf"]') || {}).content || '';

  // Confirm before destructive or final actions.
  document.addEventListener('click', (e) => {
    const el = e.target.closest('[data-confirm]');
    if (el && el.name === 'final' && el.form) {
      // Warn about unanswered questions before final submission.
      const blank = [...el.form.querySelectorAll('fieldset.question')].filter((fs) => {
        const inputs = [...fs.querySelectorAll('input, textarea, select')];
        return !inputs.some((i) => ((i.type === 'radio' || i.type === 'checkbox') ? i.checked : i.value.trim() !== ''));
      }).length;
      if (blank && !window.confirm(`${blank} question${blank > 1 ? 's are' : ' is'} unanswered. Submit anyway?`)) { e.preventDefault(); return; }
    }
    if (el && !window.confirm(el.getAttribute('data-confirm'))) e.preventDefault();
  });

  // Click a media snippet to select it for copying.
  document.querySelectorAll('input.snippet').forEach((i) => i.addEventListener('focus', () => i.select()));

  // Lesson preview.
  document.querySelectorAll('[data-preview-btn]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const target = document.getElementById(btn.getAttribute('data-preview-btn'));
      const ta = document.querySelector(`textarea[data-preview="${target.id}"]`);
      const body = new URLSearchParams({ md: ta.value, _csrf: csrf });
      const r = await fetch('/admin/preview', { method: 'POST', body, credentials: 'same-origin' });
      target.innerHTML = r.ok ? await r.text() : '<p>Preview failed.</p>';
      if (window.TrainHubTerm) window.TrainHubTerm.mountAll(target, { persist: false });
    });
  });

  // Test taking: autosave and timer.
  const form = document.getElementById('attempt-form');
  if (form) {
    const status = document.getElementById('save-status');
    let dirty = false, submitting = false;
    form.addEventListener('input', () => { dirty = true; });
    form.addEventListener('change', () => { dirty = true; });
    const save = async () => {
      if (!dirty || submitting) return;
      dirty = false;
      try {
        const r = await fetch(form.dataset.save, { method: 'POST', body: new URLSearchParams(new FormData(form)), credentials: 'same-origin' });
        status.textContent = r.ok ? `Saved at ${new Date().toLocaleTimeString()}` : 'Could not save. Check your connection.';
      } catch { status.textContent = 'Could not save. Check your connection.'; dirty = true; }
    };
    setInterval(save, 20000);
    form.addEventListener('submit', () => { submitting = true; });
    window.addEventListener('beforeunload', (e) => { if (dirty && !submitting) { e.preventDefault(); e.returnValue = ''; } });

    const timer = document.querySelector('.timer');
    if (timer) {
      const end = new Date(timer.dataset.deadline).getTime();
      const out = timer.querySelector('strong');
      const tick = () => {
        const left = Math.max(0, end - Date.now());
        const m = Math.floor(left / 60000), s = Math.floor((left % 60000) / 1000);
        out.textContent = `${m}:${String(s).padStart(2, '0')}`;
        if (left < 5 * 60000) timer.classList.add('low');
        if (left === 0 && !submitting) {
          submitting = true;
          out.textContent = 'time is up, submitting…';
          const btn = form.querySelector('button[type="submit"]');
          btn.removeAttribute('data-confirm');
          HTMLFormElement.prototype.submit.call(form);
        }
      };
      tick();
      setInterval(tick, 1000);
    }
  }
})();
