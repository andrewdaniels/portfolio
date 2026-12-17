// Dashboard screens for proposals: the editor (new or edit) and the detail view.
import { h } from '/sign/esign.js';
import { datePicker } from '/sign/admin/datepicker.js';
import { TEMPLATES } from '/sign/admin/templates.js';
import { setFocus, pill } from '/sign/admin/focus.js';
import { sendDialog } from '/sign/admin/send-dialog.js';
import { icon } from '/sign/admin/icons.js';
import { pickCaseStudies } from '/sign/admin/case-picker.js';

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
// ---------- Templates ----------
// Andrew's templates are saved on the server. Until he edits one, the defaults in templates.js are used.
let tplCache = null;
export async function loadTemplates() {
  if (!tplCache) {
    const out = await papi('templates', { headers: {} });
    tplCache = out.templates || TEMPLATES.map((t) => structuredClone(t));
  }
  return tplCache;
}
async function storeTemplates(list) {
  const out = await papi('templates', { method: 'POST', body: JSON.stringify({ templates: list }) });
  tplCache = out.templates;
  return tplCache;
}
const tplId = () => `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
/** The template-worthy parts of a proposal: no client, no dates, no prices. */
const toTemplate = (d) => ({
  title: d.title, subtitle: d.subtitle, intro: d.intro,
  sections: d.sections.map(({ heading, body }) => ({ heading, body })).filter((x) => x.heading || x.body),
  timeline: d.timeline.filter((r) => r.phase), items: d.pricing.items.filter((i) => i.item).map(({ item, detail }) => ({ item, detail })),
  terms: d.pricing.terms, outOfScope: d.agreement.outOfScope, caseStudies: d.caseStudies,
});

/** Shrinks an image to at most 2400px on its long side and uploads it. Returns its URL. */
async function uploadImage(f) {
  let blob = f;
  if (f.type !== 'image/gif') {
    try {
      const bmp = await createImageBitmap(f);
      const k = Math.min(1, 2400 / Math.max(bmp.width, bmp.height));
      const c = Object.assign(document.createElement('canvas'), { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) });
      c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
      const as = (type, q) => new Promise((r) => c.toBlob(r, type, q));
      let out = await as('image/webp', 0.86);
      if (!out || out.type !== 'image/webp') out = await as('image/jpeg', 0.88); // Safari can't encode WebP
      if (out && out.size < f.size * 1.2) blob = out;
    } catch { /* upload the original */ }
  }
  const res = await fetch('/api/proposals/upload', { method: 'POST', headers: { 'Content-Type': blob.type, Authorization: `Bearer ${ctx.pw()}` }, body: blob });
  const out = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(out.error || `Upload failed (${res.status})`);
  return out.url;
}
const money = (n, c = 'USD') => new Intl.NumberFormat('en-US', { style: 'currency', currency: c, maximumFractionDigits: Number.isInteger(n) ? 0 : 2 }).format(n || 0);
const when = (s) => new Date(s).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
// Drafts created by the site's inquiry form read as new inquiries until they're sent.
const isInquiry = (p) => p.status === 'draft' && p.source === 'inquiry';
export const proposalTone = (p) => p.status === 'accepted' ? 'ok' : p.status === 'sent' ? 'info' : isInquiry(p) ? 'warn' : 'neutral';
export const statusLabel = (p) => p.status === 'accepted' ? `Accepted ${new Date(p.acceptedAt).toLocaleDateString()}` : p.status === 'sent' ? 'Sent, awaiting' : isInquiry(p) ? 'New inquiry' : 'Draft, not sent';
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

// ---------- Editor ----------
export async function proposalEditor(id, preset, presetId = '', tplEdit = null) {
  ctx.app.replaceChildren(h('p', { class: 'muted' }, 'Loading…'));
  const isTpl = !!tplEdit; // editing a template itself, not a proposal
  let p = { title: '', subtitle: '', client: {}, intro: '', sections: [{ id: 's1', heading: 'Goals', body: '' }, { id: 's2', heading: 'Scope of work', body: '' }],
    timeline: [{ phase: '', duration: '', detail: '' }], pricing: { currency: 'USD', items: [{ item: '', detail: '', amount: '' }], terms: '50% due on signing, before work begins. 50% due on delivery of the final deliverables.' }, validUntil: '',
    agreement: { revisions: 2, hourlyRate: 150, outOfScope: 'Front-end or back-end development, copywriting, brand identity or logo work, and ongoing support after handoff.', clientInputs: '', specificTerms: '' } };
  if (id) { try { p = await papi(`get?id=${id}`, { headers: {} }); } catch (e) { return ctx.app.replaceChildren(h('div', { class: 'msg err' }, e.message)); } }
  else if (preset) p = preset;
  let templates = [];
  try { templates = await loadTemplates(); } catch { templates = TEMPLATES; }
  // The template this proposal came from, so it can be updated from here.
  const fromId = p.templateId || presetId;
  const fromTpl = isTpl ? null : templates.find((t) => t.id === fromId);

  const input = (value, attrs = {}) => h('input', { type: 'text', value: value ?? '', ...attrs });
  const area = (value, rows = 4, attrs = {}) => { const t = h('textarea', { rows, ...attrs }); t.value = value ?? ''; return t; };
  const field = (label, el, hint) => h('label', { class: 'f' }, label, el, hint ? h('span', { class: 'small' }, hint) : null);

  // Ghost fields: text that looks like the document, with a label for screen readers.
  const ghost = (value, cls, attrs) => input(value, { class: `ghost ${cls}`, ...attrs });
  // Text areas grow with their text, so everything is visible without scrolling inside a box.
  const fits = new Set();
  const autogrow = (t) => {
    const fit = () => { if (!t.isConnected) return fits.delete(fit); t.style.height = 'auto'; t.style.height = `${t.scrollHeight + t.offsetHeight - t.clientHeight}px`; };
    t.classList.add('grow'); t.addEventListener('input', fit); fits.add(fit); requestAnimationFrame(fit); return t;
  };
  window.addEventListener('resize', () => fits.forEach((f) => f()));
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
  const aOut = autogrow(area(ag.outOfScope, 2, { placeholder: 'Development, copywriting, ongoing support…' }));
  const aInputs = autogrow(area(ag.clientInputs, 2, { placeholder: 'Brand assets, product access, availability for a kickoff call and timely feedback.' }));
  const aTerms = autogrow(area(ag.specificTerms, 2, { placeholder: 'Optional. Anything that overrides the MSA for this project only, stated expressly.' }));
  const intro = autogrow(area(p.intro, 3, { class: 'ghost g-body', placeholder: 'Overview: the opportunity, in a short paragraph or two.', 'aria-label': 'Overview' }));
  const valid = datePicker(p.validUntil || '', { placeholder: 'No expiry date' });
  const terms = autogrow(area(p.pricing.terms, 2));

  // Repeating rows
  const list = (rows, make, addLabel, opts = {}) => {
    const wrap = h('div', { class: `rows${opts.sortable ? ' sortable' : ''}` });
    const add = (r, focus) => {
      const row = make(r);
      const del = opts.sortable
        ? h('button', { class: 'row-tool row-x', type: 'button', title: `Remove ${opts.noun || 'section'}`, 'aria-label': `Remove ${opts.noun || 'section'}`, onclick: () => { row.remove(); recalc(); } }, icon('trash', 16))
        : h('button', { class: 'btn ghost sm row-x', type: 'button', title: 'Remove', onclick: () => { row.remove(); recalc(); } }, '✕');
      if (opts.sortable) row.prepend(h('button', { class: 'row-tool drag', type: 'button', title: 'Drag to reorder', 'aria-label': `Move ${opts.noun || 'section'}. Use the up and down arrow keys.` }, icon('grip', 16)));
      row.append(del);
      wrap.append(row);
      if (focus) row.querySelector('input, textarea')?.focus();
    };
    rows.forEach((r) => add(r));
    if (opts.sortable) sortable(wrap);
    return { el: h('div', {}, wrap, h('div', { class: 'row-adds' }, h('button', { class: 'btn ghost sm', type: 'button', onclick: () => add({}, true) }, addLabel))), wrap, add };
  };
  let n = p.sections.length;
  const sections = list(p.sections, (s) => h('div', { class: 'section-row', 'data-id': s.id || `s${++n}` },
    input(s.heading, { class: 'ghost g-h r-heading', placeholder: 'Section heading', 'aria-label': 'Section heading' }),
    autogrow(area(s.body, 1, { class: 'ghost g-body r-body', placeholder: 'Text. Start lines with "- " for bullets, **bold** for emphasis.', 'aria-label': 'Section text' }))), '+ Add section', { sortable: true });
  const timeline = list(p.timeline, (r) => h('div', { class: 'row-grid t-row' },
    input(r.phase, { placeholder: 'Phase' }), input(r.duration, { placeholder: '2 weeks' }), input(r.detail, { placeholder: 'Details' })), '+ Add phase');
  const totalEl = h('strong', {});
  const pricing = list(p.pricing.items, (r) => h('div', { class: 'row-grid p-row' },
    input(r.item, { placeholder: 'Item' }), input(r.detail, { placeholder: 'Details' }),
    input(r.amount, { inputmode: 'decimal', placeholder: '0', class: 'amt', oninput: () => recalc() })), '+ Add line item');
  // Selected work: case studies appended to the proposal. Each is a title, up to three
  // sentences and up to four images, from the portfolio or uploaded here.
  const sentenceCount = (t) => { t = t.trim(); return t ? (t.match(/[.!?]+(?=\s|$)/g) || []).length + (/[.!?]$/.test(t) ? 0 : 1) : 0; };
  const csRow = (c) => {
    const imgs = [...(c.images || [])];
    let busy = 0;
    const grid = h('div', { class: 'cs-imgs' });
    const note = h('p', { class: 'cs-note', 'aria-live': 'polite' });
    const desc = autogrow(area(c.description, 1, { class: 'ghost g-body cs-desc', placeholder: 'Up to three sentences: what you delivered and the platforms you designed for.', 'aria-label': 'Case study description' }));
    const count = () => { const n = sentenceCount(desc.value); note.textContent = n > 3 ? `${n} sentences. Keep it to three or fewer.` : ''; };
    desc.addEventListener('input', count);
    const file = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/webp,image/gif,image/avif', multiple: true, hidden: true, onchange: async () => {
      const files = [...file.files].slice(0, 4 - imgs.length - busy);
      file.value = '';
      busy += files.length; draw();
      for (const f of files) {
        try { imgs.push(await uploadImage(f)); } catch (e) { note.textContent = e.message; }
        busy--; draw();
      }
    } });
    const draw = () => {
      grid.dataset.n = imgs.length + busy;
      grid.replaceChildren(
        ...imgs.map((u, i) => h('div', { class: 'cs-img' }, h('img', { src: u, alt: '' }),
          h('button', { type: 'button', class: 'cs-x', title: 'Remove image', 'aria-label': 'Remove image', onclick: () => { imgs.splice(i, 1); draw(); } }, icon('x', 14)))),
        ...Array.from({ length: busy }, () => h('div', { class: 'cs-img loading' }, h('span', {}, 'Uploading…'))),
        ...(imgs.length + busy < 4 ? [h('button', { type: 'button', class: 'cs-add', onclick: () => file.click() }, h('span', { 'aria-hidden': 'true' }, '+'), imgs.length ? 'Add image' : 'Add up to 4 images')] : []));
    };
    const title = input(c.title, { class: 'ghost g-h cs-title', placeholder: 'Project name', 'aria-label': 'Case study title' });
    const row = h('div', { class: 'section-row cs-row' }, title, desc, note, grid, file);
    row.csData = () => ({ title: title.value, description: desc.value, link: c.link || '', images: [...imgs] });
    draw(); count();
    return row;
  };
  const cases = list(p.caseStudies || [], csRow, '+ New case study', { sortable: true, noun: 'case study' });
  cases.el.querySelector('.row-adds').prepend(h('button', { class: 'btn ghost sm', type: 'button', onclick: () =>
    pickCaseStudies([...cases.wrap.children].map((r) => r.csData().title), (picked) => picked.forEach((x) =>
      cases.add({ title: x.title, description: x.description, link: x.link, images: x.images.slice(0, 4) }))) }, '+ Add from portfolio'));

  function recalc() {
    const sum = [...pricing.wrap.querySelectorAll('.amt')].reduce((s, i) => s + (Number(i.value.replace(/[$,\s]/g, '')) || 0), 0);
    totalEl.textContent = money(sum);
  }
  recalc();

  const collect = () => ({
    templateId: fromTpl?.id || '',
    title: title.value, subtitle: subtitle.value, intro: intro.value, validUntil: valid.value,
    client: { name: cName.value, email: cEmail.value, company: cCompany.value, title: cTitle.value, legalName: cLegal.value, entity: cEntity.value, address: cAddress.value },
    agreement: { revisions: aRev.value, hourlyRate: aRate.value, outOfScope: aOut.value, clientInputs: aInputs.value, specificTerms: aTerms.value },
    sections: [...sections.wrap.children].map((r) => ({ id: r.dataset.id, heading: r.querySelector('.r-heading').value, body: r.querySelector('.r-body').value })),
    caseStudies: [...cases.wrap.children].map((r) => r.csData()),
    timeline: [...timeline.wrap.children].map((r) => { const [a, b, c] = r.querySelectorAll('input'); return { phase: a.value, duration: b.value, detail: c.value }; }),
    pricing: { currency: 'USD', terms: terms.value,
      items: [...pricing.wrap.children].map((r) => { const [a, b, c] = r.querySelectorAll('input'); return { item: a.value, detail: b.value, amount: Number(c.value.replace(/[$,\s]/g, '')) || 0 }; }) },
  });

  const status = h('div');
  // Template actions: update the template this came from, or save it as a new one.
  const tplMsg = (m, ok) => status.replaceChildren(h('div', { class: `msg ${ok ? 'ok' : 'err'}` }, m));
  const updateTpl = async () => {
    if (!confirm(`Update the "${fromTpl.name}" template with what's here? Client details, dates and prices aren't saved to templates.`)) return;
    try {
      const next = toTemplate(collect());
      // Keep the template's own default prices for line items that are still there.
      next.items = next.items.map((i) => { const old = (fromTpl.items || []).find((o) => o.item === i.item); return old?.amount ? { ...i, amount: old.amount } : i; });
      const list = templates.map((t) => (t.id === fromTpl.id ? { ...t, ...next, updatedAt: new Date().toISOString() } : t));
      templates = await storeTemplates(list);
      tplMsg(`Updated the "${fromTpl.name}" template.`, true);
    } catch (e) { tplMsg(e.message); }
  };
  const saveAsTpl = async () => {
    const name = prompt('Name the new template', title.value || 'New template');
    if (!name?.trim()) return;
    try {
      const t = { id: tplId(), name: name.trim(), blurb: subtitle.value, ...toTemplate(collect()), updatedAt: new Date().toISOString() };
      templates = await storeTemplates([...templates, t]);
      tplMsg(`Saved "${t.name}" as a template.`, true);
    } catch (e) { tplMsg(e.message); }
  };
  const tplActions = isTpl ? null : h('div', { class: 'tpl-actions' },
    fromTpl ? h('button', { class: 'link-btn', type: 'button', onclick: updateTpl }, `Update the "${fromTpl.name}" template`) : null,
    h('button', { class: 'link-btn', type: 'button', onclick: saveAsTpl }, fromTpl ? 'Save as new template' : 'Save as template'));
  const saveTplBtn = !isTpl ? null : h('button', { class: 'btn', type: 'button', onclick: async () => {
    if (!tName.value.trim()) return tplMsg('Name the template.');
    saveTplBtn.disabled = true;
    try {
      const t = { ...tplEdit, id: tplEdit.id || tplId(), name: tName.value.trim(), blurb: tBlurb.value.trim(), ...toTemplate(collect()), updatedAt: new Date().toISOString() };
      // Default prices are allowed in a template.
      t.items = collect().pricing.items.filter((i) => i.item).map(({ item, detail, amount }) => (amount ? { item, detail, amount } : { item, detail }));
      const list = await loadTemplates();
      await storeTemplates(list.some((x) => x.id === t.id) ? list.map((x) => (x.id === t.id ? t : x)) : [...list, t]);
      location.hash = '#templates';
    } catch (e) { saveTplBtn.disabled = false; tplMsg(e.message); }
  } }, 'Save template');
  const saveBtn = h('button', { class: 'btn ghost', type: 'button', onclick: () => save('draft') }, id ? 'Save changes' : 'Save draft');
  const previewBtn = h('button', { class: 'btn ghost', type: 'button', onclick: () => save('preview') }, 'Save and preview');
  const sendBtn = h('button', { class: 'btn', type: 'button', onclick: () => save('send') }, p.status === 'sent' ? 'Save and resend' : 'Save and send');
  async function save(mode) {
    status.replaceChildren();
    const data = collect();
    const preview = mode === 'preview' ? window.open('about:blank', '_blank') : null;
    [saveBtn, previewBtn, sendBtn].forEach((b) => (b.disabled = true));
    try {
      const out = await papi('save', { method: 'POST', body: JSON.stringify({ id, proposal: data }) });
      id = out.id;
      if (mode === 'send') openSendFor = id; // the detail view opens the send dialog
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
      pricing: { currency: 'USD', items: tpl.items.map((x) => ({ ...x, amount: x.amount || '' })), terms: tpl.terms || cur.pricing.terms },
      agreement: { ...cur.agreement, outOfScope: tpl.outOfScope }, caseStudies: tpl.caseStudies?.length ? tpl.caseStudies : cur.caseStudies,
    }, tpl.id);
  };
  const strip = id || isTpl ? null : h('div', { class: 'tpl-strip' },
    h('div', { class: 'tpl-label' }, h('span', {}, 'Start from a template'), h('a', { href: '#templates' }, 'Edit templates')),
    h('div', { class: 'tpl-list' }, templates.map((tpl) => h('button', { type: 'button', class: `tpl${presetId === tpl.id ? ' on' : ''}`, onclick: () => useTemplate(tpl) },
      h('strong', {}, tpl.name), h('span', {}, tpl.blurb)))));

  const part = (label, ...kids) => h('section', { class: 'sheet-part' }, label ? h('h2', { class: 'part-label' }, label) : null, ...kids);
  const heading = isTpl ? (tplEdit.id ? 'Edit template' : 'New template') : id ? 'Edit proposal' : 'New proposal';
  setFocus({ crumb: heading });
  // Template mode: a name and blurb instead of the client, and only the parts a template keeps.
  const tName = isTpl ? ghost(tplEdit.name, 'g-name', { placeholder: 'Template name', 'aria-label': 'Template name' }) : null;
  const tBlurb = isTpl ? ghost(tplEdit.blurb, 'g-meta g-wide', { placeholder: 'One line on when to use it', 'aria-label': 'Template description' }) : null;
  ctx.app.replaceChildren(h('div', { class: 'p-edit' },
    h('h1', { class: 'p-edit-title' }, heading),
    p.status === 'sent' ? h('p', { class: 'muted' }, 'This proposal has been sent. Saving logs your changes in its activity, so the client can see what changed.') : null,
    isTpl ? h('p', { class: 'muted' }, 'New proposals start from this. Prices are optional defaults, and client details are added per proposal.') : null,
    strip,
    h('div', { class: 'sheet' },
      isTpl ? part('Template', tName, tBlurb) : part('Client',
        cName,
        h('div', { class: 'g-row' }, cEmail, h('span', { class: 'g-dot', 'aria-hidden': 'true' }, '·'), cCompany),
        h('details', { class: 'more', open: !!(p.client.legalName || p.client.title || p.client.address) },
          h('summary', {}, 'Details for the agreement'),
          h('p', { class: 'small', style: 'margin:4px 0 10px' }, 'Filled into the MSA and the signature block. Leave blank to use the company name.'),
          h('div', { class: 'grid2' }, field('Signer title', cTitle), field('Legal name', cLegal), field('Entity', cEntity, 'Reads "Company LLC, a Texas limited liability company".'), field('Address', cAddress)))),
      part('Proposal',
        title, subtitle, intro,
        isTpl ? null : h('div', { class: 'g-valid' }, h('span', { class: 'small' }, 'Valid until'), valid.el)),
      part('Sections', sections.el),
      part('Timeline', h('div', { class: 'row-grid t-row row-head' }, h('span', {}, 'Phase'), h('span', {}, 'Duration'), h('span', {}, 'Details')), timeline.el),
      part('Investment',
        h('div', { class: 'row-grid p-row row-head' }, h('span', {}, 'Item'), h('span', {}, 'Details'), h('span', {}, 'Amount (USD)')), pricing.el,
        h('p', { class: 'p-total' }, 'Total ', totalEl),
        field('Payment terms', terms)),
      part('Selected work',
        h('p', { class: 'small', style: 'margin:-4px 0 12px' }, 'Case studies shown at the end of the proposal. Add them from your portfolio or upload your own images.'),
        cases.el),
      isTpl ? part('Agreement', field('Out of scope', aOut)) : part('Agreement',
        h('p', { class: 'small', style: 'margin:-4px 0 12px' }, 'When the client accepts, this proposal becomes Exhibit A (Statement of Work) to your Master Services Agreement.'),
        h('div', { class: 'grid2' }, field('Revision rounds', aRev, 'Per deliverable.'), field('Hourly rate (USD)', aRate, 'For out-of-scope work.')),
        field('Out of scope', aOut), field('Client will provide', aInputs), field('Project-specific terms', aTerms))),
    h('div', { class: 'p-actions' }, status, ...(isTpl ? [h('a', { class: 'btn ghost', href: '#templates' }, 'Cancel'), saveTplBtn] : [tplActions, saveBtn, previewBtn, sendBtn]))));
  (isTpl ? tName : id || preset ? title : cName).focus();
}

// ---------- Templates page ----------
const tplToProposal = (t) => ({
  title: t.title || '', subtitle: t.subtitle || '', intro: t.intro || '', client: {}, validUntil: '',
  sections: (t.sections || []).map((x, k) => ({ id: `s${k + 1}`, ...x })),
  timeline: (t.timeline || []).length ? t.timeline.map((x) => ({ ...x })) : [{ phase: '', duration: '', detail: '' }],
  pricing: { currency: 'USD', items: (t.items || []).length ? t.items.map((x) => ({ ...x, amount: x.amount || '' })) : [{ item: '', detail: '', amount: '' }],
    terms: t.terms || '50% due on signing, before work begins. 50% due on delivery of the final deliverables.' },
  agreement: { outOfScope: t.outOfScope || '' }, caseStudies: t.caseStudies || [],
});

/** #template/<id> or #template/new: the proposal editor, in template mode. */
export async function templateEditor(tid) {
  ctx.app.replaceChildren(h('p', { class: 'muted' }, 'Loading…'));
  let list;
  try { list = await loadTemplates(); } catch (e) { return ctx.app.replaceChildren(h('div', { class: 'msg err' }, e.message)); }
  const t = tid === 'new' ? { id: '', name: '', blurb: '', sections: [{ heading: 'Goals', body: '' }, { heading: 'Scope of work', body: '' }] } : list.find((x) => x.id === tid);
  if (!t) { location.hash = '#templates'; return; }
  return proposalEditor(undefined, tplToProposal(t), '', t);
}

/** #templates: every template, with edit, duplicate and delete. */
export async function templatesPage() {
  setFocus({ crumb: 'Templates', primary: { icon: 'plus', label: 'New template', onclick: () => (location.hash = '#template/new') } });
  ctx.app.replaceChildren(h('p', { class: 'muted' }, 'Loading…'));
  let list;
  try { list = await loadTemplates(); } catch (e) { return ctx.app.replaceChildren(h('div', { class: 'msg err' }, e.message)); }
  const save = async (next) => { try { list = await storeTemplates(next); draw(); } catch (e) { alert(e.message); } };
  const wrap = h('div', { class: 'tpl-page' });
  const draw = () => wrap.replaceChildren(
    h('h1', { class: 'p-edit-title' }, 'Templates'),
    h('p', { class: 'muted tpl-intro' }, 'New proposals can start from any of these. You can also update a template from inside a proposal.'),
    list.length ? h('div', { class: 'tpl-cards' }, list.map((t) => h('article', { class: 'tpl-card' },
      h('a', { class: 'tpl-card-main', href: `#template/${t.id}` },
        h('strong', {}, t.name),
        t.blurb ? h('span', {}, t.blurb) : null,
        h('span', { class: 'small' }, [`${(t.sections || []).length} sections`, `${(t.timeline || []).length} phases`, `${(t.items || []).length} line items`,
          t.updatedAt ? `updated ${new Date(t.updatedAt).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}` : 'default'].join(' · '))),
      h('div', { class: 'tpl-card-tools' },
        h('a', { class: 'row-tool', href: `#template/${t.id}`, title: 'Edit', 'aria-label': `Edit ${t.name}` }, icon('edit', 16)),
        h('button', { class: 'row-tool', type: 'button', title: 'Duplicate', 'aria-label': `Duplicate ${t.name}`, onclick: () =>
          save([...list, { ...structuredClone(t), id: tplId(), name: `${t.name} (copy)`, updatedAt: new Date().toISOString() }]) }, icon('copy', 16)),
        h('button', { class: 'row-tool', type: 'button', title: 'Delete', 'aria-label': `Delete ${t.name}`, onclick: () => {
          if (confirm(`Delete the "${t.name}" template? Proposals made from it aren't affected.`)) save(list.filter((x) => x.id !== t.id));
        } }, icon('trash', 16))))))
      : h('div', { class: 'empty-state' }, h('p', {}, 'No templates yet.'), h('a', { class: 'btn sm', href: '#template/new' }, 'New template')));
  draw();
  ctx.app.replaceChildren(wrap);
}

