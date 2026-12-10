/* BytePort: admin sign-in screens (first account, sign-in, forgot password, new password) */
(function () {
  'use strict';
  const form = document.getElementById('auth-form');
  if (!form) return;
  const mode = form.dataset.mode;
  let pane = 'login';

  const panes = () => [...form.querySelectorAll('[data-pane]')];
  const active = () => form.querySelector(`[data-pane="${pane}"]`) || form;
  const say = (sel, msg) => { const el = active().querySelector(sel); if (el) el.textContent = msg || ''; };

  // switch between "Sign in" and "Forgot password?" without leaving the page
  form.addEventListener('click', (e) => {
    const to = e.target.closest('[data-to]')?.dataset.to;
    if (!to) return;
    const who = active().querySelector('[name=who]')?.value || '';
    pane = to;
    panes().forEach((p) => {
      p.hidden = p.dataset.pane !== to;
      p.querySelectorAll('input').forEach((i) => { i.disabled = p.hidden; });
    });
    const input = active().querySelector('[name=who]');
    if (input) { if (!input.value) input.value = who; input.focus(); }
    say('[data-err]'); say('[data-ok]');
  });
  panes().forEach((p) => p.querySelectorAll('input').forEach((i) => { i.disabled = p.hidden; }));

  async function post(action, data) {
    const r = await fetch(`api?a=${action}`, { method: 'POST', body: new URLSearchParams(data) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || 'Something went wrong. Try again.');
    return d;
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    say('[data-err]'); say('[data-ok]');
    const btn = active().querySelector('[type=submit]');
    const val = (name) => active().querySelector(`[name=${name}]`)?.value ?? form.querySelector(`[name=${name}]`)?.value ?? '';
    const pw2 = form.querySelector('#pw2');
    if (pw2 && val('password') !== pw2.value) return say('[data-err]', 'The passwords do not match.');
    btn.disabled = true;
    try {
      if (mode === 'setup') {
        await post('setup', { name: val('name'), username: val('username'), email: val('email'), password: val('password') });
        location.reload();
      } else if (mode === 'reset') {
        await post('reset', { token: val('token'), password: val('password') });
        location.replace('./'); // drop the used token from the address bar and history
      } else if (pane === 'forgot') {
        const d = await post('forgot', { who: val('who') });
        say('[data-ok]', d.message);
      } else {
        await post('login', { who: val('who'), password: val('password') });
        location.reload();
      }
    } catch (err) {
      say('[data-err]', err.message);
    } finally { btn.disabled = false; }
  });
})();
