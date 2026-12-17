// "Send to client" dialog: recipients as email chips and what the client may do.
import { h } from '/sign/esign.js';
import { icon } from '/sign/admin/icons.js';

const EMAIL = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;

/**
 * The email chip field: type or paste addresses, Enter/comma to add, Backspace to remove.
 * Returns { el, input, err, emails, flush() }. flush() adds whatever is still typed and
 * returns false if it isn't a valid address.
 */
export function emailChips({ initial = [], labelFor = () => null, onChange = () => {}, placeholder = 'Add an email and press Enter' } = {}) {
  const emails = [];
  const err = h('p', { class: 'sd-err', role: 'alert' });
  const input = h('input', { type: 'email', class: 'sd-input', placeholder, 'aria-label': 'Add a recipient', autocomplete: 'off' });
  const chips = h('div', { class: 'sd-chips', onclick: (e) => { if (e.target === chips) input.focus(); } });
  const draw = () => {
    chips.replaceChildren(...emails.map((e, i) => h('span', { class: 'sd-chip', title: e },
      labelFor(e) ? h('strong', {}, labelFor(e)) : null, h('span', {}, e),
      h('button', { type: 'button', class: 'sd-x', 'aria-label': `Remove ${e}`, onclick: () => { emails.splice(i, 1); draw(); input.focus(); } }, icon('x', 14)))), input);
    onChange(emails);
  };
  const add = (raw) => {
    const parts = raw.split(/[\s,;]+/).map((s) => s.trim().replace(/^<|>$/g, '').toLowerCase()).filter(Boolean);
    const bad = parts.filter((s) => !EMAIL.test(s));
    for (const s of parts) if (EMAIL.test(s) && !emails.includes(s)) emails.push(s);
    err.textContent = bad.length ? `"${bad[0]}" isn't a valid email address.` : '';
    input.value = bad.join(', ');
    draw();
    return !bad.length;
  };
  input.addEventListener('keydown', (e) => {
    if ((e.key === 'Enter' || e.key === ',' || e.key === ';' || (e.key === 'Tab' && input.value.trim())) ) {
      if (!input.value.trim()) { if (e.key === 'Enter') e.preventDefault(); return; }
      e.preventDefault(); add(input.value);
    } else if (e.key === 'Backspace' && !input.value && emails.length) { emails.pop(); draw(); }
  });
  input.addEventListener('paste', (e) => { const t = e.clipboardData.getData('text'); if (/[,;\s]/.test(t.trim())) { e.preventDefault(); add(input.value + ' ' + t); } });
  input.addEventListener('blur', () => { if (input.value.trim()) add(input.value); });
  for (const e of initial) if (e && !emails.includes(e.toLowerCase())) emails.push(e.toLowerCase());
  draw();
  return { el: chips, input, err, emails, flush: () => !input.value.trim() || add(input.value) };
}

/**
 * The shared modal shell (the same look as "Send to client").
 * primary: { label, icon, run } where run() does the work and throws to show an error.
 * Returns the open <dialog>; body is any element.
 */
export function sdDialog({ eyebrow = '', title, body, primary, err = h('p', { class: 'sd-err', role: 'alert' }) }) {
  const close = () => dlg.close();
  const btn = h('button', { class: 'btn sd-send', type: 'button' }, h('span', {}, primary.label), primary.icon ? icon(primary.icon, 16) : null);
  btn.addEventListener('click', async () => {
    btn.disabled = true; const was = btn.querySelector('span').textContent; btn.querySelector('span').textContent = primary.busy || 'Saving…';
    try { if ((await primary.run()) !== false) dlg.close(); }
    catch (e) { err.textContent = e.message; }
    btn.disabled = false; btn.querySelector('span').textContent = was;
  });
  const dlg = h('dialog', { class: 'sd', 'aria-label': title },
    h('div', { class: 'sd-head' },
      h('div', {}, eyebrow ? h('p', { class: 'sd-eyebrow' }, eyebrow) : null, h('h2', {}, title)),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Close', onclick: close }, icon('x', 18))),
    h('div', { class: 'sd-body' }, body, err),
    h('div', { class: 'sd-foot' }, h('button', { class: 'btn ghost', type: 'button', onclick: close }, 'Cancel'), btn));
  dlg.primary = btn; dlg.err = err;
  dlg.addEventListener('close', () => dlg.remove());
  dlg.addEventListener('click', (e) => { if (e.target === dlg) close(); });
  // Enter in a one-line field submits.
  dlg.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.matches('input:not(.sd-input)') && !btn.disabled) { e.preventDefault(); btn.click(); } });
  document.body.append(dlg);
  dlg.showModal();
  return dlg;
}

/** Opens the dialog. send({ to, settings, message }) does the work and throws on failure. */
export function sendDialog(p, send) {
  const opt = { accept: true, comments: true, signature: true, ...(p.settings || {}) };
  let sendBtn;
  const chips = emailChips({
    initial: p.recipients || [p.client.email],
    labelFor: (e) => e === p.client.email.toLowerCase() ? `${p.client.name}` : null,
    onChange: (emails) => {
      if (!sendBtn) return;
      sendBtn.querySelector('span').textContent = emails.length > 1 ? `Send to ${emails.length} people` : 'Send';
      sendBtn.disabled = !emails.length;
    },
  });

  // ---- Settings ----
  const toggle = (key, title, desc) => {
    const box = h('input', { type: 'checkbox', class: 'sd-check', onchange: () => { opt[key] = box.checked; sync(); } });
    box.checked = opt[key];
    const row = h('label', { class: 'sd-opt' }, box, h('span', {}, h('strong', {}, title), h('em', {}, desc)));
    row.box = box;
    return row;
  };
  const tComments = toggle('comments', 'Allow comments', 'They can comment on any section and you can reply.');
  const tAccept = toggle('accept', 'Allow acceptance', 'They can accept the proposal from the page.');
  const tSign = toggle('signature', 'Allow signature', 'Accepting creates the MSA and SOW for both of you to e-sign.');
  const sync = () => { tSign.box.disabled = !opt.accept; tSign.box.checked = opt.accept && opt.signature; tSign.classList.toggle('off', !opt.accept); };
  const note = h('textarea', { class: 'sd-note', rows: 2, placeholder: 'Add a note to the email (optional)', 'aria-label': 'Note' });

  chips.input.id = 'sdTo';
  const dlg = sdDialog({
    eyebrow: p.sentAt ? 'Resend proposal' : 'Send proposal', title: p.title, err: chips.err,
    body: h('div', {},
      h('label', { class: 'sd-label', for: 'sdTo' }, 'To'), chips.el,
      h('div', { class: 'sd-label' }, 'The client can'),
      h('div', { class: 'sd-opts' }, tComments, tAccept, tSign),
      note),
    primary: { label: 'Send', icon: 'send', busy: 'Sending…', run: async () => {
      if (!chips.flush()) return false;
      if (!chips.emails.length) { chips.err.textContent = 'Add at least one email address.'; chips.input.focus(); return false; }
      await send({ to: [...chips.emails], settings: { accept: opt.accept, comments: opt.comments, signature: opt.accept && opt.signature }, message: note.value.trim() });
    } },
  });
  sendBtn = dlg.primary;
  chips.onChange?.(chips.emails);
  sendBtn.querySelector('span').textContent = chips.emails.length > 1 ? `Send to ${chips.emails.length} people` : 'Send';
  sendBtn.disabled = !chips.emails.length;
  sync();
  chips.input.focus();
  return dlg;
}