let openSendFor = null;

// ---------- Detail ----------
// A focus view: the proposal itself fills the page (as the client sees it, with comments and
// activity on the right), and the actions live in the top bar.
export async function proposalDetail(id) {
  ctx.app.replaceChildren(h('p', { class: 'muted' }, 'Loading…'));
  let p;
  try { p = await papi(`get?id=${id}`, { headers: {} }); } catch (e) { return ctx.app.replaceChildren(h('div', { class: 'msg err' }, e.message)); }
  const open = p.status !== 'accepted';
  const sd = p.signDoc;
  const sdPdf = sd ? `/api/esign/pdf?d=${sd.id}&t=${sd.token}` : '';
  const send = () => sendDialog(p, async (body) => {
    await papi('send', { method: 'POST', body: JSON.stringify({ id, ...body }) });
    proposalDetail(id);
  });
  const views = p.activity.filter((a) => a.kind === 'viewed').length;
  const label = p.status === 'accepted'
    ? (sd?.status === 'completed' ? 'Signed' : sd?.status === 'draft' ? 'Accepted · sign the agreement' : sd?.emailedAt ? 'Accepted · agreement sent' : 'Accepted')
    : p.status === 'sent' ? (views ? `Sent · viewed ${views}×` : 'Sent · not viewed') : isInquiry(p) ? 'New inquiry · draft' : 'Draft';
  const tone = p.status === 'accepted' ? (sd?.status === 'draft' ? 'warn' : 'ok') : proposalTone(p);
  setFocus({
    crumb: 'Proposal details',
    status: pill(label, tone),
    actions: [
      { icon: 'eye', label: 'Open proposal in a new tab', href: p.url + '&admin=1' },
      open ? { icon: 'edit', label: 'Edit', onclick: () => (location.hash = `#proposal/${id}/edit`) } : null,
      { icon: 'copy', label: 'Copy client link', onclick: (e) => ctx.copyTip(p.url, e.currentTarget) },
      open ? { icon: 'external', label: 'Preview agreement (MSA and SOW)', onclick: (e) => previewAgreement(id, e.currentTarget) } : null,
      sd ? { icon: 'fileSearch', label: 'View agreement PDF', href: sdPdf } : null,
      sd?.status === 'completed' ? { icon: 'download', label: 'Download signed agreement', href: sdPdf + '&download=1' } : null,
      '|',
      { icon: 'trash', label: 'Delete', danger: true, onclick: async () => {
        if (!confirm(`Delete "${p.title}"? This can't be undone.`)) return;
        await papi('delete', { method: 'POST', body: JSON.stringify({ id }) }); location.hash = '';
      } },
    ],
    primary: open ? { icon: 'mail', label: p.sentAt ? 'Resend to client' : 'Send to client', onclick: send }
      : sd?.status === 'draft' ? { icon: 'edit', label: 'Sign agreement', onclick: () => ctx.countersign(sd) }
      : sd?.status === 'completed' ? { icon: 'download', label: 'Signed agreement', href: sdPdf + '&download=1' } : null,
  });
  if (openSendFor === id && open) { openSendFor = null; send(); }
  const frame = h('iframe', { class: 'p-frame', title: `Proposal: ${p.title}`, src: `${p.url}&admin=1&embed=1` });
  ctx.app.replaceChildren(h('div', { class: 'p-embed' }, frame));
}

