// Dashboard screens for proposals: the editor (new or edit) and the detail view.
import { h } from '/sign/esign.js';
import { datePicker } from '/sign/admin/datepicker.js';
import { TEMPLATES } from '/sign/admin/templates.js';

let ctx; // { app, copy, pw: () => string, home, countersign }
export const initProposals = (c) => (ctx = c);

const papi = async (path, opts = {}) => {
  const res = await fetch(`/api/proposals/${path}`, {
    ...opts, headers: { 'Content-Type': 'application/json', ...(opts.headers || {}), Authorization: `Bearer ${ctx.pw()}` },
  });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(out.error || `Request failed (${res.status})`);
  return out;
};
const money = (n, c = 'USD') => new Intl.NumberFormat('en-US', { style: 'currency', currency: c, maximumFractionDigits: Number.isInteger(n) ? 0 : 2 }).format(n || 0);
const when = (s) => new Date(s).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
export const statusLabel = (p) => p.status === 'accepted' ? `Accepted ${new Date(p.acceptedAt).toLocaleDateString()}` : p.status === 'sent' ? 'Sent, awaiting' : 'Draft, not sent';
/** Opens the MSA + SOW this proposal would produce, as a PDF in a new tab. */
async function previewAgreement(id, btn) {
  const win = window.open('about:blank', '_blank');
  if (btn) btn.disabled = true;
  try {
    const res = await fetch(`/api/proposals/agreement?id=${id}`, { headers: { Authorization: `Bearer ${ctx.pw()}` } });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Request failed (${res.status})`);
    const url = URL.createObjectURL(await res.blob());
    if (win) win.location = url; else location.href = url;
  } catch (e) { win?.close(); alert(e.message); }
  finally { if (btn) btn.disabled = false; }
}
const back = () => h('a', { class: 'back', href: '#' }, '← Dashboard');

// ---------- Editor ----------
export async function proposalEditor(id, preset, presetId = '') {
  ctx.app.replaceChildren(h('p', { class: 'muted' }, 'Loading…'));
  let p = { title: '', subtitle: '', client: {}, intro: '', sections: [{ id: 's1', heading: 'Goals', body: '' }, { id: 's2', heading: 'Scope of work', body: '' }],
    timeline: [{ phase: '', duration: '', detail: '' }], pricing: { currency: 'USD', items: [{ item: '', detail: '', amount: '' }], terms: '50% due on signing, before work begins. 50% due on delivery of the final deliverables.' }, validUntil: '',
    agreement: { revisions: 2, hourlyRate: 150, outOfScope: 'Front-end or back-end development, copywriting, brand identity or logo work, and ongoing support after handoff.', clientInputs: '', specificTerms: '' } };
  if (id) { try { p = await papi(`get?id=${id}`, { headers: {} }); } catch (e) { return ctx.app.replaceChildren(h('div', { class: 'msg err' }, e.message)); } }
  else if (preset) p = preset;

  const input = (value, attrs = {}) => h('input', { type: 'text', value: value ?? '', ...attrs });
  const area = (value, rows = 4, attrs = {}) => { const t = h('textarea', { rows, ...attrs }); t.value = value ?? ''; return t; };
  const field = (label, el, hint) => h('label', { class: 'f' }, label, el, hint ? h('span', { class: 'small' }, hint) : null);

  // Ghost fields: text that looks like the document, with a label for screen readers.
  const ghost = (value, cls, attrs) => input(value, { class: `ghost ${cls}`, ...attrs });
  const autogrow = (t) => { const fit = () => { t.style.height = 'auto'; t.style.height = `${t.scrollHeight}px`; }; t.addEventListener('input', fit); requestAnimationFrame(fit); return t; };
  const title = ghost(p.title, 'g-title', { placeholder: 'Proposal title', 'aria-label': 'Title' });
  const subtitle = ghost(p.subtitle, 'g-sub', { placeholder: 'One line on what this is', 'aria-label': 'Summary' });
  const cName = ghost(p.client.name, 'g-name', { autocomplete: 'off', placeholder: 'Client name', 'aria-label': 'Client name' });
  const cEmail = ghost(p.client.email, 'g-meta', { type: 'email', autocomplete: 'off', placeholder: 'client@company.com', 'aria-label': 'Client email' });
  const cCompany = ghost(p.client.company, 'g-meta', { placeholder: 'Company', 'aria-label': 'Company' });
  const fitEmail = () => { cEmail.size = Math.max((cEmail.value || cEmail.placeholder).length, 4); };
  cEmail.addEventListener('input', fitEmail); fitEmail();
  const cTitle = input(p.client.title, { placeholder: 'Founder' });
  const cLegal = input(p.client.legalName, { placeholder: 'Company LLC' });
  const cEntity = input(p.client.entity, { placeholder: 'a Texas limited liability company' });
  const cAddress = input(p.client.address, { placeholder: 'Street, City, State ZIP' });
  const ag = p.agreement || {};
  const aRev = input(ag.revisions ?? 2, { type: 'number', min: 0, max: 10, inputmode: 'numeric' });
  const aRate = input(ag.hourlyRate ?? 150, { type: 'number', min: 1, inputmode: 'numeric' });
  const aOut = area(ag.outOfScope, 2, { placeholder: 'Development, copywriting, ongoing support…' });
  const aInputs = area(ag.clientInputs, 2, { placeholder: 'Brand assets, product access, availability for a kickoff call and timely feedback.' });
  const aTerms = area(ag.specificTerms, 2, { placeholder: 'Optional. Anything that overrides the MSA for this project only, stated expressly.' });
  const intro = autogrow(area(p.intro, 3, { class: 'ghost g-body', placeholder: 'Overview: the opportunity, in a short paragraph or two.', 'aria-label': 'Overview' }));
  const valid = datePicker(p.validUntil || '', { placeholder: 'No expiry date' });
  const terms = area(p.pricing.terms, 2);

  // Repeating rows
  const list = (rows, make, addLabel) => {
    const wrap = h('div', { class: 'rows' });
    const add = (r) => {
      const row = make(r);
      const del = h('button', { class: 'btn ghost sm row-x', type: 'button', title: 'Remove', onclick: () => { row.remove(); recalc(); } }, '✕');
      row.append(del);
      wrap.append(row);
    };
    rows.forEach(add);
    return { el: h('div', {}, wrap, h('button', { class: 'btn ghost sm', type: 'button', onclick: () => add({}) }, addLabel)), wrap };
  };
  let n = p.sections.length;
  const sections = list(p.sections, (s) => h('div', { class: 'row-block section-row', 'data-id': s.id || `s${++n}` },
    input(s.heading, { class: 'r-heading', placeholder: 'Section heading' }),
    area(s.body, 4, { class: 'r-body', placeholder: 'Text. Start lines with "- " for bullets, **bold** for emphasis.' })), '+ Add section');
  const timeline = list(p.timeline, (r) => h('div', { class: 'row-grid t-row' },
    input(r.phase, { placeholder: 'Phase' }), input(r.duration, { placeholder: '2 weeks' }), input(r.detail, { placeholder: 'Details' })), '+ Add phase');
  const totalEl = h('strong', {});
  const pricing = list(p.pricing.items, (r) => h('div', { class: 'row-grid p-row' },
    input(r.item, { placeholder: 'Item' }), input(r.detail, { placeholder: 'Details' }),
    input(r.amount, { inputmode: 'decimal', placeholder: '0', class: 'amt', oninput: () => recalc() })), '+ Add line item');
  function recalc() {
    const sum = [...pricing.wrap.querySelectorAll('.amt')].reduce((s, i) => s + (Number(i.value.replace(/[$,\s]/g, '')) || 0), 0);
    totalEl.textContent = money(sum);
  }
  recalc();

  const collect = () => ({
    title: title.value, subtitle: subtitle.value, intro: intro.value, validUntil: valid.value,
    client: { name: cName.value, email: cEmail.value, company: cCompany.value, title: cTitle.value, legalName: cLegal.value, entity: cEntity.value, address: cAddress.value },
    agreement: { revisions: aRev.value, hourlyRate: aRate.value, outOfScope: aOut.value, clientInputs: aInputs.value, specificTerms: aTerms.value },
    sections: [...sections.wrap.children].map((r) => ({ id: r.dataset.id, heading: r.querySelector('.r-heading').value, body: r.querySelector('.r-body').value })),
    timeline: [...timeline.wrap.children].map((r) => { const [a, b, c] = r.querySelectorAll('input'); return { phase: a.value, duration: b.value, detail: c.value }; }),
    pricing: { currency: 'USD', terms: terms.value,
      items: [...pricing.wrap.children].map((r) => { const [a, b, c] = r.querySelectorAll('input'); return { item: a.value, detail: b.value, amount: Number(c.value.replace(/[$,\s]/g, '')) || 0 }; }) },
  });

  const status = h('div');
  const saveBtn = h('button', { class: 'btn ghost', type: 'button', onclick: () => save('draft') }, id ? 'Save changes' : 'Save draft');
  const previewBtn = h('button', { class: 'btn ghost', type: 'button', onclick: () => save('preview') }, 'Save and preview');
  const sendBtn = h('button', { class: 'btn', type: 'button', onclick: () => save('send') }, p.status === 'sent' ? 'Save and resend' : 'Save and send');
  async function save(mode) {
    status.replaceChildren();
    const data = collect();
    if (mode === 'send' && !confirm(`Email this proposal to ${data.client.email || 'the client'}?`)) return;
    const preview = mode === 'preview' ? window.open('about:blank', '_blank') : null;
    [saveBtn, previewBtn, sendBtn].forEach((b) => (b.disabled = true));
    try {
      const out = await papi('save', { method: 'POST', body: JSON.stringify({ id, proposal: data }) });
      id = out.id;
      if (mode === 'send') await papi('send', { method: 'POST', body: JSON.stringify({ id }) });
      if (preview) preview.location = out.url + '&admin=1';
      location.hash = `#proposal/${id}`;
    } catch (e) {
      preview?.close();
      status.replaceChildren(h('div', { class: 'msg err' }, e.message));
      [saveBtn, previewBtn, sendBtn].forEach((b) => (b.disabled = false));
    }
  }

  // New proposals can start from a template. Client details carry over; everything else is replaced.
  const useTemplate = (tpl) => {
    const cur = collect();
    const typed = cur.title || cur.intro || cur.sections.some((x) => x.body);
    if (typed && !confirm(`Replace what you've written with the "${tpl.name}" template? Client details stay.`)) return;
    proposalEditor(undefined, {
      title: tpl.title, subtitle: tpl.subtitle, intro: tpl.intro, client: cur.client, validUntil: cur.validUntil,
      sections: tpl.sections.map((x, k) => ({ id: `s${k + 1}`, ...x })),
      timeline: tpl.timeline.map((x) => ({ ...x })),
      pricing: { currency: 'USD', items: tpl.items.map((x) => ({ ...x, amount: '' })), terms: cur.pricing.terms },
      agreement: { ...cur.agreement, outOfScope: tpl.outOfScope },
    }, tpl.id);
  };
  const templates = id ? null : h('div', { class: 'tpl-strip' },
    h('span', { class: 'tpl-label' }, 'Start from a template'),
    h('div', { class: 'tpl-list' }, TEMPLATES.map((tpl) => h('button', { type: 'button', class: `tpl${presetId === tpl.id ? ' on' : ''}`, onclick: () => useTemplate(tpl) },
      h('strong', {}, tpl.name), h('span', {}, tpl.blurb)))));

  const part = (label, ...kids) => h('section', { class: 'sheet-part' }, label ? h('h2', { class: 'part-label' }, label) : null, ...kids);
  ctx.app.replaceChildren(h('div', { class: 'p-edit' },
    back(),
    h('h1', { class: 'p-edit-title' }, id ? 'Edit proposal' : 'New proposal'),
    p.status === 'sent' ? h('p', { class: 'muted' }, 'This proposal has been sent. Saving logs your changes in its activity, so the client can see what changed.') : null,
    templates,
    h('div', { class: 'sheet' },
      part('Client',
        cName,
        h('div', { class: 'g-row' }, cEmail, h('span', { class: 'g-dot', 'aria-hidden': 'true' }, '·'), cCompany),
        h('details', { class: 'more', open: !!(p.client.legalName || p.client.title || p.client.address) },
          h('summary', {}, 'Details for the agreement'),
          h('p', { class: 'small', style: 'margin:4px 0 10px' }, 'Filled into the MSA and the signature block. Leave blank to use the company name.'),
          h('div', { class: 'grid2' }, field('Signer title', cTitle), field('Legal name', cLegal), field('Entity', cEntity, 'Reads "Company LLC, a Texas limited liability company".'), field('Address', cAddress)))),
      part('Proposal',
        title, subtitle, intro,
        h('div', { class: 'g-valid' }, h('span', { class: 'small' }, 'Valid until'), valid.el)),
      part('Sections', sections.el),
      part('Timeline', h('div', { class: 'row-grid t-row row-head' }, h('span', {}, 'Phase'), h('span', {}, 'Duration'), h('span', {}, 'Details')), timeline.el),
      part('Investment',
        h('div', { class: 'row-grid p-row row-head' }, h('span', {}, 'Item'), h('span', {}, 'Details'), h('span', {}, 'Amount (USD)')), pricing.el,
        h('p', { class: 'p-total' }, 'Total ', totalEl),
        field('Payment terms', terms)),
      part('Agreement',
        h('p', { class: 'small', style: 'margin:-4px 0 12px' }, 'When the client accepts, this proposal becomes Exhibit A (Statement of Work) to your Master Services Agreement.'),
        h('div', { class: 'grid2' }, field('Revision rounds', aRev, 'Per deliverable.'), field('Hourly rate (USD)', aRate, 'For out-of-scope work.')),
        field('Out of scope', aOut), field('Client will provide', aInputs), field('Project-specific terms', aTerms))),
    h('div', { class: 'p-actions' }, status, saveBtn, previewBtn, sendBtn)));
  (id || preset ? title : cName).focus();
}

