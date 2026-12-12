// "Send to client" dialog: recipients as email chips, what the client may do, and a small preview.
import { h } from '/sign/esign.js';
import { icon } from '/sign/admin/icons.js';

const EMAIL = /^[^\s@<>,;]+@[^\s@<>,;]+\.[^\s@<>,;]+$/;

/** Opens the dialog. send({ to, settings, message }) does the work and throws on failure. */
export function sendDialog(p, send) {
  const opt = { accept: true, comments: true, signature: true, ...(p.settings || {}) };
  const emails = [];
  const err = h('p', { class: 'sd-err', role: 'alert' });

  // ---- Recipients: chips inside the input ----
  const input = h('input', { type: 'email', class: 'sd-input', placeholder: 'Add an email and press Enter', 'aria-label': 'Add a recipient', autocomplete: 'off' });
  const chips = h('div', { class: 'sd-chips', onclick: (e) => { if (e.target === chips) input.focus(); } });
  const label = (e) => e === p.client.email.toLowerCase() ? `${p.client.name}` : null;
  const draw = () => {
    chips.replaceChildren(...emails.map((e, i) => h('span', { class: 'sd-chip', title: e },
      label(e) ? h('strong', {}, label(e)) : null, h('span', {}, e),
      h('button', { type: 'button', class: 'sd-x', 'aria-label': `Remove ${e}`, onclick: () => { emails.splice(i, 1); draw(); input.focus(); } }, icon('x', 14)))), input);
    sendBtn.querySelector('span').textContent = emails.length > 1 ? `Send to ${emails.length} people` : 'Send';
    sendBtn.disabled = !emails.length;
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

  // ---- Preview ----
  const frame = h('iframe', { class: 'sd-frame', title: 'Proposal preview', tabindex: '-1', src: `${p.url}&admin=1&embed=1&mini=1`, loading: 'lazy' });
  const preview = h('div', { class: 'sd-preview', 'aria-hidden': 'true' }, frame);

  const sendBtn = h('button', { class: 'btn sd-send', type: 'button', onclick: async () => {
    if (input.value.trim() && !add(input.value)) return;
    if (!emails.length) { err.textContent = 'Add at least one email address.'; return input.focus(); }
    sendBtn.disabled = true; sendBtn.querySelector('span').textContent = 'Sending…';
    try {
      await send({ to: emails, settings: { accept: opt.accept, comments: opt.comments, signature: opt.accept && opt.signature }, message: note.value.trim() });
      dlg.close();
    } catch (e) { err.textContent = e.message; draw(); }
  } }, h('span', {}, 'Send'), icon('send', 16));

  const close = () => dlg.close();
  const dlg = h('dialog', { class: 'sd', 'aria-labelledby': 'sdTitle' },
    h('div', { class: 'sd-head' },
      h('div', {}, h('h2', { id: 'sdTitle' }, p.sentAt ? 'Resend proposal' : 'Send proposal'), h('p', {}, p.title)),
      h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Close', onclick: close }, icon('x', 18))),
    h('div', { class: 'sd-body' },
      h('label', { class: 'sd-label', for: 'sdTo' }, 'To'), chips, err,
      h('div', { class: 'sd-label' }, 'The client can'),
      h('div', { class: 'sd-opts' }, tComments, tAccept, tSign),
      note,
      h('div', { class: 'sd-label' }, 'Preview'), preview),
    h('div', { class: 'sd-foot' }, h('button', { class: 'btn ghost', type: 'button', onclick: close }, 'Cancel'), sendBtn));
  input.id = 'sdTo';
  dlg.addEventListener('close', () => dlg.remove());
  dlg.addEventListener('click', (e) => { if (e.target === dlg) close(); });
  document.body.append(dlg);
  for (const e of p.recipients || [p.client.email]) if (e && !emails.includes(e.toLowerCase())) emails.push(e.toLowerCase());
  draw(); sync();
  dlg.showModal();
  input.focus();
  return dlg;
}