/** The dashboard's proposals table; each row opens its detail view. */
/** Proposal summaries for the dashboard list. */
export const listProposals = () => papi('list', { headers: {} });

// Drag a row by its handle to reorder it. The other rows slide out of the way, and the
// arrow keys move a focused handle up or down for keyboard users.
function sortable(wrap) {
  const glide = (els, before) => els.forEach((el) => {
    const dy = before.get(el) - el.offsetTop;
    if (!dy) return;
    el.style.transition = 'none'; el.style.transform = `translateY(${dy}px)`;
    requestAnimationFrame(() => { el.style.transition = 'transform .18s ease'; el.style.transform = ''; });
  });
  const tops = (els) => new Map(els.map((el) => [el, el.offsetTop]));

  wrap.addEventListener('keydown', (e) => {
    const handle = e.target.closest?.('.drag');
    if (!handle || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return;
    e.preventDefault();
    const row = handle.parentElement;
    const els = [...wrap.children], before = tops(els);
    if (e.key === 'ArrowUp' && row.previousElementSibling) wrap.insertBefore(row, row.previousElementSibling);
    else if (e.key === 'ArrowDown' && row.nextElementSibling) wrap.insertBefore(row.nextElementSibling, row);
    else return;
    glide(els, before); handle.focus();
  });

  wrap.addEventListener('pointerdown', (e) => {
    const handle = e.target.closest('.drag');
    if (!handle || e.button > 0) return;
    e.preventDefault();
    const row = handle.parentElement;
    handle.setPointerCapture(e.pointerId);
    const startY = e.clientY, startTop = row.offsetTop;
    let lastY = startY, raf = 0;
    row.classList.add('dragging'); wrap.classList.add('sorting');
    const place = () => {
      const others = [...wrap.children].filter((x) => x !== row);
      const next = others.find((x) => { const b = x.getBoundingClientRect(); return lastY < b.top + b.height / 2; }) || null;
      if (next !== row.nextElementSibling) {
        const before = tops(others);
        wrap.insertBefore(row, next);
        glide(others, before);
      }
      row.style.transform = `translateY(${lastY - startY - (row.offsetTop - startTop)}px)`;
    };
    const edge = () => { // scroll the page when dragging near the top or bottom
      const v = innerHeight, d = lastY < 80 ? -(80 - lastY) : lastY > v - 80 ? lastY - (v - 80) : 0;
      if (d) { scrollBy(0, d / 4); place(); }
      raf = requestAnimationFrame(edge);
    };
    raf = requestAnimationFrame(edge);
    const move = (ev) => { lastY = ev.clientY; place(); };
    const up = () => {
      cancelAnimationFrame(raf);
      handle.removeEventListener('pointermove', move); handle.removeEventListener('pointerup', up); handle.removeEventListener('pointercancel', up);
      row.style.transition = 'transform .18s ease'; row.style.transform = '';
      row.addEventListener('transitionend', () => { row.style.transition = ''; }, { once: true });
      row.classList.remove('dragging'); wrap.classList.remove('sorting');
    };
    handle.addEventListener('pointermove', move); handle.addEventListener('pointerup', up); handle.addEventListener('pointercancel', up);
  });
}