// ---------- Detail ----------
export async function proposalDetail(id) {
  ctx.app.replaceChildren(h('p', { class: 'muted' }, 'Loading…'));
  let p;
  try { p = await papi(`get?id=${id}`, { headers: {} }); } catch (e) { return ctx.app.replaceChildren(back(), h('div', { class: 'msg err' }, e.message)); }
  const total = p.pricing.items.reduce((s, i) => s + i.amount, 0);
  const views = p.activity.filter((a) => a.kind === 'viewed');
  const msg = h('div');

  const actions = h('div', { class: 'row-actions', style: 'justify-content:flex-start' },
    h('a', { class: 'btn', href: p.url + '&admin=1', target: '_blank', rel: 'noopener' }, 'Open proposal'),
    p.status !== 'accepted' ? h('a', { class: 'btn ghost', href: `#proposal/${id}/edit` }, 'Edit') : null,
    p.status !== 'accepted' ? h('button', { class: 'btn ghost', type: 'button', onclick: async (e) => {
      if (!confirm(`Email the proposal to ${p.client.email}?`)) return;
      e.target.disabled = true;
      try { await papi('send', { method: 'POST', body: JSON.stringify({ id }) }); proposalDetail(id); }
      catch (err) { msg.replaceChildren(h('div', { class: 'msg err' }, err.message)); e.target.disabled = false; }
    } }, p.sentAt ? 'Resend' : 'Send to client') : null,
    h('button', { class: 'btn ghost', type: 'button', onclick: (e) => ctx.copy(p.url, e.target) }, 'Copy client link'),
    p.status !== 'accepted' ? h('button', { class: 'btn ghost', type: 'button', onclick: (e) => previewAgreement(id, e.target) }, 'Preview agreement') : null,
    h('button', { class: 'btn ghost', type: 'button', title: 'Delete', onclick: async () => {
      if (!confirm(`Delete "${p.title}"? This can't be undone.`)) return;
      await papi('delete', { method: 'POST', body: JSON.stringify({ id }) }); location.hash = '';
    } }, 'Delete'));

  const stat = (label, value, sub) => h('div', { class: 'stat' }, h('span', {}, label), h('strong', {}, value), sub ? h('em', {}, sub) : null);
  const signCard = p.signDoc ? h('div', { class: 'card' }, h('h2', {}, 'Agreement'),
    h('p', { class: 'muted', style: 'margin-bottom:10px' }, p.signDoc.title),
    h('div', { class: 'row-actions', style: 'justify-content:flex-start' },
      p.signDoc.status === 'draft' ? h('button', { class: 'btn', type: 'button', onclick: () => ctx.countersign(p.signDoc) }, 'Add your signature and send')
        : p.signDoc.status === 'completed' ? h('a', { class: 'btn', href: `/api/esign/pdf?d=${p.signDoc.id}&t=${p.signDoc.token}&download=1` }, 'Signed PDF')
        : h('span', { class: 'pill' }, p.signDoc.emailedAt ? `Sent for signature ${new Date(p.signDoc.emailedAt).toLocaleDateString()}` : 'Ready to send'),
      h('a', { class: 'btn ghost', href: `/api/esign/pdf?d=${p.signDoc.id}&t=${p.signDoc.token}`, target: '_blank', rel: 'noopener' }, 'View PDF'))) : null;

  const byPart = {};
  for (const c of p.comments) (byPart[c.section] ||= []).push(c);
  const partName = (k) => ({ intro: 'Overview', timeline: 'Timeline', pricing: 'Investment', general: 'General' })[k] || p.sections.find((s) => s.id === k)?.heading || k;

  ctx.app.replaceChildren(h('div', { class: 'p-detail' },
    back(),
    h('div', { class: 'p-head' },
      h('div', {}, h('span', { class: `pill ${p.status === 'accepted' ? 'completed' : ''}` }, statusLabel(p)),
        h('h1', {}, p.title),
        h('p', { class: 'muted' }, `${p.client.company || p.client.name} · ${p.client.name} · ${p.client.email}`))),
    actions, msg,
    h('div', { class: 'stats' },
      stat('Investment', money(total, p.pricing.currency)),
      stat('Sent', p.sentAt ? when(p.sentAt) : 'Not yet'),
      stat('Views', String(views.length), views[0] ? `Last ${when(views[0].at)}` : null),
      stat('Comments', String(p.comments.length)),
      p.validUntil ? stat('Valid until', new Date(p.validUntil + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })) : null),
    h('div', { class: 'p-cols' },
      h('div', {},
        signCard,
        h('div', { class: 'card' }, h('h2', {}, 'Comments'),
          p.comments.length ? Object.entries(byPart).map(([k, cs]) => h('div', { class: 'c-group' }, h('h3', {}, partName(k)),
            cs.map((c) => h('div', { class: `c-line ${c.author}` }, h('strong', {}, c.name), h('span', { class: 'small' }, ` · ${when(c.at)}`), h('p', {}, c.text)))))
            : h('p', { class: 'muted', style: 'margin:0' }, 'No comments yet.'),
          p.comments.length ? h('a', { class: 'small', href: p.url + '&admin=1', target: '_blank', rel: 'noopener', style: 'display:inline-block;margin-top:8px;color:var(--ink)' }, 'Reply on the proposal →') : null)),
      h('div', { class: 'card' }, h('h2', {}, 'Activity'),
        h('ol', { class: 'act-list' }, p.activity.map((a) => h('li', { class: `act-item k-${a.kind}` }, h('span', { class: 'act-dot' }),
          h('div', {}, h('p', { class: 'act-label' }, a.label), a.detail ? h('p', { class: 'act-detail' }, a.detail) : null, h('time', {}, when(a.at))))))))));
}

/** The dashboard's proposals table; each row opens its detail view. */
/** Proposal summaries for the dashboard list. */
export const listProposals = () => papi('list', { headers: {} });
